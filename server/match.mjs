const strict = {
  rain: /\brain (?:mobile network|network|5G|broadband)\b/i,
  telkom: /\bTelkom (?:SA|South Africa|Mobile|broadband|customers)\b/i,
  origin: /\bOrigin Energy\b/i,
  "up-bank": /\bUp (?:Bank|banking app)\b/,
  rex: /\b(?:Rex (?:Airlines?|flights?)|Regional Express Airlines)\b/i,
  belong: /\bBelong (?:broadband|Mobile|internet)\b/i,
  optus: /\bOptus (?:Australia|network|broadband|mobile|customers|services)\b/i,
  next: /\b(?:next (?:plc|retail|stores?|shoppers)|(?:retailer|fashion chain) next|next\.co\.uk)\b/i,
  three:
    /\b(?:Three UK(?! (?:banks|companies|people|firms|places|cities))|Three (?:Mobile|Network)|(?:mobile operator|mobile network) Three)\b/,
  sky: /\bsky (?:broadband|mobile|uk|telecoms)\b/i,
  ee: /\b(?:EE (?:mobile|network|broadband|customers)|(?:mobile operator|phone network) EE)\b/,
  "shell-uk":
    /\b(?:shell (?:uk|forecourts?|petrol|fuel stations?)|oil (?:company|group) shell)\b/i,
  "shell-energy": /\bshell energy\b/i,
  "co-op":
    /\b(?:co-op (?:group|food|stores?|supermarkets?|shoppers)|co-operative group)\b/i,
  wise: /\b(?:wise (?:plc|money transfer|payments)|(?:fintech|payments (?:firm|company)) wise|wise\.com)\b/i,
  boots:
    /\b(?:boots (?:uk|pharmacy|pharmacies|stores?|shoppers)|(?:retailer|chemist|pharmacy chain) boots|boots\.com)\b/i,
  esso: /\b(?:esso (?:uk|petrol|forecourts?|stations?|fuel)|(?:fuel (?:brand|supplier)|petrol station) esso)\b/i,
  monzo:
    /\b(?:monzo (?:bank|app|cards?|customers|payments|accounts?)|(?:bank|banking app) monzo|monzo\.com)\b/i,
};
// Common words used as issuer or AI-provider names need company context in search headlines.
const watchlistNames = {
  "WW:apple-inc":
    /\b(?:Apple Inc|Apple Intelligence|iPhone|macOS|App Store|Apple Pay|iCloud|Tim Cook|Apple (?:devices|services|shares))\b/i,
  "WW:meta-platforms-inc":
    /\b(?:Meta Platforms|Meta AI|Facebook|Instagram|WhatsApp|Zuckerberg)\b/i,
  "WW:oracle-corporation":
    /\b(?:Oracle (?:Corp(?:oration)?|Cloud|Database|Fusion|shares)|OCI|Ellison)\b/i,
  "WW:runway":
    /\b(?:Runway (?:AI|Gen|API|ML|Studios)|RunwayML|generative (?:AI|video)|AI video)\b/i,
  "WW:perplexity":
    /\b(?:Perplexity (?:AI|Sonar|API|Pro|Computer)|AI search|answer engine)\b/i,
  "WW:cohere":
    /\b(?:Cohere (?:Inc|AI|Command|Embed|Rerank)|large language model|AI startup)\b/i,
};
const norm = (s) =>
  s.normalize("NFKC").replace(/[’‘]/g, "'").replace(/[‐‑–]/g, "-");
const cache = new Map();
export function matches(p, item, source) {
  const text = norm(item.title + " " + (item.excerpt || ""));
  if (source && !source.countries.includes(p.country)) return false;
  if (
    source?.role === "fallback" &&
    watchlistNames[p.id] &&
    !watchlistNames[p.id].test(text)
  )
    return false;
  const regions = {
    GB: /\b(?:UK|Britain|British|United Kingdom)\b/i,
    ZA: /\b(?:South Africa[n]?|Johannesburg|Cape Town|Pretoria)\b/i,
    AU: /\b(?:Australia[n]?|Sydney|Melbourne|Brisbane|Perth)\b/i,
  };
  if (
    source?.role === "fallback" &&
    strict[p.oldId ?? p.id] &&
    !regions[p.country]?.test(text)
  )
    return false;
  if (
    strict[p.oldId ?? p.id] &&
    Object.entries(regions).some(
      ([country, re]) => country !== p.country && re.test(text),
    ) &&
    !regions[p.country]?.test(text)
  )
    return false;
  if (
    p.oldId === "telkom" &&
    /\b(?:Kenya|Indonesia)\b/i.test(text) &&
    !regions.ZA.test(text)
  )
    return false;
  let re = strict[p.oldId ?? p.id] ?? cache.get(p.id);
  if (!re) {
    const phrases = p.news_aliases.map((a) =>
      norm(a).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
    );
    re = new RegExp(
      "(?:^|[^a-z0-9])(?:" + phrases.join("|") + ")(?![a-z0-9])",
      "i",
    );
    cache.set(p.id, re);
  }
  return re.test(norm(item.title + " " + (item.excerpt || "")));
}
