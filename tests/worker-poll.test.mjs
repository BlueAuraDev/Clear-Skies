import test from "node:test";
import assert from "node:assert/strict";
import { budgetedFeedFetch, RequestBudgetReached } from "../server/feed.mjs";
import { poll } from "../server/collect.mjs";
import { localDB } from "../server/local-db.mjs";

test("a shortened poll shares slots across all four source groups and rotates due work", async (t) => {
  const db = localDB(":memory:");
  t.after(() => db.close());
  const groups = [
    ["service", "GB"],
    ["publisher", "ZA"],
    ["fallback", "AU"],
    ["fallback", "WW"],
  ];
  const registry = groups.flatMap(([role, country]) =>
    Array.from({ length: 60 }, (_, i) => ({
      id: country + i,
      role,
      countries: [country],
      url: "https://example.org/" + country + i,
      verified: true,
      kind: "news",
      interval: 10,
    })),
  );
  const selected = [];
  const read = async (s) => {
    selected.push(s);
    return { items: [] };
  };
  await poll(db, registry, 1000, read, 40);
  assert.equal(selected.length, 40);
  assert.equal(new Set(selected.map((s) => s.countries[0])).size, 4);
  await poll(db, registry, 2000, read, 40);
  assert.equal(new Set(selected.map((s) => s.id)).size, 80);
});

test("redirects share the outbound cap and an unfinished source keeps its cached state", async (t) => {
  const db = localDB(":memory:");
  t.after(() => db.close());
  const urls = [];
  const limited = budgetedFeedFetch(2, async (url, opts) => {
    assert.equal(opts.redirect, "manual");
    urls.push(url);
    return url.endsWith("/end")
      ? new Response("ok")
      : new Response(null, { status: 302, headers: { Location: "/end" } });
  });
  await limited("https://example.org/feed", {});
  await assert.rejects(
    () => limited("https://example.org/next", {}),
    RequestBudgetReached,
  );
  assert.deepEqual(urls, [
    "https://example.org/feed",
    "https://example.org/end",
  ]);
  const s = {
    id: "old",
    countries: ["GB"],
    role: "service",
    kind: "status",
    verified: true,
    interval: 10,
    url: "https://example.org/next",
  };
  db.run(
    "INSERT INTO feed_checks VALUES(?,?,?,?,?,?)",
    s.id,
    1,
    1,
    10,
    1,
    '{"items":[]}',
  );
  const stages = [];
  const [old] = await poll(
    db,
    [s],
    11,
    async (source) => {
      await limited(source.url, {});
    },
    40,
    (stage, counts) => stages.push([stage, counts]),
  );
  assert.deepEqual(stages, [
    ["poll-selected", { selected:1, selectedOfficialService:1, selectedOtherPublisher:0,
      selectedRegionalSearch:0, selectedWorldwideSearch:0, selectedCriticalRegional:0,
      dueOfficialService:1, dueOtherPublisher:0, dueRegionalSearch:0, dueWorldwideSearch:0 }],
    ["poll-finished", { selected: 1, attempted: 1, settled: 0, budgetReached: true, failed:0, backoffScheduled:0, hostSkipped:0 }],
  ]);
  assert.equal(old.success, 1);
  assert.equal(old.ok, true);
  assert.deepEqual(
    { ...db.get("SELECT attempted,due,ok FROM feed_checks") },
    { attempted: 1, due: 10, ok: 1 },
  );
});
