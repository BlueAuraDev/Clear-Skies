import test from "node:test";
import assert from "node:assert/strict";
import { api } from "../server/api.mjs";
import { adminSources, hourlyLimit } from "../server/source-checks.mjs";
import { collect, readSnapshot } from "../server/collect.mjs";
import { localDB } from "../server/local-db.mjs";
import feeds from "../shared/feeds.json" with { type: "json" };
import places from "../shared/places.json" with { type: "json" };
import { forecastIsCurrent } from "../shared/incidents.mjs";
import monitor from "../scripts/check-production.cjs";
import { disruptions } from "./tfl-fixture.mjs";

const now = Date.parse("2027-01-02T10:00:00Z"),
  minute = 60000;
const env = {
  CLEAR_SKIES_ADMIN_TOKEN: "test-only-admin",
  TFL_APP_KEY: "testonly000000000000",
};
const origin = "https://example.test";
const endpoint = origin + "/api/admin/sources/check";
const tfl = feeds.find((s) => s.id === "tfl-service");
const monzo = feeds.find((s) => s.id === "monzo-service");
const target = { sourceId: tfl.id };
const options = {
  now,
  feeds: [tfl, monzo],
  places: places.filter((p) => ["GB:tfl", "monzo"].includes(p.id)),
  fetcher: async () => Response.json(disruptions()),
};
const headers = {
  Origin: origin,
  Authorization: "Bearer " + env.CLEAR_SKIES_ADMIN_TOKEN,
  "Content-Type": "application/json",
};
const request = (body = target, extra = {}) =>
  new Request(endpoint, {
    method: "POST",
    headers: { ...headers, ...extra },
    body: JSON.stringify(body),
  });
function database(t) {
  const db = localDB(":memory:");
  t.after(() => db.close());
  return db;
}
const logs = (db) =>
  db.all("SELECT * FROM operations_log WHERE actor='Admin' ORDER BY seq");
const row = (db, id = tfl.id) =>
  db.get("SELECT * FROM feed_checks WHERE id=?", id);
const invoke = async (db, body = target, opts = {}) => {
  const response = await adminSources(request(body), db, env, {
    ...options,
    ...opts,
  });
  return { status: response.status, ...(await response.json()) };
};
const privatePattern =
  /https?:|private marker|test-only-admin|testonly0000|api\.tfl|attacker/i;

test("source checks require configured admin, same origin and bounded POST JSON before any publisher read", async (t) => {
  const db = database(t);
  for (const path of [endpoint, origin + "/api/admin/sources"]) {
    assert.equal((await api(new Request(path), db, {})).status, 503);
    assert.equal((await api(new Request(path), db, env)).status, 401);
  }
  for (const Authorization of ["", "Bearer attacker"]) {
    assert.equal(
      (await api(request(target, { Authorization }), db, env)).status,
      401,
    );
  }
  assert.equal(logs(db).length, 0);
  assert.equal(
    (await api(new Request(endpoint, { headers }), db, env)).status,
    405,
  );
  for (const [req, status] of [
    [request(target, { Origin: "https://attacker.example" }), 403],
    [request(target, { "Content-Type": "text/plain" }), 415],
    [request({ sourceId: "attacker".repeat(100) }), 413],
    [request({ ...target, override: "true" }), 400],
    [request({ ...target, url: "https://attacker.example" }), 400],
    [request({ ...target, providerId: "GB:tfl" }), 400],
  ]) {
    const res = await api(req, db, env);
    assert.equal(res.status, status);
    assert.equal((await res.json()).results[0].outcome, "refused");
  }
  assert.equal(logs(db).length, 6);
  assert.doesNotMatch(JSON.stringify(logs(db)), privatePattern);
  assert.equal(row(db), undefined);
});

test("unknown, submitted, unverified and held sources are refused with sanitized audit rows", async (t) => {
  const db = database(t);
  const hidden = { ...tfl, id: "attacker", verified: false };
  const held = { ...tfl, id: "on-hold", resumeAfter: now + minute };
  const opts = { feeds: [hidden, held], fetcher: assert.fail };
  for (const input of [
    { sourceId: "https://attacker.example" },
    { sourceId: hidden.id },
    { providerId: "GB:submitted-attacker" },
    { sourceId: held.id, override: true },
  ]) {
    const result = await invoke(db, input, opts);
    assert.equal(result.results[0].category, "notEligible");
    assert.equal(result.published, false);
    assert.doesNotMatch(JSON.stringify(result), privatePattern);
  }
  const list = await (
    await adminSources(
      new Request(origin + "/api/admin/sources", { headers }),
      db,
      env,
      opts,
    )
  ).json();
  assert.deepEqual(
    list.sources.map((s) => s.id),
    [held.id],
  );
  assert.doesNotMatch(JSON.stringify([list, logs(db)]), privatePattern);
  assert.equal(logs(db).length, 4);
  assert.equal(await readSnapshot(db), null);
});

