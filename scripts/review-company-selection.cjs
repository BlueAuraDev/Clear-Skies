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
    const input = page.getByRole("combobox", { name: "Add a provider" });
    await input.fill("eon");
    const eon = page.getByRole("option", { name: /E.ON Next/ });
    if (width === 390) await eon.tap();
    else await eon.click();
    await page
      .locator("#my-places")
      .getByRole("link", { name: "E.ON Next", exact: true })
      .waitFor();
    await input.fill("E.ON");
    await input.press("ArrowDown");
    await input.press("Enter");
    await page.getByText("E.ON Next is already in My places.").waitFor();
    await input.fill("AARNet");
    await page
      .getByText("No matching provider for your selected countries.")
      .waitFor();
    await page.reload();
    await page
      .locator("#my-places")
      .getByRole("link", { name: "E.ON Next", exact: true })
      .waitFor();
    const uk = page.locator(".country-card[data-country=GB]");
    if (width === 390) await uk.getByRole("button", { name: /View all .* sectors/ }).click();
    await uk.getByRole("button", { name: /^Energy/ }).click();
    assert.equal(
      await page.getByLabel("Country or coverage").inputValue(),
      "GB",
    );
    assert.equal(
      await page
        .getByRole("combobox", { name: "Sector", exact: true })
        .inputValue(),
      "energy",
    );
    const onHome = (name) =>
      page.getByRole("checkbox", {
        name: "Show " + name + " on Home",
        exact: true,
      });
    await onHome("Cadent Gas").check();
    await onHome("EDF (supplier)").check();
    assert(await onHome("E.ON Next").isChecked());
    await page
      .getByRole("link", { name: "View my selections on Home" })
      .click();
    await page.waitForFunction(
      () => document.activeElement?.id === "my-places",
    );
    for (const name of ["Cadent Gas", "EDF (supplier)"])
      await page
        .locator("#my-places")
        .getByRole("link", { name, exact: true })
        .waitFor();
    await page.reload();
    assert(await page.locator("#my-places .overall-dot").isVisible());
    await page
      .locator("#my-places")
      .getByRole("link", { name: "Cadent Gas", exact: true })
      .waitFor();
    await page.goto(base + "/#places?country=GB&sector=energy");
    assert(await onHome("EDF (supplier)").isChecked());
    await onHome("Cadent Gas").uncheck();
    await page
      .getByRole("link", { name: "View my selections on Home" })
      .click();
    await page
      .locator("#my-places")
      .getByRole("link", { name: "EDF (supplier)", exact: true })
      .waitFor();
    assert.equal(
      await page
        .locator("#my-places")
        .getByRole("link", { name: "Cadent Gas", exact: true })
        .count(),
      0,
    );
    const picker = page.getByRole("link", {
      name: "Company lists",
      exact: true,
    });
    await picker.evaluate((el) => el.scrollIntoView({ block: "start" }));
    assert(await page.evaluate(() => scrollY > 0));
    await picker.click();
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
    const list = page.getByRole("combobox", { name: "Company list" });
    const saved = page.getByRole("checkbox", { name: "Show saved only" });
    assert.equal(await list.inputValue(), "GB");
    assert.equal(await pin("AARNet").count(), 0);
    assert.equal(await pin("ZA Registry Consortium").count(), 0);
    assert.equal(await pin("Pay.UK").count(), 1);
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
    await pin("Arm Holdings plc").check();
    await pin("AstraZeneca PLC").check();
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
    for (const name of ["Arm Holdings plc", "AstraZeneca PLC", "OpenAI"])
      await page
        .locator("#my-places")
        .getByRole("link", { name, exact: true })
        .waitFor();
    await page.goto(base + "/#companies");
    await letters.selectOption("A");
    await pin("Arm Holdings plc").uncheck();
    assert(await pin("AstraZeneca PLC").isChecked());
    await page.reload();
    assert.equal(await pin("Arm Holdings plc").isChecked(), false);
    await page.goto(base + "/#providers?sector=companies");
    await page
      .locator(".saved-places li")
      .filter({ hasText: "AstraZeneca PLC" })
      .first()
      .waitFor();
    await page.goto(base + "/#places?country=GB");
    await page
      .getByRole("combobox", { name: "Sector", exact: true })
      .selectOption("companies");
    await page.locator(".browse-results li").first().waitFor();
    assert.equal(
      await page.getByLabel("Country or coverage").inputValue(),
      "GB",
    );
    assert.equal(
      await page.getByRole("heading", { name: "AARNet", exact: true }).count(),
      0,
    );
    await page.goto(base + "/#companies");
    await saved.check();
    assert(await pin("OpenAI").isChecked());
    await list.selectOption("AU");
    await page.getByText(/No saved companies match/).waitFor();
    await saved.uncheck();
    assert.equal(await pin("Pay.UK").count(), 0);
    await pin("AARNet").check();
    await pin("OpenAI").check();
    await list.selectOption("ZA");
    assert.equal(await pin("AARNet").count(), 0);
    assert.equal(await pin("OpenAI").isChecked(), false);
    await pin("ZA Registry Consortium").check();
    await list.selectOption("AU");
    await pin("OpenAI").uncheck();
    await saved.check();
    await page.reload();
    assert.equal(await list.inputValue(), "AU");
    assert(await pin("AARNet").isChecked());
    assert.equal(await pin("OpenAI").count(), 0);
    await list.selectOption("GB");
    assert(await pin("OpenAI").isChecked());
    await page.goto(base);
    assert.equal(
      await page
        .locator("#my-places")
        .getByRole("link", { name: "AARNet", exact: true })
        .count(),
      0,
    );
    await page
      .locator("#my-places")
      .getByRole("link", { name: "OpenAI", exact: true })
      .waitFor();
    await page.evaluate(() =>
      localStorage.setItem(
        "clear-skies.pinned",
        JSON.stringify(["WW:openai", "WW:aarnet", "GB:british-gas"]),
      ),
    );
    await page.reload();
    await page
      .locator("#my-places")
      .getByRole("link", { name: "OpenAI", exact: true })
      .waitFor();
    assert.equal(
      await page
        .locator("#my-places")
        .getByRole("link", { name: "AARNet", exact: true })
        .count(),
      0,
    );
    await page.goto(base + "/#companies/all?list=AU&saved=1");
    assert(await pin("AARNet").isChecked());
    await page.goto(base);
    await page.getByRole("button", { name: "Australia", exact: true }).click();
    await page
      .getByRole("button", { name: "United Kingdom", exact: true })
      .click();
    await page
      .locator("#my-places")
      .getByRole("link", { name: "AARNet", exact: true })
      .click();
    assert.equal(await list.inputValue(), "AU");
    assert(await pin("AARNet").isChecked());
    await page.goto(base + "/#companies");
    assert.equal(await list.inputValue(), "AU");
    assert.equal(await pin("Pay.UK").count(), 0);
    assert.deepEqual(errors, []);
    console.log(
      width +
        "px passed UK, South African and Australian list isolation, multi-pin, saved-only, legacy migration, regional navigation and reload.",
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
