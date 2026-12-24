// About R9, what a reader sees of the timeline text in every frame (owner reports 2026-12-19 to 12-20, kept hard since #1718):
// no description over a year, no two descriptions on top of each other, no text of the timeline above or below it (sideways is how it
// comes and goes). How far, how fast and how faded the text moves is the soft suite's (soft/about-journey-motion.e2e.mjs).
// Run: pnpm dev, then BASE_URL=http://127.0.0.1:8787 node --test tests/site/about-journey-text.e2e.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { BASE_URL, frames, launchBrowser, MOTION, openPage, quietFor, viewportAt } from "./harness.mjs";
import { SETTLE, logicalScroll, settledOn, stepAt } from "./about-journey-helpers.mjs";

// Looks at every frame until told to stop, and keeps each kind of fault once with the frame that showed it.
const watchText = (page) => page.evaluate(() => {
  const w = /** @type {any} */ (window);
  const list = document.querySelector(".about-journey__list");
  const items = [...list.querySelectorAll(".about-journey__item")];
  const meet = (a, b) => a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1;
  const shown = (el) => el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  w.text = { frames: 0, seen: { descriptions: 0, years: 0, rolling: 0 }, faults: {}, stop: false };
  const fault = (name, detail) => { w.text.faults[name] ??= `frame ${w.text.frames}: ${detail}`; };
  const look = () => {
    w.text.frames += 1;
    const box = list.getBoundingClientRect();
    const copies = items.map((item, i) => ({ i, el: item.querySelector(".about-journey__copy") })).filter(({ el }) => shown(el))
      .map(({ i, el }) => ({ i, rect: el.getBoundingClientRect() }));
    const rolling = [...document.querySelectorAll(".about-journey__odo-layer")].map((el) => ({ i: "rolling", rect: el.getBoundingClientRect() }));
    const years = items.map((item, i) => ({ i, el: item.querySelector(".about-journey__year > span") })).filter(({ el }) => shown(el))
      .map(({ i, el }) => ({ i, rect: el.getBoundingClientRect() }));
    w.text.seen.descriptions += copies.length;
    w.text.seen.years += years.length;
    w.text.seen.rolling += rolling.length;
    for (const copy of copies) {
      for (const year of [...years, ...rolling]) if (meet(copy.rect, year.rect)) fault("a description over a year", `${copy.i} over ${year.i}`);
      for (const other of copies) if (other.i > copy.i && meet(copy.rect, other.rect)) fault("two descriptions at once", `${copy.i} and ${other.i}`);
    }
    if (rolling.length + years.length > 1) fault("two years at once", `${rolling.length} rolling, ${years.length} still`);
    for (const { i, rect } of [...copies, ...years, ...rolling]) {
      if (rect.top < box.top - 1 || rect.bottom > box.bottom + 1) fault("text above or below the timeline", `${i} at ${Math.round(rect.top)}..${Math.round(rect.bottom)}, timeline ${Math.round(box.top)}..${Math.round(box.bottom)}`);
    }
    if (!w.text.stop) requestAnimationFrame(look);
  };
  look();
});
const textFaults = async (page) => {
  await frames(page, 3);
  const { frames: looked, seen, faults } = await page.evaluate(() => { const { text } = /** @type {any} */ (window); text.stop = true; return text; });
  assert(looked > 10 && Object.values(seen).every(Boolean), `the text was not there to look at: ${looked} frames, ${JSON.stringify(seen)}`);
  return faults;
};

for (const [width, height] of [[390, 844], [844, 390], [1440, 900]]) {
  test(`${width}x${height}: steps, far jumps, a held scrollbar and leaving never put its text over a year, another text or the page`, async () => {
    const browser = await launchBrowser();
    const touch = width < 981;
    const { context, page } = await openPage(browser, touch ? { width, height, isMobile: true, hasTouch: true } : viewportAt(width, height), MOTION);
    try {
      await page.goto(`${BASE_URL}/about/`, { waitUntil: "load" });
      await page.waitForSelector(".about-journey.is-pinned");
      // Until the entering veil has gone the page may refuse to scroll.
      await page.waitForFunction(() => !document.documentElement.classList.contains("route-enter"));
      // The place is read again at every look: what loads above the timeline late moves it.
      await page.waitForFunction((settle) => {
        const motion = /** @type {any} */ (window).TruongThinhMotion;
        const now = motion?.getLogicalScroll?.() ?? scrollY;
        const target = Math.round(document.querySelector(".about-journey").getBoundingClientRect().top + now + (0.5 + settle) * innerHeight);
        if (Math.abs(now - target) < 2) return true;
        if (!motion?.setLogicalScroll?.(target)) scrollTo({ top: target, behavior: "instant" });
        return false;
      }, SETTLE, { polling: 300 });
      await settledOn(page, 2);
      await watchText(page);
      for (const [act, n] of /** @type {[() => Promise<unknown>, number][]} */ ([
        [() => page.keyboard.press("PageDown"), 3],
        [() => page.keyboard.press("PageUp"), 2],
        [() => page.locator(".about-journey__stop").nth(6).click(), 7],
        [() => page.locator(".about-journey__stop").nth(3).click(), 4],
      ])) {
        await act();
        await settledOn(page, n);
        // The leaving text and the rolling year play on after the scroll has arrived.
        await quietFor(page, 1200);
      }
      // The scrollbar thumb held across several years, then let go between two.
      await page.evaluate(() => document.documentElement.classList.add("has-scroll-dragging"));
      for (const at of [4.4, 5.9, 7.2, 8.5, 6.1, 5.4]) {
        await logicalScroll(page, await stepAt(page, Math.floor(at), at % 1));
        await frames(page, 6);
      }
      await page.evaluate(() => document.documentElement.classList.remove("has-scroll-dragging"));
      await quietFor(page, 1200);
      // A step still playing when the reader leaves: nothing of it may stay over the next section.
      await page.keyboard.press("PageDown");
      await frames(page, 4);
      await logicalScroll(page, await stepAt(page, 11, SETTLE));
      await quietFor(page, 1200);
      assert.deepEqual(await textFaults(page), {});
    } finally {
      await context.close();
      await browser.close();
    }
  });
}
