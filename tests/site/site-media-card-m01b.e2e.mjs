import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { ADVERTISING_CATALOG_ARTIFACT } from "../../.site-output/advertising-products/catalog-artifact.mjs";
import { CROP_CAP } from "../../src/site/masonry/replay.mjs";
import { BASE_URL, VIEWPORTS, frames, launchBrowser, openPage as openHarnessPage, settleTransitions, holdCardSlideshow, MOTION, SOFT } from "./harness.mjs";
// MOTION stays: the strip, hover arrows and drag under test only move with motion on.
// Owner baselines (16:9 frame and its 1px stability, hover shade gradient, no-zoom transform, per-frame strip sampling) run only in the soft gate (TT_SOFT=1).
// Manual media navigation is under test here: hold the card slideshow (harness holdCardSlideshow).
const openPage = async (...args) => {
  const opened = await openHarnessPage(...args);
  await holdCardSlideshow(opened.context);
  return opened;
};

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const fixtureId = "signage-raised-letters-37";
const videoId = `${fixtureId}-synthetic-video`;
const fixturePrefix = "/__site_media_card_fixture__/";
const clip = path.join(root, "tests/site/fixtures/site-media-card-clip-audio-3x2.mp4");
const poster = path.join(root, "tests/site/fixtures/site-media-card-poster-3x2.webp");
const wideClip = path.join(root, "tests/site/fixtures/site-media-card-clip-audio.mp4");
const widePoster = path.join(root, "tests/site/fixtures/site-media-card-poster.webp");
const wideFixtureId = "signage-raised-letters-08";
const outputDir = process.env.SITE_MEDIA_OUTPUT_DIR;

// The card fixture drops the temporary media (the temporary media sets a video as the cover of card 06), keeping only the legacy image as cover like the canonical artifact.
function legacyFixtureArtifact() {
  const artifact = structuredClone(ADVERTISING_CATALOG_ARTIFACT);
  const card = artifact.cards.find((item) => item.id === fixtureId);
  assert(card, "fixture source card exists");
  card.mediaItems = card.mediaItems.filter((item) => item.id === fixtureId);
  card.coverMediaId = fixtureId;
  return artifact;
}

function fixtureArtifact(videoCover = false) {
  const artifact = legacyFixtureArtifact();
  const card = artifact.cards.find((item) => item.id === fixtureId);
  card.mediaItems.push({
    id: videoId,
    kind: "video",
    src: `${fixturePrefix}clip-audio-3x2.mp4`,
    sourceId: "m00b:test-only:clip-audio-3x2",
    source: "M00b sealed synthetic fixture",
    sha256: "363907eb9b7c8da2af83cd672087ce0e2d1942e4f7a30350b06ec2583aba4ef4",
    provenance: "Synthetic test-only fixture, not public project media.",
    width: 480,
    height: 320,
    posterSrc: `${fixturePrefix}poster-3x2.webp`,
    posterWidth: 480,
    posterHeight: 320,
    durationSeconds: 3,
    hasAudio: true,
    altVi: "Video kiểm thử tổng hợp",
    altEn: "Synthetic test video",
  });
  if (videoCover) card.coverMediaId = videoId;
  return artifact;
}

function wideFixtureArtifact() {
  const artifact = structuredClone(ADVERTISING_CATALOG_ARTIFACT);
  const card = artifact.cards.find((item) => item.id === wideFixtureId);
  assert(card && card.media.width === 3072 && card.media.height === 3072);
  const image = {
    ...card.mediaItems[0], id: `${wideFixtureId}-wide-image`, kind: "image",
    src: `${fixturePrefix}poster.webp`, width: 640, height: 360,
    sourceId: "m01d:test-only:poster", source: "M00b sealed synthetic fixture",
    sha256: "5e55b48ce48a2de66737178f32d9c19b1c175dabb4d312a7d05ef7d0e9b853ba",
    provenance: "Synthetic test-only fixture, not public media.",
  };
  const video = {
    ...image, id: `${wideFixtureId}-wide-video`, kind: "video",
    src: `${fixturePrefix}clip-audio.mp4`, sourceId: "m01d:test-only:clip",
    sha256: "853e4939e6a4627cc7777665283b2affab189132243974a4777f5a955338e827",
    posterSrc: image.src, posterWidth: 640, posterHeight: 360,
    durationSeconds: 3, hasAudio: true,
  };
  card.mediaItems = [video, image];
  card.coverMediaId = video.id;
  return artifact;
}

async function wideFrame(card) {
  return card.evaluate((node) => {
    const rect = node.querySelector(".card-media").getBoundingClientRect();
    const legacy = node.querySelector(".card-media > img:not([data-masonry-media-item])");
    return { x: rect.x + scrollX, y: rect.y + scrollY, width: rect.width, height: rect.height,
      legacyHidden: legacy.hidden, legacyDisplay: getComputedStyle(legacy).display,
      activeId: node.dataset.masonryActiveMediaId };
  });
}

async function stableWideFrame(card) {
  let previous = null;
  let stable = 0;
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const current = await wideFrame(card);
    stable = previous && ["x", "y", "width", "height"].every((key) => Math.abs(current[key] - previous[key]) <= 0.5)
      ? stable + 1 : 0;
    if (stable >= 5) return current;
    previous = current;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error("M01d frame did not settle before measurement");
}

function assertWideFrame(frame, label) {
  assert(frame.legacyHidden && frame.legacyDisplay === "none", `${label} keeps square legacy metadata invisible: ${JSON.stringify(frame)}`);
  if (SOFT) {
    assert(Math.abs(frame.height - frame.width * 9 / 16) <= 1,
      `${label} media frame must use 16:9 authored cover: ${JSON.stringify(frame)}`);
  }
}

function assertStableWideFrame(before, after, label) {
  if (SOFT) {
    for (const key of ["x", "y", "width", "height"]) {
      assert(Math.abs(before[key] - after[key]) <= 1,
        `${label} ${key} moved over 1 CSS px: ${JSON.stringify({ before, after })}`);
    }
  }
  assertWideFrame(after, label);
}

function manyImageArtifact() {
  const artifact = legacyFixtureArtifact();
  const card = artifact.cards.find((item) => item.id === fixtureId);
  const cover = card.mediaItems[0];
  card.mediaItems = Array.from({ length: 11 }, (_, index) => index === 0 ? cover : {
    ...cover,
    id: `${fixtureId}-image-${index + 1}`,
    src: `${cover.src}?m01b-r5=${index + 1}`,
    sourceId: `${cover.sourceId}:test-only:${index + 1}`,
  });
  card.coverMediaId = cover.id;
  return artifact;
}

// failureRoutes: routes that win over the fixture route, installed before the page loads: a card sitting whole on a page at rest loads the media
// beside the viewed one by itself (media-card R5), so a failure installed after setup would come too late.
async function setup(page, locale, videoCover = false, failureRoutes = async () => {}) {
  await page.route(`**${fixturePrefix}*`, async (route) => {
    const file = route.request().url().endsWith(".mp4") ? clip : poster;
    if (file === clip) await new Promise((resolve) => setTimeout(resolve, 400));
    await route.fulfill({ path: file, contentType: file === clip ? "video/mp4" : "image/webp" });
  });
  await failureRoutes(page);
  await page.addInitScript((artifact) => { window.__TT_ADVERTISING_ARTIFACT__ = artifact; }, fixtureArtifact(videoCover));
  await page.goto(`${BASE_URL}${locale === "en" ? "/en" : ""}/advertising-products/?category=signage-raised-letters`, { waitUntil: "domcontentloaded" });
  // Direct-load veil blocks pointer input until the page finishes mounting.
  await page.waitForFunction(() => !document.documentElement.classList.contains("route-enter"));
  await page.waitForFunction(() => Boolean(window.TruongThinhMasonry?.getAdapter?.()));
  await page.evaluate((id) => window.TruongThinhMasonry.getAdapter().ensurePhoto(id), fixtureId);
  const card = page.locator(`[data-masonry-card="${fixtureId}"]`);
  await card.scrollIntoViewIfNeeded();
  await page.waitForTimeout(450);
  await card.locator("img").first().waitFor({ state: "visible" });
  return card;
}

async function setupSingleton(page, item) {
  const artifact = fixtureArtifact();
  const record = artifact.cards.find((card) => card.id === fixtureId);
  record.mediaItems = [item];
  record.coverMediaId = item.id;
  await page.route(`**${fixturePrefix}*`, (route) => {
    const file = route.request().url().endsWith(".mp4") ? clip : poster;
    return route.fulfill({ path: file, contentType: file === clip ? "video/mp4" : "image/webp" });
  });
  await page.addInitScript((value) => { window.__TT_ADVERTISING_ARTIFACT__ = value; }, artifact);
  await page.goto(`${BASE_URL}/en/advertising-products/?category=signage-raised-letters`, { waitUntil: "domcontentloaded" });
  // Direct-load veil blocks pointer input until the page finishes mounting.
  await page.waitForFunction(() => !document.documentElement.classList.contains("route-enter"));
  await page.waitForFunction(() => Boolean(window.TruongThinhMasonry?.getAdapter?.()));
  await page.evaluate((id) => window.TruongThinhMasonry.getAdapter().ensurePhoto(id), fixtureId);
  const card = page.locator(`[data-masonry-card="${fixtureId}"]`);
  await card.scrollIntoViewIfNeeded();
  return card;
}

async function setupMany(page, locale) {
  await page.addInitScript((artifact) => { window.__TT_ADVERTISING_ARTIFACT__ = artifact; }, manyImageArtifact());
  await page.goto(`${BASE_URL}${locale === "en" ? "/en" : ""}/advertising-products/?category=signage-raised-letters`, { waitUntil: "domcontentloaded" });
  // Direct-load veil blocks pointer input until the page finishes mounting.
  await page.waitForFunction(() => !document.documentElement.classList.contains("route-enter"));
  await page.waitForFunction(() => Boolean(window.TruongThinhMasonry?.getAdapter?.()));
  await page.evaluate((id) => window.TruongThinhMasonry.getAdapter().ensurePhoto(id), fixtureId);
  const card = page.locator(`[data-masonry-card="${fixtureId}"]`);
  await card.locator("img").first().waitFor({ state: "visible" });
  await card.evaluate(async (node) => {
    const cta = document.querySelector("[data-masonry-grid-cta]");
    const controls = [...node.querySelectorAll("[data-masonry-media-count]")];
    if (!cta || controls.length !== 1) throw new Error("many-media CTA or numeric counter is missing");
    let previous = null;
    let stable = 0;
    for (let frame = 0; frame < 100; frame++) {
      node.scrollIntoView({ block: "center", behavior: "instant" });
      await new Promise(requestAnimationFrame);
      const rect = node.getBoundingClientRect();
      const boxes = [rect, cta.getBoundingClientRect(), ...controls.map((button) => button.getBoundingClientRect())];
      const current = [scrollY, ...boxes.flatMap((box) => [box.top, box.left, box.width, box.height])];
      stable = previous && current.every((value, index) => Math.abs(value - previous[index]) <= 0.5)
        ? stable + 1 : 0;
      if (stable >= 4 && rect.top >= 90 && rect.bottom <= innerHeight - 10) return;
      previous = current;
    }
    throw new Error(`many-media card, CTA, or controls did not settle inside the visible viewport: ${JSON.stringify({ previous, viewportHeight: innerHeight })}`);
  });
  return card;
}

// Horizontal-push media change 0.9s (media-card R3): wait for every finite animation in the card to finish before measuring the static state.
function settlePush(card) {
  return card.evaluate((node) => Promise.all(node.getAnimations({ subtree: true })
    .filter((animation) => animation.effect?.getComputedTiming().endTime !== Infinity)
    .map((animation) => animation.finished.catch(() => {}))));
}

async function visibleSwipePoints(card) {
  await card.scrollIntoViewIfNeeded();
  return card.evaluate((node) => {
    const link = node.querySelector(":scope > a");
    const rect = node.querySelector(".card-media").getBoundingClientRect();
    const y = rect.top + Math.min(rect.height / 2, 120);
    const x1 = rect.left + rect.width * 0.78;
    const x2 = rect.left + rect.width * 0.22;
    const hit1 = document.elementFromPoint(x1, y);
    const hit2 = document.elementFromPoint(x2, y);
    return { x1, x2, y, width: rect.width,
      visible: x1 >= 0 && x2 < innerWidth && y >= 0 && y < innerHeight,
      hitsLink: Boolean(hit1 && hit2 && link.contains(hit1) && link.contains(hit2)) };
  });
}

