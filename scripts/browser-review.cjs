// Run against a locally started production build, with Playwright available to Node.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const path = require("node:path");
const { createHash } = require("node:crypto");
const base = process.env.REVIEW_URL || "http://127.0.0.1:8787";
const frames = ["clear", "cloudy", "rain", "storm", "worth-checking"];
const dest =
  process.env.REVIEW_SCREENSHOTS || path.resolve(__dirname, "../screenshots");
(async () => {
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.REVIEW_CHROMIUM || undefined,
  });
  try {
    const context = await browser.newContext({
        reducedMotion: "reduce",
        timezoneId: "Europe/London",
        viewport: { width: 1440, height: 900 },
      }),
      page = await context.newPage();
    page.setDefaultTimeout(8000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(base);
    await page.waitForSelector(".country-card");
    assert.equal(await page.locator(".country-card").count(), 3);
    await page
      .getByRole("link", { name: "Companies & AI", exact: true })
      .click();
    const list = page.getByRole("combobox", { name: "Watchlist", exact: true });
    await page.getByRole("combobox", {name:"Company list"}).selectOption("WW");
    for (const [group, count] of [
      ["global", 100],
      ["GB", 100],
      ["ZA", 100],
      ["AU", 100],
      ["pharma", 30],
      ["ai", 48],
      ["tech", 20],
      ["payments", 4],
      ["telecom", 5],
      ["distribution", 4],
    ]) {
      await list.selectOption(group);
      await page.waitForFunction(
        (n) => document.querySelectorAll(".company-entry").length === n,
        count,
      );
    }
    await list.selectOption("ai");
    const search = page.getByRole("searchbox");
    await search.fill("ChatGPT");
    await page
      .locator(".company-entry summary")
      .filter({ hasText: "OpenAI" })
      .click();
    await page
      .getByRole("link", { name: "OpenAI service feed", exact: true })
      .waitFor();
    await page.getByRole("link", { name: "Forecast", exact: true }).click();
    const regionSearch = page.getByRole("searchbox", {
      name: "Find a place",
      exact: true,
    });
    await regionSearch.fill("ChatGPT");
    await page
      .getByRole("link", { name: /See company watchlist results/ })
      .click();
    await page
      .locator(".company-entry summary")
      .filter({ hasText: "OpenAI" })
      .click();
    await page
      .getByRole("button", { name: "Pin to My places", exact: true })
      .click();
    await page.getByRole("link", { name: "Forecast", exact: true }).click();
    await page.getByRole("link", { name: "OpenAI", exact: true }).click();
    await page
      .locator(".company-entry summary")
      .filter({ hasText: "OpenAI" })
      .click();
    await page
      .getByRole("button", { name: "Remove from My places", exact: true })
      .click();
    await page.getByRole("link", { name: "Forecast", exact: true }).click();
    await regionSearch.fill("");
    const minContrast = await page.evaluate(() => {
      const lum = (rgb) => {
        const v = rgb
          .match(/[\d.]+/g)
          .slice(0, 3)
          .map((x) => Number(x) / 255)
          .map((x) =>
            x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4,
          );
        return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
      };
      return Math.min(
        ...[
          ...document.querySelectorAll(
            ".country-header time,.scope-count,.sector-grid small,.coverage-label,.card .checked",
          ),
        ]
          .filter((el) => el.getClientRects().length)
          .map((el) => {
            let bg = el;
            while (
              bg.parentElement &&
              getComputedStyle(bg).backgroundColor === "rgba(0, 0, 0, 0)"
            )
              bg = bg.parentElement;
            const a = lum(getComputedStyle(el).color),
              b = lum(getComputedStyle(bg).backgroundColor);
            return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
          }),
      );
    });
    assert.ok(minContrast >= 4.5, "Small-label contrast " + minContrast);
    const countries = page.getByRole("group", { name: "Countries to show" });
    await countries.getByRole("button", { name: "Australia" }).focus();
    await page.keyboard.press("Space");
    await countries.getByRole("button", { name: "South Africa" }).click();
    await page.reload();
    await page.waitForFunction(
      () => document.querySelectorAll(".country-card").length === 1,
    );
    await countries.getByRole("button", { name: "United Kingdom" }).focus();
    await page.keyboard.press("Enter");
    assert.equal(await page.locator(".country-card").count(), 1);
    await countries.getByRole("button", { name: "South Africa" }).click();
    await countries.getByRole("button", { name: "Australia" }).click();
    const cell = page
      .locator('.country-card[data-country="ZA"] .sector-grid button')
      .filter({ hasText: "Finance" });
    await cell.focus();
    await page.keyboard.press("Enter");
    await page
      .getByRole("button", { name: "Clear ZA sector filter" })
      .waitFor();
    assert.equal(await cell.getAttribute("aria-pressed"), "true");
    assert.equal(await page.locator(".country-fold").count(), 1);
    await page.getByRole("button", { name: "Clear ZA sector filter" }).click();
    await page.getByRole("link", { name: "About", exact: true }).click();
    await page.getByRole("heading", { name: "About these sources" }).waitFor();
    await page.getByRole("link", { name: "Forecast", exact: true }).click();
    await page.getByLabel("Find a place").fill("eskom");
    await page.locator('[data-place="ZA:eskom"]').first().click();
    await page.locator("dialog[open] .detail-lead").waitFor();
    assert.match(
      await page.locator("dialog").innerText(),
      /Africa\/Johannesburg/,
    );
    await page.keyboard.press("Escape");
    await page.getByLabel("Find a place").fill("");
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
    await page.waitForSelector(".country-card");
    assert.equal(
      await page.locator(".card").first().getAttribute("data-place"),
      "monzo",
    );
    await page
      .getByRole("link", { name: "Am I affected?", exact: true })
      .click();
    await page.getByRole("heading", { name: "Am I affected?" }).waitFor();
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
    for (const [device, viewport] of Object.entries({
      desktop: { width: 1440, height: 900 },
      mobile: { width: 390, height: 844 },
    })) {
      await page.setViewportSize(viewport);
      for (let i = 0; i < frames.length; i++) {
        await page.goto(base + "/#replay/" + i);
        const expected = [
          "Official feeds list no current problems",
          "Possible issue reported",
          "Provider-reported service change",
          "Possible security issue",
          "Customer data may be affected",
        ][i];
        await page.waitForFunction(
          (text) =>
            [...document.querySelectorAll(".country-card>.pill")].length ===
              3 &&
            [...document.querySelectorAll(".country-card>.pill")].every(
              (e) => e.textContent === text,
            ),
          expected,
        );
        assert.doesNotMatch(
          await page.locator(".forecast-board").innerText(),
          /\b(hack|hacked|breach|attack|stolen)\b/i,
        );
        await page.locator(".forecast-board").screenshot({
          path: path.join(dest, device + "-" + frames[i] + ".png"),
          animations: "disabled",
        });
        if (i === 2) {
          await page.locator(".common").waitFor();
          assert.equal(await page.locator(".common").count(), 1);
          await page.locator(".common").screenshot({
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
    await page.waitForSelector(".country-card");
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
    await page.locator(".country-card").first().waitFor();
    assert.equal(await page.locator(".country-card").count(), 3);
    // A fixed offline timestamp tests local dates and half-hour offsets independently of live reports.
    const fixture = require("../shared/first-forecast.json"),
      directory = require("../shared/places.json");
    const stamp = "2026-12-14T14:45:00.000Z";
    await page.evaluate(
      ({ fixture, stamp }) => {
        fixture.at = stamp;
        for (const r of fixture.rows) {
          r.checkedAt = stamp;
          for (const source of r.sources) source.checkedAt = stamp;
        }
        localStorage.setItem(
          "clear-skies.forecast.v3",
          JSON.stringify(fixture),
        );
      },
      { fixture, stamp },
    );
    await page.reload();
    for (const zone of [
      ...new Set(
        directory.filter((p) => p.country !== "WW").map((p) => p.timezone),
      ),
    ]) {
      const p = directory.find((p) => !p.local && p.timezone === zone);
      await page.goto(base + "/#place/" + p.id);
      const line = page.locator("dialog[open] .checked").first();
      await line.waitFor();
      const expected = new Intl.DateTimeFormat("en-GB", {
        timeZone: zone,
        day: "numeric",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      }).format(new Date(stamp));
      assert.ok((await line.innerText()).includes(expected + " " + zone), zone);
      if (zone !== "Europe/London")
        assert.ok((await line.innerText()).includes("Your time"));
      await page.keyboard.press("Escape");
    }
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
