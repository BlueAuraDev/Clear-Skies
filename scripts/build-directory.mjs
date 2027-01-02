import { readFileSync, writeFileSync, existsSync } from "node:fs";
import coverage from "../shared/coverage-all.json" with { type: "json" };
import subscriptions from "../shared/status-subscriptions.json" with { type: "json" };
import watchlists from "../shared/company-watchlists.json" with { type: "json" };
import issuerFeeds from "../shared/company-news-feeds.json" with { type: "json" };
import providerFeeds from "../shared/ai-status-feeds.json" with { type: "json" };
import pageReview from "../shared/status-page-review.json" with { type: "json" };
const reviewedPages = new Map(pageReview.entries.map((r) => [r.uid, r]));
const byUid = new Map(
  subscriptions.flatMap((s) => s.uids.map((uid) => [uid, s])),
);
const organisations = coverage.organisations.map((o) => {
  const subscription = byUid.get(o.uid);
  if (!subscription) {
    const review = reviewedPages.get(o.uid);
    if (!review || !Object.hasOwn(review, "page")) return o;
    return {
      ...o,
      status_page: review.page
        ? {
            url: review.page,
            kind: "html",
            machine_readable: false,
            verified: false,
          }
        : null,
    };
  }
  return {
    ...o,
    status_page: {
      url: subscription.page,
      scope: subscription.scope,
      ...(subscription.interval ? { interval: subscription.interval } : {}),
      ...(subscription.announcementsOnly ? { announcementsOnly: true } : {}),
      ...(subscription.name ? { name: subscription.name } : {}),
      kind: subscription.format,
      machine_readable: true,
      verified: true,
      machine_url: subscription.url,
      licence:
        subscription.licence ||
        "Official public status updates. Show attribution and link to the publisher.",
    },
    suggested_coverage_label: "Service feed and news",
  };
});
const folder = new URL("../shared/", import.meta.url);
const save = (name, data) =>
  writeFileSync(new URL(name, folder), JSON.stringify(data, null, 2) + "\n");
const probesFile = new URL("fallback-verification.json", folder);
const probes = existsSync(probesFile)
  ? JSON.parse(readFileSync(probesFile, "utf8"))
  : {};
