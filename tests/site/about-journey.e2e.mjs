// About R9: from 981px the list pins and each milestone owns one scroll step (owner 2026-12-13); the print mask and the
// text follow scroll in both directions. Below 981px each milestone shows its own complete drawing in the flow. No kicker in the content (owner 2026-11-24); the page ends with the client logos then the CTA.
// Pinning and stepping exist only with motion, so the tests open with MOTION. Owner-approved px geometry, tone, print beats and
// computed styles run only in the soft gate (TT_SOFT=1, card #1672).
// Run: pnpm dev, then BASE_URL=http://127.0.0.1:8787 node --test tests/site/about-journey.e2e.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { BASE_URL, SOFT, VIEWPORTS, frames, isShown, launchBrowser, openPage, quietFor, scrollByDistance, settleTransitions, viewportAt, MOTION } from "./harness.mjs";

/** @typedef {typeof window & {TruongThinhMotion: {getLogicalScroll(): number, setLogicalScroll(y: number): boolean}}} JourneyWindow */
const logicalScroll = (page, top) => page.waitForFunction((target) => {
  const now = /** @type {JourneyWindow} */ (window).TruongThinhMotion?.getLogicalScroll?.() ?? scrollY;
  if (Math.abs(now - target) < 2) return true;
  if (!/** @type {JourneyWindow} */ (window).TruongThinhMotion?.setLogicalScroll?.(target)) scrollTo({ top: target, behavior: "instant" });
  return false;
}, top, { polling: 300, timeout: 10_000 });

// Logical scroll that puts the year of milestone n (1-based) at the given share of the viewport height.
const yearAt = (page, n, share) => page.evaluate(([index, at]) => {
  const year = document.querySelectorAll(".about-journey__year")[index - 1];
  const now = /** @type {JourneyWindow} */ (window).TruongThinhMotion?.getLogicalScroll?.() ?? scrollY;
  return Math.round(year.getBoundingClientRect().top + now - innerHeight * at);
}, [n, share]);

// Logical scroll at step t of milestone n (1-based) on the pinned track: detail.js starts the track half a viewport before
// the section and gives each milestone one viewport height; it rests at SETTLE.
const SETTLE = 0.65;
const stepAt = (page, n, t) => page.evaluate(([index, at]) => {
  const now = /** @type {JourneyWindow} */ (window).TruongThinhMotion?.getLogicalScroll?.() ?? scrollY;
  const top = document.querySelector(".about-journey").getBoundingClientRect().top + now;
  return Math.round(top - innerHeight * 0.5 + (index - 1 + at) * innerHeight);
}, [n, t]);

// Milestone n: whether it is current, and its drawing's box against its year's box.
const milestone = (page, n) => page.evaluate((index) => {
  const item = document.querySelectorAll(".about-journey__item")[index - 1];
  const thumb = item.querySelector(".about-journey__thumb").getBoundingClientRect();
  const year = item.querySelector(".about-journey__year").getBoundingClientRect();
  return { current: item.classList.contains("is-current"), thumbRight: thumb.right, thumbTop: thumb.top, thumbHeight: thumb.height,
    yearLeft: year.left, yearTop: year.top };
}, n);

// Locomotive eases the last pixels of a glide per frame (lerp), so the landing takes as many frames as it takes: on a CPU
// slowed by TT_CPU_THROTTLE a 1.1s mark jump lands in about 4-5s at 4x. The wait scales with the throttle the harness applies.
const SETTLE_TIMEOUT = 5000 * Math.max(1, Number(process.env.TT_CPU_THROTTLE) || 1);

// Waits until milestone n (1-based) is current and the page rests on its settled point.
const settledOn = async (page, n) => {
  const y = await stepAt(page, n, SETTLE);
  await page.waitForFunction(([index, target]) => {
    const now = /** @type {JourneyWindow} */ (window).TruongThinhMotion.getLogicalScroll();
    return Math.abs(now - target) < 3 && document.querySelectorAll(".about-journey__item")[index].classList.contains("is-current");
  }, [n - 1, y], { timeout: SETTLE_TIMEOUT });
};

test("1440: each wheel gesture moves exactly one milestone, a year mark jumps to its milestone, the ends scroll on", async () => {
  const browser = await launchBrowser();
  const { context, page } = await openPage(browser, VIEWPORTS.desktop, MOTION);
  try {
    await page.goto(`${BASE_URL}/about/`, { waitUntil: "load" });
    await page.waitForSelector(".about-journey.is-pinned");
    await logicalScroll(page, await stepAt(page, 3, SETTLE));
    await settleTransitions(page);
    await page.mouse.move(900, 500);
    await scrollByDistance(page, 120, { step: 120, maxTurns: 1 });
    await settledOn(page, 4);
    // The logical scroll lands at once; the change swallows wheel input until the new milestone has begun to come in.
    await quietFor(page, 700);
    // A long burst (wheel inertia) still moves one milestone. Inertia comes as one stream the device queues every frame,
    // however busy the page is, so the twelve ticks go out together; one tick per page round trip (scrollByDistance) spaced
    // them by the page's own frame time, 200-700ms apart on a 4x slower CPU, which is a row of separate notches instead.
    const cdp = await context.newCDPSession(page);
    await Promise.all(Array.from({ length: 12 }, () => cdp.send("Input.dispatchMouseEvent", { type: "mouseWheel", x: 900, y: 500, deltaX: 0, deltaY: 120 })));
    await settledOn(page, 5);
    await quietFor(page, 700);
    await scrollByDistance(page, -120, { step: 120, maxTurns: 1 });
    await settledOn(page, 4);
    const list = await page.evaluate(() => document.querySelector(".about-journey__list").getBoundingClientRect().top);
    assert(Math.abs(list) <= 1, `the list stays pinned: ${list}`);
    await quietFor(page, 700);
    await page.locator(".about-journey__stop").nth(7).click();
    await settledOn(page, 8);
    assert.equal(await page.locator(".about-journey__stop[aria-current]").textContent(), "2021");
    await quietFor(page, 700);
    await scrollByDistance(page, 120, { step: 120, maxTurns: 1 });
    await settledOn(page, 9);
    await quietFor(page, 700);
    const end = await stepAt(page, 9, SETTLE);
    await scrollByDistance(page, 120, { step: 120, maxTurns: 1 });
    await page.waitForFunction((y) => /** @type {JourneyWindow} */ (window).TruongThinhMotion.getLogicalScroll() > y + 30, end);
  } finally {
    await context.close();
    await browser.close();
  }
});

test("1440: Page Down and Page Up step one milestone inside the pinned journey and leave it past the last", async () => {
  const browser = await launchBrowser();
  const { context, page } = await openPage(browser, VIEWPORTS.desktop, MOTION);
  try {
    await page.goto(`${BASE_URL}/about/`, { waitUntil: "load" });
    await page.waitForSelector(".about-journey.is-pinned");
    await logicalScroll(page, await stepAt(page, 3, SETTLE));
    await settleTransitions(page);
    await page.keyboard.press("PageDown");
    await settledOn(page, 4);
    await quietFor(page, 700);
    await page.keyboard.press("PageUp");
    await settledOn(page, 3);
    await logicalScroll(page, await stepAt(page, 9, SETTLE));
    await settleTransitions(page);
    const end = await stepAt(page, 9, SETTLE);
    await page.keyboard.press("PageDown");
    await page.waitForFunction((y) => /** @type {JourneyWindow} */ (window).TruongThinhMotion.getLogicalScroll() > y + 200, end);
  } finally {
    await context.close();
    await browser.close();
  }
});

