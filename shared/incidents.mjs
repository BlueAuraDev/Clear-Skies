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
const MINUTE = 60000;
export const MAX_FORECAST_AGE = 20 * MINUTE;
// A successful old collection is not a current forecast, even if a publisher
// had previously been checked. Honour the same window in all live views.
export function forecastIsCurrent(collectedAt, now, online = true) {
  const t = Date.parse(collectedAt);
  return online && Number.isFinite(t) && now >= t - MINUTE && now - t < MAX_FORECAST_AGE;
}
export function freshSource(source, now) {
  const t = Date.parse(source?.checkedAt);
  return !!source?.ok && (!source.readState || source.readState === "read") &&
    Number.isFinite(t) && now >= t - MINUTE &&
    now - t <= (source.freshForMinutes ?? 60) * MINUTE;
}
function pendingEvidence(row) {
  return !!row.reviewPending || !!row.sources?.some((s) => s.matchingNewsPending);
}
// Normalise a row before any weather icon, saved verdict or country/sector
// aggregation. Keep the original source states, links and timestamps: a
// neutral overall verdict does not erase independently checked evidence.
export function currentServiceRow(row, now, forecastCurrent = true) {
  const direct = row.sources.find((s) => s.kind === "status" && !s.report && !s.pageRead &&
    (s.indicator === "none" || s.indicator === undefined) &&
    (s.name === row.source || s.url === row.evidence));
  const evidence = row.level === 0 ? direct : row.sources.find((s) => s.name === row.source);
  // Older v3 snapshots could use a broad national/sector feed as the
  // sole basis for a quiet verdict. Preserve its source metadata, but do not
  // show a provider check or a "nothing to do" instruction from that evidence.
  if (row.level === -2 && (evidence?.role === "national" ||
    !row.sources.some(s => ["service","publisher","fallback"].includes(s.role) && freshSource(s, now)))) {
    return {
      ...row, level: -1, partial: true, checkedAt: null,
      source: "Clear Skies", evidence: undefined, use: "unknown",
      confidence: "Provider-specific coverage incomplete",
      currentIndependentOutageReport: false,
      summary: "No current successful provider-specific source check.",
      unknown: "General or sector news is not a check of this service.",
      action: "Check the official provider page before relying on this service.",
    };
  }
  const stamp = row.level <= 0 && evidence ? evidence.checkedAt : row.checkedAt;
  const checked = Date.parse(stamp);
  const rowFresh = Number.isFinite(checked) && now >= checked - MINUTE && now - checked <= 60 * MINUTE;
  const candidate = row.level >= 0 || row.level === -2 || row.level === -3;
  const clear = row.level === 0;
  const pending = pendingEvidence(row);
  const portalStale = row.level === -3 && row.confidence === "Official scheme portal notices" &&
    row.sources.some(s=>s.ok && s.scope?.startsWith("Ofgem scheme portal:") && s.indicator==="advisory" && !freshSource(s,now));
  // Older cached TfL snapshots had no evidence that all five modes were read.
  const unverifiedLines = clear && row.id === "GB:tfl" && !direct?.tflCoverageComplete;
  const stale = candidate && (!rowFresh || portalStale || unverifiedLines || (evidence && !freshSource(evidence, now)) || (clear && !freshSource(direct, now)));
  if (stale || (clear && (!forecastCurrent || row.partial || pending))) {
    const summary = clear
      ? pending
        ? "Matching news is awaiting verification. Overall service status is unconfirmed."
        : !forecastCurrent
          ? "The forecast collection is delayed or unavailable. Current service status is unconfirmed."
          : "A fresh and complete source check is needed to confirm the current status."
      : row.level > 0
        ? "Last reported: " + row.summary + " A fresh check is needed to confirm whether this still applies."
        : "A fresh source check is needed to confirm the current status.";
    return {
      ...row, level: -1, partial: true, checkedAt: stamp ?? row.checkedAt,
      source: row.level > 0 ? row.source : "Clear Skies",
      evidence: row.level > 0 ? row.evidence : undefined,
      currentIndependentOutageReport: false,
      confidence: "Awaiting a check", summary, use: "unknown",
      action: "Check the provider’s latest notice before relying on this service.",
    };
  }
  // A delayed collection must not erase a still-recent confirmed report. Mark
  // the collection incomplete, preserve the published evidence and its date.
  if (!forecastCurrent && row.level > 0) return {
    ...row, partial: true,
    summary: row.summary + " The forecast collection is delayed or unavailable; check the publisher for the latest information.",
  };
  return stamp && stamp !== row.checkedAt ? { ...row, checkedAt: stamp } : row;
}
// A retained, expired incident is evidence of the last report, not proof
// that the interruption is current. Unconfirmed status checks are dated too.
export function reportEvidenceLabel(row) {
  // Information-only listings may retain a check from a previous collection.
  if (row.level === -4) return "Last recorded check";
  if (row.level === -1) return row.evidence ? "Last reported evidence" : "Last completed source check";
  return "Current report evidence";
}
// Older saved forecasts identify the same multi-country status in their summary.
export function countryLevel(row) {
  if (row.level === 0 && (row.partial || pendingEvidence(row))) return -1;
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
  if (levels.every((level) => level === 0))
    return { tone: "green", label: "Official feeds list no current problems for selected services" };
  return { tone: "neutral", label: "Overall status unconfirmed" };
}