const searchResume = Math.max(
  0,
  ...Object.values(probes)
    .filter((p) => p.reason === "Source returned 429")
    .map((p) => p.retryAt || Date.parse(p.at) + 600000),
);
const resources = new Map();
const sectors = coverage.sectors.map((s) => ({
  id: s.id,
  name: s.id === "retail" ? "Retail" : s.name,
}));
const places = organisations.map((o) => ({
  id: o.existing_place_id || o.uid,
  uid: o.uid,
  oldId: o.id,
  country: o.country,
  timezone: o.timezone,
  info: ["GB:999", "ZA:za-112", "AU:triple-zero"].includes(o.uid),
  name: o.name,
  category: sectors.find((s) => s.id === o.sector).name,
  sector: o.sector,
  website: o.website,
  status: o.status_page?.url || "",
  newsroom:
    reviewedPages.get(o.uid)?.publisherPage ||
    reviewedPages.get(o.uid)?.publisherEndpoint ||
    o.news_feed?.url ||
    "",
  ...(reviewedPages.get(o.uid)?.referenceLabel
    ? {
        alternative: {
          url: reviewedPages.get(o.uid).reference,
          label: reviewedPages.get(o.uid).referenceLabel,
        },
      }
    : {}),
  status_page: o.status_page,
  news_feed: o.news_feed,
  news_aliases: o.news_aliases,
  coverage: o.suggested_coverage_label,
  watch: ["chemicals", "nuclear", "defence"].includes(o.sector),
  local: o.needs_picker,
  groups: o.dependency_groups,
}));
function add(o, s, role, url, home, format) {
  if (!url) return;
  const id = o.existing_place_id || o.uid;
  let f = resources.get(url);
  if (!f) {
    const fallback = role === "fallback",
      national = o.regulator;
    const service = role === "service";
    const verified = fallback
      ? !!probes[url]?.ok
      : s.verified === true && s.machine_readable === true;
    f = {
      id: (o.country === "GB" ? o.id : o.uid) + "-" + role,
      url,
      home,
      format,
      role,
      ...(s?.scope ? { scope: s.scope } : {}),
      kind:
        service && ["statuspage-json", "json-api"].includes(format)
          ? "status"
          : fallback || (national && !s?.announcementsOnly)
            ? "news"
            : "company",
      name:
        s?.name ||
        (fallback
          ? "Google News search (fallback) · " + o.name
          : o.name + (service ? " service feed" : " updates")),
      verified,
      licence: fallback
        ? "Google News search is a prototype fallback."
        : s.licence,
      ...(fallback && searchResume ? { resumeAfter: searchResume } : {}),
      countries: [],
      owners: [],
      sectors: [],
      licences: [],
      interval: s?.interval ?? (service ? 10 : 30),
    };
    resources.set(url, f);
  }
  if (s?.announcementsOnly) f.announcementsOnly = true;
  if (s?.keepAnnouncements) f.keepAnnouncements = true;
  if (!f.countries.includes(o.country)) f.countries.push(o.country);
  if (!f.owners.includes(id)) f.owners.push(id);
  if (o.regulator && role !== "service" && !s?.announcementsOnly && !f.sectors.includes(o.sector))
    f.sectors.push(o.sector);
  for (const n of [...o.licence_notes, s?.licence].filter(Boolean))
    if (!f.licences.includes(n)) f.licences.push(n);
}
for (const o of organisations) {
  const s = o.status_page,
    n = o.news_feed;
  if (s?.machine_readable) add(o, s, "service", s.machine_url, s.url, s.kind);
  const review = reviewedPages.get(o.uid);
  if (review?.publisherEndpoint)
    add(
      o,
      {
        verified: true,
        machine_readable: true,
        keepAnnouncements: true,
        interval: 360,
        announcementsOnly: true,
        name: review.publisherName,
        scope: review.note,
        licence:
          "Official publisher announcements. Headline, publication date and link only.",
      },
      "publisher",
      review.publisherEndpoint,
      review.publisherPage || review.publisherEndpoint,
      review.publisherFormat || "uber-newsroom",
    );
  if (n?.machine_readable) add(o, n, "publisher", n.url, o.website, n.kind);
  if (!o.needs_picker && !o.news_feed?.verified)
    add(o, null, "fallback", o.news_search_feed, o.news_search_feed, "rss");
}
// Ranked companies live in a separate worldwide directory. An exchange listing
// does not establish that a local customer is affected by a provider incident.
for (const entry of watchlists.companies) {
  const uid = "WW:" + entry.id;
  const company = {
    id: entry.id,
    uid,
    name: entry.name,
    country: "WW",
    licence_notes: [],
  };
  const operator = entry.sectorWatch;
  const feed =
    operator?.role === "service" ? operator : providerFeeds[entry.id];
  const edition =
    ["GB", "ZA", "AU"].find(
      (code) => entry.memberships[code] && !entry.memberships.global,
    ) || "US";
  const terms = entry.ai?.provider || entry.name;
  const search = new URL("https://news.google.com/rss/search");
  search.search = new URLSearchParams({
    q: '"' + terms + '" when:3d',
    hl: "en-" + edition,
    gl: edition,
    ceid: edition + ":en",
  }).toString();
  const sourcePage =
    operator?.page ||
    entry.ai?.home ||
    Object.values(entry.memberships)[0].source;
  places.push({
    id: uid,
    uid,
    oldId: entry.id,
    country: "WW",
    timezone: "UTC",
    info: false,
    name: entry.name,
    category: operator
      ? watchlists.operatorGroups[operator.group]
      : entry.ai
        ? "AI providers"
        : entry.memberships.pharma
          ? "Big Pharma"
          : "Listed companies",
    sector: "companies",
    website: sourcePage,
    status:
      (operator?.role === "service" && operator.page) || entry.ai?.status || "",
    newsroom: "",
    status_page: null,
    news_feed: null,
    news_aliases: [...new Set([entry.name, terms])],
    coverage: feed
      ? "Service feed and news"
      : operator?.role === "publisher" || probes[search.href]?.ok
        ? "News only"
        : "Directory listing",
    watch: false,
    local: false,
    groups: [],
  });
  if (feed) {
    add(
      company,
      {
        verified: true,
        machine_readable: true,
        scope: feed.description,
        licence:
          "Official provider updates. Headline, attribution and link only.",
      },
      "service",
      feed.url,
      feed.page,
      feed.format,
    );
  }
  const press =
    operator?.role === "publisher" ? operator : issuerFeeds[entry.id];
  if (press)
    add(
      company,
      {
        verified: true,
        machine_readable: true,
        keepAnnouncements:
          operator?.role === "publisher" || press.announcementsOnly === true,
        announcementsOnly: press.announcementsOnly,
        scope: press.scope,
        licence: "Company announcements. Headline, attribution and link only.",
      },
      "publisher",
      press.url,
      press.page,
      press.format,
    );
  add(company, null, "fallback", search.href, search.href, "rss");
}
const bbc = {
  id: "bbc",
  countries: ["GB"],
  name: "BBC Business",
  url: "https://feeds.bbci.co.uk/news/business/rss.xml",
  home: "https://www.bbc.co.uk/news/business",
  format: "rss",
  kind: "news",
  role: "national",
  owners: [],
  sectors: [],
  verified: true,
  licence: "BBC Business feed for non-commercial prototype use.",
  interval: 30,
  licences: [
    "BBC feeds for the non-commercial prototype. Check terms before any paid version.",
  ],
};
save(
  "countries.json",
  coverage.countries.map(({ code, name, timezone }) => ({
    code,
    name,
    timezone,
  })),
);
save("places.json", places);
save("feeds.json", [bbc, ...resources.values()]);
save("sectors.json", sectors);