// Owner 2026-12-13 (interview): portrait phones get the vertical timeline. A swipe on the drawing steps one milestone; a
// swipe in a text that can still scroll scrolls it, and only the next swipe at its end steps; a mark jumps; turning the
// phone keeps the milestone in the horizontal timeline.
test("320x568 portrait: swipes step milestones, the text scrolls first, a mark jumps, a rotation keeps the milestone", async () => {
  const browser = await launchBrowser();
  const { context, page } = await openPage(browser, { ...viewportAt(320, 568), hasTouch: true, isMobile: true }, MOTION);
  const errors = [];
  page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
  try {
    await page.goto(`${BASE_URL}/about/`, { waitUntil: "load" });
    await page.waitForSelector(".about-journey.is-pinned");
    await logicalScroll(page, await stepAt(page, 1, SETTLE));
    await settleTransitions(page);
    const current = () => page.evaluate(() => [...document.querySelectorAll(".about-journey__item")].findIndex((item) => item.classList.contains("is-current")));
    const cdp = await context.newCDPSession(page);
    const swipe = async (selector, dy) => {
      const point = await page.evaluate((sel) => {
        const box = document.querySelector(sel).getBoundingClientRect();
        return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
      }, selector);
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point] });
      for (let k = 1; k <= 8; k++) {
        await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: point.x, y: point.y - dy * k / 8 }] });
        await frames(page, 1);
      }
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    };
    await swipe(".about-journey__item.is-shown .about-journey__thumb", 200);
    await settledOn(page, 2);
    await quietFor(page, 700);
    // 2005 has the longest text: at 320x568 it scrolls inside its box.
    const copy = ".about-journey__item.is-shown .about-journey__copy";
    assert.ok(await page.evaluate((sel) => { const c = document.querySelector(sel); return c.scrollHeight > c.clientHeight + 1; }, copy), "the 2005 text overflows its box at 320x568");
    await swipe(copy, 120);
    await quietFor(page, 700);
    assert.equal(await current(), 1, "a swipe in a text that can scroll stays on the milestone");
    assert.ok(await page.evaluate((sel) => document.querySelector(sel).scrollTop > 0, copy), "and scrolls the text");
    await page.evaluate((sel) => { const c = document.querySelector(sel); c.scrollTop = c.scrollHeight; }, copy);
    await swipe(copy, 120);
    await settledOn(page, 3);
    await quietFor(page, 700);
    await swipe(".about-journey__item.is-shown .about-journey__year", -200);
    await settledOn(page, 2);
    await quietFor(page, 700);
    await page.locator(".about-journey__stop").nth(7).tap();
    await settledOn(page, 8);
    assert.equal(await page.locator(".about-journey__stop[aria-current='step']").count(), 1);
    // Turn the phone once the jump has landed (the glide itself takes --dur-card plus the distance). 270px tall leaves too little room
    // under the 80px touch header to pin, so the timeline falls back to the strip; the pinned landscape case is about-journey-phone.
    await quietFor(page, 1200);
    await page.setViewportSize({ width: 568, height: 270 });
    await page.waitForSelector(".about-journey.is-carousel");
    await quietFor(page, 1200);
    assert.equal(await current(), 7, "turning the phone keeps the milestone in the horizontal timeline");
    const seen = await page.evaluate(() => {
      const strip = document.querySelector(".about-journey__index").getBoundingClientRect();
      const card = document.querySelector(".about-journey__item.is-current").getBoundingClientRect();
      return { strip: strip.top, stripBottom: strip.bottom, top: card.top, bottom: card.bottom, height: innerHeight };
    });
    assert(seen.strip >= 0 && seen.top >= seen.stripBottom - 1 && seen.bottom <= seen.height + 1,
      `after turning the phone the card sits whole under the year strip: ${JSON.stringify(seen)}`);
    await page.setViewportSize({ width: 320, height: 568 });
    await page.waitForSelector(".about-journey.is-pinned");
    await quietFor(page, 1200);
    assert.equal(await current(), 7, "turning back keeps the milestone in the vertical timeline");
    assert.deepEqual(errors, [], "no console errors while swiping and turning");
  } finally {
    await context.close();
    await browser.close();
  }
});

test("phones: only the shown milestone takes focus, its text is a named scrollable region; a 200% zoom falls back to the strip", async () => {
  const browser = await launchBrowser();
  const { context, page } = await openPage(browser, viewportAt(390, 844), MOTION);
  try {
    await page.goto(`${BASE_URL}/about/`, { waitUntil: "load" });
    await page.waitForSelector(".about-journey.is-pinned");
    await logicalScroll(page, await stepAt(page, 2, SETTLE));
    await page.waitForFunction(() => document.querySelectorAll(".about-journey__item")[1].classList.contains("is-shown"));
    const state = await page.evaluate(() => {
      const items = /** @type {HTMLElement[]} */ ([...document.querySelectorAll(".about-journey__item")]);
      const copy = /** @type {HTMLElement} */ (items[1].querySelector(".about-journey__copy"));
      return { inert: items.map((item) => item.inert), tab: copy.tabIndex, role: copy.getAttribute("role"),
        label: document.getElementById(copy.getAttribute("aria-labelledby") ?? "")?.textContent.trim(),
        first: document.querySelector(".about-journey__list").firstElementChild.className };
    });
    assert.deepEqual(state.inert, [true, false, true, true, true, true, true, true, true], "hidden milestones are inert");
    assert.equal(state.tab, 0);
    assert.equal(state.role, "region");
    assert.equal(state.label, "2005");
    assert.match(state.first, /about-journey__index/, "the year marks come first in reading order");
    // About 200% zoom on a 390px phone: too little room to pin.
    await page.setViewportSize({ width: 195, height: 422 });
    await page.waitForSelector(".about-journey.is-carousel");
    // The header lockup already overflows at this width (not this change); the timeline itself must not.
    const spill = await page.evaluate(() => [...document.querySelectorAll(".about-journey__index, .about-journey__item.is-current, .about-journey__item.is-current *")]
      .filter((el) => el.getBoundingClientRect().right > document.documentElement.clientWidth + 1).length);
    assert.equal(spill, 0);
    // Reduced motion at 320px: the static strip's nine labels never widen the page (footer suite, 2026-12-14).
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setViewportSize({ width: 320, height: 912 });
    await page.waitForSelector(".about-journey.is-carousel");
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
  } finally {
    await context.close();
    await browser.close();
  }
});

test("390x844 portrait: a swipe on the last milestone's finished text carries on out of the timeline", async () => {
  const browser = await launchBrowser();
  const { context, page } = await openPage(browser, { ...viewportAt(390, 844), hasTouch: true, isMobile: true }, MOTION);
  try {
    await page.goto(`${BASE_URL}/about/`, { waitUntil: "load" });
    await page.waitForSelector(".about-journey.is-pinned");
    await logicalScroll(page, await stepAt(page, 9, SETTLE));
    await settleTransitions(page);
    await quietFor(page, 700);
    const copy = ".about-journey__item.is-shown .about-journey__copy";
    await page.evaluate((sel) => { const c = document.querySelector(sel); c.scrollTop = c.scrollHeight; }, copy);
    const before = await page.evaluate(() => scrollY);
    const cdp = await context.newCDPSession(page);
    const point = await page.evaluate((sel) => { const b = document.querySelector(sel).getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; }, copy);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point] });
    for (let k = 1; k <= 8; k++) {
      await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: point.x, y: point.y - 25 * k }] });
      await frames(page, 1);
    }
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await page.waitForFunction((y) => scrollY > y + 40, before, { timeout: 4000 });
  } finally {
    await context.close();
    await browser.close();
  }
});

// Owner 2026-12-14: no empty stage under the rail while the timeline scrolls into view.
for (const viewport of [viewportAt(390, 844), VIEWPORTS.desktop]) {
  test(`${viewport.width}px: the first milestone plays as soon as the stage comes into view`, async () => {
    const browser = await launchBrowser();
    const { context, page } = await openPage(browser, viewport, MOTION);
    try {
      await page.goto(`${BASE_URL}/about/`, { waitUntil: "load" });
      await page.waitForSelector(".about-journey.is-pinned");
      const y = await page.evaluate(() => Math.round(document.querySelector(".about-journey").getBoundingClientRect().top
        + (/** @type {JourneyWindow} */ (window).TruongThinhMotion?.getLogicalScroll?.() ?? scrollY) - innerHeight * 0.6));
      await logicalScroll(page, y);
      await page.waitForFunction(() => document.querySelector(".about-journey__item").classList.contains("is-shown"), null, { timeout: 3000 });
    } finally {
      await context.close();
      await browser.close();
    }
  });
}

