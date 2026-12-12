// About R9: each print travels with its milestone. The mask follows scroll in both directions.
// Each milestone's rail node sits beside its year and scrolls with it (owner 2026-11-24); the rail runs on past today and
// fades out (owner 2026-11-28). Below 981px each milestone shows its
// own complete drawing. No kicker in the content (owner 2026-11-24); the page ends with the client logos then the CTA.
// Run: pnpm dev, then BASE_URL=http://127.0.0.1:8787 node --test tests/site/about-journey.e2e.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { BASE_URL, VIEWPORTS, launchBrowser, openPage, scrollByDistance, settleTransitions, viewportAt } from "./harness.mjs";

/** @typedef {typeof window & {TruongThinhMotion: {getLogicalScroll(): number, setLogicalScroll(y: number): boolean}}} JourneyWindow */
const logicalScroll = (page, top) => page.waitForFunction((target) => {
  const now = window.TruongThinhMotion?.getLogicalScroll?.() ?? scrollY;
  if (Math.abs(now - target) < 2) return true;
  if (!window.TruongThinhMotion?.setLogicalScroll?.(target)) scrollTo({ top: target, behavior: "instant" });
  return false;
}, top, { polling: 300, timeout: 10_000 });

// Logical scroll that puts the year of milestone n (1-based) at the given share of the viewport height.
const yearAt = (page, n, share) => page.evaluate(([index, at]) => {
  const year = document.querySelectorAll(".about-journey__year")[index - 1];
  const now = window.TruongThinhMotion?.getLogicalScroll?.() ?? scrollY;
  return Math.round(year.getBoundingClientRect().top + now - innerHeight * at);
}, [n, share]);

// Milestone n: whether it is current, and its drawing's box against its year's box.
const milestone = (page, n) => page.evaluate((index) => {
  const item = document.querySelectorAll(".about-journey__item")[index - 1];
  const thumb = item.querySelector(".about-journey__thumb").getBoundingClientRect();
  const year = item.querySelector(".about-journey__year").getBoundingClientRect();
  return { current: item.classList.contains("is-current"), thumbRight: thumb.right, thumbTop: thumb.top, thumbHeight: thumb.height,
    yearLeft: year.left, yearTop: year.top };
}, n);

// Per milestone: vertical distance from its node's centre to its year's centre, and the year's top in the viewport.
const nodes = (page) => page.evaluate(() => [...document.querySelectorAll(".about-journey__item")].map((item) => {
  const year = item.querySelector(".about-journey__year").getBoundingClientRect();
  const node = item.querySelector(".about-journey__node")?.getBoundingClientRect();
  return { gap: node ? Math.abs(node.top + node.height / 2 - (year.top + year.height / 2)) : Infinity, top: year.top };
}));

test("timeline wheel gestures settle in both directions and can leave the first milestone", async () => {
  const browser = await launchBrowser();
  const { context, page } = await openPage(browser, VIEWPORTS.desktop);
  try {
    await page.goto(`${BASE_URL}/about/`, { waitUntil: "load" });
    await page.waitForSelector(".about-journey.is-armed");
    await settleTransitions(page);
    const first = await page.evaluate(() => {
      const box = document.querySelector(".about-journey__item").getBoundingClientRect();
      return /** @type {JourneyWindow} */ (window).TruongThinhMotion.getLogicalScroll() + box.top - (innerHeight - box.height) / 2;
    });
    await logicalScroll(page, first);
    await page.mouse.move(720, 500);
    for (const [delta, index] of [[120, 1], [-120, 0]]) {
      await scrollByDistance(page, delta, { step: 120, maxTurns: 1 });
      await page.waitForFunction((i) => {
        const box = document.querySelectorAll(".about-journey__item")[i].getBoundingClientRect();
        return Math.abs(box.top + box.height / 2 - innerHeight / 2) < 1;
      }, index, { timeout: 5000 });
    }
    await scrollByDistance(page, -120, { step: 120, maxTurns: 1 });
    await page.waitForFunction((y) => /** @type {JourneyWindow} */ (window).TruongThinhMotion.getLogicalScroll() < y - 30, first);
  } finally {
    await context.close();
    await browser.close();
  }
});

