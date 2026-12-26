// Header reel (site-shell R2, owner 2026-12-24): scrolling past 100px and back sweeps the navbar background out of the logo and back into it. However
// fast the state changes, the header ends in the state of the scroll position, leaves no extra layer behind, and its links keep working midway.
// Run: pnpm dev, then BASE_URL=http://127.0.0.1:8787 node --test tests/site/header-reel.e2e.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import sharp from "sharp";
import { assertHealthy, BASE_URL, launchBrowser, openPage, MOTION, watchHealth } from "./harness.mjs";

const scrollTo = (page, y) => page.evaluate((target) => /** @type {any} */ (window).TruongThinhMotion.setLogicalScroll(target), y);
// Touch screens glide natively (html scroll-behavior); most steps want the position at once.
const glide = (page, on) => page.evaluate((value) => { document.documentElement.style.scrollBehavior = value; }, on ? "" : "auto");
const settled = (page, collapsed) => page.waitForFunction((want) => {
  const header = document.querySelector("[data-site-header]");
  return !document.querySelector(".header-reel") && header.classList.contains("is-collapsed") === want && header.classList.contains("is-brand-color") === want;
}, collapsed, { timeout: 5000 });

for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844, isMobile: true, hasTouch: true }]) {
  test(`site-shell R2: ${viewport.width}px header settles after fast state changes and stays usable midway`, async () => {
    const browser = await launchBrowser();
    try {
      const { page } = await openPage(browser, viewport, MOTION);
      const health = watchHealth(page);
      await page.goto(`${BASE_URL}/`, { waitUntil: "load" });
      await page.waitForFunction(() => !document.documentElement.classList.contains("route-enter"), null, { timeout: 20000 });

      await glide(page, false);
      // Turns land at different points of the reel, each driven from the page so they are not slowed by round trips.
      await page.evaluate(async () => {
        const { setLogicalScroll } = /** @type {any} */ (window).TruongThinhMotion;
        for (const frames of [2, 11, 5, 19, 9, 4, 14]) {
          setLogicalScroll(document.querySelector("[data-site-header]").classList.contains("is-collapsed") ? 0 : 400);
          for (let frame = 0; frame < frames; frame += 1) await new Promise(requestAnimationFrame);
        }
      });
      await settled(page, true);
      await scrollTo(page, 0);
      await settled(page, false);

      // Read in the page: the reel is shorter than a slow runner's round trip.
      const midway = await page.evaluate(() => {
        /** @type {any} */ (window).TruongThinhMotion.setLogicalScroll(400);
        return [".header-reel", "#header-logo, #header-menu-items, [data-menu-open]"].map((selector) => document.querySelectorAll(selector).length);
      });
      assert.deepEqual(midway, [1, 3], "the reel runs on a scroll past 100px and its copy adds no second logo, nav or menu target");
      await settled(page, true);
      // Logo click from mid-page (owner 2026-11-29): the header opens once, on a phone too, where the page glides up (review 2026-12-24).
      await glide(page, true);
      await page.evaluate(() => {
        const header = document.querySelector("[data-site-header]");
        let collapsed = header.classList.contains("is-collapsed");
        window.__turns = 0;
        new MutationObserver(() => {
          if (header.classList.contains("is-collapsed") === collapsed) return;
          collapsed = !collapsed;
          window.__turns += 1;
        }).observe(header, { attributes: true, attributeFilter: ["class"] });
      });
      await page.click("#header-logo");
      await page.waitForFunction(() => scrollY < 1);
      await settled(page, false);
      assert.equal(await page.evaluate(() => window.__turns), 1, "the logo click opens the header once");
      await glide(page, false);
      const reeling = await page.evaluate(() => {
        /** @type {any} */ (window).TruongThinhMotion.setLogicalScroll(400);
        /** @type {HTMLElement} */ (document.querySelector("[data-menu-open]")).click();
        return document.querySelectorAll(".header-reel").length;
      });
      assert.equal(reeling, 1, "the menu opens midway through the reel");
      await page.waitForFunction(() => document.body.classList.contains("menu-open"));
      await assertHealthy(page, health);
    } finally {
      await browser.close();
    }
  });
}

