// On-page search bar of the advertising pages (advertising-search R6 to R10, search-bar R1 to R5, text and one image). /api/search is mocked with fixed scores.
// Run: pnpm dev, then BASE_URL=http://127.0.0.1:8787 node --test tests/site/advertising-search.e2e.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { ADVERTISING_CARDS } from "../../src/site/advertising-products/catalog.mjs";
import { COPY } from "../../src/site/search/bar.mjs";
import { matchesFilter } from "../../src/site/masonry/layout.mjs";
// Owner-approved look, place geometry, timing and motion assert only under SOFT (card #1672); MOTION stays because the R7 place
// changes and the R9 glide run as timed motion (owner 2026-11-23) and the bar's place follows the smooth scroller.
import { BASE_URL, SOFT, SWEEP_WIDTHS, launchBrowser, mouseDrag, openPage, quietFor, scrollByDistance, touchSwipe, viewportAt, MOTION } from "./harness.mjs";

const PAGE = `${BASE_URL}/advertising-products/`;
const WIDE = { width: 1440, height: 900 };
const PHONE = { width: 384, height: 724, isMobile: true, hasTouch: true };
const VECTOR_IDS = ["kiosk-posm-01", "kiosk-posm-02", "kiosk-posm-03"];

// The Worker answer after `delay` ms: every listed id scores `score` (1 passes the threshold, 0.75 is a near match), nothing else.
const mockApi = (page, { delay = 0, ids = VECTOR_IDS, status = 200, score = 1 } = {}) => page.route("**/api/search", async (route) => {
  await new Promise((resolve) => setTimeout(resolve, delay));
  const body = status === 200
    ? { status: "ok", inputs: [{ kind: "text", scores: ids.map((id) => [id, score, score]) }] }
    : { status: "unavailable" };
  await route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) }).catch(() => {});
});

const open = async (browser, viewport = WIDE, url = PAGE, api = { status: 503 }) => {
  const { context, page } = await openPage(browser, viewport, MOTION);
  await mockApi(page, api);
  await page.goto(url, { waitUntil: "load" });
  await page.waitForSelector(".search-bar", { timeout: 20000 });
  // The page is ready once the entry veil lifts: until then it covers the bar in the top slot.
  await page.waitForFunction(() => !document.documentElement.classList.contains("route-enter") && !document.body.classList.contains("is-transitioning"), null, { timeout: 20000 });
  return { context, page };
};
// Before a click: the bar is not sliding or morphing and has not moved between two frames.
const barStill = (page) => page.waitForFunction(() => new Promise((resolve) => {
  const bar = document.querySelector(".search-bar");
  const top = bar.getBoundingClientRect().top;
  requestAnimationFrame(() => requestAnimationFrame(() => resolve(!bar.getAnimations({ subtree: true }).length && bar.getBoundingClientRect().top === top)));
}), null, { timeout: 6000 });
const search = async (page, text) => {
  await page.fill(".search-bar input", text);
  await page.press(".search-bar input", "Enter");
};
// A search glides the page to the grid top (search-bar R9), past the hero rail: back to the top first, once the glide has ended.
const backToTop = async (page) => {
  await page.waitForTimeout(800);
  await page.evaluate(() => window.TruongThinhMotion?.setLogicalScroll(0) || scrollTo({ top: 0, behavior: "instant" }));
  await page.waitForTimeout(400);
};
const liveText = (page) => page.locator("[data-search-live]").textContent();
const announced = (page, pattern, timeout = 5000) => page.waitForFunction((source) => new RegExp(source, "i").test(document.querySelector("[data-search-live]")?.textContent || ""), pattern.source, { timeout });
// "top" (over the hero rail), "cta" (under the CTA heading) or "float".
const placeOf = (page) => page.evaluate(() => {
  const bar = document.querySelector(".search-bar");
  const place = bar.closest("[data-search-dock-top]") ? "top" : bar.closest("[data-search-dock]") ? "cta" : "float";
  return place === (bar.dataset.dock ?? "float") ? place : `mismatch ${place}/${bar.dataset.dock}`;
});
const isDocked = async (page) => (await placeOf(page)) === "cta";
// End/Home like a visitor; repeated because the smooth scroller may still be starting after the bar mounts.
const pressUntil = async (page, key, place) => {
  for (let i = 0; i < 10 && (await placeOf(page)) !== place; i++) {
    await page.keyboard.press(key);
    await page.waitForTimeout(800);
  }
  assert.equal(await placeOf(page), place, `${key}: ${place}`);
};
const clickUntil = async (page, selector, arrived) => {
  for (let i = 0; i < 5; i++) {
    await page.click(selector);
    if (await page.waitForFunction(arrived, null, { timeout: 3000 }).then(() => true, () => false)) return;
  }
  assert.fail(`${selector} did not navigate`);
};
const scrollToSlot = (page) => pressUntil(page, "End", "cta");
const scrollToTop = (page) => pressUntil(page, "Home", "top");
// Half a screen past the hero, where the bar floats.
const scrollToGrid = async (page) => {
  await page.evaluate(() => window.TruongThinhMotion?.setLogicalScroll(innerHeight * 1.5) || scrollTo({ top: innerHeight * 1.5, behavior: "instant" }));
  await page.waitForFunction(() => !document.querySelector(".search-bar").dataset.dock, null, { timeout: 5000 });
};

test("R6: slow Worker shows keyword results at 0.8 s; late vector results replace them untouched, or are offered after a scroll", async () => {
  const browser = await launchBrowser();
  try {
    const { context, page } = await open(browser, WIDE, PAGE, { delay: 2000 });
    const count = () => page.evaluate(() => Number(/\d+/.exec(document.querySelector("[data-search-live]").textContent)?.[0]));
    const start = Date.now();
    await search(page, "hộp đèn");
    await announced(page, /kết quả/, 2000);
    const shownAt = Date.now() - start;
    if (SOFT) assert(shownAt >= 700 && shownAt < 1800, `keyword results at ${shownAt} ms`);
    const keywordCount = await count();
    // Untouched: the vector answer (keyword cards plus the 3 mocked ids) takes the grid, no offer button.
    await page.waitForFunction((before) => Number(/\d+/.exec(document.querySelector("[data-search-live]").textContent)?.[0]) > before, keywordCount, { timeout: 4000 });
    assert.equal(await page.locator("[data-masonry-offer]").count(), 0);
    // Scrolled after the keyword results: the late answer waits behind the offer button.
    await search(page, "chữ nổi");
    await announced(page, /kết quả cho “chữ nổi”/, 2000);
    await page.mouse.wheel(0, 200);
    await page.waitForSelector("[data-masonry-offer]", { timeout: 4000 });
    await context.close();
  } finally {
    await browser.close();
  }
});

test("R6, R9: no keyword match keeps the grid pending until the Worker answers empty, then says so in a short line", async () => {
  const browser = await launchBrowser();
  try {
    const { context, page } = await open(browser, WIDE, PAGE, { delay: 2000, ids: [] });
    await search(page, "xyzzy qwerty");
    await page.waitForTimeout(1500);
    assert(await page.locator("[data-masonry-pending]").count(), "still pending at 1.5 s");
    await page.waitForFunction(() => !document.querySelector("[data-masonry-pending]"), null, { timeout: 4000 });
    assert.match(await liveText(page), /chưa thấy/i);
    assert.match(await page.locator(".search-bar [data-search-note]").textContent(), new RegExp(COPY.vi.empty, "i"), "short notice above the input");
    assert(await page.locator(".search-bar [data-search-note]").isVisible());
    assert.equal(await page.inputValue(".search-bar input"), "xyzzy qwerty", "the typed text stays");
    // The line stays with the words it is about, and goes once they change.
    await quietFor(page, 4500);
    assert(await page.locator(".search-bar [data-search-note]").isVisible(), "still says so after 4.5 s");
    await page.type(".search-bar input", "x");
    await page.waitForFunction(() => document.querySelector(".search-bar [data-search-note]").hidden, null, { timeout: 3000 });
    await context.close();
  } finally {
    await browser.close();
  }
});

test("R9: results show on the grid only, with nothing above the bar", async () => {
  const browser = await launchBrowser();
  try {
    // keywordMin 0.6: the keyword fallback needs a whole catalog phrase, so the query is a product name.
    const { context, page } = await open(browser, WIDE, PAGE, { status: 503 });
    await search(page, "hộp đèn");
    await announced(page, /kết quả/);
    assert.equal(await page.locator(".search-host > :not(.search-bar):not([data-search-file])").count(), 0, "host holds only the bar");
    await context.close();
  } finally {
    await browser.close();
  }
});

