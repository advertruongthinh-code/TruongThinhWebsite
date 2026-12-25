import assert from "node:assert/strict";
import path from "node:path";
import process from "node:process";
import { SOFT, frames, isShown, quietFor, untilSettled } from "./harness.mjs";

process.env.PLAYWRIGHT_BROWSERS_PATH ||= path.resolve(".tooling/browsers");
const { chromium } = await import("playwright");
const baseUrl = process.env.BASE_URL || "http://127.0.0.1:8787";
const routes = ["", "residential/", "commercial/", "advertising-products/", "about/"];
const browser = await chromium.launch({ headless: true });
const failures = [];

async function scrollTo(page, target) {
  await page.evaluate(y => {
    document.documentElement.style.scrollBehavior = "auto";
    window.scrollTo(0, y);
  }, target);
  // The header reads a scroll two frames after it: with only two, a slow runner merged this step with the next and the header saw one jump, not a direction.
  await frames(page, 4);
  await untilSettled(page, "[data-site-header]");
}

// On-screen checks are the hard gate; the is-hidden/is-collapsed class checks are the owner baseline (soft).
// headerOff and headerShown wait up to 5s for the header to get there; headerOffNow reads once, for "stays hidden".
const HEADER_OFF = () => document.querySelector("[data-site-header]").getBoundingClientRect().bottom <= 1;
const headerOffNow = page => page.evaluate(HEADER_OFF);
const headerOff = page => page.waitForFunction(HEADER_OFF, null, { timeout: 5_000 }).then(() => true, () => false);
const headerShown = async page => {
  await page.waitForFunction(() => document.querySelector("[data-site-header]").getBoundingClientRect().top >= -1, null, { timeout: 5_000 }).catch(() => {});
  return isShown(page.locator("[data-site-header]"));
};

// Advertising restores history scroll when the catalog mounts; scroll only after that.
const catalogSettled = page => page.waitForFunction(() => {
  const skeleton = document.querySelector("[data-masonry-cta-skeleton]");
  return !skeleton || skeleton.dataset.masonryCtaReady === "true";
});

