// Local submission uses an isolated loopback Worker. Hosted checks exercise the form without submitting.
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const base = new URL(process.env.REVIEW_URL || "http://127.0.0.1:8799").origin;
const local =
  new URL(base).hostname === "127.0.0.1" &&
  Boolean(process.env.REVIEW_ADMIN_KEY);
async function inspect(browser, width) {
  const ctx = await browser.newContext({
    viewport: { width, height: width === 390 ? 844 : 900 },
    hasTouch: width === 390,
    isMobile: width === 390,
    serviceWorkers: "block",
  });
  try {
    const page = await ctx.newPage(),
      errors = [];
    page.setDefaultTimeout(10000);
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(base + "/#place/monzo");
    await page
      .getByRole("dialog")
      .getByRole("link", { name: "Feedback", exact: true })
      .click();
    await page.getByRole("heading", { name: "Feedback", level: 1 }).waitFor();
    const submit = page.getByRole("button", {
      name: "Send feedback",
      exact: true,
    });
    assert(await submit.isDisabled());
    if (width === 1440)
      await page
        .getByRole("radio", { name: "Improvement", exact: true })
        .check();
    const message = "Feedback browser check " + width + " " + Date.now();
    await page.getByRole("textbox").fill(message);
    const shot = await page.screenshot();
    const file = {
      name: "screenshot.png",
      mimeType: "image/png",
      buffer: shot,
    };
    const picker = page.getByLabel("Screenshots (optional)");
    await picker.setInputFiles([file, file]);
    await page.getByRole("button", { name: "Remove screenshot 2" }).click();
    assert.equal(await page.locator(".feedback-previews img").count(), 1);
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    if (process.env.REVIEW_SCREENSHOTS)
      await page.screenshot({
        path: process.env.REVIEW_SCREENSHOTS + "/feedback-" + width + ".png",
      });
    const endpoint = base + "/api/admin/feedback";
    assert.equal((await ctx.request.get(endpoint)).status(), 401);
    if (local) {
      if (width === 1440) {
        const jpeg = await page.evaluate(() => {
          const canvas = document.createElement("canvas");
          canvas.width = 1400;
          canvas.height = 1400;
          const ctx = canvas.getContext("2d"),
            pixels = ctx.createImageData(canvas.width, canvas.height);
          for (let i = 0; i < pixels.data.length; i += 4) {
            const shade = Math.random() * 255;
            pixels.data.set([shade, shade, shade, 255], i);
          }
          ctx.putImageData(pixels, 0, 0);
          return canvas.toDataURL("image/jpeg", 0.95).split(",")[1];
        });
        const large = {
          name: "photo.jpg",
          mimeType: "image/jpeg",
          buffer: Buffer.from(jpeg, "base64"),
        };
        await picker.setInputFiles([large, large]);
        await page.getByText("3 of 3 attached").waitFor();
        assert(await picker.isDisabled());
      }
      await page.route("**/api/feedback", (r) => r.abort("failed"), {
        times: 1,
      });
      await submit.click();
      await page.getByRole("alert").waitFor();
      assert.equal(await page.getByRole("textbox").inputValue(), message);
      await submit.click();
      await page.getByRole("heading", { name: "Feedback received" }).waitFor();
      await page.goto(base + "/#admin");
      await page.getByLabel("Admin key").fill(process.env.REVIEW_ADMIN_KEY);
      await page.getByRole("button", { name: "Open review queue" }).click();
      await page.getByRole("button", { name: "Open feedback inbox" }).click();
      const card = page.locator(".feedback-item").filter({ hasText: message });
      await card
        .getByRole("button", {
          name: "View screenshots (" + (width === 1440 ? 3 : 1) + ")",
        })
        .click();
      await card.locator("img").first().waitFor();
      assert(
        await card
          .locator("img")
          .last()
          .evaluate(async (img) => {
            await img.decode();
            return img.naturalWidth > 0;
          }),
      );
    }
    await page.goto(base);
    await page.getByRole("link", { name: "Feedback", exact: true }).click();
    await page.getByRole("heading", { name: "Feedback", level: 1 }).waitFor();
    assert.deepEqual(errors, []);
    console.log(
      width +
        "px passed navigation, form and screenshot preview/removal, protected inbox" +
        (local ? ", retry, submission, admin review and image decoding" : ""),
    );
  } finally {
    await ctx.close();
  }
}
(async () => {
  const b = await chromium.launch({
    executablePath: process.env.REVIEW_CHROMIUM || undefined,
  });
  try {
    for (const w of [390, 1440]) await inspect(b, w);
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
