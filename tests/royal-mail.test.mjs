import test from "node:test";
import assert from "node:assert/strict";
import { parseFeed } from "../server/feed.mjs";
import { poll } from "../server/collect.mjs";
import { snapshot } from "../server/forecast.mjs";
import { localDB } from "../server/local-db.mjs";
import feeds from "../shared/feeds.json" with { type: "json" };
import places from "../shared/places.json" with { type: "json" };

const source = feeds.find((s) => s.id === "royal-mail-service");
const place = places.find((p) => p.uid === "GB:royal-mail");
const now = Date.parse("2026-12-22T09:00:00Z");
const page = ({
  date = "Tuesday 22 December 2026",
  air = "Our air network services operated to schedule over the last 24-hrs.",
  road = "High volumes at our Midlands Hub meant not all mail was processed to schedule. Some mail due today may arrive later than planned.",
  centreStatus = "Not all mail was processed and despatched to schedule. Some mail may arrive later than planned.",
  centres = "<ul><li><strong>Medway Mail Centre:</strong> Some mail for delivery in the CT, DA, ME and TN postcode areas.</li><li><strong>Norwich Mail Centre:</strong> Some mail from the NR postcode area.</li></ul>",
} = {}) => `<div class="generic-text-body"><h2>${date}</h2><p>Delivery and collection across the UK today.</p></div>
<div class="accordion-content-wrapper"><div class="field-header">Movement of mail through our network</div><div class="accordion-content"><div class="field-body">
<p>Here we let you know about any significant issues in our logistics operation.</p>
<p><strong>Air</strong><br>${air}</p>
<p><strong>Road</strong><br>${road}</p>
<p><strong>Mail Centres</strong><br>${centreStatus}</p>${centres}</div></div></div>
<div class="accordion-content-wrapper"><div class="field-header">Deliveries Today</div><p>We aim to deliver to all addresses six days a week.</p></div>
<div class="accordion-content-wrapper"><div class="field-header">Future holidays</div><p>25 December: No collections or deliveries.</p></div>`;

test("Royal Mail dated operational notices preserve local scopes without a national outage or all clear", () => {
  const data = parseFeed(source, page(), now);
  assert.equal(data.indicator, "advisory");
  assert.match(data.advisory, /2026-12-22.*possible delays to some mail/);
  assert.match(data.advisory, /Service Checker/);
  assert.deepEqual(
    data.bulletins.map((b) => b.label),
    [
      "Air · 2026-12-22",
      "Road · 2026-12-22",
      "Medway Mail Centre · 2026-12-22",
      "Norwich Mail Centre · 2026-12-22",
    ],
  );
  assert.match(data.bulletins[1].detail, /Midlands Hub/);
  assert.match(data.bulletins[2].detail, /CT, DA, ME, TN/);
  assert.match(data.bulletins[3].detail, /NR/);
  assert.doesNotMatch(
    JSON.stringify(data),
    /25 December|No collections|all addresses|UK outage/,
  );
  const row = snapshot({
    now,
    places: [place],
    checks: [{ source, data, ok: true, success: now }],
  }).rows[0];
  assert.equal(row.level, -3);
  assert.equal(row.confidence, "Official notices");
  assert.equal(row.sources[0].bulletins.length, 4);
  assert.equal(row.evidence, "https://www.royalmail.com/service-update");
  assert.equal(
    place.alternative.url,
    "https://www.royalmail.com/service-checker",
  );
});

test("Only a current UK calendar date is accepted; missing, stale, future and invalid dates fail", () => {
  for (const date of [
    "",
    "Monday 21 December 2026",
    "Wednesday 23 December 2026",
    "Monday 22 December 2026",
    "Tuesday 32 December 2026",
  ])
    assert.throws(
      () => parseFeed(source, page({ date }), now),
      /Royal Mail update date/,
    );
  const summer = Date.parse("2026-07-01T23:30:00Z"); // 2 July in UK
  assert.equal(
    parseFeed(source, page({ date: "Thursday 2 July 2026" }), summer)
      .validThroughDay,
    "2026-07-02",
  );
  assert.throws(() =>
    parseFeed(source, page({ date: "Wednesday 1 July 2026" }), summer),
  );
  const sunday = Date.parse("2026-12-20T12:00:00Z");
  const weekend = parseFeed(
    source,
    page({ date: "Saturday, 19 December and Sunday, 20 December 2026" }),
    sunday,
  );
  assert.equal(weekend.validFromDay, "2026-12-19");
  assert.equal(weekend.validThroughDay, "2026-12-20");
  assert.throws(() =>
    parseFeed(
      source,
      page({ date: "Saturday, 19 December and Sunday, 20 December 2026" }),
      now,
    ),
  );
  assert.throws(() =>
    parseFeed(
      source,
      page({ date: "Saturday, 19 December and Sunday, 27 December 2026" }),
      sunday,
    ),
  );
  assert.throws(() =>
    parseFeed(source, page({ road: "Check the website for details" }), now),
  );
  assert.throws(() => parseFeed(source, page({ centres: "" }), now));
  assert.throws(() =>
    parseFeed(source, "<html><p>Everything is working</p></html>", now),
  );
});

test("Explicit network schedule statements are not an address or nationwide all-clear", () => {
  const data = parseFeed(
    source,
    page({
      road: "Our road network services operated to schedule over the weekend.",
      centreStatus: "Mail Centres processed and despatched to schedule.",
      centres: "",
    }),
    now,
  );
  assert.equal(data.indicator, "advisory");
  assert.doesNotMatch(
    data.advisory,
    /all-clear|all services|no current problems|no delays/i,
  );
  assert.equal(
    snapshot({
      now,
      places: [place],
      checks: [{ source, data, ok: true, success: now }],
    }).rows[0].level,
    -3,
  );
});

test("cached date-bound Royal Mail update expires at UK midnight even before it is due", async (t) => {
  const db = localDB(":memory:");
  t.after(() => db.close());
  const before = Date.parse("2026-07-01T22:59:50Z"),
    after = before + 20000;
  const data = parseFeed(
    source,
    page({ date: "Wednesday 1 July 2026" }),
    before,
  );
  const first = await poll(db, [source], before, async () => data, 1);
  assert.equal(first[0].ok, true);
  const next = await poll(
    db,
    [source],
    after,
    async () => assert.fail("not yet due"),
    1,
  );
  assert.equal(next[0].ok, false);
  assert.equal(
    snapshot({ now: after, places: [place], checks: next }).rows[0].level,
    -1,
  );
});

test("E.ON Next retains the official reference without pretending it is an automatic status feed", () => {
  const p = places.find((p) => p.uid === "GB:eon-next");
  assert.equal(p.status_page, null);
  assert.equal(p.alternative.url, "https://www.eonnext.com/help/emergencies");
  assert.ok(
    !feeds.some((s) => s.owners.includes(p.id) && s.role === "service"),
  );
});
