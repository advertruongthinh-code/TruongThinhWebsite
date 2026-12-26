import assert from "node:assert/strict";
import path from "node:path";
import process from "node:process";
import { SOFT, isShown, quietFor } from "./harness.mjs";

// site-shell R3 (Advertising detail owner 2026-11-23, every page owner 2026-12-26): with a mouse the header scrolls away with the page and comes back
// by mouse at the top edge; touch screens keep the header shown (owner 2026-11-29, phone-header-scroll R2).
process.env.PLAYWRIGHT_BROWSERS_PATH ||= path.resolve(".tooling/browsers");
const { chromium, devices } = await import("playwright");
const baseUrl = process.env.BASE_URL || "http://127.0.0.1:8787";
const detailPath = "/advertising-products/p/signage-raised-letters-33/";
const browser = await chromium.launch({ headless: true, executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH });

const headerState = page => page.locator("[data-site-header]").evaluate(node => ({
  hidden: node.classList.contains("is-hidden"),
  height: node.offsetHeight,
  top: node.getBoundingClientRect().top,
}));
const ready = page => page.waitForFunction(() => document.body.classList.contains("is-detail")
  && (document.documentElement.classList.contains("motion-ready")
    || document.documentElement.classList.contains("motion-fallback"))
  // Page entry pins the header and resets scroll; the catalog restores scroll when it mounts. Scroll only after both.
  && !document.documentElement.classList.contains("route-enter")
  && !document.querySelector("[data-site-header]").classList.contains("is-route-pinned")
  && (document.querySelector("[data-masonry-cta-skeleton]")?.dataset.masonryCtaReady ?? "true") === "true");