async function clickCardBody(card, label) {
  await card.scrollIntoViewIfNeeded();
  const link = card.locator(":scope > a");
  const hit = await link.evaluate((node) => {
    const rect = node.getBoundingClientRect();
    const candidates = [
      { x: rect.width * 0.5, y: rect.height * 0.5 },
      { x: rect.width * 0.7, y: rect.height * 0.5 },
      { x: rect.width * 0.3, y: rect.height * 0.5 },
      { x: rect.width * 0.5, y: rect.height * 0.7 },
      { x: rect.width * 0.5, y: Math.min(24, rect.height * 0.25) },
    ];
    for (const point of candidates) {
      const target = document.elementFromPoint(rect.left + point.x, rect.top + point.y);
      if (target && node.contains(target) && !target.closest("button")) {
        return { point, rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
          target: { tag: target.tagName, className: String(target.className) } };
      }
    }
    return { point: null, rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
      target: null };
  });
  assert(hit.point, `card body click needs a visible link target: ${JSON.stringify(hit)}`);
  if (outputDir) await writeFile(path.join(outputDir, `body-hit-${label}.json`), JSON.stringify(hit, null, 2));
  await link.click({ position: hit.point, timeout: 5_000 });
  return hit;
}

async function pointerSwipe(link, from, to, y, pointerId) {
  return link.evaluate((node, point) => {
    const options = { bubbles: true, cancelable: true, pointerId: point.pointerId,
      pointerType: "mouse", isPrimary: true, clientY: point.y };
    node.dispatchEvent(new PointerEvent("pointerdown", { ...options, clientX: point.from }));
    node.dispatchEvent(new PointerEvent("pointerup", { ...options, clientX: point.to }));
    return node.parentElement.dataset.masonryActiveMediaId;
  }, { from, to, y, pointerId });
}

async function run(viewport, touch, locale) {
  const browser = await launchBrowser();
  const { context, page } = await openPage(browser, viewport, { ...MOTION, hasTouch: touch, isMobile: touch });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  try {
    const card = await setup(page, locale);
    await page.evaluate(() => window.TruongThinhMasonry.getAdapter().ensurePhoto("signage-raised-letters-15"));
    assert.equal(await page.locator('[data-masonry-card="signage-raised-letters-15"] [data-masonry-media-indicator]').count(), 0,
      "image-only public card retains legacy UI");
    const legacyState = await page.locator('[data-masonry-card="signage-raised-letters-15"]').evaluate((node) => {
      const image = node.querySelector(".card-media > img");
      return { activeId: node.dataset.masonryActiveMediaId || null,
        layers: node.querySelectorAll("[data-masonry-media-item]").length,
        imageHidden: image?.hidden, imageDisplay: image && getComputedStyle(image).display };
    });
    assert(legacyState.activeId === null && legacyState.layers === 0
      && !legacyState.imageHidden && legacyState.imageDisplay === "block",
    `image-only public card keeps the legacy renderer: ${JSON.stringify(legacyState)}`);
    await card.scrollIntoViewIfNeeded();
    await page.waitForTimeout(450);
    const before = await card.evaluate((node) => {
      const rect = node.getBoundingClientRect();
      return { id: node.dataset.masonryActiveMediaId || null,
        rect: { width: rect.width, height: rect.height },
        url: location.href,
        photo: (new URL(location.href).pathname.match(/\/p\/([^/]+)\/$/)?.[1] ?? null) };
    });
    assert.equal(before.photo, null, "carousel starts in grid");
    assert.equal(await card.locator("[data-masonry-media-indicator]").count(), 1, "multi-media indicator exists");
    assert.equal(await card.locator('[data-masonry-media-select][aria-current="true"]').count(), 1,
      "one carousel dot is selected");
    if (touch) {
      const box = await card.locator(".card-media").evaluate(async (node) => {
        let previous = null;
        let stable = 0;
        for (let frame = 0; frame < 80; frame++) {
          await new Promise(requestAnimationFrame);
          const rect = node.getBoundingClientRect();
          const current = { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
          stable = previous && Object.keys(current).every((key) => Math.abs(current[key] - previous[key]) <= 0.5) ? stable + 1 : 0;
          if (stable >= 4 && rect.bottom > 0 && rect.top < innerHeight) return current;
          previous = current;
        }
        throw new Error("swipe media rect did not settle inside the visible viewport");
      });
      assert(box && box.width > 100, "swipe media has geometry");
      const client = await context.newCDPSession(page);
      const y = box.y + Math.min(box.height / 2, 120);
      const x1 = box.x + box.width * 0.78;
      const x2 = box.x + box.width * 0.22;
      const hit = await page.evaluate(({ x, y, id }) => {
        const link = document.querySelector(`[data-masonry-card="${id}"] > a`);
        const target = document.elementFromPoint(x, y);
        return { insideLink: Boolean(target && link?.contains(target)), visible: x >= 0 && x < innerWidth && y >= 0 && y < innerHeight };
      }, { x: x1, y, id: fixtureId });
      assert(hit.visible && hit.insideLink, `swipe must start on visible card link: ${JSON.stringify({ box, hit })}`);
      await client.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: x1, y, id: 1 }] });
      await client.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x2, y, id: 1 }] });
      await client.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      await page.waitForTimeout(150);
      assert.equal(await card.getAttribute("data-masonry-active-media-id"), videoId,
        "swipe must select video");
    } else {
      await card.locator(`[data-masonry-media-select="${videoId}"]`).click();
    }
    await page.waitForFunction(({ cardId, mediaId }) => document.querySelector(`[data-masonry-card="${cardId}"]`)?.dataset.masonryActiveMediaId === mediaId,
      { cardId: fixtureId, mediaId: videoId }, { timeout: 5_000 });
    const loadingGeometry = await card.evaluate((node) => {
      const frame = node.querySelector(".card-media").getBoundingClientRect();
      const spinner = node.querySelector("[data-masonry-media-loading]");
      const rect = spinner.getBoundingClientRect();
      // The card at rest may already have loaded the video beside the viewed media (media-card R5): then no loading circle shows.
      const video = node.querySelector(`video[data-masonry-media-item]`);
      return { ready: Boolean(video && video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA), visible: !spinner.hidden,
        withinFrame: rect.left >= frame.left && rect.right <= frame.right && rect.top >= frame.top && rect.bottom <= frame.bottom };
    });
    assert(loadingGeometry.ready ? !loadingGeometry.visible : loadingGeometry.visible && loadingGeometry.withinFrame,
      `loading circle shows inside the media frame while the video loads: ${JSON.stringify(loadingGeometry)}`);
    await card.locator("[data-masonry-media-loading]").waitFor({ state: "hidden" });
    const after = await card.evaluate((node) => {
      const rect = node.getBoundingClientRect();
      const video = node.querySelector("video");
      return { id: node.dataset.masonryActiveMediaId,
        rect: { width: rect.width, height: rect.height },
        video: video ? { muted: video.muted, poster: video.poster, src: video.currentSrc || video.src } : null,
        url: location.href,
        photo: (new URL(location.href).pathname.match(/\/p\/([^/]+)\/$/)?.[1] ?? null) };
    });
    assert.equal(after.photo, null, "media change does not open detail");
    assert.equal(after.url, before.url, "media change does not alter route");
    assert(Math.abs(after.rect.width - before.rect.width) <= 1 && Math.abs(after.rect.height - before.rect.height) <= 1,
      "media change preserves card geometry");
    assert(after.video?.muted && after.video.poster.endsWith("poster-3x2.webp") && after.video.src.endsWith("clip-audio-3x2.mp4"),
      "video keeps poster, source and grid mute");
    await settlePush(card);
    const dimensions = await card.evaluate(async (node) => {
      const cover = node.querySelector(`[data-masonry-media-item="${node.dataset.masonryCard}"]`);
      const video = node.querySelector("video");
      const poster = new Image();
      await new Promise((resolve, reject) => {
        poster.onload = resolve;
        poster.onerror = reject;
        poster.src = video.poster;
      });
      const frame = node.querySelector(".card-media").getBoundingClientRect();
      const rect = video.getBoundingClientRect();
      return { cover: { width: cover.naturalWidth, height: cover.naturalHeight },
        video: { width: video.videoWidth, height: video.videoHeight },
        poster: { width: poster.naturalWidth, height: poster.naturalHeight },
        fit: getComputedStyle(video).objectFit,
        frame: { left: frame.left, top: frame.top, right: frame.right, bottom: frame.bottom },
        videoRect: { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom } };
    });
    // The main grid may trim a card at the bottom of a column by up to CROP_CAP of its media height; the video then
    // covers the shorter frame (advertising-masonry R5). Random card order puts the fixture there on some loads.
    const videoWidth = dimensions.videoRect.right - dimensions.videoRect.left;
    const videoHeight = dimensions.videoRect.bottom - dimensions.videoRect.top;
    const fullHeight = videoWidth * dimensions.video.height / dimensions.video.width;
    const trimmed = videoHeight < fullHeight - 1;
    const heightFits = videoHeight <= fullHeight + 1 && videoHeight >= fullHeight * (1 - CROP_CAP) - 1
      && (!trimmed || dimensions.fit === "cover");
    const withinFrame = dimensions.videoRect.left >= dimensions.frame.left - 1
      && dimensions.videoRect.top >= dimensions.frame.top - 1
      && dimensions.videoRect.right <= dimensions.frame.right + 1
      && dimensions.videoRect.bottom <= dimensions.frame.bottom + 1;
    if (outputDir) await writeFile(path.join(outputDir, `media-ratio-${locale}.json`),
      JSON.stringify({ dimensions, beforeRect: before.rect, afterRect: after.rect, withinFrame }, null, 2));
    assert(dimensions.cover.width > 0 && dimensions.video.width > 0 && dimensions.poster.width > 0
      // Responsive variants round each side to whole pixels, so compare the ratio within that rounding.
      && Math.abs(dimensions.cover.width / dimensions.cover.height - dimensions.video.width / dimensions.video.height) < 0.01
      && Math.abs(dimensions.cover.width / dimensions.cover.height - dimensions.poster.width / dimensions.poster.height) < 0.01
      && withinFrame
      && heightFits,
    `actual image, video, poster ratios must match, cropped only by a grid trim (trimmed ${trimmed}): ${JSON.stringify(dimensions)}`);
    assert.equal(await card.locator(`[data-masonry-media-select="${videoId}"][aria-current="true"]`).count(), 1,
      "video indicator tracks active media");
    assert.deepEqual(errors, [], "no runtime page errors");
    if (touch) await page.waitForTimeout(450);
    await clickCardBody(card, `run-${locale}`);
    await page.waitForURL((next) => (next.pathname.match(/\/p\/([^/]+)\/$/)?.[1] ?? null) === fixtureId);
    return { before, after, dimensions };
  } finally { await context.close(); await browser.close(); }
}

test("M01b desktop synthetic card changes media without detail navigation", async () => {
  const result = await run(VIEWPORTS.desktop, false, "en");
  assert.equal(result.after.id, videoId);
});

test("M01b mobile synthetic card swipe changes media without detail navigation", async () => {
  const result = await run(VIEWPORTS.phone, true, "vi");
  assert.equal(result.after.id, videoId);
});

