import test from "node:test";
import assert from "node:assert/strict";
import { localDB } from "../server/local-db.mjs";
import { communityReports, historyMs } from "../server/community-reports.mjs";
import { collect } from "../server/collect.mjs";
import { parseFeed } from "../server/feed.mjs";

const id = "AU:energex",
  now = Date.UTC(2026, 11, 13, 15),
  day = 86400000;
const url =
  "https://example.org/api/community-reports/" + encodeURIComponent(id);
const read = (db, time, address = url) =>
  communityReports(new Request(address), db, time).then((r) => r.json());
function post(db, time, body, origin = "https://example.org") {
  return communityReports(
    new Request(url, {
      method: "POST",
      headers: { Origin: origin, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
    db,
    time,
  );
}

test("self-reports are idempotent, active for 24 hours, and retained for 30 days", async () => {
  const db = localDB(":memory:");
  try {
    const data = { submission: crypto.randomUUID(), category: "unavailable" };
    assert.equal((await post(db, now, data)).status, 201);
    assert.equal((await post(db, now + 1, data)).status, 200);
    assert.equal(
      (await post(db, now + 1, { ...data, category: "slow" })).status,
      409,
    );
    const fresh = await read(db, now + day - 1);
    assert.equal(fresh.activeCount, 1);
    assert.equal(fresh.reports.length, 1);
    assert.equal(fresh.reports[0].activeUntil, now + day);
    const archived = await read(db, now + day);
    assert.equal(archived.activeCount, 0);
    assert.equal(archived.reports[0].active, false);
    assert.equal((await read(db, now + historyMs - 1)).reports.length, 1);
    assert.equal((await read(db, now + historyMs)).reports.length, 0);
    await collect(
      db,
      {},
      { now: now + historyMs, feeds: [], places: [], limit: 0 },
    );
    assert.equal(db.get("SELECT COUNT(*) AS n FROM community_reports").n, 0);
  } finally {
    db.close();
  }
});

test("report history pages are scoped, and invalid or excessive submissions are rejected", async () => {
  const db = localDB(":memory:");
  try {
    const data = () => ({ submission: crypto.randomUUID(), category: "slow" });
    assert.equal(
      (await post(db, now, data(), "https://other.example")).status,
      403,
    );
    assert.equal(
      (await post(db, now, { ...data(), category: ["slow"] })).status,
      400,
    );
    assert.equal(
      (await post(db, now, { ...data(), category: "x".repeat(800) })).status,
      413,
    );
    for (let i = 0; i < 10; i++)
      assert.equal((await post(db, now, data())).status, 201);
    assert.equal((await post(db, now, data())).status, 429);
    for (let i = 0; i < 12; i++) await post(db, now + (i + 1) * 60000, data());
    const page = await read(db, now + 13 * 60000);
    assert.equal(page.reports.length, 20);
    const older = await read(
      db,
      now + 13 * 60000,
      url + "?before=" + page.nextBefore,
    );
    assert.equal(older.reports.length, 2);
    assert.equal(older.nextBefore, null);
    assert.equal(
      (await read(db, now, url.replace(encodeURIComponent(id), "barclays")))
        .reports.length,
      0,
    );
  } finally {
    db.close();
  }
});

test("Energex counts only in-progress categories when describing local outages", () => {
  const source = { owners: [id], format: "json-api" },
    fields = [{ name: "TYPE" }, { name: "STATUS" }];
  const parse = (pairs, extra = {}) =>
    parseFeed(
      source,
      JSON.stringify({
        fields,
        features: pairs.map(([TYPE, STATUS]) => ({
          attributes: { TYPE, STATUS },
        })),
        ...extra,
      }),
    );
  assert.match(
    parse([
      ["PLANNED", "Scheduled"],
      ["UNPLANNED", "In Progress"],
    ]).advisory,
    /lists unplanned outages/,
  );
  assert.match(
    parse([["PLANNED", "Completed"]]).advisory,
    /no outage areas marked in progress/,
  );
  const mixed = parse([
    ["PLANNED", "Cancelled"],
    ["PLANNED", "Completed"],
    ["PLANNED", "Scheduled"],
    ["UNPLANNED", "Awaiting"],
    ["UNPLANNED", "In Progress"],
  ]);
  assert.equal(mixed.indicator, "advisory");
  assert.match(mixed.advisory, /lists unplanned outages in progress/);
  assert.doesNotMatch(mixed.advisory, /lists planned|unplanned and planned/);
  assert.match(mixed.advisory, /Awaiting have unconfirmed current impact/);
  const awaiting = parse([["UNPLANNED", "Awaiting"]]);
  assert.equal(awaiting.indicator, "advisory");
  assert.match(awaiting.advisory, /none are marked in progress/);
  assert.match(awaiting.advisory, /unconfirmed current impact/);
  for (const state of ["Scheduled", "Completed", "Cancelled"])
    assert.match(parse([["PLANNED", state]]).advisory, /no outage areas marked in progress/);
  assert.throws(() => parse([["OTHER", "Awaiting"]]));
    assert.equal(parse([]).indicator, "advisory");
  assert.throws(() => parse([], { fields: [] }));
  assert.throws(() => parse([], { exceededTransferLimit: true }));
  assert.throws(() => parse([["UNPLANNED", "Unknown"]]));
});

test("missing-provider requests persist once per region, reject unsafe websites and keep the queue private", async () => {
  const { api } = await import("../server/api.mjs");
  const db = localDB(":memory:"),
    url = "https://example.org/api/provider-requests";
  const request = (body) =>
    api(
      new Request(url, {
        method: "POST",
        headers: {
          Origin: "https://example.org",
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      }),
      db,
    );
  try {
    const data = {
      name: "Example Water",
      country: "AU",
      website: "https://example.org",
    };
    assert.equal((await request(data)).status, 201);
    assert.equal(
      (await request({ ...data, name: " example WATER " })).status,
      200,
    );
    assert.equal(
      (await request({ ...data, website: "javascript:alert(1)" })).status,
      400,
    );
    assert.equal((await request({ ...data, country: "XX" })).status, 400);
    assert.equal((await api(new Request(url), db)).status, 405);
    assert.deepEqual(
      { ...db.get("SELECT name,country,website FROM provider_requests") },
      data,
    );
  } finally {
    db.close();
  }
});
