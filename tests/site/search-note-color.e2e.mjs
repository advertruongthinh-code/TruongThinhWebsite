// Search bar notices are not black (search-bar Thông báo, owner 2026-11-30): a 500 answer shows "Lỗi tìm kiếm" in `orange`.
// Run: pnpm dev, then BASE_URL=http://127.0.0.1:8787 node --test tests/site/search-note-color.e2e.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { BASE_URL, launchBrowser, openPage } from "./harness.mjs";

const PHONE = { width: 384, height: 724, isMobile: true, hasTouch: true };

test("search-bar notice: the error note text is orange, not the ink of typed text", async () => {
  const browser = await launchBrowser();
  try {
    const { context, page } = await openPage(browser, PHONE);
    await page.route("**/api/search", (route) => route.fulfill({ status: 500, body: "{}" }).catch(() => {}));
    await page.goto(`${BASE_URL}/advertising-products/`, { waitUntil: "load" });
    await page.waitForSelector(".search-bar", { timeout: 20000 });
    await page.waitForFunction(() => !document.documentElement.classList.contains("route-enter") && !document.body.classList.contains("is-transitioning"), null, { timeout: 20000 });
    await page.fill(".search-bar input", "zzqxw");
    await page.press(".search-bar input", "Enter");
    await page.waitForFunction(() => !document.querySelector(".search-bar [data-search-note]")?.hidden, null, { timeout: 15000 });
    const color = await page.evaluate(() => getComputedStyle(document.querySelector(".search-bar [data-search-note]")).color);
    assert.equal(color, "rgb(163, 65, 25)");
    await context.close();
  } finally {
    await browser.close();
  }
});