try {
  const desktop = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await desktop.goto(`${baseUrl}${detailPath}`, { waitUntil: "domcontentloaded" });
  await ready(desktop);
  await desktop.mouse.move(700, 600);
  const setScroll = y => desktop.evaluate(target => window.TruongThinhMotion.setLogicalScroll(target), y);
  await setScroll(30);
  await desktop.waitForFunction(() => Math.abs(document.querySelector("[data-site-header]").getBoundingClientRect().top + 30) < 1.5);
  const partial = await headerState(desktop);
  assert(partial.top + partial.height > 0, `desktop: header 30px away is still partly on screen ${JSON.stringify(partial)}`);
  if (SOFT) assert(!partial.hidden, `desktop: header 30px away must not be is-hidden ${JSON.stringify(partial)}`);
  await setScroll(400);
  await desktop.waitForFunction(() => document.querySelector("[data-site-header]").getBoundingClientRect().bottom <= 1);
  if (SOFT) await desktop.waitForFunction(() => document.querySelector("[data-site-header]").classList.contains("is-hidden"));
  await desktop.mouse.move(700, 10);
  await desktop.waitForFunction(() => document.querySelector("[data-site-header]").getBoundingClientRect().top > -1);
  await desktop.mouse.move(700, 600);
  await desktop.waitForFunction(() => {
    const header = document.querySelector("[data-site-header]");
    return header.getBoundingClientRect().bottom <= 1;
  });
  await setScroll(300);
  // The header must not come back during the window.
  await quietFor(desktop, 300);
  const away = await headerState(desktop);
  assert(away.top + away.height <= 1, `desktop: scrolling up mid-page keeps the header off screen ${JSON.stringify(away)}`);
  if (SOFT) assert((await headerState(desktop)).hidden, "desktop: scrolling up mid-page must keep the header away");
  // The page end brings the header back like on every page (owner 2026-12-25, site-shell R14).
  await desktop.waitForFunction(() => {
    window.TruongThinhMotion.setLogicalScroll(document.documentElement.scrollHeight);
    return document.querySelector("[data-site-header]").getBoundingClientRect().top > -1;
  }, null, { polling: 300 });
  await setScroll(0);
  await desktop.waitForFunction(() => Math.abs(document.querySelector("[data-site-header]").getBoundingClientRect().top) < 1);
  assert(await isShown(desktop.locator("[data-site-header]")), "desktop: header shown at the top");
  if (SOFT) await desktop.waitForFunction(() => {
    const header = document.querySelector("[data-site-header]");
    return !header.classList.contains("is-hidden") && Math.abs(header.getBoundingClientRect().top) < 1;
  });

  // Every other page (owner 2026-12-26): without a hero picture the header leaves with the page at once; over a hero picture it stays, smaller as
  // soon as the page moves, and leaves with the picture's bottom edge.
  const place = () => desktop.evaluate(() => {
    const header = document.querySelector("[data-site-header]").getBoundingClientRect();
    const picture = document.querySelector(".hero-slides, .hero-photo")?.closest(".hero").getBoundingClientRect();
    return { top: header.top, bottom: header.bottom, height: header.height, picture: picture?.bottom };
  });
  const headerAt = async (y, want) => {
    await setScroll(y);
    await desktop.waitForFunction(([top, bottom]) => {
      const box = document.querySelector("[data-site-header]").getBoundingClientRect();
      return (top === null || Math.abs(box.top - top) <= 1.5) && (bottom === null || Math.abs(box.bottom - bottom) <= 1.5);
    }, [want.top ?? null, want.bottom ?? null], { timeout: 5_000 })
      .catch(async () => assert.fail(`${desktop.url()} at ${y}px: want ${JSON.stringify(want)}, got ${JSON.stringify(await place())}`));
  };
  // Partly off, the header once jumped out and back in one frame (owner 2026-12-26: "expand, collapse của nó phải mượt").
  const glides = async (y, top) => {
    await desktop.evaluate(() => {
      const header = document.querySelector("[data-site-header]");
      window.headerTops = [header.getBoundingClientRect().top];
      const step = () => { window.headerTops.push(header.getBoundingClientRect().top); window.headerStep = requestAnimationFrame(step); };
      step();
    });
    await desktop.mouse.move(700, y);
    await desktop.waitForFunction(want => Math.abs(document.querySelector("[data-site-header]").getBoundingClientRect().top - want) < 0.5, top);
    const tops = await desktop.evaluate(() => { cancelAnimationFrame(window.headerStep); return window.headerTops; });
    const between = tops.filter(value => Math.abs(value - tops[0]) > 0.5 && Math.abs(value - top) > 0.5);
    assert(between.length >= 2, `${desktop.url()}: the header jumped from ${tops[0]}px to ${top}px`);
  };
  for (const route of ["", "residential/", "about/", "news/"]) {
    await desktop.goto(`${baseUrl}/${route}`, { waitUntil: "load" });
    await desktop.waitForFunction(() => document.documentElement.classList.contains("has-scroll-smooth")
      && !document.documentElement.classList.contains("route-enter"));
    await desktop.mouse.move(700, 600);
    await headerAt(0, { top: 0 });
    const start = await place();
    if (!start.picture) {
      await headerAt(30, { top: -30 });
      await headerAt(200, { bottom: 0 });
      continue;
    }
    await headerAt(30, { top: 0 });
    await desktop.waitForFunction(large => document.querySelector("[data-site-header]").getBoundingClientRect().height < large - 5, start.height);
    await headerAt(start.picture - 200, { top: 0 });
    await headerAt(start.picture - 40, { bottom: 40 });
    const partly = (await place()).top;
    await glides(10, 0);
    await glides(600, partly);
    // Let go, it moves with the picture again.
    await headerAt(start.picture - 20, { bottom: 20 });
    await headerAt(start.picture + 100, { bottom: 0 });
  }
  await desktop.close();

  const context = await browser.newContext({ ...devices["Galaxy S9+"] });
  const phone = await context.newPage();
  await phone.goto(`${baseUrl}${detailPath}`, { waitUntil: "domcontentloaded" });
  await ready(phone);
  await phone.evaluate(() => window.scrollTo(0, 600));
  await phone.waitForFunction(() => window.scrollY > 0);
  // The header must not leave during the window.
  await quietFor(phone, 400);
  const shown = await headerState(phone);
  assert(await isShown(phone.locator("[data-site-header]")), `phone: header stays on screen ${JSON.stringify(shown)}`);
  if (SOFT) assert(Math.abs(shown.top) < 1 && !shown.hidden, `phone: header stays shown ${JSON.stringify(shown)}`);
  await context.close();
} finally {
  await browser.close();
}

console.log("Shared header detail scroll: desktop scroll-away with hover reveal, hero-picture pages and phone header shown passed");
