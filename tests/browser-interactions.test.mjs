import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { chromium } from "playwright";
import monitor from "../scripts/check-production.cjs";
import ukEdition from "../shared/uk-edition.json" with { type: "json" };
import first from "../shared/first-forecast.json" with { type: "json" };
import { api } from "../server/api.mjs";
import { collect } from "../server/collect.mjs";
import { localDB } from "../server/local-db.mjs";
import { adminSources } from "../server/source-checks.mjs";
import feeds from "../shared/feeds.json" with { type: "json" };
import { busyLines, disruptions, forecastRow } from "./tfl-fixture.mjs";

const root = fileURLToPath(new URL("../dist", import.meta.url));
const types = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".webmanifest": "application/manifest+json",
};

async function ensureBuild() {
  try {
    await stat(join(root, "index.html"));
  } catch {
    const built = spawnSync("pnpm", ["build"], { stdio: "inherit" });
    assert.equal(built.status, 0);
  }
}

function serve() {
  const at = new Date().toISOString();
  const server = createServer(async (req, res) => {
    const url = new URL(req.url || "/", "http://127.0.0.1");
    if (url.pathname === "/api/forecast") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ ...first, at }));
      return;
    }
    if (url.pathname.startsWith("/api/")) {
      res.writeHead(200, { "content-type": "application/json" });
      res.end("{}");
      return;
    }
    let file = join(root, url.pathname === "/" ? "index.html" : url.pathname);
    try {
      const body = await readFile(file);
      res.writeHead(200, {
        "content-type": types[extname(file)] || "application/octet-stream",
      });
      res.end(body);
    } catch {
      const body = await readFile(join(root, "index.html"));
      res.writeHead(200, { "content-type": "text/html" });
      res.end(body);
    }
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      resolve({ server, url: "http://127.0.0.1:" + port });
    });
  });
}

