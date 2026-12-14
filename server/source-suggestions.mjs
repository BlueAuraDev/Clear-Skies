import places from "../shared/places.json" with { type: "json" };
import areas from "../shared/local-areas.json" with { type: "json" };
import { authorised } from "./provider-reviews.mjs";
import { readSubmission, reply, validWebsite } from "./submissions.mjs";

function link(raw, required) {
  if (!required) return raw === "" || raw == null ? "" : null;
  if (typeof raw !== "string" || raw.length > 2000 || !validWebsite(raw.trim()))
    return null;
  return new URL(raw.trim()).href;
}

// New-service proposals create their provider request in the same database statement via the trigger.
export async function saveSuggestion(
  db,
  { target, name, country, kind, current, proposed, reason, website = "" },
) {
  const currentUrl = link(current, kind === "challenge" || kind === "replace");
  const proposedUrl = link(proposed, kind !== "challenge");
  if (
    currentUrl === null ||
    proposedUrl === null ||
    currentUrl === proposedUrl ||
    typeof reason !== "string" ||
    reason.length > 1000 ||
    (!reason.trim() && kind !== "new")
  )
    return reply(
      {
        error:
          "Check the links and explain your suggestion. A replacement must be a different link.",
      },
      400,
    );
  const values = [target, kind, currentUrl, proposedUrl, reason.trim()];
  const cutoff = Date.now() - 60000;
  const saved = await db.run(
    `INSERT INTO source_suggestions(target,kind,current_url,proposed_url,reason,name,country,website,created)
    SELECT ?,?,?,?,?,?,?,?,? WHERE (SELECT count(*) FROM source_suggestions WHERE created>?)<10
    AND (?<>'new' OR EXISTS(SELECT 1 FROM provider_requests WHERE name=? AND country=?) OR (SELECT count(*) FROM provider_requests WHERE created>?)<10)
    ON CONFLICT DO NOTHING`,
    ...values,
    name,
    country,
    website,
    Date.now(),
    cutoff,
    kind,
    name,
    country,
    cutoff,
  );
  if (saved.changes) return reply({ received: true }, 201);
  if (
    await db.get(
      "SELECT id FROM source_suggestions WHERE target=? AND kind=? AND current_url=? AND proposed_url=? AND reason=? AND status='pending'",
      ...values,
    )
  )
    return reply({ received: true });
  return reply(
    { error: "Several suggestions arrived at once. Try again in a minute." },
    429,
    { "Retry-After": "60" },
  );
}

export async function suggestSource(req, db) {
  if (req.method !== "POST") return reply({}, 405, { Allow: "POST" });
  const input = await readSubmission(req, 10000);
  if (input instanceof Response) return input;
  const { target, kind, current, proposed, reason } = input.body || {};
  if (
    typeof target !== "string" ||
    target.length > 180 ||
    !["challenge", "add", "replace"].includes(kind)
  )
    return reply({}, 400);
  const area = areas.find((a) => "local:" + a.id === target);
  const service =
    area ||
    places.find((p) => !p.local && p.id === target) ||
    (await db.get(
      "SELECT name,country FROM provider_reviews WHERE provider_id=? AND decision='approved'",
      target,
    ));
  if (!service) return reply({ error: "Service unavailable." }, 404);
  return saveSuggestion(db, {
    target,
    kind,
    current,
    proposed,
    reason,
    name: area ? area.name + " local reports" : service.name,
    country: service.country,
  });
}

export async function reviewSources(req, db, token) {
  if (!token || !(await authorised(req, token)))
    return reply({}, token ? 401 : 503);
  if (req.method === "GET") {
    const params = new URL(req.url).searchParams,
      status = params.get("status") || "pending",
      page = Number(params.get("page") || 0);
    if (
      !["pending", "accepted", "declined"].includes(status) ||
      !Number.isSafeInteger(page) ||
      page < 0 ||
      page > 1000000
    )
      return reply({}, 400);
    const list = await db.all(
      "SELECT id,target,name,country,kind,current_url,proposed_url,reason,created,status,reviewed FROM source_suggestions WHERE status=? ORDER BY id DESC LIMIT 21 OFFSET ?",
      status,
      page * 20,
    );
    return reply({ items: list.slice(0, 20), more: list.length > 20 });
  }
  if (req.method !== "POST") return reply({}, 405, { Allow: "GET, POST" });
  const input = await readSubmission(req, 500);
  if (input instanceof Response) return input;
  const { id, status } = input.body || {};
  if (
    !Number.isSafeInteger(id) ||
    id <= 0 ||
    !["accepted", "declined"].includes(status)
  )
    return reply({}, 400);
  const changed = await db.run(
    "UPDATE source_suggestions SET status=?,reviewed=? WHERE id=? AND status='pending'",
    status,
    Date.now(),
    id,
  );
  if (changed.changes) return reply({ status });
  const prior = await db.get(
    "SELECT status FROM source_suggestions WHERE id=?",
    id,
  );
  return prior?.status === status
    ? reply(prior)
    : reply(
        {
          error: prior
            ? "Another reviewer has already decided this suggestion."
            : "Suggestion unavailable.",
        },
        prior ? 409 : 404,
      );
}
