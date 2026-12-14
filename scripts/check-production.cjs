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
async function check() {
  const base = "https://clear-skies.letter6coaching.workers.dev";
  const { chromium } = require("playwright");
  const b = await chromium.launch({
    executablePath: process.env.REVIEW_CHROMIUM || undefined,
  });
  try {
    const p = await b.newPage({ serviceWorkers: "block" });
    const home = await p.goto(base, {
      waitUntil: "domcontentloaded",
      timeout: 30000,
    });
    if (!home?.ok()) throw Error("Home HTTP " + home?.status());
    await p
      .getByRole("heading", { name: "Your daily forecast" })
      .waitFor({ timeout: 20000 });
    const snapshot = await p.evaluate(async () => {
      const r = await fetch("/api/forecast", {
        cache: "no-store",
        signal: AbortSignal.timeout(20000),
      });
      if (!r.ok) throw Error("Forecast HTTP " + r.status);
      const j = await r.json();
      return {
        at: j.at,
        version: j.version,
        rowCount: Array.isArray(j.rows) ? j.rows.length : 0,
      };
    });
    const result = verify(snapshot);
    console.log(
      "Home rendered. Forecast",
      result.collected,
      "age",
      result.ageSeconds,
      "seconds;",
      result.rows,
      "rows.",
    );
  } finally {
    await b.close();
  }
}
module.exports = { verify };
if (require.main === module)
  check().catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  });
