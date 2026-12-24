// Home commitments (page-home R5): the big line of each card rises ahead of the card to its right. The fourth card once
// started together with the first (owner 2026-12-21, "motion của các khối này trên pc ko theo thứ tự mà user mong đợi").
// Run: pnpm dev, then BASE_URL=http://127.0.0.1:8787 node tests/site/home-commitments-order.e2e.mjs
import assert from "node:assert/strict";
import { BASE_URL, launchBrowser, MOTION, openPage, scrollByDistance, viewportAt } from "./harness.mjs";

const browser = await launchBrowser();
try {
  for (const [width, height] of [[1440, 900], [1100, 800], [412, 915]]) {
    const { context, page } = await openPage(browser, viewportAt(width, height), MOTION);
    await page.goto(`${BASE_URL}/`, { waitUntil: "load" });
    await page.waitForFunction(() => document.documentElement.classList.contains("motion-ready"));
    // Where each card's line stands under the card's own edge, frame by frame, until all have risen and rested.
    await page.evaluate(() => {
      const w = /** @type {any} */ (window);
      const cards = [...document.querySelectorAll("#nang-luc .service-portal")].map((card) => ({ card, line: card.querySelector(".portal-line") }));
      const places = () => cards.map(({ card, line }) => line.getBoundingClientRect().top - card.getBoundingClientRect().top);
      w.rise = { frames: [places()], tops: cards.map(({ card }) => Math.round(card.getBoundingClientRect().top)), done: false };
      let still = 0;
      const look = () => {
        const now = places();
        const last = w.rise.frames.at(-1);
        still = now.every((place, i) => Math.abs(place - last[i]) < 0.1 && Math.abs(place - w.rise.frames[0][i]) > 1) ? still + 1 : 0;
        w.rise.frames.push(now);
        w.rise.done = still >= 20;
        if (!w.rise.done) requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    });
    const distance = await page.evaluate(() => document.querySelector("#nang-luc .service-portal:last-of-type").getBoundingClientRect().bottom - innerHeight / 2);
    await page.mouse.move(width / 2, height / 2);
    await scrollByDistance(page, distance, { step: 120 });
    await page.waitForFunction(() => /** @type {any} */ (window).rise.done);
    const { frames, tops } = await page.evaluate(() => /** @type {any} */ (window).rise);
    // How much of its own way each line has gone. Two starts can share one late frame; the earlier line is still further on.
    const risen = frames.map((places) => places.map((place, i) => (place - frames[0][i]) / (frames.at(-1)[i] - frames[0][i])));
    const pairs = tops.map((_, i) => i).filter((i) => i && tops[i] === tops[i - 1]);
    assert(pairs.length, `${width}px: no two commitment cards share a row`);
    for (const i of pairs) {
      const ahead = risen.map((row) => row[i - 1] - row[i]);
      assert(Math.min(...ahead) > -0.02 && Math.max(...ahead) > 0.05,
        `${width}px: card ${i + 1} rises after card ${i}, got a lead between ${Math.min(...ahead).toFixed(2)} and ${Math.max(...ahead).toFixed(2)}`);
    }
    await context.close();
  }
  console.log("home-commitments-order e2e PASS");
} finally {
  await browser.close();
}