test("UK national briefing, London, UK midnight and stale-source guards work through Home", async (t) => {
  await ensureBuild();
  const { server, url } = await serve();
  t.after(() => server.close());
  const browser = await chromium.launch({
    executablePath: process.env.REVIEW_CHROMIUM || undefined,
  });
  t.after(() => browser.close());
  for (const width of [390, 1440]) {
    const page = await browser.newPage({
      viewport: { width, height: 844 },
      serviceWorkers: "block",
    });
    page.setDefaultTimeout(8000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.name));
    let clock = Date.parse(ukEdition.checkedAt);
    let view = { ...first, at: new Date(clock).toISOString() };
    await page.clock.setFixedTime(new Date(clock));
    await page.route("**/api/**", (route) =>
      route.fulfill({
        json: route.request().url() === url + "/api/forecast" ? view : {},
      }),
    );
    await page.goto(url);
    const section = page.getByRole("region", { name: "UK daily briefing" });
    const previews = section.locator(":scope > .uk-story");
    await previews.first().waitFor();
    assert.ok((await previews.count()) > 0 && (await previews.count()) <= 5);
    assert.equal(
      await page.locator(".brief-main > .uk-daily:first-child").count(),
      1,
    );
    await page.getByRole("heading", { name: "What matters today" }).waitFor();
    await page.locator(".brief-saved .weather-affect").waitFor();
    const visible = await section.innerText();
    assert.doesNotMatch(visible, /all clear|right now|United Cup/i);
    if (ukEdition.day === "2027-01-02") {
      assert.equal(await previews.count(), 4);
      assert.match(visible, /Independent news/);
      assert.match(visible, /UK fuel price impact remains uncertain/);
      assert.match(visible, /18:00 GMT on 2 January to noon on 3 January/);
      assert.match(visible, /200 metres/);
      assert.doesNotMatch(visible,/what to (do|watch)|check (your|the)|allow extra time|journey planner|compare your|watch local/i);
      assert.equal(await previews.locator(".uk-step").count(),1);
      assert.equal(await section.locator('[data-topic="world"] .uk-step,[data-topic="weather"] .uk-step').count(),0);
      assert.match(visible, /yellow warning/);
      assert.doesNotMatch(visible, /Bassetlaw|Honours/);
      const money = previews.first();
      const copy = await money.innerText();
      assert.match(copy, /£2,166.*annual/);
      assert.match(copy,/Bills vary with usage/);
      assert.match(copy,/Fixed rates stay the same until the deal ends/);
      assert.match(copy,/Direct Debit payers usually receive it automatically/);
      assert.equal(await money.locator(".uk-step").count(),0);
      assert.match(copy, /£100 energy payment in England/);
      assert.match(copy, /bands A–D on 4 January/);
      assert.match(copy, /Councils set payment dates/);
      assert.equal(await money.locator("a").count(), 2);
      const bounds = await money.locator(".uk-fact").last().boundingBox();
      const nav = await page.locator(".mobile-tabs").boundingBox();
      assert.ok(
        bounds.y + bounds.height <= (nav?.y ?? 844),
        "Both household findings above navigation",
      );
    }
    const more = section.locator(".uk-extra > summary");
    if (await more.count()) await more.click();
    for (const summary of await section.locator(".uk-citations summary").all())
      await summary.click();
    const text = await section.innerText();
    for (const item of ukEdition.stories) {
      assert.ok(text.includes(item.headline));
      assert.ok(text.includes(item.scope));
      assert.ok(text.includes(item.date));
      const link = section.locator('a[href="' + item.url + '"]');
      assert.equal(await link.count(), 1);
      assert.equal(await link.isVisible(), true);
      assert.ok((await link.innerText()).includes(item.publisher));
      assert.equal(
        await link.locator("..").locator("time").getAttribute("datetime"),
        ukEdition.checkedAt,
      );
    }
    if (ukEdition.day === "2027-01-02") {
      assert.match(text, /10:29 GMT/);
      assert.match(text,/Replacement service 27 Dec 2026/);
      assert.equal(await section.locator('a[href^="https://tfl.gov.uk/overground/stop/"]').count(),1);
      const local = await section.locator('[data-topic="scams"]').innerText();
      assert.match(local, /Bassetlaw/);
      assert.match(local, /On 3 December/);
      assert.match(local, /Do not enter bank details/);
    }
    await page
      .getByRole("combobox", { name: "Region", exact: true })
      .selectOption("LON");
    if (ukEdition.day === "2027-01-02") {
      assert.equal(await previews.count(), 3);
      assert.match(await previews.first().innerText(), /Stratford and Romford/);
      assert.doesNotMatch(
        await section.textContent(),
        /Bassetlaw|snow and ice|yellow warning/i,
      );
      assert.match(await previews.first().innerText(),/2–3 January/);
      assert.match(await previews.first().innerText(),/bus C runs between Stratford City Bus Station and Romford via Ilford/);
      const action = await previews.first().locator(".uk-step").boundingBox();
      const nav = await page.locator(".mobile-tabs").boundingBox();
      assert.ok(action.y + action.height <= (nav?.y ?? 844));
    }
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await page.evaluate(
      () => (document.documentElement.style.fontSize = "150%"),
    );
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await page.evaluate(() => (document.documentElement.style.fontSize = ""));
    await page.reload();
    await section.waitFor();
    const jump = section.locator(".uk-jump");
    if (await jump.count()) {
      await jump.focus();
      await page.keyboard.press("Enter");
      assert.ok(
        await page.locator("#uk-personal:focus,.brief-saved h2:focus").count(),
      );
    }
    assert.equal(
      await page
        .getByRole("combobox", { name: "Region", exact: true })
        .inputValue(),
      "LON",
    );
    for (const country of ["Australia", "South Africa", "United Kingdom"]) {
      await page.getByRole("button", { name: country, exact: true }).click();
      assert.equal(await section.count(), country === "United Kingdom" ? 1 : 0);
      await page.getByLabel("Ask about a service").waitFor();
      assert.ok((await page.locator(".brief-saved a").count()) > 0);
    }
    // An open page must drop expired items at the UK day boundary in summer.
    clock = Date.parse("2028-06-10T22:59:55.000Z");
    const at = new Date(clock).toISOString();
    const source = {
      name: "HMRC updates",
      checkedAt: at,
      attemptedAt: at,
      role: "publisher",
      kind: "company",
      url: "https://www.gov.uk/government/organisations/hm-revenue-customs",
      readState: "read",
      ok: true,
    };
    const update = {
      topic: "scams",
      name: source.name,
      providerId: "GB:hmrc",
      headline: "Example tax refund scam warning",
      department: "HMRC",
      checkedAt: at,
      updated: at,
      url: "https://www.gov.uk/government/news/example-alert",
    };
    view = {
      ...first,
      at,
      ukNotices: [update, update],
      rows: first.rows.map((r) =>
        r.id === "GB:hmrc"
          ? { ...r, sources: [source] }
          : { ...r, sources: [] },
      ),
    };
    await page.clock.install({ time: new Date(clock) });
    await page.reload();
    await section.getByText(update.headline).waitFor();
    assert.equal(await previews.count(), 1);
    assert.equal(await previews.locator(".uk-step, .uk-fact").count(), 0);
    await page.clock.fastForward(6000);
    await section.getByText(/No fresh national items/).waitFor();
    assert.equal(await previews.count(), 0);
    assert.equal(await section.locator("a").count(), 0);
    view = { ...view, at: new Date(clock - 25 * 60000).toISOString() };
    await page.reload();
    await page
      .locator('.weather-home .forecast-delay time[datetime="' + view.at + '"]')
      .waitFor();
    assert.equal(await section.count(), 0);
    assert.deepEqual(errors, []);
    await page.close();
  }
});

