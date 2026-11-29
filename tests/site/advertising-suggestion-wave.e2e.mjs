import assert from "node:assert/strict";
import path from "node:path";
process.env.PLAYWRIGHT_BROWSERS_PATH ||= path.resolve(".tooling/browsers");
const { chromium } = await import("playwright");
const browser = await chromium.launch({ headless: true });
try {
  // Phone 780px tall: the last suggestion button sits below the screen edge but must still be pushed along the 0.4s wave (detail R6).
  const page = await browser.newPage({ viewport: { width: 412, height: 780 }, isMobile: true, hasTouch: true });
  await page.goto(`${process.env.BASE_URL || "http://127.0.0.1:8787"}/advertising-products/?photo=kiosk-posm-07`, { waitUntil: "networkidle" });
  await page.waitForSelector("[data-detail-view]:not([hidden]) [data-masonry-suggestion-tag]");
  const pushes = await page.evaluate(async () => {
    const buttons = [...document.querySelectorAll("[data-detail-view]:not([hidden]) [data-masonry-suggestion-tag]")];
    // The whole cluster off screen pauses every clock (detail R6), so scroll until the first button shows and the last stays below.
    const first = buttons[0].getBoundingClientRect();
    scrollBy({ top: first.bottom - innerHeight + 8, behavior: "instant" });
    await new Promise(requestAnimationFrame);
    const t0 = performance.now(), log = [];
    new MutationObserver(records => records.forEach(record => record.addedNodes.forEach(node => {
      if (node.dataset?.masonrySuggestionImageLayer === "next") log.push([buttons.indexOf(record.target), performance.now() - t0]);
    }))).observe(document.body, { childList: true, subtree: true });
    await new Promise(resolve => setTimeout(resolve, 12500));
    return { count: buttons.length, below: buttons.at(-1).getBoundingClientRect().bottom > innerHeight, log };
  });
  assert.ok(pushes.below, "the last suggestion starts below the fold");
  const order = pushes.log.map(([index]) => index);
  assert.deepEqual(order, [...Array(2 * pushes.count).keys()].map(index => index % pushes.count), `wave order ${order}`);
  pushes.log.slice(1).forEach(([index, time], step) => {
    if (index) assert.ok(Math.abs(time - pushes.log[step][1] - 400) < 150, `button ${index} gap ${time - pushes.log[step][1]}`);
  });
  console.log(`suggestion wave: ${pushes.count} buttons push in order, 0.4s apart, including below the fold`);
} finally {
  await browser.close();
}