for (const viewport of [WIDE, PHONE]) {
  test(`R7 at ${viewport.width}px: the bar sits over the rail on the first screen, floats over the grid, docks under the CTA heading and goes back`, async () => {
    const browser = await launchBrowser();
    try {
      const { context, page } = await open(browser, viewport);
      assert.equal(await placeOf(page), "top", "over the rail on the first screen");
      const hero = await page.evaluate(() => {
        const bar = document.querySelector(".search-bar__shell").getBoundingClientRect();
        const rail = document.querySelector(".project-filters").getBoundingClientRect();
        return { aboveRail: bar.bottom <= rail.top + 1, cue: document.querySelectorAll("[data-scroll-cue]").length, talk: document.querySelectorAll(".search-bar a").length };
      });
      assert.deepEqual(hero, { aboveRail: true, cue: 0, talk: 0 });
      await scrollToGrid(page);
      await scrollToSlot(page);
      // The smooth scroller eases for about 2 s: wait until the slide and morph end and the shell rests in the slot.
      await page.waitForFunction(() => {
        const bar = document.querySelector("[data-search-dock] .search-bar");
        if (!bar || bar.getAnimations({ subtree: true }).length) return false;
        const slot = document.querySelector("[data-search-dock]").getBoundingClientRect();
        return Math.round(bar.querySelector(".search-bar__shell").getBoundingClientRect().top) === Math.round(slot.top);
      }, null, { timeout: 6000 });
      const docked = await page.evaluate(() => {
        const slot = document.querySelector("[data-search-dock]").getBoundingClientRect();
        const bar = document.querySelector("[data-search-dock] .search-bar__shell").getBoundingClientRect();
        const heading = document.querySelector("#cta-title").getBoundingClientRect();
        const legacy = document.querySelector(".detail-cta .legacy-link");
        const input = document.querySelector("[data-search-dock] input");
        return {
          talk: document.querySelectorAll(".search-bar a").length,
          inSlot: Math.round(bar.top) === Math.round(slot.top) && Math.round(bar.bottom) <= Math.round(slot.bottom),
          belowHeading: slot.top >= heading.bottom - 1,
          font: getComputedStyle(input).fontSize,
          legacy: getComputedStyle(legacy).display !== "none" && legacy.getBoundingClientRect().top > bar.bottom,
        };
      });
      // search-bar R4: the CTA link shows under the bar, no link inside the bar.
      if (SOFT) assert.deepEqual(docked, { talk: 0, inSlot: true, belowHeading: true, font: "16px", legacy: true });
      assert.deepEqual([docked.talk, docked.inSlot, docked.belowHeading, docked.legacy], [0, true, true, true], "docked in the slot under the CTA heading, no link inside the bar, the CTA link under it");
      await page.fill(".search-bar input", "chữ nổi");
      assert.equal(await page.inputValue(".search-bar input"), "chữ nổi", "typeable when docked");
      await page.locator(".search-bar input").blur();
      await scrollToTop(page);
      await scrollToGrid(page);
      await context.close();
    } finally {
      await browser.close();
    }
  });
}

for (const viewport of [WIDE, PHONE]) {
  test(`R7 at ${viewport.width}px: a search from the docked bar works, and the docked bar is the same white block without shadow`, async () => {
    const browser = await launchBrowser();
    try {
      const { context, page } = await open(browser, viewport, PAGE, { ids: [] });
      await scrollToSlot(page);
      await page.waitForFunction(() => !document.querySelector(".search-bar").getAnimations({ subtree: true }).length, null, { timeout: 8000 }).catch(() => {});
      if (SOFT) {
        const look = await page.evaluate(() => {
          const shell = getComputedStyle(document.querySelector("[data-search-dock] .search-bar__shell"));
          return { ground: shell.backgroundColor, border: `${shell.borderTopWidth} ${shell.borderTopColor}`, shadow: shell.boxShadow.startsWith("rgba(0, 0, 0, 0) 0px 0px 0px") || shell.boxShadow === "none" };
        });
        assert.deepEqual(look, { ground: "rgb(255, 255, 255)", border: "1px rgb(32, 33, 32)", shadow: true }, "search-bar R1: white block, no shadow");
      }
      await search(page, "xqzw vbnk");
      await announced(page, /chưa thấy/);
      assert(await isDocked(page), "still docked");
      await context.close();
    } finally {
      await browser.close();
    }
  });
}

// A JPEG drawn in the page, with an APP1 (EXIF) block carrying a fake GPS marker spliced in after SOI.
const makeJpeg = async (page, hue) => {
  const base64 = await page.evaluate((h) => {
    const canvas = Object.assign(document.createElement("canvas"), { width: 1200, height: 900 });
    const context = canvas.getContext("2d");
    context.fillStyle = `hsl(${h} 60% 50%)`;
    context.fillRect(0, 0, 1200, 900);
    context.fillStyle = "#fff";
    context.fillRect(100 + h, 100, 300, 200);
    return canvas.toDataURL("image/jpeg", 0.9).split(",")[1];
  }, hue);
  const jpeg = Buffer.from(base64, "base64");
  const payload = Buffer.from("Exif\0\0GPSLatitude 10.2", "binary");
  const app1 = Buffer.concat([Buffer.from([0xff, 0xe1, 0, payload.length + 2]), payload]);
  return { name: `photo-${hue}.jpg`, mimeType: "image/jpeg", buffer: Buffer.concat([jpeg.subarray(0, 2), app1, jpeg.subarray(2)]) };
};
const thumbSrc = (page) => page.evaluate(() => {
  const thumb = document.querySelector(".search-bar [data-search-thumb]");
  return thumb.hidden ? null : thumb.querySelector("img").src;
});
const noteText = (page) => page.evaluate(() => document.querySelector(".search-bar [data-search-note]").textContent);

test("R8, R4: one image by the button, replaced by the next, without EXIF in the request; SVG and video are turned away", async () => {
  const browser = await launchBrowser();
  try {
    // The delay leaves time to measure the bar before the results move it.
    const { context, page } = await open(browser, WIDE, PAGE, { delay: 800, ids: VECTOR_IDS });
    const bodies = [];
    page.on("request", (request) => request.url().endsWith("/api/search") && bodies.push(request.postDataJSON()));
    const height = () => page.evaluate(() => document.querySelector(".search-bar__shell").getBoundingClientRect().height);
    const before = await height();
    await page.setInputFiles("[data-search-file]", await makeJpeg(page, 10));
    await page.waitForFunction(() => !document.querySelector(".search-bar [data-search-thumb]").hidden);
    const first = await thumbSrc(page);
    // search-bar R3: the thumbnail takes the image button's place and the block keeps its height.
    assert.equal(await page.locator(".search-bar [data-search-image]").isVisible(), false);
    assert.equal(await height(), before, "the bar does not grow");
    // A new image searches at once, without the search button (search-bar R9).
    await announced(page, /kết quả/);
    assert.equal(bodies.length, 1, "the first image searched by itself");
    await page.evaluate(() => { document.querySelector("[data-search-file]").multiple = true; });
    await page.setInputFiles("[data-search-file]", await Promise.all([210, 260].map((h) => makeJpeg(page, h))));
    await page.waitForFunction((old) => document.querySelector(".search-bar [data-search-thumb] img").src !== old, first);
    assert.equal(await page.locator(".search-bar [data-search-thumb] img").count(), 1, "still one image");
    await page.waitForFunction(() => !document.querySelector("[data-masonry-pending]"));
    await announced(page, /kết quả/);
    assert.equal(bodies.length, 2, "the image that replaces it searches again by itself");
    const sent = bodies.at(-1);
    assert.notEqual(sent.images[0], bodies[0].images[0], "with the new image");
    assert.equal(sent.images.length, 1);
    assert.equal(sent.text, undefined, "no text sent when the input is empty");
    const bytes = Buffer.from(sent.images[0], "base64");
    assert.equal(bytes.subarray(0, 3).toString("hex"), "ffd8ff", "JPEG");
    assert.equal(bytes.includes(Buffer.from("GPSLatitude")), false, "no GPS");
    assert.equal(bytes.includes(Buffer.from([0xff, 0xe1])), false, "no APP1 block");
    assert(bytes.length <= 300 * 1024, "at most 300 KB");

    // With text, removing the image after results searches again after reSearchMs, text only; focus goes to the image button.
    await page.fill(".search-bar input", "hộp đèn");
    await page.press(".search-bar input", "Enter");
    await announced(page, /kết quả cho “hộp đèn”/);
    const count = bodies.length;
    await barStill(page);
    await page.click(".search-bar [data-search-remove]");
    await page.waitForTimeout(900);
    assert.equal(bodies.length, count + 1, "searched again");
    assert.equal(bodies.at(-1).images.length, 0);
    assert.equal(await page.evaluate(() => document.activeElement?.matches("[data-search-image]")), true);

    await page.locator(".search-bar input").press("Escape");
    assert.equal(await thumbSrc(page), null, "Esc drops the image");
    await page.setInputFiles("[data-search-file]", { name: "logo.svg", mimeType: "image/svg+xml", buffer: Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'/>") });
    await page.waitForFunction((text) => document.querySelector(".search-bar [data-search-note]").textContent.includes(text), COPY.vi.unsupported);
    await page.setInputFiles("[data-search-file]", { name: "clip.mp4", mimeType: "video/mp4", buffer: Buffer.from("0000") });
    await page.waitForFunction((text) => document.querySelector(".search-bar [data-search-note]").textContent.includes(text), COPY.vi.videoOnly);
    assert.equal(await thumbSrc(page), null);
    await context.close();
  } finally {
    await browser.close();
  }
});

test("R8, R10: text and the image survive a reload (#q= in the URL)", async () => {
  const browser = await launchBrowser();
  try {
    const { context, page } = await open(browser, WIDE, PAGE, { ids: VECTOR_IDS });
    await page.setInputFiles("[data-search-file]", await makeJpeg(page, 40));
    await page.waitForFunction(() => !document.querySelector(".search-bar [data-search-thumb]").hidden);
    // Text with an image writes #q=; the reload reads the hash and must still restore the image of the same session.
    await page.fill(".search-bar input", "hộp đèn");
    await barStill(page);
    await page.click(".search-bar .search-bar__go");
    await announced(page, /kết quả cho “hộp đèn”/);
    assert.match(page.url(), /#q=/);
    await page.reload({ waitUntil: "load" });
    await page.waitForFunction(() => !document.querySelector(".search-bar [data-search-thumb]")?.hidden, null, { timeout: 20000 });
    assert.equal(await page.inputValue(".search-bar input"), "hộp đèn");
    await context.close();
  } finally {
    await browser.close();
  }
});

test("R8: pasting an image adds it; a slow image search stops waiting at 3 s and offers a retry", async () => {
  const browser = await launchBrowser();
  try {
    const { context, page } = await open(browser, PHONE, PAGE, { delay: 5000, ids: VECTOR_IDS });
    const { buffer } = await makeJpeg(page, 30);
    await page.evaluate((b64) => {
      const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      const data = new DataTransfer();
      data.items.add(new File([bytes], "pasted.jpg", { type: "image/jpeg" }));
      document.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true }));
    }, buffer.toString("base64"));
    await page.waitForFunction(() => !document.querySelector(".search-bar [data-search-thumb]").hidden);
    await page.fill(".search-bar input", "biển hiệu");
    const start = Date.now();
    await page.press(".search-bar input", "Enter");
    await page.waitForFunction((text) => document.querySelector(".search-bar [data-search-note]").textContent.includes(text), COPY.vi.slow, { timeout: 5000 });
    const waited = Date.now() - start;
    if (SOFT) assert(waited >= 2800 && waited < 4500, `slow note at ${waited} ms`);
    assert.equal(await page.locator("[data-masonry-pending]").count(), 0, "grid no longer pending");
    assert(await page.locator(".search-bar [data-search-note]").getByRole("button", { name: COPY.vi.retry }).isVisible(), "retry button");
    await announced(page, /kết quả/, 6000); // the late answer still applies
    // Moved after the wait ended: the late answer waits behind the offer button (owner 2026-11-23).
    await page.press(".search-bar input", "Enter");
    await page.waitForSelector(".search-bar [data-search-note]", { state: "hidden", timeout: 2000 }); // the old note folds first
    await page.waitForFunction((text) => document.querySelector(".search-bar [data-search-note]").textContent.includes(text), COPY.vi.slow, { timeout: 5000 });
    await touchSwipe(page, { x: 200, y: 400 }, { x: 200, y: 250 });
    await page.waitForSelector("[data-masonry-offer]", { timeout: 6000 });
    await context.close();
  } finally {
    await browser.close();
  }
});

