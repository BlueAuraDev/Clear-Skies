import assert from "node:assert/strict";
import test from "node:test";
import { savedPlacesStatus } from "../shared/incidents.mjs";

function status(rows, incidents = []) {
  const places = rows.map((_, i) => ({ id: String(i) }));
  return savedPlacesStatus(
    places,
    new Map(rows.map((r, i) => [String(i), r])),
    incidents,
  );
}

test("overall green requires a current complete clear for every saved provider", () => {
  assert.equal(status([{ level: 0 }, { level: 0 }]).tone, "green");
  for (const other of [
    undefined,
    { level: -1 },
    { level: -2 },
    { level: -4 },
    { level: 0, partial: true },
  ])
    assert.equal(status([{ level: 0 }, other]).tone, "neutral");
  assert.equal(status([]).tone, "neutral");
});

test("related and local notices do not imply a confirmed local outage", () => {
  assert.equal(status([{ level: 2, worldwideStatus: true }]).tone, "amber");
  assert.equal(status([{ level: 0 }], [{ ids: ["0"] }]).tone, "amber");
  assert.equal(status([{ level: 0 }], [{ ids: ["other"] }]).tone, "green");
  assert.equal(status([{ level: -3 }]).tone, "amber");
  assert.equal(status([{ level: 1 }]).tone, "amber");
  assert.equal(status([{ level: -3 }, { level: 2 }]).tone, "red");
  assert.equal(status([{ level: 4 }]).label, "Provider security alert");
});