// Owner 2026-12-13: the text block sits as near the vertical centre as it can and at the same place for every milestone,
// on desktop, portrait phones and landscape phones; landscape phones put the drawing beside the text.
for (const [width, height] of [[1366, 768], [390, 844], [320, 568], [844, 390], [915, 412], [568, 320]]) {
  test(`${width}x${height}: every title starts at one spot, the text block is centred where it fits, nothing spills sideways`, async () => {
    const browser = await launchBrowser();
    const { context, page } = await openPage(browser, viewportAt(width, height), MOTION);
    try {
      await page.goto(`${BASE_URL}/about/`, { waitUntil: "load" });
      await page.waitForSelector(".about-journey.is-pinned, .about-journey.is-carousel");
      const pinned = await page.evaluate(() => document.querySelector(".about-journey").classList.contains("is-pinned"));
      const spots = [];
      for (let n = 1; n <= 9; n++) {
        if (pinned) await logicalScroll(page, await stepAt(page, n, SETTLE));
        else await page.evaluate((i) => { const list = document.querySelector(".about-journey__list"); list.scrollLeft = i * list.clientWidth; }, n - 1);
        await page.waitForFunction((i) => document.querySelectorAll(".about-journey__item")[i].classList.contains("is-current"), n - 1);
        spots.push(await page.evaluate((i) => {
          const item = document.querySelectorAll(".about-journey__item")[i];
          const box = item.getBoundingClientRect();
          const year = /** @type {HTMLElement} */ (item.querySelector(".about-journey__year"));
          const copy = /** @type {HTMLElement} */ (item.querySelector(".about-journey__copy"));
          const thumb = item.querySelector(".about-journey__thumb").getBoundingClientRect();
          // Layout offsets, free of the rise transform.
          return { year: year.offsetTop, block: copy.offsetTop + copy.offsetHeight - year.offsetTop, itemH: box.height,
            thumbRight: thumb.right - box.left, yearLeft: year.getBoundingClientRect().left - box.left, thumbH: thumb.height,
            thumbTop: thumb.top - box.top, itemBottom: box.bottom, itemW: box.width, thumbW: thumb.width,
            copyScrolls: copy.scrollHeight > copy.clientHeight + 1, copyOverflow: getComputedStyle(copy).overflowY };
        }, n - 1));
      }
      const years = spots.map((s) => s.year);
      if (SOFT) {
      assert(Math.max(...years) - Math.min(...years) <= 1, `every title starts at one spot: ${years}`);
      }
      const tallest = Math.max(...spots.map((s) => s.block));
      // Owner 2026-12-13 (interview): on phones each milestone fits one screen; only its text scrolls, inside its own box.
      const fitsScreen = (s) => s.itemH <= height && (!s.copyScrolls || s.copyOverflow === "auto");
      if (pinned && width > 980) {
        const stage = await page.evaluate(() => {
          const list = document.querySelector(".about-journey__list");
          const cs = getComputedStyle(list);
          return list.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
        });
        if (SOFT) {
        assert(Math.abs(years[0] + tallest / 2 - stage / 2) <= 2, `the tallest text block is centred on the stage: ${years[0]} + ${tallest}/2 vs ${stage}/2`);
        }
      } else if (pinned && width > height) {
        // Owner 2026-12-14: landscape phones pin like desktop and portrait, the year strip across the top.
        if (SOFT) {
        assert(spots.every((s) => s.thumbRight <= s.yearLeft), "landscape phones put the drawing beside the text");
        assert(spots.every((s) => s.thumbW / s.itemW > 0.26 && s.thumbW / s.itemW < 0.34), `drawing takes a third: ${spots[0].thumbW} of ${spots[0].itemW}`);
        }
        assert(spots.every(fitsScreen), `every milestone fits one screen: ${JSON.stringify(spots.map((s) => [s.itemH, s.copyScrolls]))}`);
        const across = await page.evaluate(() => {
          const marks = [...document.querySelectorAll(".about-journey__index > li")].map((li) => li.getBoundingClientRect());
          const list = document.querySelector(".about-journey__list").getBoundingClientRect();
          return { first: marks[0].left, last: marks.at(-1).right, width: innerWidth, listTop: list.top, listBottom: list.bottom,
            header: document.querySelector(".site-header").getBoundingClientRect().bottom,
            buttonsLeft: /** @type {HTMLElement | null} */ (document.querySelector(".floating-cta"))?.offsetLeft ?? innerWidth, height: innerHeight };
        });
        // Owner 2026-12-14: the strip runs along the stage bottom and stops before the floating buttons.
        // Owner 2026-12-14: even gaps at both ends (about-journey-phone.e2e.mjs checks them); here only clear of the buttons.
        assert(across.last <= across.buttonsLeft - 8, `the year strip stops before the buttons: ${JSON.stringify(across)}`);
        assert(across.listTop >= across.header - 1 && across.listBottom <= across.height, `the stage sits under the header, on screen: ${JSON.stringify(across)}`);
      } else if (pinned) {
        assert(height > width, "portrait phones get the vertical timeline");
        if (SOFT) {
        assert(new Set(spots.map((s) => Math.round(s.thumbH))).size === 1, "portrait milestones share one drawing box");
        // Owner 2026-12-14: drawing and text split the stage in two equal rows.
        assert(spots.every((s) => Math.abs(s.thumbH - (s.itemH - 16) / 2) <= 2), `drawing takes half the stage: ${spots[0].thumbH} of ${spots[0].itemH}`);
        }
        // Owner 2026-12-14: the timeline stops above the floating contact buttons.
        const zones = await page.evaluate(() => ({ list: document.querySelector(".about-journey__list").getBoundingClientRect().bottom,
          buttons: document.querySelector(".floating-cta")?.getBoundingClientRect().top ?? innerHeight,
          header: document.querySelector(".site-header").getBoundingClientRect().bottom, top: document.querySelector(".about-journey__list").getBoundingClientRect().top }));
        assert(zones.list <= zones.buttons + 1 && zones.top >= zones.header - 1, `the timeline sits between the header and the buttons: ${JSON.stringify(zones)}`);
        assert(spots.every(fitsScreen), `every milestone fits one screen: ${JSON.stringify(spots.map((s) => [s.itemBottom, s.copyScrolls]))}`);
        const rail = await page.evaluate(() => {
          const box = document.querySelector(".about-journey__rail").getBoundingClientRect();
          const list = document.querySelector(".about-journey__list").getBoundingClientRect();
          return { left: box.left, height: box.height, list: list.height };
        });
        // Owner 2026-12-14: the rail ends sit evenly under the header and above the screen bottom (about-journey-phone.e2e.mjs).
        if (SOFT) {
        assert(rail.left < 24 && rail.height > rail.list * 0.6, `the rail runs down the left edge over most of the stage: ${JSON.stringify(rail)}`);
        }
      } else {
        assert(width > height, "landscape phones get the horizontal timeline");
        if (SOFT) {
        assert(spots.every((s) => s.thumbRight <= s.yearLeft), "landscape phones put the drawing beside the text");
        // Owner 2026-12-14: one row, three columns: the drawing one, the text two.
        assert(spots.every((s) => s.thumbW / s.itemW > 0.26 && s.thumbW / s.itemW < 0.34), `drawing takes a third: ${spots[0].thumbW} of ${spots[0].itemW}`);
        }
        const room = await page.evaluate(() => {
          const bottom = parseFloat(/** @type {HTMLElement} */ (document.querySelector(".about-journey__list")).style.getPropertyValue("--about-journey-bottom"));
          const strip = parseFloat(/** @type {HTMLElement} */ (document.querySelector(".about-journey__list")).style.getPropertyValue("--about-journey-strip-top"));
          const index = document.querySelector(".about-journey__index").getBoundingClientRect().height;
          return { bottom, free: innerHeight - strip - index - bottom };
        });
        if (SOFT) {
        assert(room.bottom > 0 && spots.every((s) => s.itemH <= room.free), `the card fits between the year strip and the buttons: ${JSON.stringify(room)}`);
        assert(spots.every((s) => Math.abs(s.thumbTop) <= 1), "the drawing sits at the card top");
        }
        assert(spots.every(fitsScreen), `every milestone fits one screen: ${JSON.stringify(spots.map((s) => [s.itemBottom, s.copyScrolls]))}`);
        const strip = await page.evaluate(() => {
          const marks = [...document.querySelectorAll(".about-journey__index > li")].map((li) => li.getBoundingClientRect());
          return { first: marks[0].left, last: marks.at(-1).right, width: innerWidth };
        });
        if (SOFT) {
        assert(strip.first < 24 && strip.last > strip.width - 24, `the year strip spans the screen width: ${JSON.stringify(strip)}`);
        }
      }
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      assert.equal(overflow, 0);
    } finally {
      await context.close();
      await browser.close();
    }
  });
}

for (const locale of ["", "en/"]) {
  test(`/${locale}about/ ends with the client logos then the CTA, nine milestones, nine drawings, no kicker`, async () => {
    const browser = await launchBrowser();
    const { context, page } = await openPage(browser, VIEWPORTS.desktop, MOTION);
    try {
      await page.goto(`${BASE_URL}/${locale}about/`, { waitUntil: "load" });
      const order = await page.evaluate(() => {
        const blocks = [...document.querySelectorAll("main > *")];
        return { last: blocks.at(-1).className, before: blocks.at(-2).className,
          cta: document.querySelector("#tu-van a")?.dataset.cta, items: document.querySelectorAll(".about-journey__item").length,
          arts: document.querySelectorAll(".about-journey__art[data-journey-art]").length,
          abf: /\bABF\b/.test(document.body.innerHTML), model: /FN-?353/i.test(document.body.innerHTML),
          years: [...document.querySelectorAll(".about-journey__year > [data-slot]")].map((year) => year.textContent.trim()),
          kickers: document.querySelectorAll("main .detail-eyebrow, main [class*='kicker'], #tu-van .detail-cta__copy > p").length,
          sheetSize: /1220|2440/.test([...document.querySelectorAll(".about-journey [data-journey-art], .about-journey__item")].map((el) => el.textContent).join(" ")) };
      });
      assert.match(order.last, /\bdetail-cta\b/);
      assert.match(order.before, /\bclient-logo-marquee\b/);
      assert.equal(order.cta, "about-1");
      assert.equal(order.items, 9);
      assert.equal(order.arts, 9);
      assert.equal(order.years[7], "2021", "the edge bander milestone sits between 2020 and today (owner 2026-11-24)");
      assert.equal(order.abf, false);
      assert.equal(order.model, false, "no machine model number anywhere (owner 2026-11-24)");
      assert.equal(order.kickers, 0, "no kicker in the content (owner 2026-11-24)");
      assert.equal(order.sheetSize, false, "no sheet size written on the 2020 drawing (owner 2026-11-24)");
    } finally {
      await context.close();
      await browser.close();
    }
  });
}

