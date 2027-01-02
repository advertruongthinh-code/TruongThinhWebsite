// Short Chromium cases: three owner laws whose full suites are manual (the address bar never reflows the page (site-shell R11,
// mobile-viewport-stability.e2e.mjs, #1423), one overlay scrollbar whose thumb reaches both ends (R9, scrollbar-parity.e2e.mjs,
// #1424), and the Advertising heading and search bar centred at the end of the grid (search-bar R4, #1422)), and a
// reordered grid that keeps the page where it is.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { BASE_URL, MOTION, launchBrowser, openPage, quietFor, settleTransitions } from "./harness.mjs";

let browser;
before(async () => { browser = await launchBrowser(); });
after(() => browser?.close());

const PHONE = { width: 390, height: 844, isMobile: true, hasTouch: true };
const ready = (page) => page.waitForFunction(() => {
  const root = document.documentElement.classList;
  return root.contains("motion-ready") && !root.contains("route-enter");
});

test("site-shell R11: the address bar showing keeps the layout, a real resize reflows it", async () => {
  const { context, page } = await openPage(browser, PHONE, MOTION);
  await page.addInitScript(() => {
    const visible = new EventTarget();
    window.__visible = (height) => {
      visible.height = height;
      visible.dispatchEvent(new Event("resize"));
      dispatchEvent(new Event("resize"));
    };
    Object.assign(visible, { width: 390, height: 844, offsetLeft: 0, offsetTop: 0, pageLeft: 0, pageTop: 0, scale: 1 });
    Object.defineProperty(window, "visualViewport", { configurable: true, value: visible });
  });
  await page.goto(`${BASE_URL}/advertising-products/standee-ke-trung-bay/?photo=kiosk-posm-37`, { waitUntil: "load" });
  await ready(page);
  const primary = () => page.evaluate(() => document.querySelector(".detail-view__primary").getBoundingClientRect().height);
  await page.waitForFunction(() => document.querySelector("[data-detail-image]")?.naturalWidth > 0);
  await settleTransitions(page);
  const full = await primary();
  await page.evaluate(() => window.__visible(650));
  await quietFor(page, 400);
  assert.equal(await page.evaluate(() => window.TruongThinhMotion.getViewportMetrics().visible.height), 650, "the page reads the visible height");
  assert.ok(Math.abs(await primary() - full) <= 1, `primary ${full}px became ${await primary()}px`);
  await page.setViewportSize({ width: 390, height: 650 });
  await page.waitForFunction((height) => Math.abs(document.querySelector(".detail-view__primary").getBoundingClientRect().height - height) > 1, full);
  await context.close();
});

test("site-shell R9: one overlay scrollbar, no gutter, the thumb reaches both ends; none on a phone", async () => {
  // Playwright hides native scrollbars by default, which would also hide a gutter.
  const bars = await launchBrowser({ ignoreDefaultArgs: ["--hide-scrollbars"] });
  try {
    const { page } = await openPage(bars, { width: 1440, height: 900 }, MOTION);
    await page.goto(`${BASE_URL}/about/`, { waitUntil: "load" });
    await ready(page);
    await page.waitForFunction(() => document.querySelector(".c-scrollbar_thumb"));
    const state = await page.evaluate(() => ({ bars: document.querySelectorAll(".c-scrollbar").length,
      gutter: innerWidth - document.documentElement.clientWidth }));
    assert.deepEqual(state, { bars: 1, gutter: 0 });
    const thumb = await page.locator(".c-scrollbar_thumb").boundingBox();
    await page.mouse.move(thumb.x + thumb.width / 2, thumb.y + thumb.height / 2);
    await page.mouse.down();
    await page.waitForFunction(() => document.documentElement.classList.contains("has-scroll-dragging"));
    await page.mouse.move(1437, 899, { steps: 12 });
    await page.waitForFunction(() => Math.abs(window.TruongThinhMotion.getLogicalScroll()
      - (document.querySelector("[data-scroll-container]").offsetHeight - innerHeight)) <= 1);
    await page.mouse.move(1437, 0, { steps: 12 });
    await page.waitForFunction(() => window.TruongThinhMotion.getLogicalScroll() <= 1);
    await page.mouse.up();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForFunction(() => !document.querySelector(".c-scrollbar"));
  } finally {
    await bars.close();
  }
});

