// hero-typography R6: white text on an image has a two-layer D shadow, the mask is widened for the 12px halo (hero shadow since owner 2026-11-01); ink text
// on paper (Advertising products hero) has no shadow.
import assert from "node:assert/strict";
import { BASE_URL, VIEWPORTS, launchBrowser, openPage } from "../harness.mjs";

const SHADOW_D = "rgba(0, 0, 0, 0.5) 0px 0px 2px, rgba(0, 0, 0, 0.4) 0px 0px 12px";
const withShadow = [
  { route: "", selectors: [".hero h1", ".hero [data-scroll-cue]", ".portal-copy strong", ".legacy-copy h2", ".legacy-copy > p"] },
  // Residential and Commercial type portals have no link and reuse the commitment card (owner 2026-11-22, 2469d106).
  { route: "residential/", selectors: [".hero h1", ".detail-cta h2", ".detail-cta p"] },
  { route: "commercial/", selectors: [".hero h1", ".detail-cta h2", ".detail-cta p"] },
  // The About CTA has no paragraph since the About redesign: its Zalo label is the white text under the title.
  { route: "about/", selectors: [".hero h1", ".detail-cta h2", ".detail-cta .portal-subtitle"] },
];
const withoutShadow = [
  { route: "advertising-products/", selectors: [".hero h1", ".detail-cta[data-masonry-grid-cta] h2"] },
];

const failures = [];
const browser = await launchBrowser();
try {
  const { page } = await openPage(browser, VIEWPORTS.desktop, { reducedMotion: "reduce" });
  const read = (selector) => page.evaluate((selector) => {
    const el = document.querySelector(selector);
    if (!el) return null;
    const style = getComputedStyle(el);
    // Line mask inside the text block: clip-path must leave the full 12px halo on each edge.
    const mask = el.querySelector(".hero-line-mask, .line-mask, .detail-hero-line-mask, .motion-line-mask");
    const clip = mask ? getComputedStyle(mask).clipPath : null;
    return { shadow: style.textShadow, clip };
  }, selector);

  for (const { route, selectors } of withShadow) {
    await page.goto(`${BASE_URL}/${route}`, { waitUntil: "load" });
    await page.evaluate(() => document.fonts.ready);
    for (const selector of selectors) {
      const got = await read(selector);
      if (!got) failures.push(`/${route} ${selector}: not found`);
      else if (got.shadow !== SHADOW_D) failures.push(`/${route} ${selector}: text-shadow "${got.shadow}"`);
      else if (got.clip && got.clip !== "none") {
        const insets = [...got.clip.matchAll(/-?[\d.]+px/g)].map((m) => Number.parseFloat(m[0]));
        // negative inset: each edge extends beyond the box by at least the halo radius.
        if (insets.length && insets.some((v) => v > -12)) failures.push(`/${route} ${selector}: mask clip "${got.clip}" cuts the 12px halo`);
      }
    }
  }
  for (const { route, selectors } of withoutShadow) {
    await page.goto(`${BASE_URL}/${route}`, { waitUntil: "load" });
    for (const selector of selectors) {
      const got = await read(selector);
      if (!got) failures.push(`/${route} ${selector}: not found`);
      else if (got.shadow !== "none") failures.push(`/${route} ${selector}: expected no text-shadow, got "${got.shadow}"`);
    }
  }
} finally {
  await browser.close();
}
assert.deepEqual(failures, [], `hero text shadow failures:\n${failures.join("\n")}`);
console.log("hero-text-shadow: PASS");
