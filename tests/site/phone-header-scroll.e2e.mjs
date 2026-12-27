// Header on touch screens (docs/designs/site/phone-header-scroll.md R1-R5): always shown, the logo goes to the top then home, no back-to-top,
// and a card without a link shows whole under it on a phone on its side.
import assert from "node:assert/strict";
import path from "node:path";
import process from "node:process";
import { SOFT, quietFor, untilSettled } from "./harness.mjs";

process.env.PLAYWRIGHT_BROWSERS_PATH ||= path.resolve(".tooling/browsers");
const { chromium } = await import("playwright");
const origin = process.env.BASE_URL || "http://127.0.0.1:8787";
const browser = await chromium.launch({ headless: true, executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH });

const frames = page => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
const scrollTo = async (page, y) => {
  await page.evaluate(top => window.scrollTo({ top, behavior: "instant" }), y);
  await frames(page);
};
// Hard gate: is the header box off screen once its motion settles. Class and size checks are the owner baseline (soft).
const headerOff = async page => {
  await untilSettled(page, "[data-site-header]");
  return page.evaluate(() => document.querySelector("[data-site-header]").getBoundingClientRect().bottom <= 1);
};
const headerTop = page => page.evaluate(() => Math.round(document.querySelector("[data-site-header]").getBoundingClientRect().top));
const open = async (viewport, touch, url = "/") => {
  const page = await browser.newPage({ viewport, hasTouch: touch, isMobile: touch, reducedMotion: "reduce" });
  await page.goto(`${origin}${url}`, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => document.documentElement.classList.contains("motion-ready"));
  await page.evaluate(() => document.fonts.ready);
  await frames(page);
  return page;
};

try {
  // Phone portrait, phone landscape and a tablet: every touch screen (R1).
  for (const viewport of [{ width: 412, height: 915 }, { width: 915, height: 412 }, { width: 1194, height: 834 }]) {
    const label = `${viewport.width}x${viewport.height}`;
    const page = await open(viewport, true, "/advertising-products/");
    try {
      assert.equal(await page.locator(".back-to-top").count(), 0, `${label}: no back-to-top button (R3)`);
      // R4: one header height on phones, logo the same size before and after the 100px collapse point.
      const size = () => page.evaluate(() => {
        const header = document.querySelector("[data-site-header]");
        const logo = header.querySelector(".brand-lockup").getBoundingClientRect();
        return { header: header.offsetHeight, logo: [Math.round(logo.width), Math.round(logo.height)] };
      });
      const topSize = await size();
      await scrollTo(page, 150);
      if (SOFT) {
        assert.ok(await page.evaluate(() => document.querySelector("[data-site-header]").classList.contains("is-collapsed")));
        if (Math.min(viewport.width, viewport.height) <= 750) assert.deepEqual(await size(), topSize, `${label}: collapsing keeps header and logo size (R4)`);
      }
      // R2: scrolling down far, stopping, then up a little keeps the header fully shown.
      for (const y of [1500, 3000, 2900]) {
        await scrollTo(page, y);
        // The header must not leave during the window.
        await quietFor(page, 400);
        assert.equal(await headerTop(page), 0, `${label}: header stays shown at scroll ${y} (R2)`);
        if (SOFT) assert.equal(await page.evaluate(() => document.querySelector("[data-site-header]").classList.contains("is-hidden")), false);
      }
      // R3: a tap on the logo mid-page goes to the top and stays on the page; a second tap at the top goes home.
      await page.locator("#header-logo").tap();
      await page.waitForFunction(() => scrollY <= 1, null, { timeout: 5000 });
      // No navigation may follow the first tap.
      await quietFor(page, 300);
      assert.equal(new URL(page.url()).pathname, "/advertising-products/", `${label}: the first tap keeps the page (R3)`);
      await page.locator("#header-logo").tap();
      await page.waitForFunction(() => location.pathname === "/", null, { timeout: 8000 });
    } finally {
      await page.close();
    }
  }

  const desktop = await open({ width: 1440, height: 900 }, false);
  try {
    const tall = await desktop.evaluate(() => document.querySelector("[data-site-header]").offsetHeight);
    await scrollTo(desktop, 150);
    if (SOFT) assert.ok(await desktop.evaluate(() => document.querySelector("[data-site-header]").offsetHeight) < tall,
      "1440px mouse: collapsing still shrinks the header (R4 is phone only)");
    // Shell R3 (owner 2026-11-22): scrolling down hides, scrolling up inside the middle zone does not reveal; the page top does.
    const hidden = () => desktop.evaluate(() => document.querySelector("[data-site-header]").classList.contains("is-hidden"));
    await scrollTo(desktop, 1000);
    await scrollTo(desktop, 1400);
    assert.equal(await headerOff(desktop), true, "1440px mouse: scrolling down 400px in the middle zone moves the header off screen");
    if (SOFT) assert.equal(await hidden(), true, "1440px mouse: scrolling down 400px in the middle zone hides the header");
    await scrollTo(desktop, 1300);
    await scrollTo(desktop, 900);
    assert.equal(await headerOff(desktop), true, "1440px mouse: scrolling up 500px keeps the header off screen");
    if (SOFT) assert.equal(await hidden(), true, "1440px mouse: scrolling up 500px does not reveal the header");
    await scrollTo(desktop, 0);
    assert.equal(await headerOff(desktop), false, "1440px mouse: the page top brings the header on screen");
    if (SOFT) assert.equal(await hidden(), false, "1440px mouse: the page top reveals the header");
  } finally {
    await desktop.close();
  }
  // R5: on a phone on its side every card fits the screen under the header, and its words fit the card (card #1910: the label was cut off).
  for (const viewport of [{ width: 838, height: 331 }, { width: 568, height: 320 }, { width: 915, height: 412 }]) {
    for (const url of ["/residential/", "/en/residential/"]) {
      const page = await open(viewport, true, url);
      try {
        const cards = await page.evaluate(() => {
          const room = window.innerHeight - document.querySelector("[data-site-header]").getBoundingClientRect().height;
          return [...document.querySelectorAll(".service-portal")].map(card => {
            const box = card.getBoundingClientRect();
            const words = [...card.querySelectorAll("h3, p")].map(node => node.getBoundingClientRect());
            return { shown: box.height > 0 && box.height <= room, whole: words.every(word => word.height > 0 && word.top >= box.top && word.bottom <= box.bottom) };
          });
        });
        assert.ok(cards.length > 0 && cards.every(card => card.shown && card.whole), `${viewport.width}x${viewport.height} ${url}: ${JSON.stringify(cards)}`);
      } finally {
        await page.close();
      }
    }
  }
  console.log("phone-header-scroll PASS");
} finally {
  await browser.close();
}
