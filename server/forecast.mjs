import { ukNotices } from "./uk-notices.mjs";
import { matches } from "./match.mjs";
import { blank, quiet, describe, commonNotes, banned } from "./public-copy.mjs";
import { cfsTitle, cfsFeed } from "./cfs-fire-ban.mjs";
import { historicalFormats } from "./feed.mjs";
const DAY = 86400000;
const londonDate = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/London",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
export const londonDay = (ms) => londonDate.format(ms);
export const titleFor = (item) =>
  banned.test(item.title) ? "Read the publisher’s update" : item.title;
export const sectorSource = (s, p) =>
  s.countries.includes(p.country) &&
  (s.sectors.includes(p.sector) ||
    s.owners.some((o) => ["GB:ncsc", "GB:ico"].includes(o)));
// Source-specific credit for already registered, reviewed feeds only.
export function sourceAttribution(source, success) {
  if (source.format === "cfs-fire-ban" && success)
    return "The Government of South Australia, "+cfsTitle+", sourced on "+new Intl.DateTimeFormat("en-GB",{timeZone:"Australia/Adelaide",day:"numeric",month:"long",year:"numeric"}).format(success)+", "+cfsFeed+". CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/); selected current-day facts only.";
  if (source.format === "govuk-current-alerts")
    return "Source: GOV.UK Emergency Alerts Service. Contains public sector information licensed under the Open Government Licence v3.0.";
  if (source.format === "ofgem-portal-notice")
    return "Ofgem · Crown copyright information under the Open Government Licence v3.0.";
  if (source.id === "environment-agency-service")
    return "This uses Environment Agency flood and river level data from the real-time data API (Beta). Open Government Licence v3.0.";
  if (source.id === "fsa-publisher")
    return "Food Standards Agency · Open Government Licence v3.0.";
  if (source.id === "AU:act-esa-service")
    return "ACT Emergency Services Agency · Current Incidents GeoRSS, CC BY 4.0. Response incidents, not public warnings.";
  return source.licence?.includes("TfL")
    ? "Powered by TfL Data"
    : source.licence?.includes("Open Government Licence")
      ? "Contains public sector information licensed under the Open Government Licence v3.0."
      : source.licence?.includes("CC BY")
        ? "Source: " + source.name + ". Check the publisher’s CC BY 4.0 attribution and terms."
        : source.licence?.includes("BoM")
          ? "Bureau of Meteorology · Personal and non-commercial use only."
          : "";
}
export function snapshot({
  places,
  checks,
  signals = [],
  pending = new Set(),
  pendingNews = new Map(),
  now,
  prior,
}) {
  const rows = places
    .filter((p) => !p.local)
    .map((p) => {
      const relevant = checks.filter(
        (c) =>
          c.source.owners.includes(p.id) ||
          (c.source.role === "national" &&
            c.source.countries.includes(p.country)),
      );
      // Verified sector publishers provide limited news coverage where a place has no working search feed.
      if (
        !relevant.some(
          (c) => c.ok && ["national", "fallback"].includes(c.source.role),
        )
      ) {
        relevant.push(
          ...checks
            .filter(
              (c) =>
                c.ok &&
                !relevant.includes(c) &&
                c.source.kind === "news" &&
                sectorSource(c.source, p),
            )
            .slice(0, 2)
            .map((c) => ({ ...c, source: { ...c.source, role: "national" } })),
        );
      }
      // A matching independent feed may have been used for review even if
      // other coverage was available. Retain that source's existing identity
      // and check timestamp, not its unlicensed headline or excerpt.
      for (const c of checks)
        if (c.ok && pendingNews.get(p.id)?.has(c.source.id) &&
          !relevant.some((r) => r.source.id === c.source.id))
          relevant.push(c);
      const summaries = relevant.map((c) => ({
        name: c.source.name,
        url: c.source.home,
        kind: c.source.kind,
        role: c.source.role,
        ...(c.source.id === "tfl-service" && c.ok && c.data.tflCoverageComplete === true
          ? { tflCoverageComplete: true } : {}),
        ok: c.ok,
        attemptedAt: c.attempted ? new Date(c.attempted).toISOString() : null,
        // A publisher's explicit response-list expiry can be shorter than
        // ordinary poll freshness. Clients must not present a cached read as
        // current past this time even if no new forecast has arrived yet.
        freshForMinutes: c.data.validUntil && c.success && Number.isFinite(Date.parse(c.data.validUntil))
          ? Math.max(0, Math.min(Math.max(3 * (c.source.interval || 0), 40), (Date.parse(c.data.validUntil) - c.success - 1) / 60000))
          : Math.max(3 * (c.source.interval || 0), 40),
        readState: c.ok
          ? "read"
          : c.lastAttemptOk === true
            ? "stale"
            : c.lastAttemptOk === false
              ? "unavailable"
              : c.attempted === null
                ? "not_checked"
                : "unconfirmed",
        ...(c.source.url && c.source.url !== c.source.home && c.source.role !== "service" ? { sourceUrl: c.source.url } : {}),
        ...(c.ok && pendingNews.get(p.id)?.has(c.source.id)
          ? { matchingNewsPending: true } : {}),
        ...(c.ok && c.data.indicator === "advisory" && c.data.advisory
          ? { advisoryText: c.data.advisory } : {}),
        ...(c.source.scope ? { scope: c.source.scope } : {}),
        ...(c.ok && c.source.id === "environment-agency-service" && c.data.floodAreas
          ? {floodAreas:c.data.floodAreas} : {}),
        ...(c.ok && c.source.format === "cfs-fire-ban" && c.data.cfsSchedule ? {
          cfsSchedule: {localDate:c.data.cfsSchedule.localDate,localExpiryDate:c.data.cfsSchedule.localExpiryDate,expiresAt:c.data.cfsSchedule.expiresAt,issuedAt:c.data.cfsSchedule.issuedAt,districts:c.data.cfsSchedule.districts.map(d=>({name:d.name,rating:d.rating,ban:d.ban}))},
        } : {}),
        ...(c.source.announcementsOnly && c.source.scope
          ? { scope: c.source.scope }
          : {}),
        ...(c.source.announcementsOnly && p.country !== "WW"
          ? {
              announcements: c.ok
                ? c.data.items
                    .filter((i) => Date.parse(i.date) <= now)
                    .sort((a, b) => Date.parse(b.date) - Date.parse(a.date))
                    .slice(0, 5)
                    .map((i) => ({
                      title: titleFor(i),
                      date: i.date,
                      url: i.url,
                      // FSA alert-specific provenance is already validated by
                      // parseFsa. Older saved items may not contain it at all.
                      ...(c.source.id === "fsa-publisher" && i.foodAlert ? {
                        foodAlert: {
                          scope: i.foodAlert.scope,
                          published: i.foodAlert.published,
                          updated: i.foodAlert.updated,
                          kind: i.foodAlert.kind,
                          action: i.foodAlert.action,
                        }
                      } : {}),
                    }))
                : [],
            }
          : {}),
        ...(c.source.role === "service" && c.source.url
          ? {
              feedUrl: c.source.url,
              ...([
                "status-html",
                "govuk-current-alerts",
                "cfs-fire-ban",
                "act-response-rss",
                "ofgem-portal-notice",
                ...historicalFormats,
                "scoped-statuspage",
                "adyen-incidents",
                "asx-notices",
              ].includes(c.source.format)
                ? {
                    pageRead: true,
                    report: historicalFormats.has(c.source.format),
                    ...(c.ok
                      ? {
                          bulletins: (c.data.bulletins || []).map((b) => ({
                            label: titleFor({ title: b.label }),
                            detail: titleFor({ title: b.detail }),
                            ...(b.url ? { url: b.url } : {}),
                            ...(c.source.format === "govuk-current-alerts" && b.emergencyAlert ? {
                              emergencyAlert: {scope:b.emergencyAlert.scope,broadcastDate:b.emergencyAlert.broadcastDate,testNotice:b.emergencyAlert.testNotice === true},
                            } : {}),
                          })),
                        }
                      : {}),
                  }
                : {}),
              ...(c.source.scope ? { scope: c.source.scope } : {}),
              ...(c.data.indicator
                ? { indicator: c.data.indicator }
                : {}),
              updates: c.data.items
                .filter(
                  (i) =>
                    Date.parse(i.date) >= now - 3 * DAY &&
                    Date.parse(i.date) <= now + 300000,
                )
                .sort((a, b) => Date.parse(b.date) - Date.parse(a.date))
                .filter(
                  (i, n, all) => all.findIndex((v) => v.url === i.url) === n,
                )
                .slice(0, 5)
                .map((i) => ({ title: titleFor(i), date: i.date, url: i.url })),
            }
          : {}),
        checkedAt: c.success ? new Date(c.success).toISOString() : null,
        attribution: sourceAttribution(c.source,c.success),
      }));
      if (p.country === "WW") {
        const checked = relevant.filter((c) => c.ok);
        const latest = Math.max(0, ...checked.map((c) => c.success));
        const news = checked
          .filter((c) => ["publisher", "fallback"].includes(c.source.role))
          .flatMap((c) =>
            c.data.items
              .filter((item) => {
                const age = now - Date.parse(item.date);
                return (
                  age >= -300000 &&
                  (age <= 3 * DAY || c.source.keepAnnouncements) &&
                  (c.source.role === "publisher" || matches(p, item, c.source))
                );
              })
              .map((item) => ({
                title: titleFor(item),
                date: item.date,
                url: item.url,
                source: c.source.name,
              })),
          )
          .sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
        return {
          ...blank(p),
          level: -4,
          checkedAt: latest ? new Date(latest).toISOString() : null,
          sources: summaries,
          news: news
            .filter(
              (n, i) => news.findIndex((item) => item.url === n.url) === i,
            )
            .slice(0, 5),
          partial: !checked.length || checked.length < relevant.length,
          summary: "Company coverage and publisher updates.",
          confidence: "Information only",
        };
      }
      // A broad national or sector feed can yield a positively matched report,
      // but its successful read is not a provider-specific check. In particular,
      // a food-safety publisher cannot clear a retailer's cyber or online service.
      const own = relevant.filter(
        (c) => c.source.owners.includes(p.id) &&
          c.source.role !== "fallback" && c.source.role !== "national",
      );
      const providerSearch = relevant.filter((c) =>
        c.source.role === "fallback" && c.source.owners.includes(p.id),
      );
      const providerChecked = [...own, ...providerSearch].filter((c) => c.ok);
      const complete =
        own.every((c) => c.ok) &&
        providerChecked.length > 0 &&
        !pending.has(p.id);
      const successful = relevant.filter((c) => c.ok);
      const status = successful.find(
        (c) => c.source.role === "service" && c.source.kind === "status",
      );
      const tfl = status?.source.id === "tfl-service";
      const lineAdvice = "Check your line and travel time with TfL before travelling.";
      const previous = prior?.rows.find((r) => r.id === p.id);
      const row = {
        ...blank(p),
        sources: summaries,
        partial: !complete || (tfl && !status.data.tflCoverageComplete),
        ...(pending.has(p.id) ? { reviewPending: true } : {}),
        checkedAt: previous?.checkedAt || null,
      };
      const matching = signals
        .filter((s) => s.report.organisation === p.id)
        .sort((a, b) => Date.parse(b.item.date) - Date.parse(a.item.date));
      const active = matching
        .filter(
          (s, i) =>
            s.report.kind !== "resolved" &&
            !matching
              .slice(0, i)
              .some(
                (n) =>
                  n.item.url === s.item.url && n.report.kind === "resolved",
              ),
        )
        .map((s) => ({
          ...describe(s.report, s.source),
          evidence: s.item.url,
          seen: s.success,
          ...(s.report.kind === "outage" && s.source.kind === "news" &&
            s.independentNews !== false
            ? { currentIndependentOutageReport: true } : {}),
        }))
        .sort((a, b) => b.level - a.level);
      row.news = matching
        .filter((s) => s.source.kind !== "status")
        .filter(
          (s, i, a) => a.findIndex((x) => x.item.url === s.item.url) === i,
        )
        .slice(0, 5)
        .map((s) => ({
          title: s.item.title,
          source: s.source.name,
          date: s.item.date,
          url: s.item.url,
        }));
      if (p.watch || p.info) {
        const publisherNews = successful
          .filter(
            (c) =>
              c.source.role === "publisher" && c.source.owners.includes(p.id),
          )
          .flatMap((c) =>
            c.data.items
              .filter(
                (i) =>
                  Date.parse(i.date) >= now - 3 * DAY &&
                  Date.parse(i.date) <= now + 300000,
              )
              .map((i) => ({
                title: titleFor(i),
                source: c.source.name,
                url: i.url,
                date: i.date,
              })),
          );
        const headlines = [...row.news, ...publisherNews].sort(
          (a, b) => Date.parse(b.date) - Date.parse(a.date),
        );
        row.news = headlines
          .filter((s, i) => headlines.findIndex((x) => x.url === s.url) === i)
          .slice(0, 5);
        const last = successful.length
          ? Math.max(...successful.map((c) => c.success))
          : null;
        return {
          ...row,
          level: -4,
          partial: !complete,
          confidence: p.info ? "Information only" : "Sector watch",
          summary: p.info
            ? "Official contact information. Use the linked service for local guidance."
            : "Sector news only. There is no public service status for this card.",
          unknown: "This card does not measure service availability.",
          action: "Read updates from the official source.",
          checkedAt: last ? new Date(last).toISOString() : row.checkedAt,
        };
      }
      const notice = successful.find((c) => c.data.indicator === "advisory");
      if (status?.data.indicator && !["none", "advisory"].includes(status.data.indicator)) {
        active.push({
          level: 2,
          summary:
            status.data.serviceText ||
            status.source.name +
              (status.source.countries.length > 1
                ? " lists a change on its worldwide page. Local effects are unclear."
                : " lists a possible service change."),
          unknown: tfl ? "Bus services, individual stops and personal journeys are outside this check." : "Some parts may still be working.",
          action: tfl ? lineAdvice : "Check the service page before you use it.",
          ...(tfl && status.data.tflLineChanges
            ? { tflLineChanges: status.data.tflLineChanges } : {}),
          ...(status.source.countries.length > 1
            ? { worldwideStatus: true }
            : {}),
          use: tfl || status.source.countries.length > 1 ? "unknown" : "partly",
          source: status.source.name,
          evidence: status.source.home,
          confidence: "Stated by the service",
          seen: status.success,
        });
        active.sort((a, b) => b.level - a.level);
      }
      if (active.length) {
        const { seen, ...details } = active[0];
        return { ...row, ...details, checkedAt: new Date(seen).toISOString() };
      }
      if (notice && p.id === "GB:ofgem") {
        const portals=successful.filter(c=>c.source.format==="ofgem-portal-notice" && c.data.portalNotice?.active);
        if(portals.length) return {
          ...row, level:-3, source:portals[0].source.name,evidence:portals[0].source.home,
          summary:"Ofgem displays dated offline notices for: "+portals.map(c=>c.data.portalNotice.name+" ("+c.data.portalNotice.date.slice(0,10)+")").join("; ")+".",
          unknown:"These are specific scheme portals, not electricity supply or all Ofgem services.",
          action:"If you use a named scheme, read its official notice and check registered-user updates.",
          confidence:"Official scheme portal notices",
          checkedAt:new Date(Math.min(...portals.map(c=>c.success))).toISOString(),
        };
      }
      if (notice)
        return {
          ...row,
          level: -3,
          source: notice.source.name,
          evidence: notice.source.home,
          summary: notice.data.advisory,
          unknown: "Conditions where you are may differ.",
          action: "Check the official notices for your area.",
          confidence: "Official notices",
          checkedAt: new Date(notice.success).toISOString(),
        };
      const bulletin = successful.find((c) => c.data.bulletins?.length);
      if (bulletin)
        return {
          ...row,
          level: -4,
          checkedAt: new Date(bulletin.success).toISOString(),
          source: bulletin.source.name,
          evidence: bulletin.source.home,
          summary: historicalFormats.has(bulletin.source.format)
            ? "The provider has published a historical report. Current availability is unknown."
            : "The provider has published updates for its listed services.",
          action: "Read the service details below.",
          confidence: historicalFormats.has(bulletin.source.format)
            ? "Historical report"
            : "Official service page",
        };
      if (!complete) {
        if (
          previous?.level > 0 &&
          now - Date.parse(previous.checkedAt) < 3 * DAY
        )
          return {
            ...previous, sources: summaries, partial: true,
            reviewPending: pending.has(p.id),
            currentIndependentOutageReport: false,
          };
        if (!providerChecked.length && !pending.has(p.id)) {
          const configured = [...own, ...providerSearch];
          return {
            ...row,
            summary: configured.length
              ? "No current successful provider-specific source check."
              : "No provider-specific source is connected.",
            unknown: "General or sector news is not a check of this service.",
            action: "Check the official provider page before relying on this service.",
            confidence: "Provider-specific coverage incomplete",
          };
        }
        return row;
      }
      const c =
        (status?.data.indicator === "none" ? status : undefined) ||
        providerChecked.find((c) => c.source.role === "publisher") ||
        providerChecked[0];
      const times = providerChecked;
      if (tfl && !status.data.tflCoverageComplete)
        return { ...row, level: -1, partial: true, summary: "TfL line coverage is incomplete.", action: lineAdvice };
      if (c.source.kind === "status" && c.data.indicator !== "none")
        return { ...row, partial: true };
      const value = {
        ...row,
        ...quiet(p, c.source),
        checkedAt: new Date(
          Math.min(...times.map((c) => c.success)),
        ).toISOString(),
      };
      if (status?.data.serviceText) value.summary = status.data.serviceText;
      if (tfl) value.action = lineAdvice;
      return value;
    });
  const sectorNews = {};
  for (const c of checks.filter((c) => c.ok && c.source.sectors.length)) {
    for (const country of c.source.countries)
      for (const sector of c.source.owners.some((x) =>
        ["GB:ncsc", "GB:ico"].includes(x),
      )
        ? [...new Set(places.map((p) => p.sector))]
        : c.source.sectors) {
        const entries = (sectorNews[country + ":" + sector] ??= []);
        for (const i of c.data.items) {
          if (
            now - Date.parse(i.date) > 3 * DAY ||
            Date.parse(i.date) > now + 300000 ||
            entries.some((e) => e.url === i.url)
          )
            continue;
          entries.push({
            title: titleFor(i),
            source: c.source.name,
            date: i.date,
            url: i.url,
          });
        }
      }
  }
  for (const k of Object.keys(sectorNews))
    sectorNews[k] = sectorNews[k]
      .sort((a, b) => Date.parse(b.date) - Date.parse(a.date))
      .slice(0, 5);
  const daily = {
    clear: rows.filter((r) => r.level === 0).length,
    quiet: rows.filter((r) => r.level === -2).length,
    updates: rows.filter((r) => r.level > 0).length,
    pending: rows.filter((r) => r.level === -1).length,
    advisories: rows.filter((r) => r.level === -3).length,
  };
  return {
    version: 3,
    at: new Date(now).toISOString(),
    day: londonDay(now),
    ukNotices: ukNotices(checks, now, londonDay),
    rows,
    daily,
    groups: commonNotes(places, rows),
    sectorNews,
  };
}
