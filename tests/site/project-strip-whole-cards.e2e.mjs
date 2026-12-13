// Project strips on Home, Residential and Commercial (page-home R8): from 751px the rail is as wide as the whole fixed-size cards that
// fit, so no card shows a cut sliver at the frame edge (owner report 2026-12-14); the phone rail keeps the next-card peek.
// Run: pnpm dev, then BASE_URL=http://127.0.0.1:8787 node tests/site/project-strip-whole-cards.e2e.mjs
import assert from "node:assert/strict";
import { BASE_URL, launchBrowser } from "./harness.mjs";

const browser = await launchBrowser();
try {
  for (const route of ["", "residential/", "commercial/"]) {
    for (const width of [1920, 1660, 1440, 1280, 1100, 961, 900, 768]) {
      const context = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: "reduce" });
      const page = await context.newPage();
      await page.goto(`${BASE_URL}/${route}`, { waitUntil: "load" });
      const cut = await page.evaluate(() => {
        const track = document.querySelector(".blk-projects__track");
        const edge = track.getBoundingClientRect().right;
        return [...track.children].map((card) => card.getBoundingClientRect())
          .filter((box) => box.left < edge - 1 && box.right > edge + 1)
          .map((box) => `${Math.round(box.left)}-${Math.round(box.right)} vs edge ${Math.round(edge)}`);
      });
      assert.deepEqual(cut, [], `/${route} ${width}px: no project card is cut at the rail edge`);
      await context.close();
    }
  }
  console.log("project-strip-whole-cards e2e PASS");
} finally {
  await browser.close();
}
