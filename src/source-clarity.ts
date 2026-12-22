// Display source evidence, not the aggregate forecast timestamp. Fields
// introduced after saved v3 snapshots are optional so offline views stay honest.
import type { Row, Source } from "./types";

export function sourceType(s: Source) {
  if (s.scope?.startsWith("Ofgem scheme portal:") && s.pageRead) return "Official scheme portal notice";
  if (s.report) return "Official historical report";
  if (s.indicator === "advisory") return "Official local notices";
  if (s.pageRead) return "Official published notices";
  if (s.kind === "status") return "Official service-status feed";
  if (s.kind === "company")
    return s.feedUrl ? "Official service notices" : "Official publisher announcements";
  if (s.role === "national") return "General news feed";
  if (s.role === "fallback" || s.name.includes("Google News search"))
    return "News search";
  return "News feed";
}

export function sourceState(s: Source, now: number = Date.now()) {
  if (s.ok) {
    const stamp = s.checkedAt && Date.parse(s.checkedAt);
    if (!stamp || !Number.isFinite(stamp)) return "unconfirmed";
    if (now - stamp > (s.freshForMinutes ?? 60) * 60000) return "stale";
    return "read";
  }
  return s.readState === "not_checked" ||
    s.readState === "unavailable" ||
    s.readState === "stale"
    ? s.readState
    : "unconfirmed";
}

export function sourceResult(s: Source, row?: Row, now = Date.now()): string {
  const state = sourceState(s, now);
  if (state === "not_checked") return "Not checked yet";
  if (state === "unavailable") return "Latest check unavailable";
  if (state === "stale") return "Last successful read no longer current";
  if (state !== "read") return "No current check confirmed";
  const type = sourceType(s);
  if (type === "Official service-status feed") {
    const result = s.indicator;
    if (result === "none" ||
      (!result && row?.level === 0 && row.source === s.name))
      return "Publisher lists no current problems for the services covered";
    if (result) return "Publisher lists a service change" +
      (({ minor: " (minor incident)", major: " (major incident)", critical: " (critical incident)", maintenance: " (maintenance)" } as Record<string, string>)[result] ?? "");
    return "Source read successfully; see publisher for current service details";
  }
  if (type === "Official scheme portal notice") return (s.advisoryText || "Dated portal notice read.") + " Does not establish electricity supply or other service availability.";
  if (type === "Official local notices")
    return (s.advisoryText ? s.advisoryText + " " : "") +
      "Local notices read; not an all-clear for your address";
  if (s.kind === "company" || s.pageRead || s.report)
    return "Publisher read successfully; not a live availability check";
  if (s.matchingNewsPending)
    return "Read successfully; matching news found, awaiting verification. This is not a confirmed incident.";
  return row?.news.some((n) => n.source === s.name)
    ? "Read successfully; matching reports shown below"
    : "Read successfully; no matching headlines shown";
}

export function sourceSummary(row?: Row, now = Date.now()): string {
  const sources = row?.sources ?? [];
  if (!sources.length)
    return "No source check recorded. Service availability is unconfirmed.";
  const status = sources.filter((s) => sourceType(s) === "Official service-status feed");
  const names = sources.filter((s) => !status.includes(s));
  const ranked = [...status, ...names.filter((s) => s.kind === "company" || s.kind === "status"),
    ...names.filter((s) => s.kind === "news" && (s.role === "fallback" || s.name.includes("Google News search"))),
    ...names.filter((s) => s.kind === "news" && !(s.role === "fallback" || s.name.includes("Google News search")))];
  const seen = [...new Set([...ranked, ...sources])];
  const shortState = (s: Source) => {
    const state = sourceState(s, now);
    const status = state === "read" ? (sourceType(s) === "Official service-status feed"
      ? (s.indicator === "none" || row?.level === 0 && row.source === s.name
        ? "no current problems listed" : s.indicator ? "service change listed" : "read")
      : s.matchingNewsPending ? "matching news awaiting verification" : "read") :
      state === "not_checked" ? "not checked yet" :
        state === "unavailable" ? "unavailable" :
          state === "stale" ? "needs fresh check" : "check unconfirmed";
    const stamp = s.checkedAt && Date.parse(s.checkedAt);
    if (!stamp || !Number.isFinite(stamp)) return status + "; no successful read";
    const date = new Intl.DateTimeFormat("en-GB", {
      day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "UTC",
    }).format(stamp);
    return status + "; last read " + date + " UTC";
  };
  return [
    status.length ? "Official service status:" : "No verified live service-status feed.",
    ...seen.slice(0, 4).map((s) => sourceType(s) + ": " + s.name + " (" + shortState(s) + ")"),
    ...(seen.length > 4 ? ["+" + (seen.length - 4) + " more in report"] : []),
    ...(!status.length ? ["Not an all-clear."] : []),
    ...(!sources.some((s) => s.kind === "news") ? ["No news feed configured."] :
      !sources.some((s) => s.role === "fallback" || s.name.includes("Google News search")) &&
        sources.filter((s) => s.kind === "news").every((s) => s.role === "national")
        ? ["General news only; no provider-specific news search connected."] : []),
    ...(row?.reviewPending ? ["Matching reports still need review; service impact is unconfirmed."] : []),
    ...(sourceConflict(row, now) ? [sourceConflict(row, now)] : []),
  ].join(" · ");
}

