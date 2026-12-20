// Page heroes on phones and tablets (detail-pages R1, owner 2026-12-14): on its side every page hero is exactly one screen with the
// title and the scroll cue inside it, and the About cue sits as far from the hero bottom as the Residential cue.
// Hard gate (card #1672): title and cue on screen; the one-screen hero and the equal cue gap are soft-gate baselines.
// Run: pnpm dev, then BASE_URL=http://127.0.0.1:8787 node tests/site/hero-fit-screen.e2e.mjs
import assert from "node:assert/strict";
import { BASE_URL, SOFT, launchBrowser } from "./harness.mjs";

const pages = ["/", "/about/", "/residential/", "/commercial/"];
const browser = await launchBrowser();
try {
  for (const [width, height] of [[844, 390], [915, 412], [667, 375], [390, 844], [980, 700]]) {
    const context = await browser.newContext({ viewport: { width, height }, isMobile: true, hasTouch: true, reducedMotion: "reduce" });
    const cueGaps = {};
    for (const route of pages) {
      const page = await context.newPage();
      await page.goto(`${BASE_URL}${route}`, { waitUntil: "load" });
      await page.waitForFunction(() => document.documentElement.classList.contains("motion-ready"));
      const read = await page.evaluate(() => {
        const hero = document.querySelector(".hero").getBoundingClientRect();
        const title = document.querySelector(".hero h1").getBoundingClientRect();
        const cue = document.querySelector(".hero .scroll-cue").getBoundingClientRect();
        return { hero: hero.height, titleBottom: title.bottom, cueBottom: cue.bottom, cueGap: hero.bottom - cue.bottom };
      });
      const label = `${width}x${height} ${route}`;
      if (SOFT) {
      if (width > height) assert.ok(read.hero <= height + 0.5, `${label}: hero one screen ${JSON.stringify(read)}`);
      }
      assert.ok(read.titleBottom <= height && read.cueBottom <= height, `${label}: title and cue on screen ${JSON.stringify(read)}`);
      cueGaps[route] = read.cueGap;
      await page.close();
    }
    if (SOFT) {
    assert.ok(Math.abs(cueGaps["/about/"] - cueGaps["/residential/"]) <= 1, `${width}x${height}: About cue gap like Residential ${JSON.stringify(cueGaps)}`);
    }
    await context.close();
  }
  console.log("hero-fit-screen e2e PASS");
} finally {
  await browser.close();
}
