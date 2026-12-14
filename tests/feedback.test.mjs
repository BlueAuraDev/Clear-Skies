import assert from "node:assert/strict";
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
const entry = () => ({
  id: crypto.randomUUID(),
  category: "improvement",
  message: "A clearer label would help.",
  images: [],
});
test("feedback receipts survive a retry and only an admin can read reports or attachments", async (t) => {
  const { call, token } = setup(t),
    report = entry();
  assert.equal((await call("/api/feedback", report)).status, 201);
  assert.deepEqual(await (await call("/api/feedback", report)).json(), {
    id: report.id,
  });
  for (const url of [
    "/api/admin/feedback",
    "/api/admin/feedback?id=" + report.id,
  ]) {
    assert.equal((await call(url)).status, 401);
    assert.equal((await call(url, undefined, "wrong")).status, 401);
  }
  const response = await call("/api/admin/feedback", undefined, token);
  assert.equal(response.headers.get("cache-control"), "no-store");
  const { items } = await response.json();
  assert.equal(items.length, 1);
  assert.equal(items[0].id, report.id);
  assert(!("images" in items[0]));
  assert.deepEqual(
    await (
      await call("/api/admin/feedback?id=" + report.id, undefined, token)
    ).json(),
    { images: [] },
  );
});
test("feedback validates category, content and attachments and limits new submissions", async (t) => {
  const { call } = setup(t);
  for (const edit of [
    { category: "unknown" },
    { message: " " },
    { message: "x".repeat(2001) },
    { images: ["invalid"] },
    { images: [1, 2, 3, 4] },
  ])
    assert.equal(
      (await call("/api/feedback", { ...entry(), ...edit })).status,
      400,
    );
  assert.equal(
    (await call("/api/feedback", entry(), undefined, "https://other.example"))
      .status,
    403,
  );
  const first = entry();
  await call("/api/feedback", first);
  for (let i = 1; i < 10; i++)
    assert.equal((await call("/api/feedback", entry())).status, 201);
  assert.equal((await call("/api/feedback", entry())).status, 429);
  assert.equal((await call("/api/feedback", first)).status, 200);
});

test("receipt updates are private by reference, retry-safe and audited with their outcome", async (t) => {
  const { call, token } = setup(t);
  const f = entry();
  await call("/api/feedback", f);
  const lookup = async () =>
    (await (await call("/api/feedback/status", { ids: [f.id] })).json())
      .items[0];
  assert.equal((await lookup()).status, "received");
  const body = {
    id: f.id,
    revision: 0,
    status: "implemented",
    message: "The mobile label is now readable. Thanks for reporting it.",
  };
  assert.equal((await call("/api/admin/feedback", body)).status, 401);
  assert.equal((await call("/api/admin/feedback", body, token)).status, 200);
  assert.equal((await call("/api/admin/feedback", body, token)).status, 200);
  assert.equal(
    (await call("/api/admin/feedback", { ...body, status: "declined" }, token))
      .status,
    409,
  );
  const visible = await lookup();
  assert.equal(visible.reply, body.message);
  assert.equal(visible.status, "implemented");
  assert(!("message" in visible));
  assert(!("images" in visible));
  const second = {
    ...body,
    revision: 1,
    status: "declined",
    message: "The dependency is unavailable, so we have deferred this change.",
  };
  assert.equal((await call("/api/admin/feedback", second, token)).status, 200);
  assert.equal((await lookup()).status, "declined");
  assert.equal((await call("/api/admin/operations")).status, 401);
  const log = await (
    await call("/api/admin/operations", undefined, token)
  ).json();
  assert.deepEqual(
    log.items.map((i) => i.action),
    ["Feedback declined", "Feedback implemented", "Feedback received"],
  );
  const op = {
    action: "Recovery drill",
    key: "drill-test",
    reference: "Local drill",
    detail: "Integrity check passed.",
  };
  assert.equal((await call("/api/admin/operations", op, token)).status, 201);
  assert.equal((await call("/api/admin/operations", op, token)).status, 200);
  assert.equal(
    (
      await call(
        "/api/admin/operations",
        { ...op, detail: "Different event" },
        token,
      )
    ).status,
    409,
  );
});
