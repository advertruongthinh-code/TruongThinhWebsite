import assert from "node:assert/strict";
import process from "node:process";

// A reduced-motion change while the page is open must resume or pause motion without a reload.
const baseUrl = process.env.BASE_URL || "http://127.0.0.1:8787";
const { quietFor } = await import("./harness.mjs");
const { chromium } = await import("playwright");
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_PATH });

try {
  const page = await browser.newPage({ viewport: { width: 360, height: 800 }, reducedMotion: "reduce" });
  await page.goto(`${baseUrl}/advertising-products/`, { waitUntil: "networkidle" });
  const paused = () => page.evaluate(() => document.body.classList.contains("motion-paused"));
  assert.equal(await paused(), true, "reduced motion pauses the page");

  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.waitForFunction(() => !document.body.classList.contains("motion-paused"));
  const frame = page.locator("[data-masonry-cta-slot]").first();
  await frame.scrollIntoViewIfNeeded();
  await page.waitForFunction(() =>
    document.querySelector('[data-masonry-cta-slot][data-masonry-flow-state="running"]'));

  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.waitForFunction(() => document.body.classList.contains("motion-paused"));
  assert.equal(await frame.getAttribute("data-masonry-flow-state"), "paused", "reduce pauses the skeleton again");

  // The suggestion deck of a photo detail stops changing its photos once reduced motion is turned on while the page is open.
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${baseUrl}/advertising-products/?category=office-signs-wayfinding&photo=office-signs-wayfinding-04`, { waitUntil: "load" });
  await page.waitForFunction(() => document.querySelector('[data-masonry-suggestion-image-layer="next"]'), null, { timeout: 20_000 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.waitForFunction(() => !document.querySelector('[data-masonry-suggestion-image-layer="next"]'));
  const slides = () => page.evaluate(() => [...document.querySelectorAll('[data-masonry-suggestion-image-layer="current"]')].map((image) => image.getAttribute("src")));
  const held = await slides();
  await quietFor(page, 6000);
  assert.deepEqual(await slides(), held, "a live reduced-motion change stops the suggestion slideshow");
  console.log("reduced-motion-live: pass");
} finally {
  await browser.close();
}