test("R10: a #q= link searches and the bar writes #q=; an older #tim= link still opens", async () => {
  const browser = await launchBrowser();
  try {
    const { context, page } = await open(browser, WIDE, `${PAGE}#tim=${encodeURIComponent("chữ nổi")}`, {});
    await announced(page, /kết quả/);
    assert.equal(await page.inputValue(".search-bar input"), "chữ nổi");
    await page.waitForFunction(() => location.hash === `#q=${encodeURIComponent("chữ nổi")}`, null, { timeout: 4000 });
    await page.press(".search-bar input", "Escape");
    await page.waitForFunction(() => location.hash === "");
    await search(page, "hộp đèn");
    await announced(page, /kết quả/);
    assert.equal(await page.evaluate(() => location.hash), `#q=${encodeURIComponent("hộp đèn")}`);
    await context.close();
  } finally {
    await browser.close();
  }
});

test("R10: a language switch keeps the query; Esc and the x clear it; the rail filters inside the results", async () => {
  const browser = await launchBrowser();
  try {
    // A working Worker: with keywordMin 0.6 a Vietnamese query on the EN page has no keyword fallback.
    const { context, page } = await open(browser, WIDE, `${PAGE}#q=${encodeURIComponent("hộp đèn")}`, {});
    await announced(page, /kết quả/);
    assert.equal(await page.inputValue(".search-bar input"), "hộp đèn");

    // The glide to the results hides the header and can carry the bar under it: back to the top before a click on either.
    await backToTop(page);
    await page.click("[data-menu-open]");
    await page.click('[data-language-option="en"]');
    await page.waitForURL(/\/en\/advertising-products\//);
    await page.waitForSelector(".search-bar", { timeout: 20000 });
    await announced(page, /results/, 6000);
    assert.equal(await page.inputValue(".search-bar input"), "hộp đèn");

    await page.press(".search-bar input", "Escape");
    assert.equal(await page.inputValue(".search-bar input"), "");
    assert.equal(await liveText(page), "");

    await search(page, "hộp đèn");
    await announced(page, /results/);
    // The x leaves the search too.
    // Register the listener before the click (awaited), then wait with a bound: a pending page promise left the test hanging until the
    // browser closed and hid the real state.
    await page.evaluate(() => {
      window.__ttSearchLeft = null;
      addEventListener("masonry:search-left", (e) => { window.__ttSearchLeft = e.detail?.reason ?? ""; }, { once: true });
    });
    await backToTop(page);
    await page.click(".search-bar [data-search-clear-text]");
    await page.waitForFunction(() => window.__ttSearchLeft !== null, null, { timeout: 10_000 });
    assert.equal(await page.evaluate(() => window.__ttSearchLeft), "clear");
    assert.equal(await page.inputValue(".search-bar input"), "");
    await search(page, "hộp đèn");
    await announced(page, /results/);
    // Only entries with a result show; a click narrows the results and keeps the search.
    await page.waitForTimeout(600);
    const rail = await page.evaluate(() => [...document.querySelectorAll("[data-masonry-filter]")].map((node) => ({
      filter: node.dataset.masonryFilter, empty: node.hasAttribute("data-search-empty"), shown: node.checkVisibility(),
    })));
    assert(rail.every((entry) => entry.empty !== entry.shown), "hidden exactly when empty");
    assert(rail.some((entry) => entry.empty), "some cluster has no result");
    const target = rail.find((entry) => entry.shown && entry.filter !== "all").filter;
    await backToTop(page);
    let left = false;
    await page.evaluate(() => addEventListener("masonry:search-left", () => { window.__left = true; }, { once: true }));
    await page.click(`[data-masonry-filter="${target}"]`);
    await page.waitForTimeout(900);
    left = await page.evaluate(() => Boolean(window.__left));
    assert.equal(left, false, "still searching");
    assert.equal(await page.inputValue(".search-bar input"), "hộp đèn");
    assert.equal(await page.getAttribute(`[data-masonry-filter="${target}"]`, "aria-current"), "true");
    // The grid is virtualized, so the mounted-card count is not the result count: every shown card belongs to the clicked cluster.
    const shown = await page.evaluate(() => [...document.querySelectorAll("[data-masonry-card]")]
      .filter((node) => !node.hidden).map((node) => node.dataset.masonryCard));
    const outside = shown.filter((id) => !matchesFilter(ADVERTISING_CARDS.find((card) => card.id === id), target));
    assert(shown.length > 0 && outside.length === 0, `narrowed to ${target}: ${JSON.stringify(outside)}`);
    await page.click('[data-masonry-filter="all"]');
    await page.waitForTimeout(900);
    assert.equal(await page.inputValue(".search-bar input"), "hộp đèn");
    await context.close();
  } finally {
    await browser.close();
  }
});

test("R6: the same words again reuse the last answer, so pressing search twice does not spend the Worker rate limit", async () => {
  const browser = await launchBrowser();
  try {
    const { context, page } = await open(browser, WIDE, PAGE, { status: 200 });
    let calls = 0;
    page.on("request", (request) => request.url().endsWith("/api/search") && calls++);
    await search(page, "hộp đèn");
    await announced(page, /kết quả/);
    await page.click(".search-bar [type=submit]");
    await page.waitForTimeout(1500);
    assert.equal(calls, 1, "one server call for the same words");
    await search(page, "chữ nổi");
    await announced(page, /kết quả cho “chữ nổi”/);
    assert.equal(calls, 2, "new words ask the server");
    await context.close();
  } finally {
    await browser.close();
  }
});

test("R6 at 384px: server trouble keeps keyword results with a short note and Try again; no keyword match says trouble and stays put", async () => {
  const browser = await launchBrowser();
  try {
    const { context, page } = await open(browser, PHONE, PAGE, { status: 503 });
    let calls = 0;
    page.on("request", (request) => request.url().endsWith("/api/search") && calls++);
    const note = (pattern) => page.waitForFunction((source) => {
      const node = document.querySelector(".search-bar [data-search-note]");
      return !node.hidden && new RegExp(source, "i").test(node.textContent) && node.querySelector("button");
    }, pattern.source, { timeout: 5000 });
    await search(page, "hộp đèn");
    await note(new RegExp(`^${COPY.vi.partial}`));
    // The note and its button fit inside the bar on a phone.
    await barStill(page);
    const fits = await page.evaluate(() => {
      const shell = document.querySelector(".search-bar__shell").getBoundingClientRect();
      return [...document.querySelectorAll(".search-bar [data-search-note] > *")].every((node) => {
        const box = node.getBoundingClientRect();
        return box.left >= shell.left - 1 && box.right <= shell.right + 1 && node.scrollWidth <= node.clientWidth + 1;
      });
    });
    assert(fits, "note fits the bar");
    // Owner 2026-12-25: a notice never covers what the visitor typed.
    await page.waitForFunction(() => {
      const input = document.querySelector(".search-bar input"), text = input.getBoundingClientRect();
      const note = document.querySelector(".search-bar [data-search-note]").getBoundingClientRect();
      return note.bottom <= text.top + 1 && document.elementFromPoint(text.left + 10, text.top + text.height / 2) === input && input.value === "hộp đèn";
    }, null, { timeout: 3000 });
    // The open chip panel stands on the note: its button stays in reach.
    await page.click(".search-bar__more");
    await page.waitForFunction(() => {
      const button = document.querySelector(".search-bar [data-search-note] button"), box = button.getBoundingClientRect();
      return document.querySelector(".search-bar__all").hasAttribute("data-open") && !document.querySelector(".search-bar__all").getAnimations({ subtree: true }).length
        && document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2) === button;
    }, null, { timeout: 4000 });
    await page.click(".search-bar__more");
    await page.click(".search-bar [data-search-note] button");
    await quietFor(page, 1500); // a fast second error lands while the first note still folds
    assert.equal(calls, 2, "Try again asks the server again");
    await note(new RegExp(`^${COPY.vi.partial}`));
    // No keyword match: the trouble note, not "no match", and the page does not move.
    await backToTop(page);
    const before = await page.evaluate(() => window.TruongThinhMotion?.getLogicalScroll?.() ?? scrollY);
    await search(page, "zzqxw");
    await note(/^Lỗi tìm kiếm/);
    await page.waitForTimeout(800);
    assert.equal(await page.evaluate(() => window.TruongThinhMotion?.getLogicalScroll?.() ?? scrollY), before, "stays put");
    // An image: the image trouble note.
    await page.fill(".search-bar input", "");
    await page.setInputFiles("[data-search-file]", await makeJpeg(page, 20));
    await page.waitForFunction(() => !document.querySelector(".search-bar [data-search-thumb]").hidden);
    await note(/^Lỗi tìm ảnh/);
    await context.close();
  } finally {
    await browser.close();
  }
});