test("real API resolves GB:tfl to only its verified service, replaces failure delay and republishes all rows", async (t) => {
  const db = database(t);
  const stamp = Date.now();
  db.run(
    "INSERT INTO feed_checks VALUES(?,?,?,?,?,?)",
    tfl.id,
    stamp - minute,
    null,
    stamp + 90 * minute,
    0,
    null,
  );
  db.run(
    "INSERT INTO feed_checks VALUES(?,?,?,?,?,?)",
    monzo.id,
    stamp - minute,
    stamp - minute,
    stamp + minute,
    1,
    JSON.stringify({ items: [], indicator: "none" }),
  );
  const previous = { ...row(db, monzo.id) };
  const outbound = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    outbound.push([
      url,
      init.headers.app_key === env.TFL_APP_KEY,
      init.redirect,
    ]);
    return Response.json(disruptions());
  });
  const response = await api(request({ providerId: "GB:tfl" }), db, env);
  const result = await response.json();
  assert.equal(response.status, 200);
  assert.equal(result.published, true);
  assert.deepEqual(outbound, [[tfl.url, true, "manual"]]);
  assert.equal(result.results[0].sourceId, tfl.id);
  assert.equal(result.results[0].outcome, "read");
  assert.equal(result.results[0].category, null);
  const saved = row(db);
  assert.equal(saved.due - saved.attempted, 10 * minute);
  assert.equal(saved.success, saved.attempted);
  assert.deepEqual({ ...row(db, monzo.id) }, previous);
  const view = await readSnapshot(db);
  assert.equal(view.rows.length, places.filter((p) => !p.local).length);
  assert.equal(view.rows.find((r) => r.id === "GB:tfl").level, 2);
  assert.equal(view.rows.find((r) => r.id === "monzo").level, 0);
  assert.ok(db.get("SELECT id FROM snapshots WHERE id=?", view.day));
  assert.ok(db.get("SELECT id FROM events WHERE organisation='GB:tfl'"));
  assert.equal(logs(db).length, 1);
  assert.equal(logs(db)[0].detail, "read");
  assert.doesNotMatch(JSON.stringify([result, logs(db)]), privatePattern);
});

test("failed forced read preserves prior deadline, payload and success, reports only the fixed failure", async (t) => {
  const db = database(t),
    due = now + 200 * minute;
  const data = JSON.stringify({
    items: [],
    indicator: "none",
    private: "private marker",
  });
  db.run(
    "INSERT INTO feed_checks VALUES(?,?,?,?,?,?)",
    tfl.id,
    now - minute,
    now - 2 * minute,
    due,
    0,
    data,
  );
  const result = await invoke(db, target, {
    fetcher: async () => new Response("private marker"),
  });
  assert.equal(result.published, true);
  assert.equal(result.results[0].outcome, "unavailable");
  assert.equal(result.results[0].category, "parseOrShape");
  const saved = row(db);
  assert.equal(saved.ok, 0);
  assert.equal(saved.success, now - 2 * minute);
  assert.equal(saved.data, data);
  assert.ok(saved.due >= due);
  assert.equal(
    (await readSnapshot(db)).rows.find((r) => r.id === "GB:tfl").level,
    -1,
  );
  assert.match(logs(db)[0].detail, /unavailable.*parseOrShape/);
  assert.doesNotMatch(JSON.stringify([result, logs(db)]), privatePattern);
});