try {
  for (const locale of ["vi", "en"]) {
    for (const route of routes) {
      const page = await browser.newPage({
        viewport: { width: 390, height: 844 },
        reducedMotion: "reduce",
      });
      const label = `${locale}/${route || "home"}`;
      try {
        await page.goto(`${baseUrl}${locale === "en" ? "/en" : ""}/${route}`, { waitUntil: "domcontentloaded" });
        await page.waitForFunction(() => document.documentElement.classList.contains("motion-ready")
          || document.documentElement.classList.contains("motion-fallback"));
        await page.evaluate(() => document.fonts?.ready);
        await catalogSettled(page);
        const max = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
        assert(max > 1200, `${label}: needs enough scroll range for direction test (${max}px)`);
        const middle = Math.min(max - 700, Math.max(700, Math.floor(max * 0.55)));
        await scrollTo(page, middle);
        await scrollTo(page, middle + 350);
        assert(await headerOff(page), `${label}: downward scroll moves the header off screen before bottom`);
        if (SOFT) assert(await page.locator("[data-site-header]").evaluate(node => node.classList.contains("is-hidden")),
          `${label}: downward scroll must hide header before bottom`);

        // motion.md: hide pause within 1.25 viewport heights from the page bottom.
        const bottomZone = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight * 1.25);
        await scrollTo(page, Math.ceil(bottomZone) + 20);
        assert(await headerShown(page), `${label}: bottom zone brings the header on screen`);
        if (SOFT) assert(!await page.locator("[data-site-header]").evaluate(node => node.classList.contains("is-hidden")),
          `${label}: bottom zone must reveal header`);
        await scrollTo(page, middle);
        await scrollTo(page, middle + 20);
        await scrollTo(page, middle + 370);
        assert(await headerOff(page), `${label}: downward scroll moves the header off screen again before the bottom zone`);
        if (SOFT) assert(await page.locator("[data-site-header]").evaluate(node => node.classList.contains("is-hidden")),
          `${label}: downward scroll must hide header again before the bottom zone`);
        await scrollTo(page, max);
        assert(await headerShown(page), `${label}: reaching bottom brings the header on screen`);
        if (SOFT) assert(!await page.locator("[data-site-header]").evaluate(node => node.classList.contains("is-hidden")),
          `${label}: reaching bottom must reveal header`);

        await scrollTo(page, middle);
        await scrollTo(page, middle + 20);
        await scrollTo(page, middle + 370);
        await scrollTo(page, middle + 350);
        await scrollTo(page, middle + 150);
        // site-shell R3: scrolling up does not reveal the header (owner 2026-11-22); a late reveal shows within the window.
        await quietFor(page, 500);
        assert(await headerOffNow(page), `${label}: upward scroll in the middle zone keeps the header off screen`);
        if (SOFT) assert(await page.locator("[data-site-header]").evaluate(node => node.classList.contains("is-hidden")),
          `${label}: upward scroll in the middle zone must keep the header hidden`);
        await scrollTo(page, 0);
        assert(await headerShown(page), `${label}: top shows the header`);
        if (SOFT) assert(!await page.locator("[data-site-header]").evaluate(node => node.classList.contains("is-collapsed")),
          `${label}: top must restore expanded header`);
      } catch (error) {
        failures.push(`${label}: ${error.message}`);
      } finally {
        await page.close();
      }
    }
  }

  for (const route of ["", "advertising-products/"]) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const label = `desktop/${route || "home"}`;
    try {
      await page.goto(`${baseUrl}/${route}`, { waitUntil: "domcontentloaded" });
      await page.waitForFunction(() => document.documentElement.classList.contains("has-scroll-smooth")
        && !document.documentElement.classList.contains("route-enter"));
      await catalogSettled(page);
      const max = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
      await page.evaluate(y => window.TruongThinhMotion.setLogicalScroll(y), Math.floor(max / 2));
      await page.mouse.move(720, 500);
      for (let index = 0; index < 8; index += 1) await page.mouse.wheel(0, 600);
      await page.waitForFunction(HEADER_OFF, null, { timeout: 12_000 });
      if (SOFT) await page.waitForFunction(() => document.querySelector("[data-site-header]")?.classList.contains("is-hidden"),
        null, { timeout: 12_000 });
      for (let index = 0; index < 8; index += 1) await page.mouse.wheel(0, -600);
      // site-shell R3: scrolling up in the middle zone keeps the header hidden (owner 2026-11-22).
      // It must not come back during the window.
      await quietFor(page, 1_000);
      assert(await headerOffNow(page), `${label}: upward wheel in the middle zone keeps the header off screen`);
      if (SOFT) assert(await page.locator("[data-site-header]").evaluate(node => node.classList.contains("is-hidden")),
        `${label}: upward wheel in the middle zone must keep the header hidden`);
      for (let index = 0; index < 8; index += 1) await page.mouse.wheel(0, 600);
      await page.waitForFunction(HEADER_OFF, null, { timeout: 12_000 });
      if (SOFT) await page.waitForFunction(() => document.querySelector("[data-site-header]")?.classList.contains("is-hidden"),
        null, { timeout: 12_000 });
      await page.evaluate(y => window.TruongThinhMotion.setLogicalScroll(y), max);
      await page.waitForFunction(() => document.querySelector("[data-site-header]").getBoundingClientRect().top > -1, null, { timeout: 12_000 });
      if (SOFT) await page.waitForFunction(() => !document.querySelector("[data-site-header]")?.classList.contains("is-hidden"),
        null, { timeout: 12_000 });
    } catch (error) {
      const state = await page.evaluate(() => ({
        classes: document.documentElement.className,
        logical: window.TruongThinhMotion?.getLogicalScroll?.(),
        scrollHeight: document.documentElement.scrollHeight,
        windowScroll: window.scrollY,
      }));
      failures.push(`${label}: ${error.message}; ${JSON.stringify(state)}`);
    } finally {
      await page.close();
    }
  }
} finally {
  await browser.close();
}

assert.equal(failures.length, 0, `Shared header bottom regressions (${failures.length}):\n${failures.join("\n")}`);
console.log(`Shared header bottom: ${routes.length * 2} native route/locale cells and 2 smooth desktop cells passed`);
