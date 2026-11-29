// Home News rotation (news R4, owner 2026-11-29): 3 cells at every width, each pushes to the next free post of the shuffled set after 8s
// in a 0.4s wave, no post in two cells, block height steady; a mouse on one post pauses that cell only; reduced motion only shuffles.
import assert from "node:assert/strict";
import { BASE_URL, VIEWPORTS, launchBrowser, openPage } from "./harness.mjs";

const shown = () => [...document.querySelectorAll(".home-news__cell")]
  .map((cell) => [...cell.querySelectorAll(".home-news__item:not([hidden])")].map((link) => link.getAttribute("href")));

// Logs each post added to a cell for `ms`, with the block height before and after.
const watch = (ms) => new Promise((resolve) => {
  const t0 = performance.now(), log = [], cells = [...document.querySelectorAll(".home-news__cell")];
  const block = document.querySelector(".home-news");
  const before = block.getBoundingClientRect().height;
  const observer = new MutationObserver((records) => records.forEach((record) => record.addedNodes.forEach((node) => {
    if (node.classList?.contains("home-news__item") && cells.includes(record.target)) log.push([cells.indexOf(record.target), performance.now() - t0]);
  })));
  observer.observe(block, { childList: true, subtree: true });
  setTimeout(() => { observer.disconnect(); resolve({ log, before, after: block.getBoundingClientRect().height }); }, ms);
});

const browser = await launchBrowser();
try {
  for (const [name, viewport] of Object.entries({ desktop: VIEWPORTS.desktop, a04s: VIEWPORTS.a04s })) {
    const { context, page } = await openPage(browser, viewport);
    try {
      await page.goto(`${BASE_URL}/`, { waitUntil: "load" });
      await page.waitForSelector(".home-news__grid[data-rotator]");
      await page.locator(".home-news").scrollIntoViewIfNeeded();
      const first = await page.evaluate(shown);
      assert.equal(first.length, 3, `${name}: 3 cells`);
      assert.ok(first.every((cell) => cell.length === 1), `${name}: one post per cell at rest`);
      // 10.5s: the third push (from 8.8s, 0.9s long) has finished.
      const { log, before, after } = await page.evaluate(watch, 10500);
      assert.deepEqual(log.map(([cell]) => cell), [0, 1, 2], `${name}: wave order ${JSON.stringify(log)}`);
      assert.ok(log[0][1] > 7500, `${name}: first push after 8s`);
      log.slice(1).forEach(([cell, time], step) => assert.ok(Math.abs(time - log[step][1] - 400) < 200, `${name}: cell ${cell} gap`));
      assert.equal(Math.round(after), Math.round(before), `${name}: block height steady`);
      const next = (await page.evaluate(shown)).flat();
      assert.equal(new Set(next).size, 3, `${name}: no post in two cells`);
      assert.ok(next.every((href) => !first.flat().includes(href)), `${name}: a set of 8 shows 3 new posts`);
    } finally {
      await context.close();
    }
  }

  // A mouse on the middle post pauses that cell only.
  {
    const { context, page } = await openPage(browser, VIEWPORTS.desktop);
    try {
      await page.goto(`${BASE_URL}/`, { waitUntil: "load" });
      await page.waitForSelector(".home-news__grid[data-rotator]");
      await page.locator(".home-news").scrollIntoViewIfNeeded();
      await page.locator(".home-news__cell").nth(1).hover();
      const { log } = await page.evaluate(watch, 9500);
      assert.deepEqual(log.map(([cell]) => cell), [0, 2], `hovered cell holds: ${JSON.stringify(log)}`);
      // Keyboard focus keeps holding cell 2 after the mouse leaves it: one source leaving does not release another.
      await page.keyboard.press("Tab");
      await page.locator(".home-news__cell").nth(1).locator(".home-news__item:not([hidden])").focus();
      await page.mouse.move(5, 5);
      const focused = await page.evaluate(watch, 9500);
      assert.ok(!focused.log.some(([cell]) => cell === 1), `focused cell holds after the mouse leaves: ${JSON.stringify(focused.log)}`);
    } finally {
      await context.close();
    }
  }

  // Reduced motion: shuffled once, no push.
  {
    const { context, page } = await openPage(browser, VIEWPORTS.desktop, { reducedMotion: "reduce" });
    try {
      await page.goto(`${BASE_URL}/`, { waitUntil: "load" });
      await page.waitForSelector(".home-news__grid[data-rotator]");
      await page.locator(".home-news").scrollIntoViewIfNeeded();
      const { log } = await page.evaluate(watch, 9000);
      assert.deepEqual(log, [], "reduced motion keeps the posts");
    } finally {
      await context.close();
    }
  }
} finally {
  await browser.close();
}
console.log("home-news-rotation e2e PASS: wave, no duplicates, steady height, per-cell hover pause, reduced motion");
