import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import coverage from "../shared/coverage-all.json" with { type: "json" };
import places from "../shared/places.json" with { type: "json" };
import feeds from "../shared/feeds.json" with { type: "json" };
import replay from "../shared/replay.json" with { type: "json" };
import initial from "../shared/first-forecast.json" with { type: "json" };
import { matches, collect, poll } from "../server/collect.mjs";
import {
  blank,
  quiet,
  describe,
  banned,
  commonNotes,
} from "../server/public-copy.mjs";
import { snapshot, titleFor } from "../server/forecast.mjs";
import { classify } from "../server/classify.mjs";
import { parseFeed } from "../server/feed.mjs";
import { localDB } from "../server/local-db.mjs";
import { api } from "../server/api.mjs";
const legacy =
  "marks-spencer co-op tesco sainsburys asda boots john-lewis next amazon cox-cox barclays hsbc lloyds natwest monzo octopus bt ee vodafone govuk".split(
    " ",
  );
test("directory preserves legacy IDs, all sectors, labels, licence notes and local placeholders", () => {
  assert.equal(places.filter((p) => p.country !== "WW").length, 644);
  assert.equal(new Set(places.map((p) => p.id)).size, places.length);
  assert.ok(legacy.every((id) => places.some((p) => p.id === id)));
  assert.equal(
    new Set(places.filter((p) => p.country !== "WW").map((p) => p.sector)).size,
    14,
  );
  assert.equal(places.filter((p) => p.local).length, 9);
  assert.equal(initial.rows.length, places.filter((p) => !p.local).length);
  for (const p of places.filter((p) => p.coverage === "Service feed and news"))
    assert.ok(
      feeds.some(
        (f) => f.role === "service" && f.verified && f.owners.includes(p.id),
      ),
      p.name,
    );
  assert.equal(new Set(feeds.map((s) => s.url)).size, feeds.length);
  for (const o of coverage.organisations) {
    const registered = feeds.filter((s) =>
      s.owners.includes(o.existing_place_id || o.uid),
    );
    for (const s of registered)
      for (const note of o.licence_notes) assert.ok(s.licences.includes(note));
  }
});
const ambiguous = [
  ["next", "the next outage", "Fashion retailer Next issues an update"],
  ["three", "three mobile phones", "Three UK issues a service notice"],
  ["sky", "the sky was grey", "Sky broadband customers report delays"],
  ["ee", "the word EE in a puzzle", "EE mobile services may be slow"],
  [
    "shell-uk",
    "a shell found on the beach",
    "Shell UK says some forecourts are closed",
  ],
  ["co-op", "workers launch a local co-op", "Co-op Food reports delays"],
  ["wise", "a wise money decision", "Wise money transfer reports delays"],
  ["boots", "walking boots need repair", "Boots pharmacy reports delays"],
  ["esso", "a writer named Esso", "Esso petrol stations report delays"],
  ["monzo", "an artist named Monzo", "Monzo Bank reports delays"],
];
test("ambiguous names need company context", () => {
  for (const [id, no, yes] of ambiguous) {
    const p = places.find((p) => p.oldId === id);
    assert.equal(matches(p, { title: no }), false, no);
    assert.equal(matches(p, { title: yes }), true, yes);
  }
});
test("all five example levels use the production rules, and group listings with the same published incident", () => {
  assert.deepEqual(
    replay.frames.map((f) => f.rows[0].level),
    [0, 1, 2, 3, 4],
  );
  assert.equal(replay.frames[2].groups.length, 1);
  assert.equal(replay.frames[2].groups[0].providers.length, 3);
  assert.equal(
    commonNotes(replay.places, replay.frames[2].rows.slice(0, 2)).length,
    1,
  );
});
test("templates, fixtures, fallbacks and emitted forecast copy pass the wording filter", () => {
  const source = feeds[0];
  const prose = (r) =>
    [
      r.summary,
      r.unknown,
      r.action,
      r.confidence,
      r.source,
      ...r.news.map((s) => s.title),
    ].join(" ");
  for (const p of places) {
    assert.ok(!banned.test(prose(blank(p))));
    assert.ok(!banned.test(JSON.stringify(quiet(p, source))));
  }
  for (const v of [initial, ...replay.frames])
    for (const r of v.rows) {
      assert.ok(!banned.test(prose(r)), r.id);
      if (r.level === 2)
        assert.doesNotMatch(
          [r.summary, r.unknown, r.action].join(" "),
          /security|password|personal details/i,
        );
    }
  for (const file of [
    "src/main.tsx",
    "src/CountryOverview.tsx",
    "src/Personal.tsx",
    "src/types.ts",
    "src/password.ts",
    "shared/replay.json",
  ])
    assert.ok(
      !banned.test(
        readFileSync(new URL("../" + file, import.meta.url), "utf8"),
      ),
      file,
    );
  assert.equal(
    titleFor({ title: "A breach reported" }),
    "Read the publisher’s update",
  );
  for (const p of places.filter((p) => p.watch || p.coverage === "News only"))
    assert.equal(
      quiet(p, { ...source, kind: "status", role: "service" }).level,
      -2,
    );
});
test("mocked JSON classifier clears pending, shares a story between places, and records history", async () => {
  const db = localDB(":memory:"),
    now = Date.parse("2026-12-13T08:00:00Z");
  const chosen = places.filter((p) => ["monzo", "tesco"].includes(p.id));
  const feed = feeds.find((f) => f.id === "bbc"),
    item = {
      title: "Monzo Bank and Tesco report possible payment delays",
      date: new Date(now).toISOString(),
      url: "https://example.org/story",
      excerpt: "",
    };
  const opts = {
    now,
    places: chosen,
    feeds: [feed],
    read: async () => ({ items: [item] }),
  };
  const pending = await collect(db, {}, opts);
  assert.ok(pending.rows.every((r) => r.level === -1));
  let calls = 0;
  opts.classify = (env, i, ps, s) =>
    classify(
      { XAI_MODEL: "mock", XAI_API_KEY: "fixture" },
      i,
      ps,
      s,
      async () => {
        calls++;
        return Response.json({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  reports: ps.map((p) => ({
                    organisation: p.id,
                    kind: "outage",
                    can_use: "partly",
                    data_at_risk: "no",
                    action: "nothing",
                    summary: "some payments may be slow.",
                    unknown: "The timing is unclear.",
                    next_step: "Check the service page.",
                  })),
                }),
              },
            },
          ],
        });
      },
    );
  const classified = await collect(db, {}, opts);
  assert.ok(classified.rows.every((r) => r.level === 1 && !r.partial));
  assert.equal(calls, 1);
  await collect(db, {}, opts);
  assert.equal(calls, 1);
  assert.equal(db.get("SELECT count(*) n FROM events").n, 2);
  assert.equal(db.get("SELECT count(*) n FROM organisations").n, 2);
  db.close();
});
test("unverified URLs are never polled and public feed reads are staggered", async () => {
  const db = localDB(":memory:"),
    hit = [];
  const registry = Array.from({ length: 60 }, (_, i) => ({
    ...feeds[0],
    id: "s" + i,
    verified: i !== 0,
  }));
  await poll(
    db,
    registry,
    1000000,
    async (s) => {
      hit.push(s.id);
      return { items: [] };
    },
    8,
  );
  await poll(
    db,
    registry,
    1000001,
    async (s) => {
      hit.push(s.id);
      return { items: [] };
    },
    8,
  );
  assert.equal(hit.length, 16);
  assert.equal(new Set(hit).size, 16);
  assert.ok(!hit.includes("s0"));
  db.close();
});
test("service API adapters distinguish transport disruption, flood notices and food news", () => {
  const tfl = feeds.find(
    (s) => s.owners.includes("GB:tfl") && s.role === "service",
  );
  assert.equal(
    parseFeed(tfl, '[{"lineStatuses":[{"statusSeverity":10}]}]').indicator,
    "none",
  );
  assert.equal(
    parseFeed(tfl, '[{"lineStatuses":[{"statusSeverity":6}]}]').indicator,
    "minor",
  );
  const flood = feeds.find((s) => s.owners.includes("GB:ea-floods"));
  assert.equal(
    parseFeed(flood, '{"items":[{"severityLevel":2}]}').indicator,
    "advisory",
  );
  const fsa = feeds.find(
    (s) => s.owners.includes("GB:fsa") && s.role === "publisher",
  );
  assert.throws(() => parseFeed(fsa, "{}"));
});
test("correction rate limit is atomic and gives a retry time", async () => {
  const db = localDB(":memory:");
  let response;
  for (let i = 0; i < 11; i++)
    response = await api(
      new Request("http://localhost/api/corrections", {
        method: "POST",
        headers: {
          Origin: "http://localhost",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ id: "monzo", message: "Check the date." }),
      }),
      db,
    );
  assert.equal(response.status, 429);
  assert.equal(response.headers.get("retry-after"), "60");
  assert.equal(db.get("SELECT count(*) n FROM corrections").n, 10);
  db.close();
});
