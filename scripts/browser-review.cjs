// Run against a locally started production build, with Playwright available to Node.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const path = require("node:path");
const { createHash } = require("node:crypto");
const base = process.env.REVIEW_URL || "http://127.0.0.1:8787";
const frames = ["clear", "cloudy", "rain", "storm", "worth-checking"];
const dest = path.resolve(__dirname, "../screenshots");
(async () => {
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.REVIEW_CHROMIUM || undefined,
  });
  try {
    const context = await browser.newContext({
        reducedMotion: "reduce",
        viewport: { width: 1440, height: 900 },
      }),
      page = await context.newPage();
    page.setDefaultTimeout(8000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(base);
    await page.waitForSelector(".card");
    assert.equal(await page.locator(".card").count(), 257);
    await page.getByLabel("Sector", { exact: true }).focus();
    await page.keyboard.press("f");
    await page.keyboard.press("Enter");
    assert.equal(
      await page.getByLabel("Sector", { exact: true }).inputValue(),
      "finance",
    );
    await page.getByLabel("Find a place").fill("Monzo");
    await page.locator('[data-place="monzo"]').click();
    await page.getByRole("button", { name: "Pin to My places" }).click();
    await page.keyboard.press("Escape");
    await page.waitForFunction(
      () => document.activeElement?.getAttribute("data-place") === "monzo",
    );
    await page.reload();
    await page.waitForSelector(".card");
    assert.equal(
      await page.locator(".card").first().getAttribute("data-place"),
      "monzo",
    );
    await page
      .getByRole("link", { name: "Am I affected?", exact: true })
      .click();
    await page.locator("dialog[open] input[type=password]").waitFor();
    const value = "fictional-review-input",
      hash = createHash("sha1").update(value).digest("hex").toUpperCase();
    let hits = 0,
      count = 4;
    await page.route(
      "https://api.pwnedpasswords.com/range/**",
      async (route) => {
        const req = route.request();
        assert.equal(
          req.url(),
          "https://api.pwnedpasswords.com/range/" + hash.slice(0, 5),
        );
        assert.equal(req.method(), "GET");
        assert.equal(req.postData(), null);
        assert.equal(req.headers()["add-padding"], "true");
        hits++;
        await route.fulfill({
          status: 200,
          contentType: "text/plain",
          body: hash.slice(5) + ":" + count + "\r\n",
        });
      },
    );
    await page.getByLabel("Password to check").fill(value);
    assert.equal(hits, 0);
    await page.getByRole("button", { name: "Check this password" }).click();
    await page.getByText(/This password appears on/).waitFor();
    assert.equal(await page.getByLabel("Password to check").inputValue(), "");
    count = 0;
    await page.getByLabel("Password to check").fill(value);
    await page.getByRole("button", { name: "Check this password" }).click();
    await page.getByText(/This password was not found/).waitFor();
    assert.equal(hits, 2);
    assert.equal(await page.locator("input[type=email]").count(), 0);
    assert.ok(
      !(await page.evaluate(() => JSON.stringify(localStorage))).includes(
        value,
      ),
    );
    await page.keyboard.press("Escape");
    for (const [device, viewport] of Object.entries({
      desktop: { width: 1440, height: 900 },
      mobile: { width: 390, height: 844 },
    })) {
      await page.setViewportSize(viewport);
      for (let i = 0; i < frames.length; i++) {
        await page.goto(base + "/#replay/" + i + "/example-0");
        await page
          .locator("dialog[open] .pill")
          .filter({
            hasText: ["Clear", "Cloudy", "Rain", "Storm", "Worth checking"][i],
          })
          .waitFor();
        assert.doesNotMatch(
          await page.locator("dialog").innerText(),
          /\b(hack|hacked|breach|attack|stolen)\b/i,
        );
        await page.screenshot({
          path: path.join(dest, device + "-" + frames[i] + ".png"),
          animations: "disabled",
        });
        await page.keyboard.press("Escape");
        if (i === 2) {
          await page.locator(".common").waitFor();
          assert.equal(await page.locator(".common").count(), 1);
          await page.screenshot({
            path: path.join(dest, device + "-shared-provider.png"),
          });
        }
      }
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(base);
    await page.waitForSelector(".card");
    await page.evaluate(() => (document.documentElement.style.zoom = "200%"));
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await page.getByLabel("Find a place").fill("Boots");
    await page.locator("[data-place=boots]").click();
    await page.locator("dialog[open]").waitFor();
    assert.ok(
      await page.evaluate(() => {
        const d = document.querySelector("dialog");
        return d.scrollWidth <= d.clientWidth + 1;
      }),
    );
    await page.keyboard.press("Escape");
    await page.evaluate(() => (document.documentElement.style.zoom = "100%"));
    await page.emulateMedia({ reducedMotion: "reduce" });
    assert.ok(
      await page.evaluate(
        () => matchMedia("(prefers-reduced-motion: reduce)").matches,
      ),
    );
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.reload();
    await page.waitForFunction(
      () => navigator.serviceWorker.controller !== null,
    );
    await context.setOffline(true);
    await page.reload();
    await page.locator(".card").first().waitFor();
    assert.equal(await page.locator(".card").count(), 257);
    assert.deepEqual(errors, []);
    console.log(
      "Passed desktop and mobile replay, keyboard filter, focus return, pins, password prefix and padding, 200% zoom, reduced motion and offline reload.",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
