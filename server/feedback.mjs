import { maxImages, imageBytes, maxFeedbackBody } from "../shared/feedback.mjs";
import { readSubmission, reply } from "./submissions.mjs";
import { authorised } from "./provider-reviews.mjs";

const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
function validImage(value) {
  if (typeof value !== "string" || !value.startsWith("data:image/jpeg;base64,"))
    return false;
  const data = value.slice(23);
  if (data.length > 4 * Math.ceil(imageBytes / 3) || !data.startsWith("/9j/"))
    return false;
  try {
    const bytes = atob(data);
    return bytes.length <= imageBytes && bytes.endsWith("\xff\xd9");
  } catch {
    return false;
  }
}
export async function submitFeedback(req, db) {
  if (req.method !== "POST") return reply({}, 405, { Allow: "POST" });
  const input = await readSubmission(req, maxFeedbackBody);
  if (input instanceof Response) return input;
  const { id, category, message, images } = input.body || {};
  if (
    typeof id !== "string" ||
    !uuid.test(id) ||
    !["bug", "improvement"].includes(category) ||
    typeof message !== "string" ||
    !message.trim() ||
    message.length > 2000 ||
    !Array.isArray(images) ||
    images.length > maxImages ||
    !images.every(validImage)
  )
    return reply(
      { error: "Check your description and attached screenshots." },
      400,
    );
  const now = Date.now();
  const result = await db.run(
    "INSERT INTO feedback(id,created,category,message,image_count,images) SELECT ?,?,?,?,?,? WHERE (SELECT COUNT(*) FROM feedback WHERE created>?) < 10 ON CONFLICT(id) DO NOTHING",
    id,
    now,
    category,
    message.trim(),
    images.length,
    JSON.stringify(images),
    now - 60000,
  );
  if (
    !result.changes &&
    !(await db.get("SELECT 1 FROM feedback WHERE id=?", id))
  )
    return reply({ error: "Please wait a minute and try again." }, 429, {
      "Retry-After": "60",
    });
  return reply({ id }, result.changes ? 201 : 200);
}
export async function feedbackStatus(req, db) {
  if (req.method !== "POST") return reply({}, 405);
  const input = await readSubmission(req, 2000);
  if (input instanceof Response) return input;
  const ids = input.body?.ids;
  if (
    !Array.isArray(ids) ||
    ids.length < 1 ||
    ids.length > 25 ||
    !ids.every((id) => typeof id === "string" && uuid.test(id))
  )
    return reply({}, 400);
  const items = await db.all(
    `SELECT f.id,coalesce(u.status,'received') status,coalesce(u.reply,'') reply,coalesce(u.created,f.created) updated,coalesce(u.revision,0) revision
    FROM feedback f LEFT JOIN feedback_updates u ON u.feedback_id=f.id AND u.revision=(SELECT max(revision) FROM feedback_updates WHERE feedback_id=f.id)
    WHERE f.id IN (SELECT value FROM json_each(?)) ORDER BY f.created DESC`,
    JSON.stringify(ids),
  );
  return reply({ items });
}
export async function reviewFeedback(req, db, token) {
  if (!token) return reply({}, 503);
  if (!(await authorised(req, token))) return reply({}, 401);
  if (req.method === "POST") {
    const input = await readSubmission(req, 5500);
    if (input instanceof Response) return input;
    const { id, status, message, revision } = input.body || {};
    if (
      typeof id !== "string" ||
      !uuid.test(id) ||
      !["reviewing", "implemented", "declined"].includes(status) ||
      typeof message !== "string" ||
      !message.trim() ||
      message.length > 1000 ||
      !Number.isSafeInteger(revision) ||
      revision < 0
    )
      return reply({}, 400);
    const saved = await db.run(
      `INSERT INTO feedback_updates(feedback_id,revision,status,reply,created)
      SELECT id,?,?,?,? FROM feedback WHERE id=? AND coalesce((SELECT max(revision) FROM feedback_updates WHERE feedback_id=?),0)=?`,
      revision + 1,
      status,
      message.trim(),
      Date.now(),
      id,
      id,
      revision,
    );
    if (saved.changes) return reply({ revision: revision + 1 });
    const last = await db.get(
      "SELECT revision,status,reply FROM feedback_updates WHERE feedback_id=? ORDER BY revision DESC LIMIT 1",
      id,
    );
    if (
      last?.revision === revision + 1 &&
      last.status === status &&
      last.reply === message.trim()
    )
      return reply({ revision: last.revision });
    return reply({}, last ? 409 : 404);
  }
  if (req.method !== "GET") return reply({}, 405, { Allow: "GET, POST" });
  const params = new URL(req.url).searchParams;
  if (params.has("id")) {
    const id = params.get("id");
    if (!uuid.test(id)) return reply({}, 400);
    const row = await db.get("SELECT images FROM feedback WHERE id=?", id);
    return row ? reply({ images: JSON.parse(row.images) }) : reply({}, 404);
  }
  const before = Number(params.get("before") ?? Number.MAX_SAFE_INTEGER);
  if (!Number.isSafeInteger(before) || before < 1) return reply({}, 400);
  const rows = await db.all(
    `SELECT f.rowid AS cursor,f.id,f.created,f.category,f.message,f.image_count,coalesce(u.status,'received') status,coalesce(u.revision,0) revision,coalesce(u.reply,'') reply
    FROM feedback f LEFT JOIN feedback_updates u ON u.feedback_id=f.id AND u.revision=(SELECT max(revision) FROM feedback_updates WHERE feedback_id=f.id)
    WHERE f.rowid<? ORDER BY f.rowid DESC LIMIT 21`,
    before,
  );
  return reply({
    items: rows.slice(0, 20),
    next: rows.length > 20 ? rows[19].cursor : null,
  });
}
