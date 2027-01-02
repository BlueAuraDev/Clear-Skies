import type { Row, Source, UKNotice } from "./types";
import { forecastIsCurrent, freshSource } from "../shared/incidents.mjs";
import { foodAlertEvidence } from "../shared/food-alert-evidence.mjs";
import edition from "../shared/uk-edition.json" with { type: "json" };

import publishers from "../shared/uk-publishers.json" with { type: "json" };

const minute = 60_000;
const calendar = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/London",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
const day = (at: number) => (Number.isFinite(at) ? calendar.format(at) : "");
export const topics = {
  money: "Money & bills",
  government: "Public announcements",
  world: "World & UK response",
  weather: "Weather & flooding",
  transport: "Transport",
  scams: "Cyber & scams",
  positive: "Good news",
  food: "Food safety",
};
type Topic = keyof typeof topics;
export type Story = {
  pair?: string;
  context?: boolean;
  severe?: boolean;
  topic: Topic;
  publisher: string;
  scope: string;
  headline: string;
  fact: string;
  action: string;
  url: string;
  date: string;
  checkedAt: string;
  expires: number;
  origin: "Official" | "Official · reviewed" | "Independent news · reviewed";
  attribution?: string;
};
type Input = {
  country: string;
  region: string;
  now: number;
  at: string;
  current: boolean;
  rows: Map<string, Row>;
  notices?: UKNotice[];
  personalLinks?: string[];
};
const nextSteps: Record<UKNotice["topic"], string> = {
  money:
    "Check the effective date and eligibility before changing your budget.",
  government: "Check the area covered and any deadline for your household.",
  scams:
    "Use the organisation’s own website to verify requests for money or personal details.",
  transport:
    "Compare the dates and routes in the announcement with your travel plans.",
};
function safe(url: string, host?: string) {
  try {
    const u = new URL(url);
    return (
      u.protocol === "https:" && u.host === host && !u.username && !u.password
    );
  } catch {
    return false;
  }
}
type Edition = {
  day: string;
  checkedAt: string;
  stories: (Omit<Story, "checkedAt" | "expires" | "origin" | "topic"> & {
    topic: string;
    expiresAt: string;
    regions?: string[];
  })[];
};
export function ukBriefing(ctx: Input, review: Edition = edition): Story[] {
  const {
    country,
    region,
    now,
    at,
    current,
    rows,
    notices = [],
    personalLinks = [],
  } = ctx;
  if (country !== "GB" || !current || !forecastIsCurrent(at, now)) return [];
  const today = day(now);
  const items: Story[] = [];
  const checked = Date.parse(review.checkedAt);
  if (review.day === today && day(checked) === today && checked <= now) {
    for (const entry of review.stories) {
      const topic = entry.topic as Topic;
      const expires = Date.parse(entry.expiresAt);
      const publisher = publishers[entry.publisher as keyof typeof publishers];
      if (
        !Object.hasOwn(topics, topic) ||
        !(expires > now) ||
        (region && entry.regions && !entry.regions.includes(region)) ||
        !publisher ||
        !safe(entry.url, publisher.host)
      )
        continue;
      items.push({
        ...entry,
        topic,
        expires,
        checkedAt: review.checkedAt,
        origin:
          publisher.kind === "independent"
            ? "Independent news · reviewed"
            : "Official · reviewed",
      });
    }
  }
  function recent(s: Source, cap: number) {
    const stamp = Date.parse(s.checkedAt || "");
    return (
      freshSource(s, now) &&
      stamp <= now &&
      day(stamp) === today &&
      now < expiry(s, cap) &&
      (!s.attemptedAt || Date.parse(s.attemptedAt) <= stamp)
    );
  }
  function expiry(s: Source, cap: number) {
    return (
      Date.parse(s.checkedAt || "") +
      Math.min(s.freshForMinutes ?? 40, cap) * minute
    );
  }
  // Only allow the department's own source, and only while that exact read
  // remains fresh. This avoids promoting fallback headlines or cached matches.
  for (const n of notices) {
    const s = rows
      .get(n.providerId)
      ?.sources.find(
        (s) =>
          s.name === n.name &&
          s.role === "publisher" &&
          s.checkedAt === n.checkedAt,
      );
    if (
      !s ||
      !safe(s.url, "www.gov.uk") ||
      !recent(s, 90) ||
      !Object.hasOwn(nextSteps, n.topic) ||
      !safe(n.url, "www.gov.uk") ||
      !n.url.startsWith("https://www.gov.uk/government/news/") ||
      day(Date.parse(n.updated)) !== today ||
      Date.parse(n.updated) > Date.parse(n.checkedAt)
    )
      continue;
    items.push({
      topic: n.topic,
      scope: "GOV.UK announcement",
      headline: n.headline,
      fact: "",
      action: nextSteps[n.topic],
      publisher: n.department,
      url: n.url,
      origin: "Official",
      date: "Updated " + ukStamp(n.updated),
      checkedAt: n.checkedAt,
      expires: expiry(s, 90),
    });
  }
  const ea = rows
    .get("GB:environment-agency")
    ?.sources.find(
      (s) =>
        s.role === "service" &&
        s.feedUrl ===
          "https://environment.data.gov.uk/flood-monitoring/id/floods",
    );
  const counts = ea?.floodAreas;
  if (
    ea &&
    !["NIR", "WLS", "SCT"].includes(region) &&
    recent(ea, 20) &&
    Array.isArray(counts) &&
    counts.length === 3 &&
    counts.every((n) => Number.isSafeInteger(n) && n >= 0) &&
    counts.some(Boolean)
  ) {
    const labels = ["severe flood warning", "flood warning", "flood alert"];
    const summary = counts
      .flatMap((n, i) =>
        n ? [n + " " + labels[i] + (n === 1 ? "" : "s")] : [],
      )
      .join(", ");
    items.push({
      topic: "weather",
      scope: "England",
      severe: counts[0] > 0,
      headline: summary,
      fact: "These counts cover named flood areas across England.",
      action:
        "Look up your postcode on the flood map for the warnings that apply near you.",
      publisher: "Environment Agency",
      url: "https://check-for-flooding.service.gov.uk/alerts-and-warnings",
      origin: "Official",
      date: "Live list",
      checkedAt: ea.checkedAt!,
      expires: expiry(ea, 20),
      attribution: ea.attribution,
    });
  }
  const food = rows
    .get("GB:fsa")
    ?.sources.find(
      (s) =>
        s.name === "Food Standards Agency food alerts" &&
        s.role === "publisher",
    );
  if (food && recent(food, 60)) {
    for (const a of food.announcements ?? []) {
      const f = a.foodAlert;
      if (
        !f ||
        !f.scope ||
        !f.action ||
        !safe(a.url, "alerts.food.gov.uk") ||
        day(Date.parse(f.updated)) !== today ||
        Date.parse(f.updated) > Date.parse(food.checkedAt!) ||
        f.updated !== a.date ||
        !/^\d{4}-\d{2}-\d{2}$/.test(f.published) ||
        f.published > today
      )
        continue;
      items.push({
        topic: "food",
        scope: f.scope,
        headline: a.title,
        fact: "",
        action: f.action,
        publisher: "Food Standards Agency",
        url: a.url,
        date: foodAlertEvidence(f).dates,
        origin: "Official",
        checkedAt: food.checkedAt!,
        expires: expiry(food, 60),
      });
    }
  }
  const tfl = rows.get("GB:tfl");
  const lines = tfl?.sources.find(
    (s) =>
      s.role === "service" &&
      s.kind === "status" &&
      s.name === tfl.source &&
      s.tflCoverageComplete &&
      safe(s.url, "tfl.gov.uk"),
  );
  if (
    lines &&
    recent(lines, 30) &&
    tfl?.level === 2 &&
    tfl.summary.startsWith("TfL reports ") &&
    tfl.summary.includes(" · ") &&
    (!region || region === "LON") &&
    !items.some(
      (i) => i.topic === "transport" && i.publisher === "National Rail",
    )
  ) {
    items.push({
      topic: "transport",
      scope: "London · rail and trams",
      headline: (
        tfl.tflLineChanges ??
        tfl.summary.slice("TfL reports ".length).replace(/\.$/, "").split(", ")
      )
        .slice(0, 2)
        .join(". "),
      fact: "Selected changes only. Bus routes and individual journeys are outside this check.",
      action:
        "Compare your stops with the affected sections before travelling.",
      publisher: "TfL",
      url: lines.url,
      date: "Line status",
      checkedAt: lines.checkedAt!,
      expires: expiry(lines, 30),
      origin: "Official",
      attribution: "Powered by TfL Data.",
    });
  }
  function rank(item: Story) {
    if (item.context || item.topic === "positive") return 10;
    if (item.severe) return 0;
    if (item.topic === "food") return 1;
    if (item.publisher === "National Rail" && region === "LON") return 2;
    if (item.topic === "money") return 3;
    if (item.publisher === "Met Office") return 4;
    if (item.topic === "world") return 5;
    return 6;
  }
  const seen = new Set(personalLinks);
  // The personal source link can point to the raw API rather than the map.
  if (ea && [ea.url, ea.feedUrl].some((link) => link && seen.has(link)))
    seen.add("https://check-for-flooding.service.gov.uk/alerts-and-warnings");
  return items
    .sort((a, b) => rank(a) - rank(b))
    .filter((item) => {
      const title = item.headline.toLowerCase().replace(/[^a-z0-9]+/g, "");
      if (!title || seen.has(item.url) || seen.has(title)) return false;
      seen.add(item.url);
      seen.add(title);
      return true;
    })
    .slice(0, 12);
}
// Pair only surviving, relevant evidence. Never let one source extend another.
export function actionCards(items: Story[]) {
  const cards: Story[][] = [];
  const extra: Story[] = [];
  for (const story of items) {
    if (story.context || story.topic === "positive") {
      extra.push(story);
      continue;
    }
    const pair =
      story.pair && cards.find(([first]) => first.pair === story.pair);
    if (pair) pair.push(story);
    else if (cards.length < 5 || story.severe || story.topic === "food")
      cards.push([story]);
    else extra.push(story);
  }
  return { cards, extra };
}

export function ukStamp(at: string) {
  return new Date(at).toLocaleString("en-GB", {
    timeZone: "Europe/London",
    timeZoneName: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}