test("R10: soft navigation from the menu does not restore, and leaving the page removes the bar", async () => {
  const browser = await launchBrowser();
  try {
    const { context, page } = await open(browser, WIDE, PAGE, { status: 503 });
    await search(page, "hộp đèn");
    await announced(page, /kết quả/);
    await backToTop(page);
    // The grid is still sliding to the results; a click during a page transition is ignored, so click until the route changes.
    await clickUntil(page, "#header-logo", () => !location.pathname.includes("advertising-products"));
    await page.waitForFunction(() => !document.querySelector(".search-bar"), null, { timeout: 8000 });
    await clickUntil(page, '[data-site-header] .desktop-nav a[href="/advertising-products/"]', () => location.pathname.includes("advertising-products"));
    await page.waitForSelector(".search-bar", { timeout: 20000 });
    await page.waitForTimeout(500);
    assert.equal(await page.locator(".search-bar").count(), 1, "exactly one bar");
    assert.equal(await page.inputValue(".search-bar input"), "", "not restored");
    await context.close();
  } finally {
    await browser.close();
  }
});

test("R7: no horizontal scroll at the six widths, floating and docked", async () => {
  const browser = await launchBrowser();
  try {
    for (const width of SWEEP_WIDTHS) {
      const { context, page } = await open(browser, viewportAt(width));
      for (const step of [null, scrollToSlot]) {
        if (step) await step(page);
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        assert(overflow <= 0, `${width}px ${step ? "docked" : "floating"}: ${overflow}px wider`);
      }
      await context.close();
    }
  } finally {
    await browser.close();
  }
});

test("search-bar R1, R2: one white block in the three places; floating it narrows, widens with results and opens a chip row that filters in the results", async () => {
  const browser = await launchBrowser();
  try {
    const { context, page } = await open(browser);
    const look = async () => {
      await page.waitForFunction(() => !document.querySelector(".search-bar").getAnimations({ subtree: true }).length, null, { timeout: 8000 });
      return page.evaluate(() => {
        const node = document.querySelector(".search-bar__shell");
        const shell = getComputedStyle(node);
        return { border: `${shell.borderTopWidth} ${shell.borderTopColor}`, ground: shell.backgroundColor, shadow: !/^rgba\(0, 0, 0, 0\) 0px 0px 0px/.test(shell.boxShadow),
          width: Math.round(node.getBoundingClientRect().width), height: Math.round(node.getBoundingClientRect().height) };
      });
    };
    const block = { border: "1px rgb(32, 33, 32)", ground: "rgb(255, 255, 255)" };
    if (SOFT) assert.deepEqual(await look(), { ...block, shadow: false, width: 1000, height: 50 }, "top slot");
    await scrollToGrid(page);
    if (SOFT) assert.deepEqual(await look(), { ...block, shadow: true, width: 560, height: 50 }, "floating");
    await search(page, "hộp đèn");
    await announced(page, /kết quả/);
    await page.waitForFunction(() => document.querySelectorAll(".search-bar__chip").length > 1, null, { timeout: 5000 });
    if (SOFT) assert.deepEqual(await look(), { ...block, shadow: true, width: 760, height: 150 }, "floating with results: chip row, and the trouble note of a Worker that answers 503");
    // A chip filters within the results and keeps the query; again on it returns to all results.
    const chip = page.locator(".search-bar__chiprow .search-bar__chip").nth(1);
    const label = await chip.locator("b").textContent();
    await barStill(page);
    await chip.click();
    await page.waitForFunction((text) => [...document.querySelectorAll(".search-bar__chip")].some((node) => node.textContent.startsWith(text) && node.getAttribute("aria-pressed") === "true"), label, { timeout: 5000 });
    assert.equal(await page.inputValue(".search-bar input"), "hộp đèn");
    await page.locator(".search-bar__chiprow .search-bar__chip[aria-pressed=true]").click();
    await page.waitForFunction(() => !document.querySelector(".search-bar__chip[aria-pressed=true]"), null, { timeout: 5000 });
    // At the scroll limit the bar has finished turning into its docked look (search-bar R7).
    await scrollToSlot(page);
    await page.evaluate(() => window.TruongThinhMotion?.setLogicalScroll(1e6) || scrollTo({ top: 1e6, behavior: "instant" }));
    await page.waitForTimeout(600);
    if (SOFT) assert.deepEqual(await look(), { ...block, shadow: false, width: 1000, height: 50 }, "cta slot: no chip row, no shadow; the chip folded the note");
    await context.close();
  } finally {
    await browser.close();
  }
});

test("search-bar R4: at the end of the page the space above and below the bar is equal and the cluster sits at the optical centre", { skip: !SOFT && "owner px baseline: soft gate only" }, async () => {
  const browser = await launchBrowser();
  try {
    for (const viewport of [WIDE, PHONE]) {
      const { context, page } = await open(browser, viewport);
      await scrollToSlot(page);
      // At the scroll limit, where the CTA rule holds.
      await page.evaluate(() => window.TruongThinhMotion?.setLogicalScroll(1e6) || scrollTo({ top: 1e6, behavior: "instant" }));
      await page.waitForFunction(() => !document.querySelector(".search-bar").getAnimations({ subtree: true }).length, null, { timeout: 8000 });
      await page.waitForTimeout(1500);
      // The bottom zone reveals the header (site-shell R3); a slow runner may still be sliding it, so measure once it stands still.
      await page.waitForFunction(() => !document.querySelector(".site-header").getAnimations({ subtree: true }).length, null, { timeout: 8000 });
      const cta = await page.evaluate(() => {
        const heading = document.querySelector("#cta-title").getBoundingClientRect();
        const slot = document.querySelector("[data-search-dock]").getBoundingClientRect();
        // The room starts under the header, which every device shows here (site-shell R3).
        const header = Math.max(0, document.querySelector(".site-header").getBoundingClientRect().bottom);
        const footer = document.querySelector("footer.site-footer").getBoundingClientRect().top;
        const optical = header + (footer - header) * 0.45;
        return { centre: Math.round((heading.top + slot.bottom) / 2 - optical), gap: getComputedStyle(document.querySelector(".detail-cta .legacy-link")).marginTop };
      });
      assert(Math.abs(cta.centre) <= 2, `${viewport.width}px: cluster centre ${cta.centre}px from the optical centre`);
      assert(Number.parseFloat(cta.gap) > 0, "the link keeps a measured gap");
      await context.close();
    }
  } finally {
    await browser.close();
  }
});

test("R7: keys that move the caret in the input do not scroll the page", async () => {
  const browser = await launchBrowser();
  try {
    const { context, page } = await open(browser);
    await scrollToGrid(page);
    await barStill(page);
    await page.fill(".search-bar input", "hộp đèn led");
    const before = await page.evaluate(() => window.TruongThinhMotion.getLogicalScroll());
    for (const key of ["Home", "End", "PageUp", "PageDown", "ArrowUp", "ArrowDown", "Space"]) {
      await page.press(".search-bar input", key);
      await page.waitForTimeout(400);
      const after = await page.evaluate(() => window.TruongThinhMotion.getLogicalScroll());
      assert(Math.abs(after - before) < 2, `${key} scrolled the page ${Math.round(after - before)}px`);
    }
    await page.press(".search-bar input", "Home");
    assert.equal(await page.evaluate(() => document.activeElement.selectionStart), 0, "Home moves the caret to the start");
    await context.close();
  } finally {
    await browser.close();
  }
});

