import type { Place, Row } from "./types";
import { countryLevel } from "../shared/incidents.mjs";

const labels: Record<string, string> = {
  hsbc: "HSBC",
  "WW:american-express-company": "American Express",
  "GB:talktalk": "TalkTalk broadband",
  "marks-spencer": "Marks & Spencer",
  "cox-cox": "Cox & Cox",
  amazon: "Amazon",
  "GB:deliveroo": "Deliveroo",
  "GB:thames-water": "Thames Water",
  "GB:neso": "UK electricity grid",
  "GB:ukpn": "London electricity network",
  "GB:tfl": "TfL rail and trams",
  govuk: "GOV.UK",
  "GB:hmrc": "HMRC",
  "ZA:eskom": "Eskom load-shedding",
  "ZA:cape-town-electricity": "Cape Town power",
  "ZA:cape-town-water": "Cape Town water",
  "ZA:za-council-cape-town": "City of Cape Town",
  "AU:bom": "Australia weather warnings",
};
function placeLabel(p: Place) {
  return labels[p.id] || p.name;
}

export const weatherLevels = [
  "Clear",
  "Cloudy",
  "Rain",
  "Storm",
  "Worth checking",
] as const;

export const weatherShown = [
  "Nothing reported",
  "Some people are reporting problems",
  "The service isn't working properly",
  "Possible security issue reported",
  "The company says some customer details may have been affected",
] as const;

export const weatherMeans = [
  "Nothing reported. Use it as normal.",
  "Some people are reporting problems. Nobody has confirmed anything yet.",
  "The service isn't working properly. Your details are not thought to be affected.",
  "A possible security issue has been reported. It isn't known yet whether customer details may have been affected.",
  "The company says some customer details may have been affected. A few short steps are ready.",
] as const;

const banned =
  /\b(?:hack(?:s|ed|ers?|ing)?|breach(?:es|ed|ing)?|attack(?:s|ed|ers?|ing)?|stolen)\b/i;

export function weatherName(level: number) {
  if (level >= 0 && level <= 4) return weatherLevels[level];
  if (level === -3) return "Local notices";
  if (level === -2) return "News checked";
  return "Check not finished";
}

export function isTflLineStatus(row: Row) {
  return row.id === "GB:tfl" && (row.level === 0 || row.level === 2) &&
    row.sources.some(s => s.kind === "status" && s.role === "service" && s.name === row.source);
}

export function weatherDescription(level: number, row?: Row) {
  if (row && isTflLineStatus(row))
    return level === 2 ? "TfL line changes" : "Good service on checked lines";
  if (level >= 0 && level <= 4) return weatherShown[level];
  if (level === -3) return "Official notices are listed. Your street may not be affected.";
  return "We do not have a full check yet.";
}

function sourceName(row: Row) {
  return row.source && row.source !== "Clear Skies" ? row.source : "the latest check";
}

function clean(text: string) {
  return banned.test(text)
    ? "See the linked source for the publisher's own words."
    : text.replace(/!+/g, ".");
}

export function minutesAgo(stamp: string | null | undefined, now: number) {
  if (!stamp) return "Checked time unknown";
  const t = Date.parse(stamp);
  if (!Number.isFinite(t)) return "Checked time unknown";
  const mins = Math.max(0, Math.round((now - t) / 60000));
  if (mins < 1) return "Checked just now";
  if (mins === 1) return "Checked 1 minute ago";
  if (mins < 60) return "Checked " + mins + " minutes ago";
  const hours = Math.round(mins / 60);
  if (hours === 1) return "Checked 1 hour ago";
  if (hours < 48) return "Checked " + hours + " hours ago";
  return "Checked earlier";
}

