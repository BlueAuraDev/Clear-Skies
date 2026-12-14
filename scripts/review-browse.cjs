// Read-only checks for a locally running production build or the hosted Worker.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const path = require("node:path");
const base = process.env.REVIEW_URL || "http://127.0.0.1:8787";

async function inspect(browser, width) {
  const phone = width === 390;
  const context = await browser.newContext({
    viewport: { width, height: phone ? 844 : 900 },
    isMobile: phone,
    hasTouch: phone,
    serviceWorkers: "block",
  });
  try {
    await context.addInitScript(() => {
      localStorage.setItem(
        "clear-skies.hidden-providers",
        JSON.stringify(["boots"]),
      );
      localStorage.setItem("clear-skies.countries", JSON.stringify(["ZA"]));
    });
    const page = await context.newPage(),
      errors = [];
    page.setDefaultTimeout(10000);
    page.on("pageerror", (e) => errors.push(e.message));
    async function layout(name) {
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      if (process.env.REVIEW_SCREENSHOTS)
        await page.screenshot({
          path: path.join(
            process.env.REVIEW_SCREENSHOTS,
            name + "-" + width + ".png",
          ),
        });
    }
    await page.goto(base);
    await page.getByRole("link", { name: "Browse", exact: true }).click();
    await page.getByRole("heading", { name: "Browse", exact: true }).waitFor();
    const cards = page.locator(".browse-results a");
    assert.equal(await cards.count(), 24);
    await layout("browse");
    await page.getByRole("button", { name: "Show 24 more providers" }).click();
    assert.equal(await cards.count(), 48);
    await page.waitForFunction(
      () =>
        document.activeElement ===
        document.querySelectorAll(".browse-results a")[24],
    );
    const query = page.getByRole("searchbox", { name: "Find a place" });
    const filter = (name) => page.getByRole("combobox", { name, exact: true });
    await query.fill("Monzo");
    await filter("Country or coverage").selectOption("GB");
    await filter("Sector").selectOption("finance");
    const monzo = page.locator('[data-place="monzo"]');
    await monzo.waitFor();
    assert.equal(await cards.count(), 1);
    await monzo.click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("heading", { name: "Source timeline" }).waitFor();
    await dialog.getByRole("button", { name: "Back to Browse" }).click();
    assert.equal(await query.inputValue(), "Monzo");
    await page.reload();
    assert.equal(await filter("Sector").inputValue(), "finance");
    assert.equal(await filter("Country or coverage").inputValue(), "GB");
    await monzo.waitFor();
    await filter("Provider status").selectOption("2");
    for (const text of await page
      .locator(".browse-status .listing-status")
      .allInnerTexts())
      assert.equal(text.toLowerCase(), "rain");
    await query.fill("no such provider xyz");
    await page
      .getByRole("heading", { name: "No matching providers" })
      .waitFor();
    await page.getByRole("button", { name: "Clear filters" }).click();
    await query.fill("Boots");
    assert.equal(await page.locator('[data-place="boots"]').count(), 0);
    await query.fill("ChatGPT");
    await page.locator('[data-place="WW:openai"]').waitFor();
    await page.getByRole("link", { name: "Company watchlists" }).click();
    await page
      .getByRole("heading", { name: "Companies & AI", exact: true })
      .waitFor();
    await page.getByRole("link", { name: "About", exact: true }).click();
    await page
      .getByRole("heading", { name: "About these sources", level: 1 })
      .waitFor();
    for (const name of ["United Kingdom", "South Africa", "Australia"])
      await page.getByRole("heading", { name, exact: true }).waitFor();
    await layout("about");
    await page.getByRole("link", { name: "Open the weather guide" }).click();
    await dialog.getByRole("heading", { name: "The weather guide" }).waitFor();
    await page.keyboard.press("Escape");
    assert.equal(new URL(page.url()).hash, "#about");
    await page.getByRole("link", { name: "Browse providers" }).click();
    await page.getByRole("heading", { name: "Browse", exact: true }).waitFor();
    await query.fill("Your local council");
    await page.locator(".coming summary").click();
    assert((await page.locator(".coming li").count()) > 0);
    assert.deepEqual(errors, []);
    console.log(
      width +
        "px passed directory search, combined filters, pagination, hidden providers, local listings, source timeline return, About and weather guide",
    );
  } finally {
    await context.close();
  }
}
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.REVIEW_CHROMIUM || undefined,
  });
  try {
    for (const width of [390, 1440]) await inspect(browser, width);
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
