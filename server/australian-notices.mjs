import { XMLParser, XMLValidator } from "fast-xml-parser";
import { parseHTML } from "linkedom";
import brisbaneLocalities from "../shared/brisbane-localities.json" with { type: "json" };
import { parseFeed } from "./feed.mjs";

// Locality names from Brisbane City Council's Suburb Boundaries dataset
// https://data.brisbane.qld.gov.au/explore/dataset/suburb-boundaries/
const brisbane = new Map(brisbaneLocalities.map((s) => [s.toLowerCase(), s]));
const melbourneLocation =
  /\b(?:Melbourne|Docklands|Southbank|Carlton|Parkville|Flemington|Toorak|South Yarra|South Wharf|Kensington|Dandenong|Glen Huntly|Airport West|Sandringham|Ringwood|Sunshine North)\b(?![ -]+(?:road|rd\b|street|st\b|avenue|drive|cup|football|airport in))/i;
const brisbaneCity =
  /\bbrisbane\b(?![ -]+(?:road|rd\b|street|st\b|valley|water\b))/i;
const xml = new XMLParser({
  ignoreAttributes: false,
  removeNSPrefix: true,
  parseTagValue: false,
});
const dayMs = 86400000;
const brisbaneDay = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Australia/Brisbane",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
export function australianDate(area, value) {
  return (area === "brisbane" ? brisbaneDay : melbourneDay).format(value);
}
const melbourneDay = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Australia/Melbourne",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function policeNewsRequest() {
  return {
    method: "POST",
    body: JSON.stringify({
      query: {
        bool: {
          filter: [
            { terms: { type: ["news"] } },
            { terms: { field_topic_name: ["Breaking News"] } },
            { terms: { field_node_site: [4] } },
            { range: { field_news_date: { gte: "now-30d" } } },
          ],
        },
      },
      size: 150,
      sort: [{ field_news_date: "desc" }],
      _source: ["title", "url", "field_news_date"],
    }),
  };
}
export function australianRecords(source, body, now) {
  switch (source.id) {
    case "qps-brisbane":
      return parseFeed({ format: "rss" }, body).items.filter(
        (r) =>
          brisbaneCity.test(r.title) ||
          brisbane.has(r.title.split(/[,–]/).at(-1).trim().toLowerCase()),
      );
    case "qfd-warnings": {
      if (/<!DOCTYPE/i.test(body) || XMLValidator.validate(body) !== true)
        throw Error("Invalid warnings feed");
      const feed = xml.parse(body).feed;
      if (!feed || !feed.title || !feed.updated)
        throw Error("Unknown warnings feed");
      return [feed.entry || []]
        .flat()
        .filter((e) => brisbaneCity.test(e.title))
        .map((e) => ({
          key: e.id,
          title: e.title,
          date: e.updated,
          url: source.page,
        }));
    }
    case "energex-brisbane": {
      const features = JSON.parse(body).features;
      const outages = new Map();
      for (const { attributes: a } of features) {
        if (typeof a.SUBURBS !== "string" || !Number.isFinite(a.START))
          continue;
        for (const part of a.SUBURBS.split(/[,;\/]/)) {
          const suburb = part.trim().toLowerCase();
          if (brisbane.has(suburb))
            outages.set(suburb, Math.max(outages.get(suburb) || 0, a.START));
        }
      }
      return [...outages].map(([suburb, start]) => ({
        key: suburb,
        title: "Unplanned power outage · " + brisbane.get(suburb),
        date: new Date(start).toISOString(),
        url: source.page,
        dateLabel: "Outage started",
      }));
    }
    case "vicpol-melbourne":
      return JSON.parse(body)
        .hits.hits.map((h) => h._source)
        .filter(
          (s) =>
            s.url?.[0]?.startsWith("/site-4/") &&
            melbourneLocation.test(s.title?.[0]),
        )
        .map((s) => ({
          title: s.title[0],
          url: s.url[0].slice(7),
          date: s.field_news_date?.[0],
        }));
    case "frv-melbourne": {
      const { document } = parseHTML(body);
      const cards = [...document.querySelectorAll(".rpl-card")].filter((c) =>
        c.querySelector('[data-cy="date"]'),
      );
      if (!cards.length) throw Error("Unknown fire news index");
      return cards
        .map((c) => {
          const a = c.querySelector('[data-cy="title"] a');
          return {
            title: a?.textContent.trim(),
            url: a?.getAttribute("href"),
            date: c.querySelector('[data-cy="date"]').textContent.trim(),
          };
        })
        .filter((r) => melbourneLocation.test(r.title));
    }
    case "metro-melbourne": {
      const today = melbourneDay.format(now),
        weekAhead = melbourneDay.format(now + 7 * dayMs);
      return JSON.parse(body)
        .filter(
          (r) =>
            /^\d{4}-\d{2}-\d{2}$/.test(r.start) &&
            /^\d{4}-\d{2}-\d{2}$/.test(r.end) &&
            r.end > today &&
            r.start <= weekAhead &&
            r.dateTimeText &&
            r.titleHTML,
        )
        .map((r) => ({
          title: parseHTML(
            "<span>" + r.titleHTML + "</span>",
          ).document.querySelector("span").textContent,
          url: r.extendedProps?.link,
          date: r.start,
          calendarEnd: r.end,
          schedule: r.dateTimeText.trim(),
        }));
    }
    default:
      throw Error("Unknown Australian source");
  }
}
export function calendarVisible(end, now) {
  return end > melbourneDay.format(now);
}
