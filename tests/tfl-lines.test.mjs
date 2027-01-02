import test from "node:test";
import assert from "node:assert/strict";
import { currentServiceRow } from "../shared/incidents.mjs";
import { canUseToday, cardSentence, needToDo } from "../src/place-copy.ts";
import { lines, disruptions, busyLines, forecastRow } from "./tfl-fixture.mjs";
import feeds from "../shared/feeds.json" with { type: "json" };
import { budgetedFeedFetch, publisherKeyHeaders, readFeed } from "../server/feed.mjs";

const now = Date.parse("2026-12-29T11:00:00Z");
const date = minutes => new Date(now + minutes * 60000).toISOString();
const period = (from, to) => [{ fromDate: date(from), toDate: date(to) }];

test("busy line reports retain every distinct change for details without copying untrusted reasons", () => {
  const input = busyLines(now);
  input.push(input.at(-1));
  input[0].lineStatuses[0].reason = "Unverified details";
  const row = forecastRow(input, now);
  assert.equal(row.tflLineChanges.length, 8);
  assert.equal(new Set(row.tflLineChanges).size, 8);
  assert.doesNotMatch(JSON.stringify(row), /Unverified details/);
  assert.equal(currentServiceRow(row, now + 120000).level, -1);
  assert.equal(forecastRow(input, now + 120000).tflLineChanges, undefined);
});

test("TfL preserves line-specific live and planned changes without personal or bus claims", () => {
  const data = disruptions();
  data[0].lineStatuses[0].reason = "Private trip detail";
  data[0].lineStatuses.push(data[0].lineStatuses[0]);
  const row = currentServiceRow(forecastRow(data, now), now);
  assert.equal(row.level, 2);
  assert.equal(row.use, "unknown");
  assert.equal(row.sources[0].attribution, "Powered by TfL Data");
  assert.equal(row.summary.match(/Central · Minor Delays/g)?.length, 1);
  assert.match(row.summary, /Suffragette · Part Closure \(planned work\)/);
  assert.doesNotMatch(JSON.stringify(row), /Private trip detail/);
  const place = { id: row.id };
  assert.match(cardSentence(place, row), /Bus routes and individual journeys are not checked/);
  assert.match(canUseToday(place, row), /depends on your line/);
  assert.match(needToDo(row), /Check TfL/);
});

test("only current TfL changes appear and the next transition expires cached evidence", () => {
  const data = disruptions();
  data[0].lineStatuses[0].validityPeriods = period(-5, 4);
  data[1].lineStatuses[0].validityPeriods = period(2, 6);
  data[2].lineStatuses.push({ statusSeverity: 4, statusSeverityDescription: "Planned Closure", validityPeriods: period(-6, 0) });
  const row = forecastRow(data, now);
  assert.match(row.summary, /Central/);
  assert.doesNotMatch(row.summary, /Suffragette|DLR/);
  assert.equal(currentServiceRow(row, now + 120000).level, -1);
  assert.match(forecastRow(data, now + 120000).summary, /Suffragette/);
  assert.doesNotMatch(forecastRow(data, now + 240000).summary, /Central/);
  data[0].lineStatuses[0].validityPeriods = period(10, 8);
  assert.throws(() => forecastRow(data, now));
});

test("missing, incomplete, old and unknown TfL checks cannot claim all clear", () => {
  const good = forecastRow(lines(), now);
  assert.equal(currentServiceRow(good, now).level, 0);
  delete good.sources[0].tflCoverageComplete;
  assert.equal(currentServiceRow(good, now).level, -1);
  assert.equal(forecastRow(lines().slice(1), now).level, -1);
  const data = lines();
  data[0].lineStatuses[0].validityPeriods = period(2, 7);
  assert.equal(forecastRow(data, now).level, -1);
  data[0].lineStatuses = [{ statusSeverity: -1 }];
  assert.throws(() => forecastRow(data, now));
});

test("TfL Special Service is a named line change, not a failed read", () => {
  const data = lines();
  data[0].lineStatuses = [{ statusSeverity: 0, statusSeverityDescription: "Special Service" }];
  data[2].lineStatuses = [{ statusSeverity: 14, statusSeverityDescription: "Change of frequency" }];
  const row = currentServiceRow(forecastRow(data, now), now);
  assert.equal(row.level, 2);
  assert.match(row.summary, /Central · Special Service/);
  assert.match(row.summary, /DLR · Change of frequency/);
  // An undescribed severity 0 is still a change, never an all-clear.
  data[0].lineStatuses = [{ statusSeverity: 0 }];
  assert.equal(currentServiceRow(forecastRow(data, now), now).level, 2);
});

test("a configured TfL key goes only to the registered TfL endpoint", async () => {
  const tfl = feeds.find(s => s.id === "tfl-service");
  const key = "a".repeat(32);
  const seen = [];
  const fetcher = async (url, options) => {
    seen.push([url, options.headers.app_key]);
    return new Response(JSON.stringify(lines()));
  };
  await readFeed(tfl, fetcher, { tflAppKey: key });
  await readFeed(tfl, fetcher);
  await readFeed(tfl, fetcher, { tflAppKey: "not a key" });
  assert.deepEqual(seen.map(([, sent]) => sent), [key, undefined, undefined]);
  assert.ok(seen.every(([url]) => !url.includes(key)));
  assert.deepEqual(publisherKeyHeaders({ ...tfl, url: "https://example.org/status" }, { tflAppKey: key }), {});
  assert.deepEqual(publisherKeyHeaders({ ...tfl, id: "other" }, { tflAppKey: key }), {});
  // A redirect to another host must not carry the key; the same host may.
  const hops = [];
  const redirecting = budgetedFeedFetch(5, async (url, options) => {
    hops.push([new URL(url).host, options.headers.app_key]);
    if (hops.length === 1) return new Response(null, { status: 302, headers: { Location: "/moved" } });
    if (hops.length === 2) return new Response(null, { status: 302, headers: { Location: "https://example.org/x" } });
    return new Response(JSON.stringify(lines()));
  });
  await readFeed(tfl, redirecting, { tflAppKey: key });
  assert.deepEqual(hops, [["api.tfl.gov.uk", key], ["api.tfl.gov.uk", key], ["example.org", undefined]]);
});
