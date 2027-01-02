import test from "node:test";
import assert from "node:assert/strict";
import { localDB } from "../server/local-db.mjs";
import { collect, matches, readSnapshot } from "../server/collect.mjs";
import registry from "../shared/feeds.json" with { type: "json" };
import { parseFeed } from "../server/feed.mjs";
import { banned, classify, describe } from "../server/classify.mjs";
import { api } from "../server/api.mjs";
import places from "../shared/places.json" with { type: "json" };
const defaults = {
  feeds: registry.filter((s) => ["bbc", "monzo-service"].includes(s.id)),
  places: places.filter((p) => ["monzo", "tesco"].includes(p.id)),
};
const run = (db, env, options) => collect(db, env, { ...defaults, ...options });
const now = Date.parse("2026-12-13T10:00:00Z");
const story = {
  date: "2026-12-13T09:00:00Z",
  title: "Monzo Bank reports some card payments are delayed",
  excerpt: "",
  url: "https://www.bbc.co.uk/news/example",
};
const report = {
  organisation: "monzo",
  kind: "outage",
  can_use: "partly",
  data_at_risk: "no",
  action: "nothing",
  summary: "some card payments may be delayed.",
  unknown: "It is unclear when this will end.",
  next_step: "Check the service page before paying.",
};
const read = async (s) => ({
  items: s.id === "bbc" ? [story] : [],
  indicator: "none",
});
const fake = async () => ({ reports: [report] });
const row = (view, id) => view.rows.find((r) => r.id === id);
test("expanded directory, dated daily summary, per-item cache, news-only ceiling", async () => {
  const db = localDB(":memory:");
  let calls = 0;
  const options = {
    now,
    read,
    classify: async () => {
      calls++;
      return fake();
    },
  };
  const v = await run(db, {}, options);
  assert.equal(v.rows.length, 2);
  assert.equal(v.daily.quiet, 0);
  assert.equal(row(v, "tesco").level, -1);
  assert.equal(v.daily.updates, 1);
  assert.equal(row(v, "monzo").level, 1);
  assert.equal(row(v, "monzo").news[0].title, story.title);
  await run(db, {}, options);
  assert.equal(calls, 1);
  assert.ok(db.get("SELECT id FROM snapshots WHERE id=?", "2026-12-13"));
  db.close();
});
test("unavailable sources retain last check without a new clear", async () => {
  const db = localDB(":memory:");
  const first = await run(db, {}, { now, read, classify: fake });
  const failed = await run(
    db,
    {},
    {
      now: now + 1800000,
      read: async () => {
        throw Error("offline");
      },
    },
  );
  assert.equal(row(failed, "monzo").checkedAt, row(first, "monzo").checkedAt);
  assert.ok(row(failed, "monzo").partial);
  assert.equal(row(failed, "tesco").level, -1);
  assert.equal(failed.daily.clear, 0);
  db.close();
});
test("missing classifier or invalid output leaves a matching item pending, then retries", async () => {
  const db = localDB(":memory:");
  const v = await run(db, {}, { now, read });
  assert.equal(row(v, "monzo").level, -1);
  assert.equal(row(v, "monzo").checkedAt, null);
  assert.equal(db.get("SELECT COUNT(*) AS n FROM cache").n, 0);
  assert.equal(
    row(await run(db, {}, { now, read, classify: fake }), "monzo").level,
    1,
  );
  db.close();
});
test("current official service problems reach Rain and ended incidents are removed", async () => {
  const db = localDB(":memory:");
  const result = await run(
    db,
    {},
    {
      now,
      read: async (s) => ({
        items: s.id === "monzo-service" ? [story] : [],
        indicator: s.id === "monzo-service" ? "minor" : "none",
      }),
      classify: fake,
    },
  );
  assert.equal(row(result, "monzo").level, 2);
  const resolved = await run(
    db,
    {},
    { now: now + 600000, read: async () => ({ items: [], indicator: "none" }) },
  );
  assert.equal(row(resolved, "monzo").level, 0);
  db.close();
});
test("competing collector cannot enter a live lease", async () => {
  const db = localDB(":memory:");
  db.run("INSERT INTO lease VALUES(1,?,?)", "existing", now + 10000);
  assert.equal(await run(db, {}, { now, read, classify: fake }), null);
  assert.equal(await readSnapshot(db), null);
  db.close();
});
test("a scheduled retry skips a completed slot and recovers a missed one", async (t) => {
  const db = localDB(":memory:");
  t.after(() => db.close());
  const scheduled = (minutes) => {
    const time = now + minutes * 60000;
    return run(
      db,
      {},
      { now: time, scheduledTime: time, read, classify: fake },
    );
  };
  const first = await scheduled(0);
  assert.equal((await scheduled(5)).at, first.at);
  assert.equal(
    db.get(
      "SELECT count(*) AS n FROM operations_log WHERE action='Forecast refreshed'",
    ).n,
    1,
  );
  const recovered = await scheduled(15);
  assert.equal(Date.parse(recovered.at), now + 15 * 60000);
  assert.equal(Date.parse((await scheduled(20)).at), now + 20 * 60000);
});
test("a stalled scheduled run cannot overwrite its successful retry", async (t) => {
  const db = localDB(":memory:");
  t.after(() => db.close());
  const retryTime = now + 5 * 60000;
  let retry;
  const stages = [];
  const stalled = await run(
    db,
    {},
    {
      now,
      scheduledTime: now,
      onStage: stage => stages.push(stage),
      read: async () => {
        retry ??= run(
          db,
          {},
          { now: retryTime, scheduledTime: retryTime, read, classify: fake },
        );
        await retry;
        return { items: [], indicator: "none" };
      },
    },
  );
  assert.equal(stalled, null);
  assert.ok(stages.includes("publish-superseded"));
  assert.ok(!stages.includes("published"));
  assert.equal(Date.parse((await readSnapshot(db)).at), retryTime);
  assert.equal(
    db.get("SELECT min(attempted) AS oldest FROM feed_checks").oldest,
    retryTime,
  );
  assert.equal(
    db.get(
      "SELECT count(*) AS n FROM events WHERE observed=?",
      new Date(now).toISOString(),
    ).n,
    0,
  );
});
test("stale and unrelated stories do not become reports", async () => {
  const db = localDB(":memory:");
  let calls = 0;
  const v = await run(
    db,
    {},
    {
      now,
      read: async (s) => ({
        items: s.kind === "status" ? [] : [{ ...story, date: "2025-05-13" }],
        indicator: "none",
      }),
      classify: async () => {
        calls++;
        return fake();
      },
    },
  );
  assert.equal(calls, 0);
  assert.equal(v.daily.clear, 1);
  const next = places.find((p) => p.id === "next");
  assert.ok(!matches(next, { title: "The next outage", excerpt: "" }));
  assert.ok(
    matches(next, {
      title: "Fashion retailer Next says orders are delayed",
      excerpt: "",
    }),
  );
  db.close();
});
test("parse only actual feeds and valid status documents", () => {
  assert.throws(() =>
    parseFeed({ kind: "news" }, "<html>Access denied</html>"),
  );
  assert.throws(() => parseFeed({ kind: "status" }, "{}"));
  const rss =
    "<rss><channel><item><title>A &amp; B</title><link>https://example.org/</link><pubDate>Sun, 13 Dec 2026 08:00:00 GMT</pubDate></item></channel></rss>";
  assert.equal(parseFeed({ kind: "news" }, rss).items[0].title, "A & B");
});
test("LLM output must match schema, candidates and wording rules", async () => {
  const run = (result) =>
    classify(
      { XAI_API_KEY: "fixture", XAI_MODEL: "fixture" },
      story,
      [{ id: "monzo", name: "Monzo" }],
      { name: "News" },
      async () =>
        Response.json({
          choices: [{ message: { content: JSON.stringify(result) } }],
        }),
    );
  await assert.rejects(run({ reports: [{}] }));
  await assert.rejects(
    run({ reports: [{ ...report, organisation: "wrong" }] }),
  );
  assert.deepEqual(await run({ reports: [report] }), { reports: [report] });
  for (const kind of ["outage", "possible_security", "customer_details"]) {
    const out = describe(
      {
        ...report,
        kind,
        data_at_risk: "may_be",
        summary: "hack",
        next_step: "attack",
        unknown: "breach",
      },
      { kind: "company", name: "The service" },
    );
    assert.equal(banned.test(JSON.stringify(out)), false);
    assert.equal(
      out.level,
      { outage: 2, possible_security: 3, customer_details: 4 }[kind],
    );
  }
});
test("corrections require same origin and a real organisation", async () => {
  const db = localDB(":memory:");
  const req = (origin, id) =>
    new Request("http://localhost/api/corrections", {
      method: "POST",
      headers: { origin, "content-type": "application/json" },
      body: JSON.stringify({ id, message: "Please check the time." }),
    });
  assert.equal((await api(req("http://example.org", "monzo"), db)).status, 403);
  assert.equal((await api(req("http://localhost", "nope"), db)).status, 400);
  assert.equal((await api(req("http://localhost", "monzo"), db)).status, 201);
  db.close();
});
test("a source asking for more time is skipped until its retry time", async () => {
  const db = localDB(":memory:");
  let calls = 0;
  const wait = async (s) => {
    if (s.id === "bbc") {
      calls++;
      throw Object.assign(Error("Busy"), { retryAt: now + 3600000 });
    }
    return { items: [], indicator: "none" };
  };
  await run(db, {}, { now, read: wait });
  await run(db, {}, { now: now + 600000, read: wait });
  assert.equal(calls, 1);
  db.close();
});

