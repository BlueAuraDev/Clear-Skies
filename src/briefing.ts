import { forecastIsCurrent, freshSource } from "../shared/incidents.mjs";
import type { MorningItem } from "./morning-briefing";
import type { Place, Row, Source } from "./types";
import type { TransportReference } from "./transport-references";

export function highlights(items: MorningItem[]) {
  const seen = new Set<string>();
  return items.filter((item) => {
    // Operator-wide lists do not establish relevance to a particular journey.
    if (
      item.providerId === "GB:national-rail" ||
      item.referenceOnly ||
      (item.emergencyAlertArea && item.group !== "act")
    )
      return false;
    if (
      !item.saved &&
      item.geography.basis !== "reported-impact" &&
      !item.fireDistricts
    )
      return false;
    const key = item.sourceUrl + "|" + words(item.detail);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

// The same line and status may occur with and without a planned-work
// qualifier. Keep the qualified version and preserve distinct changes.
export function lineSummary(summary: string, query = "", full?: string[]) {
  if (!summary.startsWith("TfL reports ") || !summary.includes(" · "))
    return summary;
  const more = summary.match(/ and \d+ more changes?\.$/)?.[0];
  const changes =
    query && full?.length
      ? full
      : summary
          .slice(12)
          .replace(/( and \d+ more changes?)?\.$/, "")
          .split(", ");
  const unique = changes.filter(
    (c) => !changes.includes(c + " (planned work)"),
  );
  const matching =
    query &&
    unique.filter((c) => includesPhrase(query, words(c.split(" · ")[0])));
  if (matching && matching.length) return matching.join(", ") + ".";
  if (
    query &&
    /\bline\b/.test(query) &&
    !/\b(elizabeth line|line status|line changes)\b/.test(query)
  )
    return "I can’t verify that line from the changes listed.";
  if (query && full?.length) return lineSummary(summary);
  return unique.join(", ") + (more || ".");
}

export function nextStep(item: MorningItem) {
  if (item.providerId === "GB:tfl")
    return "Compare your stops with the affected sections. Buses and individual trips aren’t checked.";
  if (item.providerId === "GB:ukpn")
    return "Enter your postcode on the network map and look for the restoration time. Records may already be resolved.";
  if (item.relatedSource)
    return "Compare both reports before changing your plans.";
  if (item.emergencyAlertArea)
    return "Read the official instructions for the named area and follow them if they apply to you.";
  if (item.action === "Check the service page before you use it.")
    return "Check which features are affected and when the provider expects them back before retrying.";
  if (/journey planner|nothing to do|as normal/i.test(item.action))
    return "Match the affected service and times to your plans.";
  return item.action;
}

export function safeLink(link?: string) {
  try {
    const url = new URL(link || "");
    if (url.protocol === "https:" && !url.username && !url.password)
      return url.href;
  } catch {
    /* Keep the internal detail link when there is no safe public URL. */
  }
}

export const words = (s: string) =>
  s
    .toLowerCase()
    .replace(/[.’']/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
const includesPhrase = (q: string, name: string) =>
  (" " + q + " ").includes(" " + name + " ");
type Link = { name: string; url: string; checkedAt?: string };
export type Answer = {
  title: string;
  text: string;
  links?: Link[];
  choices?: Place[];
  place?: Place;
};
type Context = {
  country: string;
  region: string;
  now: number;
  at: string;
  current: boolean;
  places: Place[];
  saved: Place[];
  rows: Map<string, Row>;
  refs: readonly TransportReference[];
  items: MorningItem[];
  label: (p: Place) => string;
};
function link(s: Source, url = s.url): Link[] {
  const href = safeLink(url);
  return href && s.checkedAt
    ? [{ name: s.name, url: href, checkedAt: s.checkedAt }]
    : [];
}

function travelReferences(
  q: string,
  refs: readonly TransportReference[],
  kind: "bus" | "rail",
): Answer {
  const route =
    kind === "bus" && q.match(/\b[a-z]?\d{1,3}\b/)?.[0].toUpperCase();
  const matches = refs.filter(
    (r) => r.kind === kind && (!route || r.routes.includes(route)),
  );
  const title =
    kind === "bus"
      ? "Bus departures unverified"
      : "Train departures unverified";
  if (!matches.length)
    return {
      title,
      text:
        kind === "bus"
          ? "The TfL rail feed doesn’t cover buses. There’s no matching saved stop for this question."
          : "Which operator or station do you use? Try the name in your question. We don’t have a live timetable.",
    };
  return {
    title,
    text: "These are saved stop links only. Match the direction and departure time on the operator’s board.",
    links: matches.map((r) => ({
      name: r.name + " · " + r.direction + (route ? " · " + route : ""),
      url: r.url,
    })),
  };
}

// A current operator status is never a timetable. Quote only an individual,
// explicitly dated notice from the official page, on its UK calendar day.
function railAnswer(q: string, ctx: Context): Answer | undefined {
  const source = ctx.rows
    .get("GB:national-rail")
    ?.sources.find(
      (s) =>
        s.kind === "company" &&
        s.pageRead &&
        freshSource(s, ctx.now) &&
        safeLink(s.url)?.startsWith("https://www.nationalrail.co.uk/"),
    );
  const day = new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Europe/London",
  }).format(ctx.now);
  const results = [];
  for (const b of source?.bulletins ?? []) {
    const operator = words(b.label.split(" · ")[0]);
    if (operator.length < 4 || !includesPhrase(q, operator)) continue;
    const url = safeLink(b.url);
    if (
      !url ||
      !/^https:\/\/www\.nationalrail\.co\.uk\/(engineering-works|travel-information|disruptions)\/[^/?#]+/.test(
        url,
      )
    )
      continue;
    const dates = b.detail.match(/\b\d{1,2} [A-Za-z]+ 20\d{2}\b/g);
    if (dates?.length !== 1 || words(dates[0]) !== words(day)) continue;
    const planned =
      !url.includes("/disruptions/") || b.label.endsWith(" · published notice");
    results.push({
      title: planned ? "Planned timetable notice" : "Disruption notice",
      text: b.detail,
      links: link(source!, url),
      planned,
    });
  }
  return results.find((r) => r.planned) ?? results[0];
}

const aliases: Record<string, string[]> = {
  "GB:tfl": [
    "tfl",
    "tube",
    "underground",
    "london overground",
    "elizabeth line",
    "dlr",
  ],
  "GB:eon-next": ["eon"],
  "AU:commbank": ["commbank", "commonwealth bank"],
  "GB:ukpn": ["ukpn"],
  "AU:sa-cfs": ["cfs", "south australia fire danger"],
  "ZA:eskom": ["eskom", "load shedding"],
  "AU:bom": ["bom"],
};

export function answer(
  question: string,
  ctx: Context,
  choice?: string,
): Answer {
  const q = words(question);
  const ukDay = new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Europe/London",
  }).format(ctx.now);
  const dateQuery = ctx.country === "GB" ? q.replace(words(ukDay), "today") : q;
  const { now, country, places, saved, label, rows } = ctx;
  if (!ctx.current || !forecastIsCurrent(ctx.at, now))
    return {
      title: "Forecast out of date",
      text: "We can’t confirm current conditions. Open your saved service for its official source.",
    };
  if (
    /\b(tomorrow|yesterday|next|last|tonight|weekend|christmas|january|february|march|april|may|june|july|august|september|october|november|december|20\d\d)\b/.test(
      dateQuery.replace(/\beon next\b/g, "eon"),
    )
  )
    return {
      title: "That date isn’t verified",
      text: "These checks cover the latest reports only. We can’t confirm past or future service from a current status.",
    };
  if (
    /\b(password|pin code|refund|balance|payment went through|my account|my order|contact number|phone number)\b/.test(
      q,
    )
  )
    return {
      title: "I can’t check personal details",
      text: "Use your provider’s app for account or payment questions. Please keep private information out of this search.",
    };
  if (country === "GB" && /\b(bus|buses)\b/.test(q))
    return travelReferences(q, ctx.refs, "bus");
  if (country === "GB") {
    const notice = railAnswer(q, ctx);
    if (notice) return notice;
    if (
      /\b(train|trains|rail|station|departures|streatham hill)\b/.test(q) &&
      !/\b(tfl|tube|dlr|overground|elizabeth line|national rail)\b/.test(q) &&
      !places.some(
        (p) => p.sector === "transport" && includesPhrase(q, words(p.name)),
      )
    )
      return travelReferences(q, ctx.refs, "rail");
  }
  const names = (p: Place) =>
    [label(p), p.name, p.id.split(":").at(-1)!, ...(aliases[p.id] || [])].map(
      words,
    );
  const candidates = places
    .map((p) => ({
      p,
      score: Math.max(
        0,
        ...names(p).map((n) =>
          n.length >= 3 && includesPhrase(q, n) ? n.length : 0,
        ),
      ),
    }))
    .filter((m) => m.score)
    .sort(
      (a, b) =>
        b.score - a.score ||
        Number(b.p.country === country) - Number(a.p.country === country),
    );
  const lineQuery =
    country === "GB" &&
    /\b(bakerloo|central|circle|district|hammersmith city|jubilee|metropolitan|northern|piccadilly|victoria|waterloo city) line\b/.test(
      q,
    );
  const specific = lineQuery
    ? places.find((p) => p.id === "GB:tfl")
    : candidates[0]?.p;
  const food = /\b(food shop|groceries|shopping|supermarket)\b/.test(q);
  const pattern = food
    ? /food|retail|shop|deliveroo|marks spencer/
    : /\b(bank|banking)\b/.test(q)
      ? /bank|hsbc|barclays|fnb|absa|capitec/
      : /\b(electricity|power)\b/.test(q)
        ? /power|electricity|eskom|aemo/
        : /\bwater\b/.test(q)
          ? /water/
          : /\b(internet|broadband|wifi)\b/.test(q)
            ? /broadband|internet|telstra|talktalk/
            : /\bweather\b/.test(q)
              ? /weather/
              : undefined;
  const options = pattern
    ? saved.filter((p) => {
        if (
          ctx.region &&
          p.id === "ZA:cape-town-electricity" &&
          !["WC", "WCCT"].includes(ctx.region)
        )
          return false;
        if (
          ctx.region &&
          p.id === "ZA:cape-town-water" &&
          !["WC", "WCCT"].includes(ctx.region)
        )
          return false;
        if (
          ctx.region &&
          p.id === "GB:ukpn" &&
          !["LON", "SE", "EE"].includes(ctx.region)
        )
          return false;
        return pattern.test(words(p.sector + " " + label(p) + " " + p.name));
      })
    : [];
  const place = choice
    ? places.find((p) => p.id === choice)
    : (specific ?? (options.length === 1 ? options[0] : undefined));
  if (!place) {
    const choices = options.length
      ? options
      : q.length >= 3
        ? places
            .filter((p) => names(p).some((n) => n.startsWith(q)))
            .slice(0, 5)
        : [];
    return choices.length
      ? {
          title: "Which service do you mean?",
          text: food
            ? "Delivery slots aren’t checked. Choose a shop for its service reports."
            : "Choose a service to see the latest evidence.",
          choices,
        }
      : {
          title: "I can’t verify that here",
          text: "Try the name of a service in this country, or browse the directory for a provider.",
        };
  }
  const title = label(place);
  const row = rows.get(place.id);
  const timetable =
    country === "GB" &&
    place.sector === "transport" &&
    place.id !== "GB:tfl" &&
    (place.id === "GB:national-rail" ||
      /rail|train|timetable|departures/.test(q));
  const active = ctx.items.find((i) => i.providerId === place.id && !timetable);
  if (place.id === "GB:tfl" && active) {
    const line = lineSummary(active.detail, q, row?.tflLineChanges);
    return {
      title,
      place,
      text: line + " " + nextStep(active) + " Powered by TfL Data.",
      links: [
        {
          name: active.source,
          url: active.sourceUrl,
          checkedAt: active.checkedAt,
        },
      ],
    };
  }
  if (active)
    return {
      title,
      place,
      text:
        (active.fireSummary || active.detail) +
        " " +
        nextStep(active) +
        (place.country === "WW" || row?.worldwideStatus
          ? " Worldwide report. Local effects aren’t confirmed."
          : ""),
      links: [
        {
          name: active.source,
          url: active.sourceUrl,
          checkedAt: active.checkedAt,
        },
        ...(active.relatedSource ? [active.relatedSource] : []),
      ],
    };
  const sources =
    row?.sources.filter(
      (s) => ["company", "status"].includes(s.kind) && freshSource(s, now),
    ) ?? [];
  const direct = sources.find(
    (s) => s.name === row?.source || s.url === row?.evidence,
  );
  const fallback = safeLink(place.status) || safeLink(place.website);
  const links = direct
    ? link(direct)
    : fallback
      ? [{ name: "Provider website", url: fallback }]
      : [];
  if (timetable)
    return {
      title,
      place,
      text: "No matching dated timetable notice verified. Operator status cannot confirm whether your train runs.",
      links,
    };
  if (
    place.id === "hsbc" &&
    direct?.pageRead &&
    direct.kind === "company" &&
    !row?.reviewPending &&
    !row?.sources.some((s) => s.matchingNewsPending) &&
    !/\b(atm|cash|cards?|transfers?|payment|branch)\b/.test(q)
  ) {
    const bulletins = (direct.bulletins || []).filter(
      (b) =>
        /^(Mobile|Online) banking$/i.test(b.label) &&
        (!/\b(mobile|app|online)\b/.test(q) ||
          q.includes("online") === b.label.startsWith("Online")),
    );
    if (bulletins.length)
      return {
        title,
        place,
        text:
          bulletins.map((b) => b.label + " — " + b.detail).join(". ") +
          ". Your account isn’t checked.",
        links,
      };
  }
  if (
    row?.level === 0 &&
    direct?.kind === "status" &&
    !row.partial &&
    !row.reviewPending
  )
    return {
      title,
      place,
      text:
        place.id === "GB:tfl"
          ? "No changes reported on the checked rail and tram lines. Bus routes and individual journeys aren’t checked. Powered by TfL Data."
          : "The status feed reports no incident for the services it covers. Individual accounts and addresses aren’t checked.",
      links,
    };

  return {
    title,
    place,
    text: food
      ? "I can’t confirm ordering or a delivery slot. Check the available times at checkout before relying on a delivery."
      : "I can’t confirm availability from a current service check. Open the source history for the last attempt and its scope.",
    links,
  };
}
