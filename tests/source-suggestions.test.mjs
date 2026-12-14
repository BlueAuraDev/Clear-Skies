import test from "node:test";
import assert from "node:assert/strict";
import { localDB } from "../server/local-db.mjs";
import { api } from "../server/api.mjs";
const site = "https://example.test",
  queue = "/api/admin/source-suggestions",
  suggest = "/api/source-suggestions";
function fixture(t) {
  const db = localDB(":memory:");
  t.after(() => db.close());
  return async (path, body, admin = false, origin = site) =>
    api(
      new Request(site + path, {
        method: body ? "POST" : "GET",
        headers: {
          Origin: origin,
          "Content-Type": "application/json",
          ...(admin && { Authorization: "Bearer test-admin" }),
        },
        ...(body && { body: JSON.stringify(body) }),
      }),
      db,
      { CLEAR_SKIES_ADMIN_TOKEN: "test-admin" },
    );
}
const challenge = {
  kind: "challenge",
  target: "AU:energex",
  current: "https://example.test/status",
  reason: "This page has moved.",
};
test("source challenges and decisions are private, scoped and retryable", async (t) => {
  const call = fixture(t);
  assert.equal(
    (await call(suggest, challenge, false, "https://other.test")).status,
    403,
  );
  assert.equal((await call(suggest, challenge)).status, 201);
  assert.equal((await call(suggest, challenge)).status, 200);
  assert.equal((await call(queue)).status, 401);
  assert.equal((await call(suggest)).status, 405);
  const { items } = await (await call(queue, undefined, true)).json();
  assert.equal(items.length, 1);
  assert.equal(items[0].name, "Energex");
  assert.equal(items[0].reason, challenge.reason);
  const decision = { id: items[0].id, status: "accepted" };
  assert.equal((await call(queue, decision)).status, 401);
  assert.equal((await call(queue, decision, true)).status, 200);
  assert.equal((await call(queue, decision, true)).status, 200);
  assert.equal(
    (await call(queue, { ...decision, status: "declined" }, true)).status,
    409,
  );
  assert.equal(
    (await (await call(queue + "?status=accepted", undefined, true)).json())
      .items.length,
    1,
  );
  assert.equal(
    (await (await call(queue, undefined, true)).json()).items.length,
    0,
  );
});
test("replacements and additions retain the two link roles and local area", async (t) => {
  const call = fixture(t);
  const source = {
    ...challenge,
    target: "local:darling",
    kind: "replace",
    proposed: "https://example.test/new",
  };
  for (const data of [
    { ...source, current: "" },
    { ...source, proposed: source.current },
    { ...source, proposed: "javascript:bad()" },
    { ...source, reason: " " },
    { ...source, kind: "add" },
  ])
    assert.equal((await call(suggest, data)).status, 400);
  assert.equal(
    (await call(suggest, { ...source, target: "local:missing" })).status,
    404,
  );
  assert.equal((await call(suggest, source)).status, 201);
  assert.equal(
    (await call(suggest, { ...source, kind: "add", current: "" })).status,
    201,
  );
  const { items } = await (await call(queue, undefined, true)).json();
  assert.equal(items[0].country, "ZA");
  assert.equal(items[0].kind, "add");
  assert.equal(items[1].current_url, source.current);
  assert.equal(
    (await call(queue, { id: items[0].id, status: "declined" }, true)).status,
    200,
  );
});
test("new service and proposed updates are recorded together; distinct sources survive duplicate requests", async (t) => {
  const call = fixture(t),
    url = "/api/provider-requests",
    v = {
      name: "New service",
      country: "GB",
      website: "",
      updateUrl: "https://example.test/feed",
    };
  assert.equal(
    (await call(url, { ...v, updateUrl: "file:///tmp/error" })).status,
    400,
  );
  assert.equal(
    (await (await call("/api/admin/provider-requests", undefined, true)).json())
      .requests.length,
    0,
  );
  assert.equal((await call(url, v)).status, 201);
  assert.equal((await call(url, v)).status, 200);
  assert.equal(
    (await call(url, { ...v, updateUrl: "https://example.test/notices" }))
      .status,
    201,
  );
  const { requests } = await (
    await call("/api/admin/provider-requests", undefined, true)
  ).json();
  assert.equal(requests.length, 1);
  assert.equal(requests[0].suggestedLinks.length, 2);
  const { items } = await (await call(queue, undefined, true)).json();
  assert(items.every((i) => i.kind === "new" && i.name === v.name));
  assert.equal(
    (await (await call("/api/forecast")).json()).approvedPlaces.length,
    0,
  );
});
