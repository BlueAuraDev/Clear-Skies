// One-off local audit. Reads advertised public feeds only and never calls a model.
import { mkdirSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import feeds from "../shared/feeds.json" with { type: "json" };
import { readFeed } from "../server/feed.mjs";
mkdirSync(".data", { recursive: true });
const fallback = process.argv.includes("--fallback"),
  include = feeds.filter((f) =>
    fallback ? f.role === "fallback" : f.verified && f.role !== "fallback",
  );
const priorFile = "shared/fallback-verification.json";
const results =
    fallback && existsSync(priorFile)
      ? JSON.parse(readFileSync(priorFile, "utf8"))
      : {},
  observations = {};
if (fallback) {
  const retry = Math.max(
    0,
    ...Object.values(results)
      .filter((v) => v.reason === "Source returned 429")
      .map((v) => v.retryAt || Date.parse(v.at) + 600000),
  );
  if (retry > Date.now()) {
    console.log(
      "Search verification can resume at " + new Date(retry).toISOString(),
    );
    if (!process.argv.includes("--wait")) process.exit(0);
    while (retry > Date.now())
      await new Promise((r) =>
        setTimeout(r, Math.min(30000, retry - Date.now())),
      );
  }
  // Give each edition a turn before revisiting recently verified URLs.
  const pending = include.filter(
    (f) =>
      !results[f.url]?.ok ||
      Date.now() - Date.parse(results[f.url].at) > 7 * 86400000,
  );
  const queues = [...new Set(include.map((f) => f.countries[0]))].map((code) =>
    pending.filter((f) => f.countries[0] === code),
  );
  include.length = 0;
  while (queues.some((q) => q.length))
    for (const q of queues) if (q.length) include.push(q.shift());
}
let cursor = 0,
  paused = false;
async function run() {
  while (!paused && cursor < include.length) {
    const f = include[cursor++],
      at = new Date().toISOString();
    try {
      const data = await readFeed(f);
      if (!fallback) observations[f.id] = { at, data };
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
        retryAt: e.retryAt || null,
        owners: f.owners,
      };
    }
    await new Promise((r) => setTimeout(r, fallback ? 650 : 130));
  }
}
await Promise.all(Array.from({ length: fallback ? 1 : 4 }, run));
writeFileSync(
  "shared/" +
    (fallback ? "fallback-verification" : "feed-verification") +
    ".json",
  JSON.stringify(results, null, 2) + "\n",
);
if (!fallback)
  writeFileSync(".data/audit-inputs.json", JSON.stringify(observations));
console.log(
  "Verified in the registry:",
  Object.values(results).filter((r) => r.ok).length,
  "of",
  Object.keys(results).length,
  "endpoints.",
);
