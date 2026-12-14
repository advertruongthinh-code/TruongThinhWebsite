// About R9 on phones (owner 2026-12-14): landscape pins like desktop and portrait, with the year strip along the stage
// bottom clear of the floating buttons; the static strip that reduced motion uses on a portrait phone shows marks only, so its labels never break into
// orphan words or widen the page. Short on purpose: the full journey suite runs longer than red-before's per-file cap.
// Run: pnpm dev, then BASE_URL=http://127.0.0.1:8787 node --test tests/site/about-journey-phone.e2e.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { BASE_URL, launchBrowser, openPage, viewportAt } from "./harness.mjs";

for (const [width, height] of [[568, 320], [844, 390], [932, 430]]) {
  test(`${width}x${height} landscape: the timeline pins under the header, the year strip at the stage bottom clear of the buttons`, async () => {
    const browser = await launchBrowser();
    const { context, page } = await openPage(browser, viewportAt(width, height));
    try {
      await page.goto(`${BASE_URL}/about/`, { waitUntil: "load" });
      await page.waitForSelector(".about-journey.is-pinned.is-across", { timeout: 10_000 });
      const top = await page.evaluate(() => document.querySelector(".about-journey").getBoundingClientRect().top + scrollY);
      await page.evaluate((y) => scrollTo(0, y - innerHeight * 0.5 + 1.85 * innerHeight * 0.8), top);
      await page.waitForFunction(() => document.querySelectorAll(".about-journey__item")[1].classList.contains("is-shown"));
      const state = await page.evaluate(() => {
        const box = (el) => { const r = el.getBoundingClientRect(); return { top: r.top, right: r.right, bottom: r.bottom, left: r.left }; };
        const marks = [...document.querySelectorAll(".about-journey__stop")].map((stop) => stop.getBoundingClientRect());
        return { list: box(document.querySelector(".about-journey__list")), strip: box(document.querySelector(".about-journey__index")),
          shown: box(document.querySelector(".about-journey__item.is-shown")), // Where the buttons rest once shown (offsets ignore the slide-in transform).
          buttons: (({ offsetLeft: left, offsetTop: top }) => ({ left, top }))(document.querySelector(".floating-cta")),
          header: document.querySelector(".site-header").getBoundingClientRect().bottom, first: document.querySelector(".about-journey__index > li").getBoundingClientRect().left, last: marks.at(-1).right,
          slot: Math.min(...[...document.querySelectorAll(".about-journey__index > li")].map((li) => li.getBoundingClientRect().width)), tap: Math.min(...marks.map((r) => r.height)), height: innerHeight,
          sizes: [...new Set([...document.querySelectorAll(".about-journey__stop")].map((stop) => getComputedStyle(stop).fontSize))],
          waiting: getComputedStyle(document.querySelector(".about-journey__item:not(.is-shown) .about-journey__copy")).translate,
          overflow: document.documentElement.scrollWidth - innerWidth };
      });
      const json = JSON.stringify(state);
      assert(state.list.top >= state.header - 1 && state.list.bottom <= state.height, `stage under the header, inside the screen: ${json}`);
      // Owner 2026-12-14: the strip sits at the bottom of the stage, not under the header, and never meets the buttons.
      assert(Math.abs(state.strip.bottom - state.list.bottom) <= 1 && state.strip.top >= state.shown.bottom - 1, `year strip at the stage bottom: ${json}`);
      assert(state.last <= state.buttons.left - 8, `year strip clear of the buttons: ${json}`);
      assert(state.slot >= 44 && state.tap >= 44, `nine marks wide enough to tap: ${json}`);
      // Owner 2026-12-14: no milestone labels on phones; landscape text enters from the right.
      assert.deepEqual(state.sizes, ["0px"], "landscape marks carry no visible labels");
      assert.equal(state.waiting, "60px", "the next milestone's text waits 60px to the right");
      assert.equal(state.overflow, 0, "the waiting text never widens the page");
    } finally {
      await context.close();
      await browser.close();
    }
  });
}