for (const locale of ["", "en/"]) {
  test(`/${locale}about/ ends with the client logos then the CTA, nine milestones, nine drawings, no kicker`, async () => {
    const browser = await launchBrowser();
    const { context, page } = await openPage(browser, VIEWPORTS.desktop);
    try {
      await page.goto(`${BASE_URL}/${locale}about/`, { waitUntil: "load" });
      const order = await page.evaluate(() => {
        const blocks = [...document.querySelectorAll("main > *")];
        return { last: blocks.at(-1).className, before: blocks.at(-2).className,
          cta: document.querySelector("#tu-van a")?.dataset.cta, items: document.querySelectorAll(".about-journey__item").length,
          arts: document.querySelectorAll(".about-journey__art[data-journey-art]").length,
          abf: /\bABF\b/.test(document.body.innerHTML), model: /FN-?353/i.test(document.body.innerHTML),
          years: [...document.querySelectorAll(".about-journey__year")].map((year) => year.textContent.trim()),
          kickers: document.querySelectorAll("main .detail-eyebrow, main [class*='kicker'], #tu-van .detail-cta__copy > p").length,
          sheetSize: /1220|2440/.test(document.querySelector(".about-journey").textContent) };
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

test("1440: each drawing sits beside its year, scrolls with it and is complete; the current milestone follows the scroll", async () => {
  const browser = await launchBrowser();
  const { context, page } = await openPage(browser, VIEWPORTS.desktop);
  try {
    await page.goto(`${BASE_URL}/about/`, { waitUntil: "load" });
    await page.waitForFunction(() => document.querySelector(".about-journey")?.classList.contains("is-armed"), null, { timeout: 10_000 });
    await logicalScroll(page, await yearAt(page, 2, 0.7));
    await settleTransitions(page);
    assert.equal((await milestone(page, 2)).current, false, "the printer waits for its year");
    const rail = await page.evaluate(() => {
      const track = document.querySelector(".about-journey__rail");
      const box = track.getBoundingClientRect();
      const year = [...document.querySelectorAll(".about-journey__year")].at(-1).getBoundingClientRect();
      const tail = getComputedStyle(track, "::after");
      const distances = [track, ...document.querySelectorAll(".about-journey__node")].map((el) => {
        const rect = el.getBoundingClientRect();
        return Math.abs(rect.left + rect.width / 2 - document.documentElement.clientWidth / 2);
      });
      return { past: box.bottom - (year.top + year.height / 2), mask: getComputedStyle(track).maskImage,
        fade: tail.backgroundImage, height: parseFloat(tail.height), offset: Math.max(...distances) };
    });
    assert(rail.offset <= 1, `rail and nodes stay on the viewport centerline: ${rail.offset}`);
    assert(rail.past > 100, `the rail runs on past today into the future: ${rail.past}`);
    assert.equal(rail.mask, "none");
    assert.match(rail.fade, /rail-fade\.png/);
    assert(rail.height > 0 && rail.height < rail.past, "only the tail beyond Today fades");
    const before = await nodes(page);
    assert(before.every((n) => n.gap <= 1), `each node sits beside its year: ${before.map((n) => n.gap.toFixed(1))}`);
    const first = await milestone(page, 2);
    await logicalScroll(page, await yearAt(page, 2, 0.5));
    await settleTransitions(page);
    const after = await nodes(page);
    const second = await milestone(page, 2);
    assert(after[1].top < before[1].top - 50 && after.every((n) => n.gap <= 1), "the nodes scroll with the milestones");
    assert(second.current, "the printer is current once its year passes");
    assert(second.thumbHeight > 200 && second.thumbRight < second.yearLeft, "the drawing sits in the left column beside its year");
    const contain = await page.evaluate(() => [...new Set([...document.querySelectorAll(".about-journey__item")].map((item) => {
      const cs = getComputedStyle(item); return `${cs.contentVisibility}/${cs.contain}`; }))]);
    assert.deepEqual(contain, ["visible/none"], "no paint containment on the item: the drawing sits outside its box and would be clipped blank (2026-11-30)");
    assert(Math.abs((second.thumbTop - second.yearTop) - (first.thumbTop - first.yearTop)) <= 1, "the drawing scrolls with its text");
    const still = await page.evaluate(() => {
      const journey = document.querySelector(".about-journey");
      return { inline: [...journey.querySelectorAll("[data-journey-art] *")].filter((el) => el.style.strokeDashoffset || el.style.fillOpacity).length,
        offset: Number(getComputedStyle(journey.querySelector(".about-journey__brush")).strokeDashoffset.match(/-?[\d.]+/)[0]) };
    });
    assert.deepEqual(still, { inline: 0, offset: 0 }, "the print mask leaves every SVG stroke complete");
  } finally {
    await context.close();
    await browser.close();
  }
});

test("art, News rise and rail seek in both directions and respect reduced motion", async () => {
  const browser = await launchBrowser();
  const { context, page } = await openPage(browser, VIEWPORTS.desktop);
  try {
    await page.goto(`${BASE_URL}/about/`, { waitUntil: "load" });
    const printer = page.locator('[data-journey-step="2"] .about-journey__thumb');
    await printer.evaluate((thumb) => {
      const passes = [];
      for (const method of ["stroke", "fill"]) {
        const original = CanvasRenderingContext2D.prototype[method];
        CanvasRenderingContext2D.prototype[method] = function (...args) {
          if (thumb.contains(this.canvas) && passes.at(-1) !== method) {
            passes.push(method);
            thumb.dataset.passes = passes.join(",");
          }
          return original.apply(this, args);
        };
      }
    });
    const seek = async (share) => {
      await logicalScroll(page, await yearAt(page, 2, share));
      await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      return printer.evaluate((thumb) => {
        const year = thumb.parentElement.querySelector("h3 span");
        const copy = thumb.parentElement.querySelector("p");
        return {
          year: Number(getComputedStyle(year).opacity),
          copy: Number(getComputedStyle(copy).opacity),
          rail: document.querySelector(".about-journey__rail-fill").getBoundingClientRect().height,
          mask: !!thumb.querySelector("canvas"),
        };
      });
    };
    const early = await seek(0.8);
    assert(early.mask && early.year > early.copy && early.year < 1, JSON.stringify(early));
    assert.equal(await printer.getAttribute("data-passes"), "stroke");
    const late = await seek(0.42);
    assert(late.mask && late.copy === 1 && late.rail > early.rail);
    assert.equal(await printer.getAttribute("data-passes"), "stroke,fill");
    const back = await seek(0.8);
    assert(Math.abs(back.rail - early.rail) < 2 && Math.abs(back.year - early.year) < 0.02);
    assert.equal(await printer.getAttribute("data-passes"), "stroke,fill,stroke");
    assert.equal((await seek(0.25)).mask, false);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await logicalScroll(page, await yearAt(page, 6, 0.3));
    assert.equal(await page.locator(".about-journey__thumb canvas").count(), 0);
    assert.equal(await page.locator('[data-journey-step="6"] .about-journey__thumb svg')
      .evaluate((svg) => getComputedStyle(svg).opacity), "1");
  } finally {
    await context.close();
    await browser.close();
  }
});

test("the first and dense plates decode ahead of the print, with SVG fallback", async () => {
  const browser = await launchBrowser();
  const { context, page } = await openPage(browser, VIEWPORTS.desktop, { deviceScaleFactor: 2 });
  try {
    await page.goto(`${BASE_URL}/about/`, { waitUntil: "load" });
    for (const step of [1, 5, 8, 9]) {
      const thumb = page.locator(`[data-journey-step="${step}"] .about-journey__thumb`);
      await logicalScroll(page, await yearAt(page, step, 1.5));
      await thumb.locator("img").waitFor({ state: "attached", timeout: 5000 });
      assert.ok(await thumb.locator("img").evaluate((img) => img.naturalWidth >= 1400));
      assert.equal(await thumb.locator("svg").isVisible(), false);
      await logicalScroll(page, await yearAt(page, step, 0.6));
      await thumb.locator("canvas").waitFor({ timeout: 3000 });
    }
    await page.route("**/assets/journey/*.webp", (route) => route.abort());
    await page.reload({ waitUntil: "load" });
    const failed = page.waitForEvent("requestfailed", (request) => request.url().endsWith("/cnc.webp"));
    await logicalScroll(page, await yearAt(page, 5, 0.3));
    await failed;
    assert.ok(await page.locator('[data-journey-step="5"] .about-journey__thumb svg').isVisible());
  } finally {
    await context.close();
    await browser.close();
  }
});

test("2020 keeps the board upright and centered under the print mask on desktop and mobile", async () => {
  const browser = await launchBrowser();
  const { context, page } = await openPage(browser, VIEWPORTS.desktop);
  try {
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto(`${BASE_URL}/about/`, { waitUntil: "load" });
      const thumb = page.locator('[data-journey-step="7"] .about-journey__thumb');
      await logicalScroll(page, await thumb.evaluate((el) =>
        Math.round(el.getBoundingClientRect().top + (/** @type {JourneyWindow} */ (window).TruongThinhMotion?.getLogicalScroll?.() ?? scrollY) - 450)));
      await thumb.locator("canvas").waitFor({ timeout: 4000 });
      const board = await thumb.locator(".about-journey__board").boundingBox();
      const mask = await thumb.boundingBox();
      assert.ok(Math.abs(board.height / board.width - 2) < 0.01);
      assert.ok(board.height > (width > 980 ? 600 : 500), `board at ${width}px: ${board.height}px tall`);
      assert.ok(Math.abs(board.x + board.width / 2 - mask.x - mask.width / 2) < 1);
    }
  } finally {
    await context.close();
    await browser.close();
  }
});

test("1180 then 820 (tablet turned): the one-column journey shows every milestone in ink", async () => {
  const browser = await launchBrowser();
  const { context, page } = await openPage(browser, { width: 1180, height: 820 });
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

for (const width of [320, 390, 768]) {
  test(`${width}px: every milestone shows its own complete drawing, nothing overflows`, async () => {
    const browser = await launchBrowser();
    const { context, page } = await openPage(browser, viewportAt(width, 844));
    try {
      await page.goto(`${BASE_URL}/about/`, { waitUntil: "load" });
      // Before the rise, a translated span extends its year's scrollHeight by 60px.
      // Check each milestone in its actual reading position, after both text layers settle.
      await page.waitForSelector(".about-journey__year[style*='--rise-offset']");
      for (let n = 1; n <= 9; n++) {
        await logicalScroll(page, await yearAt(page, n, 0.32));
        await page.waitForFunction((index) => {
          const item = document.querySelectorAll(".about-journey__item")[index];
          return [...item.querySelectorAll(".about-journey__year > span, .about-journey__copy")]
            .every((node) => getComputedStyle(node).opacity === "1");
        }, n - 1, { timeout: 5000 });
      }
      const state = await page.evaluate(() => {
        const journey = document.querySelector(".about-journey");
        const thumbs = [...journey.querySelectorAll(".about-journey__item > .about-journey__thumb")]
          .filter((svg) => getComputedStyle(svg).display !== "none" && svg.getBoundingClientRect().height > 80);
        const clipped = [...journey.querySelectorAll(".about-journey__year, .about-journey__copy")]
          .filter((node) => node.scrollWidth > node.clientWidth + 1 || node.scrollHeight > node.clientHeight + 1).length;
        const aside = journey.querySelector(".about-journey__aside");
        // The thumbs <use> the stage drawings: those stay rendered and visible (unseen 1px box) so brush clips resolve.
        const stage = [...aside.querySelectorAll("[data-journey-art]")].filter((svg) => getComputedStyle(svg).visibility !== "visible").length;
        return { thumbs: thumbs.length, aside: { width: aside.getBoundingClientRect().width, opacity: getComputedStyle(aside).opacity,
          display: getComputedStyle(aside).display }, stage, armed: journey.classList.contains("is-armed"), clipped,
          overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth };
      });
      assert.equal(state.thumbs, 9);
      assert(state.aside.width <= 1 && state.aside.opacity === "0" && state.aside.display !== "none", JSON.stringify(state.aside));
      assert.equal(state.stage, 0, "no stage drawing is hidden from the thumbs");
      assert.equal(state.armed, false);
      assert.equal(state.clipped, 0);
      assert.equal(state.overflow, 0);
    } finally {
      await context.close();
      await browser.close();
    }
  });
}
