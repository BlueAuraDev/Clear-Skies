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
      : "No recent news reports in the sources checked.",
    unknown: clear
      ? "This check covers the services listed by the source."
      : "News coverage may miss small or local problems.",
    action: "Nothing to do from these reports.",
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
  const active = new Set(
    rows.filter((r) => r.level > 0 && !r.partial).map((r) => r.id),
  );
  const groups = new Map();
  for (const p of places.filter((p) => active.has(p.id)))
    for (const group of p.groups) {
      const key = p.country + "|" + group;
      const list = groups.get(key) || [];
      list.push(p);
      groups.set(key, list);
    }
  return [...groups]
    .filter(([, ps]) => ps.length >= 3)
    .map(([group, ps]) => ({
      group: group.split("|")[1],
      country: ps[0].country,
      count: ps.length,
      providers: ps.map((p) => ({ name: p.name, url: p.status || p.website })),
      text: "Several services may be affected by a shared provider.",
    }));
}
