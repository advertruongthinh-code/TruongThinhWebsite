// Two-tier rail (taxonomy R3): hovering a cluster does not open a list; the chip row of the selected cluster on PC and phone.
import assert from "node:assert/strict";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { ADVERTISING_CARDS } from "../../src/site/advertising-products/catalog.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const baseUrl = process.env.BASE_URL || "http://127.0.0.1:8787";

if (!process.env.PLAYWRIGHT_BROWSERS_PATH) {
  process.env.PLAYWRIGHT_BROWSERS_PATH = path.join(root, ".tooling/browsers");
}

const { chromium } = await import("playwright");
const { SOFT, settleTransitions, untilSettled } = await import("./harness.mjs");
// Shown grid cards are exactly (or only) the expected ids: the filter has finished repacking the grid.
const gridShows = (page, ids, exact) => page.waitForFunction(([wanted, all]) => {
  const shown = [...document.querySelectorAll(".masonry-grid [data-masonry-card]")].map((node) => /** @type {HTMLElement} */ (node).dataset.masonryCard);
  return shown.length && shown.every((id) => wanted.includes(id)) && (!all || shown.length === wanted.length);
}, [[...ids], exact]);
// The element's box holds still for 5 frames in a row (an entrance that moves it has finished).
const boxStill = (page, selector) => page.waitForFunction((sel) => {
  const state = /** @type {any} */ (window).__ttBox ||= {};
  const box = JSON.stringify(document.querySelector(sel)?.getBoundingClientRect());
  const entry = state[sel] ||= { last: "", still: 0 };
  entry.still = box && box === entry.last ? entry.still + 1 : 0;
  entry.last = box;
  return entry.still >= 5;
}, selector, { polling: "raf" });
const browser = await chromium.launch({ headless: true, executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH || undefined });
const product = "signage/raised-letters";
const productPath = "/advertising-products/bang-hieu-quang-cao/chu-noi/";

const railState = (page) => page.evaluate(() => ({
  current: [...document.querySelectorAll('[aria-current="true"][data-masonry-filter], [aria-current="true"][data-masonry-product]')]
    .map((node) => node.dataset.masonryFilter || node.dataset.masonryProduct),
  chips: [...document.querySelectorAll("[data-masonry-chips]:not([hidden])")].map((node) => node.dataset.masonryChips),
  path: location.pathname,
  cards: [...document.querySelectorAll("[data-masonry-card]")].length,
}));

