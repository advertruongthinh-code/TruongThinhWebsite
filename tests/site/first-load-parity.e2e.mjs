// progressive-loading R4: the veil waits for fonts, not for the hero image, and a request that never answers cannot hold it.
import assert from "node:assert/strict";
import path from "node:path";
import process from "node:process";

process.env.PLAYWRIGHT_BROWSERS_PATH ||= path.resolve(".tooling/browsers");
const { chromium } = await import("playwright");
const origin = process.env.BASE_URL || "http://127.0.0.1:8787";
const browser = await chromium.launch({ headless: true, executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH });

// Record every frame, once the stylesheet makes the veil full screen, whether the veil takes a click at the screen centre.
const recorder = () => {
  const frames = (window.__heroFrames = []);
  const tick = () => {
    const veil = document.querySelector(".route-veil");
    if (veil && veil.getBoundingClientRect().height >= innerHeight - 1) {
      frames.push({ t: performance.now(), covered: Boolean(document.elementFromPoint(innerWidth / 2, innerHeight / 2)?.closest(".route-veil")) });
    }
    if (frames.length < 1200) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
};

// Veil opens: first frame where the page under it takes the click again, after it covered.
const summarize = (frames) => {
  const covered = frames.findIndex((f) => f.covered);
  return { reveal: covered < 0 ? undefined : frames.find((f, i) => i > covered && !f.covered)?.t };
};
// progressive-loading R4: the veil opens on mount and fonts done, not waiting for the hero image.
const recordDelayed = async (viewport, route, pattern, delay) => {
  const context = await browser.newContext({ viewport });
  await context.addInitScript(recorder);
  await context.route(pattern, async (request) => {
    await new Promise((resolve) => setTimeout(resolve, delay));
    await request.continue().catch(() => {});
  });
  const page = await context.newPage();
  try {
    await page.goto(`${origin}${route}`, { waitUntil: "commit" });
    await page.waitForFunction(() => window.__heroFrames?.length > 400, null, { timeout: 30_000 });
    return summarize(await page.evaluate(() => window.__heroFrames));
  } finally {
    await context.close();
  }
};

// A request that never answers (owner 2026-12-24): the veil still opens on a readable page, and the late file still completes the page.
// Both classes go when the veil has fully opened (motion.js clearRouteEntry, boot.html fail).
const veilOpen = () => Boolean(document.body) && !document.documentElement.classList.contains("route-enter") && !document.body.classList.contains("is-transitioning");
const recordHung = async ({ name, route, pattern, from, shows, late, fails = false, width = 390 }) => {
  const context = await browser.newContext({ viewport: { width, height: 844 } });
  const page = await context.newPage();
  const held = [];
  try {
    if (from) {
      await page.goto(`${origin}${from}`);
      await page.waitForFunction(veilOpen, null, { timeout: 15_000 });
    }
    await page.route(pattern, (request) => { held.push(request); });
    if (from) await page.evaluate((href) => { void window.barba.go(href); }, route);
    else await page.goto(`${origin}${route}`, { waitUntil: "commit" });
    if (from) await page.waitForFunction(() => document.body.classList.contains("is-transitioning"));
    await page.waitForFunction(veilOpen, null, { timeout: 25_000 });
    await page.locator(shows).first().waitFor({ state: "visible", timeout: 2_000 });
    if (!held.length) throw new Error("nothing was held, the case proves nothing");
    if (fails) await page.route(pattern, (request) => request.abort());
    else await page.unroute(pattern);
    await Promise.all(held.map((request) => (fails ? request.abort() : request.continue()).catch(() => {})));
    if (late) await page.locator(late).first().waitFor({ state: "visible", timeout: 10_000 });
    if (width > 980) {
      await page.mouse.move(width / 2, 400);
      await page.waitForFunction(() => {
        dispatchEvent(new KeyboardEvent("keydown", { key: "End", keyCode: 35 }));
        return document.querySelector("footer").getBoundingClientRect().top < innerHeight;
      }, null, { timeout: 15_000, polling: 500 });
    }
    return undefined;
  } catch (error) {
    return `${name}: ${String(error.message).split("\n")[0]}`;
  } finally {
    await Promise.all(held.map((request) => request.abort().catch(() => {})));
    await context.close();
  }
};
const HUNG = [
  { name: "hung font", route: "/about/", pattern: "**/*.woff2", shows: "main h1" },
  { name: "hung vendor script", route: "/residential/", pattern: "**/gsap-*.js", shows: "main h1", late: "html:not(.motion-fallback) main h1" },
  { name: "hung vendor script, product page", route: "/advertising-products/p/print-decals-31/", pattern: "**/gsap-*.js", shows: "[data-masonry-card-static] h1", late: "[data-detail-description]" },
  { name: "hung grid runtime", route: "/advertising-products/", pattern: "**/masonry/runtime.mjs", shows: "main .hero-title, main h1", late: "[data-project-grid] .masonry-card" },
  { name: "hung grid runtime, PC", width: 1440, route: "/advertising-products/", pattern: "**/masonry/runtime.mjs", shows: "main h1", late: "[data-project-grid] .masonry-card" },
  { name: "grid runtime that fails late", fails: true, route: "/advertising-products/", pattern: "**/masonry/runtime.mjs", shows: "main h1", late: "[data-masonry-fallback=failed] main h1" },
  { name: "product runtime that fails late", fails: true, route: "/advertising-products/p/print-decals-31/", pattern: "**/masonry/runtime.mjs", shows: "[data-masonry-card-static] h1", late: "[data-masonry-fallback=failed] [data-masonry-card-static] h1" },
  { name: "hung grid runtime, product page", route: "/advertising-products/p/print-decals-31/", pattern: "**/masonry/runtime.mjs", shows: "[data-masonry-card-static] h1", late: "[data-detail-description]" },
  { name: "hung grid runtime, soft route", from: "/about/", route: "/advertising-products/", pattern: "**/masonry/runtime.mjs", shows: "main h1", late: "[data-project-grid] .masonry-card" },
];

const failures = [];
try {
  const desktop = { width: 1440, height: 900 };
  // The hit-test sees the veil open later than its fade starts, so each delayed run is compared with an undelayed one.
  const base = await recordDelayed(desktop, "/residential/", "**/__no-match__", 0);
  console.log("no delay", JSON.stringify(base));
  const lateFont = await recordDelayed(desktop, "/residential/", "**/*.woff2", 1000);
  console.log("late font", JSON.stringify(lateFont));
  if (!(lateFont.reveal - base.reveal >= 600)) failures.push(`font delayed 1s: veil opened at ${lateFont.reveal}ms, only ${lateFont.reveal - base.reveal}ms after the undelayed ${base.reveal}ms`);
  const lateHero = await recordDelayed(desktop, "/residential/", "**/assets/content/**", 3000);
  console.log("late hero", JSON.stringify(lateHero));
  if (!(lateHero.reveal - base.reveal < 1500)) failures.push(`hero image delayed 3s: veil opened at ${lateHero.reveal}ms, ${lateHero.reveal - base.reveal}ms after the undelayed ${base.reveal}ms, waiting for the image`);
  failures.push(...(await Promise.all(HUNG.map(recordHung))).filter(Boolean));
} finally {
  await browser.close();
}
assert.deepEqual(failures, [], `first-load parity failures:\n${failures.join("\n")}`);
console.log("first-load-parity: PASS");
