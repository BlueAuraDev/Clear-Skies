import test from "node:test";
import assert from "node:assert/strict";
import { localDB } from "../server/local-db.mjs";
import { api } from "../server/api.mjs";

const admin = "/api/admin/provider-requests";
const origin = "https://example.org";
function fixture(t) {
  const db = localDB(":memory:");
  t.after(() => db.close());
  const token = crypto.randomUUID();
  function call(
    path,
    { body, key, site = origin, env = { CLEAR_SKIES_ADMIN_TOKEN: token } } = {},
  ) {
    const headers = { Origin: site, "Content-Type": "application/json" };
    if (key) headers.Authorization = "Bearer " + key;
    return api(
      new Request(origin + path, {
        headers,
        method: body ? "POST" : "GET",
        body: JSON.stringify(body),
      }),
      db,
      env,
    );
  }
  const submit = (name, country) =>
    call("/api/provider-requests", { body: { name, country, website: "" } });
  const decide = (name, country, decision, extra) =>
    call(admin, {
      key: token,
      body: {
        name,
        country,
        decision,
        website: "",
        sector: "finance",
        ...extra,
      },
    });
  return { db, call, token, submit, decide };
}
test("review queue requires a configured server key and decisions require the same origin", async (t) => {
  const { call, token, submit } = fixture(t);
  await submit("Pending", "GB");
  const body = { name: "Pending", country: "GB", decision: "declined" };
  assert.equal((await call(admin, { env: {} })).status, 503);
  assert.equal((await call(admin)).status, 401);
  assert.equal((await call(admin, { body, key: "wrong" })).status, 401);
  assert.equal(
    (await call(admin, { body, key: token, site: "https://elsewhere.example" }))
      .status,
    403,
  );
  const response = await call(admin, { key: token });
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal((await response.json()).requests.length, 1);
  assert.equal(
    (await (await call("/api/forecast")).json()).approvedPlaces.length,
    0,
  );
});
test("first review wins, retries preserve identity and only approved listings enter the public feed", async (t) => {
  const { call, token, submit, decide } = fixture(t);
  for (const country of ["GB", "WW"]) await submit("Test provider", country);
  assert.equal(
    (await decide("Test provider", "GB", "approved", { sector: "unknown" }))
      .status,
    400,
  );
  assert.equal(
    (
      await decide("Test provider", "GB", "approved", {
        website: "javascript:void(0)",
      })
    ).status,
    400,
  );
  assert.equal((await decide("Missing", "GB", "declined")).status, 404);
  const [a, b] = await Promise.all([
    decide("Test provider", "GB", "approved"),
    decide("Test provider", "GB", "approved"),
  ]);
  const { provider_id: id } = await a.json();
  assert.equal((await b.json()).provider_id, id);
  assert.equal((await decide("Test provider", "GB", "declined")).status, 409);
  assert.equal((await decide("Test provider", "WW", "declined")).status, 200);
  for (const [status, n] of [
    ["pending", 0],
    ["approved", 1],
    ["declined", 1],
  ]) {
    const result = await (
      await call(admin + "?status=" + status, { key: token })
    ).json();
    assert.equal(result.requests.length, n);
  }
  const forecast = await (await call("/api/forecast")).json();
  assert.deepEqual(
    forecast.approvedPlaces.map((p) => [p.name, p.country, p.id]),
    [["Test provider", "GB", id]],
  );
  assert.equal(forecast.rows[0].level, -1);
  const reports = "/api/community-reports/" + encodeURIComponent(id);
  assert.equal(
    (
      await call(reports, {
        body: { category: "slow", submission: crypto.randomUUID() },
      })
    ).status,
    201,
  );
  assert.equal((await (await call(reports)).json()).activeCount, 1);
  assert.equal(
    (await call("/api/history/" + encodeURIComponent(id))).status,
    200,
  );
  assert.equal(
    (
      await call("/api/corrections", {
        body: { id, message: "Update the website" },
      })
    ).status,
    201,
  );
});
test("case-insensitive requests for built-in providers reuse the existing feed listing", async (t) => {
  const { call, submit, decide } = fixture(t);
  await submit("ENERGEX", "AU");
  const result = await (await decide("energex", "AU", "approved")).json();
  assert.equal(result.provider_id, "AU:energex");
  assert.deepEqual(
    (await (await call("/api/forecast")).json()).approvedPlaces,
    [],
  );
});
test("pending and reviewed requests paginate in a stable order", async (t) => {
  const { db, call, token } = fixture(t);
  for (let n = 0; n < 27; n++)
    db.run(
      "INSERT INTO provider_requests VALUES(?,?,?,?)",
      "Provider " + n,
      "AU",
      "",
      10,
    );
  const page = async (n) =>
    (await call(admin + "?page=" + n, { key: token })).json();
  const [first, last] = await Promise.all([page(0), page(1)]);
  assert.ok(first.more);
  assert.equal(last.more, false);
  assert.equal(
    new Set([...first.requests, ...last.requests].map((r) => r.name)).size,
    27,
  );
});
