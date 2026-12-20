// Project strips on Home, Residential, Commercial and "Other projects" on a project page (page-home R8, projects R2): one UI site-wide.
// PC with a mouse from 1024px follows Espacio's home slider (owner 2026-12-15): the first card starts at the page gutter from the window
// edge (35px, 25px to 1200px), the rail runs to the right window edge so the last card in view is cut, 300 x 420px cards with 70px gaps
// and even cards 180px lower (300 x 400px, 50px, 120px to 1200px).
// Up to 1023px from 751px every page, project pages included, shows the same 200 x 300px cards, 50px gaps and 120px drops, and the rail
// is as wide as the whole cards that fit, so no card shows a cut sliver (owner 2026-12-14, 2026-12-19).
// Run: pnpm dev, then BASE_URL=http://127.0.0.1:8787 node tests/site/soft/project-strip-whole-cards.e2e.mjs
import assert from "node:assert/strict";
import { BASE_URL, launchBrowser } from "../harness.mjs";

const browser = await launchBrowser();
try {
  for (const route of ["", "residential/", "commercial/", "en/projects/cosmetics-store/"]) {
    for (const width of [1920, 1440, 1280, 1100, 1024, 961, 900, 768]) {
      const context = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: "reduce" });
      const page = await context.newPage();
      await page.goto(`${BASE_URL}/${route}`, { waitUntil: "load" });
      const s = await page.evaluate(() => {
        const track = document.querySelector(".blk-projects__track");
        const { left, right: edge } = track.getBoundingClientRect();
        const media = [...track.querySelectorAll(".project-card__media")].map((el) => el.getBoundingClientRect());
        const boxes = [...track.children].map((card) => card.getBoundingClientRect());
        return {
          vw: document.documentElement.clientWidth,
          edge,
          first: { left: media[0].left, w: media[0].width, h: media[0].height },
          gap: media[1].left - media[0].right,
          drop: media[1].top - media[0].top,
          cut: boxes.filter((box) => box.left < edge - 1 && box.right > edge + 1).length,
          whole: boxes.filter((box) => box.left >= left - 1 && box.right <= edge + 1).length,
        };
      });
      const label = `/${route} ${width}px`;
      if (width >= 1024) {
        const wide = width > 1200;
        const want = { left: wide ? 35 : 25, w: 300, h: wide ? 420 : 400, gap: wide ? 70 : 50, drop: wide ? 180 : 120 };
        const got = { left: s.first.left, w: s.first.w, h: s.first.h, gap: s.gap, drop: s.drop };
        for (const key of Object.keys(want)) assert.ok(Math.abs(got[key] - want[key]) <= 1, `${label}: ${key} ${JSON.stringify(got)} vs ${JSON.stringify(want)}`);
        assert.ok(Math.abs(s.edge - s.vw) <= 1, `${label}: rail runs to the window edge (${Math.round(s.edge)} vs ${s.vw})`);
      } else {
        // Every page, "Other projects" included, shares the 200 x 300px strip (owner 2026-12-19, duplicate audit pattern A).
        assert.equal(s.cut, 0, `${label}: no project card is cut at the rail edge`);
        assert.deepEqual([Math.round(s.first.w), Math.round(s.first.h), Math.round(s.gap), Math.round(s.drop)], [200, 300, 50, 120], `${label}: shared strip tokens`);
      }
      await context.close();
    }
  }
  console.log("project-strip-whole-cards e2e PASS");
} finally {
  await browser.close();
}