test("M01b swipe suppresses its click but permits a fresh pointer tap", async () => {
  const browser = await launchBrowser();
  const { page } = await openPage(browser, VIEWPORTS.desktop, MOTION);
  try {
    const card = await setup(page, "en");
    const link = card.locator(":scope > a");
    const point = await visibleSwipePoints(card);
    assert(point.visible && point.hitsLink && point.width > 100, `gesture target must be visible: ${JSON.stringify(point)}`);
    await card.evaluate((node) => {
      window.__m01bBubbledClicks = 0;
      node.addEventListener("click", () => { window.__m01bBubbledClicks += 1; });
    });
    const initialUrl = page.url();
    assert.equal(await pointerSwipe(link, point.x1, point.x2, point.y, 31), videoId);
    const compatibility = await link.evaluate((node) => {
      const event = new MouseEvent("click", { bubbles: true, cancelable: true, detail: 1 });
      node.dispatchEvent(event);
      return { prevented: event.defaultPrevented, bubbled: window.__m01bBubbledClicks, url: location.href };
    });
    assert(compatibility.prevented && compatibility.bubbled === 0 && compatibility.url === initialUrl,
      `same-gesture compatibility click must be suppressed: ${JSON.stringify(compatibility)}`);
    assert.equal(await pointerSwipe(link, point.x2, point.x1, point.y, 32), fixtureId);
    const beforeHistory = await page.evaluate(() => history.length);
    const freshTap = await link.evaluate((node, { x, y }) => {
      const started = performance.now();
      const options = { bubbles: true, cancelable: true, pointerId: 33,
        pointerType: "mouse", isPrimary: true, clientX: x, clientY: y };
      node.dispatchEvent(new PointerEvent("pointerdown", options));
      node.dispatchEvent(new PointerEvent("pointerup", options));
      const event = new MouseEvent("click", { bubbles: true, cancelable: true, detail: 1 });
      node.dispatchEvent(event);
      return { prevented: event.defaultPrevented, bubbled: window.__m01bBubbledClicks,
        elapsedMs: performance.now() - started,
        activeId: node.parentElement.dataset.masonryActiveMediaId };
    }, { x: point.x1, y: point.y });
    assert(freshTap.elapsedMs < 400 && freshTap.bubbled === 1 && freshTap.activeId === fixtureId,
      `new pointer gesture within suppression window must activate detail: ${JSON.stringify(freshTap)}`);
    await page.waitForURL((next) => (next.pathname.match(/\/p\/([^/]+)\/$/)?.[1] ?? null) === fixtureId);
    assert.equal(await page.evaluate(() => history.length), beforeHistory + 1,
      "fresh pointer tap opens detail exactly once");
  } finally { await browser.close(); }
});

test("M01b keyboard click after swipe is not suppressed", async () => {
  const browser = await launchBrowser();
  const { page } = await openPage(browser, VIEWPORTS.desktop, MOTION);
  try {
    const card = await setup(page, "en");
    const link = card.locator(":scope > a");
    const point = await visibleSwipePoints(card);
    assert(point.visible && point.hitsLink, `keyboard case must start on visible card: ${JSON.stringify(point)}`);
    await card.evaluate((node) => {
      window.__m01bBubbledClicks = 0;
      node.addEventListener("click", () => { window.__m01bBubbledClicks += 1; });
    });
    assert.equal(await pointerSwipe(link, point.x1, point.x2, point.y, 41), videoId);
    const keyboard = await link.evaluate((node) => {
      const event = new MouseEvent("click", { bubbles: true, cancelable: true, detail: 0 });
      node.dispatchEvent(event);
      return { prevented: event.defaultPrevented, bubbled: window.__m01bBubbledClicks,
        activeId: node.parentElement.dataset.masonryActiveMediaId };
    });
    assert(keyboard.bubbled === 1 && keyboard.activeId === videoId,
      `keyboard activation must bypass swipe suppression: ${JSON.stringify(keyboard)}`);
    await page.waitForURL((next) => (next.pathname.match(/\/p\/([^/]+)\/$/)?.[1] ?? null) === fixtureId);
  } finally { await browser.close(); }
});

test("M01b a newer swipe keeps its click guard past an older timeout", async () => {
  const browser = await launchBrowser();
  const { page } = await openPage(browser, VIEWPORTS.desktop, MOTION);
  try {
    const card = await setup(page, "en");
    const link = card.locator(":scope > a");
    const point = await visibleSwipePoints(card);
    assert(point.visible && point.hitsLink, `timed gesture must start on visible card: ${JSON.stringify(point)}`);
    await card.evaluate((node) => {
      window.__m01bBubbledClicks = 0;
      node.addEventListener("click", () => { window.__m01bBubbledClicks += 1; });
    });
    // Stopped, not only faked: a slow machine's real time would run out the newer swipe's 400ms before the click.
    await page.clock.install({ time: 0 });
    await page.clock.pauseAt(1_000);
    assert.equal(await pointerSwipe(link, point.x1, point.x2, point.y, 51), videoId);
    await page.clock.runFor(280);
    assert.equal(await pointerSwipe(link, point.x2, point.x1, point.y, 52), fixtureId);
    await page.clock.runFor(150);
    const compatibility = await link.evaluate((node) => {
      const event = new MouseEvent("click", { bubbles: true, cancelable: true, detail: 1 });
      node.dispatchEvent(event);
      return { prevented: event.defaultPrevented, bubbled: window.__m01bBubbledClicks,
        activeId: node.parentElement.dataset.masonryActiveMediaId,
        photo: (new URL(location.href).pathname.match(/\/p\/([^/]+)\/$/)?.[1] ?? null) };
    });
    assert(compatibility.prevented && compatibility.bubbled === 0
      && compatibility.activeId === fixtureId && compatibility.photo === null,
    `newer swipe keeps its own 400ms click guard: ${JSON.stringify(compatibility)}`);
  } finally { await browser.close(); }
});

test("M01b touch swipe click stays blocked and a new touch tap opens detail", async () => {
  const browser = await launchBrowser();
  const { context, page } = await openPage(browser, VIEWPORTS.phone, MOTION);
  try {
    const card = await setup(page, "vi");
    const link = card.locator(":scope > a");
    const point = await visibleSwipePoints(card);
    assert(point.visible && point.hitsLink, `touch gesture must start on visible card: ${JSON.stringify(point)}`);
    await card.evaluate((node) => {
      window.__m01bBubbledClicks = 0;
      node.addEventListener("click", () => { window.__m01bBubbledClicks += 1; });
    });
    // Real CDP touch creates the pointer events the runtime listens to.
    const client = await context.newCDPSession(page);
    const touchPath = async (from, to, id) => {
      await client.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: from, y: point.y, id }] });
      // The finger rests before it lifts: Chromium swallows a tap that stops a fling. Touch ids go up to 31.
      for (const x of to === from ? [] : [to, to, to + 1]) {
        await client.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: point.y, id }] });
        await frames(page, 1);
      }
      await client.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    };
    const swipeTouch = async (from, to, id) => {
      await touchPath(from, to, id);
      return link.evaluate((node) => node.parentElement.dataset.masonryActiveMediaId);
    };
    assert.equal(await swipeTouch(point.x1, point.x2, 1), videoId);
    const compatibility = await link.evaluate((node) => {
      const event = new MouseEvent("click", { bubbles: true, cancelable: true, detail: 1 });
      node.dispatchEvent(event);
      return { prevented: event.defaultPrevented, bubbled: window.__m01bBubbledClicks };
    });
    assert(compatibility.prevented && compatibility.bubbled === 0,
      `touch swipe compatibility click must be suppressed: ${JSON.stringify(compatibility)}`);
    assert.equal(await swipeTouch(point.x2, point.x1, 2), fixtureId);
    // A new tap within the old 400ms guard must still open the detail of the active media.
    await touchPath(point.x1, point.x1, 3);
    await page.waitForURL((next) => (next.pathname.match(/\/p\/([^/]+)\/$/)?.[1] ?? null) === fixtureId);
  } finally { await context.close(); await browser.close(); }
});

test("M01b synthetic video cover starts muted with poster", async () => {
  const browser = await launchBrowser();
  const { page } = await openPage(browser, VIEWPORTS.desktop, MOTION);
  let releaseVideo = () => {};
  const videoGate = new Promise((resolve) => { releaseVideo = resolve; });
  try {
    await page.route(`**${fixturePrefix}*`, async (route) => {
      const file = route.request().url().endsWith(".mp4") ? clip : poster;
      if (file === clip) await videoGate;
      await route.fulfill({ path: file, contentType: file === clip ? "video/mp4" : "image/webp" });
    });
    await page.addInitScript((artifact) => { window.__TT_ADVERTISING_ARTIFACT__ = artifact; }, fixtureArtifact(true));
    await page.goto(`${BASE_URL}/en/advertising-products/?category=signage-raised-letters`, { waitUntil: "domcontentloaded" });
    // Direct-load veil blocks pointer input until the page finishes mounting.
    await page.waitForFunction(() => !document.documentElement.classList.contains("route-enter"));
    await page.waitForFunction(() => Boolean(window.TruongThinhMasonry?.getAdapter?.()));
    await page.evaluate((id) => window.TruongThinhMasonry.getAdapter().ensurePhoto(id), fixtureId);
    const card = page.locator(`[data-masonry-card="${fixtureId}"]`);
    await card.scrollIntoViewIfNeeded();
    await page.waitForTimeout(250);
    assert.equal(await card.getAttribute("data-masonry-active-media-id"), videoId);
    const video = card.locator("video");
    assert.equal(await video.evaluate((node) => node.muted), true);
    assert((await video.getAttribute("poster")).endsWith("poster-3x2.webp"));
    const beforeVideoReady = await card.evaluate((node) => {
      const frame = node.querySelector(".card-media").getBoundingClientRect();
      const legacy = node.querySelector("img");
      const oldRect = legacy.getBoundingClientRect();
      const active = node.querySelector("video");
      const activeRect = active.getBoundingClientRect();
      return { mediaLoaded: node.dataset.masonryMediaLoaded || null,
        legacyHidden: legacy.hidden, legacyDisplay: getComputedStyle(legacy).display,
        legacyRect: { width: oldRect.width, height: oldRect.height },
        videoReadyState: active.readyState,
        frame: { left: frame.left, top: frame.top, right: frame.right, bottom: frame.bottom },
        videoRect: { left: activeRect.left, top: activeRect.top, right: activeRect.right, bottom: activeRect.bottom } };
    });
    const slack = 1;
    const withinFrame = beforeVideoReady.videoRect.left >= beforeVideoReady.frame.left - slack
      && beforeVideoReady.videoRect.top >= beforeVideoReady.frame.top - slack
      && beforeVideoReady.videoRect.right <= beforeVideoReady.frame.right + slack
      && beforeVideoReady.videoRect.bottom <= beforeVideoReady.frame.bottom + slack;
    assert(beforeVideoReady.legacyHidden && beforeVideoReady.legacyDisplay === "none"
      && beforeVideoReady.legacyRect.width === 0 && beforeVideoReady.legacyRect.height === 0
      && withinFrame && beforeVideoReady.videoReadyState < 2 && beforeVideoReady.mediaLoaded !== "true",
    `video cover must own its frame and loading state: ${JSON.stringify(beforeVideoReady)}`);
    releaseVideo();
    await page.waitForFunction((id) => {
      const node = document.querySelector(`[data-masonry-card="${id}"]`);
      return node?.querySelector("video")?.readyState >= 2 && node.dataset.masonryMediaLoaded === "true";
    }, fixtureId);
  } finally { releaseVideo(); await browser.close(); }
});

