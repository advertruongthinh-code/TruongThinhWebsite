// Touch header clearance (site-shell, owner 2026-12-14, B5): the touch header always shows, so every picture, card, frame and
// paragraph on a page without masonry fits the room under it, upright or on its side, and can be seen whole at one scroll spot.
// The About timeline and the news list have their own layouts (About session) and are left out.
// Run: pnpm dev, then BASE_URL=http://127.0.0.1:8787 node tests/site/header-clearance.e2e.mjs
import assert from "node:assert/strict";
import { BASE_URL, SHOWN, frames, launchBrowser, openPage } from "./harness.mjs";

const pages = ["/", "/about/", "/residential/", "/commercial/", "/en/", "/en/about/", "/projects/can-ho-go-soi/", "/news/chon-tu-bep/", "/privacy/"];
const browser = await launchBrowser();
try {
  for (const [width, height] of [[844, 390], [915, 412], [667, 375], [390, 844], [360, 780]]) {
    const context = await browser.newContext({ viewport: { width, height }, isMobile: true, hasTouch: true, reducedMotion: "reduce" });
    for (const route of pages) {
      const page = await context.newPage();
      await page.goto(`${BASE_URL}${route}`, { waitUntil: "load" });
      await page.waitForFunction(() => document.documentElement.classList.contains("motion-ready"));
      const hidden = await page.evaluate(() => {
        const room = innerHeight - document.querySelector("[data-site-header]").getBoundingClientRect().height;
        const UNIT = "picture, img, video, .media-frame, figure, article, a[class*=card], .service-portal, p, h1, h2, h3, li, blockquote";
        // A unit's content spans its children, so a card's stagger padding or a stretched grid row does not count.
        const span = (el) => {
          const kids = [...el.children].map((k) => k.getBoundingClientRect()).filter((r) => r.height > 0);
          return kids.length ? Math.max(...kids.map((r) => r.bottom)) - Math.min(...kids.map((r) => r.top)) : el.getBoundingClientRect().height;
        };
        const units = [...document.querySelector("main").querySelectorAll(UNIT)]
          .filter((el) => !el.closest(".hero, .about-journey, .blk-news-list, [hidden]") && getComputedStyle(el).display !== "none" && span(el) > room + 1);
        return units.filter((el) => !units.some((k) => k !== el && el.contains(k)))
          .map((el) => `${el.tagName.toLowerCase()}.${[...el.classList].slice(0, 2).join(".")} ${Math.round(span(el))}>${Math.round(room)}`);
      });
      assert.deepEqual(hidden, [], `${width}x${height} ${route}: every block fits under the touch header`);
      await page.close();
    }
    await context.close();
  }
  // A photo detail has no hero, so its header stays collapsed and the primary photo sits right under it (advertising-detail R10):
  // after scrolling down and back to the top the photo is still shown below the header; back on the masonry at the top the
  // tall header returns on PC. Runs with reduced motion (openPage default); the old test ran with motion.
  for (const viewport of [{ width: 390, height: 844, isMobile: true, hasTouch: true }, { width: 1440, height: 900 }]) {
    const { context, page } = await openPage(browser, viewport);
    await context.addInitScript(SHOWN);
    await page.goto(`${BASE_URL}/advertising-products/?category=kiosk-posm&photo=kiosk-posm-07`, { waitUntil: "load" });
    await page.waitForFunction(() => /** @type {HTMLElement | null} */ (document.querySelector("[data-detail-view]"))?.dataset.detailLayout);
    const label = `${viewport.width}x${viewport.height}`;
    // Native scroll (reduced motion has no smooth scroller); a short page stops at its end.
    const scrollTo = async (y) => {
      // CI once never reached the spot after a single scroll (run 51501115925), probably undone by the detail placing itself as it mounts: scroll until it holds.
      await page.waitForFunction((top) => {
        if (Math.abs(scrollY - Math.min(top, document.documentElement.scrollHeight - innerHeight)) < 2) return true;
        window.scrollTo(0, top);
        return false;
      }, y);
      await frames(page, 2);
    };
    await scrollTo(400);
    await scrollTo(0);
    // The photo settles a moment after the scroll lands: wait for the state, at most 10s.
    const shown = await page.waitForFunction(() => /** @type {any} */ (window).__isShown(document.querySelector("[data-detail-hero]")), null, { timeout: 10_000 }).then(() => true, () => false);
    assert.ok(shown, `${label}: the detail photo is shown after scrolling down and back to the top`);
    const box = (selector) => page.evaluate((s) => document.querySelector(s).getBoundingClientRect().toJSON(), selector);
    const [header, hero] = [await box("[data-site-header]"), await box("[data-detail-hero]")];
    assert.ok(header.bottom <= hero.top + 1, `${label}: the header covers the top of the detail photo ${JSON.stringify({ header, hero })}`);
    // The touch header keeps one height on both views (only its surface changes), so the tall header returns on PC only.
    if (!viewport.isMobile) {
      await page.keyboard.press("Escape");
      await page.waitForFunction(() => !new URL(location.href).searchParams.has("photo"));
      await scrollTo(0);
      const restored = await page.waitForFunction((height) => document.querySelector("[data-site-header]").getBoundingClientRect().height > height + 1,
        header.height, { timeout: 10_000 }).then(() => true, () => false);
      assert.ok(restored, `${label}: the masonry at the top restores the tall header`);
    }
    await context.close();
  }
  console.log("header-clearance e2e PASS");
} finally {
  await browser.close();
}
