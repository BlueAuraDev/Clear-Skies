import test from "node:test";
import assert from "node:assert/strict";
import { ukBriefing } from "../src/uk-briefing.ts";
import { floodAreas, ukNotices } from "../server/uk-notices.mjs";
import { londonDay, snapshot } from "../server/forecast.mjs";
import { parseFeed } from "../server/feed.mjs";
import places from "../shared/places.json" with { type: "json" };
import feeds from "../shared/feeds.json" with { type: "json" };
import edition from "../shared/uk-edition.json" with { type: "json" };
import { disruptions, forecastRow } from "./tfl-fixture.mjs";
const minute = 60000;
const iso = (t) => new Date(t).toISOString();
const now = Date.parse("2027-07-12T12:10:00Z");
const blank = { day: "", checkedAt: "", stories: [] };
const base = (t = now) => ({
  now: t,
  at: iso(t),
  current: true,
  country: "GB",
  region: "",
  rows: new Map(),
});
const project = (checks) => {
  const forecast = snapshot({
    places: places.filter((p) =>
      checks.some((c) => c.source.owners.includes(p.id)),
    ),
    checks,
    now,
  });
  return {
    ...base(),
    notices: forecast.ukNotices,
    rows: new Map(forecast.rows.map((r) => [r.id, r])),
  };
};
const check = (id, body) => {
  const source = feeds.find((s) => s.id === id);
  return {
    source,
    ok: true,
    success: now,
    attempted: now,
    data: parseFeed(source, body, now),
  };
};
const hmrc = check(
  "hmrc-publisher",
  '<feed xmlns="http://www.w3.org/2005/Atom"><entry><title>Tax return deadline for households</title><link rel="alternate" href="https://www.gov.uk/government/news/example-tax-return"/><updated>2027-07-12T11:30:00Z</updated><summary>private test marker</summary></entry></feed>',
);