test("M01b explicit singleton video cover renders without a carousel", async () => {
  const browser = await launchBrowser();
  const { page } = await openPage(browser, VIEWPORTS.desktop, MOTION);
  try {
    const video = fixtureArtifact(true).cards.find((card) => card.id === fixtureId).mediaItems
      .find((media) => media.id === videoId);
    assert(video);
    const card = await setupSingleton(page, video);
    await page.waitForFunction((id) => {
      const node = document.querySelector(`[data-masonry-card="${id}"]`);
      return node?.querySelector("video")?.readyState >= 2;
    }, fixtureId, { timeout: 3_000 }).catch(() => {});
    const state = await card.evaluate((node) => {
      const legacy = node.querySelector(".card-media > img:not([data-masonry-media-item])");
      const active = node.querySelector("video");
      const frame = node.querySelector(".card-media").getBoundingClientRect();
      const rect = active?.getBoundingClientRect();
      return { activeId: node.dataset.masonryActiveMediaId || null,
        legacyHidden: legacy?.hidden, legacyDisplay: legacy && getComputedStyle(legacy).display,
        legacyWidth: legacy?.getBoundingClientRect().width,
        videoReady: active?.readyState >= 2, videoMuted: active?.muted,
        videoWidth: active?.videoWidth, videoHeight: active?.videoHeight,
        poster: active?.poster,
        mediaLoaded: node.dataset.masonryMediaLoaded || null,
        indicatorCount: node.querySelectorAll("[data-masonry-media-indicator], [data-masonry-media-select]").length,
        withinFrame: Boolean(rect && rect.left >= frame.left - 1 && rect.top >= frame.top - 1
          && rect.right <= frame.right + 1 && rect.bottom <= frame.bottom + 1) };
    });
    if (outputDir) await writeFile(path.join(outputDir, "singleton-video-state.json"), JSON.stringify(state, null, 2));
    assert(state.activeId === videoId && state.legacyHidden && state.legacyDisplay === "none"
      && state.legacyWidth === 0 && state.videoReady && state.videoMuted
      && state.videoWidth === 480 && state.videoHeight === 320
      && state.poster.endsWith("poster-3x2.webp")
      // A video singleton has no pill row: no dots (media-card R2, owner 2026-11-10).
      && state.mediaLoaded === "true" && state.indicatorCount === 0
      && state.withinFrame, `singleton video state: ${JSON.stringify(state)}`);
    await clickCardBody(card, "singleton-video");
    await page.waitForURL((next) => (next.pathname.match(/\/p\/([^/]+)\/$/)?.[1] ?? null) === fixtureId);
  } finally { await browser.close(); }
});

// R5: a card with only a video, where the video and poster both fail: the skeleton does not run forever but shows the error mark; detail does the same.
test("M01b video-only card with failed video and poster shows the load-error indicator in card and detail", async () => {
  const browser = await launchBrowser();
  const { page } = await openPage(browser, VIEWPORTS.desktop, MOTION);
  try {
    const video = fixtureArtifact(true).cards.find((card) => card.id === fixtureId).mediaItems
      .find((media) => media.id === videoId);
    const card = await setupSingleton(page, { ...video, src: "/__missing_media__/clip.mp4",
      posterSrc: "/__missing_media__/poster.webp" });
    await page.waitForFunction((id) => document.querySelector(`[data-masonry-card="${id}"] .card-media`)
      ?.classList.contains("is-media-error"), fixtureId, { timeout: 5_000 });
    await page.waitForTimeout(300);
    const state = await card.evaluate((node) => ({
      skeleton: Boolean(node.querySelector("[data-masonry-loading-skeleton]")),
      status: node.querySelector("[data-masonry-media-loading]").getAttribute("aria-label"),
    }));
    assert.deepEqual(state, { skeleton: false, status: "Couldn't load media" });
    await clickCardBody(card, "failed-video");
    await page.waitForFunction(() => document.querySelector(".detail-view__hero-frame")
      ?.classList.contains("is-media-error"), null, { timeout: 5_000 });
    assert.equal(await page.evaluate(() => document.querySelector("[data-detail-view]")
      .dataset.detailGlass), "false", "detail turns the blur backdrop off");
  } finally { await browser.close(); }
});

test("M01b explicit singleton nonlegacy image renders without a carousel", async () => {
  const browser = await launchBrowser();
  const { page } = await openPage(browser, VIEWPORTS.desktop, MOTION);
  const imageId = `${fixtureId}-synthetic-single-image`;
  try {
    const card = await setupSingleton(page, {
      id: imageId,
      kind: "image",
      src: `${fixturePrefix}poster-3x2.webp`,
      sourceId: "m00b:test-only:poster-3x2",
      source: "M00b sealed synthetic fixture",
      sha256: "83ba86a98fce0336acf27f4c45eb9e66dcef88fe75a80dead07bfb034721b511",
      provenance: "Synthetic test-only fixture, not public project media.",
      width: 480,
      height: 320,
      altVi: "Ảnh kiểm thử tổng hợp",
      altEn: "Synthetic test image",
    });
    await page.waitForFunction((id) => {
      const image = document.querySelector(`[data-masonry-media-item="${id}"]`);
      return image?.naturalWidth === 480;
    }, imageId, { timeout: 3_000 }).catch(() => {});
    const state = await card.evaluate((node) => {
      const legacy = node.querySelector(".card-media > img:not([data-masonry-media-item])");
      const active = node.querySelector("[data-masonry-media-item]");
      return { activeId: node.dataset.masonryActiveMediaId || null,
        legacyHidden: legacy?.hidden, legacyDisplay: legacy && getComputedStyle(legacy).display,
        legacyWidth: legacy?.getBoundingClientRect().width,
        imageId: active?.dataset.masonryMediaItem, imageWidth: active?.naturalWidth,
        imageHeight: active?.naturalHeight, imageHidden: active?.hidden,
        mediaLoaded: node.dataset.masonryMediaLoaded || null,
        indicatorCount: node.querySelectorAll("[data-masonry-media-indicator], [data-masonry-media-select]").length };
    });
    if (outputDir) await writeFile(path.join(outputDir, "singleton-image-state.json"), JSON.stringify(state, null, 2));
    assert(state.activeId === imageId && state.legacyHidden && state.legacyDisplay === "none"
      && state.legacyWidth === 0 && state.imageId === imageId
      && state.imageWidth === 480 && state.imageHeight === 320 && !state.imageHidden
      && state.mediaLoaded === "true" && state.indicatorCount === 0,
    `singleton image state: ${JSON.stringify(state)}`);
    const points = await visibleSwipePoints(card);
    assert(points.visible && points.hitsLink, `singleton swipe must hit visible link: ${JSON.stringify(points)}`);
    const link = card.locator(":scope > a");
    assert.equal(await pointerSwipe(link, points.x1, points.x2, points.y, 711), imageId);
    const compatibilityClick = await link.evaluate((node, point) => {
      const click = new MouseEvent("click", { bubbles: true, cancelable: true, detail: 1,
        clientX: point.x2, clientY: point.y });
      node.dispatchEvent(click);
      return { prevented: click.defaultPrevented, activeId: node.parentElement.dataset.masonryActiveMediaId };
    }, points);
    assert.equal(compatibilityClick.activeId, imageId);
    await page.waitForURL((next) => (next.pathname.match(/\/p\/([^/]+)\/$/)?.[1] ?? null) === fixtureId);
  } finally { await browser.close(); }
});

test("M01b failed video cover loads its unready image fallback", async () => {
  const browser = await launchBrowser();
  const { page } = await openPage(browser, VIEWPORTS.desktop, MOTION);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  try {
    await page.route(`**${fixturePrefix}*`, (route) => route.fulfill({ status: 404, body: "" }));
    await page.addInitScript((artifact) => { window.__TT_ADVERTISING_ARTIFACT__ = artifact; }, fixtureArtifact(true));
    const videoResponse = page.waitForResponse((response) => response.url().endsWith("clip-audio-3x2.mp4") && response.status() === 404);
    const posterResponse = page.waitForResponse((response) => response.url().endsWith("poster-3x2.webp") && response.status() === 404);
    await page.goto(`${BASE_URL}/en/advertising-products/?category=signage-raised-letters`, { waitUntil: "domcontentloaded" });
    // Direct-load veil blocks pointer input until the page finishes mounting.
    await page.waitForFunction(() => !document.documentElement.classList.contains("route-enter"));
    await page.waitForFunction(() => Boolean(window.TruongThinhMasonry?.getAdapter?.()));
    await page.evaluate((id) => window.TruongThinhMasonry.getAdapter().ensurePhoto(id), fixtureId);
    const card = page.locator(`[data-masonry-card="${fixtureId}"]`);
    await card.scrollIntoViewIfNeeded();
    await Promise.all([videoResponse, posterResponse]);
    const fallbackWaitStarted = Date.now();
    await page.waitForFunction((id) => {
      const node = document.querySelector(`[data-masonry-card="${id}"]`);
      const image = node?.querySelector(`[data-masonry-media-item="${id}"]`);
      return node?.dataset.masonryActiveMediaId === id
        && image?.complete && image.naturalWidth > 0
        && getComputedStyle(image).visibility !== "hidden"
        && Number(getComputedStyle(image).opacity) >= 0.99;
    }, fixtureId, { timeout: 6_000 }).catch(() => {});
    const fallbackWaitMs = Date.now() - fallbackWaitStarted;
    const state = await card.evaluate((node) => {
      const image = node.querySelector(`[data-masonry-media-item="${node.dataset.masonryCard}"]`);
      return { activeId: node.dataset.masonryActiveMediaId,
        imageReady: Boolean(image && image.complete && image.naturalWidth > 0 && !image.hidden
          && getComputedStyle(image).visibility !== "hidden"
          && image.classList.contains("is-masonry-media-ready") && Number(getComputedStyle(image).opacity) >= 0.99),
        imageNaturalWidth: image?.naturalWidth, imageHidden: image?.hidden,
        imageClass: image?.className, imageOpacity: image && getComputedStyle(image).opacity,
        imageTransitionDuration: image && getComputedStyle(image).transitionDuration,
        imageSelected: node.querySelector(`[data-masonry-media-select="${node.dataset.masonryCard}"]`)?.getAttribute("aria-current"),
        spinnerHidden: node.querySelector("[data-masonry-media-loading]").hidden,
        mediaLoaded: node.dataset.masonryMediaLoaded || null,
        videoHidden: node.querySelector("video").hidden,
        controls: node.querySelectorAll("[data-masonry-media-select]").length };
    });
    state.fallbackWaitMs = fallbackWaitMs;
    if (outputDir) await writeFile(path.join(outputDir, "failed-video-cover-state.json"), JSON.stringify(state, null, 2));
    assert(state.activeId === fixtureId && state.imageReady && state.imageSelected === "true"
      && state.spinnerHidden && state.mediaLoaded === "true" && state.videoHidden && state.controls === 2,
    `failed cover must load an image candidate: ${JSON.stringify(state)}`);
    if (outputDir) {
      const visualState = async () => card.evaluate((node) => ({
        scrollY, opacity: getComputedStyle(node.querySelector(`[data-masonry-media-item="${node.dataset.masonryCard}"]`)).opacity,
      }));
      const beforeScreenshot = await visualState();
      await card.screenshot({ path: path.join(outputDir, "video-cover-double-404-card.png") });
      const afterScreenshot = await visualState();
      await writeFile(path.join(outputDir, "fallback-screenshot-state.json"),
        JSON.stringify({ beforeScreenshot, afterScreenshot }, null, 2));
    }
    await card.locator(`[data-masonry-media-select="${videoId}"]`).click();
    assert.equal(await card.getAttribute("data-masonry-active-media-id"), fixtureId,
      "failed video control retains valid fallback");
    await clickCardBody(card, "failed-video-cover");
    await page.waitForURL((next) => (next.pathname.match(/\/p\/([^/]+)\/$/)?.[1] ?? null) === fixtureId);
    assert.deepEqual(errors, [], "video-cover failure has no uncaught page errors");
  } finally { await browser.close(); }
});

