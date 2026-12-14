import { authorised } from "./provider-reviews.mjs";
import { readSubmission, reply } from "./submissions.mjs";

export async function operations(req, db, token) {
  if (!token || !(await authorised(req, token)))
    return reply({}, token ? 401 : 503);
  if (req.method === "GET") {
    const params = new URL(req.url).searchParams,
      before = Number(params.get("before") ?? Number.MAX_SAFE_INTEGER);
    if (!Number.isSafeInteger(before) || before < 1) return reply({}, 400);
    const rows = await db.all(
      "SELECT seq,created,actor,action,reference,detail FROM operations_log WHERE seq<? AND (?=0 OR action NOT IN ('Forecast refreshed','Uptime check')) ORDER BY seq DESC LIMIT 31",
      before,
      params.get("view") === "management" ? 1 : 0,
    );
    return reply({
      items: rows.slice(0, 30),
      next: rows.length > 30 ? rows[29].seq : null,
    });
  }
  if (req.method !== "POST") return reply({}, 405);
  const input = await readSubmission(req, 6000);
  if (input instanceof Response) return input;
  const { key, action, reference, detail } = input.body || {};
  if (
    ![
      "Uptime check",
      "Accuracy review",
      "Support review",
      "Improvement assessed",
      "Fix tested",
      "Deployment verified",
      "Recovery drill",
      "Incident",
      "Incident resolved",
      "Blocked",
    ].includes(action) ||
    typeof key !== "string" ||
    !/^[a-zA-Z0-9_.:-]{1,160}$/.test(key) ||
    typeof reference !== "string" ||
    !reference.trim() ||
    reference.length > 200 ||
    typeof detail !== "string" ||
    !detail.trim() ||
    detail.length > 1200
  )
    return reply({}, 400);
  const saved = await db.run(
    "INSERT INTO operations_log(created,actor,action,reference,detail,event_key) VALUES(?,'Operations',?,?,?,?) ON CONFLICT(event_key) DO NOTHING",
    Date.now(),
    action,
    reference.trim(),
    detail.trim(),
    "ops:" + key,
  );
  if (!saved.changes) {
    const old = await db.get(
      "SELECT action, reference,detail FROM operations_log WHERE event_key=?",
      "ops:" + key,
    );
    if (
      old.action !== action ||
      old.reference !== reference.trim() ||
      old.detail !== detail.trim()
    )
      return reply({}, 409);
  }
  return reply({ logged: true }, saved.changes ? 201 : 200);
}