test("production monitor recognizes the built Home and its live forecast", async () => {
  await ensureBuild();
  const { server, url } = await serve();
  try {
    const browser = await chromium.launch({ executablePath: process.env.REVIEW_CHROMIUM || undefined });
    try {
      await monitor.checkHost(url, browser);
    } finally {
      await browser.close();
    }
  } finally {
    server.close();
  }
});

test("Home keeps unknown services neutral and scopes current CFS district ratings to Australia", async (t) => {
  await ensureBuild();
  const { server, url } = await serve();
  t.after(() => server.close());
  const browser = await chromium.launch({ executablePath: process.env.REVIEW_CHROMIUM || undefined });
  t.after(() => browser.close());
  const at = "2026-12-29T07:10:00.000Z";
  const source = {
    name: "SA CFS fire danger and total fire ban schedule", kind: "company", role: "service",
    url: "https://cfs.sa.gov.au/warnings-restrictions/restrictions/total-fire-bans-ratings/",
    feedUrl: "https://data.eso.sa.gov.au/prod/cfs/criimson/fireDangerRating.xml",
    ok: true, checkedAt: at, pageRead: true, indicator: "advisory", freshForMinutes: 20,
    attribution: "Government of South Australia · Synthetic fixture",
    bulletins: [{ label: "Mid North", detail: "Cached district bulletin" }],
    cfsSchedule: {
      localDate: "2026-12-29", localExpiryDate: "2026-12-30", issuedAt: at,
      expiresAt: "2026-12-29T13:30:00Z",
      districts: [{ name: "Mid North", rating: "Extreme", ban: true }],
    },
  };
  const rows = first.rows.map((r) => r.id === "AU:sa-cfs"
    ? { ...r, level: -3, source: source.name, sources: [source], checkedAt: at }
    : { ...r, level: -1, sources: [], partial: true });
  for (const width of [390, 1440]) {
    const page = await browser.newPage({ viewport: { width, height: 844 }, serviceWorkers: "block" });
    page.setDefaultTimeout(6000);
    await page.clock.setFixedTime(new Date(at));
    let collected = at;
    await page.route("**/api/forecast", (route) => route.fulfill({ json: { ...first, at: collected, rows } }));
    await page.goto(url);
    await page.getByRole("status").filter({ hasText: at }).waitFor();
    const schedule = page.locator(".district-schedule");
    assert.equal(await schedule.count(), 0);
    await page.getByRole("button", { name: "Australia", exact: true }).click();
    await schedule.waitFor();
    assert.match(await page.locator(".weather-affect").innerText(), /can’t confirm/);
    assert.ok(await page.locator(".place-card.unconfirmed").count() > 0);
    assert.equal(await page.locator(".place-card.level-0").count(), 0);
    assert.match(await schedule.innerText(), /2026-12-29.*1 Extreme/);
    assert.equal(await schedule.locator("a").getAttribute("href"), source.url);
    await schedule.locator("summary").click();
    await schedule.getByText("Mid North · Extreme fire danger · Total Fire Ban").waitFor();
    await schedule.getByText(source.attribution).waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.getByRole("button", { name: "South Africa", exact: true }).click();
    assert.equal(await schedule.count(), 0);
    await page.getByRole("button", { name: "Australia", exact: true }).click();
    await schedule.waitFor();
    await page.goto(url + "/#place/AU:sa-cfs");
    const detail = page.locator("dialog[open]");
    await detail.getByText("Mid North · Extreme fire danger · Total Fire Ban").waitFor();
    // A new aggregate can still contain a source that has aged out in the browser.
    collected = "2026-12-29T07:30:00.000Z";
    await page.clock.setFixedTime(new Date("2026-12-29T07:31:00Z"));
    await page.reload();
    await page.getByRole("status").filter({ hasText: collected }).waitFor();
    await detail.getByText(/Check CFS directly for current district ratings/).waitFor();
    assert.doesNotMatch(await detail.innerText(), /Mid North|Cached district bulletin/);
    assert.ok(await detail.locator('a[href="' + source.url + '"]').count());
    assert.equal(await schedule.count(), 0);
    await page.close();
  }
});