test("M01b all failed cover assets stop without fallback recursion", async () => {
  const browser = await launchBrowser();
  const { page } = await openPage(browser, VIEWPORTS.desktop, MOTION);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  try {
    const artifact = fixtureArtifact(true);
    const imageSrc = artifact.cards.find((item) => item.id === fixtureId).media.src;
    await page.route(`**${fixturePrefix}*`, (route) => route.fulfill({ status: 404, body: "" }));
    // Break the source and every responsive variant (name-480.jxl etc.) the browser may choose.
    await page.route(`**${imageSrc.replace(/\.[^.]+$/, "")}*`, (route) => route.fulfill({ status: 404, body: "" }));
    await page.addInitScript((payload) => { window.__TT_ADVERTISING_ARTIFACT__ = payload; }, artifact);
    await page.goto(`${BASE_URL}/en/advertising-products/?category=signage-raised-letters`, { waitUntil: "domcontentloaded" });
    // Direct-load veil blocks pointer input until the page finishes mounting.
    await page.waitForFunction(() => !document.documentElement.classList.contains("route-enter"));
    await page.waitForFunction(() => Boolean(window.TruongThinhMasonry?.getAdapter?.()));
    await page.evaluate((id) => window.TruongThinhMasonry.getAdapter().ensurePhoto(id), fixtureId);
    const card = page.locator(`[data-masonry-card="${fixtureId}"]`);
    await card.scrollIntoViewIfNeeded();
    await page.waitForFunction((id) => {
      const node = document.querySelector(`[data-masonry-card="${id}"]`);
      const image = node?.querySelector(`[data-masonry-media-item="${id}"]`);
      return image?.complete && image.naturalWidth === 0;
    }, fixtureId, { timeout: 3_000 });
    await page.waitForTimeout(100);
    const state = await card.evaluate((node) => ({
      activeId: node.dataset.masonryActiveMediaId,
      imageSelected: node.querySelector(`[data-masonry-media-select="${node.dataset.masonryCard}"]`)?.getAttribute("aria-current"),
      status: node.querySelector("[data-masonry-media-loading]").getAttribute("aria-label"),
      error: node.querySelector(".card-media").classList.contains("is-media-error"),
      skeleton: Boolean(node.querySelector("[data-masonry-loading-skeleton]")),
      controlsHidden: node.querySelector("[data-masonry-media-indicator]").hidden,
      mediaLoaded: node.dataset.masonryMediaLoaded || null,
    }));
    // R5: when no displayable media remains the error mark replaces the skeleton, controls are hidden, status reads the error.
    assert(state.activeId === fixtureId && state.imageSelected === "true" && state.status === "Couldn't load media" && state.error && !state.skeleton
      && state.controlsHidden && state.mediaLoaded !== "true",
    `all-failed terminal state must stop without recursion: ${JSON.stringify(state)}`);
    assert.deepEqual(errors, [], "all-failed terminal state has no uncaught page errors");
  } finally { await browser.close(); }
});

test("M01b failed next image restores the last valid card image", async () => {
  const browser = await launchBrowser();
  const { page } = await openPage(browser, VIEWPORTS.desktop, MOTION);
  const missingId = `${fixtureId}-missing-image`;
  try {
    const artifact = fixtureArtifact();
    const cardRecord = artifact.cards.find((item) => item.id === fixtureId);
    cardRecord.mediaItems.splice(1, 0, {
      id: missingId, kind: "image", src: `${fixturePrefix}missing-image.webp`,
      sourceId: "m01b:test-only:missing-image", source: "Intentional test-only 404",
      sha256: "0".repeat(64), provenance: "Intentional test-only missing image response.",
      width: 480, height: 320, altVi: "Ảnh kiểm thử không tải được", altEn: "Failed test image",
    });
    await page.addInitScript((payload) => { window.__TT_ADVERTISING_ARTIFACT__ = payload; }, artifact);
    await page.route(`**${fixturePrefix}*`, async (route) => {
      const file = route.request().url().endsWith(".mp4") ? clip : poster;
      await route.fulfill({ path: file, contentType: file === clip ? "video/mp4" : "image/webp" });
    });
    await page.route(`**${fixturePrefix}missing-image.webp`, (route) => route.fulfill({ status: 404, body: "" }));
    await page.goto(`${BASE_URL}/en/advertising-products/?category=signage-raised-letters`, { waitUntil: "domcontentloaded" });
    // Direct-load veil blocks pointer input until the page finishes mounting.
    await page.waitForFunction(() => !document.documentElement.classList.contains("route-enter"));
    await page.waitForFunction(() => Boolean(window.TruongThinhMasonry?.getAdapter?.()));
    await page.evaluate((id) => window.TruongThinhMasonry.getAdapter().ensurePhoto(id), fixtureId);
    const card = page.locator(`[data-masonry-card="${fixtureId}"]`);
    await card.scrollIntoViewIfNeeded();
    await page.waitForFunction((id) => document.querySelector(`[data-masonry-card="${id}"] img`)?.naturalWidth > 0, fixtureId);
    const failedResponse = page.waitForResponse((response) => response.url().endsWith("missing-image.webp") && response.status() === 404);
    await card.locator(`[data-masonry-media-select="${missingId}"]`).click();
    await failedResponse;
    await page.waitForFunction((id) => document.querySelector(`[data-masonry-card="${id}"] [data-masonry-media-item="${id}-missing-image"]`)?.complete, fixtureId);
    if (outputDir) await card.screenshot({ path: path.join(outputDir, "image-404-card.png") });
    const state = await card.evaluate((node) => {
      const cover = node.querySelector(`[data-masonry-media-item="${node.dataset.masonryCard}"]`);
      const spinner = node.querySelector("[data-masonry-media-loading]");
      return { activeId: node.dataset.masonryActiveMediaId,
        coverVisible: !cover.hidden && getComputedStyle(cover).display !== "none" && cover.naturalWidth > 0,
        coverSelected: node.querySelector(`[data-masonry-media-select="${node.dataset.masonryCard}"]`)?.getAttribute("aria-current"),
        spinnerHidden: spinner.hidden, controls: node.querySelectorAll("[data-masonry-media-select]").length };
    });
    assert(state.coverVisible && state.activeId === fixtureId && state.coverSelected === "true"
      && state.spinnerHidden && state.controls === 3,
    `failed image must restore valid cover and controls: ${JSON.stringify(state)}`);
    await card.locator(`[data-masonry-media-select="${videoId}"]`).click();
    assert.equal(await card.getAttribute("data-masonry-active-media-id"), videoId, "other media control remains usable");
    await clickCardBody(card, "failed-image");
    await page.waitForURL((next) => (next.pathname.match(/\/p\/([^/]+)\/$/)?.[1] ?? null) === fixtureId);
  } finally { await browser.close(); }
});

test("M01b failed video keeps its loaded poster and usable carousel", async () => {
  const browser = await launchBrowser();
  const { page } = await openPage(browser, VIEWPORTS.desktop, MOTION);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  try {
    const videoResponse = page.waitForResponse((response) => response.url().endsWith("clip-audio-3x2.mp4") && response.status() === 404);
    const posterResponse = page.waitForResponse((response) => response.url().endsWith("poster-3x2.webp") && response.status() === 200);
    const card = await setup(page, "en", false,
      (target) => target.route(`**${fixturePrefix}clip-audio-3x2.mp4`, (route) => route.fulfill({ status: 404, body: "" })));
    await card.locator(`[data-masonry-media-select="${videoId}"]`).click();
    await Promise.all([videoResponse, posterResponse]);
    await page.waitForFunction((id) => Boolean(document.querySelector(`[data-masonry-card="${id}"] video`)?.error), fixtureId);
    await card.scrollIntoViewIfNeeded();
    await settlePush(card);
    if (outputDir) await card.screenshot({ path: path.join(outputDir, "video-404-poster.png") });
    const state = await card.evaluate((node) => {
      const frame = node.querySelector(".card-media").getBoundingClientRect();
      const video = node.querySelector("video");
      const rect = video.getBoundingClientRect();
      return { activeId: node.dataset.masonryActiveMediaId, videoError: video.error?.code,
        muted: video.muted, poster: video.poster, spinnerHidden: node.querySelector("[data-masonry-media-loading]").hidden,
        videoSelected: node.querySelector(`[data-masonry-media-select="${node.dataset.masonryCard}-synthetic-video"]`)?.getAttribute("aria-current"),
        frame: { x: frame.x, y: frame.y, width: frame.width, height: frame.height },
        videoRect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
        videoStyle: { width: getComputedStyle(video).width, maxWidth: getComputedStyle(video).maxWidth,
          transform: getComputedStyle(video).transform, objectFit: getComputedStyle(video).objectFit } };
    });
    const withinFrame = state.videoRect.x >= state.frame.x - 1 && state.videoRect.y >= state.frame.y - 1
      && state.videoRect.x + state.videoRect.width <= state.frame.x + state.frame.width + 1
      && state.videoRect.y + state.videoRect.height <= state.frame.y + state.frame.height + 1;
    assert(state.activeId === videoId && state.videoError && state.muted && state.poster.endsWith("poster-3x2.webp")
      && state.spinnerHidden && state.videoSelected === "true" && withinFrame,
    `failed video must keep a settled poster within frame: ${JSON.stringify(state)}`);
    await card.locator(`[data-masonry-media-select="${fixtureId}"]`).click();
    assert.equal(await card.getAttribute("data-masonry-active-media-id"), fixtureId, "cover control remains usable");
    await card.locator(`[data-masonry-media-select="${videoId}"]`).click();
    assert.equal(await card.locator("[data-masonry-media-loading]").isHidden(), true,
      "failed video re-selection must not spin indefinitely");
    assert.deepEqual(errors, [], "failed video does not cause uncaught page errors");
  } finally { await browser.close(); }
});

test("M01b failed video and poster restore the ready image cover", async () => {
  const browser = await launchBrowser();
  const { page } = await openPage(browser, VIEWPORTS.desktop, MOTION);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  try {
    const videoResponse = page.waitForResponse((response) => response.url().endsWith("clip-audio-3x2.mp4") && response.status() === 404);
    const posterResponse = page.waitForResponse((response) => response.url().endsWith("poster-3x2.webp") && response.status() === 404);
    const card = await setup(page, "en", false, async (target) => {
      await target.route(`**${fixturePrefix}clip-audio-3x2.mp4`, (route) => route.fulfill({ status: 404, body: "" }));
      await target.route(`**${fixturePrefix}poster-3x2.webp`, (route) => route.fulfill({ status: 404, body: "" }));
    });
    await card.locator(`[data-masonry-media-select="${videoId}"]`).click();
    await Promise.all([videoResponse, posterResponse]);
    await page.waitForFunction((id) => Boolean(document.querySelector(`[data-masonry-card="${id}"] video`)?.error), fixtureId);
    await page.waitForTimeout(200);
    if (outputDir) await card.screenshot({ path: path.join(outputDir, "video-and-poster-404-card.png") });
    const state = await card.evaluate((node) => {
      const cover = node.querySelector(`[data-masonry-media-item="${node.dataset.masonryCard}"]`);
      return { activeId: node.dataset.masonryActiveMediaId,
        coverVisible: !cover.hidden && getComputedStyle(cover).display !== "none" && cover.naturalWidth > 0,
        coverSelected: node.querySelector(`[data-masonry-media-select="${node.dataset.masonryCard}"]`)?.getAttribute("aria-current"),
        spinnerHidden: node.querySelector("[data-masonry-media-loading]").hidden,
        videoHidden: node.querySelector("video").hidden,
        controls: node.querySelectorAll("[data-masonry-media-select]").length };
    });
    assert(state.activeId === fixtureId && state.coverVisible && state.coverSelected === "true"
      && state.spinnerHidden && state.videoHidden && state.controls === 2,
    `double 404 must restore visible ready image: ${JSON.stringify(state)}`);
    await card.locator(`[data-masonry-media-select="${videoId}"]`).click();
    assert.equal(await card.getAttribute("data-masonry-active-media-id"), fixtureId,
      "failed video control keeps usable fallback");
    await clickCardBody(card, "failed-video-poster");
    await page.waitForURL((next) => (next.pathname.match(/\/p\/([^/]+)\/$/)?.[1] ?? null) === fixtureId);
    assert.deepEqual(errors, [], "double 404 has no uncaught page errors");
  } finally { await browser.close(); }
});

