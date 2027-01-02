import feeds from "../shared/feeds.json" with { type: "json" };
import { authorised } from "./provider-reviews.mjs";
import { readSubmission, reply } from "./submissions.mjs";
import { collect } from "./collect.mjs";
import { budgetedFeedFetch, readFeed } from "./feed.mjs";

const minute = 60_000;
export const hourlyLimit = 12;

// The private audit row is also the admission ticket. A single SQLite
// statement checks both rolling windows and books the read before any I/O.
// Time-prefixed event keys use the existing unique index. Refusals do not
// consume tickets. An interrupted Worker leaves an auditable reservation.
async function reserve(db, token, id, now, override) {
  const key = "check:" + now + ":" + crypto.randomUUID();
  const result = await db.run(
    `INSERT INTO operations_log(created,actor,action,reference,detail,event_key)
     SELECT ?, 'Admin', 'Source check', ?, ?, ?
     WHERE EXISTS (SELECT 1 FROM lease WHERE id=1 AND token=? AND expires>?)
       AND NOT EXISTS (
         SELECT 1 FROM operations_log WHERE reference=? AND action='Source check'
           AND created>? AND actor='Admin')
       AND NOT EXISTS (
         SELECT 1 FROM operations_log WHERE event_key>=? AND event_key<'check;'
           AND action='Source check' AND created>? LIMIT 1 OFFSET ?)`,
    now,
    id,
    override ? "Started · publisher pause overridden" : "Started",
    key,
    token,
    now,
    id,
    now - minute,
    "check:" + (now - 60 * minute) + ":",
    now - 60 * minute,
    hourlyLimit - 1,
  );
  return result.changes ? key : null;
}

async function refusal(db, now, category, id = null) {
  await db.run(
    "INSERT INTO operations_log(created,actor,action,reference,detail) VALUES(?,'Admin','Source check refused',?,?)",
    now,
    id ?? "Unspecified source",
    category,
  );
  return {
    sourceId: id,
    outcome: "refused",
    category,
    at: new Date(now).toISOString(),
    overrideUsed: false,
  };
}

function validInput(body) {
  return (
    body &&
    typeof body === "object" &&
    !Array.isArray(body) &&
    Object.keys(body).every((k) =>
      ["providerId", "sourceId", "override"].includes(k),
    ) &&
    Object.hasOwn(body, "sourceId") !== Object.hasOwn(body, "providerId") &&
    typeof (body.sourceId ?? body.providerId) === "string" &&
    (!Object.hasOwn(body, "override") || typeof body.override === "boolean")
  );
}

async function check(req, db, env, options) {
  const registry = options.feeds ?? feeds;
  const clock = () => options.now ?? Date.now();
  if (new URL(req.url).pathname === "/api/admin/sources") {
    if (req.method !== "GET") return reply({}, 405);
    return reply({
      sources: registry
        .filter((s) => s.verified === true)
        .map(({ id, name, owners, role }) => ({ id, name, owners, role })),
    });
  }
  if (req.method !== "POST") return reply({}, 405);
  const input = await readSubmission(req, 512);
  if (
    input instanceof Response ||
    !validInput(input.body) ||
    new URL(req.url).search
  ) {
    return reply(
      {
        published: false,
        results: [await refusal(db, clock(), "invalidRequest")],
      },
      input instanceof Response ? input.status : 400,
    );
  }

  const { sourceId, providerId, override } = input.body;
  // Match against the deployed registry only. No URL, source object,
  // provider submission or historical D1 registration can extend this set.
  const targets = registry.filter(
    (s) =>
      s.verified === true &&
      (sourceId !== undefined
        ? s.id === sourceId
        : s.role === "service" && s.owners.includes(providerId)),
  );
  if (!targets.length)
    return reply(
      {
        published: false,
        results: [await refusal(db, clock(), "notEligible")],
      },
      404,
    );

  const entries = new Map();
  const manual = {
    ids: new Set(targets.map((s) => s.id)),
    async reserve(source, pausedUntil, token) {
      const now = clock(),
        paused = pausedUntil > now;
      const category =
        source.resumeAfter > now
          ? "notEligible"
          : paused && !override
            ? "publisherPaused"
            : null;
      const key =
        !category && (await reserve(db, token, source.id, now, paused));
      if (!key) {
        const reason = category || "checkLimit";
        const result = await refusal(db, now, reason, source.id);
        if (reason === "publisherPaused")
          result.retryAt = new Date(pausedUntil).toISOString();
        entries.set(source.id, { result });
        return false;
      }
      entries.set(source.id, {
        key,
        result: {
          sourceId: source.id,
          at: new Date(now).toISOString(),
          overrideUsed: paused,
        },
      });
      return true;
    },
    settled(source, category) {
      const entry = entries.get(source.id);
      entry.result.category = category;
      entry.result.outcome = category ? "unavailable" : "read";
    },
  };

  let published = false,
    failed = false;
  try {
    published = !!(await collect(db, env, {
      ...options,
      manual,
      // Same parser and redirect/key protections, with a separate budget.
      read: (source) =>
        readFeed(source, budgetedFeedFetch(21, options.fetcher), {
          tflAppKey: env.TFL_APP_KEY,
        }),
    }));
  } catch {
    failed = true;
  }

  const results = [];
  for (const source of targets) {
    const entry = entries.get(source.id);
    if (!entry) {
      results.push(
        await refusal(
          db,
          clock(),
          failed ? "collectionFailed" : "collectorBusy",
          source.id,
        ),
      );
      continue;
    }
    const { key, result } = entry;
    if (key) {
      if (!published) {
        result.outcome = "unavailable";
        result.category = "publicationFailed";
      }
      const detail = [
        result.outcome,
        result.category,
        result.overrideUsed && "publisher pause overridden",
      ]
        .filter(Boolean)
        .join(" · ");
      await db.run(
        "UPDATE operations_log SET detail=? WHERE event_key=?",
        detail,
        key,
      );
    }
    results.push(result);
  }
  const reason = results[0].category;
  return reply(
    { published, results },
    published
      ? 200
      : failed || reason === "publicationFailed"
        ? 503
        : reason === "checkLimit"
          ? 429
          : 409,
  );
}

export async function adminSources(req, db, env, options = {}) {
  const token = env.CLEAR_SKIES_ADMIN_TOKEN;
  // No D1 writes for unauthenticated probes. Never echo request identifiers.
  if (!token || !(await authorised(req, token)))
    return reply({}, token ? 401 : 503);
  try {
    return await check(req, db, env, options);
  } catch {
    // Storage errors may contain SQL bindings or publisher data.
    return reply({ error: "checkUnavailable" }, 503);
  }
}
