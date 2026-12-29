import test from "node:test";
import assert from "node:assert/strict";
import monitor from "../scripts/check-production.cjs";
test("watchdog fails at two missed refreshes and rejects empty or invalid forecasts", () => {
  const now = Date.now(),
    good = {
      at: new Date(now - 1199999).toISOString(),
      rowCount: 1,
      version: 3,
    };
  assert.equal(monitor.verify(good, now).rows, 1);
  for (const change of [
    { at: new Date(now - 1200000).toISOString() },
    { at: "invalid" },
    { at: new Date(now + 120000).toISOString() },
    { rowCount: 0 },
    { version: 1 },
  ])
    assert.throws(() => monitor.verify({ ...good, ...change }, now));
});

test("watchdog rejects saved rendering and API timestamp mismatch", () => {
  const now = Date.now();
  const snapshot = { at: new Date(now).toISOString(), rowCount: 1, version: 3 };
  const rendered = { at: snapshot.at, browserAt: snapshot.at };
  assert.equal(monitor.verifyRendered(snapshot, rendered, now).rows, 1);
  const saved = new Date(now - 600000).toISOString();
  assert.throws(() => monitor.verifyRendered(snapshot, { at: snapshot.at }, now), /live public forecast/);
  assert.throws(() => monitor.verifyRendered(snapshot, { ...rendered, at: saved }, now), /live public forecast/);
  assert.throws(() => monitor.verifyRendered(snapshot, { at: saved, browserAt: saved }, now), /does not match API/);
  assert.equal(monitor.verify({ ...snapshot, at: new Date(now + 60000).toISOString() }, now).rows, 1);
  assert.throws(() => monitor.verify({ ...snapshot, at: new Date(now + 60001).toISOString() }, now));
});
test("watchdog fetches the complete forecast from the selected host", async () => {
  const at = new Date().toISOString();
  const base = "https://clear-skies.letter6coaching.workers.dev";
  const snapshot = await monitor.readForecast(base, async (url) => {
    assert.equal(url.href, base + "/api/forecast");
    return new Response(JSON.stringify({ at, rows: [{}], version: 3 }));
  });
  assert.equal(snapshot.rowCount, 1);
  await assert.rejects(() => monitor.readForecast(base, async () => new Response("unavailable", { status: 503 })), /Forecast HTTP 503/);
  await assert.rejects(() => monitor.readForecast(base, async () => new Response("{")));
});

test("watchdog rechecks the API when a collection rolls over during browser render", async () => {
  const old = new Date(Date.now() - 600000).toISOString();
  const current = new Date().toISOString();
  const visible = { first: () => visible, waitFor: async () => {} };
  const status = {
    filter: () => status,
    textContent: async () => "  Forecast updated  " + current + " .  0 places",
  };
  const page = {
    goto: async () => ({ ok: () => true }),
    waitForResponse: async (url) => {
      assert.equal(url, "https://example.com/api/forecast");
      return { ok: () => true, json: async () => ({ at: current, version: 3, rows: [{}] }) };
    },
    getByRole: () => status,
    locator: () => visible,
    reload: () => assert.fail("A matching second API fetch should not reload the page"),
    close: async () => {},
  };
  const browser = { newPage: async (options) => {
    assert.equal(options.serviceWorkers, "block"); return page;
  }};
  let reads = 0;
  await monitor.checkHost("https://example.com", browser, async () => new Response(JSON.stringify({
    at: reads++ === 0 ? old : current, version: 3, rows: [{}],
  })));
  assert.equal(reads, 2);
});
test("watchdog rejects a saved-only browser despite healthy API", async () => {
  const current = new Date().toISOString();
  const page = {
    goto: async () => ({ ok: () => true }),
    waitForResponse: async () => ({ ok: () => false, status: () => 503 }),
    close: async () => {},
  };
  await assert.rejects(() => monitor.checkHost("https://example.com", {
    newPage: async () => page,
  }, async () => new Response(JSON.stringify({at: current, version: 3,rows:[{}]}))), /Browser forecast HTTP 503/);
});
