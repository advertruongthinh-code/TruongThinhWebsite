// Header reel baseline (brand.md Motion, owner 2026-12-24): one 450ms playhead for the surface, the header copy inside it and the size. The copy covers the
// real header to the pixel, the edge leans like the mark's strips, turning round midway moves nothing, and scrolling never flips the mark.
// Run: pnpm dev, then BASE_URL=http://127.0.0.1:8787 node tests/site/soft/header-reel.e2e.mjs
import assert from "node:assert/strict";
import { BASE_URL, launchBrowser } from "../harness.mjs";

const browser = await launchBrowser();
try {
  for (const viewport of [{ width: 1440, height: 900 }, { width: 1024, height: 768 }, { width: 390, height: 844, isMobile: true, hasTouch: true }]) {
    const label = `${viewport.width}px`;
    const { isMobile, hasTouch, ...size } = viewport;
    const page = await (await browser.newContext({ viewport: size, isMobile, hasTouch, reducedMotion: "no-preference" })).newPage();
    await page.goto(`${BASE_URL}/`, { waitUntil: "load" });
    await page.waitForFunction(() => !document.documentElement.classList.contains("route-enter"));
    // The header intro is over.
    await page.waitForFunction(() => document.documentElement.classList.contains("motion-ready")
      && !document.querySelector("[data-site-header]").getAnimations({ subtree: true }).some((animation) => animation.playState === "running"));
    const result = await page.evaluate(async () => {
      const { setLogicalScroll } = /** @type {any} */ (window).TruongThinhMotion;
      const header = document.querySelector("[data-site-header]");
      const flips = [];
      new MutationObserver((records) => records.forEach((record) => record.addedNodes.forEach((node) => {
        if (/** @type {Element} */ (node).classList?.contains("brand-lockup__mark-flip")) flips.push(performance.now());
      }))).observe(header, { childList: true, subtree: true });
      const animations = () => header.getAnimations({ subtree: true }).filter((animation) => animation.effect.getTiming().duration === 450);
      const seek = (time) => animations().forEach((animation) => { animation.pause(); animation.currentTime = time; });
      const parts = [".brand", ".desktop-nav", ".menu-button svg"];
      const boxes = (root) => parts.map((selector) => root.querySelector(selector).getBoundingClientRect()).flatMap(({ left, top, width, height }) => [left, top, width, height]);
      const surface = () => document.querySelector(".header-reel > div").getBoundingClientRect();
      const gap = (a, b) => Math.max(...a.map((value, index) => Math.abs(value - b[index])));
      // Where the slanted edge crosses a height, from the surface's box: its bottom corner sits left of the box's right side by the lean.
      const lean = 1 / Math.sqrt(3);
      const edgeAt = (y) => { const box = surface(); return box.right - (y - box.top) * lean; };

      setLogicalScroll(400);
      const count = animations().length;
      const stations = [0, 90, 180, 270, 360, 449].map((time) => {
        seek(time);
        const mark = header.querySelector(".brand-lockup__mark").getBoundingClientRect();
        return { time, copyOff: gap(boxes(header), boxes(document.querySelector(".header-reel .site-header"))), edge: edgeAt(mark.bottom), mark: [mark.left, mark.right] };
      });
      // Turn round at three points of the reel: nothing on screen may move in that instant.
      const jumps = [];
      for (const time of [120, 260, 400]) {
        seek(time);
        const before = [...boxes(header), surface().right, surface().bottom];
        setLogicalScroll(header.classList.contains("is-collapsed") ? 0 : 400);
        jumps.push(gap(before, [...boxes(header), surface().right, surface().bottom]));
      }
      animations().forEach((animation) => animation.finish());
      // Touch screens glide natively, so the header may turn once more before the page rests.
      for (let still = 0; still < 60; still = document.querySelector(".header-reel") ? 0 : still + 1) await new Promise(requestAnimationFrame);
      const rest = [getComputedStyle(header, "::before").opacity, getComputedStyle(header.querySelector(".menu-button")).color];
      return { count, stations, jumps, flips: flips.length, layers: document.querySelectorAll(".header-reel").length, rest };
    });
    const dump = JSON.stringify(result);
    assert.equal(result.count, 8, `${label}: surface, its still copy and three parts of both headers share the playhead ${dump}`);
    result.stations.forEach(({ time, copyOff }) => assert.ok(copyOff < 0.5, `${label}: the copy sits on the real header at ${time}ms ${dump}`));
    result.stations.slice(1).forEach(({ time, edge }, index) => assert.ok(edge > result.stations[index].edge, `${label}: the edge only moves away from the logo by ${time}ms ${dump}`));
    assert.ok(result.stations[0].edge <= result.stations[0].mark[0], `${label}: the surface starts behind the mark ${dump}`);
    assert.ok(result.stations.at(-1).edge >= viewport.width - 10, `${label}: the surface reaches the far side ${dump}`);
    result.jumps.forEach((jump) => assert.ok(jump < 0.5, `${label}: turning round moves nothing ${dump}`));
    assert.deepEqual(result.rest, ["0", "rgb(255, 255, 255)"], `${label}: after opening the background is clear and the text white ${dump}`);
    assert.deepEqual([result.flips, result.layers], [0, 0], `${label}: no flip while scrolling, no layer left ${dump}`);
    console.log(`PASS ${label}: one playhead, copy aligned, no jump when turning round, no flip`);
    await page.context().close();
  }
} finally {
  await browser.close();
}
