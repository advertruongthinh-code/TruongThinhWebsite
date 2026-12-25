// brand.md Motion: on a route the mark changes color by flipping each strip around a vertical axis through the strip, parallel to the triangle's left edge;
// white to CMYK cyan first, CMYK to white runs the same sequence in reverse so black goes first; only transform and opacity so the GPU runs it
// (owner 2026-11-09). Scrolling never flips the mark (owner 2026-12-24, header-reel.e2e.mjs).
// Run: pnpm dev, then BASE_URL=http://127.0.0.1:8787 node tests/site/soft/brand-mark-flip.e2e.mjs
import assert from "node:assert/strict";
import path from "node:path";
process.env.PLAYWRIGHT_BROWSERS_PATH ||= path.resolve(".tooling/browsers");
const { chromium } = await import("playwright");
const browser = await chromium.launch({ headless: true, executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH });
const base = process.env.BASE_URL || "http://127.0.0.1:8787";
// DOM: black, yellow, magenta, cyan.
const cmyk = ["rgb(43, 42, 41)", "rgb(255, 237, 0)", "rgb(229, 9, 127)", "rgb(0, 160, 227)"];
const white = cmyk.map(() => "rgb(255, 255, 255)");
// Pause every animation of the flip layer at `at` ms, then read each strip's state.
const readFlip = (at) => {
  const root = document.querySelector("#header-logo .brand-lockup__mark-flip");
  if (!root) return null;
  const bands = [...root.children];
  bands.forEach((band) => band.querySelectorAll(":scope > span").forEach((face) => face.getAnimations().forEach((animation) => {
    animation.pause();
    animation.currentTime = at;
  })));
  const turned = (face) => Math.abs(new DOMMatrixReadOnly(getComputedStyle(face).transform).m11 - 1) > 1e-7;
  return {
    front: bands.map((band) => band.children[0].dataset.fill),
    back: bands.map((band) => band.children[1].dataset.fill),
    frontTurned: bands.map((band) => turned(band.children[0])),
    backShown: bands.map((band) => Number(getComputedStyle(band.children[1]).opacity) > 0),
    backTurned: bands.map((band) => turned(band.children[1])),
    props: [...root.querySelectorAll("span")].flatMap((face) => face.getAnimations())
      .flatMap((animation) => animation.effect.getKeyframes().flatMap((frame) => Object.keys(frame)))
      .filter((key) => !["offset", "easing", "composite", "computedOffset"].includes(key)),
    markHidden: getComputedStyle(document.querySelector("#header-logo .brand-lockup__mark")).visibility === "hidden",
  };
};
// Each strip's axis is computed independently from its path: midpoint of the strip's foot segment, converted to px in the flip layer's frame.
const readAxes = () => {
  const mark = document.querySelector("#header-logo .brand-lockup__mark");
  const box = mark.getBBox();
  const root = document.querySelector("#header-logo .brand-lockup__mark-flip");
  const width = root.offsetWidth;
  const height = root.offsetHeight;
  return [...mark.querySelectorAll("path")].map((item, index) => {
    const length = item.getTotalLength();
    const points = Array.from({ length: 401 }, (_, step) => item.getPointAtLength((length * step) / 400));
    const foot = Math.max(...points.map((point) => point.y));
    const xs = points.filter((point) => foot - point.y < 0.5).map((point) => point.x);
    const axis = [((Math.min(...xs) + Math.max(...xs)) / 2 - box.x) / box.width * width, (foot - box.y) / box.height * height];
    const face = root.children[index].children[0];
    const origin = getComputedStyle(face).transformOrigin.split(" ").map(Number.parseFloat);
    const perspective = getComputedStyle(root.children[index]).perspectiveOrigin.split(" ").map(Number.parseFloat);
    return { axis, origin, perspective };
  });
};

