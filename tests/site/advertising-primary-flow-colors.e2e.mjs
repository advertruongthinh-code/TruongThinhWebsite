// The primary image-wait Flow carries the image's own 4 colors, the batch below the CTA keeps the preset (advertising-skeleton R3, owner 2026-10-31).
// PC and phone (A04s viewport) alike (progressive-loading R9, owner 2026-11-29).
// Run: pnpm dev, then BASE_URL=http://127.0.0.1:8787 node tests/site/advertising-primary-flow-colors.e2e.mjs
import assert from "node:assert/strict";
import path from "node:path";
import { pathToFileURL } from "node:url";
process.env.PLAYWRIGHT_BROWSERS_PATH ||= path.resolve(".tooling/browsers");
const { chromium } = await import("playwright");
const { MEDIA_COLORS } = await import(pathToFileURL(path.resolve("src/site/media-lib/colors.mjs")));
const base = process.env.BASE_URL || "http://127.0.0.1:8787";
const browser = await chromium.launch({ headless: true, executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH });
try {
  for (const [label, device] of [["PC", { viewport: { width: 1440, height: 900 } }], ["phone", { viewport: { width: 384, height: 800 }, isMobile: true, hasTouch: true }]]) {
  const page = await browser.newPage(device);
  await page.goto(`${base}/advertising-products/`, { waitUntil: "load" });
  const link = page.locator("[data-masonry-card] > a").first();
  await link.waitFor();
  // Keep the primary image from arriving so the image-wait Flow stays on the frame during the check.
  await page.route("**/assets/content/**", async (route) => {
    if (route.request().resourceType() === "image") await new Promise((resolve) => setTimeout(resolve, 6000));
    await route.continue().catch(() => {});
  });
  await link.click();
  const frame = page.locator("[data-detail-view] [data-masonry-loading-skeleton]").first();
  await frame.waitFor({ state: "attached", timeout: 10_000 });
  const { colors, src } = await frame.evaluate((node) => {
    const view = node.closest("[data-detail-view]");
    const image = view.querySelector("[data-detail-image]");
    return { colors: node.dataset.masonryFlowColors, src: image?.getAttribute("src") || "" };
  });
  const key = src.split("/").pop().replace(/(?:-(?:240|480|960|1600|2048))?\.\w+$/, "");
  assert.ok(MEDIA_COLORS[key], `primary media has colours: ${src}`);
  assert.equal(colors, MEDIA_COLORS[key].slice(1, 5).join(" "), `${label}: primary Flow uses the image's four colours`);
  const batch = await page.evaluate(() => [...document.querySelectorAll("[data-masonry-cta-frame]")]
    .filter((node) => node.dataset.masonryFlowColors).length);
  assert.equal(batch, 0, `${label}: batch frames under the CTA keep the presets`);
  await page.close();

  }
  console.log("advertising primary Flow colours passed");
} finally {
  await browser.close();
}
