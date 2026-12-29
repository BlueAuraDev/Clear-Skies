// Run outside the Worker with Playwright installed. A fresh browser cannot use a saved PWA forecast.

function verify(snapshot, now = Date.now()) {
  const timestamp = Date.parse(snapshot?.at),
    age = now - timestamp;
  if (!Number.isFinite(age) || age < -60000 || age >= 20 * 60000)
    throw Error(
      "Forecast timestamp is invalid or at least 20 minutes old: " +
        snapshot?.at,
    );
  if (
    !Number.isSafeInteger(snapshot.rowCount) ||
    snapshot.rowCount < 1 ||
    snapshot.version !== 3
  )
    throw Error("The forecast has no usable rows.");
  return {
    collected: snapshot.at,
    ageSeconds: Math.floor(age / 1000),
    rows: snapshot.rowCount,
  };
}
const WORKER = "https://clear-skies.letter6coaching.workers.dev";
const PAGES = "https://clear-skies-b24.pages.dev";

async function readForecast(base, fetcher = fetch) {
  const r = await fetcher(new URL("/api/forecast", base), {
    cache: "no-store",
    signal: AbortSignal.timeout(20000),
  });
  if (!r.ok) throw Error("Forecast HTTP " + r.status);
  return forecastSummary(await r.json());
}

function forecastSummary(j) {
  const result = {
    at: j.at,
    version: j.version,
    rowCount: Array.isArray(j.rows) ? j.rows.length : 0,
  };
  verify(result);
  return result;
}

function verifyRendered(snapshot, rendered, now = Date.now()) {
  if (!rendered.at || rendered.at !== rendered.browserAt)
    throw Error("Home does not show a live public forecast.");
  if (rendered.at !== snapshot.at)
    throw Error("Rendered forecast timestamp does not match API: " + rendered.at);
  return verify(snapshot, now);
}

async function checkHost(base, b, fetcher = fetch) {
  // Read the actual endpoint in a separate HTTP client, not through the page
  // or service worker. A fresh browser must also display the same live data.
  let snapshot = await readForecast(base, fetcher);
  const p = await b.newPage({ serviceWorkers: "block" });
  try {
    async function renderedForecast(navigate) {
      // Home can paint a bundled forecast before the network returns. Require
      // the browser's own successful fetch and wait for that snapshot to render.
      const [response, home] = await Promise.all([
        p.waitForResponse(new URL("/api/forecast", base).href, { timeout: 30000 }),
        navigate({ waitUntil: "domcontentloaded", timeout: 30000 }),
      ]);
      if (!home?.ok()) throw Error("Home HTTP " + home?.status());
      if (!response.ok()) throw Error("Browser forecast HTTP " + response.status());
      const browser = forecastSummary(await response.json());
      await p.locator(".weather-home h1#home-title").waitFor({ timeout: 20000 });
      await p.locator(".weather-home a.place-card").first().waitFor({ timeout: 20000 });
      const status = await p
        .getByRole("status")
        .filter({ hasText: "Forecast updated " + browser.at })
        .textContent({ timeout: 20000 });
      const match = status?.match(/^\s*Forecast updated\s+(\S+Z)\s*\./);
      return { browserAt: browser.at, at: match?.[1] };
    }
    let rendered = await renderedForecast((options) => p.goto(base, options));
    // Allow the collection to roll over between the independent checks.
    if (rendered.at !== snapshot.at) {
      snapshot = await readForecast(base, fetcher);
      if (rendered.at !== snapshot.at) {
        rendered = await renderedForecast((options) => p.reload(options));
        snapshot = await readForecast(base, fetcher);
      }
    }
    const result = verifyRendered(snapshot, rendered);
    console.log(
      base,
      "Home rendered live. Forecast",
      result.collected,
      "age",
      result.ageSeconds,
      "seconds;",
      result.rows,
      "rows.",
    );
  } finally {
    await p.close();
  }
}
async function check() {
  const { chromium } = require("playwright");
  const b = await chromium.launch({
    executablePath: process.env.REVIEW_CHROMIUM || undefined,
  });
  try {
    await checkHost(WORKER, b);
    if (process.env.CHECK_PAGES !== "0") await checkHost(PAGES, b);
  } finally {
    await b.close();
  }
}
module.exports = { verify, verifyRendered, readForecast, checkHost };
if (require.main === module)
  check().catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  });
