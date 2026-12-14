// Project strips on Home, Residential and Commercial (page-home R8): from 751px the rail is as wide as the whole fixed-size cards that
// fit, so no card shows a cut sliver at the frame edge (owner report 2026-12-14), and a PC frame from 1280px shows at least five whole
// cards (owner 2026-12-14: "nhiều thẻ trọn hơn, không cắt"); the phone rail keeps the next-card peek.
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
      const { cut, whole } = await page.evaluate(() => {
        const track = document.querySelector(".blk-projects__track");
        const { left, right: edge } = track.getBoundingClientRect();
        const boxes = [...track.children].map((card) => card.getBoundingClientRect());
        return {
          cut: boxes.filter((box) => box.left < edge - 1 && box.right > edge + 1)
            .map((box) => `${Math.round(box.left)}-${Math.round(box.right)} vs edge ${Math.round(edge)}`),
          whole: boxes.filter((box) => box.left >= left - 1 && box.right <= edge + 1).length,
        };
      });
      assert.deepEqual(cut, [], `/${route} ${width}px: no project card is cut at the rail edge`);
      if (width >= 1280) assert.ok(whole >= 5, `/${route} ${width}px: at least five whole cards, got ${whole}`);
      await context.close();
    }
  }
  console.log("project-strip-whole-cards e2e PASS");
} finally {
  await browser.close();
}