// Owner 2026-12-24: "khi navbar chuyển từ size từ nhỏ -> lớn, có cảm giác bị flick". The reel started before its new layers were painted, so the white
// background was missing for a frame or two and came back. Read from the frames the browser really presents; the page itself saw nothing wrong.
test("site-shell R2: the navbar background never drops out and returns while the header opens", async () => {
  const browser = await launchBrowser();
  try {
    const width = 390;
    const { page } = await openPage(browser, { width, height: 844 }, MOTION);
    await page.goto(`${BASE_URL}/`, { waitUntil: "load" });
    await page.waitForFunction(() => !document.documentElement.classList.contains("route-enter"), null, { timeout: 20000 });
    await glide(page, false);
    const cdp = await page.context().newCDPSession(page);
    /** @type {{ at: number, png: Buffer }[]} */ let frames = [];
    cdp.on("Page.screencastFrame", ({ data, metadata, sessionId }) => {
      frames.push({ at: metadata.timestamp, png: Buffer.from(data, "base64") });
      cdp.send("Page.screencastFrameAck", { sessionId }).catch(() => {});
    });
    for (let round = 0; round < 3; round += 1) {
      await scrollTo(page, 300);
      await settled(page, true);
      frames = [];
      await cdp.send("Page.startScreencast", { format: "png", everyNthFrame: 1 });
      // One frame of the resting header before it opens.
      await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      await scrollTo(page, 0);
      await settled(page, false);
      await cdp.send("Page.stopScreencast");
      // Share of a line above the logo that is white: it may only shrink.
      // Frames are encoded in parallel and can arrive out of order.
      const cover = await Promise.all(frames.sort((a, b) => a.at - b.at).map(async ({ png }) => {
        const { data, info } = await sharp(png).extract({ left: 0, top: 6, width, height: 1 }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
        return Array.from({ length: width }, (_, x) => data.subarray(x * info.channels, (x + 1) * info.channels).every((value) => value > 250)).filter(Boolean).length / width;
      }));
      // Late frames of the collapse before it do not count: the opening starts from a full surface (the last frames may still be in flight).
      const opening = cover.slice(cover.findIndex((share) => share >= 0.95));
      assert.ok(opening[0] >= 0.95 && opening.at(-1) < 0.5, `the opening was not recorded: ${cover.map((share) => share.toFixed(2)).join(" ")}`);
      const returns = opening.filter((share, index) => index && share > opening[index - 1] + 0.05).length;
      assert.equal(returns, 0, `the background came back while opening: ${cover.map((share) => share.toFixed(2)).join(" ")}`);
    }
  } finally {
    await browser.close();
  }
});

// Owner 2026-12-26: scrolling to the top, the navbar grew late (over a hero picture it waited for the last 4px); on PC pages with a white top no line
// may run across when it changes size; and a navbar that was away comes back large, without motion.
test("site-shell R2, R3: the PC navbar opens in time and only sweeps over a hero picture", async () => {
  const browser = await launchBrowser();
  try {
    const { page } = await openPage(browser, { width: 1440, height: 900 }, MOTION);
    const health = watchHealth(page);
    const open = async (path, mouseY) => {
      await page.goto(`${BASE_URL}${path}`, { waitUntil: "load" });
      await page.waitForFunction(() => document.documentElement.classList.contains("has-scroll-smooth")
        && !document.documentElement.classList.contains("route-enter"), null, { timeout: 20000 });
      await page.mouse.move(700, mouseY);
    };
    // The logo's height and the sweep layers, read in the task that scrolls.
    const at = (y) => page.evaluate((target) => {
      /** @type {any} */ (window).TruongThinhMotion.setLogicalScroll(target);
      return { reels: document.querySelectorAll(".header-reel").length, logo: document.querySelector("#header-logo").getBoundingClientRect().height };
    }, y);

    await open("/", 600);
    for (const [y, collapsed] of /** @type {[number, boolean][]} */ ([[30, true], [400, true], [120, true], [90, false], [50, false], [60, true], [70, true], [50, false], [0, false]])) {
      await at(y);
      await settled(page, collapsed).catch(() => assert.fail(`/ at ${y}px: the navbar should be ${collapsed ? "small" : "large"}`));
    }
    const large = (await at(0)).logo;
    await at(3000);
    await page.waitForFunction(() => document.querySelector("[data-site-header]").getBoundingClientRect().bottom <= 1);
    assert.deepEqual(await at(0), { reels: 0, logo: large }, "/: a navbar that was away comes back large");

    // The mouse near the top keeps the navbar on screen, so its change shows.
    await open("/news/", 200);
    assert.equal((await at(400)).reels, 0, "/news/: no sweep while the navbar shrinks");
    await page.waitForFunction((full) => document.querySelector("#header-logo").getBoundingClientRect().height < full - 5, large);
    const opening = await at(0);
    assert.equal(opening.reels, 0, "/news/: no sweep while the navbar grows");
    assert.ok(opening.logo < large - 5, "/news/: a navbar on screen grows from its small size");
    await page.waitForFunction((full) => document.querySelector("#header-logo").getBoundingClientRect().height === full, large);

    await page.mouse.move(700, 600);
    await at(400);
    await page.waitForFunction(() => document.querySelector("[data-site-header]").getBoundingClientRect().bottom <= 1);
    assert.deepEqual(await at(50), { reels: 0, logo: large }, "/news/: a navbar that was away comes back large");
    await assertHealthy(page, health);
  } finally {
    await browser.close();
  }
});