test("Home expires at 20 minutes, retaining only dated evidence and recovering on a fresh collection", async (t) => {
  await ensureBuild();
  const { server, url } = await serve();
  t.after(() => server.close());
  const browser = await chromium.launch({ executablePath: process.env.REVIEW_CHROMIUM || undefined });
  t.after(() => browser.close());
  const at = "2026-12-31T01:00:26.752Z";
  const time = (seconds) => new Date(Date.parse(at) + seconds * 1000);
  const rows = first.rows.map((row) => {
    if (!["GB:tfl", "hsbc", "amazon"].includes(row.id))
      return { ...row, level: -1, partial: true, sources: [], checkedAt: time(-1800).toISOString() };
    const clear = row.id === "hsbc";
    const source = {
      name: row.id === "GB:tfl" ? "TfL" : "Service status",
      url: "https://example.test/status", kind: "status", role: "service",
      indicator: clear ? "none" : "major", checkedAt: at, ok: true,
      freshForMinutes: row.id === "amazon" ? 10 : 40,
    };
    return { ...row, checkedAt: at, level: clear ? 0 : 2, partial: false, reviewPending: false,
      source: source.name, sources: [source], evidence: source.url, summary: "Fixture report" };
  });
  for (const width of [390, 1440]) {
    const page = await browser.newPage({ viewport: { width, height: 844 }, serviceWorkers: "block" });
    page.setDefaultTimeout(6500);
    await page.clock.install({ time: time(1180) });
    await page.clock.pauseAt(time(1199));
    let snapshot = at;
    await page.route("**/api/forecast", route => snapshot
      ? route.fulfill({ json: { ...first, at: snapshot, rows } })
      : route.fulfill({ status: 503, body: "" }));
    const home = page.locator(".weather-home");
    const delay = home.locator(".forecast-delay");
    const tfl = home.locator('[data-place="GB:tfl"]');
    const bank = home.locator('[data-place="hsbc"]');
    const expired = home.locator('[data-place="amazon"]');
    const live = page.getByRole("status").filter({ hasText: "Forecast updated" });
    await page.goto(url);
    await live.waitFor();
    assert.equal(await delay.count(), 0);
    assert.match(await bank.getAttribute("class"), /level-0/);
    assert.match(await expired.getAttribute("class"), /unconfirmed/);
    await page.clock.fastForward(1000);
    await delay.waitFor();
    assert.equal(await live.count(), 0);
    assert.equal(await delay.locator("time").getAttribute("datetime"), at);
    assert.equal(await home.locator(".weather-summary,.weather-affect,.ask-line,.level-0").count(), 0);
    assert.match(await tfl.innerText(), /Service change reported/);
    assert.equal(await tfl.locator("time").getAttribute("datetime"), at);
    assert.doesNotMatch(await expired.innerText(), /Service change reported/);
    await tfl.click();
    const detail = page.locator("dialog[open]");
    await detail.locator(".forecast-delay").waitFor();
    assert.doesNotMatch(await detail.innerText(), /Your details are not thought|Current report evidence|Nothing urgent/);
    assert.ok(await detail.locator('a[href="https://example.test/status"]').count());
    await page.getByRole("button", { name: /Back to forecast/ }).click();
    // Independent cold loads of successful but late HTTP responses.
    await page.clock.fastForward(width === 390 ? 45000 : 72000);
    await page.reload();
    await delay.locator('time[datetime="' + at + '"]').waitFor();
    assert.doesNotMatch(await home.innerText(), /London buses|Your details are not thought|right now/);
    await page.getByRole("button", { name: "Australia", exact: true }).click();
    assert.equal(await home.locator("a.place-card.unconfirmed").count(), 7);
    assert.match(await delay.innerText(), /Forecast out of date/);
    assert.doesNotMatch(await home.innerText(), /are clear|Nothing on your list|right now/);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.getByRole("button", { name: "United Kingdom", exact: true }).click();
    snapshot = time(1240).toISOString();
    await page.clock.fastForward(60000);
    await live.filter({ hasText: snapshot }).waitFor();
    assert.equal(await delay.count(), 0);
    assert.match(await bank.getAttribute("class"), /level-0/);
    assert.match(await expired.getAttribute("class"), /unconfirmed/);
    snapshot = null;
    await page.clock.fastForward(60000);
    await delay.waitFor();
    assert.equal(await live.count(), 0);
    assert.equal(await home.locator(".level-0").count(), 0);
    await page.close();
  }
});

