import { writeFileSync } from "node:fs";
import { snapshot } from "../server/forecast.mjs";
const names = ["Willow Pay", "Meadow Pay", "Harbour Pay"];
const places = names.map((name, i) => ({
  id: "example-" + i,
  name,
  sector: "finance",
  category: "Finance",
  coverage: "Service feed and news",
  groups: ["Payments"],
  local: false,
  watch: false,
  status: "#replay-provider",
  website: "#replay-provider",
  newsroom: "",
  news_aliases: [name],
}));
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
  const label = [
    "No problems listed",
    "Possible payment delays",
    "Some payments may be delayed",
    "Possible security issue reported",
    "Some customer details may be affected",
  ][level];
  if (level)
    for (const [i, p] of places.entries()) {
      if (i && level !== 2) continue;
      const source = {
        ...checks[i].source,
        name: level === 1 ? "Example News" : p.name,
        kind: level === 1 ? "news" : "company",
      };
      signals.push({
        source,
        success: now,
        item: { url: "#replay-provider", title: label, date: at },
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