test("UK edition has a verified date, permitted links, scoped facts and explicit end times", () => {
  const t = Date.parse(edition.checkedAt);
  assert.equal(londonDay(t), edition.day);
  const stories = ukBriefing(base(t), edition);
  assert.equal(stories.length, edition.stories.length);
  assert.ok(stories.length > 0);
  for (const s of stories) {
    assert.ok(s.date && s.scope && s.headline && s.fact);
    assert.ok(!s.actionSource || s.action);
    assert.equal(londonDay(s.expires - 1), edition.day);
    assert.ok(
      !ukBriefing(base(s.expires), edition).some((i) => i.url === s.url),
    );
  }
  assert.deepEqual(ukBriefing(base(t - 1), edition), []);
  assert.deepEqual(ukBriefing(base(t + 86400000), edition), []);
});
test("editorial news stays separate from official facts and never rolls into a new UK day during BST", () => {
  const story = {
    ...edition.stories[0],
    publisher: "ITV News",
    url: "https://www.itv.com/news/example",
    topic: "world",
    expiresAt: "2027-07-13T08:00:00Z",
  };
  const review = {
    day: "2027-07-12",
    checkedAt: iso(now),
    stories: [
      story,
      story,
      { ...story, url: "https://www.itv.com.evil.example/news/x" },
    ],
  };
  const items = ukBriefing(base(now), review);
  assert.equal(items.length, 1);
  assert.match(items[0].origin, /Independent news/);
  assert.equal(
    ukBriefing(base(Date.parse("2027-07-12T22:59:59Z")), review).length,
    1,
  );
  assert.deepEqual(
    ukBriefing(base(Date.parse("2027-07-12T23:00:00Z")), review),
    [],
  );
  for (const change of [
    { country: "ZA" },
    { country: "AU" },
    { current: false },
    { at: iso(now - 20 * minute) },
    { at: "invalid" },
  ])
    assert.deepEqual(ukBriefing({ ...base(), ...change }, review), []);
});
test("registered GOV.UK Atom -> v3 -> briefing keeps dated evidence without guessing an action or copying the body", () => {
  const ctx = project([hmrc]);
  assert.equal(ctx.notices.length, 1);
  const [story] = ukBriefing(ctx, blank);
  assert.equal(story.topic, "money");
  assert.equal(story.publisher, "HMRC");
  assert.equal(story.action, undefined);
  assert.match(story.date, /Updated 12 Jul/);
  assert.equal(story.origin, "Official");
  assert.doesNotMatch(JSON.stringify([ctx.notices, story]), /test marker/);
  assert.deepEqual(
    ukBriefing({ ...ctx, personalLinks: [story.url] }, blank),
    [],
  );
  const source = ctx.rows.get("GB:hmrc").sources[0];
  source.freshForMinutes = 2;
  const later = now + 2 * minute;
  assert.deepEqual(
    ukBriefing({ ...ctx, now: later, at: iso(later) }, blank),
    [],
  );
  source.readState = "unavailable";
  assert.deepEqual(ukBriefing(ctx, blank), []);
});
test("department rules refuse unrelated, unlicensed, failed, foreign, old and future news and cap duplicate links", () => {
  const prepare = (extra) => ukNotices([{ ...hmrc, ...extra }], now, londonDay);
  const item = hmrc.data.items[0];
  for (const patch of [
    { role: "fallback" },
    { verified: false },
    { id: "other" },
    { licence: "unknown" },
    { url: "https://example.org/feed" },
  ])
    assert.deepEqual(prepare({ source: { ...hmrc.source, ...patch } }), []);
  assert.deepEqual(prepare({ ok: false }), []);
  for (const patch of [
    { title: "Administrative statistics" },
    { date: iso(now - 86400000) },
    { date: iso(now + 1) },
    { url: "https://example.com/government/news/story" },
    { url: "https://www.gov.uk/government/statistics/example" },
  ])
    assert.deepEqual(prepare({ data: { items: [{ ...item, ...patch }] } }), []);
  const items = [
    "scam emails",
    "Bus fares change",
    "PassportS for households",
  ].map((title, n) => ({ ...item, title, url: item.url + n }));
  assert.deepEqual(
    prepare({ data: { items: [...items, ...items] } }).map((n) => n.topic),
    ["scams", "transport", "government"],
  );
});
test("Environment Agency active area counts exclude withdrawals and expire independently without all-clear", () => {
  const rows = [1, 2, 2, 3, 4].map((severityLevel, i) => ({
    severityLevel,
    floodAreaID: "area" + i,
  }));
  const flood = check(
    "environment-agency-service",
    JSON.stringify({ items: rows }),
  );
  const ctx = project([flood]);
  const [s] = ukBriefing(ctx, blank);
  assert.match(
    s.headline,
    /1 severe flood warning, 2 flood warnings, 1 flood alert/,
  );
  assert.equal(s.scope, "England");
  assert.equal(s.action, undefined);
  assert.match(s.attribution, /Environment Agency/);
  assert.deepEqual(
    ukBriefing(
      { ...ctx, ...{ now: now + 20 * minute, at: iso(now + 20 * minute) } },
      blank,
    ),
    [],
  );
  for (const list of [
    [],
    [rows[4]],
    [rows[0], rows[0]],
    [{ severityLevel: 2 }],
    [{ severityLevel: 0, floodAreaID: "x" }],
  ])
    assert.equal(floodAreas(list), undefined);
});
test("same-day FSA evidence preserves distribution, both dates and publisher action and rejects future or old updates", () => {
  const foodAlert = {
    kind: "Recall",
    scope: "Wales and Scotland",
    published: "2027-07-10",
    updated: iso(now),
    action: "Compare the batch code.",
  };
  const story = {
    date: iso(now),
    title: "Example recall",
    url: "https://alerts.food.gov.uk/news-alerts/alert/example",
    foodAlert,
  };
  const ctx = base();
  ctx.rows.set("GB:fsa", {
    sources: [
      {
        name: "Food Standards Agency food alerts",
        role: "publisher",
        checkedAt: iso(now),
        ok: true,
        announcements: [story],
      },
    ],
  });
  const [result] = ukBriefing(ctx, blank);
  assert.equal(result.scope, foodAlert.scope);
  assert.match(result.date, /Published 10 Jul 2027.*Updated 12 Jul/);
  assert.equal(result.action, foodAlert.action);
  for (const date of [now - 86400000, now + 1]) {
    story.date = foodAlert.updated = iso(date);
    assert.deepEqual(ukBriefing(ctx, blank), []);
  }
});
test("London TfL is scoped, linked and omitted if featured personally, incomplete, expired or off-region", () => {
  const ctx = base(),
    row = forecastRow(disruptions(), now);
  ctx.rows.set(row.id, row);
  const [s] = ukBriefing(ctx, blank);
  assert.match(s.headline, /Central/);
  assert.equal(s.action, undefined);
  assert.equal(ukBriefing({ ...ctx, region: "LON" }, blank).length, 1);
  for (const changes of [
    { region: "WLS" },
    { personalLinks: [s.url] },
    { at: iso(now + 30 * minute), now: now + 30 * minute },
  ])
    assert.deepEqual(ukBriefing({ ...ctx, ...changes }, blank), []);
  row.sources[0].tflCoverageComplete = false;
  assert.deepEqual(ukBriefing(ctx, blank), []);
});
