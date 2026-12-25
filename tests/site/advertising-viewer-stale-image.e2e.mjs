// The viewer must never show the previous card's photo while the new photo is still loading.
// Run: pnpm dev, then BASE_URL=http://127.0.0.1:8787 node tests/site/advertising-viewer-stale-image.e2e.mjs
// Real Android phone: adb forward tcp:9223 localabstract:chrome_devtools_remote, adb reverse tcp:8790 tcp:8790, then
// DEVICE_CDP=http://127.0.0.1:9223 PROXY_PORT=8790 node tests/site/advertising-viewer-stale-image.e2e.mjs
// (runs once in portrait and once in landscape, device-orientation.mjs)
import assert from "node:assert/strict";
import { createServer } from "node:http";
import path from "node:path";
import { orientationPass, waitForOrientation } from "./device-orientation.mjs";
import { routeWithCache } from "./harness.mjs";

const orientation = await orientationPass();
process.env.PLAYWRIGHT_BROWSERS_PATH ||= path.resolve(".tooling/browsers");
const { chromium } = await import("playwright");
const base = process.env.BASE_URL || "http://127.0.0.1:8787";
// Slow mode holds every image response for a while, so the next card's photo is still loading when the viewer opens.
let slow = false;
// Card B's photo must not be in the page yet when B opens, but a phone's related thumbnail is the very file its detail
// shows (WebP capped at 960, progressive-loading R1). So once card A is chosen, every image first asked for after that
// waits for the release, which comes when card B is open: B is a related card whose thumbnail is still waiting. The wait
// happens in the browser (routeWithCache), not in the proxy: a held proxy answer keeps one of Chrome's 6 sockets for this host,
// and 6 held thumbnails left card A's own photo queued behind them.
const imageFile = /\.(?:jxl|webp|avif|jpe?g|png)$/;
const stemOf = (pathname) => pathname.replace(/(?:-\d+)?\.\w+$/, "");
let holding = false;
const seen = new Set();
const held = new Set();
let release = () => {};
let released = Promise.resolve();
const hold = async (route) => {
  const { pathname } = new URL(route.request().url());
  if (!imageFile.test(pathname)) return route.continue();
  const stem = stemOf(pathname);
  if (!holding) seen.add(stem);
  else if (!seen.has(stem)) {
    held.add(stem);
    await released;
  }
  // The page may be gone by the time a held request is let through.
  await route.continue().catch(() => {});
};
const proxy = createServer(async (request, response) => {
  const pathname = new URL(request.url, base).pathname;
  const upstream = await fetch(base + request.url, { headers: { accept: request.headers.accept || "*/*" } });
  const headers = Object.fromEntries([...upstream.headers].filter(([name]) => !["content-encoding", "content-length", "transfer-encoding"].includes(name)));
  const body = Buffer.from(await upstream.arrayBuffer());
  if (slow && imageFile.test(pathname)) {
    await new Promise((resolve) => setTimeout(resolve, 8000));
  }
  response.writeHead(upstream.status, { ...headers, "content-length": body.length, "cache-control": "no-store" });
  response.end(body);
}).listen(Number(process.env.PROXY_PORT || 0), "127.0.0.1");
await new Promise((resolve) => proxy.once("listening", resolve));
const origin = `http://127.0.0.1:${proxy.address().port}`;
const device = process.env.DEVICE_CDP;
const browser = device ? await chromium.connectOverCDP(device)
  : await chromium.launch({ headless: true, executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH });
if (orientation) await waitForOrientation(browser.contexts()[0], orientation);
const cases = device ? [{ label: "device", touch: true }]
  : [{ label: "1440", viewport: { width: 1440, height: 900 }, touch: false }, { label: "390", viewport: { width: 390, height: 844 }, touch: true }];
// One touch tap through CDP, which works on emulated and real touch screens alike.
const tap = async (page, x, y) => {
  const session = await page.context().newCDPSession(page);
  await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
  await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await session.detach();
};