test("384px portrait with reduced motion: the static strip shows marks only", async () => {
  const browser = await launchBrowser();
  const { context, page } = await openPage(browser, viewportAt(384, 900));
  try {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(`${BASE_URL}/about/`, { waitUntil: "load" });
    await page.waitForSelector(".about-journey.is-carousel", { timeout: 10_000 });
    const sizes = await page.evaluate(() => [...document.querySelectorAll(".about-journey__stop")].map((stop) => getComputedStyle(stop).fontSize));
    assert.deepEqual([...new Set(sizes)], ["0px"], "labels stay as accessible names, not visible words");
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
  } finally {
    await context.close();
    await browser.close();
  }
});

// Owner 2026-12-14 (B5): the touch header always shows, so every milestone (drawing and text) fits the room under it and can be
// seen whole at one scroll spot, pinned or in the reduced-motion strip, upright or on its side.
test("every milestone fits under the touch header, with and without motion", async () => {
  const browser = await launchBrowser();
  try {
    for (const reducedMotion of ["no-preference", "reduce"]) {
      for (const [width, height] of [[844, 390], [915, 412], [667, 375], [390, 844], [360, 780]]) {
        const context = await browser.newContext({ viewport: { width, height }, isMobile: true, hasTouch: true, reducedMotion });
        const page = await context.newPage();
        await page.goto(`${BASE_URL}/about/`, { waitUntil: "load" });
        await page.waitForSelector("#hanh-trinh:is(.is-pinned, .is-carousel)");
        const { room, tallest } = await page.evaluate(() => ({
          room: innerHeight - document.querySelector("[data-site-header]").getBoundingClientRect().height,
          tallest: Math.max(...[...document.querySelectorAll("#hanh-trinh .about-journey__item")].map((item) => item.getBoundingClientRect().height)),
        }));
        assert(tallest <= room, `${reducedMotion} ${width}x${height}: tallest milestone ${tallest}px, room under the header ${room}px`);
        await context.close();
      }
    }
  } finally {
    await browser.close();
  }
});

// Owner 2026-12-14: the mark strip sits evenly between its two edges. On its side: the first mark as far from the left screen
// edge as the last one from the right edge. Upright: the first mark as far under the header as the last one above the screen
// bottom. Marks are 10px squares centred in their buttons.
for (const [width, height] of [[568, 320], [844, 390], [932, 430], [390, 844], [360, 780]]) {
  test(`${width}x${height}: the mark strip sits evenly between its two edges`, async () => {
    const browser = await launchBrowser();
    const { context, page } = await openPage(browser, viewportAt(width, height));
    try {
      await page.goto(`${BASE_URL}/about/`, { waitUntil: "load" });
      await page.waitForSelector(".about-journey.is-pinned", { timeout: 10_000 });
      const top = await page.evaluate(() => document.querySelector(".about-journey").getBoundingClientRect().top + scrollY);
      await page.evaluate((y) => scrollTo(0, y - innerHeight * 0.5 + 1.85 * innerHeight * 0.8), top);
      await page.waitForFunction(() => document.querySelectorAll(".about-journey__item")[1].classList.contains("is-shown"));
      const gaps = await page.evaluate(() => {
        const marks = [...document.querySelectorAll(".about-journey__stop")].map((stop) => {
          const r = stop.getBoundingClientRect();
          return { x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2 };
        });
        const header = document.querySelector(".site-header").getBoundingClientRect().bottom;
        return innerWidth > innerHeight
          ? [marks[0].x - 5, innerWidth - marks.at(-1).x - 5]
          : [marks[0].y - 5 - header, innerHeight - marks.at(-1).y - 5];
      });
      assert(Math.abs(gaps[0] - gaps[1]) <= 1, `${width}x${height}: edge gaps ${gaps.map((gap) => gap.toFixed(1)).join(" and ")}`);
    } finally {
      await context.close();
      await browser.close();
    }
  });
}