test("1440: the pinned stage shows one milestone at a time, its drawing beside its year and nine year marks on the rail", async () => {
  const browser = await launchBrowser();
  const { context, page } = await openPage(browser, VIEWPORTS.desktop, MOTION);
  try {
    await page.goto(`${BASE_URL}/about/`, { waitUntil: "load" });
    await page.waitForSelector(".about-journey.is-pinned");
    await logicalScroll(page, await stepAt(page, 2, 0.9));
    await settleTransitions(page);
    const first = await milestone(page, 2);
    assert(first.current, "the printer is current during its step");
    if (SOFT) {
    assert(first.thumbHeight > 200 && first.thumbRight < first.yearLeft, "the drawing sits in the left column beside its year");
    }
    const rail = await page.evaluate(() => {
      const track = document.querySelector(".about-journey__rail");
      const middle = document.documentElement.clientWidth / 2;
      const box = track.getBoundingClientRect();
      const stops = [...document.querySelectorAll(".about-journey__stop")];
      // Each mark is the button's last 12px, centred on the rail.
      const offsets = [box.left + box.width / 2, ...stops.map((stop) => stop.getBoundingClientRect().right - 6)].map((x) => Math.abs(x - middle));
      const tops = stops.map((stop) => stop.getBoundingClientRect().top + stop.getBoundingClientRect().height / 2);
      return { offset: Math.max(...offsets), count: stops.length, current: document.querySelector(".about-journey__stop[aria-current]")?.textContent,
        nodes: [...document.querySelectorAll(".about-journey__node")].filter((node) => getComputedStyle(node).display !== "none").length,
        span: [tops[0] - box.top, box.bottom - tops.at(-1)], labels: stops.map((stop) => stop.textContent),
        years: [...document.querySelectorAll(".about-journey__year > [data-slot]")].map((year) => year.textContent.trim()) };
    });
    if (SOFT) {
    assert(rail.offset <= 1, `rail and marks stay on the viewport centerline: ${rail.offset}`);
    }
    assert.equal(rail.count, 9);
    assert.deepEqual(rail.labels, rail.years, "each mark is labelled with its milestone's heading");
    assert.equal(rail.current, "2005", "the current milestone's mark is marked");
    assert.equal(rail.nodes, 0, "the year marks replace the per-milestone nodes");
    if (SOFT) {
    assert(rail.span.every((gap) => Math.abs(gap) <= 1), `the marks run from the rail's top to its bottom: ${rail.span}`);
    }
    await logicalScroll(page, await stepAt(page, 4, 0.9));
    await settleTransitions(page);
    const later = await milestone(page, 4);
    assert(later.current && !(await milestone(page, 2)).current, "scrolling moves the current milestone");
    if (SOFT) {
    assert(Math.abs(later.yearLeft - first.yearLeft) <= 1 && Math.abs(later.yearTop - first.yearTop) <= 1,
      `every title sits at the same place (owner 2026-12-13): ${first.yearTop} vs ${later.yearTop}`);
    }
    const hidden = await page.evaluate(() => {
      const cs = getComputedStyle(document.querySelectorAll(".about-journey__item")[1]);
      return { opacity: cs.opacity, pointer: cs.pointerEvents, visibility: cs.visibility };
    });
    if (SOFT) {
    assert.deepEqual(hidden, { opacity: "0", pointer: "none", visibility: "visible" },
      "a passed milestone leaves the stage but stays readable to assistive technology");
    }
    assert.equal(await page.locator(".about-journey__stop[aria-current='step']").count(), 1, "the current mark carries aria-current=step");
    const contain = await page.evaluate(() => [...new Set([...document.querySelectorAll(".about-journey__item")].map((item) => {
      const cs = getComputedStyle(item); return `${cs.contentVisibility}/${cs.contain}`; }))]);
    if (SOFT) {
    assert.deepEqual(contain, ["visible/none"], "no paint containment on the item: the drawing sits outside its box and would be clipped blank (2026-11-30)");
    }
    const still = await page.evaluate(() => {
      const journey = document.querySelector(".about-journey");
      return { inline: [...journey.querySelectorAll("[data-journey-art] *")].filter((el) => el.style.strokeDashoffset || el.style.fillOpacity).length,
        offset: Number(getComputedStyle(journey.querySelector(".about-journey__brush")).strokeDashoffset.match(/-?[\d.]+/)[0]) };
    });
    if (SOFT) {
    assert.deepEqual(still, { inline: 0, offset: 0 }, "the print mask leaves every SVG stroke complete");
    }
  } finally {
    await context.close();
    await browser.close();
  }
});

// Owner 2026-12-20: content moves only from one milestone to another. The milestone the page comes in on shows whole; a step
// brings its text in and prints its drawing (lines, then halftone); a step back to it replays them.
if (SOFT) {
test("a step plays on the site's beats: the text comes in, the print strokes then fills; the milestone the page lands on shows whole", async () => {
  const browser = await launchBrowser();
  const { context, page } = await openPage(browser, VIEWPORTS.desktop, MOTION);
  try {
    await page.goto(`${BASE_URL}/about/`, { waitUntil: "load" });
    const printer = page.locator('[data-journey-step="2"] .about-journey__thumb');
    await printer.evaluate((thumb) => {
      const passes = [];
      for (const method of ["stroke", "fill"]) {
        const original = CanvasRenderingContext2D.prototype[method];
        CanvasRenderingContext2D.prototype[method] = function (...args) {
          // The two-layer mask strokes and fills off-screen canvases; only one milestone prints at a time.
          if ((thumb.contains(this.canvas) || !this.canvas.isConnected) && passes.at(-1) !== method) {
            passes.push(method);
            thumb.dataset.passes = passes.join(",");
          }
          return original.apply(this, args);
        };
      }
    });
    // Coming in: at some frame the new text is partly in.
    const rising = () => printer.evaluate((thumb) => new Promise((resolve) => {
      const item = thumb.parentElement;
      const until = performance.now() + 3000;
      const tick = () => {
        const copy = Number(getComputedStyle(item.querySelector("p")).opacity);
        if (copy > 0 && copy < 1) resolve(true);
        else if (performance.now() > until) resolve(false);
        else requestAnimationFrame(tick);
      };
      tick();
    }));
    const done = () => page.waitForFunction(() => {
      const item = document.querySelector('[data-journey-step="2"]');
      return item.classList.contains("is-shown") && !item.querySelector(".about-journey__thumb canvas:not(.about-journey__plate)")
        && getComputedStyle(item.querySelector("p")).opacity === "1"
        && document.querySelector(".about-journey__rail-fill").getBoundingClientRect().height > 0;
    }, null, { timeout: 5000 });
    await page.waitForSelector(".about-journey.is-pinned");
    await logicalScroll(page, await stepAt(page, 1, SETTLE));
    await page.waitForFunction(() => document.querySelector('[data-journey-step="1"]').classList.contains("is-shown"));
    assert.deepEqual(await page.evaluate(() => {
      const item = document.querySelector('[data-journey-step="1"]');
      return { masked: !!item.querySelector(".about-journey__thumb canvas:not(.about-journey__plate)"), copy: getComputedStyle(item.querySelector("p")).opacity };
    }), { masked: false, copy: "1" }, "the milestone the page lands on shows whole, its drawing printed");
    const pending = rising();
    await logicalScroll(page, await stepAt(page, 2, SETTLE));
    assert.ok(await pending, "a step brings the new text in");
    await done();
    // Lines draw first: each closed shape is laid in paper (fill) as its lines start (stroke), then the halftone pass fills.
    const first = (await printer.getAttribute("data-passes")) ?? "";
    assert.match(first, /stroke/, "the lines draw");
    assert.match(first, /fill$/, "the halftone fills last");
    await logicalScroll(page, await stepAt(page, 4, SETTLE));
    await page.waitForFunction(() => getComputedStyle(document.querySelector('[data-journey-step="2"]')).opacity === "0");
    await logicalScroll(page, await stepAt(page, 2, SETTLE));
    await done();
    const again = (await printer.getAttribute("data-passes")) ?? "";
    assert.ok(again.length > first.length && again.startsWith(first) && /stroke/.test(again.slice(first.length)), "coming back replays the print");
    await page.emulateMedia({ reducedMotion: "reduce" });
    await logicalScroll(page, await yearAt(page, 6, 0.3));
    assert.equal(await page.locator(".about-journey__thumb canvas:not(.about-journey__plate)").count(), 0);
    assert.equal(await page.locator('[data-journey-step="6"] .about-journey__thumb svg')
      .evaluate((svg) => getComputedStyle(svg).opacity), "1");
  } finally {
    await context.close();
    await browser.close();
  }
});
}

// The dot pitch on screen of every dot screen, per drawing.
const tramPitches = (page) => page.evaluate(() => [...document.querySelectorAll(".about-journey__thumb")].map((thumb) => {
  const svg = /** @type {SVGSVGElement} */ (thumb.querySelector(":scope > svg"));
  const href = svg.querySelector("use")?.href.baseVal;
  const defs = href ? document.getElementById(href.slice(1))?.closest("svg") : svg;
  const rect = svg.getBoundingClientRect();
  const scale = Math.min(rect.width / svg.viewBox.baseVal.width, rect.height / svg.viewBox.baseVal.height);
  return [...(defs?.querySelectorAll("pattern") ?? [])].filter((p) => p.querySelector("circle")).map((pattern) => {
    const m = /** @type {SVGPatternElement} */ (pattern).patternTransform.baseVal.consolidate()?.matrix;
    return /** @type {SVGPatternElement} */ (pattern).width.baseVal.value * Math.hypot(m?.a ?? 1, m?.b ?? 0) * scale;
  });
}));