export function cardSentence(p: Place, row: Row) {
  const name = placeLabel(p);
  const source = sourceName(row);
  if (isTflLineStatus(row)) {
    const summary = row.summary.startsWith("TfL ") ? row.summary : "TfL reports a line change.";
    return summary + " Rail and trams only. Bus routes and individual journeys are not checked. Powered by TfL Data.";
  }
  if (row.level === 0)
    return clean(source + " lists no current problems for " + name + ". Nothing reported.");
  if (row.level === 1)
    return clean(
      "Some people are reporting problems with " +
        name +
        ". " +
        source +
        " has not confirmed this. Nothing to do right now.",
    );
  if (row.level === 2)
    return clean(
      source +
        " says " +
        name +
        " isn't working properly. Your details are not thought to be affected. We'll update you if this changes.",
    );
  if (row.level === 3)
    return clean(
      name +
        " has said it is looking into a possible security issue. It isn't known yet whether customer details may have been affected. Nothing to do right now.",
    );
  if (row.level === 4)
    return clean(
      name +
        " says some customer details may have been affected. It may be worth checking the steps on the next screen.",
    );
  if (row.level === -3)
    return clean(
      source +
        " lists notices for " +
        name +
        ". We cannot tell from this whether your address is affected.",
    );
  return clean(
    "We do not have a full check for " +
      name +
      " yet. Quiet does not mean all clear.",
  );
}

export function canUseToday(p: Place, row: Row) {
  const name = placeLabel(p);
  if (isTflLineStatus(row)) return "It depends on your line and travel time. Check your journey with TfL.";
  if (row.use === "yes" || row.level === 0)
    return "Yes. " + name + " looks usable from the latest check.";
  if (row.use === "partly" || row.level === 2)
    return "Partly. Some of " + name + " may not be working properly.";
  if (row.use === "no") return "Not for now. " + name + " looks unavailable.";
  if (row.level === 1)
    return "Maybe. Some people are reporting problems, and this is not confirmed.";
  if (row.level >= 3)
    return "The service may still work. A possible security issue is a separate question from whether you can use it.";
  return "We cannot say yet. The latest check is incomplete.";
}

export function needToDo(row: Row) {
  if (isTflLineStatus(row)) return "Check TfL for current delays, planned work and alternative routes.";
  if (row.level === 4) return "It may be worth checking. A few short steps are ready.";
  if (row.level === 3) return "Nothing to do right now. Watch for unexpected emails or texts.";
  if (row.level === 2) return "Nothing urgent. Use another way if you need to, and check again later.";
  if (row.level === 1) return "Nothing to do right now. Wait for a clearer update.";
  if (row.level === 0) return "Nothing to do. Use it as normal.";
  return "Check the official page if you need to use it now.";
}

export function clearCount(places: Place[], rows: Map<string, Row>) {
  const clear = places.filter((p) => {
    const row = rows.get(p.id);
    return row && countryLevel(row) === 0;
  }).length;
  return { clear, total: places.length };
}

export function latestCheck(places: Place[], rows: Map<string, Row>) {
  const times = places
    .map((p) => Date.parse(rows.get(p.id)?.checkedAt || ""))
    .filter((n) => Number.isFinite(n));
  return times.length ? Math.max(...times) : null;
}

const shopIds = new Set([
  "marks-spencer",
  "amazon",
  "cox-cox",
  "GB:deliveroo",
]);

export function askFoodShop(places: Place[], rows: Map<string, Row>) {
  const shops = places.filter((p) => shopIds.has(p.id) || p.sector === "food" || p.sector === "retail");
  if (!shops.length)
    return "Add a shop you use, then ask again.";
  return shops
    .map((p) => {
      const row = rows.get(p.id);
      const name = placeLabel(p);
      if (!row || row.level < 0) return name + ": we cannot say yet.";
      if (row.level === 0) return name + ": nothing reported.";
      if (row.level === 1) return name + ": some people are reporting problems. Not confirmed.";
      if (row.level === 2) return name + ": the company or status page says something isn't working properly.";
      return name + ": there is a possible issue to read on the card.";
    })
    .join(" ");
}

export function startedWhen(row: Row, now: number) {
  const news = row.news?.[0]?.date;
  if (news) return minutesAgo(news, now).replace("Checked", "Started");
  if (row.checkedAt) return minutesAgo(row.checkedAt, now).replace("Checked", "Last checked");
  return "Start time not known";
}
