// scroll-feel R6: the middle-mouse autoscroll icon spaces its up arrow, centre dot and down arrow evenly, and evenly from the ring.
// Run: pnpm dev, then BASE_URL=http://127.0.0.1:8787 node --test tests/site/autoscroll-origin-spacing.e2e.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { BASE_URL, launchBrowser, openPage, viewportAt, MOTION } from "./harness.mjs";

test("autoscroll icon: arrow-dot, dot-arrow, arrow-ring gaps are equal", async () => {
  const browser = await launchBrowser();
  const { context, page } = await openPage(browser, viewportAt(1440, 900), MOTION);
  try {
    await page.goto(`${BASE_URL}/`, { waitUntil: "load" });
    await page.waitForFunction(() => document.documentElement.classList.contains("motion-ready"));
    const point = await page.evaluate(() => {
      for (let y = 300; y < 800; y += 20) for (let x = 200; x < 1200; x += 40) {
        const element = document.elementFromPoint(x, y);
        if (element && !element.closest("a[href], button, input, textarea, select, label, dialog, [contenteditable]")) return { x, y };
      }
      return null;
    });
    assert(point, "a blank point exists");
    await page.mouse.move(point.x, point.y);
    await page.mouse.down({ button: "middle" });
    await page.mouse.up({ button: "middle" });
    await page.waitForFunction(() => document.querySelector(".autoscroll-origin svg"));
    const box = await page.evaluate(() => {
      const svg = document.querySelector(".autoscroll-origin svg");
      const ring = svg.querySelector("circle");
      const plain = ({ y, height }) => ({ y, height });
      const dot = plain(svg.querySelectorAll("circle")[1].getBBox());
      const paths = [...svg.querySelectorAll("path")].map((path) => plain(path.getBBox()));
      const half = parseFloat(getComputedStyle(ring).strokeWidth) / 2;
      const ringBox = ring.getBBox();
      return { paths: paths.length, up: paths[0], down: paths.at(-1), dot, ringTop: ringBox.y + half, ringBottom: ringBox.y + ringBox.height - half };
    });
    assert.equal(box.paths, 2, "one path per arrow");
    const gaps = {
      ringUp: box.up.y - box.ringTop,
      upDot: box.dot.y - (box.up.y + box.up.height),
      dotDown: box.down.y - (box.dot.y + box.dot.height),
      downRing: box.ringBottom - (box.down.y + box.down.height),
    };
    const values = Object.values(gaps);
    assert(Math.max(...values) - Math.min(...values) <= 0.5, `gaps differ: ${JSON.stringify(gaps)}`);
    console.log(JSON.stringify(gaps));
  } finally {
    await context.close();
    await browser.close();
  }
});
