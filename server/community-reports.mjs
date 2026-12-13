import { reply, readSubmission } from "./submissions.mjs";
import places from "../shared/places.json" with { type: "json" };
import policy from "../shared/community-report-policy.json" with { type: "json" };

const activeMs = policy.activeHours * 3600000;
export const historyMs = policy.historyDays * 86400000;
const pageSize = 20;
export async function communityReports(req, db, now = Date.now()) {
  const url = new URL(req.url);
  const place = places.find(
    (p) =>
      !p.local &&
      url.pathname === "/api/community-reports/" + encodeURIComponent(p.id),
  );
  if (!place) return reply({}, 404);
  if (req.method === "GET") {
    const before = url.searchParams.get("before");
    if (
      before !== null &&
      (!/^[1-9]\d*$/.test(before) || !Number.isSafeInteger(Number(before)))
    )
      return reply({}, 400);
    const rows = await db.all(
      "SELECT id,category,created FROM community_reports WHERE organisation=? AND created>? AND id<? ORDER BY id DESC LIMIT ?",
      place.id,
      now - historyMs,
      before === null ? Number.MAX_SAFE_INTEGER : Number(before),
      pageSize + 1,
    );
    const { total } = await db.get(
      "SELECT COUNT(*) AS total FROM community_reports WHERE organisation=? AND created>?",
      place.id,
      now - activeMs,
    );
    const reports = rows.slice(0, pageSize).map((r) => ({
      id: r.id,
      category: r.category,
      created: r.created,
      activeUntil: r.created + activeMs,
      active: r.created + activeMs > now,
    }));
    return reply({
      activeCount: total,
      reports,
      nextBefore: rows.length > pageSize ? reports.at(-1).id : null,
    });
  }
  if (req.method !== "POST") return reply({}, 405, { Allow: "GET, POST" });
  const input = await readSubmission(req, 512);
  if (input instanceof Response) return input;
  const { body } = input;
  if (
    !body ||
    typeof body.category !== "string" ||
    !Object.hasOwn(policy.categories, body.category) ||
    typeof body.submission !== "string" ||
    !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(
      body.submission,
    )
  )
    return reply({}, 400);
  const saved = await db.run(
    "INSERT INTO community_reports(submission,organisation,category,created) SELECT ?,?,?,? WHERE (SELECT COUNT(*) FROM community_reports WHERE organisation=? AND created>?) < 10 ON CONFLICT(submission) DO NOTHING",
    body.submission,
    place.id,
    body.category,
    now,
    place.id,
    now - 60000,
  );
  if (saved.changes) return reply({ saved: true }, 201);
  const prior = await db.get(
    "SELECT organisation,category FROM community_reports WHERE submission=?",
    body.submission,
  );
  if (prior)
    return prior.organisation === place.id && prior.category === body.category
      ? reply({ saved: true })
      : reply({}, 409);
  return reply({ saved: false }, 429, { "Retry-After": "60" });
}
