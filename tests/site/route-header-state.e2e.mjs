import assert from "node:assert/strict";
import process from "node:process";
import { SOFT, launchBrowser, scrollByDistance } from "./harness.mjs";

const origin = process.env.BASE_URL || "http://127.0.0.1:8787";
const browser = await launchBrowser();
/** @typedef {typeof window & {__routeFrames: Array<{path: string, veil: number, top: number, bottom: number, moving: boolean, flip?: boolean, logo?: number}>, TruongThinhMotion: {getLogicalScroll(): number, setLogicalScroll(y: number): boolean}}} RouteWindow */

// Hard gate: end states on screen. Frame-by-frame veil/slide sampling is the owner baseline (soft).
// logo-route-crossfade R7, Shell R6: the header keeps the state it had at the click while the veil covers. A header
// scrolled away stays off screen and slides in as the veil opens (Espacio, owner 2026-12-14); a header in view stays in view.
const record = page => page.evaluate(() => {
  const header = document.querySelector("[data-site-header]");
  const veil = document.querySelector(".route-veil");
  const frames = /** @type {RouteWindow} */ (window).__routeFrames = [];
  const tick = () => {
    const rect = header.getBoundingClientRect();
    frames.push({ path: location.pathname, veil: Number(getComputedStyle(veil).opacity), top: rect.top, bottom: rect.bottom, moving: document.body.classList.contains("is-transitioning") });
    frames.at(-1).flip = Boolean(header.querySelector(".brand-lockup__mark-flip"));
    frames.at(-1).logo = header.querySelector(".brand-lockup").getBoundingClientRect().width;
    if (frames.length < 600) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
});
const frames = page => page.evaluate(() => /** @type {RouteWindow} */ (window).__routeFrames);
const settle = page => page.waitForFunction(() => !document.body.classList.contains("is-transitioning")
  && !document.documentElement.classList.contains("route-enter"), null, { timeout: 15_000 });
const route = async (page, selector, destination) => {
  await record(page);
  await page.locator(selector).first().evaluate(link => link.click());
  await page.waitForURL(`**${destination}`);
  await settle(page);
  // The header ends in view and stops moving: two rAF frames at top 0.
  await page.waitForFunction(() => {
    const last = /** @type {RouteWindow} */ (window).__routeFrames.slice(-2);
    return last.length === 2 && last.every(frame => Math.abs(frame.top) <= 1);
  }, null, { timeout: 5_000 });
  return frames(page);
};

const scrollAway = async page => {
  await page.waitForFunction(() => document.documentElement.classList.contains("has-scroll-smooth"));
  await page.evaluate(() => /** @type {RouteWindow} */ (window).TruongThinhMotion.setLogicalScroll(1000));
  await page.mouse.move(720, 600);
  await scrollByDistance(page, 1600);
  if (SOFT) await page.waitForFunction(() => document.querySelector("[data-site-header]").classList.contains("is-hidden"), null, { timeout: 12_000 });
  await page.waitForFunction(() => document.querySelector("[data-site-header]").getBoundingClientRect().bottom <= 1);
};

try {
  {
    // PC, header scrolled away, link inside the page with the mouse low.
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await page.goto(`${origin}/`);
    await settle(page);
    await scrollAway(page);
    const run = await route(page, '[data-barba="container"] a[href="/residential/"]', "/residential/");
    const covering = run.filter(frame => frame.moving && frame.veil > 0.02 && frame.veil < 0.98 && frame.path === "/residential/");
    if (SOFT) {
      const firstOpen = run.findIndex((frame, index) => index > 0 && frame.veil < run[index - 1].veil);
      assert(firstOpen > 0, `veil never opened: ${JSON.stringify(run.slice(-3))}`);
      const covered = run.findIndex(frame => frame.veil >= 0.999);
      assert(covered > 0, "veil never covered");
      const beforeCovered = run.slice(0, covered + 1);
      assert(beforeCovered.every(frame => frame.bottom <= 1), `scrolled-away header showed while the veil covered: ${JSON.stringify(beforeCovered.find(frame => frame.bottom > 1))}`);
      assert(covering.length > 0, "the covering phase was never sampled");
      assert(run.some(frame => frame.top < -1 && frame.bottom > 1), "header must slide in, not snap");
      // logo-route-crossfade R8: the mark crossfades instead of flipping while the header slides in on desktop.
      assert(!run.some(frame => frame.flip), "mark flipped while the scrolled-away header slid in");
    }
    assert(Math.abs(run.at(-1).top) <= 1, `header ends in view: ${JSON.stringify(run.at(-1))}`);

    // Back from a scrolled-away header: same as a click, there is no click to pin it first.
    await scrollAway(page);
    await record(page);
    await page.goBack();
    await page.waitForURL(`${origin}/`);
    await settle(page);
    await page.waitForFunction(() => {
      const last = /** @type {RouteWindow} */ (window).__routeFrames.slice(-2);
      return last.length === 2 && last.every(frame => Math.abs(frame.top) <= 1);
    }, null, { timeout: 5_000 });
    const back = await frames(page);
    assert(Math.abs(back.at(-1).top) <= 1, `Back: header ends in view: ${JSON.stringify(back.at(-1))}`);
    if (SOFT) {
      const backCovered = back.findIndex(frame => frame.veil >= 0.999);
      assert(backCovered > 0, "Back: veil never covered");
      assert(back.slice(0, backCovered + 1).every(frame => frame.bottom <= 1), `Back: scrolled-away header showed while the veil covered: ${JSON.stringify(back.find(frame => frame.bottom > 1))}`);
    }
    await page.close();
  }
  {
    // PC, header scrolled away but shown by the mouse at the top edge: it stays in view through the route.
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await page.goto(`${origin}/`);
    await settle(page);
    await scrollAway(page);
    await page.mouse.move(700, 20);
    await page.waitForFunction(() => Math.abs(document.querySelector("[data-site-header]").getBoundingClientRect().top) <= 1);
    const run = await route(page, '[data-barba="container"] a[href="/residential/"]', "/residential/");
    assert(run.every(frame => frame.top >= -1), `header shown by the mouse left the view: ${JSON.stringify(run.find(frame => frame.top < -1))}`);
    await page.close();
  }
  {
    // PC, Back and Forward between two pages both scrolled past the top: the collapsed navbar keeps its size in every
    // frame, no open-then-collapse while the destination mounts (site-shell R8, #1700).
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const scrollTo = async y => {
      await page.waitForFunction(() => document.documentElement.classList.contains("has-scroll-smooth"));
      await page.evaluate(target => /** @type {RouteWindow} */ (window).TruongThinhMotion.setLogicalScroll(target), y);
      // The logo stops resizing: the same width over 10 frames.
      await page.evaluate(() => new Promise(resolve => {
        const logo = document.querySelector("[data-site-header] .brand-lockup");
        let last = 0, same = 0;
        const tick = () => {
          const { width } = logo.getBoundingClientRect();
          same = width === last ? same + 1 : 0;
          last = width;
          if (same < 10) requestAnimationFrame(tick);
          else resolve(undefined);
        };
        tick();
      }));
    };
    await page.goto(`${origin}/`);
    await settle(page);
    await scrollTo(2000);
    await route(page, '[data-barba="container"] a[href="/residential/"]', "/residential/");
    await scrollTo(900);
    for (const [move, destination, y] of /** @type {const} */ ([["goBack", "/", 2000], ["goForward", "/residential/", 900]])) {
      await record(page);
      await page[move]();
      await page.waitForURL(`${origin}${destination}`);
      // The transition class arrives a moment after the URL: wait for the restored position, then for the route to end.
      await page.waitForFunction(target => Math.abs(/** @type {RouteWindow} */ (window).TruongThinhMotion.getLogicalScroll() - target) <= 2, y);
      await settle(page);
      const widths = (await frames(page)).map(frame => frame.logo);
      assert(Math.max(...widths) - Math.min(...widths) < 0.5, `${move}: navbar resized between two scrolled pages: ${Math.min(...widths)}..${Math.max(...widths)}`);
    }
    await page.close();
  }
  {
    // Touch phone: the header always shows (phone-header-scroll), also through the route.
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
    const page = await context.newPage();
    await page.goto(`${origin}/`);
    await settle(page);
    await page.evaluate(() => /** @type {RouteWindow} */ (window).TruongThinhMotion.setLogicalScroll(2400));
    await page.waitForFunction(() => Math.abs(/** @type {RouteWindow} */ (window).TruongThinhMotion.getLogicalScroll() - 2400) <= 1);
    const run = await route(page, '[data-barba="container"] a[href="/residential/"]', "/residential/");
    assert(run.every(frame => frame.top >= -1), `touch header left the view: ${JSON.stringify(run.find(frame => frame.top < -1))}`);
    await context.close();
  }
  console.log("route-header-state: ok");
} finally {
  await browser.close();
}