test("home cards, country toggles, filters and detail work with mouse and a phone-sized tap", async () => {
  await ensureBuild();
  const { server, url } = await serve();
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.REVIEW_CHROMIUM || undefined,
  });
  try {
    for (const viewport of [
      { width: 390, height: 844 },
      { width: 1280, height: 800 },
    ]) {
      const context = await browser.newContext({ viewport });
      const page = await context.newPage();
      await page.goto(url);
      await page.getByRole("heading", { name: "Your places" }).waitFor();
      await page.getByRole("heading", {name:"What matters today"}).waitFor();
      const card = page.locator("a.place-card").first();
      await card.waitFor();
      await card.click();
      await page.getByRole("heading", { name: "Can I use it today?" }).waitFor();
      await page.getByRole("heading", { name: "Do I need to do anything?" }).waitFor();
      await page.getByRole("button", { name: /Back to forecast/ }).click();
      await page.getByRole("heading", { name: "Your places" }).waitFor();
      await page.getByRole("button", { name: "South Africa" }).click();
      await page.getByText("Cape Town trip").waitFor();
      await page.getByRole("button", { name: "Australia" }).click();
      await page.locator("a.place-card").filter({ hasText: "Australia weather warnings" }).waitFor();
      await page.getByRole("button", { name: "United Kingdom" }).click();
      await page.getByRole("button", { name: "BBC daylight" }).click();
      assert.equal(await page.locator("html").getAttribute("data-theme"), "bbc");
      await page.getByRole("button", { name: "Open sky" }).click();
      await page.getByRole("button", { name: "Ask: can I do my food shop online today?" }).click();
      await page.locator(".ask-answer").waitFor();
      await page.locator('a[href="#places"]:visible').first().click();
      // The hash changes before React replaces Home's briefing search.
      // Exercise the directory field only after Browse has actually opened.
      await page.getByRole("heading", {name:"Browse", exact:true}).waitFor();
      const directorySearch = page.getByRole("searchbox", {name:"Find a place"});
      await directorySearch.fill("HSBC");
      await page.waitForURL("**/#places?q=HSBC");
      assert.equal(await directorySearch.inputValue(), "HSBC");
      await page.getByRole("link", { name: /HSBC/ }).first().waitFor();
      await context.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
});

