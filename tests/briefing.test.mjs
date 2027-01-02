import test from "node:test";
import assert from "node:assert/strict";
import { answer, highlights, lineSummary } from "../src/briefing.ts";
import { morningBriefing } from "../src/morning-briefing.ts";
import { transportReferences } from "../src/transport-references.ts";
import { placeLabel } from "../src/watchlist.ts";
import { currentServiceRow } from "../shared/incidents.mjs";
import places from "../shared/places.json" with { type: "json" };

const at = "2026-12-25T11:00:00Z",
  now = Date.parse(at);
const source = {
  kind: "company",
  pageRead: true,
  name: "Official notices",
  checkedAt: at,
  ok: true,
  role: "service",
  url: "https://www.hsbc.co.uk/service-status/",
  freshForMinutes: 15,
};
function context(country, rows = [], ids = [], region = "") {
  const local = places.filter((p) => p.country === country);
  return {
    country,
    region,
    now,
    at,
    current: true,
    places: local,
    label: placeLabel,
    saved: local.filter((p) => ids.includes(p.id)),
    items: [],
    refs: [],
    rows: new Map(rows.map((r) => [r.id, currentServiceRow(r, now)])),
  };
}

test("provider answers quote only the checked component and expire on both clocks", () => {
  const bank = {
    id: "hsbc",
    level: -4,
    checkedAt: at,
    source: source.name,
    sources: [
      {
        ...source,
        bulletins: [
          { label: "Mobile banking", detail: "Sign-in intermittent" },
          { label: "Online banking", detail: "Available" },
        ],
      },
    ],
  };
  const ctx = context("GB", [bank], ["hsbc"]);
  const q = "Is my bank app working?";
  const result = answer(q, ctx);
  assert.match(result.text, /Sign-in intermittent/);
  assert.doesNotMatch(result.text, /Online banking/);
  assert.equal(result.links[0].checkedAt, at);
  assert.equal(result.links[0].url, source.url);
  for (const changed of [
    { now: now + 16 * 60000 },
    { at: new Date(now - 1200000).toISOString() },
    { current: false },
  ])
    assert.doesNotMatch(
      answer(q, { ...ctx, ...changed }).text,
      /Sign-in intermittent|Available/,
    );
  assert.doesNotMatch(answer("HSBC ATM", ctx).text, /Mobile banking/);
  assert.doesNotMatch(answer("HSBC tomorrow", ctx).text, /Mobile banking/);
  assert.match(answer("Is Eon working?", ctx).title, /E\.ON Next/);
  assert.equal(answer("HSBC", context("AU")).place, undefined);
  assert.equal(answer("Eskom", context("ZA")).place.id, "ZA:eskom");
  assert.equal(
    answer("My power", context("GB", [], ["GB:ukpn", "GB:neso"], "SCT")).place
      .id,
    "GB:neso",
  );
});

test("only today's dated, scoped National Rail evidence can answer a holiday timetable question", () => {
  const url = "https://www.nationalrail.co.uk/travel-information/example/";
  const timetable = {
    label: "ScotRail · published notice",
    detail: "No ScotRail trains on 25 December 2026.",
    url,
  };
  function ask(
    bulletin,
    stamp = at,
    query = "Are ScotRail trains running today?",
  ) {
    const ctx = context("GB", [
      {
        id: "GB:national-rail",
        level: -4,
        source: source.name,
        checkedAt: stamp,
        sources: [
          {
            ...source,
            url: "https://www.nationalrail.co.uk/train-operator-status/",
            checkedAt: stamp,
            bulletins: [
              { label: "ScotRail", detail: "Good service on ScotRail" },
              bulletin,
            ],
          },
        ],
      },
    ]);
    return answer(query, { ...ctx, now: Date.parse(stamp), at: stamp });
  }
  assert.equal(ask(timetable).text, timetable.detail);
  assert.equal(
    ask(timetable, at, "ScotRail on 25 December 2026?").text,
    timetable.detail,
  );
  assert.equal(ask(timetable).links[0].url, url);
  assert.match(ask(timetable).title, /Planned/);
  for (const result of [
    ask({ ...timetable, url: "https://elsewhere.invalid/disruptions/test/" }),
    ask(timetable, "2026-12-26T00:00:00Z"),
    ask({ ...timetable, detail: "Good service on ScotRail" }),
    ask(timetable, at, "Trains in Scotland?"),
  ]) {
    assert.doesNotMatch(result.text, /Good service|No ScotRail trains/);
  }
  assert.match(
    ask(
      { ...timetable, detail: "No ScotRail trains on 1 January 2027." },
      "2027-01-02T00:01:00Z",
    ).text,
    /cannot confirm/,
  );
});

test("saved stops stay reference-only and bus numbers match exactly", () => {
  const refs = transportReferences.filter(
    (r) => r.code === "490001281A" || r.code === "SRH",
  );
  const ctx = { ...context("GB"), refs };
  const result = answer("Is my 109 bus running?", ctx);
  assert.equal(result.links.length, 1);
  assert.match(result.links[0].name, /Stop A/);
  assert.match(result.title, /unverified/);
  assert.equal(answer("bus 10", ctx).links, undefined);
  assert.match(answer("my trains", ctx).links[0].name, /Streatham Hill/);
  assert.equal(answer("my trains", context("AU")).links, undefined);
});

test("briefing keeps classified independent conflicts, excludes unrelated services, collapses repeated evidence", () => {
  const ctx = context("GB", [], ["hsbc"]);
  const news = {
    ...source,
    kind: "news",
    name: "Independent",
    url: "https://news.example/latest",
    pageRead: false,
  };
  const status = {
    ...source,
    kind: "status",
    pageRead: false,
    indicator: "none",
  };
  ctx.rows.set("hsbc", {
    id: "hsbc",
    level: 1,
    currentIndependentOutageReport: true,
    checkedAt: at,
    source: news.name,
    evidence: news.url,
    news: [{ source: news.name, url: news.url }],
    summary: "Possible interruption",
    sources: [status, news],
  });
  const brief = morningBriefing({
    ...ctx,
    region: ctx.places,
    online: true,
    collectedAt: at,
  });
  const items = brief.relevantGroups.flatMap((g) => g.items);
  assert.equal(items.length, 1);
  const item = items[0];
  assert.deepEqual(
    highlights([
      item,
      item,
      { ...item, saved: false, sourceUrl: "https://other.example/" },
      {
        ...item,
        providerId: "GB:national-rail",
        detail: "Unrelated rail notice",
      },
    ]),
    [item],
  );
  const result = answer("HSBC", { ...ctx, items });
  assert.match(result.text, /has not confirmed/);
  assert.deepEqual(
    result.links.map((l) => l.url),
    [news.url, status.url],
  );
});

test("TfL summaries merge duplicate descriptions and retain named planned work without inferring operation", () => {
  const report =
    "TfL reports Central · Minor Delays, Piccadilly · Part Closure, Piccadilly · Part Closure (planned work).";
  assert.equal(
    lineSummary(report),
    "Central · Minor Delays, Piccadilly · Part Closure (planned work).",
  );
  assert.equal(
    lineSummary(report, "piccadilly line"),
    "Piccadilly · Part Closure (planned work).",
  );
  assert.match(lineSummary(report, "jubilee line"), /can’t verify/);
});