try {
  for (const [reducedMotion, width, height] of [["no-preference", 390, 844], ["no-preference", 1440, 900], ["reduce", 390, 844]]) {
    const context = await browser.newContext({ viewport: { width, height }, reducedMotion });
    const page = await context.newPage();
    const label = `${width}px ${reducedMotion}`;
    await page.goto(`${base}/`, { waitUntil: "load" });
    const ready = async () => {
      await page.waitForFunction(() => document.documentElement.classList.contains("motion-ready") && !document.documentElement.classList.contains("route-enter"));
      // Hold every flip as it is built, so a slow runner cannot miss the 0.41s it lasts.
      await page.evaluate(() => new MutationObserver((records) => records.forEach((record) => record.addedNodes.forEach((node) => {
      if (/** @type {Element} */ (node).classList?.contains("brand-lockup__mark-flip")) /** @type {Element} */ (node).getAnimations({ subtree: true }).forEach((animation) => animation.pause());
    }))).observe(document.querySelector("#header-logo"), { childList: true }));
    };
    await ready();
    const go = (href) => page.evaluate((target) => /** @type {HTMLElement} */ (document.querySelector(`a[href="${target}"]`)).click(), href);
    const landed = (href) => page.waitForFunction((target) => location.pathname === target && !document.body.classList.contains("is-transitioning")
      && !document.querySelector(".brand-lockup__mark-flip"), href, { timeout: 8000 });
    if (reducedMotion === "reduce") {
      await go("/advertising-products/");
      await page.waitForFunction(() => document.querySelector("[data-site-header]").classList.contains("is-brand-color"));
      await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      const state = await page.evaluate(() => ({
        flip: Boolean(document.querySelector(".brand-lockup__mark-flip")),
        fills: [...document.querySelectorAll("#header-logo .brand-lockup__mark path")].map((item) => getComputedStyle(item).fill),
      }));
      assert.deepEqual(state, { flip: false, fills: cmyk }, `${label}: colour changes at once`);
      console.log(`PASS ${label}: no flip`);
      await context.close();
      continue;
    }
    // White hero to a white page: the mark flips to CMYK at the click.
    await go("/advertising-products/");
    await page.waitForFunction(() => document.querySelector("#header-logo .brand-lockup__mark-flip"));
    const axes = await page.evaluate(readAxes);
    axes.forEach(({ axis, origin, perspective }, index) => {
      [origin, perspective].forEach((value) => assert.ok(Math.hypot(value[0] - axis[0], value[1] - axis[1]) < 0.75,
        `${label}: band ${index} turns on the axis through its foot midpoint ${JSON.stringify({ axis, origin, perspective })}`));
    });
    assert.ok(new Set(axes.map(({ origin }) => origin[0].toFixed(1))).size === 4, `${label}: every band has its own axis`);

    const start = await page.evaluate(readFlip, 0);
    assert.deepEqual(start.front, white, `${label}: white face shows first`);
    assert.deepEqual(start.back, cmyk, `${label}: CMYK face comes in`);
    assert.ok(start.markHidden, `${label}: inline mark hides while the flip layer runs`);
    // Strip face shading (owner 2026-11-09): one shadow layer per face, darkest when the face turns edge-on, opacity only.
    const shades = await page.evaluate(() => [...document.querySelectorAll("#header-logo .brand-lockup__mark-flip > span > span > span")]
      .map((layer) => layer.getAnimations()[0]?.effect.getKeyframes().map((frame) => frame.opacity)));
    assert.deepEqual(shades, Array.from({ length: 4 }, () => [["0", "0.5"], ["0.5", "0"]]).flat(), `${label}: every face darkens as it turns edge-on`);
    assert.deepEqual([...new Set(start.props)].sort(), ["opacity", "transform"], `${label}: only compositor properties animate`);
    // Cyan flips at 0ms, magenta 50ms, yellow 100ms, black 150ms.
    const early = await page.evaluate(readFlip, 90);
    assert.deepEqual(early.frontTurned, [false, false, true, true], `${label}: cyan and magenta turn first ${JSON.stringify(early)}`);
    const done = await page.evaluate(readFlip, 420);
    assert.deepEqual(done.backShown, [true, true, true, true], `${label}: every CMYK face shows by 0.42s`);
    await page.evaluate(() => document.querySelectorAll("#header-logo .brand-lockup__mark-flip span")
      .forEach((face) => face.getAnimations().forEach((animation) => animation.finish())));
    await landed("/advertising-products/");
    const after = await page.evaluate(() => ({
      hidden: getComputedStyle(document.querySelector("#header-logo .brand-lockup__mark")).visibility,
      fills: [...document.querySelectorAll("#header-logo .brand-lockup__mark path")].map((item) => getComputedStyle(item).fill),
    }));
    assert.deepEqual(after, { hidden: "visible", fills: cmyk }, `${label}: flip layer leaves the CMYK mark`);

    // Back to a photo hero: the flip sequence runs in reverse, black first.
    await go("/");
    await page.waitForFunction(() => document.querySelector("#header-logo .brand-lockup__mark-flip"), null, { timeout: 8000 });
    // CMYK to white is the white to CMYK sequence run in reverse from the end: same faces, every animation rate -1, black leaves first.
    const back = await page.evaluate(async () => {
      const root = document.querySelector("#header-logo .brand-lockup__mark-flip");
      // reverse() while the animation is pending only changes playbackRate once the animation is ready; on a busy machine an early read gives rate 1.
      await Promise.all([...root.querySelectorAll("span")].flatMap((face) => face.getAnimations()).map((animation) => animation.ready));
      return {
        faces: [...root.children].map((band) => [band.children[0].dataset.fill, band.children[1].dataset.fill]),
        rates: [...new Set([...root.querySelectorAll("span")].flatMap((face) => face.getAnimations()).map((animation) => animation.playbackRate))],
      };
    });
    assert.deepEqual(back, { faces: white.map((color, index) => [color, cmyk[index]]), rates: [-1] }, `${label}: CMYK to white plays the same flip backwards`);
    // Black flips first with the same timing as the way in: 90ms into the reverse run (mark 410 - 90), black and yellow have left the CMYK face.
    const leaving = await page.evaluate(readFlip, 320);
    assert.deepEqual(leaving.backTurned, [true, true, false, false], `${label}: black leaves CMYK first on the way to white ${JSON.stringify(leaving)}`);
    // The destination needs the color being left while the mark is mid-flip (owner 2026-11-09): the same layer rewinds from where it stands.
    await page.goto(`${base}/`, { waitUntil: "load" });
    await ready();
    await go("/residential/");
    await page.waitForFunction(() => document.querySelector("#header-logo .brand-lockup__mark-flip"));
    await page.evaluate(readFlip, 200);
    await page.evaluate(() => { window.__flipRoot = document.querySelector("#header-logo .brand-lockup__mark-flip"); });
    await page.waitForFunction(() => document.querySelector("[data-site-header]").classList.contains("is-brand-inverse"), null, { timeout: 8000 });
    const rewinding = await page.evaluate(async () => {
      const root = document.querySelector("#header-logo .brand-lockup__mark-flip");
      // Same as above: reverse() on a pending animation sets playbackRate only once it is ready.
      await Promise.all((root?.getAnimations({ subtree: true }) || []).map((animation) => animation.ready));
      return { same: root === window.__flipRoot, rates: [...new Set(root?.getAnimations({ subtree: true }).map((animation) => animation.playbackRate))] };
    });
    assert.deepEqual(rewinding, { same: true, rates: [-1] }, `${label}: a running flip rewinds from where it is`);
    await landed("/residential/");
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll("#header-logo .brand-lockup__mark path")].map((item) => getComputedStyle(item).fill)), white, `${label}: the rewind settles on white`);
    console.log(`PASS ${label}: per-band axes, cyan first to CMYK, black first to white, compositor only, interrupted flip rewinds`);
    await context.close();
  }
} finally {
  await browser.close();
}
