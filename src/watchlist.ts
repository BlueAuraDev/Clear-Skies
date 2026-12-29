import type { Place, Row } from "./types";
import { savedPlacesStatus } from "../shared/incidents.mjs";

export const watchlistKey = "clear-skies.pinned";
export const seedFlag = "clear-skies.watchlist.seeded.v1";

/** Nikki's starter watchlist, using existing directory IDs. */
export const defaultWatchlist: Record<string, string[]> = {
  GB: [
    "hsbc",
    "WW:american-express-company",
    "GB:talktalk",
    "marks-spencer",
    "cox-cox",
    "amazon",
    "GB:deliveroo",
    "GB:thames-water",
    "GB:neso",
    "GB:ukpn",
    "GB:tfl",
    "govuk",
    "GB:hmrc",
  ],
  ZA: [
    "ZA:eskom",
    "ZA:cape-town-electricity",
    "ZA:cape-town-water",
    "ZA:za-council-cape-town",
    "ZA:standard-bank",
    "ZA:fnb",
    "ZA:absa",
    "ZA:capitec",
  ],
  AU: [
    "AU:bom",
    "AU:nema",
    "AU:aemo",
    "AU:commbank",
    "AU:telstra",
    "AU:auspost",
  ],
};

export const displayNames: Record<string, string> = {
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
  "GB:tfl": "London buses and TfL",
  govuk: "GOV.UK",
  "GB:hmrc": "HMRC",
  "ZA:eskom": "Eskom load-shedding",
  "ZA:cape-town-electricity": "Cape Town power",
  "ZA:cape-town-water": "Cape Town water",
  "ZA:za-council-cape-town": "City of Cape Town",
  "ZA:standard-bank": "Standard Bank",
  "ZA:fnb": "FNB",
  "ZA:absa": "Absa",
  "ZA:capitec": "Capitec",
  "AU:bom": "Australia weather warnings",
  "AU:nema": "Australia emergency information",
  "AU:aemo": "Australia electricity market",
  "AU:commbank": "Commonwealth Bank",
  "AU:telstra": "Telstra",
  "AU:auspost": "Australia Post",
};

export const capeTownTrip = {
  from: "2027-02-20",
  to: "2027-04-05",
  label: "Cape Town trip: 20 February to 5 April 2027",
};

export function allDefaultPins() {
  return [...new Set(Object.values(defaultWatchlist).flat())];
}

export function placeLabel(p: Place) {
  return displayNames[p.id] || p.name;
}

export function watchlistPlaces(
  places: Place[],
  pins: string[],
  country: string,
) {
  const ids = new Set(pins);
  return places.filter(
    (p) =>
      ids.has(p.id) &&
      (p.country === country || p.country === "WW") &&
      !p.local,
  );
}

export function sortByLevel(places: Place[], rows: Map<string, Row>) {
  return [...places].sort((a, b) => {
    const la = rows.get(a.id)?.level ?? -9;
    const lb = rows.get(b.id)?.level ?? -9;
    return lb - la || placeLabel(a).localeCompare(placeLabel(b));
  });
}

const londonish = /\b(london|tfl|underground|overground|elizabeth|bus|tram|dlr)\b/i;
const farRail =
  /\b(transpennine|northern rail|scotrail|transport for wales|ni railways|c2c|chiltern|avanti|crosscountry|east midlands|west midlands railway|grand central|hull trains|lumo)\b/i;
const nationalRail =
  /\b(national rail|great britain|nationwide|across (?:the )?uk|whole network|all operators)\b/i;

export function isNationallySignificant(p: Place, row?: Row) {
  if (!row) return false;
  if (row.sources.some((s) => s.impactGeography?.nationwide)) return true;
  if (p.sector === "emergency" && (p.id.includes("emergency-alerts") || row.level >= 2))
    return true;
  if (p.id === "GB:neso" && row.level >= 2) return true;
  if (p.id === "ZA:eskom" && row.level >= 2) return true;
  if (p.id === "AU:aemo" && row.level >= 2) return true;
  const text = [row.summary, ...(row.news || []).map((n) => n.title)].join(" ");
  if (p.id === "GB:national-rail" && nationalRail.test(text) && !farRail.test(text))
    return true;
  return false;
}

export function isFarRegional(p: Place, row: Row | undefined, region: string) {
  if (!row) return false;
  const text = [p.name, row.summary, ...(row.news || []).map((n) => n.title)].join(
    " ",
  );
  if (p.id === "GB:national-rail" || p.sector === "transport") {
    if (region === "LON" && londonish.test(text)) return false;
    if (farRail.test(text) || farRail.test(p.name)) return true;
    if (p.id === "GB:national-rail" && !nationalRail.test(text) && !londonish.test(text))
      return true;
  }
  const geo = row.sources.find((s) => s.impactGeography)?.impactGeography;
  if (geo?.regions?.length && region && !geo.regions.includes(region) && !geo.nationwide)
    return true;
  return false;
}

export type RankedHome = {
  yours: Place[];
  nationwide: Place[];
  hidden: Place[];
};

export function rankHome(opts: {
  places: Place[];
  rows: Map<string, Row>;
  pins: string[];
  country: string;
  region: string;
}): RankedHome {
  const yours = sortByLevel(
    watchlistPlaces(opts.places, opts.pins, opts.country),
    opts.rows,
  );
  const yoursIds = new Set(yours.map((p) => p.id));
  const nationwide: Place[] = [];
  const hidden: Place[] = [];
  for (const p of opts.places) {
    if (p.local || yoursIds.has(p.id)) continue;
    if (p.country !== opts.country && p.country !== "WW") continue;
    const row = opts.rows.get(p.id);
    if (!row || row.level < 1) continue;
    if (isFarRegional(p, row, opts.region) && !isNationallySignificant(p, row)) {
      hidden.push(p);
      continue;
    }
    if (isNationallySignificant(p, row) || row.level >= 3) nationwide.push(p);
    else hidden.push(p);
  }
  return {
    yours,
    nationwide: sortByLevel(nationwide, opts.rows),
    hidden: sortByLevel(hidden, opts.rows),
  };
}

export function affectingLine(places: Place[], rows: Map<string, Row>) {
  const hits = places.filter((p) => (rows.get(p.id)?.level ?? 0) > 0);
  if (!places.length) return "Add the places you use to see if anything affects you.";
  if (!hits.length) {
    // Rows are freshness-checked by currentServiceRow before Home renders.
    const status = savedPlacesStatus(places, rows, []);
    if (status.tone === "green") return "Official feeds report no current problems for your places.";
    if (status.tone === "amber") return "Check the local notices below. We can’t confirm whether they affect your area.";
    return "We can’t confirm the status of every place on your list yet.";
  }
  if (hits.length === 1)
    return hits[0] ? placeLabel(hits[0]) + " may need a look." : "";
  return hits.length + " of your places may need a look.";
}
