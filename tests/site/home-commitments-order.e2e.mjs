// Home commitments (page-home R5): the big line of each card starts rising after the card to its left has. The fourth card once
// started together with the first (owner 2026-12-21, "motion của các khối này trên pc ko theo thứ tự mà user mong đợi").
// Run: pnpm dev, then BASE_URL=http://127.0.0.1:8787 node tests/site/home-commitments-order.e2e.mjs
import assert from "node:assert/strict";
import { BASE_URL, launchBrowser, MOTION, openPage, scrollByDistance, viewportAt } from "./harness.mjs";

const browser = await launchBrowser();
try {
  for (const [width, height, columns] of [[1440, 900, 4], [1100, 800, 2], [412, 915, 2]]) {
    const { context, page } = await openPage(browser, viewportAt(width, height), MOTION);
    await page.goto(`${BASE_URL}/`, { waitUntil: "load" });
    await page.waitForFunction(() => document.documentElement.classList.contains("motion-ready"));
    // The frame in which each card's line has left its waiting place under the card's own edge.
    await page.evaluate(() => {
      const w = /** @type {any} */ (window);
      const cards = [...document.querySelectorAll("#nang-luc .service-portal")].map((card) => ({ card, line: card.querySelector(".portal-line") }));
      const place = ({ card, line }) => line.getBoundingClientRect().top - card.getBoundingClientRect().top;
      const waiting = cards.map(place);
      w.starts = cards.map(() => null);
      let frame = 0;
      const look = () => {
        frame += 1;
        cards.forEach((entry, i) => { if (w.starts[i] === null && Math.abs(place(entry) - waiting[i]) > 1) w.starts[i] = frame; });
        if (w.starts.includes(null)) requestAnimationFrame(look);
      };
      look();
    });
    const distance = await page.evaluate(() => document.querySelector("#nang-luc .service-portal:last-of-type").getBoundingClientRect().bottom - innerHeight / 2);
    await page.mouse.move(width / 2, height / 2);
    await scrollByDistance(page, distance, { step: 120 });
    await page.waitForFunction(() => !(/** @type {any} */ (window).starts.includes(null)));
    const starts = await page.evaluate(() => /** @type {any} */ (window).starts);
    assert.equal(starts.length, 4, `${width}px: four commitment cards`);
    starts.forEach((start, i) => {
      if (i % columns) assert(start > starts[i - 1], `${width}px: card ${i + 1} starts after card ${i}, got frames ${starts}`);
    });
    await context.close();
  }
  console.log("home-commitments-order e2e PASS");
} finally {
  await browser.close();
}
