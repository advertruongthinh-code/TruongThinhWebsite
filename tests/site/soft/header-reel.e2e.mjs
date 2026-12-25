// Header reel baseline (brand.md Motion, owner 2026-12-24): the surface, the header copy inside it and the size run one beat, 0.24s to 0.45s by scroll speed. The copy covers the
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
      document.documentElement.style.scrollBehavior = "auto";
      const { setLogicalScroll } = /** @type {any} */ (window).TruongThinhMotion;
      const header = document.querySelector("[data-site-header]");
      const flips = [];
      new MutationObserver((records) => records.forEach((record) => record.addedNodes.forEach((node) => {
        if (/** @type {Element} */ (node).classList?.contains("brand-lockup__mark-flip")) flips.push(performance.now());
      }))).observe(header, { childList: true, subtree: true });
      const tween = () => /** @type {any} */ (window).gsap.getById("header-reel");
      // `share` of the beat; just short of the end, where the reel removes itself.
      const seek = (share) => tween().pause().progress(share * 0.999);
      const parts = [".brand", ".desktop-nav", ".menu-button svg"];
      const boxes = (root) => parts.map((selector) => root.querySelector(selector).getBoundingClientRect()).flatMap(({ left, top, width, height }) => [left, top, width, height]);
      const surface = () => document.querySelector(".header-reel > div").getBoundingClientRect();
      const gap = (a, b) => Math.max(...a.map((value, index) => Math.abs(value - b[index])));
      // Where the slanted edge crosses a height, from the surface's box: its bottom corner sits left of the box's right side by the lean.
      const lean = 1 / Math.sqrt(3);
      const edgeAt = (y) => { const box = surface(); return box.right - (y - box.top) * lean; };

      setLogicalScroll(400);
      const beat = tween().duration();
      const stations = [0, 0.2, 0.4, 0.6, 0.75, 0.9, 1].map((time) => {
        seek(time);
        const mark = header.querySelector(".brand-lockup__mark").getBoundingClientRect();
        return { time, copyOff: gap(boxes(header), boxes(document.querySelector(".header-reel .site-header"))), edge: edgeAt(40), mark: [mark.left, mark.right] };
      });
      // Turn round at three points of the reel: nothing on screen may move in that instant.
      const jumps = [];
      for (const time of [0.05, 0.15, 0.5]) {
        seek(time);
        const before = [...boxes(header), surface().right, surface().bottom];
        setLogicalScroll(header.classList.contains("is-collapsed") ? 0 : 400);
        jumps.push(gap(before, [...boxes(header), surface().right, surface().bottom]));
      }
      tween().progress(1);
      // The page rests: no reel for a second.
      for (let still = 0; still < 60; still = document.querySelector(".header-reel") ? 0 : still + 1) await new Promise(requestAnimationFrame);
      const rest = [getComputedStyle(header, "::before").opacity, getComputedStyle(header.querySelector(".menu-button")).color];
      return { beat, stations, jumps, flips: flips.length, layers: document.querySelectorAll(".header-reel").length, rest };
    });
    const dump = JSON.stringify(result);
    assert.ok(result.beat >= 0.24 && result.beat <= 0.45, `${label}: the header beat ${dump}`);
    // Slow and even across the logo, then faster and faster to the far side (owner 2026-12-24).
    // Read at one height of the screen.
    const speeds = result.stations.slice(1).map(({ time, edge }, index) => (edge - result.stations[index].edge) / (time - result.stations[index].time));
    assert.ok(result.stations[3].edge >= result.stations[3].mark[1], `${label}: the edge is past the mark in the slow part ${dump}`);
    assert.ok(Math.max(...speeds.slice(0, 3)) / Math.min(...speeds.slice(0, 3)) < 1.05, `${label}: one speed across the logo ${JSON.stringify(speeds)}`);
    assert.ok(speeds[3] > speeds[2] && speeds[4] > speeds[3] && speeds[5] > speeds[4] && speeds[5] > 2 * speeds[2], `${label}: faster and faster after it ${JSON.stringify(speeds)}`);
    result.stations.forEach(({ time, copyOff }) => assert.ok(copyOff < 0.5, `${label}: the copy sits on the real header at ${time} ${dump}`));
    result.stations.slice(1).forEach(({ time, edge }, index) => assert.ok(edge > result.stations[index].edge, `${label}: the edge only moves away from the logo by ${time} ${dump}`));
    assert.ok(result.stations[0].edge <= result.stations[0].mark[0], `${label}: the surface starts behind the mark ${dump}`);
    assert.ok(result.stations.at(-1).edge >= viewport.width - 10, `${label}: the surface reaches the far side ${dump}`);
    result.jumps.forEach((jump) => assert.ok(jump < 0.5, `${label}: turning round moves nothing ${dump}`));
    assert.deepEqual(result.rest, ["0", "rgb(255, 255, 255)"], `${label}: after opening the background is clear and the text white ${dump}`);
    assert.deepEqual([result.flips, result.layers], [0, 0], `${label}: no flip while scrolling, no layer left ${dump}`);
    // Scrolling while the header intro still runs: the intro jumps to its end, so the copy and the real header agree and nothing grows again after the reel.
    const early = await page.context().newPage();
    await early.goto(`${BASE_URL}/`, { waitUntil: "commit" });
    await early.waitForFunction(() => document.documentElement.classList.contains("motion-ready") && !document.documentElement.classList.contains("route-enter"), null, { polling: "raf" });
    const intro = await early.evaluate(() => {
      const icon = (root) => root.querySelector("#header-toggle-svg, .menu-button svg").getBoundingClientRect().width;
      const items = (root) => [...root.querySelectorAll(".desktop-nav li")].map((item) => item.getBoundingClientRect().top);
      document.documentElement.style.scrollBehavior = "auto";
      /** @type {any} */ (window).TruongThinhMotion.setLogicalScroll(400);
      const header = document.querySelector("[data-site-header]");
      const copy = document.querySelector(".header-reel .site-header");
      return { icon: [icon(header), icon(copy)], items: items(copy).map((top, index) => Math.abs(top - items(header)[index])) };
    });
    assert.ok(Math.abs(intro.icon[0] - 35) < 0.5 && Math.abs(intro.icon[1] - 35) < 0.5, `${label}: the menu icon is whole during an early reel ${JSON.stringify(intro)}`);
    assert.ok(intro.items.every((off) => off < 0.5), `${label}: the menu items sit under their copy during an early reel ${JSON.stringify(intro)}`);
    console.log(`PASS ${label}: one beat, copy aligned, no jump when turning round, no flip`);
    await page.context().close();
  }
} finally {
  await browser.close();
}
