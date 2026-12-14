import { writeFileSync } from "node:fs";
import { snapshot } from "../server/forecast.mjs";
import countries from "../shared/countries.json" with { type: "json" };
const examples = [
  ["Willow Pay", "Meadow Pay", "Harbour Pay"],
  ["Aloe Power"],
  ["Wattle Broadband"],
];
const places = countries.flatMap(({ code, timezone }, j) =>
  examples[j].map((name, i) => ({
    id: j === 0 ? "example-" + i : "example-" + code.toLowerCase(),
    name,
    country: code,
    timezone,
    sector: ["finance", "energy", "communications"][j],
    category: ["Finance", "Energy", "Communications"][j],
    coverage: "Service feed and news",
    groups: [["Payments", "Energy suppliers", "Mobile and broadband"][j]],
    local: false,
    watch: false,
    info: false,
    status: "#replay-provider",
    website: "#replay-provider",
    newsroom: "",
    news_aliases: [name],
  })),
);
const start = Date.UTC(2026, 11, 11, 9),
  frames = [];
for (let level = 0; level < 5; level++) {
  const now = start + level * 600000,
    at = new Date(now).toISOString();
  const checks = places.map((p) => ({
    source: {
      id: p.id,
      name: p.name + " status",
      role: "service",
      kind: "status",
      countries: [p.country],
      owners: [p.id],
      home: "#replay-provider",
      sectors: [],
      licences: [],
    },
    ok: true,
    success: now,
    data: { indicator: "none", items: [] },
  }));
  const signals = [];
  for (const [i, p] of places.entries()) {
    if (!level || (i > 0 && i < 3 && level !== 2)) continue;
    const title = [
      "No problems listed",
      "Possible delays reported",
      p.country === "ZA"
        ? "Power may pause during scheduled load shedding"
        : p.country === "AU"
          ? "National broadband connections may be slow"
          : "Some payments may be delayed",
      "Possible security issue reported",
      "Some customer details may have been affected",
    ][level];
    const source = {
      ...checks[i].source,
      name: level === 1 ? "Example News" : p.name,
      kind: level === 1 ? "news" : "company",
    };
    if (level === 2 && p.country === "GB") {
      source.name = "Example Payments Network";
      checks[i].source.name = source.name;
      checks[i].source.url = "#replay-provider";
      checks[i].data.items = [{ url: "#replay-provider", title, date: at }];
    }
    signals.push({
      source,
      success: now,
      item: { url: "#replay-provider", title, date: at },
      report: {
        organisation: p.id,
        can_use: "partly",
        kind:
          level < 3
            ? "outage"
            : level === 3
              ? "possible_security"
              : "customer_details",
        data_at_risk: level === 4 ? "may_be" : "not_known",
      },
    });
  }
  frames.push(snapshot({ places, checks, signals, now }));
}
writeFileSync(
  "shared/replay.json",
  JSON.stringify({ places, frames }, null, 2) + "\n",
);
