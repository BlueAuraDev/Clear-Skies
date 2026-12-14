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
    page.setDefaultTimeout(9000);
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(base);
    await page.evaluate(() =>
      localStorage.setItem("clear-skies.countries", JSON.stringify(["GB"])),
    );
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
    await page.reload();
    assert(await page.evaluate(() => !!navigator.serviceWorker.controller));
    const directory = page.locator(".service-directory");
    const savedServices = page.locator("#my-places");
    const search = directory.getByRole("searchbox");
    const country = page.getByRole("combobox", {
      name: "Country",
      exact: true,
    });
    const sector = directory.getByRole("combobox", {
      name: "Sector",
      exact: true,
    });
    const initial = directory.getByLabel("Browse A–Z");
    const save = (name) =>
      directory.getByRole("checkbox", {
        name: "Save " + name + " to My services",
        exact: true,
      });
    assert.equal(await country.inputValue(), "GB");
    assert(
      (await savedServices.boundingBox()).y < (await directory.boundingBox()).y,
    );
    assert(await savedServices.locator(".overall-dot").isVisible());
    assert.equal(
      await page
        .getByRole("link", { name: "Companies & AI", exact: true })
        .count(),
      0,
    );
    await search.fill("hsbc");
    await save("HSBC UK").waitFor();
    assert.equal(await directory.locator("li").count(), 1);
    await save("HSBC UK").check();
    await directory.locator("a[data-place=hsbc]").click();
    await page
      .getByRole("dialog")
      .getByRole("heading", { name: "HSBC UK" })
      .waitFor();
    await page.getByRole("button", { name: "Close", exact: true }).click();
    assert.equal(await search.inputValue(), "hsbc");
    await search.fill("bank");
    await save("HSBC UK").waitFor();
    await search.fill("eon");
    await save("E.ON Next").check();
    await savedServices
      .getByRole("link", { name: "E.ON Next", exact: true })
      .waitFor();
    await search.fill("");
    await sector.selectOption("energy");
    await initial.selectOption("E");
    const energy = await directory.locator("li strong").allTextContents();
    assert(
      energy.includes("E.ON Next") && energy.every((n) => n.startsWith("E")),
    );
    await save("EDF (supplier)").check();
    await directory.getByRole("button", { name: "Clear filters" }).click();
    await search.fill("amazon");
    await save("Amazon UK shopping").waitFor();
    await save("Amazon Web Services").waitFor();
    await search.fill("ChatGPT");
    await save("ChatGPT (OpenAI)").waitFor();
    await search.fill("AARNet");
    await directory.getByText(/No services match/).waitFor();
    await country.selectOption("AU");
    assert.equal(await search.inputValue(), "");
    await search.fill("AARNet");
    await save("AARNet").check();
    await save("AARNet").uncheck();
    assert.equal(
      await savedServices
        .getByRole("link", { name: "HSBC UK", exact: true })
        .count(),
      0,
    );
    await country.selectOption("ZA");
    await search.fill("Capitec");
    await save("Capitec").waitFor();
    assert.equal(
      await savedServices
        .getByRole("link", { name: "AARNet", exact: true })
        .count(),
      0,
    );
    await country.selectOption("GB");
    await page.reload();
    await savedServices
      .getByRole("link", { name: "HSBC UK", exact: true })
      .waitFor();
    await savedServices
      .getByRole("link", { name: "EDF (supplier)", exact: true })
      .waitFor();
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await page.goto(base + "/#places");
    await page.getByRole("link", { name: "Company watchlists" }).click();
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
    for (const name of [
      "Arm Holdings plc",
      "AstraZeneca PLC",
      "ChatGPT (OpenAI)",
    ])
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
      .getByRole("link", { name: "ChatGPT (OpenAI)", exact: true })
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
      .getByRole("link", { name: "ChatGPT (OpenAI)", exact: true })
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
    await country.selectOption("AU");
    await savedServices
      .getByRole("link", { name: "AARNet", exact: true })
      .click();
    await page
      .getByRole("dialog")
      .getByRole("heading", { name: "AARNet", exact: true })
      .waitFor();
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
