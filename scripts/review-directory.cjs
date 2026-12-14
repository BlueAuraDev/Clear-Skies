// Requires Playwright and a running production build. Hosted checks are read-only.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const path = require("node:path");

const base = process.env.REVIEW_URL || "http://127.0.0.1:8787";
const local = ["127.0.0.1", "localhost"].includes(new URL(base).hostname);
async function inspect(browser, width) {
  const phone = width === 390;
  const context = await browser.newContext({
    viewport: { width, height: phone ? 844 : 900 },
    isMobile: phone,
    hasTouch: phone,
    serviceWorkers: "block",
  });
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    async function checkLayout(name) {
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      if (process.env.REVIEW_SCREENSHOTS) {
        await page.screenshot({
          path: path.join(
            process.env.REVIEW_SCREENSHOTS,
            name + "-" + width + ".png",
          ),
        });
      }
    }

    await page.goto(base + "/#companies/ai");
    const search = page.getByRole("searchbox", {
      name: "Find a company or product",
    });
    await search.fill("ChatGPT");
    await page.reload();
    assert.equal(await search.inputValue(), "ChatGPT");
    const company = page
      .locator(".company-entry")
      .filter({ hasText: "OpenAI" })
      .first();
    await company.locator(":scope > summary").click();
    await company.getByRole("button", { name: "Pin to My places" }).click();
    await checkLayout("companies");
    await company
      .getByRole("link", { name: "Provider details and source timeline" })
      .click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("heading", { name: "Source timeline" }).waitFor();
    await dialog
      .getByRole("button", { name: "Back to Companies & AI" })
      .click();
    assert.equal(await search.inputValue(), "ChatGPT");
    assert(
      await company
        .getByRole("button", { name: "Remove from My places" })
        .isVisible(),
    );
    await search.fill("no matching test company xyz");
    await page.getByText(/No matching companies/).waitFor();

    await page.getByRole("link", { name: "My places", exact: true }).click();
    await page.getByRole("heading", { name: "Pinned places" }).waitFor();
    const saved = page.locator(".saved-places").first();
    await saved.getByRole("link", { name: "OpenAI", exact: true }).waitFor();
    await checkLayout("my-places");
    await saved.getByRole("link", { name: "OpenAI", exact: true }).click();
    await dialog.getByRole("button", { name: "Back to My places" }).click();
    const find = page.getByRole("searchbox", {
      name: "Find a provider",
      exact: true,
    });
    await find.fill("OpenAI");
    const hide = page.getByRole("button", {
      name: "Hide OpenAI · WW",
      exact: true,
    });
    await hide.click();
    await page.getByText("OpenAI hidden from your feed.").waitFor();
    await page.goto(base + "/#companies/ai?q=ChatGPT");
    await search.waitFor();
    assert.equal(
      await page
        .locator(".company-entry summary strong")
        .filter({ hasText: /^OpenAI$/ })
        .count(),
      0,
    );
    await page.goto(base + "/#providers");
    await page.reload();
    await page
      .getByRole("button", { name: "Restore OpenAI · WW", exact: true })
      .click();
    await saved.getByRole("link", { name: "OpenAI", exact: true }).waitFor();
    await saved
      .getByRole("button", { name: "Unpin OpenAI · WW", exact: true })
      .click();
    await page.getByText(/add your first place/).waitFor();
    await find.fill("Monzo");
    await page
      .getByRole("button", { name: "Pin Monzo · GB", exact: true })
      .click();
    await find.fill("");
    await saved.getByRole("link", { name: "Monzo", exact: true }).waitFor();
    const submit = page.getByRole("button", {
      name: "Submit provider request",
    });
    assert(await submit.isDisabled());
    if (local) {
      const provider = "Directory review " + width + " " + Date.now();
      await page
        .getByRole("textbox", { name: "Provider name", exact: true })
        .fill(provider);
      await page
        .getByRole("combobox", { name: "Country or coverage" })
        .selectOption("GB");
      await submit.click();
      await page.getByText("Request received for " + provider + ".").waitFor();
    }
    assert.deepEqual(errors, []);
    console.log(
      width +
        "px passed watchlist search, details and return, pin/hide/restore, reload, empty states and request controls" +
        (local ? " with local submission" : ""),
    );
  } finally {
    await context.close();
  }
}
(async () => {
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.REVIEW_CHROMIUM || undefined,
  });
  try {
    for (const width of [390, 1440]) await inspect(browser, width);
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
