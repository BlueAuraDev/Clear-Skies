import assert from "node:assert/strict";
import test from "node:test";
import { countryLevel, sharedIncidents } from "../shared/incidents.mjs";
import replay from "../shared/replay.json" with { type: "json" };

test("one common bulletin groups listings, while a common sector alone cannot establish a cause", () => {
  const rows = structuredClone(replay.frames[2].rows),
    places = replay.places;
  const grouped = () =>
    sharedIncidents(places, new Map(rows.map((r) => [r.id, r])));
  assert.deepEqual(grouped()[0].ids, ["example-0", "example-1", "example-2"]);
  for (const row of rows) {
    row.evidence = "https://example.org/" + row.id;
    row.sources[0].feedUrl = row.evidence;
    row.sources[0].updates = [];
  }
  assert.deepEqual(grouped(), []);
});
test("a Faster Payments report links listed participants only when the evidence names the scheme", () => {
  const r = {
    ...replay.frames[2].rows[0],
    id: "GB:fps",
    news: [
      {
        title: "Faster Payments transfer delays",
        url: "https://example.org/report",
      },
    ],
    evidence: "https://example.org/report",
  };
  const places = ["GB:fps", "monzo", "hsbc", "boots"].map((id) => ({
    id,
    country: "GB",
    groups: ["Payments"],
  }));
  const find = () => sharedIncidents(places, new Map([[r.id, r]]));
  assert.deepEqual(find()[0].ids, ["GB:fps", "monzo", "hsbc"]);
  assert.match(find()[0].relationship, /wearepay\.uk/);
  r.level = 4;
  assert.deepEqual(find(), []);
  r.level = 2;
  r.news[0].title = "Faster Payments annual statement";
  assert.deepEqual(find(), []);
});

test("country forecasts distinguish local evidence from new and saved worldwide notices", () => {
  const legacy = {
    level: 2,
    summary:
      "Provider lists a change on its worldwide page. Local effects are unclear.",
  };
  assert.equal(countryLevel(legacy), -1);
  assert.equal(
    countryLevel({
      level: 2,
      worldwideStatus: true,
      summary: "Updated provider wording",
    }),
    -1,
  );
  assert.equal(
    countryLevel({ level: 2, summary: "Service change in London" }),
    2,
  );
  assert.equal(countryLevel({ level: -3 }), -3);
  assert.equal(legacy.level, 2);
});