// search-bar R7: the place follows the scroll position; place changes run a timed motion (owner 2026-11-23).
for (const viewport of [WIDE, PHONE]) {
  test(`search-bar R7 at ${viewport.width}px: the bar leaves the top slot only once out of sight, stretches back in and morphs into the CTA slot`, async () => {
    const browser = await launchBrowser();
    try {
      const { context, page } = await open(browser, viewport);
      const to = (y) => page.evaluate((value) => window.TruongThinhMotion?.setLogicalScroll(value) || scrollTo({ top: value, behavior: "instant" }), y);
      const state = () => page.evaluate(() => {
        const shell = document.querySelector(".search-bar__shell").getBoundingClientRect();
        const slot = document.querySelector("[data-search-dock-top]").getBoundingClientRect();
        const header = document.querySelector(".site-header").getBoundingClientRect();
        return { place: document.body.dataset.searchPlace, width: Math.round(shell.width), top: shell.top, slotBottom: slot.bottom, headerBottom: Math.max(0, header.bottom) };
      });
      await to(0);
      await page.waitForTimeout(400);
      const home = await state();
      assert.equal(home.place, "top");
      // A little way down: the bar is still in the slot and has moved up with the page, so it never crosses the content.
      await to(60);
      await page.waitForTimeout(400);
      const scrolled = await state();
      assert.equal(scrolled.place, "top");
      assert(Math.abs(scrolled.top - (home.top - 60)) < 3, "the bar scrolls away with the slot");
      // The floating bar shows only once the whole slotted bar is out of sight.
      for (let y = 80; y < 1200; y += 20) {
        await to(y);
        await page.waitForTimeout(120);
        const now = await state();
        if (now.place === "top") continue;
        assert.equal(now.place, "float");
        assert(now.slotBottom <= now.headerBottom + 20, `left the slot while it was still in sight (${now.slotBottom} > ${now.headerBottom})`);
        break;
      }
      // Back in the top slot the block stretches out from a square (owner 2026-11-23).
      await to(0);
      if (SOFT) await page.waitForFunction(() => document.querySelector(".search-bar__shell").getAnimations().some((animation) => animation.effect.getKeyframes()[0].width === "50px"), null, { timeout: 3000 });
      await page.waitForTimeout(1200);
      assert.equal((await state()).place, "top");
      // The CTA slot: the look morphs over about a second, from the floating width to the slot's (owner 2026-11-23).
      const ctaY = await page.evaluate(() => Math.round(document.querySelector("[data-search-dock]").getBoundingClientRect().top + (window.TruongThinhMotion?.getLogicalScroll() ?? scrollY)));
      let y = ctaY - innerHeightOf(viewport);
      await to(y);
      await page.waitForTimeout(400);
      const floatWidth = (await state()).width;
      while ((await state()).place !== "cta" && y < ctaY + viewport.height) {
        y += 20;
        await to(y);
      }
      if (SOFT) {
        const widths = await page.evaluate(() => new Promise((resolve) => {
          const seen = [];
          const start = performance.now();
          const shell = document.querySelector(".search-bar__shell");
          const measure = () => {
            const box = shell.getBoundingClientRect();
            seen.push(box.left >= -1 && box.right <= innerWidth + 1 ? Math.round(box.width) : -1);
          };
          // The morph held at each quarter, so a runner that draws two frames a second still sees it move.
          const morph = shell.getAnimations();
          for (const part of [0.25, 0.5, 0.75]) {
            for (const animation of morph) { animation.pause(); animation.currentTime = part * animation.effect.getTiming().duration; }
            if (morph.length) measure();
          }
          for (const animation of morph) animation.play();
          const frame = () => {
            measure();
            if (performance.now() - start < 1300) requestAnimationFrame(frame);
            else resolve(seen);
          };
          requestAnimationFrame(frame);
        }));
        const slotWidth = await page.evaluate(() => Math.round(Math.min(1000, document.querySelector("[data-search-dock]").getBoundingClientRect().width)));
        assert(!widths.includes(-1), "the morph stays inside the screen");
        assert(new Set(widths).size > 2, `morph frames: ${[...new Set(widths)].join(", ")}`);
        assert(Math.abs(widths.at(-1) - slotWidth) <= 1, `ends at the slot width ${slotWidth}: ${widths.at(-1)}`);
        assert(widths.every((width) => width >= Math.min(floatWidth, slotWidth) - 1 && width <= Math.max(floatWidth, slotWidth) + 1), "stays between the two widths");
      }
      await to(1e6);
      await page.waitForTimeout(1200);
      assert.equal((await state()).place, "cta");
      // The CTA block centres its text; the bar's tip stays left aligned as in every other place (owner 2026-11-22).
      if (SOFT) assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector(".search-bar__hint")).textAlign), "start");
      await to(await page.evaluate(() => window.TruongThinhMotion?.getLogicalScroll() ?? scrollY) - Math.round(viewport.height * 0.6));
      await page.waitForTimeout(400);
      assert.equal((await state()).place, "float", "far above the slot the bar floats again");
      // From the CTA straight back to the top slot it stretches in, as on every entry to the top slot.
      await to(1e6);
      await page.waitForTimeout(1200);
      await to(0);
      if (SOFT) await page.waitForFunction(() => document.querySelector(".search-bar__shell").getAnimations().some((animation) => animation.effect.getKeyframes()[0].width === "50px"), null, { timeout: 3000 });
      await context.close();
    } finally {
      await browser.close();
    }
  });
}
const innerHeightOf = (viewport) => viewport.height;

// search-bar R9: a search glides the page so the grid's top sits one outer margin below the header.
for (const viewport of [WIDE, PHONE]) {
  for (const from of ["top", "mid", "cta"]) {
    test(`search-bar R9 at ${viewport.width}px from ${from}: a search glides to the grid top`, async () => {
      const browser = await launchBrowser();
      try {
        const { context, page } = await open(browser, viewport);
        const to = (y) => page.evaluate((value) => window.TruongThinhMotion?.setLogicalScroll(value) || scrollTo({ top: value, behavior: "instant" }), y);
        if (from === "mid") await to(4000);
        if (from === "cta") await to(1e6);
        await page.waitForTimeout(800);
        const atGridTop = () => page.waitForFunction(() => {
          const grid = document.querySelector("[data-masonry-summary]").getBoundingClientRect().top;
          const header = Math.max(0, document.querySelector(".site-header").getBoundingClientRect().bottom);
          const outer = Number.parseFloat(getComputedStyle(document.querySelector(".masonry-section")).getPropertyValue("--masonry-outer"));
          return Math.abs(grid - header - outer) <= 2;
        }, null, { timeout: 8000 });
        // Hard gate: the glide comes to rest (two equal reads 150 ms apart) with the grid's top shown just under the header; the exact
        // outer-margin stop is the soft baseline.
        const comesToRest = () => page.waitForFunction(() => {
          const y = /** @type {any} */ (window).TruongThinhMotion?.getLogicalScroll?.() ?? scrollY;
          const still = /** @type {any} */ (window).__ttGlideY === y;
          /** @type {any} */ (window).__ttGlideY = y;
          const grid = document.querySelector("[data-project-grid]").getBoundingClientRect().top;
          const header = Math.max(0, document.querySelector(".site-header").getBoundingClientRect().bottom);
          return still && grid >= header - 2 && grid <= header + innerHeight / 4;
        }, null, { polling: 150, timeout: 8000 });
        const reachGrid = async () => {
          await comesToRest();
          if (SOFT) await atGridTop();
        };
        await search(page, "hộp đèn");
        await reachGrid();
        // The same query again (same results) still glides back (owner 2026-11-23).
        await page.waitForTimeout(800);
        await to(from === "top" ? 0 : from === "mid" ? 4000 : 1e6);
        await page.waitForTimeout(800);
        await search(page, "hộp đèn");
        await reachGrid();
        // Pressing search again where the page already stands keeps it there (owner 2026-11-28: on PC it alternated between two stops).
        const scrollNow = () => page.evaluate(() => Math.round(window.TruongThinhMotion?.getLogicalScroll?.() ?? scrollY));
        await page.waitForTimeout(800);
        const settled = await scrollNow();
        for (let press = 1; press <= 2; press++) {
          await page.click(".search-bar [type=submit]");
          await page.waitForTimeout(1200);
          assert(Math.abs((await scrollNow()) - settled) <= 2, `press ${press} keeps the page at ${settled}`);
          await reachGrid();
        }
        // Wheeled down past it, one press glides back up to the right stop at once: on PC the header does not come back going up,
        // so no gap is left for it (owner 2026-11-28, the stop with a header-tall gap).
        await page.mouse.move(viewport.width / 2, viewport.height / 2);
        await page.mouse.wheel(0, 1500);
        await page.waitForTimeout(1500);
        await page.click(".search-bar [type=submit]");
        await page.waitForTimeout(1200);
        await reachGrid();
        await context.close();
      } finally {
        await browser.close();
      }
    });
  }
}

