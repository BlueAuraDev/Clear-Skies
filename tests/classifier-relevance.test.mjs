import test from "node:test";
import assert from "node:assert/strict";
import { localDB } from "../server/local-db.mjs";
import { collect } from "../server/collect.mjs";
import registry from "../shared/feeds.json" with { type: "json" };
import places from "../shared/places.json" with { type: "json" };

const now = Date.parse("2026-12-13T10:00:00Z");
const defaults = {
  feeds: registry.filter((s) => ["bbc", "monzo-service"].includes(s.id)),
  places: places.filter((p) => ["monzo", "tesco"].includes(p.id)),
};
const story = {
  date: "2026-12-13T09:00:00Z",
  title: "Monzo Bank named in an unrelated word-match story",
  excerpt: "",
  url: "https://www.bbc.co.uk/news/unrelated",
};
const read = async (s) => ({
  items: s.id === "bbc" ? [story] : [],
  indicator: "none",
});

test("classifier reports marked not about this organisation or not current do not raise a level", async () => {
  const db = localDB(":memory:");
  const view = await collect(db, {}, {
    ...defaults,
    now,
    read,
    classify: async () => ({
      reports: [
        {
          organisation: "monzo",
          about_this_org: false,
          is_current: true,
          kind: "outage",
          can_use: "no",
          data_at_risk: "no",
          action: "nothing",
          summary: "unrelated item",
          unknown: "not about this bank",
          next_step: "ignore",
        },
      ],
    }),
  });
  const monzo = view.rows.find((r) => r.id === "monzo");
  assert.ok(monzo.level <= 0);
  db.close();
});

test("old resurfaced news stays off the live level", async () => {
  const db = localDB(":memory:");
  const view = await collect(db, {}, {
    ...defaults,
    now,
    read: async (s) => ({
      items:
        s.id === "bbc"
          ? [{ ...story, title: "Monzo Bank outage from last year remembered" }]
          : [],
      indicator: "none",
    }),
    classify: async () => ({
      reports: [
        {
          organisation: "monzo",
          about_this_org: true,
          is_current: false,
          kind: "outage",
          can_use: "partly",
          data_at_risk: "no",
          action: "nothing",
          summary: "old story",
          unknown: "not current",
          next_step: "ignore",
        },
      ],
    }),
  });
  assert.ok(view.rows.find((r) => r.id === "monzo").level <= 0);
  db.close();
});
