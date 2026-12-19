// Home commitments (page-home R5): at every width the four cards stay inside their section and the projects strip starts below it.
// From 981 to 1200px the two-row grid kept the shared 100% row, so row 2 spilled under the projects strip (owner report 2026-12-13).
// Run: pnpm dev, then BASE_URL=http://127.0.0.1:8787 node tests/site/home-commitments-layout.e2e.mjs
import assert from "node:assert/strict";
import { BASE_URL, launchBrowser } from "./harness.mjs";

const browser = await launchBrowser();
try {
  for (const [width, height] of [[390, 844], [700, 900], [990, 900], [1024, 768], [1100, 900], [1169, 889], [1200, 900], [1280, 800], [1440, 900]]) {
    const context = await browser.newContext({ viewport: { width, height }, reducedMotion: "reduce" });
    const page = await context.newPage();
    await page.goto(`${BASE_URL}/`, { waitUntil: "load" });
    const state = await page.evaluate(() => {
      const section = document.querySelector("#nang-luc");
      const cards = [...section.querySelectorAll(".service-portal")].map((card) => card.getBoundingClientRect().bottom);
      return {
        sectionBottom: section.getBoundingClientRect().bottom,
        cardsBottom: Math.max(...cards),
        nextTop: section.nextElementSibling.getBoundingClientRect().top,
      };
    });
    assert.ok(state.cardsBottom <= state.sectionBottom + 1, `${width}px: commitment cards stay inside their section ${JSON.stringify(state)}`);
    assert.ok(state.nextTop >= state.cardsBottom - 1, `${width}px: the next block starts below the cards ${JSON.stringify(state)}`);
    await context.close();
  }
  console.log("home-commitments-layout e2e PASS");
} finally {
  await browser.close();
}
