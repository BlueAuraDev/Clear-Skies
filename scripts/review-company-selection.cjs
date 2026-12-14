// Runs against a local build or hosted app. All selection changes are browser-local.
const assert = require("node:assert/strict");
const { chromium } = require("playwright");

const base = process.env.REVIEW_URL || "http://127.0.0.1:8787";
async function check(browser, width) {
  const context = await browser.newContext({
    viewport: { width, height: 900 },
    isMobile: width === 390,
    hasTouch: width === 390,
    serviceWorkers: "allow",
  });
  try {
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(base);
    await page.evaluate(() =>
      localStorage.setItem("clear-skies.countries", JSON.stringify(["GB"])),
    );
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
    await page.reload();
    assert(await page.evaluate(() => !!navigator.serviceWorker.controller));
    const picker = page.getByLabel("Choose providers by sector");
    await picker.evaluate((el) => el.scrollIntoView({ block: "start" }));
    assert(await page.evaluate(() => scrollY > 0));
    await picker.selectOption("companies");
    await page.waitForFunction(
      () =>
        document.activeElement?.id === "companies-title" &&
        window.scrollY === 0,
    );
    const letters = page.getByLabel("Browse A–Z");
    const pin = (name) =>
      page.getByRole("checkbox", {
        name: "Pin " + name + " to My places",
        exact: true,
      });
    assert.equal(await page.locator(".watch-body").count(), 0);
    const entry = page.locator(".company-entry").first();
    await entry.locator("summary").first().click();
    await entry.locator(".watch-body").waitFor();
    assert.equal(await page.locator(".watch-body").count(), 1);
    await entry.locator("summary").first().click();
    await letters.selectOption("A");
    const names = await page
      .locator(".issuer-identity strong")
      .allTextContents();
    assert(names.length > 1 && names.every((name) => /^a/i.test(name)));
    assert.deepEqual(
      names,
      [...names].sort((a, b) => a.localeCompare(b)),
    );
    await pin("AARNet").check();
    await pin("AbbVie Inc.").check();
    await letters.selectOption("O");
    await page.getByLabel("Watchlist").selectOption("ai");
    await page.getByRole("searchbox").fill("ChatGPT");
    await pin("OpenAI").check();
    await page.reload();
    assert.equal(await letters.inputValue(), "O");
    assert(await pin("OpenAI").isChecked());
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await page.goto(base);
    for (const name of ["AARNet", "AbbVie Inc.", "OpenAI"])
      await page
        .locator("#my-places")
        .getByRole("link", { name, exact: true })
        .waitFor();
    await page.goto(base + "/#companies");
    await letters.selectOption("A");
    await pin("AARNet").uncheck();
    assert(await pin("AbbVie Inc.").isChecked());
    await page.reload();
    assert.equal(await pin("AARNet").isChecked(), false);
    await page.goto(base + "/#providers?sector=companies");
    await page
      .locator(".saved-places li")
      .filter({ hasText: "AbbVie Inc." })
      .first()
      .waitFor();
    await page.goto(base + "/#places?country=GB");
    await page
      .getByRole("combobox", { name: "Sector", exact: true })
      .selectOption("companies");
    await page.locator(".browse-results li").first().waitFor();
    assert.equal(
      await page.getByLabel("Country or coverage").inputValue(),
      "WW",
    );
    assert.deepEqual(errors, []);
    console.log(
      width +
        "px passed regional entry, A–Z, multi-pin, search, reload, removal and Browse.",
    );
  } finally {
    await context.close();
  }
}
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.REVIEW_CHROMIUM,
  });
  try {
    for (const width of [390, 1440]) await check(browser, width);
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
