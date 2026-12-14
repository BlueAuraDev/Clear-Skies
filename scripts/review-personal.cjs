// Run against a local build or hosted Worker. All password responses are test fixtures.
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const path = require("node:path");
const { chromium } = require("playwright");

async function inspect(browser, width) {
  const base = process.env.REVIEW_URL || "http://127.0.0.1:8787";
  const phone = width === 390;
  const ctx = await browser.newContext({
    viewport: { width, height: phone ? 844 : 900 },
    isMobile: phone,
    hasTouch: phone,
    serviceWorkers: "block",
  });
  try {
    const page = await ctx.newPage(),
      errors = [];
    page.setDefaultTimeout(10000);
    page.on("pageerror", (err) => errors.push(err.message));
    const input = page.getByLabel("Password to check", { exact: true });
    const sample = "fictional-personal-review-" + width;
    const hash = createHash("sha1").update(sample).digest("hex").toUpperCase();
    let checks = 0;
    await ctx.route("https://api.pwnedpasswords.com/**", async (route) => {
      const req = route.request();
      assert.equal(
        req.url(),
        "https://api.pwnedpasswords.com/range/" + hash.slice(0, 5),
      );
      assert.equal(req.method(), "GET");
      assert.equal(req.postData(), null);
      assert.equal(req.headers()["add-padding"], "true");
      assert.equal(req.headers().referer, undefined);
      checks++;
      if (checks === 3)
        return route.fulfill({ status: 503, body: "Unavailable" });
      await route.fulfill({
        body: hash.slice(5) + ":" + (checks === 1 ? "4" : "0"),
      });
    });
    await page.goto(base + "/#place/monzo");
    await page
      .getByRole("link", { name: "Am I affected? Free checks" })
      .click();
    const title = page.getByRole("heading", {
      name: "Am I affected?",
      exact: true,
    });
    await title.waitFor();
    const picker = page.getByRole("combobox", {
      name: "Which provider do you use?",
    });
    assert.equal(await picker.inputValue(), "monzo");
    const account = page.getByRole("radio", { name: "My account or details" });
    await account.check();
    await page
      .getByRole("link", { name: /View provider details and source timeline/ })
      .click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("heading", { name: "Source timeline" }).waitFor();
    await dialog
      .getByRole("button", { name: "Back to Am I affected?" })
      .click();
    assert(await account.isChecked());
    if (process.env.REVIEW_SCREENSHOTS) {
      await page.evaluate(() => scrollTo(0, 0));
      await page.screenshot({
        path: path.join(
          process.env.REVIEW_SCREENSHOTS,
          "personal-" + width + ".png",
        ),
      });
    }
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    const search = page.getByRole("searchbox", { name: "Find a provider" });
    await search.fill("no such test company xyz");
    assert(await picker.isDisabled());
    assert.equal(await account.count(), 0);
    await search.fill("OpenAI");
    await picker.selectOption("WW:openai");
    await page.getByRole("heading", { name: "OpenAI", exact: true }).waitFor();
    await page.reload();
    await title.waitFor();
    assert.equal(await picker.inputValue(), "WW:openai");
    assert(
      await page.getByRole("radio", { name: "Using the service" }).isChecked(),
    );
    assert.equal(await page.locator('input[type="email"]').count(), 0);
    for (const [name, url] of [
      ["Have I Been Pwned", "https://haveibeenpwned.com/"],
      ["Mozilla Monitor", "https://monitor.mozilla.org/"],
    ]) {
      const link = page.getByRole("link", { name, exact: true });
      assert.equal(await link.getAttribute("href"), url);
      assert.equal(await link.getAttribute("target"), "_blank");
    }
    for (const [i, result] of [
      /appears on a known public list/,
      /was not found/,
      /could not finish/,
    ].entries()) {
      await input.fill(sample);
      assert.equal(checks, i);
      await page.getByRole("button", { name: "Check this password" }).click();
      await page.getByRole("status").filter({ hasText: result }).waitFor();
      assert.equal(await input.inputValue(), "");
    }
    assert.equal(checks, 3);
    assert(
      !(
        await page.evaluate(() =>
          JSON.stringify([localStorage, sessionStorage, location.href]),
        )
      ).includes(sample),
    );
    assert.deepEqual(errors, []);
    console.log(
      width +
        "px passed provider entry, questions, source timeline return, search, reload, responsive layout, email links and password match/no-match/error",
    );
  } finally {
    await ctx.close();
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