test("TfL Home and details show named lines, planned work and limits on mobile and desktop", async (t) => {
  await ensureBuild();
  const { server, url } = await serve();
  t.after(() => server.close());
  const browser = await chromium.launch({ executablePath: process.env.REVIEW_CHROMIUM || undefined });
  t.after(() => browser.close());
  const now = Date.now(), at = new Date(now).toISOString();
  const tfl = forecastRow(busyLines(now), now);
  const rows = first.rows.map(r => r.id === tfl.id ? tfl : r);
  for (const width of [390, 1440]) {
    const page = await browser.newPage({ viewport: { width, height: 844 }, serviceWorkers: "block" });
    page.setDefaultTimeout(8000);
    await page.route("**/api/forecast", route => route.fulfill({ json: { ...first, at, rows } }));
    await page.goto(url);
    await page.getByRole("status").filter({ hasText: at }).waitFor();
    const card = page.locator('.place-card[data-place="GB:tfl"]');
    const copy = await card.innerText();
    assert.match(copy, /TfL rail and trams/);
    const personal = await card.locator("..").innerText();
    assert.doesNotMatch(personal,/compare your stops|journey planner/i);
    assert.match(personal,/excludes buses and individual journeys/);
    assert.match(copy, /Central · Minor Delays/);
    assert.match(copy, /Suffragette · Part Closure \(planned work\)/);
    assert.match(copy, /2 more changes/);
    assert.doesNotMatch(copy, /Waterloo & City/);
    assert.doesNotMatch(copy, /London buses and TfL|customer details|isn't working properly/);
    await card.click();
    const detail = page.locator("dialog[open]");
    const text = await detail.innerText();
    assert.match(text, /Tube, DLR, London Overground, Elizabeth line and trams/);
    assert.match(text, /Bus routes and individual journeys are not checked/);
    assert.match(text, /Central · Minor Delays/);
    assert.match(text, /Powered by TfL Data/);
    const changes = detail.getByRole("region", { name: "TfL line changes" });
    assert.equal(await changes.getByRole("listitem").count(), 8);
    assert.match(await changes.innerText(), /Waterloo & City · Severe Delays/);
    assert.ok(await detail.locator('a[href^="https:\/\/tfl.gov.uk\/tube-dlr-overground\/status"]').count());
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.clock.setFixedTime(new Date(now + 120000));
    await page.reload();
    await page.getByRole("status").filter({ hasText: at }).waitFor();
    await detail.waitFor();
    assert.equal(await changes.count(), 0);
    assert.doesNotMatch(await detail.locator(".detail-lead").innerText(), /Severe Delays|Minor Delays/);
    await page.close();
  }
});

test("Daily brief limits headlines, keeps questions local and remembers separate regions at narrow and wide widths", async (t) => {
  await ensureBuild();
  const {server,url}=await serve();
  t.after(()=>server.close());
  const browser=await chromium.launch({executablePath:process.env.REVIEW_CHROMIUM || undefined});
  t.after(()=>browser.close());
  const at=new Date().toISOString();
  const rows=first.rows.map(row=>{
    const base={...row,level:-1,partial:true,sources:[],checkedAt:null};
    if(row.id==="hsbc")return {...base,level:-4,source:"Bank notices",checkedAt:at,sources:[
      {name:"Bank notices",kind:"company",role:"service",ok:true,checkedAt:at,pageRead:true,
        url:"https://www.hsbc.co.uk/service-status/",bulletins:[{label:"Mobile banking",detail:"Intermittent sign-in"}]}]};
    if(!["GB:talktalk","amazon","marks-spencer","GB:deliveroo"].includes(row.id))return base;
    return {...base,level:2,partial:false,summary:"Update for "+row.id,action:"Check the affected feature.",
      source:"Status",checkedAt:at,sources:[{name:"Status",url:"https://example.test/"+row.id,
        checkedAt:at,ok:true,kind:"status",role:"service",indicator:"major"}]};
  });
  for (const width of [320,390,1440]) {
    const page=await browser.newPage({viewport:{width,height:844},serviceWorkers:"block"});
    page.setDefaultTimeout(7500);
    const outbound=[];
    page.on("request",r=>outbound.push(r.url()+" "+(r.postData()||"")));
    await page.route("**/api/forecast",route=>route.fulfill({json:{...first,at,rows}}));
    await page.goto(url);
    await page.getByRole("status").filter({hasText:at}).waitFor();
    const home=page.locator(".weather-home");
    const region=home.getByRole("combobox",{name:"Region",exact:true});
    const switchTo=name=>home.getByRole("button",{name,exact:true}).click();
    await region.selectOption("LON");
    const before=await page.evaluate(()=>localStorage.getItem("clear-skies.pinned"));
    assert.equal(await home.locator(".brief-main > .brief-headlines:first-child").count(),1);
    assert.equal(await home.locator(".brief-headlines + .uk-daily").count(),1);
    assert.equal(await home.locator(".brief-item:visible").count(),3);
    await home.locator(".brief-headlines summary").click();
    assert.equal(await home.locator(".brief-item:visible").count(),4);
    assert.doesNotMatch(await home.locator(".brief-headlines").innerText(),/Check the affected feature/);
    const input=home.getByRole("searchbox");
    await input.fill("Is HSBC mobile banking working? LOCALONLY42");
    await input.press("Enter");
    const result=home.locator(".ask-answer");
    assert.match(await result.innerText(),/Intermittent sign-in/);
    assert.equal(await result.locator("time").getAttribute("datetime"),at);
    assert.equal(await result.locator("a").first().getAttribute("href"),"https://www.hsbc.co.uk/service-status/");
    await switchTo("Australia");
    assert.equal(await result.count(),0);
    await region.selectOption("QLD");
    assert.match(await home.locator(".weather-affect").innerText(),/can’t confirm/);
    assert.equal(await home.locator(".brief-item").count(),0);
    await switchTo("South Africa");
    await region.selectOption("WCCT");
    await page.reload();
    await page.getByRole("status").filter({hasText:at}).waitFor();
    assert.equal(await region.inputValue(),"WCCT");
    await switchTo("Australia");
    assert.equal(await region.inputValue(),"QLD");
    await switchTo("United Kingdom");
    assert.equal(await region.inputValue(),"LON");
    assert.equal(await page.evaluate(()=>localStorage.getItem("clear-skies.pinned")),before);
    assert.equal(outbound.some(s=>s.includes("LOCALONLY42")),false);
    assert.equal(await page.evaluate(()=>JSON.stringify(localStorage).includes("LOCALONLY42")),false);
    for (const size of [100,150,200]) {
      await page.evaluate(size=>document.documentElement.style.fontSize=size+"%",size);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),"overflow at "+width+" / "+size);
      await input.focus();
      await page.keyboard.press("Tab");
      await page.waitForTimeout(180);
      assert.ok(await page.evaluate(()=>{
        const b=document.activeElement.getBoundingClientRect();
        const nav=document.querySelector(".mobile-tabs")?.getBoundingClientRect();
        return document.activeElement.textContent==="Search" && b.top>=0 && b.bottom<=(nav?.height ? nav.top : innerHeight)+1;
      }),"search focus at "+width+" / "+size);
    }
    await page.close();
  }
});

