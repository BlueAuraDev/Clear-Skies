import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { chromium } from "playwright";
import monitor from "../scripts/check-production.cjs";
import first from "../shared/first-forecast.json" with { type: "json" };
import { busyLines, forecastRow } from "./tfl-fixture.mjs";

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
      await page.getByText("Is anything affecting you right now?").waitFor();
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
      await page.getByRole("searchbox").fill("HSBC");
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
