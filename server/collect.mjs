import { historyMs } from "./community-reports.mjs";
import places from "../shared/places.json" with { type: "json" };
import feeds from "../shared/feeds.json" with { type: "json" };
import { readFeed, RequestBudgetReached, feedFailureCategory } from "./feed.mjs";
import { selectPrioritySources, failureDelayMs } from "./source-priority.mjs";

import { matches } from "./match.mjs";
import { snapshot, londonDay, sectorSource } from "./forecast.mjs";
export { matches, londonDay };
export { blank } from "./public-copy.mjs";
const MIN = 60000,
  DAY = 1440 * MIN,
  cap = 10;
export async function readSnapshot(db) {
  const r = await db.get("SELECT payload FROM snapshots WHERE id=?", "latest");
  return r ? JSON.parse(r.payload) : null;
}
async function digest(value) {
  return Array.from(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)),
    ),
    (b) => b.toString(16).padStart(2, "0"),
  ).join("");
}
async function register(db, registry, directory) {
  const raw = JSON.stringify(registry),
    rawPlaces = JSON.stringify(directory),
    key = await digest(raw + rawPlaces);
  if (await db.get("SELECT id FROM snapshots WHERE id=?", "directory-" + key))
    return;
  for (const [table, list] of [
    ["sources", registry],
    ["organisations", directory],
  ]) {
    for (let i = 0; i < list.length; i += 20) {
      const sql =
        table === "sources"
          ? "INSERT OR REPLACE INTO sources(id,url,data,country) SELECT json_extract(value,'$.id'),json_extract(value,'$.url'),value,json_extract(value,'$.country') FROM json_each(?)"
          : "INSERT OR REPLACE INTO organisations(id,name,sector,data,country) SELECT json_extract(value,'$.id'),json_extract(value,'$.name'),json_extract(value,'$.sector'),value,json_extract(value,'$.country') FROM json_each(?)";
      const batch = list.slice(i, i + 20);
      await db.run(
        sql,
        JSON.stringify(
          table === "sources"
            ? batch.flatMap((s) =>
                s.countries.map((country) => ({ ...s, country })),
              )
            : batch,
        ),
      );
    }
  }
  await db.run(
    "INSERT OR REPLACE INTO snapshots VALUES(?,?)",
    "directory-" + key,
    "{}",
  );
}
// Diagnostic callbacks must never change collection control flow.
function emitStage(onStage, stage, counts = {}) {
  try {
    onStage?.(stage, counts);
  } catch {
    // Preserve normal collection even if a diagnostic sink fails.
  }
}
export async function poll(db, registry, now, read, limit, onStage, directory = places, scheduled = false, { token = null, manual } = {}) {
  // Schedule from timestamps first. On the Worker, loading every historical
  // article body before choosing a batch can exhaust CPU before the first read.
  const saved = new Map(
    (await db.all(scheduled
      ? "SELECT id, attempted, success, due, ok FROM feed_checks"
      : "SELECT * FROM feed_checks")).map((r) => [r.id, r]),
  );
  const pauses = new Map(
    (await db.all("SELECT * FROM source_pauses WHERE until_ms>?", now)).map(
      (p) => [p.id, p.until_ms],
    ),
  );
  const host = (s) => new URL(s.url).hostname;
  const { selected: selection, counts: priorityCounts } =
    manual
      ? { selected: registry.filter(s => s.verified && manual.ids.has(s.id)), counts: {} }
      : selectPrioritySources(registry, saved, pauses, now, limit, directory);
  let cursor = 0,
    exhausted = false,
    superseded = false,
    attempted = 0,
    settled = 0,
    failed = 0,
    backoffScheduled = 0,
    hostSkipped = 0;
  const failureCounts = { rateLimited:0, accessDenied:0, notFound:0, upstream:0,
    otherHttp:0, timeout:0, network:0, redirectLimit:0, bodyLimit:0, parseOrShape:0, other:0 };
  emitStage(onStage, "poll-selected", priorityCounts);
  if (scheduled) {
    const selected = new Set(selection.map(s => s.id));
    const ids = [];
    for (const source of registry) {
      const prior = saved.get(source.id);
      if (!source.verified || !prior) continue;
      // Stale article feeds cannot contribute items. Still load every selected
      // source so a failed read can retain its last good payload. Keep service
      // history, expiry-bearing adapters and current news in full.
      const articles = source.role !== "service" &&
        (source.format === "rss" || source.format === "atom");
      if (articles && !selected.has(source.id) &&
          (!prior.ok || now - prior.success > Math.max(3 * source.interval, 40) * MIN)) continue;
      ids.push(source.id);
    }
    for (let i = 0; i < ids.length; i += 200) {
      const rows = await db.all(
        "SELECT id, attempted, success, due, ok, data FROM feed_checks WHERE id IN (SELECT value FROM json_each(?))",
        JSON.stringify(ids.slice(i, i + 200)),
      );
      for (const row of rows) saved.set(row.id, row);
    }
  }
  async function worker() {
    while (!superseded && !exhausted && cursor < selection.length) {
      const source = selection[cursor++];
      if (manual) {
        if (!await manual.reserve(source, pauses.get(host(source)), token)) continue;
      } else if (pauses.has(host(source))) { hostSkipped++; continue; }
      let category = null;
      let dueAt = now + source.interval * MIN,
        ok = 0,
        success = saved.get(source.id)?.success ?? null,
        data = saved.get(source.id)?.data ?? null;
      try {
        attempted++;
        const result = await read(source);
        data = JSON.stringify({
          ...result,
          items: result.items
            .filter(
              (i) =>
                source.kind === "status" ||
                source.keepAnnouncements ||
                Date.parse(i.date) >= now - 3 * DAY,
            )
            .slice(0, 60),
        });
        success = now;
        ok = 1;
      } catch (e) {
        if (
          !manual && (e instanceof RequestBudgetReached ||
          /too many subrequests/i.test(e?.message))
        ) {
          exhausted = true;
          return; // Leave this source due, with its last known result intact.
        }
        failed++;
        category = feedFailureCategory(e);
        failureCounts[category]++;
        const delay = failureDelayMs(source, saved.get(source.id));
        if (delay > source.interval * MIN) backoffScheduled++;
        dueAt = Math.max(dueAt, now + delay, e?.retryAt || 0, saved.get(source.id)?.due || 0);
        const pause = source.role === "fallback" ? e?.retryAt : e?.publisherUntil;
        if (pause) {
          pauses.set(host(source), Math.max(pauses.get(host(source)) || 0, pause));
          await db.run(
            `INSERT INTO source_pauses(id,until_ms)
             SELECT ?,? WHERE ? IS NULL OR EXISTS (SELECT 1 FROM lease WHERE id=1 AND token=?)
             ON CONFLICT(id) DO UPDATE SET until_ms=max(until_ms,excluded.until_ms)`,
            host(source), pause, token, token,
          );
        }
      }
      // Fence the source writes too. A late response from a superseded
      // manual or scheduled run must not change the new holder's back-off.
      const written = await db.run(
        `INSERT OR REPLACE INTO feed_checks SELECT ?,?,?,?,?,?
         WHERE NOT EXISTS (SELECT 1 FROM feed_checks WHERE id=? AND attempted>?)
         AND (? IS NULL OR EXISTS (SELECT 1 FROM lease WHERE id=1 AND token=?))`,
        source.id,
        now,
        success,
        dueAt,
        ok,
        data,
        source.id,
        now,
        token,
        token,
      );
      if (!written.changes) {
        if (token) superseded = true;
        continue;
      }
      manual?.settled(source, category);
      saved.set(source.id, { success, ok, data, attempted: now, due: dueAt });
      settled++;
    }
  }
  // Process provider checks in order so a new host pause applies immediately.
  await Promise.all(Array.from({ length: manual ? 1 : 4 }, worker));
  if (superseded) {
    emitStage(onStage, "publish-superseded");
    return null;
  }
  if (manual && !settled) return null;
  emitStage(onStage, "poll-finished", {
    selected: selection.length,
    attempted,
    settled,
    budgetReached: exhausted,
    failed, backoffScheduled, hostSkipped, failureCounts,
  });
  return registry
    .filter((s) => s.verified)
    .map((source) => {
      const s = saved.get(source.id);
      const data = s?.data ? JSON.parse(s.data) : { items: [] };
      const withinDates =
        !data.validThroughDay ||
        (data.validFromDay <= londonDay(now) &&
          londonDay(now) <= data.validThroughDay);
      return {
        source,
        data,
        success: s?.success || null,
        attempted: s?.attempted || null,
        lastAttemptOk: s?.attempted ? !!s.ok : undefined,
        ok:
          !!s?.ok &&
          withinDates &&
          (!data.validUntil || (Number.isFinite(Date.parse(data.validUntil)) && now < Date.parse(data.validUntil))) &&
          now - s.success <= Math.max(3 * source.interval, 40) * MIN,
      };
    });
}
export async function collect(db, env, options = {}) {
  const now = options.now ?? Date.now(),
    token = crypto.randomUUID(),
    registry = options.feeds ?? feeds,
    directory = options.places ?? places;
  const stage = (name, counts) => emitStage(options.onStage, name, counts);
  stage("lease-acquiring");
  // A terminated Worker must release its slot before the five-minute retry.
  // Local collectors can poll a larger batch and retain their longer lease.
  const scheduled = Number.isFinite(options.scheduledTime);
  const manual = options.manual;
  const lock = await db.run(
    "INSERT INTO lease VALUES(1,?,?) ON CONFLICT(id) DO UPDATE SET token=excluded.token,expires=excluded.expires WHERE lease.expires < ?",
    token,
    now + (scheduled || manual ? 4 : 10) * MIN,
    now,
  );
  if (!lock.changes) {
    stage("lease-skipped");
    return null;
  }
  stage("slot-check");
  try {
    const prior = await readSnapshot(db);
    if (scheduled) {
      const slot = Math.floor(options.scheduledTime / (10 * MIN)) * 10 * MIN;
      if (
        prior?.version === 3 &&
        prior.rows?.length &&
        Date.parse(prior.at) >= slot
      ) {
        stage("slot-already-current", { collectedAt: prior.at });
        return prior;
      }
    }
    stage("register-start");
    await register(db, registry, directory);
    stage("register-finished");
    stage("poll-start");
    const checks = await poll(
      db,
      registry,
      now,
      options.read ?? ((source) => readFeed(source, fetch, { tflAppKey: env?.TFL_APP_KEY })),
      options.limit ?? 155,
      stage,
      directory,
      scheduled || !!manual,
      { token, manual },
    );
    if (!checks) return null;
    stage("classify-start");
    const items = new Map();
    for (const c of checks.filter((c) => c.ok)) {
      if (c.source.announcementsOnly) continue;
      for (const item of c.data.items) {
        const age = now - Date.parse(item.date);
        if (!Number.isFinite(age) || age < -5 * MIN || (c.source.kind !== "status" && age > 3 * DAY))
          continue;
        const candidates = directory.filter(
          (p) =>
            !p.local &&
            p.country !== "WW" &&
            c.source.countries.includes(p.country) &&
            ((c.source.owners.includes(p.id) && c.source.role !== "fallback") ||
              ((c.source.role === "national" ||
                c.source.owners.includes(p.id) ||
                sectorSource(c.source, p)) &&
                matches(p, item, c.source))),
        );
        if (!candidates.length) continue;
        const key = JSON.stringify([item.url, item.title, item.date]);
        const entry = items.get(key) || { item, contexts: new Map() };
        for (const p of candidates) {
          const owner = c.source.owners.includes(p.id),
            source = owner ? c.source : { ...c.source, kind: "news" };
          const prev = entry.contexts.get(p.id);
          if (!prev || prev.source.kind === "news")
            entry.contexts.set(p.id, { p, source, success: c.success, independentNews: c.source.kind === "news" });
        }
        items.set(key, entry);
      }
    }
    const signals = [],
      pending = new Set(),
      pendingNews = new Map();
    let calls = 0;
    for (const [identity, entry] of items) {
      const contexts = [...entry.contexts.values()],
        key = await digest(
          JSON.stringify([
            3,
            identity,
            entry.item.excerpt,
            contexts.map((c) => c.p.id).sort(),
          ]),
        );
      const row = await db.get("SELECT result FROM cache WHERE id=?", key);
      let result;
      try {
        if (row) result = JSON.parse(row.result);
        else {
          if (!options.classify || calls >= cap) throw Error("Pending");
          calls++;
          result = await options.classify(
            env,
            entry.item,
            contexts.map((c) => c.p),
            contexts[0].source,
          );
          await db.run(
            "INSERT OR IGNORE INTO cache VALUES(?,?,?)",
            key,
            JSON.stringify(result),
            now,
          );
        }
      } catch {
        for (const c of contexts) {
          pending.add(c.p.id);
          // Source-level evidence only. Do not publish new article metadata
          // or infer service impact from an unclassified match.
          if (c.independentNews) {
            if (!pendingNews.has(c.p.id)) pendingNews.set(c.p.id, new Set());
            pendingNews.get(c.p.id).add(c.source.id);
          }
        }
        continue;
      }
      for (const report of result.reports) {
        if (report.about_this_org === false || report.is_current === false)
          continue;
        const c = entry.contexts.get(report.organisation);
        if (c) signals.push({ ...c, report, item: entry.item });
      }
    }
    stage("classify-finished");
    stage("render-start");
    const view = snapshot({
      places: directory,
      prior: prior?.version === 3 ? prior : null,
      checks,
      signals,
      pending,
      pendingNews,
      now,
    });
    // The v3 collection clock drives Home, external monitors and slot recovery.
    // A manual publication evaluates expiry at now and records new observations,
    // but cannot make the whole batch younger. Before the first full batch,
    // the snapshot trigger requires a non-null reference (empty means undated).
    const observedAt = view.at;
    if (manual) {
      view.at =
        prior?.version === 3 && prior.rows?.length && Number.isFinite(Date.parse(prior.at))
          ? prior.at
          : "";
    }
    const priorById = new Map(
      (prior?.version === 3 ? prior.rows : []).map((r) => [r.id, r]),
    );
    const changes = view.rows
      .filter(
        (r) =>
          r.level >= 0 &&
          (priorById.get(r.id)?.level !== r.level ||
            priorById.get(r.id)?.evidence !== r.evidence),
      )
      .map((r) => ({
        id: r.id + "-" + observedAt,
        org: r.id,
        country: r.country,
        observed: observedAt,
        level: r.level,
        summary: r.summary,
        url: r.evidence,
      }));
    for (let i = 0; i < changes.length; i += 30)
      await db.run(
        "INSERT OR IGNORE INTO events SELECT json_extract(value,'$.id'),json_extract(value,'$.org'),json_extract(value,'$.observed'),json_extract(value,'$.level'),value,json_extract(value,'$.country') FROM json_each(?) WHERE EXISTS (SELECT 1 FROM lease WHERE token=?)",
        JSON.stringify(changes.slice(i, i + 30)),
        token,
      );
    const json = JSON.stringify(view);
    // Publish both snapshots only while this run still owns the lease.
    stage("publish-start");
    const published = await db.run(
      `INSERT OR REPLACE INTO snapshots
       SELECT id,? FROM (SELECT 'latest' AS id UNION ALL SELECT ?)
       WHERE EXISTS (SELECT 1 FROM lease WHERE id=1 AND token=?)`,
      json,
      view.day,
      token,
    );
    if (!published.changes) {
      stage("publish-superseded");
      return null;
    }
    stage("published", { rows: view.rows.length, collectedAt: view.at });
    stage("cleanup-start");
    await db.run(
      "DELETE FROM community_reports WHERE created<=?",
      now - historyMs,
    );
    await db.run("DELETE FROM cache WHERE created<?", now - 30 * DAY);
    await db.run(
      "DELETE FROM snapshots WHERE id GLOB '????-??-??' AND id<?",
      londonDay(now - 30 * DAY),
    );
    stage("cleanup-finished");
    return view;
  } finally {
    await db.run("DELETE FROM lease WHERE token=?", token);
  }
}