if (SOFT) {
test("the print layers are drawn on the device from the vector, dots follow the box, SVG fallback", async () => {
  const browser = await launchBrowser();
  const { context, page } = await openPage(browser, VIEWPORTS.desktop, { ...MOTION, deviceScaleFactor: 2 });
  try {
    const shipped = [];
    // Each SVG piece the page rasterises stays small, so no single main-thread task parses a whole drawing (the CNC alone
    // is over 200 000 characters).
    await page.addInitScript(() => {
      const make = URL.createObjectURL.bind(URL);
      const sizes = /** @type {number[]} */ ([]);
      /** @type {any} */ (window).svgPieces = sizes;
      URL.createObjectURL = (blob) => {
        if (blob instanceof Blob && blob.type === "image/svg+xml") sizes.push(blob.size);
        return make(blob);
      };
    });
    page.on("request", (request) => { if (/\/assets\/journey\/.*\.webp/.test(request.url())) shipped.push(request.url()); });
    await page.goto(`${BASE_URL}/about/`, { waitUntil: "load" });
    for (const step of [1, 5, 7, 9]) {
      const thumb = page.locator(`[data-journey-step="${step}"] .about-journey__thumb`);
      await logicalScroll(page, await stepAt(page, step, 0));
      await thumb.locator(".about-journey__plate").waitFor({ state: "attached", timeout: 8000 });
      const [natural, box] = await thumb.evaluate((node) => [
        /** @type {HTMLCanvasElement} */ (node.querySelector(":scope > .about-journey__plate")).width,
        node.querySelector(":scope > svg")?.getBoundingClientRect().width ?? 0,
      ]);
      assert.ok(natural <= box * 2 + 2 && natural > box * 1.5, `step ${step}: plate ${natural}px for a ${box}px box at DPR 2`);
      assert.equal(await thumb.locator("svg").isVisible(), false);
      // The first milestone prints as the stage comes into view, before its layers are waited for: the others print on
      // the step into them.
      if (step === 1) continue;
      await logicalScroll(page, await stepAt(page, step, 0.5));
      await thumb.locator("canvas:not(.about-journey__plate)").waitFor({ timeout: 3000 });
    }
    assert.deepEqual(shipped, []);
    const pieces = await page.evaluate(() => /** @type {number[]} */ (/** @type {any} */ (window).svgPieces));
    assert.ok(pieces.length > 8, `${pieces.length} SVG pieces`);
    assert.ok(Math.max(...pieces) < 90_000, `largest SVG piece ${Math.max(...pieces)} bytes`);
    // The dots follow the box like the approved plates (owner 2026-12-14): one pitch for the nine drawings in a layout,
    // the same share of the box in every layout.
    const shares = [];
    for (const size of [VIEWPORTS.desktop, { width: 390, height: 844 }, { width: 844, height: 390 }]) {
      await page.setViewportSize(size);
      await page.waitForFunction(() => document.querySelector(".about-journey__thumb svg")?.getBoundingClientRect().width, null, { timeout: 5000 });
      const pitches = (await tramPitches(page)).flat();
      // The drawing's own width on screen (the box letterboxes it on a wide, short phone).
      const box = await page.evaluate(() => {
        const svg = /** @type {SVGSVGElement} */ (document.querySelector(".about-journey__thumb svg"));
        const rect = svg.getBoundingClientRect();
        const { width, height } = svg.viewBox.baseVal;
        return Math.min(rect.width / width, rect.height / height) * width;
      });
      assert.ok(pitches.length > 500);
      assert.ok(Math.max(...pitches) / Math.min(...pitches) < 1.02, `${size.width}x${size.height}: pitches ${Math.min(...pitches)} to ${Math.max(...pitches)}`);
      shares.push(pitches[0] / box);
    }
    assert.ok(Math.max(...shares) / Math.min(...shares) < 1.02, `pitch per box width ${shares.join(", ")}`);
    // A device that cannot draw the layers keeps the SVG and the single-layer mask.
    await page.setViewportSize(VIEWPORTS.desktop);
    await page.addInitScript(() => { HTMLImageElement.prototype.decode = () => Promise.reject(new Error("no decode")); });
    await page.reload({ waitUntil: "load" });
    // The page lands on 2012 whole; the step to 2015 prints (owner 2026-12-20: only a step moves a milestone).
    await logicalScroll(page, await stepAt(page, 4, SETTLE));
    await page.waitForFunction(() => document.querySelector('[data-journey-step="4"]').classList.contains("is-shown"));
    await logicalScroll(page, await stepAt(page, 5, 0.5));
    await page.locator('[data-journey-step="5"] .about-journey__thumb canvas:not(.about-journey__plate)').waitFor({ timeout: 4000 });
    assert.ok(await page.locator('[data-journey-step="5"] .about-journey__thumb svg').isVisible());
  } finally {
    await context.close();
    await browser.close();
  }
});
}

// Tone of each drawing (owner 2026-12-14: keep the look of the approved plates; 2026-12-15: even out how dark the nine
// print): the mean colour of a 20 x 18 grid over each drawing, from the plates of the evened-out version. A lost screen,
// a drawing printing darker or lighter, or a changed --art-tone moves it.
const approvedTone = JSON.parse(readFileSync(new URL("./fixtures/about-journey-approved-tone.json", import.meta.url), "utf8"));

if (SOFT) {
test("the nine drawings keep their reviewed tone on desktop and phone", async () => {
  const browser = await launchBrowser();
  try {
    /** @type {Array<[{ width: number, height: number }, number]>} */
    const layouts = [[VIEWPORTS.desktop, 2], [{ width: 411, height: 782 }, 2.625]];
    for (const [size, scale] of layouts) {
      const { context, page } = await openPage(browser, size, { ...MOTION, deviceScaleFactor: scale });
      await page.goto(`${BASE_URL}/about/`, { waitUntil: "load" });
      await page.evaluate(() => document.querySelector(".about-journey")?.scrollIntoView());
      await page.waitForFunction(() => document.querySelectorAll(".about-journey__plate").length === 9, null, { timeout: 60_000 });
      const grids = await page.evaluate(([gx, gy]) => [...document.querySelectorAll(".about-journey__plate")].map((node) => {
        const plate = /** @type {HTMLCanvasElement} */ (node);
        const data = plate.getContext("2d")?.getImageData(0, 0, plate.width, plate.height).data ?? new Uint8ClampedArray();
        const cells = [];
        for (let y = 0; y < gy; y += 1) for (let x = 0; x < gx; x += 1) {
          const sum = [0, 0, 0];
          let count = 0;
          for (let py = Math.floor((y * plate.height) / gy); py < Math.floor(((y + 1) * plate.height) / gy); py += 1) {
            for (let px = Math.floor((x * plate.width) / gx); px < Math.floor(((x + 1) * plate.width) / gx); px += 1) {
              const i = (py * plate.width + px) * 4;
              const a = data[i + 3] / 255;
              for (let c = 0; c < 3; c += 1) sum[c] += data[i + c] * a + 255 * (1 - a);
              count += 1;
            }
          }
          cells.push(...sum.map((value) => value / count));
        }
        return cells;
      }), approvedTone.grid);
      grids.forEach((cells, i) => {
        const gaps = cells.map((value, k) => Math.abs(value - approvedTone.figures[i][k]));
        const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length;
        assert.ok(mean < 1.5 && Math.max(...gaps) < 12, `${size.width}px, milestone ${i + 1}: mean gap ${mean.toFixed(2)}, worst ${Math.max(...gaps).toFixed(0)}`);
      });
      await context.close();
    }
  } finally {
    await browser.close();
  }
});
}

test("a milestone stepped into straight after load prints on its own layers, not the fallback mask", async () => {
  const browser = await launchBrowser();
  const { context, page } = await openPage(browser, VIEWPORTS.desktop, { ...MOTION, deviceScaleFactor: 2 });
  try {
    await page.goto(`${BASE_URL}/about/`, { waitUntil: "load" });
    await page.waitForSelector(".about-journey.is-pinned");
    // The last milestone: in page order its layers would be drawn last. The page lands on 2021 whole, then steps to it.
    await logicalScroll(page, await stepAt(page, 8, SETTLE));
    await page.waitForFunction(() => document.querySelector('[data-journey-step="8"]').classList.contains("is-shown"));
    await page.keyboard.press("PageDown");
    // The fallback mask fades itself through its own opacity; the two-layer mask never sets one. Within the lines phase
    // the print must be on its own layers.
    await page.waitForFunction(() => {
      const mask = /** @type {HTMLCanvasElement | null} */ (document.querySelector('[data-journey-step="9"] .about-journey__thumb canvas:not(.about-journey__plate)'));
      return mask && mask.style.opacity === "";
    }, null, { timeout: 2500 });
  } finally {
    await context.close();
    await browser.close();
  }
});

if (SOFT) {
test("2020 keeps the board upright and centered under the print mask on desktop and mobile", async () => {
  const browser = await launchBrowser();
  const { context, page } = await openPage(browser, VIEWPORTS.desktop, MOTION);
  try {
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto(`${BASE_URL}/about/`, { waitUntil: "load" });
      const thumb = page.locator('[data-journey-step="7"] .about-journey__thumb');
      // Desktop and portrait phones both pin: land on 2017, then step to the 2020 milestone.
      await page.waitForSelector(".about-journey.is-pinned");
      await logicalScroll(page, await stepAt(page, 6, SETTLE));
      await page.waitForFunction(() => document.querySelector('[data-journey-step="6"]').classList.contains("is-shown"));
      await logicalScroll(page, await stepAt(page, 7, 0.5));
      await thumb.locator("canvas:not(.about-journey__plate)").waitFor({ timeout: 4000 });
      const board = await thumb.locator(".about-journey__board").boundingBox();
      const mask = await thumb.boundingBox();
      assert.ok(Math.abs(board.height / board.width - 2) < 0.01);
      // Owner 2026-12-13: the board is sized like the other drawings, so it fills the height of the shared drawing frame (the
      // box's viewBox fit, as for the other eight), not a taller one. The box itself may be taller than the frame when its
      // shape is narrower than the frame's 1.1 (phone layouts), so the frame, not the box, is the measure.
      const frame = await thumb.evaluate((node) => {
        const svg = /** @type {SVGSVGElement} */ (node.querySelector(":scope > svg"));
        const rect = svg.getBoundingClientRect();
        const { width: w, height: h } = svg.viewBox.baseVal;
        return Math.min(rect.width / w, rect.height / h) * h;
      });
      assert.ok(board.height > frame * 0.95 && board.height <= frame + 1, `board at ${width}px: ${board.height}px tall in a ${frame}px frame`);
      assert.ok(Math.abs(board.x + board.width / 2 - mask.x - mask.width / 2) < 1);
    }
  } finally {
    await context.close();
    await browser.close();
  }
});
}

