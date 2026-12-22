// REVIEW_URL selects a running app. Fixture decisions require an isolated loopback Worker.
const assert = require("node:assert/strict");
const path = require("node:path");
const { chromium } = require("playwright");
const base = new URL(process.env.REVIEW_URL || "http://127.0.0.1:8799").origin;
const fixtures = process.argv.includes("--local-decisions");
if (fixtures && new URL(base).hostname !== "127.0.0.1")
  throw Error("Local decisions require loopback");
const key = process.env.REVIEW_ADMIN_KEY;
if (fixtures && !key)
  throw Error("Set REVIEW_ADMIN_KEY for the isolated test Worker");
async function inspect(browser, width) {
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
    page.on("pageerror", (err) => errors.push(err.name));
    async function layout(name) {
      assert(
        await page.evaluate(
          () =>
            document.documentElement.scrollWidth <= innerWidth &&
            Array.from(document.querySelectorAll("dialog[open]")).every(
              (d) => d.scrollWidth <= d.clientWidth + 1,
            ),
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
    await page.goto(base + "/#about");
    await page.getByRole("link", { name: "Open the weather guide" }).click();
    const guide = page.getByRole("dialog", { name: "The weather guide" });
    await guide.getByRole("heading", { name: "Forecast levels" }).waitFor();
    assert.equal(await guide.locator(".guide-levels li").count(), 5);
    assert.equal(await guide.locator(".source-key dt").count(), 5);
    await layout("guide");
    await guide.getByRole("button", { name: "Back to About" }).click();
    assert.equal(new URL(page.url()).hash, "#about");
    await page.goto(base + "/#guide");
    await guide
      .getByRole("link", { name: "View fictional Provider-reported service change example" })
      .click();
    await page.getByRole("heading", { name: "Forecast replay" }).waitFor();
    await page
      .getByRole("link", { name: "Provider admin", exact: true })
      .click();
    const input = page.getByLabel("Admin key", { exact: true });
    await input.waitFor();
    const login = page.getByRole("button", { name: "Open review queue" });
    assert(await login.isDisabled());
    const endpoint = base + "/api/admin/provider-requests";
    const denied = await ctx.request.get(endpoint);
    assert.equal(denied.status(), 401);
    await layout("admin-signin");
    if (key) {
      if (fixtures) {
        await input.fill("invalid-fixture-key");
        await login.click();
        await page
          .getByRole("alert")
          .filter({ hasText: "The admin key was not accepted." })
          .waitFor();
      }
      const name = "Guide review " + width + " " + Date.now(),
        names = [name + " A", name + " B"];
      if (fixtures)
        for (const n of names) {
          const rep = await ctx.request.post(base + "/api/provider-requests", {
            headers: { Origin: base },
            data: { name: n, country: "GB", website: "https://example.org/" },
          });
          assert.equal(rep.status(), 201);
        }
      await input.fill(key);
      await login.click();
      const select = page.getByRole("combobox", { name: "Request status" });
      const ready = () =>
        page.locator(".queue-empty,.review-entry").first().waitFor();
      await ready();
      await page.getByRole("button", { name: "Refresh queue" }).click();
      await ready();
      if (fixtures) await layout("admin-review");
      await page
        .getByRole("link", { name: "Weather guide", exact: true })
        .click();
      await guide
        .getByRole("button", { name: "Back to Provider admin" })
        .click();
      await ready();
      const entry = (n) =>
        page
          .locator(".review-entry")
          .filter({ has: page.getByRole("heading", { name: n, exact: true }) });
      if (fixtures) {
        const first = entry(names[0]);
        const approve = first.getByRole("button", {
          name: "Approve and add to feed",
        });
        assert(await approve.isDisabled());
        await first.getByLabel("Feed sector").selectOption("finance");
        await approve.click();
        await page
          .getByText(names[0] + " is in the feed.", { exact: true })
          .waitFor();
        await entry(names[0]).waitFor({ state: "detached" });
        await entry(names[1])
          .getByRole("button", { name: "Decline", exact: true })
          .click();
        await page
          .getByText(names[1] + " was declined.", { exact: true })
          .waitFor();
        const result = await ctx.request.get(base + "/api/forecast"),
          forecast = await result.json();
        assert(forecast.approvedPlaces.some((p) => p.name === names[0]));
        assert(!forecast.approvedPlaces.some((p) => p.name === names[1]));
      }
      for (const [i, status] of ["approved", "declined"].entries()) {
        await select.selectOption(status);
        await ready();
        if (fixtures) await entry(names[i]).waitFor();
      }
      await page.getByRole("button", { name: "Sign out" }).click();
      await input.waitFor();
      assert.equal(await input.inputValue(), "");
      assert.equal(await page.locator(".review-entry").count(), 0);
    }
    assert.deepEqual(errors, []);
    console.log(
      width +
        "px passed guide levels, labels, replay, return navigation and protected admin sign-in" +
        (fixtures
          ? ", decisions, review history, feed publication and sign-out"
          : key
            ? ", read-only authenticated queue and sign-out"
            : ""),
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
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