test("explicit Retry-After from 429 and 503 survives across scheduled and manual readers, override is scoped and logged", async (t) => {
  for (const status of [429, 503]) {
    const db = database(t);
    const start = Date.now();
    const result = await invoke(db, target, {
      now: start,
      fetcher: async () =>
        new Response("private marker", {
          status,
          headers: { "Retry-After": "3600" },
        }),
    });
    assert.equal(
      result.results[0].category,
      status === 429 ? "rateLimited" : "upstream",
    );
    const pause = db.get("SELECT until_ms FROM source_pauses");
    assert.ok(pause.until_ms >= start + 60 * minute);
    let calls = 0;
    const peer = { ...tfl, id: "same-host" };
    const second = {
      now: start + minute,
      feeds: [peer],
      fetcher: async () => {
        calls++;
        return Response.json(disruptions());
      },
    };
    const refused = await invoke(db, { sourceId: peer.id }, second);
    assert.equal(refused.results[0].category, "publisherPaused");
    assert.equal(Date.parse(refused.results[0].retryAt), pause.until_ms);
    await collect(db, env, {
      ...second,
      places: options.places,
      scheduledTime: start + minute,
      read: second.fetcher,
    });
    assert.equal(calls, 0);
    const retry = await invoke(
      db,
      { ...target, override: true },
      { now: start + 2 * minute },
    );
    assert.equal(retry.results[0].outcome, "read");
    assert.equal(retry.results[0].overrideUsed, true);
    assert.match(logs(db).at(-1).detail, /overridden/);
    assert.equal(row(db).due, start + 12 * minute);
    assert.equal(
      db.get("SELECT until_ms FROM source_pauses").until_ms,
      pause.until_ms,
    );
    assert.doesNotMatch(
      JSON.stringify([logs(db), retry, refused]),
      privatePattern,
    );
  }
});

test("rolling rate limits are shared across provider and source IDs, overrides, minute and hour boundaries", async (t) => {
  const db = database(t);
  const registry = Array.from({ length: hourlyLimit + 1 }, (_, n) => ({
    ...monzo,
    id: "service" + n,
    owners: ["monzo"],
    name: "Service " + n,
  }));
  let calls = 0;
  const run = (index, delta = 0) =>
    invoke(
      db,
      { sourceId: registry[index].id, override: true },
      {
        feeds: registry,
        now: now + delta,
        fetcher: async () => {
          calls++;
          return new Response("bad", { status: 404 });
        },
      },
    );
  await run(0);
  assert.equal((await run(0, minute - 1)).status, 429);
  assert.equal((await run(0, minute)).status, 200);
  for (let i = 1; i < hourlyLimit - 1; i++)
    assert.equal((await run(i, minute)).status, 200);
  assert.equal((await run(hourlyLimit, 60 * minute - 1)).status, 429);
  assert.equal(calls, hourlyLimit);
  assert.equal((await run(hourlyLimit, 60 * minute)).status, 200);
  assert.equal(logs(db).length, hourlyLimit + 3);
  assert.equal(logs(db).filter((r) => r.detail === "checkLimit").length, 2);
});

test("manual checks share the lease with scheduled workers and do not count as a scheduled batch", async (t) => {
  const db = database(t);
  let reads = 0;
  const manual = await invoke(db, target, {
    fetcher: async () => {
      reads++;
      const concurrent = await invoke(db, { providerId: "GB:tfl" });
      assert.equal(concurrent.results[0].category, "collectorBusy");
      assert.equal(
        await collect(db, env, {
          ...options,
          scheduledTime: now,
          read: assert.fail,
        }),
        null,
      );
      return Response.json(disruptions());
    },
  });
  assert.equal(manual.results[0].outcome, "read");
  assert.equal(logs(db).length, 2);
  assert.equal(reads, 1);
  const cold = await (
    await api(new Request(origin + "/api/forecast"), db, env)
  ).json();
  assert.equal(cold.at, null);
  assert.deepEqual(cold.rows, []);
  assert.equal(row(db).success, now);
  assert.equal((await invoke(db, { providerId: "GB:tfl" })).status, 429);
  const batch = await collect(db, env, {
    ...options,
    now: now + minute,
    scheduledTime: now,
    read: async (s) => {
      reads++;
      assert.equal(s.id, monzo.id);
      return { items: [], indicator: "none" };
    },
  });
  assert.equal(reads, 2);
  assert.equal(Date.parse(batch.at), now + minute);
  await invoke(db, target, { now: now + 2 * minute });
  await collect(db, env, {
    ...options,
    now: now + 5 * minute,
    scheduledTime: now + 5 * minute,
    read: assert.fail,
  });
  assert.equal(reads, 2);
  assert.equal((await readSnapshot(db)).at, batch.at);
  assert.equal(row(db).success, now + 2 * minute);
});