try {
  for (const { label, viewport, touch } of cases) {
    const context = device ? browser.contexts()[0] : await browser.newContext({ viewport, hasTouch: touch });
    const page = await context.newPage();
    slow = false;
    holding = false;
    seen.clear();
    held.clear();
    released = new Promise((resolve) => { release = resolve; });
    await routeWithCache(page, "*", hold);
    await page.goto(`${origin}/advertising-products/`);
    const cardA = page.locator("[data-project-grid] [data-masonry-card]").first();
    // Card A's own media passes, whatever layer its detail opens on; the grid mounts its pictures after load.
    await page.waitForFunction(() => [...document.querySelector("[data-project-grid] [data-masonry-card]")?.querySelectorAll("img") ?? []]
      .some((image) => image.currentSrc || image.src), null, { timeout: 60_000 });
    for (const src of await cardA.locator("img").evaluateAll((images) => images.map((image) => /** @type {HTMLImageElement} */ (image).currentSrc || /** @type {HTMLImageElement} */ (image).src))) {
      if (src) seen.add(stemOf(new URL(src).pathname));
    }
    holding = true;
    await cardA.locator("a").first().click();
    const loaded = () => {
      const image = document.querySelector("[data-detail-image]");
      return image?.complete && image.naturalWidth && !document.querySelector("[data-detail-loading=true]");
    };
    await page.waitForFunction(loaded, null, { timeout: 60_000 });

    // First zoom: the viewer image ends on card A's photo.
    await page.evaluate(() => document.querySelector("[data-detail-expand]").click());
    await page.waitForFunction(() => {
      const image = document.querySelector("[data-detail-expanded-image]");
      return image.complete && image.naturalWidth && document.querySelector("dialog[open]");
    }, null, { timeout: 60_000 });
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => !document.querySelector("dialog[open]"));

    // Card B from the related grid, one whose thumbnail is still held: zoom before its photo arrives.
    const nextId = await page.evaluate((heldStems) => {
      const current = document.querySelector("[data-detail-image]").dataset.detailId;
      const card = [...document.querySelectorAll("[data-masonry-related-card]")].find((node) => {
        // A multi-media card prepends the next media's hidden layer while it loads (media-card R4 slideshow, owner 2026-11-13): read the shown one.
        const thumb = node.querySelector(":scope > a img:not([hidden])");
        if (node.dataset.masonryRelatedCard === current || !(thumb?.currentSrc || thumb?.src)) return false;
        return heldStems.includes(new URL(thumb.currentSrc || thumb.src).pathname.replace(/(?:-\d+)?\.\w+$/, ""));
      });
      card?.querySelector(":scope > a").click();
      return card?.dataset.masonryRelatedCard;
    }, [...held]);
    assert.ok(nextId, `${label}: a related card whose photo is still held`);
    await page.waitForFunction((id) => document.querySelector("[data-detail-image]").dataset.detailId === id, nextId);
    // From here every held image answers after the slow delay.
    slow = true;
    release();
    assert.ok(await page.evaluate(() => !document.querySelector("[data-detail-image]").complete),
      `${label}: card B photo must still be loading for this test`);
    // The last open's picture is gone, so no later open can paint it.
    assert.ok(await page.evaluate(() => !document.querySelector("[data-detail-expanded-image]").hasAttribute("src")),
      `${label}: closing the viewer drops its picture`);
    // Owner 2026-11-14: the expand button is never locked; the viewer opens at once and the photo waits under the lane wait layer.
    assert.ok(!(await page.locator("[data-detail-expand]").isDisabled()), `${label}: expand button open while card B loads`);
    // Chrome keeps painting the last decoded picture of an <img> until its new src loads, while currentSrc and
    // naturalWidth already describe the new src. So the viewer image must never be visible before it is complete.
    await page.evaluate(() => {
      const image = document.querySelector("[data-detail-expanded-image]");
      window.__staleFrames = 0;
      window.__waitSeen = false;
      window.__done = false;
      const tick = () => {
        if (document.querySelector("dialog[open]")) {
          const style = getComputedStyle(image);
          const visible = image.checkVisibility() && style.visibility !== "hidden" && Number(style.opacity) > 0;
          if (visible && image.getAttribute("src") && !image.complete) window.__staleFrames += 1;
          if (document.querySelector(".detail-dialog__wait")) window.__waitSeen = true;
          else if (visible && image.complete) window.__done = true;
        }
        if (!window.__done) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    if (touch) {
      const frame = await page.locator("[data-detail-image]").boundingBox();
      await tap(page, frame.x + frame.width / 2, frame.y + frame.height / 2);
    } else {
      await page.evaluate(() => document.querySelector("[data-detail-expand]").click());
    }
    await page.waitForTimeout(400);
    assert.ok(await page.evaluate(() => document.querySelector("dialog[open]")), `${label}: viewer opens while card B loads`);
    assert.ok(await page.evaluate(() => window.__waitSeen), `${label}: the unloaded photo waits under the lane wait layer`);
    await page.waitForFunction(() => window.__done, null, { timeout: 60_000 });
    if (process.env.DEBUG) await page.screenshot({ path: `.tmp/stale-${label}.png` });
    const staleFrames = await page.evaluate(() => window.__staleFrames);
    assert.equal(staleFrames, 0, `${label}: viewer drew a stale picture for ${staleFrames} frames on card B ${nextId}`);
    if (device) await page.close();
    else await context.close();
  }
  console.log("PASS advertising viewer stale image");
} finally {
  release();
  // Connected over CDP this only disconnects; the phone keeps its Chrome.
  await browser.close();
  proxy.close();
  // Through adb reverse a socket Chrome opened but never used stays up until Node's 5-minute request timeout.
  proxy.closeAllConnections();
}