test("search-bar R4: at the end of the grid the heading and the bar sit at the optical centre, above the footer", async () => {
  for (const viewport of [{ width: 1440, height: 900 }, PHONE]) {
    const { context, page } = await openPage(browser, viewport, MOTION);
    await page.goto(`${BASE_URL}/advertising-products/`, { waitUntil: "load" });
    await ready(page);
    // The grid grows while it is read: keep going to the end until the closing block stands there.
    await page.waitForFunction(() => {
      const end = window.TruongThinhMotion?.setLogicalScroll(1e7);
      if (!end) scrollTo({ top: 1e7, behavior: "instant" });
      const heading = document.querySelector("#cta-title")?.getBoundingClientRect();
      const footer = document.querySelector("footer.site-footer").getBoundingClientRect();
      return heading?.top > 0 && heading.bottom < innerHeight && footer.bottom <= innerHeight + 1 && document.querySelector("[data-search-dock] .search-bar");
    }, null, { polling: 300, timeout: 60_000 });
    // Scroll driven movement is not a CSS animation: wait until the heading has held still for half a second.
    await page.waitForFunction(() => {
      const top = document.querySelector("#cta-title").getBoundingClientRect().top;
      if (window.__rest?.top !== top) window.__rest = { top, since: performance.now() };
      return performance.now() - window.__rest.since > 500;
    });
    await settleTransitions(page);
    const at = await page.evaluate(() => {
      const box = (selector) => document.querySelector(selector).getBoundingClientRect();
      const top = Math.max(0, box(".site-header").bottom);
      const room = box("footer.site-footer").top - top;
      const [heading, slot] = [box("#cta-title"), box("[data-search-dock]")];
      return { room, heading: heading.top - top, slot: room - (slot.bottom - top), off: (heading.top + slot.bottom) / 2 - (top + room * 0.45) };
    });
    // The exact pixel is an owner baseline in the soft gate (advertising-search.e2e.mjs); this catches the block drifting away.
    assert.ok(at.heading >= 0 && at.slot >= 0, `${viewport.width}px: heading or bar outside the room ${JSON.stringify(at)}`);
    assert.ok(Math.abs(at.off) <= at.room * 0.03, `${viewport.width}px: cluster off the optical centre ${JSON.stringify(at)}`);
    await context.close();
  }
});

// A direct card link then Escape sometimes landed in the middle of the grid: moveBefore on a card holding focus makes Chromium scroll
// to it, whatever preventScroll said when it took focus.
test("masonry: putting the cards in order does not scroll the page to a focused card off screen", async () => {
  const { context, page } = await openPage(browser, { width: 1440, height: 900 });
  await page.goto(`${BASE_URL}/privacy/`, { waitUntil: "load" });
  await ready(page);
  await page.evaluate(async () => {
    const url = "/masonry/host.mjs";
    const { createMasonryHost } = await import(url);
    const root = document.querySelector("main").appendChild(document.createElement("div"));
    const cards = [0, 1, 2].map(() => {
      const card = root.appendChild(document.createElement("figure"));
      card.style.height = "1500px";
      card.innerHTML = '<a href="/">card</a>';
      return card;
    });
    const link = cards[2].querySelector("a");
    link.id = "focused-card";
    link.focus({ preventScroll: true });
    createMasonryHost(root, { create: () => cards[0] }).restoreOrder([cards[2], cards[0], cards[1]]);
  });
  await quietFor(page, 400);
  assert.deepEqual(await page.evaluate(() => [scrollY, document.activeElement.id]), [0, "focused-card"]);
  await context.close();
});