test("Provider admin checks a single verified source with one explicit pause override and refreshes published results", async (t) => {
  await ensureBuild();
  const {server,url} = await serve();
  t.after(()=>server.close());
  const browser = await chromium.launch({executablePath:process.env.REVIEW_CHROMIUM || undefined});
  t.after(()=>browser.close());
  for(const width of [390,1440]){
    const page=await browser.newPage({viewport:{width,height:844},serviceWorkers:"block"});
    page.setDefaultTimeout(8000);
    const posts=[], errors=[];
    const source={id:"tfl-service",name:"Transport for London service feed",owners:["GB:tfl"],role:"service"};
    let reads=0, lists=0;
    page.on("pageerror",err=>errors.push(err.name));
    page.on("request",r=>{if(r.url()===url+"/api/forecast")reads++});
    await page.route("**/api/admin/**",async route=>{
      const request=route.request(),path=new URL(request.url()).pathname;
      if(request.headers().authorization!=="Bearer local-fixture")
        return route.fulfill({status:401,json:{}});
      if(path==="/api/admin/provider-requests")
        return route.fulfill({json:{requests:[],more:false}});
      if(path==="/api/admin/sources"){
        lists++;
        return route.fulfill({json:{sources:[source]}});
      }
      if(path!=="/api/admin/sources/check")return route.abort();
      posts.push([request.method(),request.postDataJSON()]);
      const attempt=posts.length;
      const result={sourceId:source.id,at:"2027-01-02T10:00:00.000Z",
        ...[{}, {outcome:"refused",category:"publisherPaused",retryAt:"2027-01-02T11:00:00.000Z"},
          {outcome:"read",category:null,overrideUsed:true},{outcome:"unavailable",category:"parseOrShape"}][attempt]};
      return route.fulfill({status:attempt===1?409:200,json:{results:[result],published:attempt!==1}});
    });
    await page.goto(url);
    const button=page.getByRole("button",{name:"Check now",exact:true});
    assert.equal(await button.count(),0);
    await page.getByRole("link",{name:"Provider admin",exact:true}).click();
    await page.getByLabel("Admin key").waitFor();
    assert.equal(await button.count(),0);
    assert.equal(lists,0);
    await page.getByLabel("Admin key").fill("local-fixture");
    await page.getByRole("button",{name:"Open review queue"}).click();
    await page.getByRole("searchbox",{name:/Find a provider/}).fill("TfL");
    await page.getByRole("button",{name:/TfL rail and trams/}).click();
    const report=page.getByRole("article",{name:source.name});
    const before=reads;
    await button.click();
    await report.getByText("Refused",{exact:true}).waitFor();
    assert.equal(reads,before);
    assert.match(await report.innerText(),/publisherPaused/);
    await report.getByRole("checkbox",{name:/Override this publisher pause/}).check();
    const refresh=page.waitForResponse(url+"/api/forecast");
    await report.getByRole("button",{name:"Check now with override"}).click();
    await refresh;
    await report.getByText("Read",{exact:true}).waitFor();
    assert.match(await report.innerText(),/override recorded/);
    assert.equal(await report.locator('[role=status] time').getAttribute("datetime"),"2027-01-02T10:00:00.000Z");
    assert.equal(await report.getByRole("checkbox").count(),0);
    await button.click();
    await report.getByText("Unavailable",{exact:true}).waitFor();
    assert.match(await report.innerText(),/parseOrShape/);
    assert.deepEqual(posts,[["POST",{sourceId:source.id}],["POST",{sourceId:source.id,override:true}],["POST",{sourceId:source.id}]]);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    assert.equal(await page.evaluate(()=>JSON.stringify(localStorage).includes("local-fixture")),false);
    await page.getByRole("button",{name:"Sign out"}).click();
    await page.getByLabel("Admin key").waitFor();
    assert.equal(await button.count(),0);
    assert.deepEqual(errors,[]);
    await page.close();
  }
});

test("Check now keeps stale Home guarded until the scheduled batch recovers", async (t) => {
  await ensureBuild();
  const { server, url } = await serve();
  t.after(() => server.close());
  const browser = await chromium.launch({ executablePath: process.env.REVIEW_CHROMIUM || undefined });
  t.after(() => browser.close());
  const env = { CLEAR_SKIES_ADMIN_TOKEN: "local-fixture" };
  const registry = feeds.filter(s => ["tfl-service", "monzo-service"].includes(s.id));
  for (const width of [390, 1440]) {
    const db = localDB(":memory:");
    t.after(() => db.close());
    const now = Date.now(), old = now - 25 * 60000;
    const batch = (time) => collect(db, env, {
      feeds: registry, now: time, scheduledTime: time,
      read: async () => ({ items: [], indicator: "none" }),
    });
    const prior = await batch(old);
    const page = await browser.newPage({ viewport: { width, height: 844 }, serviceWorkers: "block" });
    page.setDefaultTimeout(8000);
    // Exercise the Worker API and real SQLite snapshots, mocking the publisher only.
    await page.route("**/api/**", async route => {
      const req = route.request();
      const local = new Request(req.url(), {
        method: req.method(), headers: req.headers(), body: req.postData(),
      });
      const path = new URL(local.url).pathname;
      if (!["/api/forecast", "/api/admin/provider-requests", "/api/admin/sources", "/api/admin/sources/check"].includes(path))
        return route.abort();
      const res = path === "/api/admin/sources/check"
        ? await adminSources(local, db, env, {
            now, feeds: registry, fetcher: async () => Response.json(disruptions()),
          })
        : await api(local, db, env);
      await route.fulfill({status: res.status, json: await res.json()});
    });
    const home = page.locator(".weather-home");
    const delay = home.locator('.forecast-delay time[datetime="' + prior.at + '"]');
    const card = home.locator('a.place-card[data-place="GB:tfl"]');
    const live = page.getByRole("status").filter({ hasText: "Forecast updated" });
    await page.goto(url);
    await delay.waitFor();
    await page.getByRole("link", {name:"Provider admin",exact:true}).click();
    await page.getByLabel("Admin key").fill(env.CLEAR_SKIES_ADMIN_TOKEN);
    await page.getByRole("button", {name:"Open review queue"}).click();
    await page.getByRole("searchbox", {name:/Find a provider/}).fill("tfl-service");
    const refresh = page.waitForResponse(url + "/api/forecast");
    await page.getByRole("button", {name:"Check now",exact:true}).click();
    await page.getByText("Read", {exact:true}).waitFor();
    const updated = await (await refresh).json();
    assert.equal(updated.at, prior.at);
    await page.goBack();
    await delay.waitFor();
    await card.locator('time[datetime="' + new Date(now).toISOString() + '"]').waitFor();
    assert.match(await card.innerText(), /Service change reported/);
    assert.equal(await live.count(), 0);
    assert.equal(await home.locator(".level-0, .weather-summary").count(), 0);
    await page.reload();
    await delay.waitFor();
    assert.equal(await live.count(), 0);
    const recovered = await batch(Date.now());
    await page.reload();
    await live.filter({hasText:recovered.at}).waitFor();
    assert.equal(await home.locator(".forecast-delay").count(), 0);
    assert.match(await card.innerText(), /Central · Minor Delays/);
    await page.close();
  }
});