// search-bar R2: most cards first; an overflowing row pins a chevron "Show all (N)", which grows every product out of the bar's top.
test("search-bar R2 at 384px: chips sort by cards and a cut-off row offers all of them in a panel joined to the bar", async () => {
  const browser = await launchBrowser();
  try {
    const { context, page } = await open(browser, PHONE);
    await search(page, "đèn");
    await page.waitForFunction(() => document.querySelector(".search-bar__more") && !document.querySelector(".search-bar__more").hidden, null, { timeout: 10000 });
    await page.waitForTimeout(800);
    const row = await page.evaluate(() => ({
      counts: [...document.querySelectorAll(".search-bar__chiprow .search-bar__chip sup")].map((node) => Number(node.textContent)),
      label: document.querySelector(".search-bar__more").getAttribute("aria-label"),
    }));
    assert.deepEqual(row.counts, [...row.counts].sort((a, b) => b - a), "most cards first");
    assert.equal(row.label, `Hiện tất cả (${row.counts.length})`);
    // The frame's height a quarter into its morph, read with the transition held there so a slow runner cannot skip past it.
    const quarterHeight = () => page.evaluate(() => {
      const node = document.querySelector(".search-bar__frame");
      const morph = node.getAnimations().find((animation) => animation.transitionProperty === "height");
      if (!morph) return node.getBoundingClientRect().height;
      const { duration, easing } = morph.effect.getTiming();
      if (duration !== 400 || easing !== "cubic-bezier(0.65, 0, 0.35, 1)") return `timing ${duration} ${easing}`;
      morph.pause();
      morph.currentTime = 100;
      const height = node.getBoundingClientRect().height;
      morph.play();
      return height;
    });
    const panelHeight = () => page.evaluate(() => document.querySelector(".search-bar__frame").getBoundingClientRect().height);
    // Owner 2026-12-25: chips flew across each other and out of the bar. Now the lines stand where they end from the first frame on, and
    // the row over them hands its chips to the first line in place.
    const places = () => [...document.querySelectorAll(".search-bar__list .search-bar__chip:not([hidden])")].map((chip) => chip.getBoundingClientRect()).map(({ left, top }) => [Math.round(left), Math.round(top)]);
    const started = await page.evaluate(`(() => { document.querySelector(".search-bar__more").click(); return (${places})(); })()`);
    await page.waitForFunction(() => !document.querySelector(".search-bar__frame").getAnimations({ subtree: true }).length, null, { timeout: 3000 });
    assert.deepEqual(await page.evaluate(places), started, "the lines do not move while the frame opens");
    const handover = await page.evaluate(() => {
      const row = [...document.querySelectorAll(".search-bar__chiprow .search-bar__chip:not([data-over])")].map((chip) => chip.getBoundingClientRect());
      const list = [...document.querySelectorAll(".search-bar__list .search-bar__chip")].map((chip) => chip.getBoundingClientRect());
      return row.length ? Math.max(...row.map((box, i) => Math.max(Math.abs(box.left - list[i].left), Math.abs(box.top - list[i].top)))) : -1;
    });
    if (SOFT) assert(handover >= 0 && handover <= 1, `the row's chips end on the first line's (${handover}px)`);
    await page.click(".search-bar__more");
    await page.waitForTimeout(600);
    await page.click(".search-bar__more");
    // It morphs open (owner 2026-11-23): partway a quarter into the morph, whole after it.
    const early = await quarterHeight();
    await page.waitForTimeout(600);
    const panel = await page.evaluate(() => {
      const node = document.querySelector(".search-bar__all");
      const box = node.getBoundingClientRect();
      const shell = document.querySelector(".search-bar__shell").getBoundingClientRect();
      const more = document.querySelector(".search-bar__more");
      return {
        open: node.hasAttribute("data-open"),
        chips: node.querySelectorAll(".search-bar__chip").length,
        // It takes the chip row's place (owner 2026-11-23: no chip twice): joined to the input row, or to the notice above it, over the whole chip row.
        joined: Math.abs(box.bottom + 1 - document.querySelector(".has-note .search-bar__notes, .search-bar__row").getBoundingClientRect().top) < 0.6 && Math.abs(box.top - shell.top - 1) < 0.6 && Math.abs(box.left - shell.left - 1) < 0.6 && Math.abs(box.right - shell.right + 1) < 0.6,
        rowHidden: [...document.querySelectorAll(".search-bar__chiprow .search-bar__chip")].every((chip) => {
          const at = chip.getBoundingClientRect();
          return !chip.contains(document.elementFromPoint(at.left + at.width / 2, at.top + at.height / 2));
        }) && document.querySelector(".search-bar__chiprow").inert,
        moreOnTop: more.contains(document.elementFromPoint(more.getBoundingClientRect().left + 22, more.getBoundingClientRect().top + 22)),
        expanded: more.getAttribute("aria-expanded"),
        label: more.getAttribute("aria-label"),
      };
    });
    assert.deepEqual(panel, { open: true, chips: row.counts.length, joined: true, rowHidden: true, moreOnTop: true, expanded: "true", label: "Thu gọn" });
    const full = await panelHeight();
    if (SOFT) assert(typeof early === "number" && early > 2 && early < full - 20, `the panel grows (${early}px of ${full}px), not a jump`);
    await page.click(".search-bar__all .search-bar__chip:nth-child(2)");
    const closing = await quarterHeight();
    if (SOFT) assert(typeof closing === "number" && closing > 2 && closing < full, `the panel shrinks back (${closing}px of ${full}px)`);
    await page.waitForFunction(() => !document.querySelector(".search-bar__frame").getAnimations({ subtree: true }).length, null, { timeout: 3000 });
    const closed = await page.evaluate(() => {
      const node = document.querySelector(".search-bar__all");
      const more = document.querySelector(".search-bar__more");
      return { visibility: getComputedStyle(node).visibility, inert: node.inert, rowInert: document.querySelector(".search-bar__chiprow").inert, expanded: more.getAttribute("aria-expanded"), label: more.getAttribute("aria-label") };
    });
    if (SOFT) assert.deepEqual(closed, { visibility: "hidden", inert: true, rowInert: false, expanded: "false", label: row.label }, "closed, the panel is gone and the button says so");
    assert.deepEqual([closed.inert, closed.rowInert, closed.expanded, closed.label], [true, false, "false", row.label], "closed, the panel is inert and the button says so");
    assert.equal(await page.evaluate(() => document.querySelector(".search-bar__all").checkVisibility({ visibilityProperty: true, opacityProperty: true })), false,
      "closed, the panel is no longer shown over the grid");
    const picked = await page.evaluate(() => ({ open: document.querySelector(".search-bar__all").hasAttribute("data-open"), pressed: document.querySelectorAll(".search-bar__chiprow [aria-pressed=true]").length, query: document.querySelector(".search-bar input").value }));
    assert.deepEqual(picked, { open: false, pressed: 1, query: "đèn" });
    // A pick from the panel shows in the row, clear of the pinned button.
    await page.click(".search-bar__more");
    // The panel opens on the products with most cards; "Khác" brings in the rest (owner 2026-12-25).
    const inPanel = page.locator(".search-bar__all .search-bar__chip:visible");
    assert.equal(await inPanel.count(), 6, "the panel opens on six products");
    await page.click(".search-bar__rest");
    assert.equal(await inPanel.count(), row.counts.length, "Khác shows every product");
    assert.equal(await page.locator(".search-bar__rest").isVisible(), false);
    // The wheel over the open lines scrolls them, not the row they cover.
    await page.waitForFunction(() => !document.querySelector(".search-bar__frame").getAnimations().length, null, { timeout: 3000 });
    const lines = await page.locator(".search-bar__list").boundingBox();
    await page.mouse.move(lines.x + lines.width / 2, lines.y + lines.height / 2);
    await scrollByDistance(page, 60, { maxTurns: 2 });
    assert(await page.waitForFunction(() => document.querySelector(".search-bar__list").scrollTop > 0, null, { timeout: 5000 }).then(() => true, () => false), "the wheel scrolls the open lines");
    await page.evaluate(() => { document.querySelector(".search-bar__list").scrollTop = 0; });
    await inPanel.last().click();
    const inSight = () => page.waitForFunction(() => {
      const chip = document.querySelector(".search-bar__chiprow [aria-pressed=true]")?.getBoundingClientRect(), row = document.querySelector(".search-bar__chiprow").getBoundingClientRect();
      return chip && !document.querySelector(".search-bar__chiprow").inert && chip.left >= row.left - 1 && chip.right <= row.right + 1;
    }, null, { timeout: 4000 }).then(() => true, () => false);
    assert(await inSight(), "the picked chip is in sight");
    // Opened and closed again without a pick, it still is.
    await page.click(".search-bar__more");
    await page.waitForFunction(() => document.querySelector(".search-bar__chiprow").scrollLeft === 0, null, { timeout: 3000 });
    // Under the open lines the row stays at its start: a new width once sent it back to the pressed chip, which a slow machine showed too.
    await page.evaluate(() => { const row = document.querySelector(".search-bar__chiprow"); row.style.maxWidth = `${row.clientWidth - 8}px`; });
    await quietFor(page, 500);
    assert.equal(await page.evaluate(() => document.querySelector(".search-bar__chiprow").scrollLeft), 0, "the row stays at its start under the open panel");
    await page.evaluate(() => { document.querySelector(".search-bar__chiprow").style.maxWidth = ""; });
    await page.click(".search-bar__more");
    assert(await inSight(), "the picked chip is in sight after the panel closes");
    // Picking a chip keeps the whole row (owner 2026-11-23).
    assert.equal(await page.locator(".search-bar__chiprow .search-bar__chip").count(), row.counts.length);
    await context.close();
  } finally {
    await browser.close();
  }
});

// search-bar R2: the panel's first line takes over from the row, chip on chip, so the row lies at its start; also when the panel opens
// just as a pick sets the row gliding, while the browser moves it and the script does not know yet.
test("search-bar R2 at 384px: the row lies at its start under a panel opened as the row begins to glide", async () => {
  const browser = await launchBrowser();
  try {
    const { context, page } = await open(browser, PHONE);
    await search(page, "đèn");
    await page.locator(".search-bar__more").waitFor({ timeout: 10000 });
    const rests = await page.evaluate(async () => {
      const find = (selector) => globalThis.document.querySelector(selector);
      const frame = () => new Promise(requestAnimationFrame);
      const rest = async () => { // the row's place once it and the panel stood still for ten frames
        let at = -1;
        for (let still = 0; still < 10;) {
          await frame();
          const now = find(".search-bar__chiprow").scrollLeft;
          still = now === at && !find(".search-bar__frame").getAnimations().length ? still + 1 : 0;
          at = now;
        }
        return at;
      };
      const all = [];
      find(".search-bar__more").click();
      await rest();
      for (let turn = 0; turn < 8; turn += 1) {
        find(".search-bar__rest").click();
        const glides = new Promise((begun) => {
          const { scrollBy } = Element.prototype;
          Element.prototype.scrollBy = function (...where) {
            Element.prototype.scrollBy = scrollBy;
            this.scrollBy(...where);
            begun();
          };
        });
        [...globalThis.document.querySelectorAll(".search-bar__all .search-bar__chip")].filter((chip) => chip.checkVisibility()).at(turn % 2 ? -1 : -2).click();
        await glides;
        for (let ahead = 0; ahead <= turn % 2; ahead += 1) await frame();
        await scheduler.postTask(() => {}); // after the frame is on its way
        for (const until = performance.now() + 20; performance.now() < until;); // a busy script: the glide goes on without it
        find(".search-bar__more").click();
        all.push(await rest());
      }
      return all;
    });
    assert.deepEqual(rests, Array(8).fill(0));
    await context.close();
  } finally {
    await browser.close();
  }
});

