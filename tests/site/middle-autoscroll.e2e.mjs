import assert from "node:assert/strict";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { frames, quietFor } from "./harness.mjs";

// docs/designs/site/scroll-feel.md R6: Chrome-style middle-mouse autoscroll while Locomotive runs.
// Run: pnpm dev, then BASE_URL=http://127.0.0.1:8787 node tests/site/middle-autoscroll.e2e.mjs
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const baseUrl = process.env.BASE_URL || "http://127.0.0.1:8787";
process.env.PLAYWRIGHT_BROWSERS_PATH ||= path.join(root, ".tooling/browsers");
const { chromium } = await import("playwright");
const browser = await chromium.launch({ headless: true, executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH });

const open = async (options) => {
  const page = await browser.newPage(options);
  await page.goto(`${baseUrl}/`, { waitUntil: "load" });
  await page.waitForFunction(() => document.documentElement.classList.contains("motion-ready"));
  // Wait for lazy images and sections to finish loading so Locomotive's scroll limit is long enough.
  await page.waitForLoadState("networkidle");
  return page;
};
const scrollY = (page) => page.evaluate(() => window.TruongThinhMotion.getLogicalScroll());
const origin = (page) => page.locator(".autoscroll-origin").count();
// Empty point at the screen center: not on a link, button or input.
const blank = (page) => page.evaluate(() => {
  for (let y = 300; y < 800; y += 20) for (let x = 200; x < 1200; x += 40) {
    const element = document.elementFromPoint(x, y);
    if (element && !element.closest("a[href], button, input, textarea, select, label, dialog, [contenteditable]")) return { x, y };
  }
  return null;
});
// The logical scroll drifts less than 1px over 30 frames in a row (inertia tails move under 1px a frame).
const rest = async (page) => {
  let anchor = await scrollY(page);
  for (let still = 0; still < 30;) {
    await frames(page, 1);
    const current = await scrollY(page);
    if (Math.abs(current - anchor) < 1) still += 1;
    else [anchor, still] = [current, 0];
  }
  return scrollY(page);
};

try {
  const page = await open({ viewport: { width: 1440, height: 900 } });
  const point = await blank(page);
  assert.ok(point, "a blank point exists on the home page");

  // Sticky mode: release immediately, the page scrolls toward the mouse.
  await page.evaluate(() => /** @type {any} */ (window).TruongThinhMotion.setLogicalScroll(0));
  await rest(page);
  await page.mouse.move(point.x, point.y);
  await page.mouse.down({ button: "middle" });
  await page.mouse.up({ button: "middle" });
  assert.equal(await origin(page), 1, "sticky press shows the origin icon");
  await page.mouse.move(point.x, point.y + 116);
  await page.waitForFunction(() => /** @type {any} */ (window).TruongThinhMotion.getLogicalScroll() > 800, null, { timeout: 10_000 });
  const cursor = await page.evaluate(() => document.documentElement.dataset.autoscroll);
  assert.equal(cursor, "down", "cursor points down");

  // Wheel scroll stops it: the icon disappears, the page stops after inertia.
  await page.mouse.wheel(0, 1);
  await page.locator(".autoscroll-origin").waitFor({ state: "detached", timeout: 2_000 }).catch(() => {});
  assert.equal(await origin(page), 0, "wheel removes the origin icon");
  const stopped = await rest(page);
  // Nothing may move during the window.
  await quietFor(page, 500);
  assert.ok(Math.abs((await scrollY(page)) - stopped) < 1, "page stays still after a wheel stop");
  console.log("PASS sticky scroll, wheel stop");

  // Press and hold, drag up, then release: scrolls up while held, stops on release. The page has scrolled, so find an empty point again:
  // the old point may land on a link, and a middle click on a link does not start autoscroll.
  const holdPoint = await blank(page);
  assert.ok(holdPoint, "a blank point exists after the sticky run");
  await page.mouse.move(holdPoint.x, holdPoint.y);
  await page.mouse.down({ button: "middle" });
  await page.mouse.move(holdPoint.x, holdPoint.y - 116, { steps: 4 });
  await page.waitForFunction((from) => /** @type {any} */ (window).TruongThinhMotion.getLogicalScroll() < from - 200, stopped, { timeout: 5_000 }).catch(() => {});
  const held = await scrollY(page);
  assert.ok(held < stopped - 200, `hold-drag scrolls up, ${stopped} -> ${held}`);
  await page.mouse.up({ button: "middle" });
  assert.equal(await origin(page), 0, "releasing after a drag stops");
  console.log("PASS hold-drag");

  // Stop with the left mouse button (triggers nothing underneath) and with a key.
  const url = page.url();
  // The page has scrolled since the first point was found: find an empty point again so the click lands on no link.
  const stopPoint = await blank(page);
  await page.mouse.move(stopPoint.x, stopPoint.y);
  await page.mouse.down({ button: "middle" });
  await page.mouse.up({ button: "middle" });
  await page.mouse.click(stopPoint.x, stopPoint.y);
  assert.equal(await origin(page), 0, "left click stops");
  assert.equal(page.url(), url, "the stopping click does not navigate");
  await page.mouse.down({ button: "middle" });
  await page.mouse.up({ button: "middle" });
  await page.keyboard.press("Shift");
  assert.equal(await origin(page), 0, "a key press stops");
  console.log("PASS click and key stop");

  // A middle click on a link does not start; locked logical scroll (viewer, menu) does not either.
  await page.evaluate(() => window.TruongThinhMotion.setLogicalScroll(0));
  const link = await page.locator("a[href]:visible").first().boundingBox();
  await page.mouse.move(link.x + link.width / 2, link.y + link.height / 2);
  await page.mouse.down({ button: "middle" });
  assert.equal(await origin(page), 0, "middle press on a link keeps the browser default");
  await page.mouse.up({ button: "middle" });
  await page.evaluate(() => window.TruongThinhMotion.lockLogicalScroll());
  await page.mouse.move(point.x, point.y);
  await page.mouse.down({ button: "middle" });
  await page.mouse.up({ button: "middle" });
  assert.equal(await origin(page), 0, "locked scroll does not start");
  await page.evaluate(() => window.TruongThinhMotion.unlockLogicalScroll());
  console.log("PASS link and lock");

  // Below 981px and with reduced motion the page scrolls natively, autoscroll does not start itself.
  for (const options of [{ viewport: { width: 390, height: 844 } }, { viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" }]) {
    const other = await open(options);
    const spot = await blank(other) || { x: 100, y: 400 };
    await other.mouse.move(spot.x, spot.y);
    await other.mouse.down({ button: "middle" });
    await other.mouse.up({ button: "middle" });
    assert.equal(await origin(other), 0, `no custom autoscroll for ${JSON.stringify(options)}`);
    await other.close();
  }
  console.log("PASS native fallback");

} finally {
  await browser.close();
}
