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
