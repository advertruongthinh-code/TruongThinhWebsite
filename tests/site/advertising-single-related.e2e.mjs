import assert from "node:assert/strict";
import path from "node:path";
process.env.PLAYWRIGHT_BROWSERS_PATH ||= path.resolve(".tooling/browsers");
const { chromium } = await import("playwright");
const { SOFT, quietFor } = await import("./harness.mjs");
// The detail view keeps finite photo animations restarting, so untilSettled never sees it at rest: wait instead until the
// primary, the suggestion and the related card hold their boxes for 10 frames in a row.
const untilStill = (page) => page.evaluate(async () => {
  const boxes = () => JSON.stringify([".detail-view__primary", "[data-masonry-suggestion-card]", "[data-masonry-related-card]"]
    .map((selector) => document.querySelector(selector)?.getBoundingClientRect()));
  for (let still = 0, last = boxes(), turn = 0; still < 10; turn += 1) {
    if (turn >= 600) throw new Error(`detail boxes never held still: ${last}`);
    await new Promise(requestAnimationFrame);
    const now = boxes();
    still = now === last ? still + 1 : 0;
    last = now;
  }
});
const browser = await chromium.launch({ headless: true });
const hero = "signage-raised-letters-02";
const tag = "product-signage-raised-letters-product-12";
try {
  for (const locale of ["vi", "en"]) {
    const page = await browser.newPage({ viewport: { width: 1569, height: 912 } });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(`${process.env.BASE_URL || "http://127.0.0.1:8787"}${locale === "en" ? "/en" : ""}/advertising-products/?category=signage-raised-letters&photo=${hero}&tag=${tag}`, { waitUntil: "domcontentloaded" });
    const button = page.locator(`[data-masonry-suggestion-tag="${tag}"]`);
    await button.waitFor();
    // A direct load keeps the route veil over the page until mount; a click before that makes Playwright scroll to retry.
    await page.waitForFunction(() => !document.documentElement.classList.contains("route-enter") && !document.body.classList.contains("is-transitioning"));
    await untilStill(page);
    const snapshot = () => page.evaluate(() => {
      const primary = document.querySelector(".detail-view__primary").getBoundingClientRect();
      const grid = document.querySelector(".detail-view__related-grid");
      const card = grid.querySelector('[data-masonry-related-card="signage-raised-letters-12"]')?.getBoundingClientRect();
      return {
        primary: { x: primary.x, y: primary.y, width: primary.width, height: primary.height },
        card: card && { x: card.x, y: card.y },
        suggestion: (() => { const r = document.querySelector("[data-masonry-suggestion-card]")?.getBoundingClientRect(); return r && { x: r.x, y: r.y, bottom: r.bottom }; })(),
        count: grid.querySelectorAll("figure:not([hidden])").length,
        slots: [...document.querySelectorAll("[data-masonry-suggestion-tag]")].map(e => {
          const r = e.getBoundingClientRect();
          return [e.dataset.masonrySuggestionTag, r.x, r.y, r.width, r.height];
        }),
        photo: (new URL(location.href).pathname.match(/\/p\/([^/]+)\/$/)?.[1] ?? null),
      };
    });
    const initial = await snapshot();
    for (let iteration = 0; iteration < 3; iteration++) {
      await button.click();
      await page.waitForFunction((tag) => document.querySelector(`[data-masonry-suggestion-tag="${tag}"]`)?.getAttribute("aria-pressed") === "false", tag);
      await untilStill(page);
      assert.equal(await button.getAttribute("aria-pressed"), "false");
      await button.click();
      await page.waitForFunction((tag) => document.querySelector(`[data-masonry-suggestion-tag="${tag}"]`)?.getAttribute("aria-pressed") === "true"
        && document.querySelectorAll(".detail-view__related-grid figure:not([hidden])").length === 1
        && document.querySelector('[data-masonry-related-card="signage-raised-letters-12"]'), tag);
      await untilStill(page);
      const settled = await snapshot();
      assert.equal(settled.count, 1);
      assert.equal(settled.photo, hero);
      assert.ok(settled.card.x > settled.primary.x + settled.primary.width);
      // Owner px baselines (primary and suggestion boxes unchanged, 35px gap, no late jump) run only in the soft gate (TT_SOFT=1).
      if (SOFT) {
        assert.deepEqual(settled.primary, initial.primary);
        assert.deepEqual(settled.slots, initial.slots);
        // advertising-detail R5 (owner 2026-11-22): the suggestion is pinned at the top of column four, so the one related card follows it one
        // 35px gap lower in the same column.
        assert.ok(Math.abs(settled.suggestion.y - settled.primary.y) < 0.5 && Math.abs(settled.card.x - settled.suggestion.x) < 0.5);
        assert.ok(Math.abs(settled.card.y - (settled.suggestion.bottom + 35)) < 0.5, JSON.stringify(settled));
        await quietFor(page, 500);
        assert.deepEqual((await snapshot()).card, settled.card, "No second jump after motion settles");
      }
    }
    await page.setViewportSize({ width: 820, height: 912 });
    await page.waitForFunction(() => {
      const primary = document.querySelector(".detail-view__primary").getBoundingClientRect();
      const card = document.querySelector('[data-masonry-related-card="signage-raised-letters-12"]')?.getBoundingClientRect();
      return card && card.y > primary.y + primary.height;
    });
    await untilStill(page);
    const narrow = await snapshot();
    assert.ok(narrow.card.y > narrow.primary.y + narrow.primary.height);
    assert.deepEqual(errors, []);
    console.log(`${locale}: 3 toggle cycles keep column 4 under the suggestion; resize moves related below primary`);
    await page.close();
  }
} finally {
  await browser.close();
}
