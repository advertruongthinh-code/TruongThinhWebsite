// A route visit and F5 reseed the Advertising grid, and the CTA-to-footer gap holds across seeds and filters.
// Run: pnpm dev, then BASE_URL=http://127.0.0.1:8787 node tests/site/advertising-route-footer-p75.e2e.mjs
import assert from "node:assert/strict";
import { BASE_URL as base, assertHealthy, launchBrowser, openPage, untilSettled } from "./harness.mjs";
const browser = await launchBrowser();
try {
  const { page, health } = await openPage(browser, { width: 1567, height: 910 });
  const read = () => ({
    seed: window.TruongThinhMasonry.getBrowseState().seed,
    gap: document.querySelector("footer.site-footer").getBoundingClientRect().top - document.querySelector("[data-masonry-grid-cta]").getBoundingClientRect().bottom,
  });
  await page.goto(`${base}/advertising-products/`, { waitUntil: "networkidle" });
  await page.waitForFunction(() => window.TruongThinhMasonry?.getAdapter?.());
  await untilSettled(page);
  const direct = await page.evaluate(read);
  await page.goto(`${base}/`, { waitUntil: "networkidle" });
  await page.locator('.desktop-nav a[href*="advertising-products"]').click();
  await page.waitForFunction(() => window.TruongThinhMasonry?.getAdapter?.() && !document.body.classList.contains("is-transitioning"));
  await untilSettled(page);
  const routed = await page.evaluate(read);
  console.log({ direct, routed });
  assert.notEqual(routed.seed, direct.seed, "a new route visit creates a fresh random seed");
  assert.ok(Math.abs(routed.gap - direct.gap) <= 1, "new-seed geometry preserves CTA-to-footer gap");
  const filters = await page.locator("[data-masonry-filter]").evaluateAll(nodes => nodes.map(node => node.dataset.masonryFilter));
  for (const category of [...filters, ...filters].filter(value => value !== "all")) {
    await page.locator(`[data-masonry-filter="${category}"]`).click();
    await page.waitForFunction(value => window.TruongThinhMasonry.getBrowseState().category === value, category);
    // Wait for the CTA block to hold still between two reads instead of a fixed 650ms: a busy runner is still transitioning at read time.
    await page.waitForFunction(() => {
      const cta = document.querySelector("[data-masonry-grid-cta]");
      const key = `${cta?.getBoundingClientRect().bottom}:${cta?.offsetHeight}:${document.querySelector("footer.site-footer")?.getBoundingClientRect().top}`;
      const settled = key === window.__ttCtaKey && !cta?.getAnimations().length &&
        !document.querySelector("[data-project-grid]")?.getAnimations({ subtree: true }).length;
      window.__ttCtaKey = key;
      return settled;
    }, null, { polling: 150, timeout: 5_000 });
  }
  const beforeReload = await page.evaluate(read);
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForFunction(() => window.TruongThinhMasonry?.getAdapter?.());
  await untilSettled(page);
  const reloaded = await page.evaluate(read);
  assert.notEqual(reloaded.seed, beforeReload.seed, "F5 reseeds the filtered pool");
  assert.ok(Math.abs(reloaded.gap - beforeReload.gap) <= 1, "F5 preserves CTA-to-footer gap");
  await assertHealthy(page, health);
  console.log(`PASS route footer across ${filters.length} filters`);
} finally { await browser.close(); }