export function sourceStatusLabel(row: Row): string {
  if (row.level === 0) return "Official feed: no current problems listed";
  if (row.level === -2) return "No matching news reports · status unconfirmed";
  if (row.level === -1) return row.confidence === "Provider-specific coverage incomplete" ? "Provider-specific check incomplete · status unconfirmed" : "Source check incomplete";
  if (row.level === -4)
    return row.confidence === "Official service page" ? "Publisher notices · status unconfirmed" :
      row.confidence === "Historical report" ? "Historical report · current status unknown" :
        "Not a live service availability rating";
  return row.level === -3 ? (row.confidence === "Official scheme portal notices" ? "Official scheme portal notices · scope limited" : "Official local notices") :
    row.level === 1 ? "Reported issue · not confirmed by provider" :
      row.level === 2 ? (row.sources.some(s=>s.name===row.source && s.indicator==="maintenance") ? "Provider lists maintenance" : "Provider reports a service change") :
        row.level === 3 ? "Provider reports possible security issue" :
          row.level === 4 ? "Provider says customer data may be affected" : "Coverage unconfirmed";
}

// A classified active news report is not hidden by a publisher's quiet status
// feed; do not raise a conflict from raw or pending headlines.
export function sourceConflict(row?: Row, now = Date.now()): string | undefined {
  if (row?.level !== 1 || !row.currentIndependentOutageReport) return;
  const independent = row.sources.find((s) => s.kind === "news" && s.name === row.source &&
    sourceState(s, now) === "read" &&
    row.news.some((n) => n.source === s.name && n.url === row.evidence));
  const official = row.sources.find((s) =>
    sourceType(s) === "Official service-status feed" &&
    sourceState(s, now) === "read" && s.indicator === "none");
  if (independent && official)
    return official.name + " lists no current problems for the services it covers, but " +
      (independent.role === "fallback" ? "news found via " : "") + independent.name +
      " reports a possible issue. The service feed has not confirmed it; the overlap and local impact are unconfirmed. Check both sources.";
}

// Compare attempts and successes within the SAME source, never across feeds.
export function sourceCheckTimes(s: Source) {
  const valid = (date?: string | null) => date && Number.isFinite(Date.parse(date)) ? date : null;
  const latestAttempt = valid(s.attemptedAt), lastSuccess = valid(s.checkedAt);
  const same = !!latestAttempt && !!lastSuccess && Date.parse(latestAttempt)===Date.parse(lastSuccess);
  const outcome = !latestAttempt ? "Not recorded" : same ? "Succeeded" :
    (!s.ok || s.readState === "unavailable") && (!lastSuccess || Date.parse(latestAttempt)>Date.parse(lastSuccess)) ? "Unsuccessful or unavailable" : "Outcome unconfirmed";
  return {latestAttempt,lastSuccess,same,outcome};
}
export function primaryEvidenceSources(row: Row): Source[] {
  const official = row.sources.filter(s=>sourceType(s)==="Official service-status feed");
  const named = row.sources.find(s=>s.name===row.source && s.kind==="news");
  const news = named || row.sources.find(s=>s.kind==="news" && s.matchingNewsPending) || row.sources.find(s=>s.kind==="news" && s.role==="fallback") || row.sources.find(s=>s.kind==="news");
  const primary = row.sources.find(s=>s.name===row.source && s.kind!=="news");
  const publisher = primary && !official.includes(primary) ? primary : !official.length ? row.sources.find(s=>s.kind==="company" || s.kind==="status" || s.pageRead || s.report) : undefined;
  return [...official,...(publisher?[publisher]:[]),...(news?[news]:[])];
}