test("M01b stale poster failure does not override a newer image selection", async () => {
  const browser = await launchBrowser();
  const { page } = await openPage(browser, VIEWPORTS.desktop, MOTION);
  let releasePoster = () => {};
  const posterGate = new Promise((resolve) => { releasePoster = resolve; });
  let markProbeStarted = () => {};
  const probeStarted = new Promise((resolve) => { markProbeStarted = resolve; });
  let posterRequests = 0;
  try {
    const card = await setup(page, "en", false, async (target) => {
      await target.route(`**${fixturePrefix}clip-audio-3x2.mp4`, (route) => route.fulfill({ status: 404, body: "" }));
      await target.route(`**${fixturePrefix}poster-3x2.webp`, async (route) => {
        posterRequests += 1;
        if (posterRequests === 2) { markProbeStarted(); await posterGate; }
        await route.fulfill({ status: 404, body: "" });
      });
    });
    await card.locator(`[data-masonry-media-select="${videoId}"]`).click();
    await Promise.race([probeStarted, new Promise((_, reject) => setTimeout(() => reject(new Error("poster probe request absent")), 5_000))]);
    await card.locator(`[data-masonry-media-select="${fixtureId}"]`).click();
    const probeResponse = page.waitForResponse((response) => response.url().endsWith("poster-3x2.webp") && response.status() === 404);
    releasePoster();
    await probeResponse;
    // The push strip runs only after the cover image finishes decoding (whenMediaReady), possibly later than 100ms: wait up to 3s for the video to hide, then
    // read the state; an old poster overriding the new choice keeps the video visible and the assert below catches it.
    await card.evaluate((node) => new Promise((resolve) => {
      const stop = Date.now() + 3_000;
      const poll = () => (node.querySelector("video")?.hidden || Date.now() > stop ? resolve() : setTimeout(poll, 50));
      setTimeout(poll, 100);
    }));
    await settlePush(card);
    const state = await card.evaluate((node) => ({
      activeId: node.dataset.masonryActiveMediaId,
      coverSelected: node.querySelector(`[data-masonry-media-select="${node.dataset.masonryCard}"]`)?.getAttribute("aria-current"),
      coverVisible: !node.querySelector(`[data-masonry-media-item="${node.dataset.masonryCard}"]`)?.hidden,
      videoHidden: node.querySelector("video")?.hidden,
      spinnerHidden: node.querySelector("[data-masonry-media-loading]")?.hidden,
    }));
    assert(state.activeId === fixtureId && state.coverSelected === "true" && state.coverVisible
      && state.videoHidden && state.spinnerHidden,
    `stale poster failure must preserve newer cover: ${JSON.stringify({ state, posterRequests })}`);
  } finally { releasePoster(); await browser.close(); }
});

test("M01b stale image error preserves newer selection and failed reselect falls back", async () => {
  const browser = await launchBrowser();
  const { page } = await openPage(browser, VIEWPORTS.desktop, MOTION);
  const missingId = `${fixtureId}-missing-image`;
  let releaseError = () => {};
  const errorGate = new Promise((resolve) => { releaseError = resolve; });
  try {
    const artifact = fixtureArtifact();
    artifact.cards.find((item) => item.id === fixtureId).mediaItems.splice(1, 0, {
      id: missingId, kind: "image", src: `${fixturePrefix}missing-image.webp`,
      sourceId: "m01b:test-only:missing-image", source: "Intentional test-only 404",
      sha256: "0".repeat(64), provenance: "Intentional test-only missing image response.",
      width: 480, height: 320, altVi: "Ảnh kiểm thử không tải được", altEn: "Failed test image",
    });
    await page.addInitScript((payload) => { window.__TT_ADVERTISING_ARTIFACT__ = payload; }, artifact);
    await page.route(`**${fixturePrefix}*`, async (route) => {
      const file = route.request().url().endsWith(".mp4") ? clip : poster;
      await route.fulfill({ path: file, contentType: file === clip ? "video/mp4" : "image/webp" });
    });
    await page.route(`**${fixturePrefix}missing-image.webp`, async (route) => {
      await errorGate;
      await route.fulfill({ status: 404, body: "" });
    });
    // The card may load the missing image before the press (media-card R5): wait for its request from page load on.
    const request = page.waitForRequest((item) => item.url().endsWith("missing-image.webp"), { timeout: 60_000 });
    await page.goto(`${BASE_URL}/en/advertising-products/?category=signage-raised-letters`, { waitUntil: "domcontentloaded" });
    // Direct-load veil blocks pointer input until the page finishes mounting.
    await page.waitForFunction(() => !document.documentElement.classList.contains("route-enter"));
    await page.waitForFunction(() => Boolean(window.TruongThinhMasonry?.getAdapter?.()));
    await page.evaluate((id) => window.TruongThinhMasonry.getAdapter().ensurePhoto(id), fixtureId);
    const card = page.locator(`[data-masonry-card="${fixtureId}"]`);
    await card.scrollIntoViewIfNeeded();
    await page.waitForFunction((id) => document.querySelector(`[data-masonry-card="${id}"] img`)?.naturalWidth > 0, fixtureId);
    await card.locator(`[data-masonry-media-select="${missingId}"]`).click();
    await request;
    await card.locator(`[data-masonry-media-select="${videoId}"]`).click();
    assert.equal(await card.getAttribute("data-masonry-active-media-id"), videoId);
    const response = page.waitForResponse((item) => item.url().endsWith("missing-image.webp") && item.status() === 404);
    releaseError();
    await response;
    await page.waitForFunction(({ cardId, mediaId }) => {
      const node = document.querySelector(`[data-masonry-card="${cardId}"]`);
      return node?.querySelector(`[data-masonry-media-item="${mediaId}"]`)?.complete;
    }, { cardId: fixtureId, mediaId: missingId });
    const afterError = await card.evaluate((node) => ({
      activeId: node.dataset.masonryActiveMediaId,
      videoSelected: node.querySelector(`[data-masonry-media-select="${node.dataset.masonryCard}-synthetic-video"]`)?.getAttribute("aria-current"),
      videoVisible: !node.querySelector("video")?.hidden,
    }));
    assert(afterError.activeId === videoId && afterError.videoSelected === "true" && afterError.videoVisible,
      `stale error must not displace newer video: ${JSON.stringify(afterError)}`);
    await card.locator(`[data-masonry-media-select="${missingId}"]`).click();
    const afterReselect = await card.evaluate((node) => ({
      activeId: node.dataset.masonryActiveMediaId,
      coverSelected: node.querySelector(`[data-masonry-media-select="${node.dataset.masonryCard}"]`)?.getAttribute("aria-current"),
      coverVisible: !node.querySelector(`[data-masonry-media-item="${node.dataset.masonryCard}"]`)?.hidden,
      spinnerHidden: node.querySelector("[data-masonry-media-loading]")?.hidden,
    }));
    assert(afterReselect.activeId === fixtureId && afterReselect.coverSelected === "true"
      && afterReselect.coverVisible && afterReselect.spinnerHidden,
    `failed image reselect must return to ready cover: ${JSON.stringify(afterReselect)}`);
  } finally { releaseError(); await browser.close(); }
});

async function runNumericIndicator(locale, viewport, mobile) {
  const browser = await launchBrowser();
  const { context, page } = await openPage(browser, viewport, { ...MOTION, hasTouch: mobile, isMobile: mobile });
  try {
    const card = await setupMany(page, locale);
    const count = card.locator("[data-masonry-media-count]");
    const initial = await card.evaluate((node) => {
      const rect = node.getBoundingClientRect();
      const strip = node.querySelector("[data-masonry-media-indicator]").getBoundingClientRect();
      const counter = node.querySelector("[data-masonry-media-count]").getBoundingClientRect();
      return { width: rect.width, height: rect.height,
        layers: node.querySelectorAll("[data-masonry-media-item]").length,
        activeId: node.dataset.masonryActiveMediaId,
        dots: node.querySelectorAll("[data-masonry-media-select]").length,
        stripButtons: node.querySelectorAll("[data-masonry-media-indicator] button").length,
        centerOffset: Math.abs((strip.left + strip.right) / 2 - (counter.left + counter.right) / 2) };
    });
    assert.equal(initial.layers, 1, "eleven items are not instantiated eagerly");
    assert.equal(initial.dots, 0, "six or more items use no dot controls");
    // Owner 2026-10-18: from 6 media the strip keeps only a counter in place of the dot row; change media with hover arrows or swipe.
    assert.equal(initial.stripButtons, 0, "the strip carries only the counter");
    assert(initial.centerOffset <= 1, `counter sits centred where the dots would be: ${JSON.stringify(initial)}`);
    assert.equal(initial.activeId, fixtureId);
    assert.equal(await count.textContent(), "1/11");
    assert.equal(await count.getAttribute("role"), "status");
    assert.equal(await count.getAttribute("aria-live"), "polite");
    assert.equal(await count.getAttribute("aria-label"), locale === "en" ? "Media 1 of 11" : "Media 1 trên 11");
    let pointerId = 40;
    const link = card.locator(":scope > a");
    const step = async (direction) => {
      if (mobile) {
        const points = await visibleSwipePoints(card);
        await (direction > 0 ? pointerSwipe(link, points.x1, points.x2, points.y, pointerId++)
          : pointerSwipe(link, points.x2, points.x1, points.y, pointerId++));
        await page.waitForTimeout(450);
      } else {
        await card.locator(".card-media").hover();
        await card.locator(`[data-masonry-media-hover-step="${direction}"]`).click();
      }
    };
    for (let index = 2; index <= 6; index++) await step(1);
    assert.equal(await count.textContent(), "6/11");
    if (!mobile) {
      await card.locator('[data-masonry-media-hover-step="1"]').focus();
      await page.keyboard.press("Enter");
    } else await step(1);
    assert.equal(await count.textContent(), "7/11");
    assert.equal(await card.getAttribute("data-masonry-active-media-id"), `${fixtureId}-image-7`);
    await step(-1);
    assert.equal(await count.textContent(), "6/11");
    for (let index = 7; index <= 11; index++) await step(1);
    assert.equal(await count.textContent(), "11/11");
    if (!mobile) assert(await card.locator('[data-masonry-media-hover-step="1"]').isHidden(), "next arrow hides at the last media");
    assert.equal((new URL(page.url()).pathname.match(/\/p\/([^/]+)\/$/)?.[1] ?? null), null, "media controls never open detail");
    const final = await card.evaluate((node) => {
      const rect = node.getBoundingClientRect();
      return { width: rect.width, height: rect.height,
        activeId: node.dataset.masonryActiveMediaId,
        layers: node.querySelectorAll("[data-masonry-media-item]").length };
    });
    assert(Math.abs(final.width - initial.width) <= 1 && Math.abs(final.height - initial.height) <= 1,
      `media selection keeps card geometry: ${JSON.stringify({ initial, final })}`);
    if (outputDir) await writeFile(path.join(outputDir, `numeric-indicator-${locale}-${mobile ? "mobile" : "desktop"}.json`),
      JSON.stringify({ initial, final }, null, 2));
    await page.waitForTimeout(950);
    await clickCardBody(card, `numeric-${locale}-${mobile ? "mobile" : "desktop"}`);
    await page.waitForURL((url) => (url.pathname.match(/\/p\/([^/]+)\/$/)?.[1] ?? null) === fixtureId);
  } finally { await context.close(); await browser.close(); }
}

test("M01b eleven media use numeric navigation on EN desktop", async () => {
  await runNumericIndicator("en", VIEWPORTS.desktop, false);
});

test("M01b eleven media use numeric navigation on VI mobile", async () => {
  await runNumericIndicator("vi", VIEWPORTS.phone, true);
});

test("M01b five media still use dot controls", async () => {
  const browser = await launchBrowser();
  const { page } = await openPage(browser, VIEWPORTS.desktop, MOTION);
  try {
    const artifact = manyImageArtifact();
    artifact.cards.find((card) => card.id === fixtureId).mediaItems.length = 5;
    await page.addInitScript((value) => { window.__TT_ADVERTISING_ARTIFACT__ = value; }, artifact);
    await page.goto(`${BASE_URL}/en/advertising-products/?category=signage-raised-letters`, { waitUntil: "domcontentloaded" });
    // Direct-load veil blocks pointer input until the page finishes mounting.
    await page.waitForFunction(() => !document.documentElement.classList.contains("route-enter"));
    await page.waitForFunction(() => Boolean(window.TruongThinhMasonry?.getAdapter?.()));
    await page.evaluate((id) => window.TruongThinhMasonry.getAdapter().ensurePhoto(id), fixtureId);
    const card = page.locator(`[data-masonry-card="${fixtureId}"]`);
    await card.scrollIntoViewIfNeeded();
    assert.equal(await card.locator("[data-masonry-media-select]").count(), 5);
    assert.equal(await card.locator("[data-masonry-media-count]").count(), 0);
  } finally { await browser.close(); }
});