if (SOFT) {
test("1180 then 820 (tablet turned): the one-column journey shows every milestone in ink", async () => {
  const browser = await launchBrowser();
  const { context, page } = await openPage(browser, { width: 1180, height: 820 }, MOTION);
  try {
    await page.goto(`${BASE_URL}/about/`, { waitUntil: "load" });
    await page.waitForFunction(() => document.querySelector(".about-journey")?.classList.contains("is-armed"), null, { timeout: 10_000 });
    await page.setViewportSize({ width: 820, height: 1180 });
    await settleTransitions(page);
    const colors = await page.evaluate(() => [...new Set([...document.querySelectorAll(".about-journey__item")]
      .map((item) => getComputedStyle(item).color))]);
    assert.deepEqual(colors, ["rgb(32, 33, 32)"]);
  } finally {
    await context.close();
    await browser.close();
  }
});
}

for (const [width, height] of [[568, 320], [844, 390], [932, 430]]) {
  test(`${width}x${height} landscape, reduced motion: every milestone shows its own complete drawing in the static strip, nothing overflows`, async () => {
    const browser = await launchBrowser();
    const { context, page } = await openPage(browser, viewportAt(width, height), MOTION);
    try {
      // With motion, landscape phones pin (owner 2026-12-14); reduced motion keeps the static swipe strip.
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto(`${BASE_URL}/about/`, { waitUntil: "load" });
      // Before the rise, a translated span extends its year's scrollHeight by 60px.
      // Check each milestone in its actual reading position, after both text layers settle.
      await page.waitForSelector(".about-journey.is-carousel");
      // Phones and tablets: a swipe strip with a year strip above it (owner 2026-12-13); each year mark brings its card in.
      await logicalScroll(page, await yearAt(page, 1, 0.32));
      for (let n = 1; n <= 9; n++) {
        // A DOM click: Playwright would first scroll the sticky strip to its static place, moving the page.
        await page.locator(".about-journey__stop").nth(n - 1).evaluate((stop) => /** @type {HTMLElement} */ (stop).click());
        // The 2020 sheet is taller, so its year sits lower: read each card with its own year at the reading line.
        await logicalScroll(page, await yearAt(page, n, 0.32));
        await page.waitForFunction((index) => {
          const item = document.querySelectorAll(".about-journey__item")[index];
          const list = document.querySelector(".about-journey__list");
          const box = item.getBoundingClientRect();
          // The strip takes the height of the card in view: a short card leaves no gap under it (owner 2026-12-13).
          // The strip keeps the current year in view.
          const strip = document.querySelector(".about-journey__index").getBoundingClientRect();
          const mark = document.querySelectorAll(".about-journey__index > li")[index].getBoundingClientRect();
          return mark.left >= strip.left - 1 && mark.right <= strip.right + 1
            && Math.abs(box.left - list.getBoundingClientRect().left) < 2 && Math.abs(list.getBoundingClientRect().height - box.height) <= 1
            && document.querySelectorAll(".about-journey__stop")[index].hasAttribute("aria-current")
            && [...item.querySelectorAll(".about-journey__year > span, .about-journey__copy")].every((node) => getComputedStyle(node).opacity === "1");
        }, n - 1, { timeout: 5000 });
      }
      // The polite status names the milestone once a swipe settles.
      await page.waitForFunction(() => document.querySelector(".about-journey [role=status]")?.textContent
        === document.querySelectorAll(".about-journey__year")[8].textContent.trim(), null, { timeout: 3000 });
      const state = await page.evaluate(() => {
        const journey = document.querySelector(".about-journey");
        const thumbs = [...journey.querySelectorAll(".about-journey__item > .about-journey__thumb")]
          .filter((svg) => getComputedStyle(svg).display !== "none" && svg.getBoundingClientRect().height > 40);
        // Cards out of view hold their text 60px low (waiting to rise); the card in view must not clip.
        // The text may scroll in its own box (owner 2026-12-13), so only sideways spill counts for it.
        const clipped = [...journey.querySelectorAll(".about-journey__item.is-shown .about-journey__year")]
          .filter((node) => node.scrollWidth > node.clientWidth + 1 || node.scrollHeight > node.clientHeight + 1).length
          + [...journey.querySelectorAll(".about-journey__item.is-shown .about-journey__copy")].filter((node) => node.scrollWidth > node.clientWidth + 1).length;
        const aside = journey.querySelector(".about-journey__aside");
        // The thumbs <use> the stage drawings: those stay rendered and visible (unseen 1px box) so brush clips resolve.
        const stage = [...aside.querySelectorAll("[data-journey-art]")].filter((svg) => getComputedStyle(svg).visibility !== "visible").length;
        return { thumbs: thumbs.length, aside: { width: aside.getBoundingClientRect().width, opacity: getComputedStyle(aside).opacity,
          display: getComputedStyle(aside).display }, stage, armed: journey.classList.contains("is-armed"), clipped,
          overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          // On the last milestone every segment of the strip line is passed, in the current mark's orange.
          line: [...journey.querySelectorAll(".about-journey__index > li")].slice(0, -1).map((li) => getComputedStyle(li, "::after").backgroundColor),
          orange: getComputedStyle(journey.querySelector(".about-journey__stop[aria-current]"), "::before").backgroundColor };
      });
      assert.equal(state.thumbs, 9);
      if (SOFT) {
      assert(state.aside.width <= 1 && state.aside.opacity === "0" && state.aside.display !== "none", JSON.stringify(state.aside));
      }
      assert.equal(state.stage, 0, "no stage drawing is hidden from the thumbs");
      assert.equal(state.armed, false);
      assert.equal(state.clipped, 0);
      assert.equal(state.overflow, 0);
      if (SOFT) {
      assert(state.line.length === 8 && state.line.every((color) => color === state.orange), JSON.stringify(state.line));
      }
    } finally {
      await context.close();
      await browser.close();
    }
  });
}

// Owner 2026-12-13: the nine drawings read at about one size and sit at the same place in their box. Ink box = the drawing's
// geometry mapped to the screen; size = square root of its area. Pinned desktop and the phone list.
if (SOFT) {
for (const [width, height] of [[1440, 900], [390, 844]]) {
  test(`${width}px: the nine drawings share one size (within 15%) and one centre (within 5% of the box)`, async () => {
    const browser = await launchBrowser();
    const { context, page } = await openPage(browser, viewportAt(width, height), MOTION);
    try {
      await page.goto(`${BASE_URL}/about/`, { waitUntil: "load" });
      const ink = await page.evaluate(() => [...document.querySelectorAll(".about-journey__thumb")].map((thumb) => {
        const svg = thumb.querySelector("svg");
        const node = svg.querySelector("use") || svg.querySelector("g");
        const box = node.getBBox();
        // Map through the viewBox: offset and scale of a centred meet fit.
        const vb = svg.viewBox.baseVal;
        const r = svg.getBoundingClientRect();
        const s = Math.min(r.width / vb.width, r.height / vb.height);
        const ox = (r.width - vb.width * s) / 2 - vb.x * s;
        const oy = (r.height - vb.height * s) / 2 - vb.y * s;
        const w = box.width * s; const h = box.height * s;
        return { size: Math.sqrt(w * h), cx: (ox + (box.x + box.width / 2) * s) / r.width, cy: (oy + (box.y + box.height / 2) * s) / r.height };
      }));
      assert.equal(ink.length, 9);
      const sizes = ink.map((d) => d.size);
      assert.ok(Math.max(...sizes) / Math.min(...sizes) <= 1.15, `sizes ${sizes.map(Math.round)}`);
      for (const d of ink) {
        assert.ok(Math.abs(d.cx - 0.5) <= 0.05 && Math.abs(d.cy - 0.5) <= 0.05, `centre ${d.cx.toFixed(3)}, ${d.cy.toFixed(3)}`);
      }
    } finally {
      await context.close();
      await browser.close();
    }
  });
}
}

// Salvaged from soft/about-journey-motion.e2e.mjs: rapid steps and phone turns are behaviour, so they gate hard here.
// Every timeline animation and the year roll have ended.
const journeySettled = (page) => page.waitForFunction(() => !document.querySelector(".about-journey__odo-layer")
  && document.getAnimations().every((run) => run.playState !== "running" || !/** @type {KeyframeEffect | null} */ (run.effect)?.target?.closest?.(".about-journey")));