// search-bar R2: a mouse scrolls the chip row by dragging it or with the wheel; a drag is not a click.
test("search-bar R2 at 1440px: dragging or wheeling over the chip row scrolls it", async () => {
  const browser = await launchBrowser();
  try {
    const { context, page } = await open(browser, WIDE);
    await search(page, "đèn");
    await page.waitForFunction(() => document.querySelector(".search-bar__more") && !document.querySelector(".search-bar__more").hidden, null, { timeout: 10000 });
    // The search glides the page to the grid top (R9) and the bar moves with it: measure once both have settled.
    const pageAt = () => page.evaluate(() => window.TruongThinhMotion.getLogicalScroll());
    for (let last = -1, now = await pageAt(); Math.abs(now - last) > 0.01; last = now, now = await pageAt()) await page.waitForTimeout(400);
    const box = await page.locator(".search-bar__chiprow").boundingBox();
    const left = () => page.evaluate(() => document.querySelector(".search-bar__chiprow").scrollLeft);
    await mouseDrag(page, { x: box.x + box.width - 60, y: box.y + box.height / 2 }, { x: box.x + 60, y: box.y + box.height / 2 });
    assert((await left()) > 100, "a drag scrolls the row");
    assert.equal(await page.locator(".search-bar__chiprow [aria-pressed=true]").count(), 0, "a drag is not a click");
    await page.evaluate(() => { document.querySelector(".search-bar__chiprow").scrollLeft = 0; });
    const pageY = await page.evaluate(() => window.TruongThinhMotion?.getLogicalScroll() ?? scrollY);
    await page.mouse.move(box.x + 200, box.y + box.height / 2);
    await page.mouse.wheel(0, 200);
    await page.waitForTimeout(500);
    assert((await left()) > 100, "the wheel scrolls the row");
    assert.equal(await page.evaluate(() => window.TruongThinhMotion?.getLogicalScroll() ?? scrollY), pageY, "the page stays");
    // Esc closes a panel opened with the mouse.
    await page.click(".search-bar__more");
    await page.keyboard.press("Escape");
    assert.equal(await page.evaluate(() => document.querySelector(".search-bar__all").hasAttribute("data-open")), false, "Esc closes the panel");
    // At the row's end the wheel goes back to the page. Once the frame has closed: a glide it cut short may still nudge the row by a
    // few pixels, also just after it was set to its end, so it is set again until it stays there.
    await page.waitForFunction(() => !document.querySelector(".search-bar__frame").getAnimations().length, null, { timeout: 3000 });
    await page.evaluate(async () => {
      const row = globalThis.document.querySelector(".search-bar__chiprow");
      for (let still = 0; still < 10; still += 1) {
        if (row.scrollLeft + row.clientWidth < row.scrollWidth - 1) still = 0;
        row.scrollLeft = row.scrollWidth;
        await new Promise(requestAnimationFrame);
      }
    });
    await page.mouse.wheel(0, 300);
    // The glide starts a few frames later, more on a busy machine: wait for it, not for a fixed time.
    assert(await page.waitForFunction((from) => window.TruongThinhMotion.getLogicalScroll() !== from, pageY, { timeout: 5000 }).then(() => true, () => false), "at the end the page scrolls");
    // A drag released off the row does not eat the next real click on a chip.
    await page.evaluate(() => { document.querySelector(".search-bar__chiprow").scrollLeft = 0; });
    const row = await page.locator(".search-bar__chiprow").boundingBox();
    await mouseDrag(page, { x: row.x + row.width - 60, y: row.y + row.height / 2 }, { x: row.x + 60, y: row.y - 200 });
    await page.waitForTimeout(100);
    await page.locator(".search-bar__chiprow .search-bar__chip").first().click();
    await page.waitForFunction(() => document.querySelectorAll(".search-bar__chiprow [aria-pressed=true]").length === 1, null, { timeout: 3000 });
    await context.close();
  } finally {
    await browser.close();
  }
});

// The bar docks inside the hero whose rail it watches: its own chip row must not ask for the next rebuild, once per frame (owner 2026-12-25).
test("search-bar R2: at rest in the hero the bar rebuilds nothing", async () => {
  const browser = await launchBrowser();
  try {
    const { context, page } = await open(browser, WIDE);
    await barStill(page);
    const rebuilds = await page.evaluate(() => new Promise((resolve) => {
      let count = 0;
      const observer = new MutationObserver(() => { count += 1; });
      observer.observe(document.querySelector("[data-search-chips]"), { childList: true });
      let frames = 60;
      const step = () => (frames-- ? requestAnimationFrame(step) : (observer.disconnect(), resolve(count)));
      step();
    }));
    assert(rebuilds <= 2, `${rebuilds} rebuilds in 60 frames at rest`);
    await context.close();
  } finally {
    await browser.close();
  }
});

// advertising-inquiry R7 (owner 2026-12-25): the empty field shows a ready search in grey, as Claude's app offers the next prompt.
const ghostOf = (page) => page.evaluate(() => document.querySelector(".search-bar__hint").lastElementChild.textContent);
const searchedFor = (page, text) => page.waitForFunction((query) => document.querySelector("[data-masonry-summary]")?.textContent.endsWith(`kết quả cho “${query}”`), text, { timeout: 8000 });

test("advertising-inquiry R7 at 1440px: Tab or Right arrow takes the grey search, Tab passing through writes nothing", async () => {
  const browser = await launchBrowser();
  try {
    const { context, page } = await open(browser, WIDE);
    await barStill(page);
    const input = page.locator(".search-bar input");
    await page.locator("[data-menu-open]").focus();
    for (let step = 0; step < 12 && !(await input.evaluate((node) => node === document.activeElement)); step += 1) await page.keyboard.press("Tab");
    assert(await input.evaluate((node) => node === document.activeElement), "Tab reaches the field");
    await page.keyboard.press("Tab");
    assert.deepEqual([await input.inputValue(), await input.evaluate((node) => node === document.activeElement)], ["", false], "Tab passes through");

    await input.click();
    const ghost = await ghostOf(page);
    assert(COPY.vi.ghosts.all.includes(ghost), ghost);
    await page.keyboard.press("Tab");
    assert.deepEqual([await input.inputValue(), await input.evaluate((node) => node === document.activeElement)], [ghost, true], "Tab takes the grey search");
    await page.keyboard.press("Escape");
    assert.equal(await input.inputValue(), "");
    await page.keyboard.press("ArrowRight");
    assert.equal(await input.inputValue(), await ghostOf(page), "Right arrow takes it too");
    await context.close();
  } finally {
    await browser.close();
  }
});

test("advertising-inquiry R7 at 384px: the search button runs the grey search; the next one fits the results, a group page offers its own", async () => {
  const browser = await launchBrowser();
  try {
    const { context, page } = await open(browser, PHONE);
    await barStill(page);
    await page.click(".search-bar input");
    const ghost = await ghostOf(page);
    await page.click(".search-bar__go");
    await searchedFor(page, ghost);
    assert.equal(await page.inputValue(".search-bar input"), ghost);
    await page.waitForFunction((text) => document.querySelector(".search-bar__hint").lastElementChild.textContent !== text, ghost, { timeout: 5000 });

    // Words deleted by hand: the x stays and leaves the search, a phone has no Esc.
    await page.fill(".search-bar input", "");
    await page.click(".search-bar__clear");
    await page.waitForFunction(() => !document.querySelector("[data-masonry-summary]"), null, { timeout: 6000 });

    await page.goto(`${PAGE}in-an-decal/`, { waitUntil: "load" });
    await page.waitForFunction((list) => list.includes(document.querySelector(".search-bar__hint")?.lastElementChild.textContent), COPY.vi.ghosts["printing-decals"], { timeout: 20000 });
    await context.close();
  } finally {
    await browser.close();
  }
});

// search-bar R8 (owner 2026-11-23): the bar also shows while filtering (group and product pages, a rail or chip click) and searches
// inside that filter; a group with no result says so and offers the whole catalogue; card pages have no bar.
test("search-bar R8: the bar stays on a filter, searches inside it, offers all when the group has none; no bar on a card", async () => {
  const browser = await launchBrowser();
  try {
    const signageHit = "signage-raised-letters-01";
    const { context, page } = await open(browser, WIDE, `${BASE_URL}/advertising-products/bang-hieu-quang-cao/`, { ids: [...VECTOR_IDS, signageHit] });
    await page.waitForSelector(".search-host", { state: "attached", timeout: 20000 });
    const state = () => page.evaluate(() => ({
      off: document.querySelector("[data-barba-namespace]").hasAttribute("data-search-off"),
      hidden: !document.querySelector(".search-host").checkVisibility({ visibilityProperty: true }),
      slots: [...document.querySelectorAll(".hero-search, [data-search-dock]")].every((node) => node.checkVisibility()),
    }));
    const shownCards = () => page.evaluate(() => [...document.querySelectorAll("[data-masonry-card]")].filter((node) => !node.hidden).map((node) => node.dataset.masonryCard));
    const outside = (ids, slug) => ids.filter((id) => !matchesFilter(ADVERTISING_CARDS.find((card) => card.id === id), slug));
    await page.waitForTimeout(600);
    assert.deepEqual(await state(), { off: false, hidden: false, slots: true }, "group page");

    // Inside the group: only its cards, and the bar's chips are the group's products that have a result.
    await search(page, "zzqx");
    await announced(page, /kết quả/);
    await page.waitForTimeout(900);
    let cards = await shownCards();
    assert(cards.includes(signageHit) && !outside(cards, "signage").length, `inside signage: ${JSON.stringify(cards)}`);
    const chips = await page.evaluate(() => ({
      bar: [...document.querySelectorAll(".search-bar__chiprow .search-bar__chip b")].map((node) => node.textContent).sort(),
      group: [...document.querySelectorAll('[data-masonry-chips="signage"] [data-masonry-product]:not([data-search-empty]) span')].map((node) => node.textContent).sort(),
    }));
    assert(chips.bar.length > 0, "chips while searching");
    assert.deepEqual(chips.bar, chips.group, "only the group's products");

    // Clearing goes back to the filtered list.
    await page.press(".search-bar input", "Escape");
    await page.waitForTimeout(900);
    cards = await shownCards();
    assert(cards.length > 0 && !outside(cards, "signage").length, "back to the group");
    assert.equal(await page.getAttribute('[data-masonry-filter="signage"]', "aria-current"), "true");

    // No result in the group: a note with "Tìm tất cả", the grid stays; the button searches the whole catalogue.
    await page.unroute("**/api/search");
    await mockApi(page, {});
    await backToTop(page);
    await search(page, "zzqy");
    await page.waitForFunction((text) => document.querySelector(".search-bar__note span")?.textContent === text, COPY.vi.notInGroup, { timeout: 8000 });
    assert.equal(await page.inputValue(".search-bar input"), "zzqy");
    cards = await shownCards();
    assert(cards.length > 0 && !outside(cards, "signage").length, "the grid stays on the group");
    await page.waitForTimeout(4500);
    assert.equal(await page.locator(".search-bar__note").isVisible(), true, "the note waits for the visitor");
    await page.click(`.search-bar__note button:text("${COPY.vi.searchAll}")`);
    await announced(page, /kết quả/);
    await page.waitForTimeout(900);
    cards = await shownCards();
    assert(cards.includes("kiosk-posm-01"), `whole catalogue: ${JSON.stringify(cards)}`);

    // From the root page a rail click keeps the bar; a card page has none.
    await page.goto(PAGE, { waitUntil: "load" });
    await page.waitForSelector(".search-bar", { timeout: 20000 });
    await page.waitForFunction(() => !document.documentElement.classList.contains("route-enter"), null, { timeout: 20000 });
    await page.click('[data-masonry-filter="signage"]');
    await page.waitForTimeout(800);
    assert.deepEqual(await state(), { off: false, hidden: false, slots: true }, "a group picked from the root page");
    await page.goto(`${BASE_URL}/advertising-products/p/kiosk-posm-01/`, { waitUntil: "load" });
    await page.waitForSelector(".search-host", { state: "attached", timeout: 20000 });
    await page.waitForTimeout(600);
    assert.deepEqual(await state(), { off: true, hidden: true, slots: false }, "card page");
    await context.close();
  } finally {
    await browser.close();
  }
});

