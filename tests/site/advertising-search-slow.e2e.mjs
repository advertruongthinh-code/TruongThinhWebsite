// Slow Worker answer to a text query with no keyword match (advertising-search R6). Kept apart from advertising-search.e2e.mjs so
// the red-before check runs it within its time cap. Regression 2026-11-29: production answered a new query in 1.4 to 6 s and the
// bar gave up at 3 s with "Search error".
// Run: pnpm dev, then BASE_URL=http://127.0.0.1:8787 node --test tests/site/advertising-search-slow.e2e.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { BASE_URL, launchBrowser, openPage } from "./harness.mjs";

const PHONE = { width: 384, height: 724, isMobile: true, hasTouch: true };
const IDS = ["kiosk-posm-01", "kiosk-posm-02", "kiosk-posm-03"];

test("R6: a slow answer (5 s) to a query with no keyword match still shows its results, with no trouble note", async () => {
  const browser = await launchBrowser();
  try {
    const { context, page } = await openPage(browser, PHONE);
    await page.route("**/api/search", async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 5000));
      const body = { status: "ok", inputs: [{ kind: "text", scores: IDS.map((id) => [id, 1, 1]) }] };
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) }).catch(() => {});
    });
    await page.goto(`${BASE_URL}/advertising-products/`, { waitUntil: "load" });
    await page.waitForSelector(".search-bar", { timeout: 20000 });
    await page.waitForFunction(() => !document.documentElement.classList.contains("route-enter") && !document.body.classList.contains("is-transitioning"), null, { timeout: 20000 });
    await page.fill(".search-bar input", "zzqxw");
    await page.press(".search-bar input", "Enter");
    await page.waitForFunction(() => /3 kết quả cho “zzqxw”/.test(document.querySelector("[data-search-live]")?.textContent || ""), null, { timeout: 9000 });
    assert(await page.evaluate(() => document.querySelector(".search-bar [data-search-note]").hidden), "no trouble note");
    await context.close();
  } finally {
    await browser.close();
  }
});

// Before advertising-inquiry R2 nothing ended this wait: the keyword cards stood there and the visitor was never told.
test("advertising-inquiry R2: no answer in 10 s keeps the keyword cards and says the search has trouble", async () => {
  const browser = await launchBrowser();
  try {
    const { context, page } = await openPage(browser, PHONE);
    await page.route("**/api/search", () => {}); // never answered
    await page.goto(`${BASE_URL}/advertising-products/`, { waitUntil: "load" });
    await page.waitForSelector(".search-bar", { timeout: 20000 });
    await page.waitForFunction(() => !document.documentElement.classList.contains("route-enter") && !document.body.classList.contains("is-transitioning"), null, { timeout: 20000 });
    await page.fill(".search-bar input", "hộp đèn");
    await page.press(".search-bar input", "Enter");
    const line = () => page.evaluate(() => document.querySelector("[data-masonry-summary]")?.textContent);
    await page.waitForFunction(() => /kết quả cho “hộp đèn”/.test(document.querySelector("[data-masonry-summary]")?.textContent || ""), null, { timeout: 5000 });
    const before = await line();
    await page.waitForFunction(() => /Kết quả có thể còn thiếu/.test(document.querySelector(".search-bar__note")?.textContent || ""), null, { timeout: 13000 });
    assert.equal(await line(), before, "the cards stay");
    await context.close();
  } finally {
    await browser.close();
  }
});