// The milestone mark at index n carries aria-current (the item and its mark share an index).
const shownIs = (page, n) => page.waitForFunction((i) => document.querySelectorAll(".about-journey__stop")[i]?.hasAttribute("aria-current"), n);
const currentStop = (page) => page.evaluate(() => [...document.querySelectorAll(".about-journey__stop")].findIndex((stop) => stop.hasAttribute("aria-current")));
const yearTexts = (page) => page.evaluate(() => [...document.querySelectorAll(".about-journey__year")].map((year) => year.textContent.trim()));

test("rapid steps never stack a roll: the year ends right and plain", async () => {
  const browser = await launchBrowser();
  const { context, page } = await openPage(browser, viewportAt(390, 844), MOTION);
  try {
    await page.goto(`${BASE_URL}/about/`, { waitUntil: "load" });
    await page.waitForSelector(".about-journey.is-pinned", { timeout: 10_000 });
    await logicalScroll(page, await stepAt(page, 2, SETTLE));
    await shownIs(page, 1);
    const plain = await yearTexts(page);
    for (let i = 0; i < 4; i += 1) await page.keyboard.press("PageDown");
    // The steps have started (else the settled wait below would pass at once), then every roll has finished.
    await page.waitForFunction(() => [...document.querySelectorAll(".about-journey__stop")].findIndex((stop) => stop.hasAttribute("aria-current")) > 1, null, { timeout: 10_000 });
    await frames(page, 2);
    await journeySettled(page);
    const state = await page.evaluate(() => ({
      rolling: document.querySelectorAll(".about-journey__year.is-rolling, .about-journey__odo-layer").length,
      years: [...document.querySelectorAll(".about-journey__year")].map((year) => year.firstElementChild.children.length),
    }));
    if (SOFT) assert.equal(state.rolling, 0, "no roll is left behind");
    if (SOFT) assert(state.years.every((count) => count === 0), `every year is plain text: ${state.years}`);
    assert.deepEqual(await yearTexts(page), plain, "every year reads its own text again, with no rolled digits left");
  } finally {
    await context.close();
    await browser.close();
  }
});

// Records every frame: how many milestones can be seen, which one, and how far the bar's tip is from its mark (in marks).
const watchStage = (page) => page.evaluate(() => {
  const w = /** @type {any} */ (window);
  cancelAnimationFrame(w.stageFrame);
  const journey = document.querySelector(".about-journey");
  const items = [...journey.querySelectorAll(".about-journey__item")];
  const stops = [...journey.querySelectorAll(".about-journey__stop")];
  const bar = journey.querySelector(".about-journey__rail-fill");
  const middle = (el) => { const box = el.getBoundingClientRect(); return box.top + box.height / 2; };
  w.stage = [];
  const look = () => {
    const seen = items.map((item, i) => (item.checkVisibility({ opacityProperty: true }) ? i : -1)).filter((i) => i >= 0);
    w.stage.push({ seen, off: (bar.getBoundingClientRect().bottom - middle(stops[seen[0] ?? 0])) / (middle(stops[1]) - middle(stops[0])) });
    w.stageFrame = requestAnimationFrame(look);
  };
  look();
});
// The milestones seen since the last call, in order. Never two in one frame.
const stagePath = async (page, what) => {
  // The frame a wait saw may not be recorded yet.
  await frames(page, 3);
  const stage = await page.evaluate(() => /** @type {any} */ (window).stage.splice(0));
  assert(stage.length > 5 && stage.every((frame) => frame.seen.length === 1), `${what}: one milestone in every frame, got ${JSON.stringify(stage.find((frame) => frame.seen.length !== 1))}`);
  const path = stage.map((frame) => frame.seen[0]).filter((k, i, all) => k !== all[i - 1]);
  // How far the bar is from its mark two frames after a milestone comes on.
  const late = stage.flatMap((frame, i) => (i > 0 && frame.seen[0] !== stage[i - 1].seen[0] ? [Math.abs((stage[i + 2] ?? stage.at(-1)).off)] : []));
  return { path, late };
};

test("1280: wheel, keys and marks play one milestone at a time, the bar meets its mark; a dragged scrollbar scrubs", async () => {
  const browser = await launchBrowser();
  const { context, page } = await openPage(browser, viewportAt(1280, 800), MOTION);
  try {
    await page.goto(`${BASE_URL}/about/`, { waitUntil: "load" });
    await page.waitForSelector(".about-journey.is-pinned");
    await logicalScroll(page, await stepAt(page, 3, SETTLE));
    await shownIs(page, 2);
    await page.mouse.move(900, 500);
    await watchStage(page);
    for (const [what, act, path] of /** @type {[string, () => Promise<unknown>, number[]][]} */ ([
      ["wheel", () => scrollByDistance(page, 120, { step: 120, maxTurns: 1 }), [2, 3]],
      ["Page Up", () => page.keyboard.press("PageUp"), [3, 2]],
      // A short scroll by key moves on to the next milestone; it is not pulled back.
      ["arrow key", () => page.keyboard.press("ArrowDown"), [2, 3]],
      ["far mark", () => page.locator(".about-journey__stop").nth(7).click(), [3, 7]],
    ])) {
      await act();
      await settledOn(page, path[1] + 1);
      await quietFor(page, 700);
      const seen = await stagePath(page, what);
      assert.deepEqual(seen.path, path, `${what}: only the old and the new milestone show`);
      assert(seen.late.every((off) => off < 0.15), `${what}: the bar is ${seen.late} marks from its mark as the milestone comes on`);
    }
    // The page's own scrollbar, dragged up: the milestones pass in order, stand while it is held, and settle on release.
    const thumb = await page.evaluate(() => { const box = [...document.querySelectorAll(".c-scrollbar_thumb")].at(-1).getBoundingClientRect(); return { x: box.left + box.width / 2, y: box.top + box.height / 2 }; });
    await page.mouse.move(thumb.x, thumb.y);
    await page.mouse.down();
    for (let i = 1; i <= 40; i++) {
      await page.mouse.move(thumb.x, thumb.y - i * 3);
      await frames(page, 1);
    }
    await quietFor(page, 1200);
    const held = await page.evaluate(() => /** @type {any} */ (window).stage.at(-1).off);
    await quietFor(page, 600);
    assert(Math.abs(await page.evaluate(() => /** @type {any} */ (window).stage.at(-1).off) - held) < 0.05, "a held scrollbar holds the stage");
    const { path } = await stagePath(page, "scrollbar");
    assert(path.length > 2 && path.every((k, i) => k === 7 - i), `the scrollbar passes the milestones in order: ${path}`);
    await page.mouse.up();
    await settledOn(page, path.at(-1) + 1);
  } finally {
    await context.close();
    await browser.close();
  }
});

// Owner 2026-12-22 ("khi kéo scrollbar tua kiểu video, thành timeline bị flicking"): the drawing slides in on an opaque canvas
// and passed over the bar beside it, which vanished for a few frames at every change. The DOM was right all along.
for (const width of [412, 700]) {
  test(`${width}px: a drawing sliding in never covers the bar`, async () => {
    const browser = await launchBrowser();
    const { context, page } = await openPage(browser, viewportAt(width, 900), MOTION);
    try {
      await page.goto(`${BASE_URL}/about/`, { waitUntil: "load" });
      await page.waitForSelector(".about-journey.is-pinned");
      // Hold the scroll as a dragged thumb does, or the page would settle on a milestone.
      await page.evaluate(() => document.documentElement.classList.add("has-scroll-dragging"));
      const covered = [];
      for (let t = 0.6; t < 0.95; t += 0.02) {
        await logicalScroll(page, await stepAt(page, 3, SETTLE + t));
        await frames(page, 2);
        covered.push(await page.evaluate(() => {
          const bar = document.querySelector(".about-journey__rail-fill").getBoundingClientRect();
          const thumb = document.querySelector(".about-journey__item.is-shown .about-journey__thumb").getBoundingClientRect();
          // Beside the drawing, between two marks.
          const [a, b] = [0, 1].map((i) => { const box = document.querySelectorAll(".about-journey__stop")[i].getBoundingClientRect(); return box.top + box.height / 2; });
          const stack = document.elementsFromPoint(bar.left + bar.width / 2, (a + b) / 2);
          const drawing = stack.findIndex((el) => el.closest(".about-journey__thumb"));
          return { over: drawing >= 0 && drawing < stack.findIndex((el) => el.closest(".about-journey__rail")), reaches: thumb.left < bar.right };
        }));
      }
      assert(covered.some((at) => at.reaches), "the drawing passes the bar at this width, or the test checks nothing");
      assert.equal(covered.filter((at) => at.over).length, 0, "places where the drawing lies over the bar");
    } finally {
      await context.close();
      await browser.close();
    }
  });
}

