// Header reel (site-shell R2, owner 2026-12-24): scrolling past 100px and back sweeps the navbar background out of the logo and back into it. However
// fast the state changes, the header ends in the state of the scroll position, leaves no extra layer behind, and its links keep working midway.
// Run: pnpm dev, then BASE_URL=http://127.0.0.1:8787 node --test tests/site/header-reel.e2e.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { assertHealthy, BASE_URL, launchBrowser, openPage, MOTION, watchHealth } from "./harness.mjs";

const scrollTo = (page, y) => page.evaluate((target) => /** @type {any} */ (window).TruongThinhMotion.setLogicalScroll(target), y);
const settled = (page, collapsed) => page.waitForFunction((want) => {
  const header = document.querySelector("[data-site-header]");
  return !document.querySelector(".header-reel") && header.classList.contains("is-collapsed") === want && header.classList.contains("is-brand-color") === want;
}, collapsed, { timeout: 5000 });

for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844, isMobile: true, hasTouch: true }]) {
  test(`site-shell R2: ${viewport.width}px header settles after fast state changes and stays usable midway`, async () => {
    const browser = await launchBrowser();
    try {
      const { page } = await openPage(browser, viewport, MOTION);
      const health = watchHealth(page);
      await page.goto(`${BASE_URL}/`, { waitUntil: "load" });
      await page.waitForFunction(() => !document.documentElement.classList.contains("route-enter"), null, { timeout: 20000 });

      // Turns land at different points of the reel, each driven from the page so they are not slowed by round trips.
      await page.evaluate(async () => {
        const { setLogicalScroll } = /** @type {any} */ (window).TruongThinhMotion;
        for (const frames of [2, 11, 5, 19, 9, 4, 14]) {
          setLogicalScroll(document.querySelector("[data-site-header]").classList.contains("is-collapsed") ? 0 : 400);
          for (let frame = 0; frame < frames; frame += 1) await new Promise(requestAnimationFrame);
        }
      });
      await settled(page, true);
      await scrollTo(page, 0);
      await settled(page, false);

      await scrollTo(page, 400);
      assert.equal(await page.evaluate(() => document.querySelectorAll(".header-reel").length), 1, "the reel runs on a scroll past 100px");
      assert.equal(await page.evaluate(() => document.querySelectorAll("#header-logo, #header-menu-items, [data-menu-open]").length), 3, "the copy adds no second logo, nav or menu target");
      await settled(page, true);
      if (!viewport.isMobile) {
        // Logo click from mid-page (owner 2026-11-29): the header opens once; a stale scroll event must not collapse it back for a frame.
        await page.evaluate(() => {
          const header = document.querySelector("[data-site-header]");
          let collapsed = header.classList.contains("is-collapsed");
          window.__turns = 0;
          new MutationObserver(() => {
            if (header.classList.contains("is-collapsed") === collapsed) return;
            collapsed = !collapsed;
            window.__turns += 1;
          }).observe(header, { attributes: true, attributeFilter: ["class"] });
        });
        await page.click("#header-logo");
        await settled(page, false);
        assert.equal(await page.evaluate(() => window.__turns), 1, "the logo click opens the header once");
        await scrollTo(page, 400);
      } else {
        await scrollTo(page, 0);
      }
      // Midway through the reel the menu button still works.
      await page.click("[data-menu-open]");
      await page.waitForFunction(() => document.body.classList.contains("menu-open"));
      await assertHealthy(page, health);
    } finally {
      await browser.close();
    }
  });
}
