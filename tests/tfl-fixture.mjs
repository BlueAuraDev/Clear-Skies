import feeds from "../shared/feeds.json" with { type: "json" };
import places from "../shared/places.json" with { type: "json" };
import { parseFeed } from "../server/feed.mjs";
import { snapshot } from "../server/forecast.mjs";

const source = feeds.find(s => s.id === "tfl-service");
const place = places.find(p => p.id === "GB:tfl");
export function lines() {
  return [
    ["tube", "Central"], ["overground", "Suffragette"], ["dlr", "DLR"],
    ["elizabeth-line", "Elizabeth line"], ["tram", "Tram"],
  ].map(([modeName, name]) => ({ modeName, name, lineStatuses: [{ statusSeverity: 10 }] }));
}
export function disruptions() {
  const list = lines();
  list[0].lineStatuses = [{ statusSeverity: 9, statusSeverityDescription: "Minor Delays" }];
  list[1].lineStatuses = [{
    statusSeverity: 5, statusSeverityDescription: "Part Closure",
    disruption: { category: "PlannedWork" },
  }];
  return list;
}
export function forecastRow(data, now) {
  const parsed = parseFeed(source, JSON.stringify(data), now);
  return snapshot({
    now, places: [place],
    checks: [{ source, success: now, attempted: now, ok: true, data: parsed }],
  }).rows[0];
}

export function busyLines(now) {
  const data = disruptions();
  for (const name of ["Bakerloo", "District", "Jubilee", "Northern", "Victoria", "Waterloo & City"]) {
    data.push({ modeName: "tube", name, lineStatuses: [{
      statusSeverity: 6, statusSeverityDescription: "Severe Delays",
      validityPeriods: [{
        fromDate: new Date(now - 60000).toISOString(),
        toDate: new Date(now + 120000).toISOString(),
      }],
    }] });
  }
  return data;
}