test("1280: a mark clicked before the stage pins goes straight there; Tab into the text keeps the milestone; quick steps leave no print behind", async () => {
  const browser = await launchBrowser();
  const { context, page } = await openPage(browser, viewportAt(1280, 800), MOTION);
  try {
    await page.goto(`${BASE_URL}/about/`, { waitUntil: "load" });
    await page.waitForSelector(".about-journey.is-pinned");
    // A fifth of a screen above the pinned stretch.
    await logicalScroll(page, await stepAt(page, 1, 0.3));
    await shownIs(page, 0);
    await watchStage(page);
    // A mouse click where it stands: a locator click may first scroll the root under the smooth scroller, which no reader can.
    const at = await page.locator(".about-journey__stop").nth(5).boundingBox();
    // The entry veil covers the page for a moment after the load.
    await page.waitForFunction(() => !document.body.classList.contains("is-transitioning"));
    await page.mouse.click(at.x + at.width - 6, at.y + at.height / 2);
    // The page glides there: measure its place once it stands.
    await quietFor(page, 2000);
    await settledOn(page, 6);
    assert.deepEqual((await stagePath(page, "mark before the pin")).path, [0, 5]);
    await quietFor(page, 1800);
    await page.locator(".about-journey__stop").nth(8).focus();
    await page.locator(".about-journey__stop").nth(5).press("Enter");
    await page.locator(".about-journey__stop").nth(8).focus();
    await page.keyboard.press("Tab");
    await quietFor(page, 1800);
    assert.deepEqual((await stagePath(page, "Tab")).path, [5], "Tab into the shown text stays on its milestone");
    assert.equal(await page.evaluate(() => document.activeElement === document.querySelector(".about-journey__item.is-shown .about-journey__copy")), true, "the shown text takes the focus");
    await settledOn(page, 6);
    for (const key of ["PageUp", "PageUp", "PageUp", "PageUp"]) {
      await page.keyboard.press(key);
      await quietFor(page, 600);
    }
    await settledOn(page, 2);
    await page.waitForFunction(() => !document.querySelector(".about-journey__thumb canvas:not(.about-journey__plate)"));
  } finally {
    await context.close();
    await browser.close();
  }
});

test("412px: dragging the line of marks scrubs, a tap on a mark jumps, a swipe beside it steps one", async () => {
  const browser = await launchBrowser();
  const { context, page } = await openPage(browser, { ...viewportAt(412, 915), hasTouch: true, isMobile: true }, MOTION);
  try {
    await page.goto(`${BASE_URL}/about/`, { waitUntil: "load" });
    await page.waitForSelector(".about-journey.is-pinned");
    await logicalScroll(page, await stepAt(page, 3, SETTLE));
    await shownIs(page, 2);
    await quietFor(page, 700);
    const cdp = await context.newCDPSession(page);
    const touch = (type, ...touchPoints) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
    const mark = (i) => page.evaluate((n) => {
      const [a, b] = [0, 8].map((k) => { const box = document.querySelectorAll(".about-journey__stop")[k].getBoundingClientRect(); return { x: box.left + box.width / 2, y: box.top + box.height / 2 }; });
      return { x: a.x, y: a.y + (b.y - a.y) * n / 8 };
    }, i);
    const along = async (from, to, beside = 0) => {
      const [a, b] = [await mark(from), await mark(to)];
      await touch("touchStart", a);
      for (let i = 1; i <= 20; i++) {
        await touch("touchMove", { x: a.x + beside * i / 20, y: a.y + (b.y - a.y) * i / 20 });
        await frames(page, 1);
      }
    };
    await watchStage(page);
    // The finger drifts off the line and the drag holds on to it; between two marks the stage stands until it lets go.
    await along(2, 4.8, 90);
    await quietFor(page, 600);
    const off = await page.evaluate(() => /** @type {any} */ (window).stage.at(-1).off);
    assert(Math.abs(off + 0.2) < 0.05, `the bar stays under the finger while it is held: ${off}`);
    await touch("touchEnd");
    await settledOn(page, 6);
    assert.deepEqual((await stagePath(page, "drag down")).path, [2, 3, 4, 5]);
    // Past the end of the line, and a drag the system takes away.
    await along(5, 9);
    await touch("touchCancel");
    await settledOn(page, 9);
    assert.deepEqual((await stagePath(page, "drag past the end")).path, [5, 6, 7, 8]);
    await quietFor(page, 700);
    await touch("touchStart", await mark(1));
    await touch("touchEnd");
    await settledOn(page, 2);
    assert.deepEqual((await stagePath(page, "tap")).path, [8, 1]);
    await quietFor(page, 700);
    await touch("touchStart", { x: 250, y: 420 });
    for (let i = 1; i <= 8; i++) {
      await touch("touchMove", { x: 250, y: 420 - i * 20 });
      await frames(page, 1);
    }
    await touch("touchEnd");
    await settledOn(page, 3);
    assert.deepEqual((await stagePath(page, "swipe")).path, [1, 2]);
  } finally {
    await context.close();
    await browser.close();
  }
});

for (const viewport of [viewportAt(412, 915), viewportAt(1440, 900)]) {
  test(`${viewport.width}px: Back and Forward onto the timeline show one milestone, never the nine stacked`, async () => {
    const browser = await launchBrowser();
    const { context, page } = await openPage(browser, viewport, MOTION);
    try {
      const residential = "/residential/";
      const arrived = (path) => page.waitForFunction((want) => location.pathname === want && !document.body.classList.contains("is-transitioning"), path, { timeout: 30_000 });
      const follow = (path) => page.evaluate((to) => { [...document.querySelectorAll("a")].find((a) => a.pathname === to)?.click(); }, path);
      await page.goto(BASE_URL + residential, { waitUntil: "load" });
      await arrived(residential);
      await follow("/about/");
      await arrived("/about/");
      await page.waitForSelector(".about-journey.is-pinned", { timeout: 10_000 });
      await logicalScroll(page, await stepAt(page, 5, SETTLE));
      await shownIs(page, 4);
      // Every frame once the stage is pinned: which milestones can be seen.
      await page.evaluate(() => {
        const log = /** @type {any} */ (window).stacked = [];
        const look = () => {
          const items = [...document.querySelectorAll(".about-journey.is-pinned .about-journey__item")];
          if (items.length) log.push(items.filter((item) => item.checkVisibility({ opacityProperty: true })).length);
          requestAnimationFrame(look);
        };
        look();
      });
      await follow(residential);
      await arrived(residential);
      const onto = async (way, move) => {
        await page.evaluate(() => { /** @type {any} */ (window).stacked.length = 0; });
        await page.evaluate(move);
        await arrived("/about/");
        await shownIs(page, 4);
        const seen = await page.evaluate(() => /** @type {any} */ (window).stacked);
        assert(seen.length > 5 && Math.max(...seen) === 1, `${way}: milestones seen per frame ${[...new Set(seen)]} over ${seen.length} frames`);
      };
      await onto("Back", () => history.back());
      await page.evaluate(() => history.back());
      await arrived(residential);
      await onto("Forward", () => history.forward());
    } finally {
      await context.close();
      await browser.close();
    }
  });
}

test("turning the phone keeps the milestone, and a landscape stage after the static strip keeps its text in view", async () => {
  const browser = await launchBrowser();
  const { context, page } = await openPage(browser, { width: 390, height: 844, isMobile: true, hasTouch: true }, MOTION);
  try {
    await page.goto(`${BASE_URL}/about/`, { waitUntil: "load" });
    await page.waitForSelector(".about-journey.is-pinned", { timeout: 10_000 });
    await logicalScroll(page, await stepAt(page, 4, SETTLE));
    await shownIs(page, 3);
    await page.setViewportSize({ width: 844, height: 390 });
    await page.waitForSelector(".about-journey.is-pinned.is-across");
    await shownIs(page, 3);
    // Too short to pin (the strip), then tall enough again: the milestone keeps its text in view.
    await page.setViewportSize({ width: 844, height: 260 });
    await page.waitForSelector(".about-journey.is-carousel");
    await page.setViewportSize({ width: 844, height: 390 });
    await page.waitForSelector(".about-journey.is-pinned.is-across");
    await shownIs(page, 3);
    // Let the new layout start its transitions, then wait for them to end.
    await frames(page, 2);
    await journeySettled(page);
    assert.equal(await currentStop(page), 3, "the milestone survives both rotations");
    const state = await page.evaluate(() => {
      const shown = document.querySelectorAll(".about-journey__item")[3];
      const strip = document.querySelector(".about-journey__index").getBoundingClientRect();
      return { copyBottom: shown.querySelector(".about-journey__copy").getBoundingClientRect().bottom, stripTop: strip.top };
    });
    assert(state.copyBottom <= state.stripTop + 1, `the text stays above the year marks: ${JSON.stringify(state)}`);
  } finally {
    await context.close();
    await browser.close();
  }
});

// Salvaged from soft/about-journey-phone.e2e.mjs.
test("384px portrait with reduced motion: the static strip's marks keep accessible names but no visible words, the page keeps its width", async () => {
  const browser = await launchBrowser();
  const { context, page } = await openPage(browser, viewportAt(384, 900));
  try {
    await page.goto(`${BASE_URL}/about/`, { waitUntil: "load" });
    await page.waitForSelector(".about-journey.is-carousel", { timeout: 10_000 });
    await page.locator(".about-journey__index").scrollIntoViewIfNeeded();
    const stops = page.locator(".about-journey__stop");
    assert.equal(await stops.count(), 9);
    for (let i = 0; i < 9; i += 1) {
      const stop = stops.nth(i);
      assert.ok((await stop.textContent()).trim(), `mark ${i + 1} has an accessible name`);
      assert.equal(await isShown(stop.locator(":scope > *").first()), false, `mark ${i + 1} shows no visible label`);
    }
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
        const { context, page } = await openPage(browser, { width, height, isMobile: true, hasTouch: true }, { reducedMotion });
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
