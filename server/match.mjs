const strict = {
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
const norm = (s) =>
  s.normalize("NFKC").replace(/[’‘]/g, "'").replace(/[‐‑–]/g, "-");
const cache = new Map();
export function matches(p, item) {
  let re = strict[p.id] ?? cache.get(p.id);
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
