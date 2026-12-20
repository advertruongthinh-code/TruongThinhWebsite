import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { ADVERTISING_CARDS } from "../../../src/site/advertising-products/catalog.mjs";
import { ADVERTISING_TAG_REGISTRY } from "../../../src/site/advertising-products/photo-tags.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const baseUrl = process.env.BASE_URL || "http://127.0.0.1:8787";
process.env.PLAYWRIGHT_BROWSERS_PATH ||= path.join(root, ".tooling/browsers");

const { chromium } = await import("playwright");
const heroId = "kiosk-posm-07";
const activeTag = "format-square";
const detailCss = await readFile(path.join(root, "src/site/detail.css"), "utf8");
const previousWindow = globalThis.window;
Object.defineProperty(globalThis, "window", { configurable: true, writable: true, value: {} });
let selectSuggestions;
try {
  ({ selectSuggestions } = await import("../../../src/site/masonry/runtime.mjs"));
} finally {
  Object.defineProperty(globalThis, "window", { configurable: true, writable: true, value: previousWindow });
}
const delayedActiveSlots = selectSuggestions({
  cards: ADVERTISING_CARDS,
  heroId: "kiosk-posm-01",
  activeTag: "use-sampling",
  tagRegistry: ADVERTISING_TAG_REGISTRY,
});

function hasSharedMediaTiming({ duration, easing, property = "opacity, transform" }) {
  const properties = property.split(",").map((value) => value.trim());
  const durations = duration.split(",").map((value) => value.trim());
  const easings = easing.split(",").map((value) => value.trim());
  const index = properties.indexOf("transform");
  return index >= 0
    && durations[index % durations.length] === "0.6s"
    && easings[index % easings.length] === "ease-out";
}

assert.equal(delayedActiveSlots.length, 4, "initial D17 selection remains four slots");
assert(delayedActiveSlots.some(({ tag }) => tag.id === "use-sampling"), "initial D17 slots include an active tag that normally ranks after four candidates");

function snapshotSuggestions() {
  return [...document.querySelectorAll("[data-masonry-suggestion-tag]")].map((link) => {
    const rect = link.getBoundingClientRect();
    const owner = link.parentElement.getBoundingClientRect();
    return {
      tag: link.dataset.masonrySuggestionTag,
      index: link.dataset.masonrySuggestionIndex,
      representative: link.dataset.masonrySuggestionRepresentative,
      pressed: link.getAttribute("aria-pressed"),
      rect: [rect.x - owner.x, rect.y - owner.y, rect.width, rect.height].map((value) => Math.round(value * 10) / 10),
      photos: [...link.querySelectorAll("[data-masonry-suggestion-image-layer]")]
        .map((image) => ({ layer: image.dataset.masonrySuggestionImageLayer, photo: image.dataset.masonrySuggestionPhoto })),
    };
  });
}

