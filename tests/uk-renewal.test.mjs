import { createServer } from "vite";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { parseHTML } from "linkedom";
import { nextStep } from "../src/briefing.ts";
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
      headline: "Variable tariff rates are changing",
      fact: "A change to unit rates applies to specific tariffs.",
      scope: "Great Britain",
      regions: ["LON", "SCT"],
      pair: "energy",
      url: "https://www.ofgem.gov.uk/example",
      date: "Published 7 May 2027",
      expiresAt: "2027-05-07T14:00:00Z",
    },
    {
      publisher: "GOV.UK",
      topic: "government",
      headline: "Support depends on residency",
      scope: "England",
      regions: ["LON"],
      pair: "energy",
      url: "https://www.gov.uk/example",
      fact: "The example has a residency condition.",
      action: "Apply before 1 June if your letter requests it.",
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
          headline: "Variable TARIFF rates are changing!",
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
      verify({
        ...sample,
        stories: [
          ...sample.stories,
          { ...sample.stories[0], headline: "Same source again" },
        ],
      }),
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
    ["Apply before 1 June if your letter requests it."],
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

test("UK renewal lets a fact stand alone and refuses generic or repeated instructions", () => {
  assert.equal(verify(change({})).stories[0].action, undefined);
  assert.doesNotThrow(() => verify(change({ action: "" })));
  for (const copy of [
    "If travelling, check the warning map.",
    "Check X.",
    "Allow extra time.",
    "Use a journey planner.",
    "Compare your stops.",
    "Contact your provider.",
    "Look for updates on the official page.",
  ]) {
    for (const key of ["action", "headline", "fact"])
      assert.throws(
        () => verify(change({ [key]: copy })),
        /generic instruction/,
      );
    assert.equal(nextStep({ action: copy }), "");
  }
  assert.throws(
    () => verify(change({ action: sample.stories[0].fact })),
    /repeats/,
  );
  for (const action of [
    "Do not eat this product.",
    "Check the batch code for 47A.",
    "Check your account for unauthorised transfers.",
  ])
    assert.equal(nextStep({ action }), action);
  assert.match(
    nextStep({ emergencyAlertArea: "London" }),
    /official instructions/,
  );
  assert.equal(
    nextStep({ fireDistricts: ["A"], action: "Follow the district fire ban." }),
    "Follow the district fire ban.",
  );
});

test("UK renewal ties an extra official reference to the London alternative and checks both links", () => {
  const actionSource = {
    publisher: "TfL",
    url: "https://tfl.gov.uk/example",
    date: "Service 7 May 2027",
  };
  const rail = {
    topic: "transport",
    publisher: "National Rail",
    url: "https://www.nationalrail.co.uk/example",
    pair: undefined,
    regions: ["LON"],
    scope: "London",
    headline: "No trains between A and B",
    fact: "Works close this section on 7 May.",
    action: "Replacement bus C links A and B.",
    actionSource,
  };
  assert.doesNotThrow(() => verify(change(rail)));
  for (const patch of [
    { action: "" },
    { regions: ["SCT"] },
    {
      actionSource: {
        ...actionSource,
        url: "https://tfl.gov.uk.invalid/example",
      },
    },
    { actionSource: { ...actionSource, date: "From 9 May 2027" } },
  ])
    assert.throws(() => verify(change({ ...rail, ...patch })));
});

test("Every editorial topic accepts a missing or empty action including weather", () => {
  for (const topic of [
    "money",
    "weather",
    "government",
    "world",
    "transport",
    "scams",
    "positive",
    "food",
  ]) {
    for (const action of [undefined, ""]) {
      const entry = { ...sample.stories[0], topic, pair: undefined };
      if (action !== undefined) entry.action = action;
      assert.doesNotThrow(() =>
        verify({ ...sample, stories: [entry, sample.stories[1]] }),
      );
    }
  }
});
test("A paired card renders the second source's own instruction even if the first has none", async () => {
  const vite = await createServer({
    configFile: false,
    esbuild: { jsx: "automatic" },
    server: { middlewareMode: true, ws: false, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  });
  try {
    const { UKStoryCard } = await vite.ssrLoadModule("/src/UKBriefing.tsx");
    const stories = cards("LON").cards[0];
    const html = renderToStaticMarkup(createElement(UKStoryCard, { stories }));
    const { document } = parseHTML(html);
    const [first, second] = document.querySelectorAll(".uk-evidence");
    assert.equal(first.querySelector(".uk-step"), null);
    assert.equal(
      second.querySelector(".uk-step").textContent,
      sample.stories[1].action,
    );
    assert.equal(document.querySelectorAll("a").length, 2);
  } finally {
    await vite.close();
  }
});