// advertising-inquiry R2, R3: a query with no exact sample shows near ones and says so; one line above the grid counts what it shows.
const summaryOf = (page) => page.evaluate(() => document.querySelector("[data-masonry-summary]")?.textContent ?? null);
const summaryIs = (page, text) => page.waitForFunction((wanted) => (document.querySelector("[data-masonry-summary]")?.textContent ?? null) === wanted, text, { timeout: 8000 });
const chipCount = (page) => page.locator(".search-bar__chiprow .search-bar__chip").count();
const answer = async (page, api) => { await page.unroute("**/api/search"); await mockApi(page, api); };
const NEAR_IDS = ADVERTISING_CARDS.filter((card) => matchesFilter(card, "signage")).slice(0, 14).map((card) => card.id);

for (const viewport of [WIDE, PHONE]) {
  test(`advertising-inquiry R2, R3 at ${viewport.width}px: near matches are named as such, the line counts the grid, nothing found leaves no line and no chips`, async () => {
    const browser = await launchBrowser();
    try {
      const { context, page } = await open(browser, viewport, PAGE, { ids: NEAR_IDS, score: 0.75 });
      await search(page, "zzqx nha khoa");
      await summaryIs(page, COPY.vi.near(12, "zzqx nha khoa"));
      assert.match(await liveText(page), /12 mẫu gần giống/);
      assert.equal(await page.locator(".masonry-section [data-masonry-summary] ~ a, [data-masonry-summary] a").count(), 0, "no invitation to Zalo on the grid");
      const chip = page.locator(".search-bar__chiprow .search-bar__chip").first();
      const inChip = Number(await chip.locator("sup").textContent());
      await barStill(page);
      await chip.click();
      await summaryIs(page, COPY.vi.near(inChip, "zzqx nha khoa"));

      // Two queries with the same cards: the line follows the query.
      await answer(page, { status: 503 });
      await search(page, "bảng hiệu");
      await announced(page, /cho “bảng hiệu”/);
      const count = Number((await summaryOf(page)).match(/^\d+/)[0]);
      await search(page, "bảng hiệu Vĩnh Long");
      await summaryIs(page, COPY.vi.results(count, "bảng hiệu Vĩnh Long"));

      await answer(page, { ids: [] });
      await search(page, "xqzw vbnk");
      await announced(page, /chưa thấy/);
      await summaryIs(page, null);
      await page.waitForFunction(() => !document.querySelector(".search-bar__chiprow .search-bar__chip"), null, { timeout: 4000 });
      await context.close();
    } finally {
      await browser.close();
    }
  });
}

test("advertising-inquiry R2: matches only outside the group offer the whole catalogue, near ones and with a broken server too", async () => {
  const browser = await launchBrowser();
  try {
    const { context, page } = await open(browser, WIDE, `${PAGE}bien-van-phong/`, { ids: NEAR_IDS, score: 0.75 });
    const noteIs = (text) => page.waitForFunction((wanted) => document.querySelector(".search-bar__note span")?.textContent === wanted, text, { timeout: 8000 });
    await search(page, "zzqx nha khoa");
    await noteIs(COPY.vi.notInGroup);
    assert.equal(await summaryOf(page), null);
    await page.click(`.search-bar__note button:text("${COPY.vi.searchAll}")`);
    await summaryIs(page, COPY.vi.near(12, "zzqx nha khoa"));
    await page.press(".search-bar input", "Escape");
    await summaryIs(page, null);

    await answer(page, { status: 503 });
    await search(page, "gian hàng hội chợ");
    await noteIs(COPY.vi.notInGroup);
    assert.equal(await chipCount(page), 0);
    await context.close();
  } finally {
    await browser.close();
  }
});

for (const viewport of [WIDE, PHONE]) {
  test(`advertising-inquiry R8 at ${viewport.width}px: results name every card under it, a tap on the name opens the card, browsing shows none`, async () => {
    const browser = await launchBrowser();
    try {
      const { context, page } = await open(browser, viewport);
      const names = () => page.evaluate(() => {
        const cards = [...document.querySelectorAll(".masonry-grid .masonry-card")].filter((card) => !card.hidden);
        const boxes = cards.map((card) => ({ card: card.getBoundingClientRect(), name: card.querySelector("figcaption") }));
        return boxes.map(({ card, name }) => {
          const box = name.getBoundingClientRect();
          const under = boxes.filter((other) => Math.abs(other.card.left - card.left) < 2 && other.card.top > card.top).map((other) => other.card.top);
          return { text: name.textContent, shown: name.checkVisibility({ opacityProperty: true }), below: box.top >= card.bottom, clear: box.bottom <= Math.min(Infinity, ...under) };
        });
      });
      assert((await names()).every(({ shown }) => !shown), "browsing keeps the images bare");
      await search(page, "hộp đèn");
      await page.waitForFunction(() => document.querySelector("[data-masonry-summary]"), null, { timeout: 8000 });
      // The cards slide into the new layout, so ask again until every name has its place.
      let found = [];
      const settled = ({ text, shown, below, clear }) => text && shown && below && clear;
      for (const end = Date.now() + 8000; Date.now() < end && !(found.length > 3 && found.every(settled));) found = await names();
      assert(found.length > 3 && found.every(settled), `${found.length} cards, wrong: ${JSON.stringify(found.filter((entry) => !settled(entry)).slice(0, 3))}`);
      // The name is part of the link: what a finger finds on the name is the card's own link.
      await page.waitForFunction(() => {
        const card = [...document.querySelectorAll(".masonry-grid .masonry-card")].find((node) => !node.hidden);
        const name = card.querySelector("figcaption").getBoundingClientRect();
        const link = document.elementFromPoint(name.left + 20, name.top + 8)?.closest("a");
        if (link?.parentElement !== card) return false;
        link.click();
        return true;
      }, null, { timeout: 8000 });
      await page.waitForFunction(() => document.body.classList.contains("is-detail"), null, { timeout: 8000 });
      await context.close();
    } finally {
      await browser.close();
    }
  });
}

test("advertising-inquiry R3 at 360px: a long query is cut, never the words after it, and stays text; one result reads as one", async () => {
  const browser = await launchBrowser();
  try {
    const { context, page } = await open(browser, { ...PHONE, width: 360 }, PAGE, { ids: NEAR_IDS, score: 0.75 });
    const long = `<b>zzqx</b> ${"w".repeat(290)}`;
    await search(page, long);
    await summaryIs(page, COPY.vi.near(12, `${long.slice(0, 60)}…`));
    const line = await page.evaluate(() => {
      const node = document.querySelector("[data-masonry-summary]");
      return { tags: node.children.length, cut: node.scrollWidth > node.clientWidth + 1 || node.scrollHeight > node.clientHeight + 1, overflow: document.documentElement.scrollWidth - innerWidth };
    });
    assert.deepEqual(line, { tags: 0, cut: false, overflow: 0 });
    await context.close();

    const en = await open(browser, WIDE, `${BASE_URL}/en/advertising-products/`, { ids: NEAR_IDS.slice(0, 1) });
    await search(en.page, "zzqx");
    await summaryIs(en.page, "1 result for “zzqx”");
    await en.context.close();
  } finally {
    await browser.close();
  }
});

// Every grey search fits the phone field whole at 360px, in the hero and under the CTA heading (its slot is narrower).
test("search-bar R3 at 360px: every grey search fits the field", async () => {
  const browser = await launchBrowser();
  try {
    for (const [locale, url] of [["vi", PAGE], ["en", `${BASE_URL}/en/advertising-products/`]]) {
      const { context, page } = await open(browser, { width: 360, height: 740, isMobile: true, hasTouch: true }, url);
      await page.waitForFunction(() => document.querySelector(".search-bar__field").clientWidth > 120 && !document.querySelector(".is-stretching"), null, { timeout: 6000 });
      const cut = await page.evaluate((texts) => {
        const hint = document.querySelector(".search-bar__hint").lastElementChild;
        const shown = hint.textContent;
        hint.style.right = `${document.querySelector(".search-bar").clientWidth - document.querySelector("[data-search-dock]").clientWidth}px`;
        const cut = texts.filter((text) => {
          hint.textContent = text;
          return hint.scrollWidth > hint.clientWidth;
        });
        hint.textContent = shown;
        hint.style.right = "";
        return cut;
      }, [...new Set(Object.values(COPY[locale].ghosts).flat())]);
      assert.deepEqual(cut, [], locale);
      await context.close();
    }
  } finally {
    await browser.close();
  }
});
