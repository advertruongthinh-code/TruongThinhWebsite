// Features the owner removed stay removed (ci-test-suites R19): no markup, script or build generator of the public site may
// produce these class or data-* names again. One static scan replaces the browser checks that counted them on every page;
// those could not fail once the names were gone, and a name brought back under a new spelling needs its own test anyway.
import assert from "node:assert/strict";
import test from "node:test";
import { isProduced, siteProducerText } from "./selector-producers.mjs";

export const REMOVED = {
  "data-detail-title": "Advertising detail has no image title (owner 2026-11-09)",
  "data-detail-tags": "Advertising detail has no tag row",
  "data-detail-tag": "Advertising detail has no tag row",
  "data-detail-tag-reset": "the suggestion toggle replaces the standalone tag reset",
  "data-detail-back": "Advertising detail has no back button",
  "data-detail-return": "the standalone Back of the viewer is removed",
  "data-detail-close": "the viewer has no close button (owner 2026-11-14)",
  "data-detail-zoom-in": "the viewer has no zoom buttons (owner 2026-11-14)",
  "data-detail-zoom-out": "the viewer has no zoom buttons (owner 2026-11-14)",
  "data-detail-zoom-reset": "the viewer has no reset button (owner 2026-10-25)",
  "data-detail-viewer-step": "the viewer has no arrows",
  "data-detail-media-dots": "the primary has no dots",
  "detail-view__media-dots": "the primary has no dots",
  "data-masonry-media-playback": "card videos have no playback button (media-card R4)",
  "data-masonry-media-duration": "cards show no video duration pill (media-card R2, owner 2026-11-10)",
  "data-detail-morph": "grid and detail swap the photo in place, without a morph clone",
  "data-glass-reveal": "photos reveal through frosted glass on the Flow canvas, no reveal Kính (2026-11-12)",
  "rail-panel": "hovering an Advertising rail cluster opens no product list (2026-10-17)",
  "search-bar__status": "search has no status panel",
  "data-search-status": "search has no status panel",
  "blk-news-card__meta": "the News list shows the title only",
  "footer-bottom": "the footer has no copyright row",
  "footer-brand": "the footer has no brand block",
  "hero-index": "the home hero has no slide index",
  "about-hero__chapters": "the About hero has no chapter list",
  "detail-duo": "detail pages dropped the duo (Residential, Commercial, About)",
  "detail-index-hero__scroll": "masonry pages drop the scroll cue (owner 2026-11-18)",
  "masonry-card__backplate": "natural media cards have no backplate",
  "data-gallery-prev": "the Gallery has no prev, next buttons",
  "data-gallery-next": "the Gallery has no prev, next buttons",
  "data-motion-hero-zoom": "the hero zoom branch is gone (2026-10-05)",
};

test("no removed feature is produced again", () => {
  const back = Object.entries(REMOVED).filter(([name]) => isProduced(name, siteProducerText()))
    .map(([name, why]) => `${name}: ${why}`);
  assert.deepEqual(back, [], `Removed features are produced again by src/site or scripts/site; the owner removed them:\n${back.join("\n")}`);
});