test("collector diagnostics preserve normal results and are limited to stages/counts", async () => {
  const plain = localDB(":memory:");
  const instrumented = localDB(":memory:");
  try {
    const expected = await run(plain, {}, { now, read, classify: fake });
    const stages = [];
    const actual = await run(instrumented, {}, { now, read, classify: fake,
      onStage(stage, counts) {
        stages.push([stage, counts]);
        if (stage === "register-finished") throw Error("diagnostic sink failure");
      },
    });
    assert.deepEqual(actual, expected);
    assert.deepEqual(await readSnapshot(instrumented), expected);
    assert.deepEqual(stages.map(([stage]) => stage), [
      "lease-acquiring", "slot-check", "register-start", "register-finished", "poll-start",
      "poll-selected", "poll-finished", "classify-start", "classify-finished",
      "render-start", "publish-start", "published", "cleanup-start", "cleanup-finished",
    ]);
    assert.deepEqual(stages.find(([stage]) => stage === "published")[1],
      { rows: expected.rows.length, collectedAt: expected.at });
    const counts = stages.find(([stage]) => stage === "poll-finished")[1];
    assert.equal(counts.budgetReached, false);
    assert.equal(counts.attempted, counts.settled);
    assert.equal(JSON.stringify(stages).includes(story.url), false);
    const slot = [];
    assert.equal((await run(instrumented, {}, { now: now + 300000, scheduledTime: now + 300000, read, onStage: s => slot.push(s) })).at, expected.at);
    assert.deepEqual(slot, ["lease-acquiring", "slot-check", "slot-already-current"]);
    instrumented.run("INSERT INTO lease VALUES(1,?,?)", "another", now + 10000);
    const skipped = [];
    assert.equal(await run(instrumented, {}, { now, read, onStage: s => skipped.push(s) }), null);
    assert.deepEqual(skipped, ["lease-acquiring", "lease-skipped"]);
  } finally {
    plain.close();
    instrumented.close();
  }
});
