// Back and Forward through soft routes (site-shell R8, card #1875). Owner 2026-12-27: several quick presses go straight to the last page,
// a page comes back at the exact old position, and the page always matches the URL.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { BASE_URL, MOTION, VIEWPORTS, launchBrowser, openPage, quietFor } from "./harness.mjs";

const PRODUCT = "/advertising-products/p/print-decals-31/";
let browser;
before(async () => { browser = await launchBrowser(); });
after(() => browser?.close());

const idle = (page, path) => page.waitForFunction((want) => location.pathname === want
  && document.documentElement.classList.contains("motion-ready") && !document.documentElement.classList.contains("route-enter")
  && !document.body.classList.contains("is-transitioning")
  && /** @type {any} */ (window).barba?.history?.current && !/** @type {any} */ (window).barba.transitions.isRunning, path, { timeout: 20_000 });
const open = async (page, path) => {
  await page.goto(`${BASE_URL}${path}`, { waitUntil: "load" });
  await idle(page, path);
};
// The menu links every page, so any page can follow any other through a real link.
const follow = async (page, path) => {
  await page.evaluate((want) => {
    const link = [...document.querySelectorAll("#site-menu a[href], footer a[href]")].find((node) => new URL(/** @type {HTMLAnchorElement} */ (node).href).pathname === want);
    /** @type {HTMLElement} */ (link).click();
  }, path);
  await idle(page, path);
};
const position = (page) => page.evaluate(() => Math.round(/** @type {any} */ (window).TruongThinhMotion.getLogicalScroll()));
const scrollTo = async (page, y) => {
  await page.evaluate((want) => { if (!/** @type {any} */ (window).TruongThinhMotion.setLogicalScroll(want)) window.scrollTo(0, want); }, y);
  await page.waitForFunction((want) => Math.abs(/** @type {any} */ (window).TruongThinhMotion.getLogicalScroll() - want) <= 1, y);
};
const press = (page, delta) => page.evaluate((step) => history.go(step), delta);
const veilIs = (page, phase, path) => page.waitForFunction(([want, opacity]) => location.pathname === want
  && /** @type {any} */ (window).gsap.getTweensOf(".route-veil").some((tween) => tween.vars.opacity === opacity && tween.progress() > 0.1),
[path, phase === "covering" ? 1 : 0], { polling: "raf", timeout: 10_000 });
// Presses again while the veil covers the old page, or while it opens over the new one.
const pressWhile = async (page, phase, path, delta) => {
  await veilIs(page, phase, path);
  await press(page, delta);
};