const browser = await chromium.launch({ headless: true });
try {
  for (const locale of ["vi", "en"]) {
    const portalPage = await browser.newPage({ viewport: { width: 1569, height: 912 } });
    await portalPage.goto(`${baseUrl}${locale === "en" ? "/en" : ""}/`, { waitUntil: "networkidle" });
    const portal = portalPage.locator(".service-portal").first();
    await portal.scrollIntoViewIfNeeded();
    const overlay = () => portal.locator(".portal-shade").evaluate((shade) => getComputedStyle(shade).backgroundColor);
    const normal = await overlay();
    assert.equal(normal, "rgba(0, 0, 0, 0.3)", `${locale}: portal keeps the Espacio 0.3 overlay`);
    await portal.hover();
    assert.equal(await overlay(), normal, `${locale}: portal hover keeps overlay darkness`);
    await portal.focus();
    assert.equal(await overlay(), normal, `${locale}: portal focus keeps overlay darkness`);
    await portalPage.close();
  }
  const page = await browser.newPage({ viewport: { width: 820, height: 1180 } });
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") pageErrors.push(message.text());
  });
  await page.goto(`${baseUrl}/advertising-products/?photo=${heroId}&tag=${activeTag}`, { waitUntil: "networkidle" });
  await page.locator(`[data-masonry-suggestion-tag="${activeTag}"]`).scrollIntoViewIfNeeded();
  await page.waitForFunction(() => document.querySelectorAll("[data-masonry-suggestion-tag]").length === 4);
  const initial = await page.evaluate(snapshotSuggestions);
  assert.equal(initial.length, 4, "D17 renders four fixed suggestion buttons");
  assert.equal(new Set(initial.map((item) => item.tag)).size, 4, "D17 does not duplicate suggestion tag IDs");
  assert.equal(initial.filter((item) => item.pressed === "true").length, 1, "D12 has one active suggestion");
  const active = initial.find((item) => item.tag === activeTag);
  assert(active, "initial URL tag is represented");
  assert.equal(active.pressed, "true", "initial URL tag is pressed");
  assert.equal(active.photos.length, 1, "active suggestion keeps one inert representative layer");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.waitForFunction((tag) => !document.querySelector(`[data-masonry-suggestion-tag="${tag}"] [data-masonry-suggestion-image-layer="next"]`), activeTag);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  assert.equal(await page.locator(`[data-masonry-suggestion-tag="${activeTag}"] [data-masonry-suggestion-image-layer="next"]`).count(), 0,
    "active suggestion does not start a hidden slideshow");

  const alternate = initial.find((item) => item.tag !== activeTag)?.tag;
  assert(alternate, "fixture has an alternate suggestion");
  const activeLink = page.locator(`[data-masonry-suggestion-tag="${activeTag}"]`);
  const inactiveLink = page.locator(`[data-masonry-suggestion-tag="${alternate}"]`);
  // The dark layer counts only when really shown: if opacity is not 1, return the opacity so the color assert fails.
  const inactiveOverlay = () => inactiveLink.evaluate((link) => {
    const after = getComputedStyle(link, "::after");
    return after.opacity === "1" ? after.backgroundColor : `opacity ${after.opacity}`;
  });
  // The dark layer waits for the background image to settle (image-wait spec S3): read after the button is is-media-settled.
  await page.waitForFunction((link) => link.classList.contains("is-media-settled"), await inactiveLink.elementHandle());
  // Wait for the dark layer's 0.45s media-fade-in animation to finish: reading early, opacity is not yet exactly 1.
  await page.waitForFunction((link) => getComputedStyle(link, "::after").opacity === "1", await inactiveLink.elementHandle());
  const inactiveNormal = await inactiveOverlay();
  assert.equal(inactiveNormal, "rgba(0, 0, 0, 0.5)", "settled inactive suggestion shows the 0.5 overlay");
  assert.equal(await inactiveLink.evaluate((link) => getComputedStyle(link).borderColor), "rgba(0, 0, 0, 0)",
    "image-backed inactive suggestion has no visible black border");
  const activeStyle = await activeLink.evaluate((link) => {
    const style = getComputedStyle(link);
    const label = getComputedStyle(link.querySelector(".detail-view__suggestion-label"));
    return {
      background: style.backgroundColor,
      borderColor: style.borderColor,
      borderWidth: style.borderWidth,
      labelColor: label.color,
    };
  });
  assert.deepEqual(activeStyle, {
    background: "rgb(255, 255, 255)",
    borderColor: "rgb(32, 33, 32)",
    borderWidth: "1px",
    labelColor: "rgb(32, 33, 32)",
  }, "active suggestion is white with black text and border");
  // Shimmer waiting for the image (media-delivery R6): the button's ::before, under the label.
  // unsettle: remove is-media-settled in the same evaluate as the read, because another slide's image loading may reattach the class between two reads.
  const sweep = (link, unsettle = false) => link.evaluate((node, unsettle) => {
    if (unsettle) node.classList.remove("is-media-settled");
    const style = getComputedStyle(node, "::before");
    // Turn off the image's opacity transition to read the target value instead of an in-flight frame.
    const image = node.querySelector("img");
    image.style.transition = "none";
    const opacity = Number(getComputedStyle(image).opacity);
    image.style.removeProperty("transition");
    return { animation: style.animationName, zIndex: style.zIndex, image: opacity };
  }, unsettle);
  await page.waitForFunction((link) => link.classList.contains("is-media-settled"), await inactiveLink.elementHandle());
  assert.equal((await sweep(inactiveLink)).animation, "none", "loaded suggestion stops the sweep");
  // Read when there is no push: the push animation of the old image overrides the CSS opacity during the 0.9s image change.
  await page.waitForFunction((link) => !link.querySelector('[data-masonry-suggestion-image-layer="next"]'), await inactiveLink.elementHandle());
  const inactiveSweep = await sweep(inactiveLink, true);
  // The dark layer shows only once the background image is decoded (image-wait spec S3): before settle ::after is transparent.
  // Wait for the dark layer's 250ms opacity transition to end then read the target value, not relying on a time mark.
  // Remove the class again in the same evaluate: another slide's image loading may reattach is-media-settled between two reads.
  const unsettledOverlay = await inactiveLink.evaluate((link) => {
    link.classList.remove("is-media-settled");
    document.getAnimations().filter((animation) => animation.effect?.target === link && animation.effect.pseudoElement === "::after")
      .forEach((animation) => animation.finish());
    return { settled: link.classList.contains("is-media-settled"), opacity: getComputedStyle(link, "::after").opacity };
  });
  assert.deepEqual(unsettledOverlay, { settled: false, opacity: "0" }, "unsettled suggestion shows only the sweep, no overlay");
  await inactiveLink.evaluate((link) => link.classList.add("is-media-settled"));
  assert.deepEqual(inactiveSweep, { animation: "media-sweep", zIndex: "1", image: 0 },
    "inactive suggestion sweeps under its label and hides the photo until it decodes");
  assert.equal((await sweep(activeLink)).animation, "none", "active suggestion has no sweep behind its hidden photo");
  await activeLink.hover();
  await page.waitForTimeout(650);
  const activeHoverMedia = await activeLink.evaluate((link) => [...link.querySelectorAll(".card-media__image")].map((image) => {
    const style = getComputedStyle(image);
    return { transform: style.transform, duration: style.transitionDuration, easing: style.transitionTimingFunction, property: style.transitionProperty };
  }));
  assert.equal(activeHoverMedia.length, 1, "active hover keeps one inert representative layer");
  assert.equal(await activeLink.locator(".detail-view__suggestion-label > span").evaluate((span) => getComputedStyle(span, "::after").transform),
    "matrix(0, 0, 0, 1, 0, 0)", "active suggestion hover keeps the underline hidden");
  assert(activeHoverMedia.every(({ transform }) => transform === "none"),
    "active suggestion hover keeps media transform inert");
  await page.mouse.move(0, 0);
  await activeLink.focus();
  await page.waitForTimeout(650);
  const activeFocusMedia = await activeLink.evaluate((link) => [...link.querySelectorAll(".card-media__image")].map((image) => {
    const style = getComputedStyle(image);
    return { transform: style.transform, duration: style.transitionDuration, easing: style.transitionTimingFunction };
  }));
  assert(activeFocusMedia.every(({ transform }) => transform === "none"),
    "active suggestion keyboard focus keeps media transform inert");
  await page.locator(`[data-masonry-suggestion-tag="${alternate}"]`).hover();
  await page.waitForTimeout(650);
  assert.equal(await inactiveOverlay(), inactiveNormal, "inactive suggestion hover keeps the same overlay");
  assert.equal(await inactiveLink.evaluate((link) => getComputedStyle(link).borderColor), "rgba(0, 0, 0, 0)",
    "image-backed inactive suggestion hover has no visible black border");
  const hoverStyle = await page.locator(`[data-masonry-suggestion-tag="${alternate}"]`).evaluate((link) => ({
    filter: getComputedStyle(link, "::after").filter,
    media: getComputedStyle(link.querySelector(".card-media__image")).transform,
  }));
  assert.equal(hoverStyle.filter, "none", "hover does not darken through a filter");
  assert.doesNotMatch(hoverStyle.media, /matrix\(1\.15, 0, 0, 1\.15/, "suggestion hover no longer zooms the photo");
  // The underline shares a rule with portal and nav: 3px, 4px from the text, scaleX 0.3s.
  const underline = (tag) => page.locator(`[data-masonry-suggestion-tag="${tag}"] .detail-view__suggestion-label > span`)
    .evaluate((span) => {
      const style = getComputedStyle(span, "::after");
      return { transform: style.transform, height: style.height, bottom: style.bottom, duration: style.transitionDuration,
        easing: style.transitionTimingFunction, width: style.width, text: span.getBoundingClientRect().width };
    });
  const hovered = await underline(alternate);
  assert.equal(hovered.transform, "matrix(1, 0, 0, 1, 0, 0)", "suggestion hover draws the underline");
  assert.deepEqual([hovered.height, hovered.bottom, hovered.duration, hovered.easing],
    ["3px", "-4px", "0.3s", "cubic-bezier(0.4, 0, 0, 1)"], "suggestion underline reuses the nav and portal underline");
  assert.equal(Math.round(parseFloat(hovered.width)), Math.round(hovered.text), "underline spans the label text only");
  const relatedLink = page.locator("[data-masonry-related-card] > a").first();
  await relatedLink.focus();
  await page.waitForTimeout(650);
  const relatedMedia = await relatedLink.evaluate((link) => {
    const style = getComputedStyle(link.querySelector(".card-media__image"));
    return { transform: style.transform, duration: style.transitionDuration, easing: style.transitionTimingFunction, property: style.transitionProperty };
  });
  // Card drops zoom, hover overlays a 20% dark layer like Pinterest (media-card R3, owner 2026-10-19).
  assert.doesNotMatch(relatedMedia.transform, /matrix\(1\.15, 0, 0, 1\.15/, "related card no longer zooms its media");
  assert(hasSharedMediaTiming(relatedMedia), "related card media keeps the 600ms ease-out transform contract");
  await page.mouse.move(0, 0);
  await page.waitForTimeout(650);
  assert.equal((await underline(alternate)).transform, "matrix(0, 0, 0, 1, 0, 0)", "underline retracts when hover leaves");
  await page.locator(`[data-masonry-suggestion-tag="${alternate}"]`).focus();
  await page.waitForTimeout(650);
  assert.equal((await underline(alternate)).transform, "matrix(1, 0, 0, 1, 0, 0)", "suggestion keyboard focus draws the underline");
  assert.equal(await inactiveOverlay(), inactiveNormal, "suggestion keyboard focus keeps the same overlay");
  assert.match(detailCss, /suggestion-link:focus-visible \{[\s\S]*?outline: 2px solid var\(--ink\);/, "focus has a dedicated ring");
  assert.doesNotMatch(detailCss, /aria-pressed="true"[^}]*background-clip:\s*text/s,
    "active suggestion text is not image-masked");
  await page.locator(`[data-masonry-suggestion-tag="${alternate}"]`).click();
  await page.waitForFunction((tag) => new URL(location.href).searchParams.get("tag") === tag, alternate);
  const changed = await page.evaluate(snapshotSuggestions);
  assert.deepEqual(
    changed.map(({ tag, index, representative, rect }) => ({ tag, index, representative, rect })),
    initial.map(({ tag, index, representative, rect }) => ({ tag, index, representative, rect })),
    "tag activation keeps IDs, order, representatives, and rectangles stable",
  );
  assert.equal(changed.filter((item) => item.pressed === "true")[0]?.tag, alternate, "alternate is only active suggestion");

  await page.locator(`[data-masonry-suggestion-tag="${alternate}"]`).press("Enter");
  await page.waitForFunction(() => !new URL(location.href).searchParams.has("tag"));
  const cleared = await page.evaluate(snapshotSuggestions);
  assert.deepEqual(
    cleared.map(({ tag, index, representative, rect }) => ({ tag, index, representative, rect })),
    initial.map(({ tag, index, representative, rect }) => ({ tag, index, representative, rect })),
    "toggle-off retains all fixed slots",
  );
  assert.equal(cleared.filter((item) => item.pressed === "true").length, 0, "toggle-off clears pressed state");
  assert(cleared.every((item) => item.photos.length >= 1 && item.photos.length <= 2
    && item.photos.every(photo => ADVERTISING_CARDS.find(card => card.id === photo.photo)?.tagIds.includes(item.tag))),
  "off state shows only images belonging to the suggestion, with at most two crossfade layers");

  await page.setViewportSize({ width: 390, height: 568 });
  const offscreenTag = initial.at(-1).tag;
  await page.evaluate(() => {
    document.querySelector("[data-detail-suggestion]").style.marginTop = "1000px";
    document.querySelector("[data-detail-info]").scrollTop = 0;
  });
  await page.waitForFunction((tag) => {
    const info = document.querySelector("[data-detail-info]").getBoundingClientRect();
    const button = document.querySelector(`[data-masonry-suggestion-tag="${tag}"]`).getBoundingClientRect();
    return button.top >= info.bottom;
  }, offscreenTag);
  await page.evaluate((tag) => document.querySelector(`[data-masonry-suggestion-tag="${tag}"]`).click(), offscreenTag);
  await page.waitForFunction((tag) => new URL(location.href).searchParams.get("tag") === tag, offscreenTag);
  // A push running when the cluster leaves the viewport or the button is turned on stops in place (R6); the "next" layer may still be in the DOM
  // but the on button hides the image (CSS opacity transition); what must hold is that no slideshow animation of that row is still running.
  const runningLayers = tag => page.evaluate(id => [...document.querySelectorAll(`[data-masonry-suggestion-tag="${id}"] img`)]
    .flatMap(image => image.getAnimations()).filter(animation => animation.constructor === Animation && animation.playState === "running").length, tag);
  await page.waitForTimeout(200);
  assert.equal(await runningLayers(offscreenTag), 0, "offscreen active row has no hidden slideshow");
  await page.locator(`[data-masonry-suggestion-tag="${offscreenTag}"]`).scrollIntoViewIfNeeded();
  await page.waitForTimeout(200);
  assert.equal(await runningLayers(offscreenTag), 0, "onscreen active row stays static");

  await page.evaluate(() => window.TruongThinhMasonry.unmount());
  await page.waitForTimeout(6_000);
  const cleaned = await page.evaluate(() => ({
    nextLayers: document.querySelectorAll('[data-masonry-suggestion-image-layer="next"]').length,
    animations: [...document.querySelectorAll("[data-masonry-suggestion-image-layer]")]
      .flatMap((image) => image.getAnimations()).length,
  }));
  assert.deepEqual(cleaned, { nextLayers: 0, animations: 0 }, "unmount removes D12 animation work");
  assert.deepEqual(pageErrors, [], "D12 motion emits no runtime errors");
  await page.close();

  const reduced = await browser.newPage({ viewport: { width: 820, height: 1180 }, reducedMotion: "reduce" });
  await reduced.goto(`${baseUrl}/en/advertising-products/?photo=${heroId}&tag=${activeTag}`, { waitUntil: "networkidle" });
  await reduced.locator(`[data-masonry-suggestion-tag="${activeTag}"]`).scrollIntoViewIfNeeded();
  await reduced.waitForFunction(() => document.querySelectorAll("[data-masonry-suggestion-tag]").length === 4);
  const reducedState = await reduced.evaluate(snapshotSuggestions);
  assert(reducedState.every((item) => item.photos.length === 1), "reduced motion has no second image layer");
  assert(reducedState.every((item) => item.photos[0].photo === item.representative), "reduced motion keeps representatives static");
  const reducedAlternate = reducedState.find((item) => item.tag !== activeTag).tag;
  await reduced.locator(`[data-masonry-suggestion-tag="${reducedAlternate}"]`).hover();
  const reducedMedia = await reduced.locator(`[data-masonry-suggestion-tag="${reducedAlternate}"] .card-media__image`).evaluate((image) => {
    const style = getComputedStyle(image);
    return { transform: style.transform, duration: style.transitionDuration };
  });
  assert.equal(reducedMedia.transform, "none", "reduced motion removes the shared media zoom");
  assert.equal(reducedMedia.duration, "0s", "reduced motion leaves no suggestion media transition");
  // A loaded link drops the shimmer; unsettle to read the loading style.
  const reducedSweep = await reduced.locator(`[data-masonry-suggestion-tag="${reducedAlternate}"]`)
    .evaluate((link) => {
      link.classList.remove("is-media-settled");
      const name = getComputedStyle(link, "::before").animationName;
      link.classList.add("is-media-settled");
      return name;
    });
  assert.equal(reducedSweep, "media-breathe", "reduced motion suggestion breathes instead of sweeping");
  await reduced.close();

  const direct = await browser.newPage({ viewport: { width: 820, height: 1180 } });
  await direct.goto(`${baseUrl}/advertising-products/?photo=kiosk-posm-01&tag=use-sampling`, { waitUntil: "networkidle" });
  await direct.waitForSelector('[data-masonry-suggestion-tag="use-sampling"][aria-pressed="true"]');
  assert.equal(await direct.locator("[data-masonry-suggestion-tag]").count(), 4, "direct URL keeps four fixed D17 slots");
  await direct.close();
} finally {
  await browser.close();
}