// Owner 2026-10-18: hovering a multi-media card shows arrows by position like a Pinterest pin, the card does not zoom media;
// touch has no arrows.
test("M01b hover arrows step card media by position and the card media never zooms", async () => {
  const browser = await launchBrowser();
  try {
    for (const touch of [false, true]) {
      const { context, page } = await openPage(browser, touch ? VIEWPORTS.phone : VIEWPORTS.desktop, MOTION);
      const artifact = manyImageArtifact();
      const items = artifact.cards.find((card) => card.id === fixtureId).mediaItems;
      items.length = 3;
      await page.addInitScript((value) => { window.__TT_ADVERTISING_ARTIFACT__ = value; }, artifact);
      await page.goto(`${BASE_URL}/en/advertising-products/?category=signage-raised-letters`, { waitUntil: "domcontentloaded" });
      await page.waitForFunction(() => !document.documentElement.classList.contains("route-enter"));
      await page.waitForFunction(() => Boolean(window.TruongThinhMasonry?.getAdapter?.()));
      await page.evaluate((id) => window.TruongThinhMasonry.getAdapter().ensurePhoto(id), fixtureId);
      const card = page.locator(`[data-masonry-card="${fixtureId}"]`);
      await card.scrollIntoViewIfNeeded();
      await page.waitForTimeout(450);
      const arrows = () => card.evaluate((node) => [...node.querySelectorAll("[data-masonry-media-hover-step]")]
        .map((button) => getComputedStyle(button).display === "none" ? "-" : getComputedStyle(button).opacity).join(" "));
      if (touch) {
        assert.equal(await arrows(), "- -", "touch cards have no arrows");
        await context.close();
        continue;
      }
      assert.equal(await arrows(), "- 0", "arrows stay hidden until hover; first media has no previous arrow");
      await card.locator(".card-media").hover();
      await settleTransitions(page);
      assert.equal(await arrows(), "- 1", "hover shows only the next arrow on the first media");
      if (SOFT) {
        assert.equal(await card.locator("[data-masonry-media-item]:not([hidden])").first()
          .evaluate((node) => new DOMMatrixReadOnly(getComputedStyle(node).transform).a), 1, "hover keeps card media still");
      }
      await card.locator('[data-masonry-media-hover-step="1"]').click();
      await card.locator('[data-masonry-media-hover-step="1"]').click();
      assert.equal(await card.getAttribute("data-masonry-active-media-id"), items[2].id);
      assert.equal(await arrows(), "1 -", "last media shows only the previous arrow");
      assert.doesNotMatch(new URL(page.url()).pathname, /\/p\/[^/]+\/$/, "arrows never open detail");
      await context.close();
    }
  } finally { await browser.close(); }
});

// A card of `count` same-ratio media (cover copies) for the hover dark layer, continuous strip and swipe drag (media-card R3, owner 2026-10-19).
async function setupThree(page, count = 3) {
  const artifact = manyImageArtifact();
  const items = artifact.cards.find((card) => card.id === fixtureId).mediaItems;
  items.length = count;
  await page.addInitScript((value) => { window.__TT_ADVERTISING_ARTIFACT__ = value; }, artifact);
  await page.goto(`${BASE_URL}/en/advertising-products/?category=signage-raised-letters`, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => !document.documentElement.classList.contains("route-enter"));
  await page.waitForFunction(() => Boolean(window.TruongThinhMasonry?.getAdapter?.()));
  await page.evaluate((id) => window.TruongThinhMasonry.getAdapter().ensurePhoto(id), fixtureId);
  const card = page.locator(`[data-masonry-card="${fixtureId}"]`);
  await card.scrollIntoViewIfNeeded();
  await page.waitForTimeout(450);
  await card.locator("img").first().waitFor({ state: "visible" });
  return { card, items };
}

