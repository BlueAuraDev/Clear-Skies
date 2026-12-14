const fpsMembers = new Set([
  "GB:adyen",
  "barclays",
  "GB:co-op-bank",
  "hsbc",
  "lloyds",
  "GB:metro-bank",
  "monzo",
  "GB:nationwide",
  "natwest",
  "GB:revolut",
  "GB:santander-uk",
  "GB:starling",
  "GB:stripe",
  "GB:tesco-bank",
  "GB:tsb",
  "GB:virgin-money",
  "GB:wise",
]);
const participantList =
  "https://www.wearepay.uk/what-we-do/payment-systems/faster-payment-system/payment-system-participant-list/";
// Older saved forecasts identify the same multi-country status in their summary.
export function countryLevel(row) {
  if (
    row.level > 0 &&
    (row.worldwideStatus ||
      row.summary?.endsWith(
        " lists a change on its worldwide page. Local effects are unclear.",
      ))
  )
    return -1;
  return row.level;
}
export function sharedIncidents(places, rows) {
  const indexed = new Map();
  for (const p of places) {
    const row = rows.get(p.id);
    if (!row || row.level <= 0 || !row.evidence || !row.checkedAt) continue;
    const source = row.sources.find(
      (s) =>
        s.ok &&
        s.checkedAt === row.checkedAt &&
        (s.name === row.source ||
          s.updates?.some((u) => u.url === row.evidence)),
    );
    if (!source) continue;
    // An identical bulletin, or an identical current status on one service feed.
    const notice =
      source.updates?.find((u) => u.url === row.evidence) ??
      row.news.find((u) => u.url === row.evidence);
    if (!notice && (!source.feedUrl || source.kind !== "status")) continue;
    const key = JSON.stringify([
      source.feedUrl || source.url,
      row.evidence,
      notice?.title || row.summary,
      row.level,
    ]);
    const item = indexed.get(key) ?? {
      key,
      title: notice?.title || row.source,
      summary: row.summary,
      source: row.source,
      url: row.evidence,
      checkedAt: row.checkedAt,
      level: row.level,
      ids: [],
      aggregate: !notice,
    };
    item.ids.push(p.id);
    indexed.set(key, item);
  }
  const shared = [...indexed.values()].filter((i) => i.ids.length > 1);
  const fps = rows.get("GB:fps");
  const namedNotice =
    fps &&
    [...fps.news, ...fps.sources.flatMap((s) => s.updates || [])].some(
      (n) =>
        n.url === fps.evidence &&
        /\b(faster payments?|fps)\b/i.test(n.title) &&
        /\b(?:slow|delay|outage|unavailab|disrupt|interrupt|degrad|fault|incident|issue)\w*/i.test(
          n.title,
        ),
    );
  if (
    namedNotice &&
    (fps.level === 1 || fps.level === 2) &&
    !fps.partial &&
    fps.evidence &&
    fps.checkedAt &&
    places.some((p) => p.id === fps.id)
  ) {
    const ids = places
      .filter((p) => fpsMembers.has(p.id) && !p.local)
      .map((p) => p.id);
    const existing = shared.find((incident) => incident.ids.includes(fps.id));
    if (existing && ids.length) {
      existing.ids = [...new Set([...existing.ids, ...ids])];
      existing.relationship = participantList;
    } else if (ids.length)
      shared.push({
        key: "GB:fps",
        title: "Faster Payments",
        source: fps.source,
        summary: fps.summary,
        url: fps.evidence,
        level: fps.level,
        checkedAt: fps.checkedAt,
        ids: [fps.id, ...ids],
        relationship: participantList,
      });
  }
  return shared;
}

// Rows passed by the forecast have already had stale checks downgraded.
export function savedPlacesStatus(places, rows, incidents) {
  if (!places.length)
    return { tone: "neutral", label: "Which services do you rely on?" };
  const selected = places.map((p) => rows.get(p.id));
  const levels = selected.map((row) => (row ? countryLevel(row) : -1));
  if (levels.some((n) => n >= 3))
    return { tone: "red", label: "Provider security alert" };
  if (levels.includes(2))
    return { tone: "red", label: "Service issue reported" };
  if (levels.includes(1))
    return { tone: "amber", label: "Possible service issue" };
  if (
    selected.some((row) => row && row.level > 0) ||
    incidents.some((i) => places.some((p) => i.ids.includes(p.id)))
  )
    return { tone: "amber", label: "Related service report" };
  if (levels.includes(-3))
    return { tone: "amber", label: "Local notice reported" };
  if (selected.every((row) => row?.level === 0 && !row.partial))
    return { tone: "green", label: "All selected places checked clear" };
  return { tone: "neutral", label: "Overall status unconfirmed" };
}
