// The late "More suggested results" button sits above the grid inside the section; the CTA cluster and the Kính must move down with the grid
// (advertising-skeleton R6). Regression 2026-11-29: after scrolling during a search, the last skeleton row stuck out below the Kính above the footer.
// Run: pnpm dev, then BASE_URL=http://127.0.0.1:8787 node --test tests/site/advertising-offer-cta.e2e.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { BASE_URL, launchBrowser, openPage, untilSettled } from "./harness.mjs";

const IDS = ["kiosk-posm-01", "kiosk-posm-02", "kiosk-posm-03"];
// Frames sit in the grid, the CTA cluster in the section: when the CTA follows the grid no frame of its batch sticks out below it
// (the 2026-11-29 regression). Returns how far the lowest frame passes the CTA bottom, for the message.
const batchOutside = (page) => page.evaluate(() => {
  const cta = document.querySelector("[data-masonry-grid-cta]").getBoundingClientRect().bottom;
  const frames = Math.max(...[...document.querySelectorAll("[data-masonry-cta-frame]")].map((frame) => frame.getBoundingClientRect().bottom));
  return Math.max(0, Math.round(frames - cta));
});

test("advertising-skeleton R6: the CTA and its batch stay together while the late-results button pushes the grid down, and after it goes", async () => {
  const browser = await launchBrowser();
  try {
    const { context, page } = await openPage(browser, { width: 1440, height: 900 });
    await page.route("**/api/search", async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 3000));
      const body = { status: "ok", inputs: [{ kind: "text", scores: IDS.map((id) => [id, 1, 1]) }] };
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) }).catch(() => {});
    });
    await page.goto(`${BASE_URL}/advertising-products/`, { waitUntil: "load" });
    await page.waitForSelector(".search-bar", { timeout: 20000 });
    await page.waitForFunction(() => !document.documentElement.classList.contains("route-enter") && !document.body.classList.contains("is-transitioning"), null, { timeout: 20000 });
    await page.fill(".search-bar input", "hộp đèn");
    await page.press(".search-bar input", "Enter");
    // Keyword results show at 0.8 s; a scroll after that turns the late answer into the offer button.
    await page.waitForFunction(() => /kết quả/.test(document.querySelector("[data-search-live]")?.textContent || ""), null, { timeout: 5000 });
    await page.mouse.move(720, 600);
    await page.mouse.wheel(0, 300);
    await page.waitForSelector("[data-masonry-offer]", { timeout: 8000 });
    await untilSettled(page);
    assert(await page.evaluate(() => document.querySelector("[data-project-grid]").offsetTop) > 0, "the button pushes the grid down");
    assert.equal(await batchOutside(page), 0, "no frame of the batch sticks out below the CTA with the button");
    await page.click("[data-masonry-offer]");
    await page.waitForFunction(() => !document.querySelector("[data-masonry-offer]"), null, { timeout: 5000 });
    await untilSettled(page);
    assert.equal(await batchOutside(page), 0, "no frame of the batch sticks out below the CTA after the button goes");
    await context.close();
  } finally {
    await browser.close();
  }
});
