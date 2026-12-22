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
  assert.equal(stages[0][0], "poll-selected");
  assert.equal(stages[0][1].selected, 1);
  assert.equal(stages[1][0], "poll-finished");
  assert.equal(stages[1][1].selected, 1);
  assert.equal(stages[1][1].attempted, 1);
  assert.equal(stages[1][1].settled, 0);
  assert.equal(stages[1][1].budgetReached, true);
  assert.equal(stages[1][1].failed, 0);
  assert.equal(old.success, 1);
  assert.equal(old.ok, true);
  assert.deepEqual(
    { ...db.get("SELECT attempted,due,ok FROM feed_checks") },
    { attempted: 1, due: 10, ok: 1 },
  );
});

test("scheduled polls omit only unusable article bodies and preserve failure history", async t => {
  const db = localDB(":memory:");
  t.after(() => db.close());
  const now = Date.UTC(2026, 11, 22, 16);
  const source = (id, role = "fallback", format = "rss") => ({
    id, role, format, verified: true, countries: ["GB"], interval: 10,
    url: "https://example.org/" + id, kind: "news", owners: [],
  });
  const registry = [
    source("stale"), source("failed"), source("fresh"), source("selected"),
    source("service", "service"), source("expiry", "publisher", "govuk-current-alerts"),
  ];
  const data = JSON.stringify({items:[{title:"Historical item",date:new Date(now - 1000).toISOString()}]});
  for (const s of registry) {
    const success = now - 40 * 60000 - (s.id === "fresh" ? 0 : 1);
    db.run("INSERT INTO feed_checks VALUES(?,?,?,?,?,?)",
      s.id, success, success, s.id === "selected" ? now : now+1, s.id==="failed"?0:1, data);
  }
  const fetched = [];
  const traced = {...db, all(sql,...params) {
    const rows = db.all(sql,...params);
    for (const row of rows) if (row.data) fetched.push(row.id);
    return rows;
  }};
  const checks = await poll(traced, registry, now, async () => {throw Error("offline")}, 12, undefined, [], true);
  assert.deepEqual(fetched.sort(), ["expiry","fresh","selected","service"]);
  assert.deepEqual(checks.map(c=>c.ok), [false,false,true,false,false,false]);
  assert.equal(checks[0].lastAttemptOk, true);
  assert.equal(checks[1].lastAttemptOk, false);
  assert.equal(checks[3].lastAttemptOk, false);
  assert.equal(checks[3].attempted, now);
  for (const c of checks.slice(2)) assert.deepEqual(c.data, JSON.parse(data));
  assert.equal(db.get("SELECT count(*) AS n FROM feed_checks WHERE data=?",data).n, registry.length);
});

test("scheduled polls keep large fresh news sets complete in bounded queries", async t => {
  const db = localDB(":memory:");
  t.after(() => db.close());
  const registry = Array.from({length:405}, (_,i)=>({
    id:"rss-"+i,role:"publisher",format:"atom",countries:["GB"],verified:true,
    kind:"company",interval:10,url:"https://example.org/"+i
  }));
  for (const s of registry) db.run("INSERT INTO feed_checks VALUES(?,?,?,?,?,?)",
    s.id,1,1,3000,1,JSON.stringify({items:[{title:s.id}]}));
  const sizes = [];
  const traced = {...db, all(sql,...params) {
    const rows=db.all(sql,...params);
    if (rows[0]?.data) sizes.push(rows.length);
    return rows;
  }};
  const result=await poll(traced,registry,2000,assert.fail,12,undefined,[],true);
  assert.deepEqual(sizes,[200,200,5]);
  assert.equal(result.length,registry.length);
  assert.ok(result.every(c=>c.ok && c.data.items[0].title===c.source.id));
});
