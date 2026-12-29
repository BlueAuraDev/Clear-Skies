import test from "node:test";
import assert from "node:assert/strict";
import {
  rankHome,
  defaultWatchlist,
  isFarRegional,
  affectingLine,
} from "../src/watchlist.ts";
import { cardSentence, weatherName, askFoodShop, clearCount } from "../src/place-copy.ts";
import { currentServiceRow } from "../shared/incidents.mjs";

const now = Date.parse("2026-12-29T06:00:00Z");
const place = (id, name, extra = {}) => ({
  id,
  name,
  country: extra.country || "GB",
  sector: extra.sector || "retail",
  local: false,
  ...extra,
});
const row = (id, extra = {}) => ({
  id,
  level: 0,
  summary: "Nothing reported",
  action: "Nothing to do",
  use: "yes",
  source: "Official status page",
  checkedAt: new Date(now - 6 * 60000).toISOString(),
  news: [],
  sources: [],
  ...extra,
});

test("watchlist reassurance requires a current complete check for every saved service", () => {
  const a = place("hsbc", "HSBC"), b = place("amazon", "Amazon");
  const source = { name: "Official status page", kind: "status", ok: true, checkedAt: new Date(now).toISOString() };
  const clear = currentServiceRow(row(a.id, { sources: [source] }), now);
  const both = [a, b];
  const rows = new Map([[a.id, clear]]);
  assert.match(affectingLine([], rows), /Add/);
  assert.match(affectingLine([a], rows), /no current problems/);
  assert.match(affectingLine(both, rows), /can’t confirm/);
  for (const other of [
    row(b.id, { level: -1 }), row(b.id, { level: -2 }), row(b.id, { level: -4 }),
    row(b.id, { partial: true }), row(b.id, { reviewPending: true }),
    row(b.id, { sources: [{ ...source, matchingNewsPending: true }] }),
    currentServiceRow(row(b.id, { sources: [source] }), now, false),
    currentServiceRow(row(b.id, { sources: [source] }), now + 61 * 60000),
  ]) {
    rows.set(b.id, other);
    assert.deepEqual(clearCount(both, rows), { clear: 1, total: 2 });
    assert.match(affectingLine(both, rows), /can’t confirm/);
    assert.match(affectingLine([b], rows), /can’t confirm/);
  }
  rows.set(b.id, row(b.id, { level: -3 }));
  assert.match(affectingLine(both, rows), /local notices/);
  rows.set(a.id, row(a.id, { level: 2, partial: true }));
  assert.match(affectingLine(both, rows), /HSBC may need a look/);
});

test("watchlist places rank above far regional rail notices", () => {
  const yours = [
    place("hsbc", "HSBC UK", { sector: "finance" }),
    place("marks-spencer", "M&S", { sector: "food" }),
  ];
  const rail = place("GB:national-rail", "National Rail", { sector: "transport" });
  const tpe = place("GB:tpe", "TransPennine Express", { sector: "transport" });
  const rows = new Map([
    ["hsbc", row("hsbc", { level: 2, summary: "HSBC app is slow" })],
    ["marks-spencer", row("marks-spencer")],
    [
      "GB:national-rail",
      row("GB:national-rail", {
        level: 2,
        summary: "TransPennine Express disruption notice for Thursday",
        news: [{ title: "Industrial action to impact TransPennine Express", url: "https://www.nationalrail.co.uk/disruptions/tpe", date: new Date(now).toISOString(), source: "National Rail" }],
      }),
    ],
    ["GB:tpe", row("GB:tpe", { level: 2, summary: "TransPennine services disrupted" })],
  ]);
  const ranked = rankHome({
    places: [...yours, rail, tpe],
    rows,
    pins: ["hsbc", "marks-spencer"],
    country: "GB",
    region: "LON",
  });
  assert.deepEqual(
    ranked.yours.map((p) => p.id),
    ["hsbc", "marks-spencer"],
  );
  assert.equal(ranked.yours[0].id, "hsbc");
  assert.ok(!ranked.nationwide.some((p) => p.id === "GB:tpe" || p.id === "GB:national-rail"));
  assert.ok(ranked.hidden.some((p) => p.id === "GB:national-rail" || p.id === "GB:tpe"));
  assert.equal(isFarRegional(tpe, rows.get("GB:tpe"), "LON"), true);
});

test("nationwide grid issues can appear below the watchlist", () => {
  const neso = place("GB:neso", "NESO", { sector: "energy" });
  const rows = new Map([
    ["hsbc", row("hsbc")],
    [
      "GB:neso",
      row("GB:neso", {
        level: 2,
        summary: "National electricity system notice",
        sources: [{ impactGeography: { country: "GB", nationwide: true } }],
      }),
    ],
  ]);
  const ranked = rankHome({
    places: [place("hsbc", "HSBC UK", { sector: "finance" }), neso],
    rows,
    pins: ["hsbc"],
    country: "GB",
    region: "LON",
  });
  assert.deepEqual(ranked.nationwide.map((p) => p.id), ["GB:neso"]);
});

test("spec cards use weather names and a sourced sentence", () => {
  const p = place("marks-spencer", "M&S", { sector: "food" });
  const r = row("marks-spencer", {
    level: 2,
    source: "M&S",
    summary: "Online orders paused",
  });
  assert.equal(weatherName(2), "Rain");
  assert.match(cardSentence(p, r), /M&S|Marks & Spencer/);
  assert.match(cardSentence(p, r), /isn't working properly|not thought to be affected/);
  assert.doesNotMatch(cardSentence(p, r), /hack|breach|attack|stolen/i);
  assert.match(askFoodShop([p], new Map([[p.id, r]])), /Marks & Spencer|M&S/);
  assert.match(affectingLine([p], new Map([[p.id, r]])), /look/);
  assert.ok(defaultWatchlist.GB.includes("hsbc"));
  assert.ok(defaultWatchlist.ZA.includes("ZA:cape-town-electricity"));
  assert.ok(defaultWatchlist.AU.includes("AU:bom"));
});
