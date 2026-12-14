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