test("E.ON Next search works across Home, setup, My places and Browse and preserves one UK pin", async (t) => {
  await ensureBuild();
  const {server,url}=await serve();
  t.after(()=>server.close());
  const browser=await chromium.launch({executablePath:process.env.REVIEW_CHROMIUM || undefined});
  t.after(()=>browser.close());
  for (const width of [390,1440]) {
    const page=await browser.newPage({viewport:{width,height:844},serviceWorkers:"block"});
    page.setDefaultTimeout(6500);
    const aliases=["eon","E.ON","EON Next","E.ON Next"];
    const edit=page.getByRole("button",{name:"Edit your places",exact:true});
    const add=page.getByLabel("Find a place to add");
    const results=page.locator(".watch-edit li").filter({hasText:"E.ON Next"});
    const pins=()=>page.evaluate(()=>JSON.parse(localStorage.getItem("clear-skies.pinned")||"[]"));
    await page.goto(url);
    await edit.click();
    for(const term of aliases){
      await add.fill(term);
      assert.equal(await results.count(),1);
    }
    await add.fill("...");
    assert.equal(await page.locator(".watch-edit li").count(),0);
    await add.fill("eon");
    await results.getByRole("button",{name:"Add"}).click();
    await results.getByText(/Already saved/).waitFor();
    await page.getByRole("button",{name:"Done editing"}).click();
    await page.reload();
    await edit.click();
    await add.fill("EON Next");
    assert.equal(await results.count(),1);
    await results.getByRole("button",{name:"Remove"}).click();
    await page.goto(url+"#providers");
    const setup=page.getByPlaceholder("Search by provider name");
    const checkbox=page.locator(".guided-setup").getByRole("checkbox",{name:/E\.ON Next/});
    const search=page.getByPlaceholder("Provider name",{exact:true});
    for(const term of aliases){
      await setup.fill(term);
      assert.equal(await checkbox.count(),1);
      await search.fill(term);
      assert.equal(await page.locator('.places-page a[href="#place/GB:eon-next"]').count(),1);
    }
    await checkbox.check();
    await page.getByRole("button",{name:"Save setup and selected places"}).click();
    await page.reload();
    await setup.fill("eon");
    assert.equal(await checkbox.isChecked(),true);
    assert.equal(await checkbox.isDisabled(),true);
    assert.match(await page.locator(".guided-setup li").filter({hasText:"E.ON Next"}).first().innerText(),/news/i);
    const saved=await pins();
    assert.equal(saved.filter(id=>id==="GB:eon-next").length,1);
    await page.goto(url+"#places");
    const browse=page.getByPlaceholder("Name, product or ticker");
    for(const term of aliases){
      await browse.fill(term);
      assert.equal(await page.locator('.browse-page [data-place="GB:eon-next"]').count(),1);
    }
    await browse.fill("Sainsburys");
    assert.equal(await page.locator('.browse-page [data-place="sainsburys"]').count(),1);
    await browse.fill("M&S");
    assert.equal(await page.locator('.browse-page [data-place="marks-spencer"]').count(),1);
    await browse.fill("...");
    assert.equal(await page.locator('.browse-page [data-place="GB:eon-next"]').count(),0);
    await page.goto(url);
    for(const country of ["Australia","South Africa","United Kingdom"]){
      await page.getByRole("button",{name:country,exact:true}).click();
      await edit.click();
      await add.fill("eon");
      assert.equal(await results.count(),country==="United Kingdom"?1:0);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    }
    assert.deepEqual(await pins(),saved);
    await page.close();
  }
});
