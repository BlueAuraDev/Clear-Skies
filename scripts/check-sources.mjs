// One-off local audit. Reads advertised public feeds only and never calls a model.
import { mkdirSync, writeFileSync } from "node:fs";
import feeds from "../shared/feeds.json" with { type: "json" };
import { readFeed } from "../server/feed.mjs";
mkdirSync(".data", { recursive: true });
const fallback = process.argv.includes("--fallback"),
  include = feeds.filter((f) =>
    fallback ? f.role === "fallback" : f.verified && f.role !== "fallback",
  );
const results = {},
  observations = {};
let cursor = 0,
  paused = false;
async function run() {
  while (!paused && cursor < include.length) {
    const f = include[cursor++],
      at = new Date().toISOString();
    try {
      const data = await readFeed(f);
      observations[f.id] = { at, data };
      results[f.url] = {
        ok: true,
        at,
        items: data.items.length,
        owners: f.owners,
      };
    } catch (e) {
      if (fallback && (e.retryAt || e.message.includes("403"))) paused = true;
      results[f.url] = {
        ok: false,
        at,
        reason: e.message.slice(0, 140),
        owners: f.owners,
      };
    }
    await new Promise((r) => setTimeout(r, fallback ? 350 : 130));
  }
}
await Promise.all(Array.from({ length: fallback ? 2 : 4 }, run));
writeFileSync(
  "shared/" +
    (fallback ? "fallback-verification" : "feed-verification") +
    ".json",
  JSON.stringify(results, null, 2) + "\n",
);
if (!fallback)
  writeFileSync(".data/audit-inputs.json", JSON.stringify(observations));
console.log(
  "Read",
  Object.values(results).filter((r) => r.ok).length,
  "of",
  include.length,
  "endpoints.",
);