for (const device of ["phone", "desktop"]) {
  const on = (name, run) => test(`${device}: ${name}`, async () => {
    const { context, page } = await openPage(browser, VIEWPORTS[device], MOTION);
    try { await run(page); } finally { await context.close(); }
  });

  on("Back to a product page shows the product, not the static text for search engines", async (page) => {
    await open(page, PRODUCT);
    await follow(page, "/about/");
    await press(page, -1);
    await idle(page, PRODUCT);
    assert.deepEqual(await page.evaluate(() => ({
      static: document.querySelector("[data-masonry-card-static]").checkVisibility(),
      product: document.querySelector(".detail-view").checkVisibility(),
    })), { static: false, product: true });
  });

  on("two quick Backs skip the middle page and land at the old position", async (page) => {
    await open(page, "/");
    await scrollTo(page, 900);
    await follow(page, "/advertising-products/");
    await follow(page, "/news/");
    // Opening a page writes its canonical link, so the links tell which pages opened.
    await page.evaluate(() => {
      const canonical = () => new URL(/** @type {HTMLLinkElement} */ (document.querySelector("link[rel=canonical]")).href).pathname;
      const opened = /** @type {any} */ (window).__opened = [canonical()];
      const sample = () => {
        if (opened.at(-1) !== canonical()) opened.push(canonical());
        requestAnimationFrame(sample);
      };
      sample();
    });
    await press(page, -1);
    await pressWhile(page, "covering", "/advertising-products/", -1);
    await idle(page, "/");
    assert.deepEqual(await page.evaluate(() => /** @type {any} */ (window).__opened), ["/news/", "/"], "pages that opened");
    assert.equal(await position(page), 900);
  });

  on("three quick Backs through both grids land on the page of the URL", async (page) => {
    await open(page, "/");
    await scrollTo(page, 900);
    for (const path of ["/projects/", "/advertising-products/", "/news/"]) await follow(page, path);
    await press(page, -1);
    await pressWhile(page, "covering", "/advertising-products/", -1);
    await page.waitForFunction(() => location.pathname === "/projects/");
    await press(page, -1);
    await idle(page, "/");
    assert.equal(await page.evaluate(() => /** @type {HTMLElement} */ (document.querySelector("[data-barba='container']")).dataset.barbaNamespace), "home");
    assert.equal(await position(page), 900);
  });

  on("Back pressed again while the veil opens still lands at the old position", async (page) => {
    await open(page, "/");
    await scrollTo(page, 900);
    await follow(page, "/projects/");
    await follow(page, "/news/");
    await press(page, -1);
    await pressWhile(page, "opening", "/projects/", -1);
    await idle(page, "/");
    assert.equal(await position(page), 900);
  });

  on("Forward then Back while the veil opens still opens the page", async (page) => {
    await open(page, "/");
    await scrollTo(page, 900);
    await follow(page, "/news/");
    await press(page, -1);
    await pressWhile(page, "opening", "/", 1);
    await page.waitForFunction(() => location.pathname === "/news/");
    await press(page, -1);
    await idle(page, "/");
    assert.equal(await position(page), 900);
  });

  on("Back then Forward keeps the position of the page left behind", async (page) => {
    await open(page, "/about/");
    await scrollTo(page, 900);
    await follow(page, "/news/");
    await press(page, -1);
    await pressWhile(page, "covering", "/about/", 1);
    await idle(page, "/news/");
    await press(page, -1);
    await idle(page, "/about/");
    assert.equal(await position(page), 900);
  });

  on("one Back lands at the exact position after the text above has changed size", async (page) => {
    for (const path of ["/residential/", "/privacy/"]) {
      await open(page, path);
      const y = await page.evaluate(() => Math.round((document.documentElement.scrollHeight - innerHeight) * 0.6));
      await scrollTo(page, y);
      await follow(page, "/about/");
      await press(page, -1);
      await idle(page, path);
      // A restore that lands and then drifts must fail.
      await quietFor(page, 300);
      assert.equal(await position(page), y, path);
    }
  });

  on("Back while the page is still loading shows the page of the URL", async (page) => {
    await open(page, "/");
    await follow(page, "/about/");
    let release;
    const held = new Promise((resolve) => { release = resolve; });
    await page.route("**/motion.js", async (route) => { await held; await route.continue(); }, { times: 1 });
    await page.reload({ waitUntil: "commit" });
    await page.waitForFunction(() => document.querySelector("[data-barba='container']"));
    await press(page, -1);
    await page.waitForFunction(() => location.pathname === "/");
    release();
    await idle(page, "/");
    assert.equal(await page.evaluate(() => /** @type {HTMLElement} */ (document.querySelector("[data-barba='container']")).dataset.barbaNamespace), "home");
  });

  // On the A05s four Backs 150ms apart left the veil closed for good: the page of the first press was still on its way.
  on("a second Back while the page is still loading shows the last page", async (page) => {
    await open(page, "/");
    await follow(page, "/about/");
    await follow(page, "/news/");
    let runMotion;
    const motionHeld = new Promise((resolve) => { runMotion = resolve; });
    await page.route("**/motion.js", async (route) => { await motionHeld; await route.continue(); }, { times: 1 });
    await page.reload({ waitUntil: "commit" });
    await page.waitForFunction(() => document.querySelector("[data-barba='container']"));
    await press(page, -1);
    await page.waitForFunction(() => location.pathname === "/about/");
    let sendAbout;
    const aboutHeld = new Promise((resolve) => { sendAbout = resolve; });
    // The second press may cancel this load: then there is nothing to continue.
    await page.route("**/about/", async (route) => { await aboutHeld; await route.continue().catch(() => {}); }, { times: 1 });
    // Pressed from inside the page: evaluate() waits for a load on its way.
    await page.evaluate(() => /** @type {any} */ (window).navigation.addEventListener("navigate", () => setTimeout(() => history.back(), 100), { once: true }));
    const pressed = page.waitForEvent("framenavigated", (frame) => new URL(frame.url()).pathname === "/");
    runMotion();
    await pressed;
    sendAbout();
    await idle(page, "/");
    assert.equal(await page.evaluate(() => /** @type {HTMLElement} */ (document.querySelector("[data-barba='container']")).dataset.barbaNamespace), "home");
  });

  // On the A05s four Backs 250ms apart left the home page with dead links: the grid page rebuilt on the way finished its mount late.
  on("Back while a rebuilt grid page is still mounting ends the route, so links work", async (page) => {
    await open(page, "/");
    await follow(page, "/projects/");
    let release;
    const held = new Promise((resolve) => { release = resolve; });
    await page.route("**/masonry/runtime.mjs", async (route) => { await held; await route.continue(); }, { times: 1 });
    await page.reload({ waitUntil: "commit" });
    await page.waitForFunction(() => /** @type {any} */ (window).barba?.history?.current);
    await press(page, -1);
    await veilIs(page, "opening", "/");
    release();
    await idle(page, "/");
    await follow(page, "/news/");
  });
}
