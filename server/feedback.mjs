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
export async function reviewFeedback(req, db, token) {
  if (!token) return reply({}, 503);
  if (!(await authorised(req, token))) return reply({}, 401);
  if (req.method !== "GET") return reply({}, 405, { Allow: "GET" });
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
    "SELECT rowid AS cursor,id,created,category,message,image_count FROM feedback WHERE rowid<? ORDER BY rowid DESC LIMIT 21",
    before,
  );
  return reply({
    items: rows.slice(0, 20),
    next: rows.length > 20 ? rows[19].cursor : null,
  });
}
