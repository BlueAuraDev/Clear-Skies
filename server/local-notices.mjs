import {
  australianRecords,
  australianDate,
  policeNewsRequest,
  calendarVisible,
} from "./australian-notices.mjs";
import { parseHTML } from "linkedom";
import areas from "../shared/local-areas.json" with { type: "json" };
import { boundedText, parseFeed } from "./feed.mjs";

const DAY = 86400000;
const text = (el) => el?.textContent?.replace(/\s+/g, " ").trim() || "";
const serviceTopic =
  /\b(water|electricity|power|outages?|interruptions?|waste|refuse|sewage|roads?|closures?|traffic|flood\w*|fires?|wildfires?|evacuat\w*|emergenc\w*|storms?|warnings?|restrictions?)\b/i;
// A named town in a service area list or a locality phrase. A person's
// surname and Cape Town's Darling Street also appear in provincial news.
const darlingTown =
  /(?:\b(?:in|at|near|around|outside|from|to|affecting|serving|including)\s+|[,;:]\s*|^)(?:the town of\s+)?Darling\b(?![ -]+(?:Street|St\.?\b|Road|Rd\b|Lane|Drive|Harbour|Downs))|\bDarling\s+(?:police|SAPS|residents|community|area|town|water|substation|clinic|station|municipal|landfill)\b/i;

function articles(cards, convert) {
  if (!cards.length) throw Error("Unrecognised publication index");
  return Array.from(cards, convert);
}

function records(source, body, now) {
  if (source.id === "west-coast")
    return parseFeed({ format: "rss" }, body).items;
  if (source.id === "tfl") {
    return JSON.parse(body)
      .filter(
        (r) =>
          /^active\b/i.test(r.status) &&
          Date.parse(r.startDateTime) <= now &&
          Date.parse(r.endDateTime) >= now,
      )
      .map((r) => ({
        title:
          (r.subCategory || r.category || "Road disruption") +
          " · " +
          r.location,
        location: r.location,
        url: source.page,
        key: r.id,
        date: r.currentUpdateDateTime || r.lastModifiedTime || r.startDateTime,
        until: r.endDateTime,
      }));
  }
  const { document } = parseHTML(body);
  if (source.id === "saps")
    return articles(
      document.querySelectorAll('a[href*="msspeechdetail.php?nid="]'),
      (a) => ({
        title: text(a),
        url: a.getAttribute("href"),
        date: text(a.closest("tr"))
          .match(/\d{4}\/\d{2}\/\d{2}/)?.[0]
          .replaceAll("/", "-"),
      }),
    );
  if (source.id === "swartland")
    return articles(
      [...document.querySelectorAll('a[href*="/news-and-events/"]')].filter(
        (a) => a.parentElement?.querySelector("h3"),
      ),
      (a) => {
        const card = a.parentElement;
        return {
          title: text(card.querySelector("h3")),
          url: a.getAttribute("href"),
          date: text(card.querySelector("p")).match(
            /\d{1,2} [A-Za-z]+ \d{4}/,
          )?.[0],
          excerpt: text(card.querySelector("h3 + p")),
        };
      },
    );
  const fire = source.id === "lfb";
  return articles(
    document.querySelectorAll(fire ? ".article-card" : ".panel__body"),
    (card) => {
      const a = card.querySelector(fire ? ".article-card__title a" : "h2 a");
      return {
        title: text(a),
        url: a?.getAttribute("href"),
        excerpt: text(card.querySelector(fire ? ".article-card__desc" : "p")),
        date: fire
          ? text(card.querySelector(".article-card__date")).replace(
              /^(\d\d)\/(\d\d)\/(\d{4})$/,
              "$3-$2-$1",
            )
          : card.querySelector("time")?.getAttribute("datetime")?.slice(0, 10),
      };
    },
  );
}

function visible(item, now) {
  if (item.calendarEnd) return calendarVisible(item.calendarEnd, now);
  return item.until
    ? Date.parse(item.until) >= now
    : Date.parse(item.date) >= Math.floor(now / DAY) * DAY - 29 * DAY;
}