try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.goto(`${baseUrl}/advertising-products/`, { waitUntil: "networkidle" });
  await page.waitForSelector("[data-masonry-card]");
  const html = await (await page.request.get(`${baseUrl}/advertising-products/`)).text();
  assert.match(html, new RegExp(`href="${productPath}"[^>]*data-masonry-product="${product}"`), "static HTML already contains the product link");
  assert.deepEqual((await railState(page)).chips, [], "Tất cả has no chip row");

  // The rail enters the screen via GSAP (slides up); hover after it settles.
  await page.waitForFunction(() => !document.querySelector('[data-masonry-filter="signage"]').style.transform
    && getComputedStyle(document.querySelector('[data-masonry-filter="signage"]')).opacity === "1");
  await page.hover('[data-masonry-filter="signage"]');
  // Owner baselines (underline transform and px height, entrance animations, chip row px edge, text-decoration) run only in
  // the soft gate (TT_SOFT=1).
  // Desktop hover: the ::after underline runs in like the header nav (taxonomy R3); other items still retract to 0.
  const underline = (selector) => page.evaluate((s) => {
    const after = getComputedStyle(document.querySelector(s), "::after");
    return { transform: after.transform, height: after.height };
  }, selector);
  if (SOFT) {
    await settleTransitions(page);
    assert.deepEqual(await underline('[data-masonry-filter="signage"]'), { transform: "matrix(1, 0, 0, 1, 0, 0)", height: "3px" }, "cluster hover: full 3px underline");
    assert.equal((await underline('[data-masonry-filter="printing-decals"]')).transform, "matrix(0, 0, 0, 1, 0, 0)", "non-hovered cluster: underline retracts to 0");
  }
  const documents = [];
  page.on("request", (request) => { if (request.resourceType() === "document") documents.push(request.url()); });
  await page.locator('[data-masonry-filter="signage"]').click();
  await page.waitForFunction(() => location.pathname === "/advertising-products/bang-hieu-quang-cao/");
  // Click a cluster: the just-shown chip row runs its entrance (opacity 0 before entering); the kicker stays still (taxonomy R3, owner 2026-11-08).
  const entrance = () => page.evaluate(() => ({
    // The build ties the last two words with a no-break space (hero-typography R7).
    kickerText: document.querySelector("[data-motion-hero-kicker]").textContent.replaceAll("\u00a0", " ").trim(),
    kicker: document.querySelector("[data-motion-hero-kicker]").getAnimations().filter((a) => !(a instanceof CSSTransition)).length,
    chips: [...document.querySelectorAll(".rail-chips:not([hidden]) .rail-chip")].map((chip) => chip.getAnimations().filter((a) => !(a instanceof CSSTransition)).length),
  }));
  const clusterEntrance = await entrance();
  assert.equal(clusterEntrance.kickerText, "Sản phẩm tiêu biểu", "kicker unchanged when filtering a cluster");
  if (SOFT) {
    assert.equal(clusterEntrance.kicker, 0, "kicker runs no entrance because its text does not change");
    assert.ok(clusterEntrance.chips.length > 1 && clusterEntrance.chips.every((count) => count === 1), "each chip of the just-shown cluster has an entrance");
  }
  const chip = `.rail-chips:not([hidden]) [data-masonry-product="${product}"]`;
  // The cluster's chip entrance ends before the chip is used, so the check below sees only animations the switch starts.
  await untilSettled(page, ".rail-chips:not([hidden])");
  await page.hover(chip);
  if (SOFT) {
    await settleTransitions(page);
    assert.deepEqual(await underline(`${chip} > span`), { transform: "matrix(1, 0, 0, 1, 0, 0)", height: "2px" }, "chip hover: full 2px underline");
  }
  await page.locator(chip).click();
  await page.waitForFunction((target) => location.pathname === target, productPath);
  if (SOFT) assert.equal((await entrance()).chips.reduce((a, b) => a + b, 0) <= clusterEntrance.chips.length, true, "switching product within the cluster does not rerun the chip entrance");
  const productIds = new Set(ADVERTISING_CARDS.filter((card) => card.productIds?.includes(product)).map((card) => card.id));
  await gridShows(page, productIds, false);
  const afterChip = await railState(page);
  assert.deepEqual(documents, [], "changing filter loads no document");
  assert.deepEqual(afterChip.current, ["signage", product], "cluster and chip both marked");
  assert.deepEqual(afterChip.chips, ["signage"], "chip row of the selected cluster is shown");
  const shown = await page.evaluate(() => [...document.querySelectorAll(".masonry-grid [data-masonry-card]")].map((node) => node.dataset.masonryCard));
  assert.ok(shown.length && shown.every((id) => productIds.has(id)), "masonry has only cards of the product");
  // From 1025px the search bar sits where the rail was, the rail and chips one step lower; no "Cuộn xuống" (owner 2026-11-18).
  const stack = await page.evaluate(() => {
    const box = (selector) => document.querySelector(selector).getBoundingClientRect();
    return { search: box("[data-search-dock-top]").bottom, railTop: box(".project-filters").top, rail: box(".project-filters").bottom,
      chipsTop: box(".rail-chips:not([hidden])").top, chipsBottom: box(".rail-chips:not([hidden])").bottom, hero: box(".detail-index-hero").bottom,
      cue: document.querySelectorAll(".scroll-cue").length };
  });
  assert.equal(stack.cue, 0, "no Cuộn xuống on a masonry page");
  assert.ok(stack.search <= stack.railTop && stack.rail <= stack.chipsTop && stack.chipsBottom < stack.hero, `search, rail, chips do not overlap: ${JSON.stringify(stack)}`);

  // Vertical anchoring (owner 2026-10-17): a one-row cluster and a multi-row cluster have their first chip row at the same position.
  const firstRowTop = async (cluster) => {
    await page.locator(`[data-masonry-filter="${cluster}"]`).click();
    await page.waitForFunction((c) => !document.querySelector(`[data-masonry-chips="${c}"]`).hidden
      // Wait for the whole staggered entrance: every chip and its label without animations and fully opaque.
      && [...document.querySelectorAll(`[data-masonry-chips="${c}"] .rail-chip`)].every((chip) => !chip.getAnimations({ subtree: true }).length
        && [chip, ...chip.children].every((node) => getComputedStyle(node).opacity === "1")), cluster);
    // The staggered entrance may start a moment after the click (each chip waits at +20px): wait until every chip sits at its layout spot.
    await page.waitForFunction((c) => {
      const box = document.querySelector(`[data-masonry-chips="${c}"]`);
      const top = box.getBoundingClientRect().top;
      return [...box.querySelectorAll(".rail-chip")].every((chip) => Math.abs(chip.getBoundingClientRect().top - top - chip.offsetTop) < 0.5);
    }, cluster, { timeout: 8000 });
    return page.evaluate((c) => {
      const chips = [...document.querySelectorAll(`[data-masonry-chips="${c}"] .rail-chip`)].map((chip) => chip.getBoundingClientRect());
      // Rows by chip height: a chip still settling sub-pixel does not count as a new row.
      const top = Math.min(...chips.map((r) => r.top));
      return { top: Math.round(top), rows: new Set(chips.map((r) => Math.round((r.top - top) / r.height))).size,
        scroll: window.TruongThinhMotion.getLogicalScroll() };
    }, cluster);
  };
  const oneRow = await firstRowTop("signage");
  const manyRows = await firstRowTop("office-signs");
  assert.equal(oneRow.rows, 1, "Signage has one chip row");
  // Rail and chips stay one line at every size (owner 2026-11-23): a long row starts at the grid edge, fades and scrolls across.
  assert.equal(manyRows.rows, 1, `Office signs keeps one chip row: ${JSON.stringify(manyRows)}`);
  if (SOFT) assert.equal(manyRows.top, oneRow.top, `first chip row vertically fixed: ${JSON.stringify({ oneRow, manyRows })}`);

  await page.locator('[data-masonry-filter="signage"]').click();
  await page.waitForFunction(() => location.pathname === "/advertising-products/bang-hieu-quang-cao/");
  await page.locator('.rail-chips:not([hidden]) [data-masonry-product="signage/light-boxes"]').click();
  await page.waitForFunction(() => location.pathname === "/advertising-products/bang-hieu-quang-cao/hop-den/");
  // Every product with a chip has its own page (taxonomy R5), so the chip navigates to the product page; the kicker still stays put.
  const menus = "printing-decals/menus";
  const menuUrl = "/advertising-products/in-an-decal/menu/";
  const menuIds = new Set(ADVERTISING_CARDS.filter((card) => card.productIds?.includes(menus)).map((card) => card.id));
  await page.locator('[data-masonry-filter="printing-decals"]').click();
  await page.waitForFunction(() => location.pathname === "/advertising-products/in-an-decal/");
  await page.locator(`.rail-chips:not([hidden]) [data-masonry-product="${menus}"]`).click();
  await page.waitForFunction((target) => location.pathname === target, menuUrl);
  await gridShows(page, menuIds, true);
  const menuShown = await page.evaluate(() => [...document.querySelectorAll(".masonry-grid [data-masonry-card]")].map((node) => node.dataset.masonryCard));
  assert.ok(menuIds.size >= 10, "Menu has all 10 cards");
  assert.deepEqual(menuShown.sort(), [...menuIds].sort(), "masonry has only Menu cards");
  assert.deepEqual((await railState(page)).current, ["printing-decals", menus]);
  assert.equal((await page.locator("[data-motion-hero-kicker]").textContent()).replaceAll("\u00a0", " ").trim(), "Sản phẩm tiêu biểu", "kicker unchanged when filtering a product");
  await page.locator('[data-masonry-filter="all"]').click();
  await page.waitForFunction(() => location.pathname === "/advertising-products/");
  assert.deepEqual((await railState(page)).chips, [], "chip row hidden when returning to Tất cả");

  // Filtered and scrolled down: clicking "Sản phẩm quảng cáo" on the navbar returns to "Tất cả" and to the page top.
  await page.locator('[data-masonry-filter="office-signs"]').click();
  await page.waitForFunction(() => location.pathname === "/advertising-products/bien-van-phong/");
  await page.evaluate(() => window.TruongThinhMotion.setLogicalScroll(400));
  await page.waitForFunction(() => window.TruongThinhMotion.getLogicalScroll() > 300);
  // The PC header has left with the page (site-shell R3): the mouse at the top edge calls it back.
  await page.mouse.move(0, 0);
  await page.locator('[data-site-header] .desktop-nav a[href="/advertising-products/"]').click();
  await page.waitForFunction(() => location.pathname === "/advertising-products/"
    && window.TruongThinhMotion.getLogicalScroll() < 1);
  assert.deepEqual((await railState(page)).current, ["all"], "navbar resets the filter to Tất cả");
  assert.deepEqual(documents, [], "chip, Tất cả and navbar load no document");
  // Load a product page directly: the filter is preset, canonical is that page itself.
  await page.goto(`${baseUrl}${menuUrl}`, { waitUntil: "networkidle" });
  await page.waitForSelector("[data-masonry-card]");
  assert.equal(await page.evaluate(() => location.pathname), menuUrl);
  // Canonical is absolute on the live domain since the SEO audit (57d259cf).
  assert.equal(await page.locator('link[rel="canonical"]').getAttribute("href"), `https://truongthinhads.vn${menuUrl}`);
  assert.deepEqual((await railState(page)).current, ["printing-decals", menus]);
  // A lost product page URL (dropped below the R5 threshold) returns the cluster 404 and then redirects to the cluster page.
  const gone = await page.goto(`${baseUrl}/advertising-products/in-an-decal/da-go/?utm=a`);
  assert.equal(gone.status(), 404);
  await page.waitForURL(`${baseUrl}/advertising-products/in-an-decal/?utm=a`);
  await page.close();

  // Reduced motion: kicker and chips go straight to the final state, no animation.
  const calm = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
  await calm.goto(`${baseUrl}/advertising-products/`, { waitUntil: "networkidle" });
  await calm.waitForSelector("[data-masonry-card]");
  await calm.locator('[data-masonry-filter="signage"]').click();
  await calm.waitForFunction(() => location.pathname === "/advertising-products/bang-hieu-quang-cao/");
  assert.equal(await calm.evaluate(() => [
    ...document.querySelectorAll("[data-motion-hero-kicker], .rail-chips:not([hidden]) .rail-chip"),
  ].flatMap((node) => node.getAnimations()).filter((animation) => !(animation instanceof CSSTransition)).length), 0, "reduced motion has no entrance");
  await calm.close();

  // 1024px: the Displays chip row is wider than the screen (owner 2026-11-23).
  const narrow = await browser.newPage({ viewport: { width: 1024, height: 768 } });
  await narrow.goto(`${baseUrl}/advertising-products/standee-ke-trung-bay/`, { waitUntil: "networkidle" });
  await narrow.waitForSelector("[data-masonry-card]");
  await untilSettled(narrow, ".rail-chips:not([hidden])");
  await boxStill(narrow, ".rail-chips:not([hidden])");
  const longRow = narrow.locator(".rail-chips:not([hidden])");
  const edge = await longRow.evaluate((row) => ({
    chip: row.querySelector(".rail-chip").getBoundingClientRect().left,
    grid: document.querySelector("[data-project-grid]").getBoundingClientRect().left,
    overflow: row.scrollWidth > row.clientWidth,
    fade: [row.hasAttribute("data-fade-start"), row.hasAttribute("data-fade-end")],
  }));
  assert.ok(edge.overflow, `long chip row overflows and scrolls: ${JSON.stringify(edge)}`);
  if (SOFT) assert.ok(edge.overflow && Math.abs(edge.chip - edge.grid) <= 1, `long chip row starts at the grid edge: ${JSON.stringify(edge)}`);
  assert.deepEqual(edge.fade, [false, true], "only the end fades before scrolling");
  const box = await longRow.boundingBox();
  // Cards mount under the page-load veil: until it lifts the wheel lands on the veil and moves nothing (row 0, page 0).
  await narrow.waitForFunction(([x, y]) => document.elementFromPoint(x, y)?.closest(".rail-chips"), [box.x + box.width / 2, box.y + box.height / 2]);
  await narrow.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  const pageBefore = await narrow.evaluate(() => window.TruongThinhMotion.getLogicalScroll());
  await narrow.mouse.wheel(0, 200);
  await narrow.waitForFunction(() => document.querySelector(".rail-chips:not([hidden])").scrollLeft > 0).catch(() => {});
  const wheeled = await narrow.evaluate(() => ({ row: document.querySelector(".rail-chips:not([hidden])").scrollLeft,
    page: window.TruongThinhMotion.getLogicalScroll() }));
  assert.ok(wheeled.row > 0 && Math.abs(wheeled.page - pageBefore) < 1, `the wheel scrolls the chip row, not the page: ${JSON.stringify(wheeled)}`);
  // A mouse drag scrolls back and does not open the chip under the pointer.
  const path = await narrow.evaluate(() => location.pathname);
  await narrow.mouse.down();
  await narrow.mouse.move(box.x + box.width / 2 + 150, box.y + box.height / 2, { steps: 6 });
  await narrow.mouse.up();
  await narrow.waitForFunction(() => document.querySelector(".rail-chips:not([hidden])").scrollLeft === 0).catch(() => {});
  assert.deepEqual(await narrow.evaluate(() => [document.querySelector(".rail-chips:not([hidden])").scrollLeft, location.pathname]), [0, path],
    "dragging scrolls the row back without following a chip");
  await narrow.close();

  const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await phone.goto(`${baseUrl}/advertising-products/`, { waitUntil: "networkidle" });
  await phone.waitForSelector("[data-masonry-card]");
  await phone.locator('[data-masonry-filter="office-signs"]').scrollIntoViewIfNeeded();
  await phone.locator('[data-masonry-filter="office-signs"]').tap();
  await phone.waitForFunction(() => location.pathname === "/advertising-products/bien-van-phong/");
  const chips = phone.locator('[data-masonry-chips="office-signs"]');
  assert.equal(await chips.evaluate((node) => getComputedStyle(node).overflowX), "auto", "chip row scrolls horizontally");
  await chips.locator('[data-masonry-product="office-signs/room-signs"]').tap();
  await phone.waitForFunction(() => location.pathname === "/advertising-products/bien-van-phong/bien-phong-ban/");
  const phoneState = await railState(phone);
  assert.deepEqual(phoneState.current, ["office-signs", "office-signs/room-signs"]);
  const inView = await chips.evaluate((node) => {
    const chip = node.querySelector('[aria-current="true"]').getBoundingClientRect();
    return chip.left >= 0 && chip.right <= innerWidth;
  });
  assert.ok(inView, "selected chip is within the frame");
  // Touch devices keep text-decoration, with no running ::after underline (taxonomy R3).
  const phoneUnderline = await phone.evaluate(() => {
    const cluster = document.querySelector('[data-masonry-filter="office-signs"]');
    return { line: getComputedStyle(cluster).textDecorationLine, after: getComputedStyle(cluster, "::after").content };
  });
  if (SOFT) assert.deepEqual(phoneUnderline, { line: "underline", after: "none" }, "phone: selected cluster underlined via text-decoration");
  await phone.close();

  // Card #1881: an in-place URL change (card, Back, filter, Forward) leaves the head of that URL's own page, so the phone's Share
  // button sends the page on screen. The built HTML of the same URL is the expected value.
  const headMatchesUrl = async (page, label) => {
    const [shown, built] = await page.evaluate(async () => {
      const headOf = (doc) => [
        doc.title,
        ...[...doc.querySelectorAll('meta[property="og:title"], meta[property="og:url"]')].map((node) => node.getAttribute("content")),
        ...[...doc.querySelectorAll('link[rel="canonical"], link[rel="alternate"][hreflang]')].map((node) => `${node.hreflang} ${node.getAttribute("href")}`),
      ];
      const html = await (await fetch(location.pathname)).text();
      return [headOf(document), headOf(new DOMParser().parseFromString(html, "text/html"))];
    });
    assert.ok(built.length >= 7, `${label}: the built page has title, og and link tags: ${built}`);
    assert.deepEqual(shown, built, `${label}: head differs from the page's own HTML`);
  };
  for (const prefix of ["", "/en"]) {
    const sharing = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: "reduce" });
    const root = `${prefix}/advertising-products/`;
    await sharing.goto(`${baseUrl}${root}`, { waitUntil: "networkidle" });
    await sharing.waitForSelector("[data-masonry-card]");
    await sharing.locator("[data-masonry-card] .card-interactive").first().tap();
    await sharing.waitForFunction((path) => location.pathname.startsWith(`${path}p/`) && document.body.classList.contains("is-detail"), root);
    await headMatchesUrl(sharing, `${root} card`);
    await sharing.goBack();
    await sharing.waitForFunction((path) => location.pathname === path && !document.body.classList.contains("is-detail"), root);
    await headMatchesUrl(sharing, `${root} Back`);
    await sharing.goForward();
    await sharing.waitForFunction((path) => location.pathname.startsWith(`${path}p/`) && document.body.classList.contains("is-detail"), root);
    await headMatchesUrl(sharing, `${root} Forward`);
    await sharing.goBack();
    await sharing.waitForFunction(() => !document.body.classList.contains("is-detail"));
    await sharing.locator('[data-masonry-filter="office-signs"]').tap();
    await sharing.waitForFunction((path) => location.pathname !== path, root);
    await headMatchesUrl(sharing, `${root} filter`);

    await sharing.goto(`${baseUrl}${prefix}/projects/`, { waitUntil: "networkidle" });
    await sharing.waitForSelector("[data-masonry-card]");
    await sharing.locator('[data-masonry-filter]:not([data-masonry-filter="all"])').first().tap();
    await sharing.waitForFunction((path) => location.pathname !== path, `${prefix}/projects/`);
    await headMatchesUrl(sharing, `${prefix}/projects/ filter`);
    await sharing.close();
  }

  // Owner 2026-12-27 (card #1883): every filter takes a tap over the 24px height of WCAG 2.2, though its word is lower than that.
  const finger = await browser.newPage({ viewport: { width: 384, height: 724 }, isMobile: true, hasTouch: true, reducedMotion: "reduce" });
  for (const [path, target] of [
    ["/advertising-products/bien-van-phong/", "[data-masonry-filter]"],
    ["/advertising-products/bien-van-phong/", ".rail-chips:not([hidden]) .rail-chip"],
    ["/projects/", "[data-masonry-filter]"],
    ["/news/", "a.blk-news-filter__chip"],
  ]) {
    await finger.goto(`${baseUrl}${path}`, { waitUntil: "networkidle" });
    await finger.waitForFunction(() => !document.documentElement.classList.contains("route-enter"));
    const missed = await finger.evaluate((selector) => [...document.querySelectorAll(selector)].filter((item) => item.getClientRects().length).filter((item) => {
      item.scrollIntoView({ block: "center", inline: "center", behavior: "instant" });
      const { left, top, width, height } = item.getBoundingClientRect();
      return [-11.5, 11.5].some((dy) => document.elementFromPoint(left + width / 2, top + height / 2 + dy)?.closest(selector) !== item);
    }).map((item) => item.textContent.trim()), target);
    assert.deepEqual(missed, [], `${path} ${target}: a tap at the edge of 24px misses`);
  }
  await finger.close();
  console.log("advertising rail two-tier: ok");
} finally {
  await browser.close();
}