test("lease takeover fences old manual writes to sources, host pauses, events and snapshot", async (t) => {
  const db = database(t);
  const later = now + 5 * minute;
  const old = await invoke(db, target, {
    fetcher: async () => {
      await collect(db, env, {
        ...options,
        now: later,
        scheduledTime: later,
        read: async () => ({ items: [], indicator: "none" }),
      });
      return new Response("private marker", {
        status: 429,
        headers: { "Retry-After": "600" },
      });
    },
  });
  assert.equal(old.published, false);
  assert.equal(old.results[0].category, "publicationFailed");
  assert.equal(row(db).ok, 1);
  assert.equal(row(db).attempted, later);
  assert.equal(db.get("SELECT count(*) n FROM source_pauses").n, 0);
  assert.equal(Date.parse((await readSnapshot(db)).at), later);
  assert.equal(logs(db)[0].detail, "unavailable · publicationFailed");
});

test("provider checks read only its verified services and publish mixed results once", async (t) => {
  const db = database(t);
  const related = { ...monzo, id: "related", owners: ["GB:tfl"] };
  const registry = [
    tfl,
    monzo,
    related,
    { ...related, id: "hidden", verified: false },
    { ...related, id: "news", role: "fallback" },
  ];
  const calls = [],
    stages = [];
  const result = await invoke(
    db,
    { providerId: "GB:tfl" },
    {
      feeds: registry,
      onStage: (stage) => stages.push(stage),
      fetcher: async (url) => {
        calls.push(url);
        return url === tfl.url
          ? Response.json(disruptions())
          : new Response("private marker", { status: 404 });
      },
    },
  );
  assert.deepEqual(calls, [tfl.url, related.url]);
  assert.deepEqual(
    result.results.map((r) => [r.sourceId, r.outcome, r.category]),
    [
      [tfl.id, "read", null],
      [related.id, "unavailable", "notFound"],
    ],
  );
  assert.equal(result.published, true);
  assert.equal(stages.filter((s) => s === "published").length, 1);
  assert.equal(logs(db).length, 2);
  assert.doesNotMatch(JSON.stringify([logs(db), result]), privatePattern);
});

test("a manual read republishes evidence without resetting an overdue forecast or suppressing recovery", async (t) => {
  const db = database(t);
  const old = now - 25 * minute;
  const prior = await collect(db, env, {
    ...options,
    now: old,
    scheduledTime: old,
    read: async () => ({
      items: [],
      indicator: "none",
      validUntil: new Date(old + 10 * minute).toISOString(),
    }),
  });
  const forecast = async () =>
    (await api(new Request(origin + "/api/forecast"), db, env)).json();
  const iso = (n) => new Date(n).toISOString();
  const result = await invoke(db);
  assert.equal(result.published, true);
  assert.equal(result.results[0].at, iso(now));
  const updated = await forecast();
  const service = (view, id) =>
    view.rows
      .find((r) => r.id === id)
      .sources.find((s) => s.role === "service");
  assert.equal(updated.at, prior.at);
  assert.equal(updated.at, iso(old));
  assert.equal(service(updated, "GB:tfl").attemptedAt, iso(now));
  assert.equal(service(updated, "GB:tfl").checkedAt, iso(now));
  assert.equal(service(updated, "GB:tfl").readState, "read");
  assert.equal(service(prior, "monzo").readState, "read");
  assert.equal(service(updated, "monzo").readState, "stale");
  assert.equal(logs(db).length, 1);
  assert.equal(logs(db)[0].created, now);
  assert.equal(logs(db)[0].detail, "read");
  assert.equal(
    db.get(
      "SELECT max(observed) AS at FROM events WHERE organisation=?",
      "GB:tfl",
    ).at,
    iso(now),
  );
  assert.equal(forecastIsCurrent(updated.at, now), false);
  assert.throws(
    () => monitor.verify({ ...updated, rowCount: updated.rows.length }, now),
    /20 minutes/,
  );
  const reads = [];
  await collect(db, env, {
    ...options,
    now: now + minute,
    scheduledTime: now,
    read: async (s) => {
      reads.push(s.id);
      return { items: [], indicator: "none" };
    },
  });
  const recovered = await forecast();
  assert.deepEqual(reads, [monzo.id]);
  assert.equal(recovered.at, iso(now + minute));
  assert.equal(service(recovered, "GB:tfl").checkedAt, iso(now));
  assert.equal(forecastIsCurrent(recovered.at, now + minute), true);
  assert.equal(
    monitor.verify(
      { ...recovered, rowCount: recovered.rows.length },
      now + minute,
    ).ageSeconds,
    0,
  );
});
