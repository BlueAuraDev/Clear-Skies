import assert from "node:assert/strict";
import { notifyDelayedChats } from "../server/support.mjs";
import test from "node:test";
import { api } from "../server/api.mjs";
import { localDB } from "../server/local-db.mjs";

function setup(t) {
  const db = localDB(":memory:"),
    origin = "https://example.org",
    token = crypto.randomUUID();
  t.after(() => db.close());
  function call(path, body, key, site = origin) {
    return api(
      new Request(origin + path, {
        method: body ? "POST" : "GET",
        headers: {
          Origin: site,
          "Content-Type": "application/json",
          ...(key ? { Authorization: "Bearer " + key } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
      }),
      db,
      { CLEAR_SKIES_ADMIN_TOKEN: token },
    );
  }
  return { db, call, token };
}
test("chat retains private messages, quota notices, refill and queue dates across retries and recovery", async (t) => {
  const { call, token, db } = setup(t),
    path = "/api/support",
    admin = "/api/admin/support",
    id = crypto.randomUUID(),
    key = crypto.randomUUID();
  const start = {
      id,
      key,
      action: "start",
      topic: "issue",
      body: "Private message",
    },
    read = async () => (await call(path, { id, key, action: "read" })).json();
  assert.equal((await call(path, start)).status, 201);
  assert.equal((await call(path, start)).status, 200);
  assert.equal(
    (await call(path, { id, key: crypto.randomUUID(), action: "read" })).status,
    404,
  );
  assert.equal((await call(admin)).status, 401);
  const initial = await read();
  assert.equal(initial.messages.length, 2);
  assert.equal(initial.availability.state, "unconfirmed");
  assert.ok(initial.availability.reviewAt > Date.now());
  const resetAt = Date.now() + 3600000,
    reviewAt = resetAt + 3600000;
  const change = (state, resetAt) =>
    call(admin, { action: "capacity", state, resetAt, reviewAt }, token);
  assert.equal((await change("limited", reviewAt + 1)).status, 400);
  assert.equal((await change("limited", null)).status, 200);
  assert.match((await read()).messages.at(-1).body, /not confirmed/);
  assert.equal((await change("limited", resetAt)).status, 200);
  await change("limited", resetAt);
  assert.equal((await read()).messages.length, 4);
  assert.equal((await read()).availability.resetAt, resetAt);
  const second = {
    ...start,
    id: crypto.randomUUID(),
    key: crypto.randomUUID(),
  };
  await call(path, second);
  assert.equal(
    (
      await (await call(path, { ...second, action: "read" })).json()
    ).messages.filter((m) => m.author === "Queue update").length,
    1,
  );
  const reply = {
    action: "send",
    id,
    clientId: crypto.randomUUID(),
    body: "A verified reply",
    status: "answered",
  };
  assert.equal((await call(admin, reply, token)).status, 201);
  assert.equal((await call(admin, reply, token)).status, 200);
  assert.equal((await read()).availability, null);
  assert.equal(
    (
      await call(path, {
        action: "send",
        id,
        key,
        clientId: crypto.randomUUID(),
        body: "Follow-up",
      })
    ).status,
    201,
  );
  assert.equal((await read()).availability.state, "limited");
  await change("available", null);
  assert.equal((await read()).availability.state, "available");
  assert.equal(
    (await read()).messages.filter((m) => m.author === "Queue update").length,
    2,
  );
  assert.equal(
    db.get(
      "SELECT count(*) AS n FROM operations_log WHERE detail LIKE '%Private message%'",
    ).n,
    0,
  );
});

test("a missed support check posts one automatic dated notice without an operator", async (t) => {
  const { call, db } = setup(t),
    path = "/api/support",
    id = crypto.randomUUID(),
    key = crypto.randomUUID();
  await call(path, {
    id,
    key,
    action: "start",
    topic: "question",
    body: "Can you help?",
  });
  const now = Date.now() + 7200000;
  await notifyDelayedChats(db, now);
  await notifyDelayedChats(db, now + 600000);
  const { messages } = await (
    await call(path, { id, key, action: "read" })
  ).json();
  assert.equal(messages.filter((m) => m.author === "Queue update").length, 1);
  assert.match(messages.at(-1).body, /scheduled queue check is .* UTC/);
  assert.equal(
    db.get("SELECT waiting FROM support_threads WHERE id=?", id).waiting,
    1,
  );
});

test("only an authorised, explicitly attributed reply uses Skye's byline", async (t) => {
  const { call, db, token } = setup(t);
  const path = "/api/support",
    admin = "/api/admin/support",
    id = crypto.randomUUID(),
    key = crypto.randomUUID();
  await call(path, {
    id,
    key,
    topic: "question",
    action: "start",
    body: "Hello",
  });
  const msg = {
    action: "send",
    id,
    clientId: crypto.randomUUID(),
    body: "Thanks!",
    status: "answered",
    handledBy: "skye",
  };
  assert.equal((await call(path, { ...msg, key })).status, 400);
  assert.equal((await call(admin, msg)).status, 401);
  assert.equal((await call(admin, msg, token)).status, 201);
  assert.equal((await call(admin, msg, token)).status, 200);
  assert.equal(
    (await call(admin, { ...msg, handledBy: undefined }, token)).status,
    409,
  );
  assert.equal(
    db.get("SELECT waiting FROM support_threads WHERE id=?", id).waiting,
    0,
  );
  assert.equal(
    db.get(
      "SELECT COUNT(*) AS n FROM operations_log WHERE reference=? AND actor='Skye'",
      id,
    ).n,
    1,
  );
  await call(
    admin,
    { ...msg, clientId: crypto.randomUUID(), handledBy: undefined },
    token,
  );
  const { messages } = await (
    await call(path, { id, key, action: "read" })
  ).json();
  assert.deepEqual(
    messages.map((m) => m.author),
    ["Contributor", "Automatic acknowledgement", "Skye", "Team"],
  );
});
