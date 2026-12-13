import { readFileSync, writeFileSync, existsSync } from "node:fs";
import coverage from "../shared/uk-coverage.json" with { type: "json" };
const folder = new URL("../shared/", import.meta.url);
const save = (name, data) =>
  writeFileSync(new URL(name, folder), JSON.stringify(data, null, 2) + "\n");
const probesFile = new URL("fallback-verification.json", folder);
const probes = existsSync(probesFile)
  ? JSON.parse(readFileSync(probesFile, "utf8"))
  : {};
const resources = new Map();
const sectors = coverage.sectors.map((s) => ({
  id: s.id,
  name: s.id === "retail" ? "Retail" : s.name,
}));
const places = coverage.organisations.map((o) => ({
  id: o.existing_place_id || o.id,
  name: o.name,
  category: sectors.find((s) => s.id === o.sector).name,
  sector: o.sector,
  website: o.website,
  status: o.status_page?.url || "",
  newsroom: o.news_feed?.url || "",
  status_page: o.status_page,
  news_feed: o.news_feed,
  news_aliases: o.news_aliases,
  coverage: o.suggested_coverage_label,
  watch: ["chemicals", "nuclear", "defence"].includes(o.sector),
  local: o.needs_postcode_picker,
  groups: o.dependency_groups,
}));
function add(o, s, role, url, home, format) {
  if (!url) return;
  const id = o.existing_place_id || o.id;
  let f = resources.get(url);
  if (!f) {
    const fallback = role === "fallback",
      national = coverage.national_sources.includes(o.id);
    const service = role === "service";
    const verified = fallback
      ? !!probes[url]?.ok
      : s.verified === true && s.machine_readable === true;
    f = {
      id: id + "-" + role,
      url,
      home,
      format,
      role,
      kind:
        service && ["statuspage-json", "json-api"].includes(format)
          ? "status"
          : fallback || national
            ? "news"
            : "company",
      name: fallback
        ? "Google News search (fallback) · " + o.name
        : o.name + (service ? " service feed" : " updates"),
      verified,
      owners: [],
      sectors: [],
      licences: [],
      interval: service ? 10 : fallback ? 180 : 30,
    };
    resources.set(url, f);
  }
  if (!f.owners.includes(id)) f.owners.push(id);
  if (
    coverage.national_sources.includes(o.id) &&
    role !== "service" &&
    !f.sectors.includes(o.sector)
  )
    f.sectors.push(o.sector);
  for (const n of [...o.licence_notes, s?.licence].filter(Boolean))
    if (!f.licences.includes(n)) f.licences.push(n);
}
for (const o of coverage.organisations) {
  const s = o.status_page,
    n = o.news_feed;
  if (s?.machine_readable) add(o, s, "service", s.machine_url, s.url, s.kind);
  if (n?.machine_readable) add(o, n, "publisher", n.url, o.website, n.kind);
  if (!o.needs_postcode_picker && !o.news_feed?.verified)
    add(o, null, "fallback", o.news_search_feed, o.news_search_feed, "rss");
}
const bbc = {
  id: "bbc",
  name: "BBC Business",
  url: "https://feeds.bbci.co.uk/news/business/rss.xml",
  home: "https://www.bbc.co.uk/news/business",
  format: "rss",
  kind: "news",
  role: "national",
  owners: [],
  sectors: [],
  verified: true,
  interval: 30,
  licences: [
    "BBC feeds for the non-commercial prototype. Check terms before any paid version.",
  ],
};
save("places.json", places);
save("feeds.json", [bbc, ...resources.values()]);
save("sectors.json", sectors);
