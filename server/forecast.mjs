import { blank, quiet, describe, commonNotes, banned } from "./public-copy.mjs";
const DAY = 86400000;
export const londonDay = (ms) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/London",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(ms);
export const titleFor = (item) =>
  banned.test(item.title) ? "Read the publisher’s update" : item.title;
export const sectorSource = (s, p) =>
  s.sectors.includes(p.sector) ||
  s.owners.some((o) => ["ncsc", "ico"].includes(o));
export function snapshot({
  places,
  checks,
  signals = [],
  pending = new Set(),
  now,
  prior,
}) {
  const rows = places
    .filter((p) => !p.local)
    .map((p) => {
      const relevant = checks.filter(
        (c) => c.source.owners.includes(p.id) || c.source.role === "national",
      );
      const summaries = relevant.map((c) => ({
        name: c.source.name,
        url: c.source.home,
        kind: c.source.kind,
        ok: c.ok,
        checkedAt: c.success ? new Date(c.success).toISOString() : null,
        attribution: c.source.owners.includes("tfl")
          ? "Powered by TfL Data"
          : c.source.licences.some((t) => t.includes("Open Government Licence"))
            ? "Contains public sector information licensed under the Open Government Licence v3.0."
            : "",
      }));
      const own = relevant.filter(
        (c) => c.source.role !== "fallback" && c.source.role !== "national",
      );
      const news = relevant.filter((c) =>
        ["national", "fallback"].includes(c.source.role),
      );
      const complete =
        own.every((c) => c.ok) &&
        [...own, ...news].some((c) => c.ok) &&
        !pending.has(p.id);
      const successful = relevant.filter((c) => c.ok);
      const status = successful.find(
        (c) => c.source.role === "service" && c.source.kind === "status",
      );
      const previous = prior?.rows.find((r) => r.id === p.id);
      const row = {
        ...blank(p),
        sources: summaries,
        partial: !complete,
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
        }))
        .sort((a, b) => b.level - a.level);
      row.news = matching
        .filter((s) => s.source.kind !== "status")
        .filter(
          (s, i, a) => a.findIndex((x) => x.item.url === s.item.url) === i,
        )
        .slice(0, 5)
        .map((s) => ({
          title: titleFor(s.item),
          source: s.source.name,
          date: s.item.date,
          url: s.item.url,
        }));
      if (status && !["none", "advisory"].includes(status.data.indicator)) {
        active.push({
          level: 2,
          summary: status.source.name + " lists a possible service change.",
          unknown: "Some parts may still be working.",
          action: "Check the service page before you use it.",
          use: "partly",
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
      if (!complete) {
        if (
          previous?.level > 0 &&
          now - Date.parse(previous.checkedAt) < 3 * DAY
        )
          return { ...previous, sources: summaries, partial: true };
        return row;
      }
      const c =
        status ||
        successful.find((c) => c.source.role === "publisher") ||
        successful[0];
      const times = [...own.filter((s) => s.ok), ...news.filter((s) => s.ok)];
      const value = {
        ...row,
        ...quiet(p, c.source),
        checkedAt: new Date(
          Math.min(...times.map((c) => c.success)),
        ).toISOString(),
      };
      if (status?.data.indicator === "advisory") {
        value.level = -3;
        value.summary = status.data.advisory;
        value.confidence = "Official notices";
        value.action = "Check local notices before travelling.";
        value.unknown = "Conditions where you are may differ.";
      }
      return value;
    });
  const sectorNews = {};
  for (const c of checks.filter((c) => c.ok && c.source.sectors.length)) {
    for (const sector of c.source.owners.some((x) =>
      ["ncsc", "ico"].includes(x),
    )
      ? [...new Set(places.map((p) => p.sector))]
      : c.source.sectors) {
      const entries = (sectorNews[sector] ??= []);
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
    version: 2,
    at: new Date(now).toISOString(),
    day: londonDay(now),
    rows,
    daily,
    groups: commonNotes(places, rows),
    sectorNews,
  };
}