export function localItems(area, source, body, now) {
  const items = new Map();
  const australian = area === "brisbane" || area === "melbourne";
  const entries = australian
    ? australianRecords(source, body, now)
    : records(source, body, now);
  for (const r of entries) {
    const copy = r.location || [r.title, r.excerpt].filter(Boolean).join(" ");
    if (area === "darling") {
      if (!darlingTown.test(copy)) continue;
      if (
        source.id !== "saps" &&
        (!serviceTopic.test(copy) || /\btender\b/i.test(r.title))
      )
        continue;
    } else if (!australian && !/\bstreatham[ -]+hill\b/i.test(copy)) continue;
    if (
      !r.title ||
      !r.url ||
      !Number.isFinite(Date.parse(r.date)) ||
      (!r.schedule && Date.parse(r.date) > now)
    )
      continue;
    const url = new URL(r.url, source.url);
    if (url.origin !== new URL(source.page || source.url).origin) continue;
    const item = {
      title: r.title.slice(0, 280),
      url: url.href,
      date: australian
        ? australianDate(area, Date.parse(r.date))
        : new Date(r.date).toISOString().slice(0, 10),
      ...(r.until && { until: r.until }),
      ...(r.schedule && { calendarEnd: r.calendarEnd, schedule: r.schedule }),
      ...(r.dateLabel && { dateLabel: r.dateLabel }),
    };
    if (visible(item, now) || source.id === "energex-brisbane")
      items.set(r.key || item.url, item);
  }
  return [...items.values()]
    .sort((a, b) =>
      source.id === "metro-melbourne"
        ? a.date.localeCompare(b.date)
        : b.date.localeCompare(a.date),
    )
    .slice(0, 30);
}

export async function localNotices(id, db, fetcher = fetch, now = Date.now()) {
  const area = areas.find((a) => a.id === id);
  if (!area) return null;
  const key = "local-notices:v2:" + id;
  const cached = await db.get(
    "SELECT created,result FROM cache WHERE id=?",
    key,
  );
  const previous = cached ? JSON.parse(cached.result) : [];
  let sources = previous;
  if (!cached || cached.created <= now - 600000) {
    sources = await Promise.all(
      area.sources.map(async (s) => {
        let reason = "Connection unavailable";
        try {
          const search = s.id === "vicpol-melbourne";
          const res = await fetcher(s.url, {
            ...(search && policeNewsRequest()),
            signal: AbortSignal.timeout(20000),
            headers: {
              ...(search && { "Content-Type": "application/json" }),
              Accept:
                s.id === "tfl" || s.format === "json"
                  ? "application/json"
                  : s.id === "west-coast" || ["rss", "atom"].includes(s.format)
                    ? "application/rss+xml, application/xml"
                    : "text/html",
              "User-Agent":
                "ClearSkiesPrototype/0.3 (+https://github.com/BlueAuraDev/Clear-Skies)",
            },
          });
          if (!res.ok) {
            reason = "Publisher returned HTTP " + res.status;
            throw Error(reason);
          }
          reason = "Publication format unavailable";
          const items = localItems(id, s, await boundedText(res), now);
          return { id: s.id, ok: true, checkedAt: now, items };
        } catch (error) {
          const last = previous.find((p) => p.id === s.id);
          return {
            id: s.id,
            ok: false,
            reason:
              error?.name === "TimeoutError" ? "Publisher timed out" : reason,
            checkedAt: last?.checkedAt ?? null,
            items: ["energex-brisbane", "qfd-warnings"].includes(s.id)
              ? []
              : last?.items || [],
          };
        }
      }),
    );
    await db.run(
      "INSERT INTO cache (id,result,created) VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET result=excluded.result,created=excluded.created WHERE excluded.created>cache.created",
      key,
      JSON.stringify(sources),
      now,
    );
  }
  return {
    id,
    sources: sources.map((s) => ({
      ...s,
      items: s.items.filter(
        (i) => s.id === "energex-brisbane" || visible(i, now),
      ),
    })),
  };
}
