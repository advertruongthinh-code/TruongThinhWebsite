import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { ADVERTISING_CARDS, ADVERTISING_CATEGORIES } from "../../src/site/advertising-products/catalog.mjs";
import { matchesFilter } from "../../src/site/masonry/layout.mjs";
process.env.PLAYWRIGHT_BROWSERS_PATH ||= path.resolve(".tooling/browsers");
const { chromium, webkit } = await import("playwright");
const base = process.env.BASE_URL || "http://127.0.0.1:8792";
const output = ".tmp/mobile-skeleton-correction/random-browser";
await fs.mkdir(output, { recursive: true });
const browser = await chromium.launch({ headless: true });
const results = [], errors = [];
const ready = async page => {
  await page.waitForFunction(() => window.TruongThinhMasonry?.getAdapter?.() && window.TruongThinhMasonry.getBrowseState().seed);
  await page.waitForFunction(() => document.querySelector("[data-masonry-cta-skeleton]")?.dataset.masonryCtaReady === "true");
  // Direct-load veil covers the page and header until the page finishes mounting.
  await page.waitForFunction(() => !document.documentElement.classList.contains("route-enter"));
};
// Headless WebKit on Linux paints in software: the Kính backdrop-filter rungs make rAF stall while the veil opens after Back
// (measured 14/40 runs stuck, 0/16 with backdrop-filter off; turning off only filter, blend or will-change still stuck). This case checks route,
// seed and scroll, not Kính, so backdrop-filter is off in WebKit; real Safari is checked on an iPhone (glass-surface R7).
const stripBackdropFilter = (page, engine) => engine === webkit ? page.addInitScript(() => {
  document.addEventListener("DOMContentLoaded", () => {
    const style = document.createElement("style");
    style.textContent = "*,*::before,*::after{backdrop-filter:none!important;-webkit-backdrop-filter:none!important}";
    document.documentElement.append(style);
  });
}) : Promise.resolve();
const read = page => page.evaluate(() => ({
  browse: window.TruongThinhMasonry.getBrowseState(),
  ids: [...document.querySelectorAll("[data-masonry-card]")].map(node => node.dataset.masonryCard),
  positions: [...document.querySelectorAll("[data-masonry-card]")].map(node => [node.dataset.masonryCard, node.style.left, node.style.top]),
  hash: document.querySelector("[data-masonry-cta-skeleton]")?.dataset.masonryCtaSignature,
  filters: [...document.querySelectorAll(".project-filters [data-masonry-filter]")]
    .map(node => [node.dataset.masonryFilter, node.offsetLeft, node.offsetTop]),
}));
const filterOrder = ["all", ...ADVERTISING_CATEGORIES.map(({ slug }) => slug)];
// Phones draw from 8 prebuilt seeds, so one fresh draw repeats the old seed 1 time in 8; a kept seed repeats every time.
const freshSeed = async (page, visit, oldSeed) => {
  let seed = oldSeed;
  for (let tries = 0; tries < 5 && seed === oldSeed; tries += 1) { await visit(); await ready(page); seed = (await read(page)).browse.seed; }
  return seed;
};
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  page.on("console", msg => { if(msg.type() === "error") errors.push(msg.text()); });
  page.on("pageerror", error => errors.push(error.message));
  await page.goto(base + "/advertising-products/", { waitUntil: "networkidle" });
  await ready(page);
  const direct = await read(page);
  assert.ok(direct.ids.length);
  const originalPositions = direct.positions;
  assert.deepEqual(direct.filters.map(([slug]) => slug), filterOrder, "runtime keeps All and the six filters in canonical order");
  for (const category of ADVERTISING_CATEGORIES) {
    await page.locator('[data-masonry-filter="' + category.slug + '"]').click();
    await page.waitForFunction(category => window.TruongThinhMasonry.getBrowseState().category === category, category.slug);
    await page.waitForTimeout(700);
    const sample = await read(page);
    assert.equal(sample.browse.seed, direct.browse.seed);
    assert.ok(sample.ids.every(id => matchesFilter(ADVERTISING_CARDS.find(card => card.id === id), category.slug)));
    assert.equal(new Set(sample.ids).size, sample.ids.length);
    assert.deepEqual(sample.filters, direct.filters, "filter controls keep order and position");
    results.push({ case: "filter", category: category.slug, seed: sample.browse.seed, rendered: sample.ids.length });
  }
  await page.locator('[data-masonry-filter="all"]').click();
  await page.waitForTimeout(750);
  assert.deepEqual((await read(page)).positions, originalPositions, "filter round trip preserves the entry layout");
  const hero = (await read(page)).ids[0];
  await page.locator('[data-masonry-card="' + hero + '"] a').click();
  await page.waitForFunction(() => Boolean(window.TruongThinhMasonry.getBrowseState().photo));
  assert.equal((await read(page)).browse.seed, direct.browse.seed);
  await page.goBack();
  await page.waitForFunction(() => window.TruongThinhMasonry.getBrowseState().photo === null);
  assert.equal((await read(page)).browse.seed, direct.browse.seed);
  results.push({ case: "photo-back", hero, seed: direct.browse.seed });
  await page.waitForFunction(() => getComputedStyle(document.body).overflow !== "hidden");
  const pendingTarget = await page.evaluate(() => {
    window.__pendingBrowseScrollTime = null;
    window.addEventListener("scroll", () => { window.__pendingBrowseScrollTime = performance.now(); }, { once: true });
    // html has scroll-behavior: smooth; scroll instantly to read the visible link right in this frame.
    window.scrollTo({ top: 900, behavior: "instant" });
    // Touch screens keep the header shown (phone-header-scroll R2): pick a card below it.
    const headerBottom = document.querySelector("[data-site-header]").getBoundingClientRect().bottom;
    const link = [...document.querySelectorAll('[data-masonry-card] a')].find(node => {
      const r = node.getBoundingClientRect(); return r.top >= headerBottom + 10 && r.top < innerHeight - 100;
    });
    if (!link) throw Error("visible link required for pending-scroll navigation");
    window.__pendingBrowseClick = null;
    link.addEventListener("click", () => { window.__pendingBrowseClick = { elapsed: performance.now() - window.__pendingBrowseScrollTime, scrollEventObserved: window.__pendingBrowseScrollTime !== null, y: scrollY }; }, { once: true, capture: true });
    const r = link.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + Math.min(40, r.height / 2) };
  });
  await page.waitForFunction(() => window.__pendingBrowseScrollTime !== null);
  await page.mouse.click(pendingTarget.x, pendingTarget.y);
  await page.waitForFunction(() => Boolean(window.TruongThinhMasonry.getBrowseState().photo));
  const pendingClick = await page.evaluate(() => window.__pendingBrowseClick);
  assert.equal(pendingClick.scrollEventObserved, true, "native scroll event precedes photo navigation");
  assert.ok(pendingClick.elapsed < 200, "photo navigation occurs while scroll persistence is pending");
  assert.ok(Math.abs((await read(page)).browse.grid.scrollY - pendingClick.y) <= 2, "photo captures the latest scroll synchronously");
  await page.goBack();
  await page.waitForFunction(y => !window.TruongThinhMasonry.getBrowseState().photo
    && Math.abs(scrollY - y) <= 2, pendingClick.y);
  results.push({ case: "pending-scroll-photo-back", ...pendingClick });
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await page.waitForFunction(() => getComputedStyle(document.documentElement).overflow !== "hidden"
    && getComputedStyle(document.body).overflow !== "hidden");
  await page.keyboard.press("Control+Home");
  await page.waitForFunction(() => scrollY <= 1);
  await page.waitForFunction(() => document.querySelector("[data-menu-open]").getBoundingClientRect().top >= 0);
  await page.locator("[data-menu-open]").click();
  await page.locator('[data-language-option="en"]').first().click();
  await page.waitForFunction(() => document.documentElement.lang === "en");
  await ready(page);
  assert.equal((await read(page)).browse.seed, direct.browse.seed, "locale reload retains the current visit (handoff)");
  assert.deepEqual((await read(page)).filters.map(([slug]) => slug), filterOrder, "English keeps the filter order");
  results.push({ case: "locale-reload", seed: direct.browse.seed });
  const beforeReload = await read(page);
  assert.notEqual(await freshSeed(page, () => page.reload({ waitUntil: "networkidle" }), beforeReload.browse.seed), beforeReload.browse.seed);
  results.push({ case: "reload", seed: (await read(page)).browse.seed });
  // Block the shell script to run the real HTML's native-language fallback.
  const nativePage = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true });
  let blockedMotion = 0, nativeRequests = 0;
  nativePage.on("request", request => { if (request.isNavigationRequest() && request.frame() === nativePage.mainFrame()) nativeRequests++; });
  await nativePage.route("**/motion.js", route => { blockedMotion++; return route.abort("failed"); });
  await nativePage.goto(base + "/en/advertising-products/", { waitUntil: "networkidle" }); await ready(nativePage);
  await nativePage.waitForFunction(() => window.__ttMotionBoot?.fallback === true);
  const seedBeforeFallback = (await read(nativePage)).browse.seed;
  const originBefore = await nativePage.evaluate(() => performance.timeOrigin);
  const requestsBefore = nativeRequests;
  await nativePage.locator("[data-menu-open]").click();
  await nativePage.locator('[data-language-option="vi"]').click();
  await nativePage.waitForURL("**/advertising-products/**"); await ready(nativePage);
  assert.ok(blockedMotion >= 2, "injection blocks the shell in both documents");
  assert.ok(nativeRequests > requestsBefore, "locale click makes a main document request");
  assert.notEqual(await nativePage.evaluate(() => performance.timeOrigin), originBefore, "native locale constructs a new document");
  assert.equal((await read(nativePage)).browse.seed, seedBeforeFallback, "full locale consumes one-time handoff");
  assert.equal(await nativePage.evaluate(() => sessionStorage.getItem("tt-advertising-visit-seed-handoff-v1")), null);
  results.push({ case: "native-locale", injection: "abort motion.js in both documents", blockedMotion, nativeRequests, seed: seedBeforeFallback });
  await nativePage.close();
  // The adv-browse CI suite installs Chromium and WebKit; set RANDOM_BROWSE_ENGINES to run a single engine.
  for (const engine of (process.env.RANDOM_BROWSE_ENGINES || "chromium,webkit").split(",").map((name) => ({ chromium, webkit })[name])) {
    const earlyBrowser = engine === chromium ? browser : await engine.launch({ headless: true });
    try {
      for (let attempt = 0; attempt < 3; attempt++) {
        const restingPage = await earlyBrowser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
        await stripBackdropFilter(restingPage, engine);
        restingPage.on("console", msg => {if(msg.type() === "error") errors.push(msg.text());});
        restingPage.on("pageerror", error => errors.push(error.message));
        try {
          await restingPage.goto(base + "/advertising-products/", {waitUntil:"networkidle"}); await ready(restingPage);
          const restingSeed = (await read(restingPage)).browse.seed;
          const restingOrigin = await restingPage.evaluate(() => performance.timeOrigin);
          // On touch a logo tap mid-page scrolls to the top instead of routing (phone-header-scroll R3);
          // this case checks route and Back keeping position, so click a plain home link from 80px.
          await restingPage.evaluate(() => {
            scrollTo({top:80,behavior:"instant"});
            const node = document.querySelector('[data-barba="container"]').appendChild(Object.assign(document.createElement("a"), {href:"/"}));
            node.addEventListener("click", () => {window.__restingRouteScroll = scrollY;}, {once:true,capture:true});
            node.click();
          });
          const scroll = await restingPage.evaluate(() => window.__restingRouteScroll);
          assert.equal(scroll,80,"resting route fixture starts at the exact native offset");
          await restingPage.waitForFunction(() => document.querySelector('[data-barba="container"]')?.dataset.barbaNamespace === "home"
            && location.pathname === "/" && !window.barba.transitions.isRunning);
          await restingPage.goBack(); await ready(restingPage);
          await restingPage.waitForFunction(() => !window.barba.transitions.isRunning);
          await restingPage.waitForTimeout(1200);
          const restored = await restingPage.evaluate(() => ({y:scrollY,timeOrigin:performance.timeOrigin}));
          assert.equal(restored.timeOrigin,restingOrigin,"resting Back exercises the Barba soft remount");
          assert.equal((await read(restingPage)).browse.seed,restingSeed);
          assert.ok(Math.abs(restored.y-scroll)<=2,`${engine.name()} resting Back stays within the two-pixel precision contract (${scroll} -> ${restored.y})`);
          results.push({case:"resting-route-back",engine:engine.name(),attempt,scroll,restored:restored.y,seed:restingSeed});
        } finally {await restingPage.close();}
      }
      const earlyPage = await earlyBrowser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      await stripBackdropFilter(earlyPage, engine);
      earlyPage.on("console", msg => { if (msg.type() === "error") errors.push(msg.text()); });
      earlyPage.on("pageerror", error => errors.push(error.message));
      await earlyPage.goto(base + "/advertising-products/", { waitUntil: "networkidle" }); await ready(earlyPage);
      const earlySeed = (await read(earlyPage)).browse.seed;
      const earlyOrigin = await earlyPage.evaluate(() => performance.timeOrigin);
      await earlyPage.locator("#header-logo").click();
      await earlyPage.waitForFunction(() => location.pathname === "/" && window.barba.transitions.isRunning);
      await earlyPage.goBack();
      // site-shell R8: the Back waits for the running route, then runs as a soft route (no native load back to the top).
      await earlyPage.waitForFunction(() => location.pathname === "/advertising-products/" && !(/** @type {any} */ (window)).barba.transitions.isRunning
        && document.querySelector('[data-barba="container"]')?.getAttribute("data-barba-namespace") !== "home");
      await ready(earlyPage);
      assert.equal((await read(earlyPage)).browse.seed, earlySeed, "Back during route transition restores the original entry seed");
      assert.equal(await earlyPage.evaluate(() => performance.timeOrigin), earlyOrigin, "early Back stays a soft route");
      assert.equal(await earlyPage.evaluate(() => history.state?.ttAdvertisingHistoryFallback), undefined, "startup consumes the exact-URL fallback marker");
      assert.notEqual(await freshSeed(earlyPage, () => earlyPage.reload({ waitUntil: "networkidle" }), earlySeed), earlySeed, "early-Back marker does not retain the seed on reload");
      results.push({ case: "early-route-back", engine: engine.name(), seed: earlySeed, nativeFallback: false, reloadReseeds: true });
      await earlyPage.close();
    } finally { if (earlyBrowser !== browser) await earlyBrowser.close(); }
  }
  // The old group slug and the cluster slug give the same filter; the URL switches to the cluster page path by locale (taxonomy R4).
  for (const slug of ["print-decals", "printing-decals", "in-an-decal"]) {
    await page.goto(base + "/advertising-products/?category=" + slug, { waitUntil: "networkidle" }); await ready(page);
    const sample = await read(page);
    assert.equal(sample.browse.category, "printing-decals", slug);
    assert.ok(sample.ids.length && sample.ids.every(id => matchesFilter(ADVERTISING_CARDS.find(card => card.id === id), "printing-decals")), slug);
    const landed = new URL(page.url());
    assert.equal(landed.pathname + landed.search, "/advertising-products/in-an-decal/", slug);
    results.push({ case: "category-alias", slug, rendered: sample.ids.length });
  }
  assert.notEqual(await freshSeed(page, () => page.goto(base + "/en/advertising-products/", { waitUntil: "networkidle" }), seedBeforeFallback), seedBeforeFallback, "ordinary direct URL starts a new visit");
  // The expected fetch failure above is recorded separately; never hide a WebGL error.
  const unexpected = errors.filter(error => !error.includes("net::ERR_FAILED"));
  assert.deepEqual(unexpected, [], "no runtime/renderer errors");
  await page.screenshot({ path: output + "/random-grid.png", fullPage: false });
  console.log("PASS random browser: " + results.length + " cases");
} finally {
  await fs.writeFile(output + "/results.json", JSON.stringify({ results, errors }, null, 2));
  await browser.close();
}
