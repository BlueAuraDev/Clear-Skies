import { sharedIncidents } from "../shared/incidents.mjs";
export const banned =
  /\b(?:hack(?:s|ed|ers?|ing)?|breach(?:es|ed|ing)?|attack(?:s|ed|ers?|ing)?|stolen)\b/i;
export function blank(p) {
  return {
    id: p.id,
    country: p.country,
    level: -1,
    summary: "The source check is still incomplete.",
    unknown: "How the service is running is still unclear.",
    action: "Check the official page if you need to use it now.",
    use: "unknown",
    confidence: "Awaiting a check",
    checkedAt: null,
    source: "Clear Skies",
    news: [],
    sources: [],
    partial: true,
  };
}
export function quiet(p, source) {
  const clear =
    source.role === "service" &&
    source.kind === "status" &&
    p.coverage === "Service feed and news" &&
    !p.watch;
  return {
    level: clear ? 0 : -2,
    summary: clear
      ? source.name + " lists no current problems."
      : source.role === "publisher"
        ? "The provider's publications were read; no matching current report identified."
        : "No matching recent reports in the provider-specific source checked.",
    unknown: clear
      ? "This check covers the services listed by the source."
      : "This does not establish current service availability, and coverage may miss problems.",
    action: clear ? "Nothing to do from this status source." : "Check the official provider page if you need to use the service.",
    use: "unknown",
    confidence: clear ? "Service source checked" : "News checked",
    source: source.name,
    evidence: source.home,
  };
}
export function describe(report, source) {
  const news = source.kind === "news",
    outage = report.kind === "outage";
  const level = news
    ? 1
    : outage
      ? 2
      : report.kind === "customer_details" && report.data_at_risk === "may_be"
        ? 4
        : 3;
  // The public sentence is controlled copy. A model cannot turn an outage into a claim about personal details.
  const summary = [
    "",
    "some people may have trouble using the service.",
    "part of the service may be unavailable.",
    "there may be a security issue.",
    "some customer details may have been affected.",
  ][level];
  return {
    level,
    summary: source.name + " reports " + summary,
    unknown:
      level <= 2
        ? "It is unclear how widely this affects people."
        : "The full picture is still unclear.",
    action:
      level < 3
        ? "Check the latest service update before trying again."
        : level === 3
          ? "Look for updates on the official page."
          : "Read the company’s advice and check for unexpected messages.",
    use: news ? "unknown" : report.can_use,
    confidence: news ? "Reported by news" : "Stated by the service",
    source: source.name,
  };
}
export function commonNotes(places, rows) {
  const incidents = sharedIncidents(
    places,
    new Map(rows.map((r) => [r.id, r])),
  );
  return incidents.flatMap((i) => {
    const members = places.filter((p) => i.ids.includes(p.id));
    return [...new Set(members.map((p) => p.country))].map((country) => {
      const providers = members
        .filter((p) => p.country === country)
        .map((p) => ({ name: p.name, url: p.status || p.website }));
      return {
        country,
        group: i.title,
        count: providers.length,
        providers,
        text: i.summary,
        evidence: i.url,
      };
    });
  });
}
