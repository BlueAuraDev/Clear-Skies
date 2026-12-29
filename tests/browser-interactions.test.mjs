import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { chromium } from "playwright";
import monitor from "../scripts/check-production.cjs";
import first from "../shared/first-forecast.json" with { type: "json" };

const root = fileURLToPath(new URL("../dist", import.meta.url));
const types = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".webmanifest": "application/manifest+json",
};

async function ensureBuild() {
  try {
    await stat(join(root, "index.html"));
  } catch {
    const built = spawnSync("pnpm", ["build"], { stdio: "inherit" });
    assert.equal(built.status, 0);
  }
}

function serve() {
  const at = new Date().toISOString();
  const server = createServer(async (req, res) => {
    const url = new URL(req.url || "/", "http://127.0.0.1");
    if (url.pathname === "/api/forecast") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ ...first, at }));
      return;
    }
    if (url.pathname.startsWith("/api/")) {
      res.writeHead(200, { "content-type": "application/json" });
      res.end("{}");
      return;
    }
    let file = join(root, url.pathname === "/" ? "index.html" : url.pathname);
    try {
      const body = await readFile(file);
      res.writeHead(200, {
        "content-type": types[extname(file)] || "application/octet-stream",
      });
      res.end(body);
    } catch {
      const body = await readFile(join(root, "index.html"));
      res.writeHead(200, { "content-type": "text/html" });
      res.end(body);
    }
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      resolve({ server, url: "http://127.0.0.1:" + port });
    });
  });
}

test("production monitor recognizes the built Home and its live forecast", async () => {
  await ensureBuild();
  const { server, url } = await serve();
  try {
    const browser = await chromium.launch({ executablePath: process.env.REVIEW_CHROMIUM || undefined });
    try {
      await monitor.checkHost(url, browser);
    } finally {
      await browser.close();
    }
  } finally {
    server.close();
  }
});

test("home cards, country toggles, filters and detail work with mouse and a phone-sized tap", async () => {
  await ensureBuild();
  const { server, url } = await serve();
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.REVIEW_CHROMIUM || undefined,
  });
  try {
    for (const viewport of [
      { width: 390, height: 844 },
      { width: 1280, height: 800 },
    ]) {
      const context = await browser.newContext({ viewport });
      const page = await context.newPage();
      await page.goto(url);
      await page.getByRole("heading", { name: "Your places" }).waitFor();
      await page.getByText("Is anything affecting you right now?").waitFor();
      const card = page.locator("a.place-card").first();
      await card.waitFor();
      await card.click();
      await page.getByRole("heading", { name: "Can I use it today?" }).waitFor();
      await page.getByRole("heading", { name: "Do I need to do anything?" }).waitFor();
      await page.getByRole("button", { name: /Back to forecast/ }).click();
      await page.getByRole("heading", { name: "Your places" }).waitFor();
      await page.getByRole("button", { name: "South Africa" }).click();
      await page.getByText("Cape Town trip").waitFor();
      await page.getByRole("button", { name: "Australia" }).click();
      await page.locator("a.place-card").filter({ hasText: "Australia weather warnings" }).waitFor();
      await page.getByRole("button", { name: "United Kingdom" }).click();
      await page.getByRole("button", { name: "BBC daylight" }).click();
      assert.equal(await page.locator("html").getAttribute("data-theme"), "bbc");
      await page.getByRole("button", { name: "Open sky" }).click();
      await page.getByRole("button", { name: "Ask: can I do my food shop online today?" }).click();
      await page.locator(".ask-answer").waitFor();
      await page.locator('a[href="#places"]:visible').first().click();
      await page.getByRole("searchbox").fill("HSBC");
      await page.getByRole("link", { name: /HSBC/ }).first().waitFor();
      await context.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
});
