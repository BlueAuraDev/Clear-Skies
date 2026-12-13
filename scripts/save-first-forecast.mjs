import { readFileSync, writeFileSync } from "node:fs";
import { collect } from "../server/collect.mjs";
import { localDB } from "../server/local-db.mjs";
import feeds from "../shared/feeds.json" with { type: "json" };
const inputs = JSON.parse(readFileSync(".data/audit-inputs.json", "utf8"));
const checks = JSON.parse(
  readFileSync("shared/feed-verification.json", "utf8"),
);
const db = localDB(":memory:");
try {
  for (const source of feeds.filter((s) => s.role !== "fallback")) {
    const v = inputs[source.id],
      verified = checks[source.url];
    if (!verified) continue;
    const t = Date.parse(verified.at);
    await db.run(
      "INSERT INTO feed_checks VALUES(?,?,?,?,?,?)",
      source.id,
      t,
      v ? t : null,
      t + source.interval * 60000,
      Number(!!v),
      v
        ? JSON.stringify({ ...v.data, items: v.data.items.slice(0, 60) })
        : null,
    );
  }
  const lastCheck = Math.max(
    ...Object.values(checks).map((c) => Date.parse(c.at)),
  );
  const view = await collect(db, {}, { limit: 0, now: lastCheck });
  writeFileSync("shared/first-forecast.json", JSON.stringify(view) + "\n");
  console.log(view.rows.length, view.daily);
} finally {
  db.close();
}
