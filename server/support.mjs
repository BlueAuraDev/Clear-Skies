import { readSubmission, reply } from "./submissions.mjs";
import { authorised } from "./provider-reviews.mjs";
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const valid = (s) => typeof s === "string" && uuid.test(s);
const bodyOK = (s) => typeof s === "string" && s.trim() && s.length <= 1500;
const statuses = ["open", "answered", "implemented", "not_planned"];
async function hash(key) {
  return Array.from(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key)),
    ),
    (v) => v.toString(16).padStart(2, "0"),
  ).join("");
}
const hour = 3600000;
async function availability(db, received) {
  const row = await db.get(
    "SELECT state,checked,reset_at,review_at FROM support_capacity WHERE id=1",
  );
  const now = Date.now();
  return {
    state:
      row?.state === "limited"
        ? "limited"
        : row && now < row.review_at
          ? "available"
          : "unconfirmed",
    resetAt: row?.reset_at ?? null,
    reviewAt:
      row?.state === "limited" && row.review_at >= received
        ? row.review_at
        : (Math.floor(received / hour) + 1) * hour,
  };
}
// The Worker can post a delay notice even when the support agent cannot run.
export async function notifyDelayedChats(db, now = Date.now()) {
  const nextReview = (Math.floor(now / hour) + 1) * hour;
  const notice =
    "Thanks for waiting. Your request is still in the queue. The next scheduled queue check is " +
    new Date(nextReview).toISOString().slice(0, 16).replace("T", " ") +
    " UTC. You can also use the Feedback form to send a screenshot.";
  await db.run(
    `INSERT INTO support_messages(thread,client_id,author,body,status,created)
    SELECT t.id,'delay:'||t.updated,'Queue update',?,t.status,? FROM support_threads t
    LEFT JOIN support_capacity c ON c.id=1
    WHERE t.waiting=1 AND (t.updated/3600000 + 1)*3600000 <= ?
      AND (c.state IS NULL OR c.state!='limited' OR c.review_at<=?)
      AND NOT EXISTS (SELECT 1 FROM support_messages m WHERE m.thread=t.id AND m.client_id='delay:'||t.updated)
    ORDER BY t.updated,t.id LIMIT 100
    ON CONFLICT(thread,client_id) DO NOTHING`,
    notice,
    now,
    now,
    now,
  );
}
async function capacity(db, input) {
  const { state, resetAt = null, reviewAt } = input;
  const now = Date.now();
  if (
    !["available", "limited"].includes(state) ||
    !Number.isSafeInteger(reviewAt) ||
    reviewAt <= now ||
    reviewAt > now + 90 * 24 * hour ||
    (resetAt !== null &&
      (state !== "limited" ||
        !Number.isSafeInteger(resetAt) ||
        resetAt <= now ||
        resetAt > reviewAt))
  )
    return reply({}, 400);
  await db.run(
    "INSERT INTO support_capacity(id,state,checked,reset_at,review_at) VALUES(1,?,?,?,?) ON CONFLICT(id) DO UPDATE SET state=excluded.state,checked=excluded.checked,reset_at=excluded.reset_at,review_at=excluded.review_at",
    state,
    now,
    resetAt,
    reviewAt,
  );
  return reply({ saved: true });
}
async function history(db, id, after) {
  if (!Number.isSafeInteger(after) || after < 0) return reply({}, 400);
  const rows = await db.all(
    "SELECT seq,author,body,status,created FROM support_messages WHERE thread=? AND seq>? ORDER BY seq LIMIT 101",
    id,
    after,
  );
  const ticket = await db.get(
    "SELECT updated,waiting FROM support_threads WHERE id=?",
    id,
  );
  if (!ticket) return reply({}, 404);
  return reply({
    messages: rows.slice(0, 100),
    more: rows.length > 100,
    availability: ticket.waiting
      ? await availability(db, ticket.updated)
      : null,
  });
}
async function message(db, id, input, admin) {
  const { clientId, body } = input,
    status = admin ? input.status : "open";
  if (!valid(clientId) || !bodyOK(body) || !statuses.includes(status))
    return reply({}, 400);
  if (input.handledBy !== undefined && (!admin || input.handledBy !== "skye"))
    return reply({}, 400);
  const now = Date.now(),
    author =
      input.handledBy === "skye" ? "Skye" : admin ? "Team" : "Contributor";
  const row = await db.run(
    `INSERT INTO support_messages(thread,client_id,author,body,status,created)
    SELECT ?,?,?,?,?,? WHERE ?=1 OR (SELECT count(*) FROM support_messages WHERE thread=? AND author='Contributor' AND created>?)<12
    ON CONFLICT(thread,client_id) DO NOTHING`,
    id,
    clientId,
    author,
    body.trim(),
    status,
    now,
    Number(admin),
    id,
    now - 60000,
  );
  if (row.changes) return reply({ sent: true }, 201);
  const previous = await db.get(
    "SELECT author,body,status FROM support_messages WHERE thread=? AND client_id=?",
    id,
    clientId,
  );
  if (!previous) return reply({}, 429, { "Retry-After": "60" });
  return previous.author === author &&
    previous.body === body.trim() &&
    previous.status === status
    ? reply({ sent: true })
    : reply({}, 409);
}
export async function support(req, db, token, admin) {
  if (admin && (!token || !(await authorised(req, token))))
    return reply({}, token ? 401 : 503);
  if (admin && req.method === "GET") {
    const params = new URL(req.url).searchParams,
      id = params.get("id");
    if (id)
      return valid(id)
        ? history(db, id, Number(params.get("after") || 0))
        : reply({}, 400);
    const page = Number(params.get("page") || 0);
    if (!Number.isSafeInteger(page) || page < 0 || page > 1000000)
      return reply({}, 400);
    const list = await db.all(
      "SELECT id,topic,opening,updated,status,waiting FROM support_threads ORDER BY waiting DESC,updated DESC,id LIMIT 21 OFFSET ?",
      page * 20,
    );
    return reply({ items: list.slice(0, 20), more: list.length > 20 });
  }
  if (req.method !== "POST") return reply({}, 405);
  const payload = await readSubmission(req, 7000);
  if (payload instanceof Response) return payload;
  const { id, key, action, topic, body, after = 0 } = payload.body || {};
  if (admin && action === "capacity") return capacity(db, payload.body);
  if (!valid(id) || (!admin && !valid(key))) return reply({}, 400);
  if (!admin && action === "start") {
    if (!["question", "issue"].includes(topic) || !bodyOK(body))
      return reply({}, 400);
    const digest = await hash(key),
      now = Date.now();
    const row = await db.run(
      "INSERT INTO support_threads(id,secret_hash,topic,opening,created,updated) SELECT ?,?,?,?,?,? WHERE (SELECT count(*) FROM support_threads WHERE created>?)<10 ON CONFLICT(id) DO NOTHING",
      id,
      digest,
      topic,
      body.trim(),
      now,
      now,
      now - 60000,
    );
    if (row.changes) return reply({ id }, 201);
    const old = await db.get(
      "SELECT opening,topic FROM support_threads WHERE id=? AND secret_hash=?",
      id,
      digest,
    );
    if (old && old.opening === body.trim() && old.topic === topic)
      return reply({ id });
    return reply({}, 429, { "Retry-After": "60" });
  }
  const found = admin
    ? await db.get("SELECT id FROM support_threads WHERE id=?", id)
    : await db.get(
        "SELECT id FROM support_threads WHERE id=? AND secret_hash=?",
        id,
        await hash(key),
      );
  if (!found) return reply({}, 404);
  if (action === "read") return history(db, id, after);
  if (action === "send") return message(db, id, payload.body, admin);
  return reply({}, 400);
}