// Record every frame: position (relative to the canvas), opacity, decode state of every visible layer.
const recordLayers = (card, ms, action) => card.evaluate(async (node, { ms, action }) => {
  const media = node.querySelector(".card-media");
  const frames = [];
  let stop = false;
  const tick = () => {
    const box = media.getBoundingClientRect();
    frames.push([...media.querySelectorAll("[data-masonry-media-item]:not([hidden])")].map((layer) => {
      const rect = layer.getBoundingClientRect();
      return { left: rect.left - box.left, right: rect.right - box.left, width: box.width,
        opacity: getComputedStyle(layer).opacity, ready: layer.complete && layer.naturalWidth > 0 };
    }));
    if (!stop) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  if (action) node.querySelector(action).click();
  await new Promise((resolve) => setTimeout(resolve, ms));
  stop = true;
  return frames;
}, { ms, action });

test("M01b hover shows the Pinterest shade at once, hides just viewed, and media change slides as one strip", async () => {
  const browser = await launchBrowser();
  try {
    const { context, page } = await openPage(browser, VIEWPORTS.desktop, MOTION);
    const { card, items } = await setupThree(page);
    // The "Vừa xem" label is attached by masonry when detail closes; the test attaches the exact node the runtime created to measure the hover part.
    await card.locator(".card-media").evaluate((media) => {
      const marker = Object.assign(document.createElement("span"), { className: "card-media__just-viewed",
        textContent: "Just viewed" });
      marker.dataset.masonryJustViewed = "";
      media.append(marker);
    });
    const shade = "linear-gradient(rgba(17, 17, 17, 0.4) 48px, rgba(17, 17, 17, 0) 100%)";
    const hoverState = () => card.locator(".card-media").evaluate((media) => ({
      scrim: getComputedStyle(media, "::after").opacity,
      scrimColor: getComputedStyle(media, "::after").backgroundImage,
      marker: getComputedStyle(media.querySelector("[data-masonry-just-viewed]")).opacity,
    }));
    if (SOFT) {
      assert.deepEqual(await hoverState(), { scrim: "0", scrimColor: shade, marker: "1" });
    }
    await card.locator(".card-media").hover();
    // Owner 2026-11-10 (media-card R3): the Pinterest shade appears at once, with no motion.
    if (SOFT) {
      assert.deepEqual(await hoverState().then(({ scrim, scrimColor }) => ({ scrim, scrimColor })), { scrim: "1", scrimColor: shade });
    }
    await settleTransitions(page);
    if (SOFT) {
      assert.deepEqual(await hoverState(), { scrim: "1", scrimColor: shade, marker: "0" });
    }

    const frames = await recordLayers(card, 1200, '[data-masonry-media-hover-step="1"]');
    assert.equal(await card.getAttribute("data-masonry-active-media-id"), items[1].id);
    if (SOFT) {
      const sliding = frames.filter((layers) => layers.length === 2);
      assert(sliding.length >= 20, `strip slides over many frames: ${sliding.length}`);
      for (const layers of frames) {
        assert(layers.length > 0 && layers.every((layer) => layer.opacity === "1" && layer.ready),
          `every frame shows decoded media at full opacity: ${JSON.stringify(layers)}`);
        const [first, second] = [...layers].sort((a, b) => a.left - b.left);
        const right = (second ?? first).right;
        assert(first.left <= 0.5 && right >= first.width - 0.5, `media cover the canvas: ${JSON.stringify(layers)}`);
        if (second) assert(Math.abs(first.right - second.left) <= 1, `media stay joined: ${JSON.stringify(layers)}`);
      }
      assert(sliding.some(([a, b]) => Math.min(Math.abs(a.left), Math.abs(b.left)) > 20),
        "incoming media enters from the canvas edge, not in place");
    }

    await page.mouse.move(5, 5);
    await settleTransitions(page);
    if (SOFT) {
      assert.deepEqual(await hoverState(), { scrim: "0", scrimColor: shade, marker: "1" });
    }
    await context.close();
  } finally { await browser.close(); }
});

// Rapid next, next, next, previous clicks must end on the third media with one visible layer at rest (task 0.2), and the strip must stay
// continuous (media-card R3, interruptible strip): no jump over 15% of the frame between two frames, and the strip keeps moving right after
// every same-direction press instead of restarting from rest.
for (const reduced of [false, true]) {
  test(`M01b rapid hover steps next x3 then previous settle on the third media${reduced ? " with reduced motion" : ""}`, async () => {
    const browser = await launchBrowser();
    try {
      const { context, page } = await openPage(browser, VIEWPORTS.desktop, MOTION);
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      if (reduced) await page.emulateMedia({ reducedMotion: "reduce" });
      const { card, items } = await setupThree(page, 5);
      await card.locator(".card-media").hover();
      await settleTransitions(page);
      await card.evaluate((node) => {
        const trace = window.__stripTrace = { frames: [], clicks: [], stripAnimations: 0, stop: false };
        node.addEventListener("click", (event) => {
          const step = event.target.closest?.("[data-masonry-media-hover-step]")?.dataset.masonryMediaHoverStep;
          if (step) trace.clicks.push({ t: performance.now(), step: Number(step) });
        }, true);
        const media = node.querySelector(".card-media");
        const tick = () => {
          const layers = [...node.querySelectorAll("[data-masonry-media-item]:not([hidden])")];
          const box = media.getBoundingClientRect();
          trace.frames.push({ t: performance.now(), translates: layers.map((layer) => getComputedStyle(layer).translate),
            lefts: layers.map((layer) => ({ id: layer.dataset.masonryMediaItem,
              left: (layer.getBoundingClientRect().left - box.left) / box.width })) });
          trace.stripAnimations = Math.max(trace.stripAnimations, node.getAnimations({ subtree: true })
            .filter((animation) => animation.effect?.target?.matches?.("[data-masonry-media-item]")).length);
          if (!trace.stop) requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      });
      for (const step of [1, 1, 1, -1]) {
        await card.locator(`[data-masonry-media-hover-step="${step}"]`).click();
        await page.waitForTimeout(60);
      }
      await page.waitForFunction((id) => document.querySelector(`[data-masonry-card="${id}"]`)
        .getAnimations({ subtree: true }).length === 0, fixtureId);
      const trace = await page.evaluate(() => { window.__stripTrace.stop = true; return window.__stripTrace; });
      await mkdir(path.join(root, ".tmp/strip-rapid-step"), { recursive: true });
      await writeFile(path.join(root, ".tmp/strip-rapid-step", reduced ? "trace-reduced.json" : "trace.json"), JSON.stringify(trace));

      assert.equal(await card.getAttribute("data-masonry-active-media-id"), items[2].id, "ends on the third media");
      const visible = card.locator("[data-masonry-media-item]:not([hidden])");
      assert.equal(await visible.count(), 1, "one visible layer at rest");
      assert.match(await visible.evaluate((node) => getComputedStyle(node).translate), /^(none|0px( 0px)?)$/, "visible layer rests at zero translate");
      if (reduced) assert.equal(trace.stripAnimations, 0, "reduced motion creates no strip animation");
      else {
        if (SOFT) {
          // A lane's left edge in frame widths. Media in between that never showed get no lane, so lanes are compared frame to frame by id.
          const frames = trace.frames.map(({ t, lefts }) => ({ t, left: new Map(lefts.map(({ id, left }) => [id, left])) }));
          for (const { left } of frames) {
            const edges = [...left.values()].sort((a, b) => a - b);
            assert(edges.every((edge, index) => !index || Math.abs(edge - edges[index - 1] - 1) < 0.02),
              `lanes stay joined: ${JSON.stringify(edges)}`);
          }
          const shift = (before, after) => {
            const id = [...after.left.keys()].find((key) => before.left.has(key));
            return id === undefined ? 0 : after.left.get(id) - before.left.get(id);
          };
          // 15% per 60Hz frame: a frame the busy test machine drops (33ms) may carry twice that at the strip's top speed; a settle jump is a
          // whole frame width within one frame.
          for (let index = 1; index < frames.length; index++) {
            const jump = Math.abs(shift(frames[index - 1], frames[index]));
            const frameCount = Math.max(1, (frames[index].t - frames[index - 1].t) / (1000 / 60));
            assert(jump <= 0.15 * frameCount, `strip jumps ${jump.toFixed(3)} frames in ${frameCount.toFixed(1)} frames at ${frames[index].t.toFixed(0)}ms`);
          }
          assert.equal(trace.clicks.length, 4, "four presses recorded");
          for (const [index, click] of trace.clicks.entries()) {
            if (index === 0 || click.step !== trace.clicks[index - 1].step) continue;
            const after = frames.filter(({ t }) => t > click.t).slice(0, 2);
            assert.equal(after.length, 2, "frames after the press");
            const velocity = -shift(after[0], after[1]) * click.step;
            assert(velocity > 0.001, `strip keeps moving forward right after press ${index + 1}: ${velocity.toFixed(4)}`);
          }
        }
      }
      assert.deepEqual(errors, [], "no page errors");
      await context.close();
    } finally { await browser.close(); }
  });
}

// A dot jump then previous once the first media has left the frame (media-card R3 rule 2): only the lanes on screen stay, so the first
// media never comes back and the strip turns from where it is to the media before last.
test("M01b dot jump then previous turns the strip without bringing back media that left the frame", async () => {
  const browser = await launchBrowser();
  try {
    const { context, page } = await openPage(browser, VIEWPORTS.desktop, MOTION);
    const { card, items } = await setupThree(page, 5);
    const ids = items.map(({ id }) => id);
    await card.locator(".card-media").hover();
    await settleTransitions(page);
    // Every media decodes first, without motion, so each press steers the moving strip at once.
    await page.emulateMedia({ reducedMotion: "reduce" });
    for (const id of [...ids.slice(1), ids[0]]) await card.locator(`[data-masonry-media-select="${id}"]`).click();
    await card.evaluate((node) => Promise.all([...node.querySelectorAll("img[data-masonry-media-item]")].map((image) => image.decode().catch(() => {}))));
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const trace = await card.evaluate(async (node, ids) => {
      const media = node.querySelector(".card-media");
      const frames = [];
      let stop = false;
      const tick = () => {
        const box = media.getBoundingClientRect();
        frames.push({ t: performance.now(), lefts: Object.fromEntries([...node.querySelectorAll("[data-masonry-media-item]:not([hidden])")]
          .map((layer) => [layer.dataset.masonryMediaItem, (layer.getBoundingClientRect().left - box.left) / box.width])) });
        if (!stop) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
      const select = (id) => node.querySelector(`[data-masonry-media-select="${id}"]`).click();
      select(ids[1]);
      await new Promise((resolve) => setTimeout(resolve, 60));
      select(ids[4]);
      // The press comes once the strip is past 1.3 frames: the first media is off screen, the second and the fifth share the frame.
      const start = performance.now();
      await new Promise((resolve) => {
        const wait = () => (frames.at(-1)?.lefts[ids[1]] ?? 0) < -0.3 || performance.now() - start > 2000 ? resolve() : requestAnimationFrame(wait);
        wait();
      });
      const press = { t: performance.now(), lefts: frames.at(-1).lefts };
      node.querySelector('[data-masonry-media-hover-step="-1"]').click();
      await new Promise((resolve) => setTimeout(resolve, 2500));
      stop = true;
      return { frames, press };
    }, ids);
    await mkdir(path.join(root, ".tmp/strip-rapid-step"), { recursive: true });
    await writeFile(path.join(root, ".tmp/strip-rapid-step", "card-jump-back.json"), JSON.stringify(trace));
    if (SOFT) {
      assert(trace.press.lefts[ids[1]] < -0.3 && !(Math.abs(trace.press.lefts[ids[0]] ?? 1) < 1),
        `the press comes with the first media off screen: ${JSON.stringify(trace.press.lefts)}`);
      const after = trace.frames.filter(({ t }) => t > trace.press.t);
      const back = after.filter(({ lefts }) => Math.abs(lefts[ids[0]] ?? 1) < 0.99);
      assert.deepEqual(back, [], "the first media, off screen at the press, never comes back");
      for (let index = 1; index < after.length; index++) {
        const id = Object.keys(after[index].lefts).find((key) => key in after[index - 1].lefts);
        const jump = id === undefined ? 0 : Math.abs(after[index].lefts[id] - after[index - 1].lefts[id]);
        const frameCount = Math.max(1, (after[index].t - after[index - 1].t) / (1000 / 60));
        assert(jump <= 0.15 * frameCount, `strip jumps ${jump.toFixed(3)} frames in ${frameCount.toFixed(1)} frames`);
      }
    }
    assert.equal(await card.getAttribute("data-masonry-active-media-id"), ids[3], "ends on the media before last");
    const visible = card.locator("[data-masonry-media-item]:not([hidden])");
    assert.equal(await visible.count(), 1, "one visible layer at rest");
    await context.close();
  } finally { await browser.close(); }
});

test("M01b touch drag moves the strip with the finger, snaps back below half, and commits past half", async () => {
  const browser = await launchBrowser();
  try {
    const { context, page } = await openPage(browser, VIEWPORTS.phone, MOTION);
    const { card, items } = await setupThree(page);
    const point = await visibleSwipePoints(card);
    assert(point.visible && point.hitsLink, `touch gesture must start on visible card: ${JSON.stringify(point)}`);
    const width = await card.locator(".card-media").evaluate((node) => node.clientWidth);
    const client = await context.newCDPSession(page);
    const touch = (type, x) => client.send("Input.dispatchTouchEvent",
      { type, touchPoints: type === "touchEnd" ? [] : [{ x, y: point.y, id: 7 }] });
    const start = point.x1 + width * 0.15;
    const drag = async (distance) => {
      await touch("touchStart", start);
      for (let step = 1; step <= 6; step++) await touch("touchMove", start - distance * step / 6);
      // Chrome batches touchmove per frame: wait two frames so the last move reaches the handler before measuring (CI red, strip at the fifth move).
      return card.locator(".card-media").evaluate(async (media) => {
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        const box = media.getBoundingClientRect();
        return [...media.querySelectorAll("[data-masonry-media-item]:not([hidden])")]
          .map((layer) => Math.round(layer.getBoundingClientRect().left - box.left)).sort((a, b) => a - b);
      });
    };
    const short = await drag(width * 0.3);
    assert.deepEqual(short.map((left) => Math.abs(left - Math.round(-width * 0.3)) <= 2 || Math.abs(left - Math.round(width * 0.7)) <= 2),
      [true, true], `current and next media follow the finger: ${JSON.stringify({ short, width })}`);
    await page.waitForTimeout(300);
    await touch("touchEnd");
    await settlePush(card);
    assert.equal(await card.getAttribute("data-masonry-active-media-id"), items[0].id, "short slow drag snaps back");
    assert.equal(await card.locator("[data-masonry-media-item]:not([hidden])").count(), 1);

    await drag(width * 0.6);
    await page.waitForTimeout(300);
    await touch("touchEnd");
    await settlePush(card);
    assert.equal(await card.getAttribute("data-masonry-active-media-id"), items[1].id, "drag past half commits");
    assert.doesNotMatch(new URL(page.url()).pathname, /\/p\/[^/]+\/$/, "drag never opens detail");
    await context.close();
  } finally { await browser.close(); }
});

async function runWideCover(locale, related = false, mode = "normal") {
  const browser = await launchBrowser();
  const page = await browser.newPage({ viewport: locale === "vi" ? { width: 390, height: 844 } : { width: 1440, height: 900 } });
  let releaseVideo = () => {};
  const videoGate = new Promise((resolve) => { releaseVideo = resolve; });
  try {
    await page.route(`**${fixturePrefix}*`, async (route) => {
      const isVideo = route.request().url().endsWith(".mp4");
      if (isVideo && mode === "slow") await videoGate;
      if (isVideo && mode === "error") return route.fulfill({ status: 404, body: "missing clip" });
      await route.fulfill({ path: isVideo ? wideClip : widePoster, contentType: isVideo ? "video/mp4" : "image/webp" });
    });
    await page.addInitScript((artifact) => { window.__TT_ADVERTISING_ARTIFACT__ = artifact; }, wideFixtureArtifact());
    const search = related
      ? "?category=signage-raised-letters&photo=signage-raised-letters-02"
      : "?category=signage-raised-letters";
    await page.goto(`${BASE_URL}${locale === "en" ? "/en" : ""}/advertising-products/${search}`, { waitUntil: "domcontentloaded" });
    // Direct-load veil blocks pointer input until the page finishes mounting.
    await page.waitForFunction(() => !document.documentElement.classList.contains("route-enter"));
    await page.waitForLoadState("load");
    await page.waitForFunction(() => Boolean(window.TruongThinhMasonry?.getAdapter?.()));
    const selector = related ? `[data-masonry-related-card="${wideFixtureId}"]` : `[data-masonry-card="${wideFixtureId}"]`;
    if (!related) await page.evaluate((id) => window.TruongThinhMasonry.getAdapter().ensurePhoto(id), wideFixtureId);
    else {
      await page.locator("[data-detail-related-grid]").scrollIntoViewIfNeeded();
      // Same budget as site-media-card-r6: smooth scroll about 60px each time, related shuffles per view (red 1/3 cases 2026-10-26).
      for (let i = 0; i < 120 && await page.locator(selector).count() === 0; i += 1) {
        await page.evaluate(() => scrollBy(0, innerHeight * 0.7));
        await page.waitForTimeout(80);
      }
    }
    const card = page.locator(selector);
    await card.waitFor({ state: "visible" });
    await card.scrollIntoViewIfNeeded();
    const imageId = `${wideFixtureId}-wide-image`;
    const videoId = `${wideFixtureId}-wide-video`;
    if (related) await card.locator(`[data-masonry-media-select="${imageId}"]`).scrollIntoViewIfNeeded();
    await page.evaluate(() => document.fonts?.ready);
    const first = await stableWideFrame(card);
    assertWideFrame(first, `${locale} ${related ? "related" : "grid"} initial`);
    const imageButton = card.locator(`[data-masonry-media-select="${imageId}"]`);
    if (related && mode === "normal") {
      const hit = await imageButton.evaluate((node) => {
        const rect = node.getBoundingClientRect();
        const target = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
        const owner = node.closest("[data-masonry-related-card]");
        const blocker = target?.closest("[data-masonry-related-card]");
        const box = (item) => {
          if (!item) return null;
          const value = item.getBoundingClientRect();
          return { x: value.x, y: value.y, width: value.width, height: value.height,
            transform: getComputedStyle(item).transform, zIndex: getComputedStyle(item).zIndex };
        };
        return { buttonRect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
          ownerRect: box(owner), blockerRect: box(blocker),
          hitRelatedId: blocker?.dataset.masonryRelatedCard ?? null,
          hitTag: target?.tagName ?? null, hitClass: target?.className ?? null };
      });
      let clickError = null;
      try { await imageButton.click({ timeout: 1500 }); }
      catch (error) { clickError = error.message.split("\n").slice(0, 5).join(" "); }
      if (outputDir) await writeFile(path.join(outputDir, "m01d-related-pointer-diagnostic.json"),
        JSON.stringify({ hit, clickError }, null, 2));
      if (clickError) await imageButton.evaluate((node) => node.click());
    } else await imageButton.evaluate((node) => node.click());
    await page.waitForFunction(({ selector, id }) => document.querySelector(selector)?.dataset.masonryActiveMediaId === id,
      { selector, id: imageId });
    const slide = await wideFrame(card);
    assertStableWideFrame(first, slide, `${locale} ${related ? "related" : "grid"} slide`);
    await card.locator(`[data-masonry-media-select="${videoId}"]`).evaluate((node) => node.click());
    const pending = await wideFrame(card);
    assertStableWideFrame(first, pending, `${locale} ${related ? "related" : "grid"} ${mode} pending`);
    releaseVideo();
    if (mode === "error") await page.waitForTimeout(250);
    else await card.locator("video").evaluate((node) => new Promise((resolve) => {
      if (node.readyState >= 2) resolve();
      else node.addEventListener("loadeddata", resolve, { once: true });
    }));
    const settled = await wideFrame(card);
    assertStableWideFrame(first, settled, `${locale} ${related ? "related" : "grid"} ${mode} settled`);
    if (outputDir) await writeFile(path.join(outputDir, `m01d-${locale}-${related ? "related" : "grid"}-${mode}.json`),
      JSON.stringify({ first, slide, pending, settled }, null, 2));
    return { first, slide, pending, settled };
  } finally { releaseVideo(); await browser.close(); }
}

for (const mode of ["normal", "slow", "error"]) {
  test(`M01d EN grid 16:9 frame stays stable across slide and ${mode} video`, async () => {
    await runWideCover("en", false, mode);
  });
  test(`M01d VI related 16:9 frame stays stable across slide and ${mode} video`, async () => {
    await runWideCover("vi", true, mode);
  });
}
