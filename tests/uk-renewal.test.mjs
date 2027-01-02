import test from "node:test";
import assert from "node:assert/strict";
import { prepare, validateEdition } from "../scripts/uk-edition.mjs";
import { actionCards, ukBriefing } from "../src/uk-briefing.ts";
import edition from "../shared/uk-edition.json" with { type: "json" };

const time = Date.parse("2027-05-07T12:00:00Z");
const sample = {
  comparison: prepare(time).comparison,
  day: "2027-05-07",
  checkedAt: "2027-05-07T11:59:00Z",
  stories: [
    {
      publisher: "Ofgem",
      topic: "money",
      headline: "Compare current tariff rates",
      fact: "A change to unit rates applies to specific tariffs.",
      scope: "Great Britain",
      regions: ["LON", "SCT"],
      pair: "energy",
      url: "https://www.ofgem.gov.uk/example",
      action: "Compare your tariff.",
      date: "Published 7 May 2027",
      expiresAt: "2027-05-07T14:00:00Z",
    },
    {
      publisher: "GOV.UK",
      topic: "government",
      headline: "Check eligibility for support",
      scope: "England",
      regions: ["LON"],
      pair: "energy",
      url: "https://www.gov.uk/example",
      fact: "The example has a residency condition.",
      action: "Check local dates.",
      date: "Updated 6 May 2027",
      expiresAt: "2027-05-07T23:00:00Z",
    },
  ],
};
const verify = (e, previous) =>
  validateEdition(
    { ...e, comparison: prepare(time, previous).comparison },
    { now: time, renew: true, previous },
  );
const change = (patch) => ({
  ...sample,
  stories: [{ ...sample.stories[0], ...patch }],
});
const cards = (region, now = time, review = sample) =>
  actionCards(
    ukBriefing(
      {
        region,
        now,
        at: new Date(now).toISOString(),
        current: true,
        country: "GB",
        rows: new Map(),
      },
      review,
    ),
  );

test("UK preparation uses the London day and has no carried stories, review timestamp or implied expiry", () => {
  const template = prepare(Date.parse("2027-05-06T23:15:00Z"));
  assert.equal(template.day, "2027-05-07");
  assert.equal(template.checkedAt, "");
  assert.equal(template.stories[0].headline, "");
  assert.equal(template.stories[0].expiresAt, "");
  assert.throws(() => verify(template));
  assert.equal(verify(sample).stories.length, 2);
  assert.ok(validateEdition(edition));
});
test("UK renewal rejects stale reviews, future dates, invalid dates, excessive lifetimes and unknown fields", () => {
  for (const patch of [
    { day: "2027-05-06" },
    { checkedAt: "2027-05-07T12:01:00Z" },
    { checkedAt: "2027-05-06T20:00:00Z" },
    { unknown: true },
    { stories: [] },
  ]) {
    assert.throws(() => verify({ ...sample, ...patch }));
  }
  for (const patch of [
    { expiresAt: sample.checkedAt },
    { expiresAt: "2027-05-07T11:59:59Z" },
    { expiresAt: "2027-05-07T23:00:01Z" },
    { expiresAt: "bad" },
    { date: "Published 30 Feb 2027" },
    { date: "Published 8 May 2027" },
    { regions: ["QLD"] },
    { regions: ["LON", "LON"] },
    { action: "" },
    { context: true },
    { type: "critical" },
    { fact: "<img>" },
  ])
    assert.throws(() => verify(change(patch)));
});
test("UK renewal refuses copied headlines and recycled claims even when punctuation or URL changes", () => {
  const old = {
    ...sample,
    day: "2027-05-06",
    checkedAt: "2027-05-06T10:00:00Z",
  };
  assert.throws(
    () =>
      verify(
        change({
          headline: "Compare CURRENT tariff rates!",
          fact: "New text.",
        }),
        old,
      ),
    /previous-day/,
  );
  assert.throws(
    () =>
      verify(
        change({
          headline: "Another heading",
          url: "https://www.ofgem.gov.uk/other",
        }),
        old,
      ),
    /current summary/,
  );
  assert.throws(() => verify(sample, sample), /new review/);
  assert.doesNotThrow(() =>
    verify(
      change({
        headline: "Example new announcement",
        fact: "A verified update applies today.",
      }),
      old,
    ),
  );
});
test("UK renewal enforces approved links and territory, prevents duplicate sources and ambiguous pairings", () => {
  for (const url of [
    "http://www.ofgem.gov.uk/example",
    "https://www.ofgem.gov.uk.invalid/example",
    "https://example@www.ofgem.gov.uk/a",
    "https://www.ofgem.gov.uk/a?track=x",
    "javascript:alert(1)",
  ])
    assert.throws(() => verify(change({ url })));
  for (const patch of [
    { publisher: "Unapproved" },
    { topic: "weather", regions: undefined, pair: undefined },
    { topic: "scams" },
    { pair: "other" },
  ])
    assert.throws(() => verify(change(patch)));
  assert.throws(
    () =>
      verify({ ...sample, stories: [...sample.stories, sample.stories[0]] }),
    /Duplicate source/,
  );
});
test("A household card drops each individual claim and action on independent expiry or scope change", () => {
  const together = cards("LON");
  assert.equal(together.cards.length, 1);
  assert.deepEqual(
    together.cards[0].map((s) => s.publisher),
    ["Ofgem", "GOV.UK"],
  );
  assert.equal(cards("SCT").cards[0].length, 1);
  assert.equal(cards("WLS").cards.length, 0);
  const later = cards("LON", Date.parse(sample.stories[0].expiresAt));
  assert.deepEqual(
    later.cards.flat().map((s) => s.action),
    ["Check local dates."],
  );
  assert.equal(
    cards("LON", Date.parse(sample.stories[1].expiresAt)).cards.length,
    0,
  );
});
test("UK digest limits routine cards without losing additional evidence or downgrading urgent notices", () => {
  const first = cards("SCT").cards[0][0];
  const group = actionCards([
    ...Array.from({ length: 6 }, (_, i) => ({
      ...first,
      pair: undefined,
      headline: String(i),
    })),
    { ...first, pair: undefined, severe: true },
    { ...first, context: true },
    { ...first, topic: "positive" },
  ]);
  assert.ok(group.cards.flat().some((s) => s.severe));
  assert.equal(group.extra.length, 3);
  assert.ok(group.extra.some((s) => s.topic === "positive"));
});

test("Stored comparison rejects recycled copy in a shallow checkout without reading Git history", () => {
  const prior = {
    ...sample,
    day: "2027-05-06",
    checkedAt: "2027-05-06T12:00:00Z",
  };
  const draft = { ...sample, comparison: prepare(time, prior).comparison };
  assert.throws(() => validateEdition(draft, { now: time }), /previous-day/);
  assert.throws(
    () =>
      validateEdition(
        { ...draft, comparison: sample.comparison },
        { now: time, previous: prior, renew: true },
      ),
    /does not match/,
  );
  assert.throws(
    () =>
      validateEdition(
        { ...draft, comparison: { ...draft.comparison, forDay: prior.day } },
        { now: time },
      ),
    /new comparison/,
  );
  assert.equal(prepare(time, draft).comparison, draft.comparison);
});
