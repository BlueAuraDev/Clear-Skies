import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import places from "../shared/places.json" with { type: "json" };
import feeds from "../shared/feeds.json" with { type: "json" };
import replay from "../shared/replay.json" with { type: "json" };
import { matches, collect } from "../server/collect.mjs";
import { parseFeed } from "../server/feed.mjs";
import { localDB } from "../server/local-db.mjs";
import { commonNotes } from "../server/public-copy.mjs";
import { snapshot } from "../server/forecast.mjs";
test("Telstra reads current roaming lists and dated paragraphs without past activations", () => {
  const source = feeds.find((s) => s.id === "AU:telstra-service");
  const parse = (active) =>
    parseFeed(
      source,
      `<main><h2>Where is Temporary Disaster Roaming currently active?</h2>
    <h3>Active Locations:</h3>${active}
    <h3>Previously Active Locations:</h3>
    <p><strong>Past town</strong> - since 1:05pm AEDT 20/12/2026</p></main>`,
    );
  assert.deepEqual(
    parse("<ul><li>Town A</li></ul>").bulletins.map((b) => b.detail),
    ["Town A"],
  );
  const current = parse(
    "<p><span><strong>Town B</strong> - since 6:05pm AEDT 22/12/2026</span></p>",
  );
  assert.deepEqual(current.bulletins, [
    {
      label: "Temporary Disaster Roaming",
      detail: "Town B - since 6:05pm AEDT 22/12/2026",
    },
  ]);
  assert.throws(
    () => parse("<p><strong>See the help page</strong></p>"),
    /Status fields unavailable/,
  );
  assert.throws(() => parse(""), /Status fields unavailable/);
});
test("all countries keep stable IDs, local exclusions and place time zones", () => {
  for (const [country, total, picker] of [
    ["GB", 261, 4],
    ["ZA", 159, 2],
    ["AU", 224, 3],
  ]) {
    const list = places.filter((p) => p.country === country);
    assert.equal(list.length, total);
    assert.equal(list.filter((p) => p.local).length, picker);
    for (const p of list) {
      assert.equal(p.uid, country + ":" + p.oldId);
      assert.doesNotThrow(
        () => new Intl.DateTimeFormat("en", { timeZone: p.timezone }),
      );
      if (country !== "GB") assert.equal(p.id, p.uid);
    }
  }
});
test("each new ambiguous name needs company and country context", () => {
  for (const [uid, good, bad] of [
    ["ZA:rain", "rain 5G network reports delays", "heavy rain next week"],
    [
      "ZA:telkom",
      "Telkom South Africa mobile customers",
      "Telkom Kenya mobile customers",
    ],
    ["AU:origin", "Origin Energy in Australia", "the origin of a storm"],
    [
      "AU:up-bank",
      "Up Bank customers report delays",
      "up the road to the bank",
    ],
    ["AU:rex", "Rex Airlines delays in Sydney", "a dog named Rex"],
    ["AU:belong", "Belong broadband customers", "the devices belong here"],
    ["AU:optus", "Optus mobile customers", "an Optus painting"],
  ]) {
    const p = places.find((p) => p.uid === uid);
    assert.ok(matches(p, { title: good }, { countries: [p.country] }));
    assert.ok(!matches(p, { title: bad }, { countries: [p.country] }));
    assert.ok(!matches(p, { title: good }, { countries: ["GB"] }));
  }
});
test("shared service feed is fetched once and stored against each country", async () => {
  const source = feeds.find(
    (f) => f.role === "service" && f.owners.includes("AU:cloudflare"),
  );
  assert.equal(source.owners.filter((id) => !id.startsWith("WW:")).length, 3);
  const ps = places.filter((p) => source.owners.includes(p.id));
  let reads = 0;
  const db = localDB(":memory:");
  const v = await collect(
    db,
    {},
    {
      feeds: [source],
      places: ps,
      read: async () => {
        reads++;
        return { indicator: "minor", items: [] };
      },
    },
  );
  assert.equal(reads, 1);
  assert.equal(v.rows.length, ps.length);
  assert.ok(
    v.rows.filter((r) => r.country !== "WW").every((r) => r.level === 2),
  );
  for (const table of ["organisations", "sources", "events"])
    assert.equal(
      db.get(
        "SELECT COUNT(DISTINCT country) n FROM " +
          table +
          " WHERE country != 'WW'",
      ).n,
      3,
    );
  db.close();
});
test("replay reaches all levels within each country and groups never pool countries", () => {
  for (const c of ["GB", "ZA", "AU"])
    assert.deepEqual(
      replay.frames.map((f) =>
        Math.max(...f.rows.filter((r) => r.country === c).map((r) => r.level)),
      ),
      [0, 1, 2, 3, 4],
    );
  const ps = replay.places
    .filter((p) => p.id === "example-0" || p.country !== "GB")
    .map((p) => ({ ...p, groups: ["Same group"] }));
  assert.equal(commonNotes(ps, replay.frames[2].rows).length, 0);
  assert.deepEqual(
    replay.frames[2].groups.map((g) => g.country),
    ["GB"],
  );
});
test("information and sector watch entries never acquire weather even with official reports", () => {
  for (const p of places.filter((p) => p.watch || p.info)) {
    const sp = { ...p, local: false };
    const s = {
      ...feeds[0],
      owners: [p.id],
      countries: [p.country],
      kind: "status",
      role: "service",
    };
    const v = snapshot({
      places: [sp],
      checks: [
        {
          source: s,
          ok: true,
          success: Date.now(),
          data: { indicator: "major", items: [] },
        },
      ],
      now: Date.now(),
    });
    assert.equal(v.rows[0].level, -4);
  }
});
test("Eskom and Australian public notices retain their actual scope", () => {
  const es = feeds.find(
    (s) => s.owners.includes("ZA:eskom") && s.role === "service",
  );
  assert.equal(parseFeed(es, "1").indicator, "none");
  assert.match(parseFeed(es, "3").serviceText, /Stage 2/);
  assert.throws(() => parseFeed(es, "0"));
  for (const uid of ["AU:nsw-rfs", "AU:vic-emergency"]) {
    const f = feeds.find((s) => s.owners.includes(uid));
    assert.equal(
      parseFeed(f, '{"type":"FeatureCollection","features":[]}').indicator,
      "advisory",
    );
    assert.throws(() => parseFeed(f, "{}"));
  }
});
test("old local database retains its GB event history after migration and reopening", () => {
  const dir = mkdtempSync(join(tmpdir(), "clear-skies-migration-")),
    file = join(dir, "test.sqlite");
  try {
    const db = new DatabaseSync(file);
    for (const m of ["0001_initial", "0002_coverage"])
      db.exec(
        readFileSync(
          new URL("../migrations/" + m + ".sql", import.meta.url),
          "utf8",
        ),
      );
    db.prepare("INSERT INTO events VALUES(?,?,?,?,?)").run(
      "old",
      "three",
      "2025-01-01",
      2,
      '{"org":"three"}',
    );
    db.close();
    for (let i = 0; i < 2; i++) {
      const migrated = localDB(file);
      assert.deepEqual(
        {
          ...migrated.get(
            "SELECT organisation,country FROM events WHERE id=?",
            "old",
          ),
        },
        { organisation: "GB:three", country: "GB" },
      );
      migrated.close();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
test("national and sector reports from another country never complete a local check", () => {
  const p = places.find((p) => p.uid === "AU:optus"),
    s = { ...feeds[0], sectors: [p.sector], owners: ["GB:ico"] };
  const v = snapshot({
    places: [p],
    checks: [{ source: s, ok: true, success: Date.now(), data: { items: [] } }],
    now: Date.now(),
  });
  assert.equal(v.rows[0].level, -1);
  assert.deepEqual(v.rows[0].sources, []);
});
test("a search edition alone is insufficient evidence for an ambiguous company", () => {
  const p = places.find((p) => p.uid === "ZA:telkom"),
    f = { role: "fallback", countries: ["ZA"] };
  assert.equal(
    matches(p, { title: "Telkom mobile customers see delays" }, f),
    false,
  );
  assert.equal(
    matches(
      p,
      { title: "Telkom mobile customers in South Africa see delays" },
      f,
    ),
    true,
  );
});
test("watch publisher headlines remain attributed without a classifier or a weather rating", () => {
  const p = places.find((p) => p.watch && !p.local && p.news_feed?.verified),
    s = feeds.find((s) => s.role === "publisher" && s.owners.includes(p.id)),
    now = Date.now();
  const item = {
    title: "Example public update",
    date: new Date(now).toISOString(),
    url: "https://example.org/update",
    excerpt: "",
  };
  const v = snapshot({
    places: [p],
    checks: [{ source: s, ok: true, success: now, data: { items: [item] } }],
    pending: new Set([p.id]),
    now,
  });
  assert.equal(v.rows[0].level, -4);
  assert.equal(v.rows[0].news[0].source, s.name);
  assert.equal(v.rows[0].news[0].url, item.url);
});

test("official status subscriptions reach place details while classification is pending", async () => {
  const f = feeds.find(
    (s) => s.role === "service" && s.owners.includes("GB:stripe"),
  );
  const p = places.find((p) => p.id === "GB:stripe");
  const now = Date.now();
  const url = new URL("/test-notice", f.home).href;
  const data = {
    items: [
      {
        title: "Possible delays to transfers",
        date: new Date(now).toISOString(),
        url,
        excerpt: "",
      },
    ],
  };
  const db = localDB(":memory:");
  try {
    const view = await collect(
      db,
      {},
      { now, places: [p], feeds: [f], read: async () => data },
    );
    const row = view.rows[0];
    assert.equal(row.level, -1);
    const [source] = row.sources;
    assert.equal(source.feedUrl, f.url);
    assert.equal(source.checkedAt, new Date(now).toISOString());
    assert.equal(source.updates[0].url, url);
    assert.equal(source.updates[0].title, data.items[0].title);
  } finally {
    db.close();
  }
});

test("Translink's undated route notices stay advisory and do not inherit the channel date", () => {
  const f = feeds.find((s) => s.format === "translink-rss");
  const channel = (item) =>
    "<rss><channel><link>https://translink.com.au/service-updates</link><pubDate>Sun, 13 Dec 2026 09:00:00 GMT</pubDate>" +
    item +
    "</channel></rss>";
  const notice = parseFeed(
    f,
    channel(
      "<item><title>Timetable change</title><link>https://translink.com.au/updates/123</link></item>",
    ),
  );
  assert.equal(notice.indicator, "advisory");
  assert.equal(notice.items.length, 0);
  assert.equal(parseFeed(f, channel("")).indicator, "advisory");
  assert.throws(() =>
    parseFeed(f, channel("<item><title>Unrelated</title></item>")),
  );
});

test("the company lists rank distinct issuers once per market and keep provider status separate from regional forecasts", async () => {
  const { default: directory } = await import(
    "../shared/company-watchlists.json",
    { with: { type: "json" } }
  );
  const { default: services } = await import("../shared/ai-status-feeds.json", {
    with: { type: "json" },
  });
  const issuers = directory.companies;
  assert.equal(new Set(issuers.map((c) => c.id)).size, issuers.length);
  for (const market of Object.keys(directory.sources)) {
    const size = market === "pharma" ? 30 : 100;
    const ranks = issuers
      .flatMap((c) =>
        c.memberships[market] ? [c.memberships[market].rank] : [],
      )
      .sort((a, b) => a - b);
    assert.deepEqual(
      ranks,
      Array.from({ length: size }, (_, i) => i + 1),
    );
  }
  assert.ok(
    issuers.find(
      (c) =>
        c.id === "alphabet-inc" &&
        c.ai.products.includes("Gemini") &&
        c.technology.includes("Google"),
    ),
  );
  assert.equal(places.filter((p) => p.country === "WW").length, issuers.length);
  for (const [id, service] of Object.entries(services)) {
    const matching = feeds.filter((f) => f.url === service.url);
    assert.equal(matching.length, 1);
    assert.ok(matching[0].verified && matching[0].owners.includes("WW:" + id));
  }
  const p = places.find((p) => p.id === "WW:eli-lilly-and-company");
  const source = feeds.find(
    (s) => s.role === "publisher" && s.owners.includes(p.id),
  );
  const now = Date.now();
  const view = snapshot({
    places: [p],
    now,
    checks: [
      {
        source,
        ok: true,
        success: now,
        data: {
          items: [
            {
              title: "Company publishes a statement",
              date: new Date(now).toISOString(),
              url: source.home,
            },
          ],
        },
      },
    ],
  });
  assert.equal(view.rows[0].news.length, 1);
  assert.equal(view.rows[0].level, -4);
});

test("ambiguous watchlist names require company context in news", () => {
  const search = { role: "fallback", countries: ["WW"] };
  for (const [id, good, bad] of [
    [
      "WW:apple-inc",
      "Apple Intelligence expands to more iPhones",
      "Apple harvest begins",
    ],
    [
      "WW:runway",
      "Runway AI releases a new video model",
      "Runway closes for repairs",
    ],
    [
      "WW:perplexity",
      "Perplexity AI updates its search engine",
      "Local residents express perplexity",
    ],
  ]) {
    const place = places.find((p) => p.id === id);
    assert.equal(matches(place, { title: good }, search), true);
    assert.equal(matches(place, { title: bad }, search), false);
  }
});

test("TARGET service notices exclude other ECB publications", () => {
  const source = feeds.find((f) => f.format === "ecb-mid");
  const titles = [
    "T2S is operating normally",
    "TIPS maintenance",
    "Euro exchange rates",
  ];
  const items = titles.map(
    (title, i) =>
      `<item><title>${title}</title><link>https://mid.ecb.europa.eu/rel/${i}.xml</link><pubDate>Mon, 07 Dec 2026 10:00:00 GMT</pubDate></item>`,
  );
  const result = parseFeed(
    source,
    `<rss><channel>${items.join("")}</channel></rss>`,
  );
  assert.deepEqual(
    result.items.map((i) => i.title),
    titles.slice(0, 2),
  );
  assert.equal(result.indicator, undefined);
});

test("all sector operators have one verified official feed with the advertised purpose", async () => {
  const { default: directory } = await import(
    "../shared/company-watchlists.json",
    { with: { type: "json" } }
  );
  const { default: checks } = await import("../shared/feed-verification.json", {
    with: { type: "json" },
  });
  for (const c of directory.companies.filter((c) => c.sectorWatch)) {
    const source = feeds.filter((f) => f.url === c.sectorWatch.url);
    assert.equal(source.length, 1);
    assert.ok(source[0].verified && checks[source[0].url].ok);
    assert.ok(source[0].owners.includes("WW:" + c.id));
    assert.equal(source[0].role, c.sectorWatch.role);
    assert.ok(directory.operatorGroups[c.sectorWatch.group]);
  }
});

test("the status-page review accounts for both lists and deduplicates shared subscriptions", async () => {
  const { default: review } = await import(
    "../shared/status-page-review.json",
    { with: { type: "json" } }
  );
  const { default: verification } = await import(
    "../shared/feed-verification.json",
    { with: { type: "json" } }
  );
  assert.equal(new Set(review.entries.map((r) => r.uid)).size, 66);
  assert.equal(
    review.entries.filter((r) => r.group === "Candidate").length,
    20,
  );
  for (const r of review.entries) {
    const place = places.find((p) => p.uid === r.uid);
    assert.ok(place);
    const service = feeds.filter(
      (f) => f.owners.includes(place.id) && f.role === "service",
    );
    if (r.outcome === "Connected") {
      assert.equal(service.length, 1);
      assert.equal(service[0].url, r.endpoint);
      assert.equal(verification[r.endpoint].ok, true);
    } else {
      assert.equal(service.length, 0);
      assert.ok(r.note);
    }
  }
});
test("published status tables are attributed, and missing or stale fields cannot imply availability", () => {
  const place = places.find((p) => p.uid === "GB:tsb");
  const source = feeds.find(
    (f) => f.owners.includes(place.id) && f.role === "service",
  );
  const data = parseFeed(
    source,
    "<html><body><table><tr><td>Mobile banking</td><td>Temporarily unavailable</td></tr></table></body></html>",
  );
  assert.deepEqual(data.bulletins, [
    { label: "Mobile banking", detail: "Temporarily unavailable" },
  ]);
  assert.throws(() =>
    parseFeed(source, "<html><body>Everything is working</body></html>"),
  );
  const now = Date.now(),
    check = { source, data, success: now, ok: true };
  const view = (ok) =>
    snapshot({ places: [place], checks: [{ ...check, ok }], now }).rows[0];
  assert.equal(view(true).level, -4);
  assert.equal(view(true).sources[0].bulletins.length, 1);
  assert.equal(view(false).sources[0].bulletins, undefined);
});
test("Replicate accepts only its own component and power network adapters fail on unrelated responses", () => {
  const source = feeds.find(
    (f) => f.owners.includes("WW:replicate") && f.role === "service",
  );
  const component = {
    id: "fvgfcmy66tdr",
    name: "Replicate",
    status: "partial_outage",
  };
  assert.equal(
    parseFeed(source, JSON.stringify({ component })).indicator,
    "minor",
  );
  assert.throws(() =>
    parseFeed(
      source,
      JSON.stringify({ component: { ...component, name: "Other product" } }),
    ),
  );
  const power = feeds.find(
    (f) => f.owners.includes("GB:ukpn") && f.role === "service",
  );
  assert.equal(
    parseFeed(power, '{"total_count":0,"results":[]}').indicator,
    "advisory",
  );
  assert.throws(() => parseFeed(power, "{}"));
});

test("Up reports retain the quarter, skip unavailable measures and leave live availability unknown", () => {
  const place = places.find((p) => p.uid === "AU:up-bank");
  const source = feeds.find(
    (s) => s.owners.includes(place.id) && s.role === "service",
  );
  const row = (name, value) =>
    `<div class="up-time__RowContainer"><p class="up-time__RowTitle">${name}</p><div class="up-time__StatsContainer"><div>${value}</div></div></div>`;
  const html = `<div class="up-time__AvailabilityTable"><div class="DesktopTableHead">Service availability % (July, August &amp; September 2026)</div>${row("Card payments", "99.93%")}${row("ATM", "N/A")}</div>`;
  const data = parseFeed(source, html);
  assert.equal(data.bulletins.length, 1);
  assert.match(data.bulletins[0].detail, /September 2026.*99.93%/);
  assert.throws(() => parseFeed(source, html.replace("99.93%", "102%")));
  assert.throws(() =>
    parseFeed(source, html.replace("2026", "unknown period")),
  );
  const now = Date.now();
  const forecast = snapshot({
    places: [place],
    checks: [{ source, ok: true, success: now, data }],
    now,
  }).rows[0];
  assert.equal(forecast.level, -4);
  assert.match(forecast.summary, /historical report/);
});

test("regional Uber newsrooms keep dated Eats headlines and never imply operational status", () => {
  const place = places.find((p) => p.uid === "AU:uber-eats-au");
  const source = feeds.find(
    (s) => s.owners.includes(place.id) && s.format === "uber-newsroom",
  );
  const card = (tag, region) =>
    `<div data-baseweb="block"><span data-baseweb="tag"><span title="${tag}"></span></span><div><a href="https://www.uber.com/${region}/en/newsroom/example/">Published headline</a></div><div>July 1, 2026</div></div>`;
  const html =
    card("Uber Eats", "au") +
    card("Rides", "au") +
    card("Uber Eats", "gb") +
    card("Uber Eats", "au");
  const data = parseFeed(source, html);
  assert.equal(data.items.length, 1);
  assert.equal(data.items[0].date, "2026-07-01");
  assert.throws(() =>
    parseFeed(source, card("Rides", "au") + card("Uber Eats", "gb")),
  );
  const now = Date.UTC(2026, 9, 1);
  const forecast = snapshot({
    places: [place],
    checks: [{ source, ok: true, success: now, data }],
    now,
  }).rows[0];
  assert.equal(forecast.sources[0].announcements.length, 1);
  assert.equal(forecast.use, "unknown");
  assert.ok(forecast.level < 0);
});

test("scoped incident feeds reject unrelated channels and malformed notices", () => {
  const source = feeds.find((s) => s.format === "alibaba-ai-rss");
  const channel = (label) =>
    `<rss version="2.0"><channel><title>${label}</title><link>https://status.alibabacloud.com</link></channel></rss>`;
  assert.deepEqual(
    parseFeed(
      source,
      channel("Aliyun Platform for AI (cn-shanghai) Service Status"),
    ),
    { items: [] },
  );
  assert.throws(() => parseFeed(source, channel("Cloud regions")));
  for (const format of ["asx-notices", "adyen-incidents"])
    assert.throws(() => parseFeed({ format }, "{}"));
});

test("the manual recheck attaches verified updates to their owners and polls the joint newsroom once", async () => {
  const { default: review } = await import(
    "../shared/status-page-review.json",
    { with: { type: "json" } }
  );
  const { default: checks } = await import("../shared/feed-verification.json", {
    with: { type: "json" },
  });
  const rows = review.entries.filter((e) => e.manualRecheck);
  assert.equal(rows.length, 17);
  for (const row of rows.filter((r) => r.outcome !== "Manual page")) {
    const place = places.find((p) => p.uid === row.uid);
    const source = feeds.find(
      (s) => s.url === (row.endpoint || row.publisherEndpoint),
    );
    assert.ok(checks[source.url].ok && source.owners.includes(place.id));
    if (row.outcome === "Announcements") assert.ok(source.announcementsOnly);
  }
  const joint = feeds.filter(
    (s) => s.url === "https://news.virginmediao2.co.uk/feed/",
  );
  assert.equal(joint.length, 1);
  assert.equal(joint[0].owners.length, 2);
});

test("scoped services and historical reports cannot imply nationwide availability", async () => {
  const sms = feeds.find((s) => s.format === "scoped-statuspage");
  const parseSms = (id) =>
    parseFeed(
      sms,
      JSON.stringify({
        page: { id, url: "https://status.sms.optus.com.au" },
        status: { description: "All Systems Operational" },
      }),
    );
  assert.throws(() => parseSms("unrelated"));
  const data = parseSms("q3vx3n2yhxf2");
  const now = Date.now(),
    place = places.find((p) => p.uid === "AU:optus");
  const row = snapshot({
    now,
    places: [place],
    checks: [{ source: sms, data, ok: true, success: now }],
  }).rows[0];
  assert.equal(row.level, -4);
  assert.match(row.sources[0].bulletins[0].label, /SMS/);
  const { readFeed } = await import("../server/feed.mjs");
  const pdf = feeds.find((s) => s.format === "pdf-report");
  const fetcher = (body, type) => async () =>
    new Response(body, {
      headers: {
        "Content-Type": type,
        "Last-Modified": "Tue, 01 Dec 2026 14:00:00 GMT",
      },
    });
  assert.match(
    (await readFeed(pdf, fetcher("%PDF-1.5\n%%EOF", "application/pdf")))
      .bulletins[0].detail,
    /2026-12-01/,
  );
  await assert.rejects(
    readFeed(pdf, fetcher("Temporary maintenance", "text/html")),
  );
  await assert.rejects(
    readFeed(pdf, fetcher("%PDF-1.5\ntruncated", "application/pdf")),
  );
  const meta = feeds.find(
    (s) => s.owners.includes("WW:meta-platforms-inc") && s.role === "service",
  );
  assert.throws(() =>
    parseFeed(
      meta,
      JSON.stringify({
        is_alive: false,
        service_status: "operational",
        model_statuses: [],
      }),
    ),
  );
});

test("only dated major incident posts from Endeavour's own newsroom can appear", () => {
  const src = feeds.find((s) => s.format === "endeavour-news");
  const card = (tag, href) =>
    `<div class="article-card-content"><div class="article-tag">${tag}</div><h4 class="ee-typography--h4">Restoration update</h4><span class="article-date">Published 4 Nov 2026, 06:00 AEDT</span><a href="${href}">Read article</a></div>`;
  const url = "/about-us/newsroom/storm-update";
  const irrelevant =
    card("Company news", url) +
    card("Major incident updates", "https://example.org" + url);
  assert.throws(() => parseFeed(src, irrelevant));
  assert.deepEqual(
    parseFeed(src, irrelevant + card("Major incident updates", url)).items,
    [
      {
        title: "Restoration update",
        url: "https://www.endeavourenergy.com.au" + url,
        date: "2026-11-04",
        excerpt: "",
      },
    ],
  );
});

test("National Rail preserves concurrent linked routes, planned notices and cautious operator summaries", () => {
  const place = places.find((p) => p.uid === "GB:national-rail");
  const source = feeds.find((f) => f.owners.includes(place.id) && f.role === "service");
  const notice = (route, slug) =>
    `<li><p>${route}</p><a href="/disruptions/${slug}/">Read about this disruption</a></li>`;
  const operator = (name, status, notices = "") =>
    `<li><div role="group" aria-label="${status} ${name}"><div><p>${name}</p></div><div><ul>${notices}</ul></div></div></li>`;
  const html = `<main>
    <ul aria-label="Disruptions on these operators">
      ${operator("Test Railway", "Minor incident:", notice("Route A until 11:00", "route-a-20261222") + notice("Route B</p><p>Expected until 12:00", "route-b-20261222") + notice("Route A until 11:00", "route-a-20261222"))}
      ${operator("Other Railway", "Minor incident:", notice("Route A until 11:00", "route-a-20261222"))}
      ${operator("Unlinked Railway", "Minor incident:")}
    </ul>
    <ul aria-label="Good service for all other operators">
      ${Array.from({length: 30}, (_, i) => operator("Rail " + i, "Good service on")).join("")}
      ${operator("Planned Railway", "Good service on", notice("Industrial action on 24, 27 and 31 December", "planned-20261208"))}
    </ul>
  </main>`;
  const data = parseFeed(source, html);
  const linked = data.bulletins.filter((b) => b.url);
  assert.equal(linked.length, 4);
  assert.deepEqual(linked.map((b) => b.detail), [
    "Route A until 11:00", "Route B · Expected until 12:00",
    "Route A until 11:00", "Industrial action on 24, 27 and 31 December",
  ]);
  assert.match(linked[0].url, /route-a-20261222\/$/);
  assert.equal(linked[0].url, linked[2].url);
  assert.notEqual(linked[0].label, linked[2].label);
  assert.match(linked[3].label, /published notice/);
  assert.ok(data.bulletins.some((b) => b.label === "Publisher's operator status · Test Railway" && b.detail === "Minor incident: Test Railway"));
  assert.ok(data.bulletins.some((b) => b.detail.includes("Unlinked Railway")));
  const now = Date.now();
  const view = snapshot({ places: [place], checks: [{ source, data, success: now, ok: true }], now }).rows[0];
  assert.equal(view.level, -4);
  assert.equal(view.confidence, "Official service page");
  assert.deepEqual(view.sources[0].bulletins.filter((b) => b.url), linked);
  const failed = snapshot({ places: [place], checks: [{ source, data, success: now, ok: false }], now }).rows[0];
  assert.equal(failed.sources[0].bulletins, undefined);
  const plannedOnly = parseFeed(source, `<main><ul aria-label="Good service for all other operators">${operator("Planned Railway", "Good service on", notice("Engineering work on 24 December", "planned-20261208") + '<li><p>Untrusted URL</p><a href="https://elsewhere.example/disruptions/fake/">Read</a></li>')}</ul></main>`);
  assert.equal(plannedOnly.bulletins.filter((b) => b.url).length, 1);
  const plannedView = snapshot({ places: [place], checks: [{source, data: plannedOnly, success: now, ok: true}], now }).rows[0];
  assert.equal(plannedView.level, -4);
  assert.equal(plannedView.use, "unknown");
  assert.equal(plannedView.sources[0].bulletins[0].url, "https://www.nationalrail.co.uk/disruptions/planned-20261208/");
  assert.throws(() => parseFeed(source, "<main>Good service</main>"));
});
