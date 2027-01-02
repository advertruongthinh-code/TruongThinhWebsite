import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const runtime = await readFile(new URL("../../../src/site/masonry/runtime.mjs", import.meta.url), "utf8");
const frameSource = await readFile(new URL("../../../src/site/masonry/detail-frame.mjs", import.meta.url), "utf8");
const hostSource = await readFile(new URL("../../../src/site/masonry/host.mjs", import.meta.url), "utf8");
const detailSource = await readFile(new URL("../../../src/site/detail.js", import.meta.url), "utf8");
const motionSource = await readFile(new URL("../../../src/site/motion.js", import.meta.url), "utf8");
const viewerSource = await readFile(new URL("../../../src/site/masonry/detail-viewer.mjs", import.meta.url), "utf8");

assert.match(detailSource, /import\("\/assets\/vendor\/swiper-[\d.]+\/swiper\.mjs"\)/, "detail runtime loads the Swiper core only for carousel routes");
for (const moduleName of ["mousewheel", "pagination", "a11y"]) {
  assert.match(detailSource, new RegExp(`import\\("/assets/vendor/swiper-[\\d.]+/modules/${moduleName}\\.mjs"\\)`), `${moduleName} module is missing`);
}
assert.match(detailSource, /slidesPerView:\s*"auto"/);
assert.match(detailSource, /autoHeight:\s*true/);
assert.match(detailSource, /speed:\s*reduceMotion\s*\?\s*0\s*:\s*500/);
assert.match(detailSource, /spaceBetween:\s*10[\s\S]*?breakpoints:\s*\{[\s\S]*?600:\s*\{\s*spaceBetween:\s*20\s*\}/);
assert.match(detailSource, /mousewheel:\s*\{[\s\S]*?forceToAxis:\s*true[\s\S]*?releaseOnEdges:\s*true/);
assert.match(detailSource, /pagination:\s*\{[\s\S]*?clickable:\s*true/);
assert.match(detailSource, /\.destroy\(true,\s*true\)/, "carousel instances must be destroyed with their generated state");

assert.match(runtime, /export async function mountMasonry/);
assert.match(runtime, /import\(["']\.\.\/advertising-products\/catalog-artifact\.mjs["']\)/, "runtime loads output artifact once");
assert.match(runtime, /from ["']\.\/layout\.mjs["']/, "runtime uses the shared pure layout core");
assert.match(runtime, /compileMasonryLayout/);
assert.match(hostSource, /getVirtualWindow/, "the shared host computes the scroll window");
assert.match(runtime, /layoutAlgorithmVersion[^\n]*MASONRY_LAYOUT_VERSION/, "runtime fails closed on artifact schema mismatch");
assert.ok(
  runtime.indexOf("artifact.layoutAlgorithmVersion") < runtime.indexOf("const categories = artifact.categories"),
  "artifact version is validated before dependencies or runtime data are used",
);
assert.match(runtime, /if \(signal\?\.aborted\) return \(\) => \{\}/, "runtime checks route abort after artifact await");
assert.doesNotMatch(runtime, /from ["']\.\/catalog\.mjs["']|ADVERTISING_CARDS/, "runtime cannot read source catalog records");
assert.doesNotMatch(runtime, /RATIO_UNITS|visibleBatches|geometry\.batches|Math\.min\(4\s*,/, "runtime has no rank-v2 layout or column cap");
assert.match(runtime, /document\.documentElement\.clientWidth/, "geometry uses full layout viewport width");
assert.match(runtime, /layoutViewportWidth(?::| =) document\.documentElement\.clientWidth/, "compiler receives the layout viewport rather than grid width");
assert.match(runtime, /layoutViewportWidth/, "shared core receives the full viewport width");
assert.match(runtime, /GEOMETRY_CACHE_LIMIT/, "geometry cache has an explicit bound");
// Main grid replays entries the visitor packed for (filter, band, seed) (masonry-live-layout R1, R2).
const mainGridRequest = runtime.slice(runtime.indexOf("const geometryRequest = "), runtime.indexOf("const cacheGeometry = "));
assert.match(runtime, /const packKey = \(band, targetFilter\) => `\$\{targetFilter\}\|\$\{band\.key\}\|\$\{browseHistory\.current\.seed\}`/, "packed entries follow filter, band and browse seed");
assert.match(mainGridRequest, /replayLayout\(\{/, "main grid replays packed entries");
assert.match(mainGridRequest, /stackLayout\(\{/, "main grid falls back to the stack layout");
assert.doesNotMatch(mainGridRequest, /compileInWorker|compileMasonryLayout|takeWorker/, "main grid never runs the search solver");
assert.ok(
  runtime.indexOf("if (hasLaidOut && !membershipChanged && !geometryChanged) return;")
    < runtime.indexOf("const nextPositions = samePositions ? gridHost.positions : new Map(geometry.placements.map"),
  "unchanged scroll frames return before allocating a full-dataset position map",
);
assert.doesNotMatch(hostSource, /window\.Masonry/, "slides run on Web Animations, not the Masonry library (masonry-live-layout R7)");
assert.match(hostSource, /\{ id: SLIDE_ID, duration: DUR\.card, easing: "ease" \}/, "slides keep the 0.4 s card duration and ease, all cards at once (no stagger)");
assert.match(runtime, /retainCohort \? new Set\(\[\.\.\.currentKeep, \.\.\.normalKeep\]\) : normalKeep/, "filter motion stays bounded");
assert.match(hostSource, /cancelTransitions: \(\) => cancelMotions\(\)/, "both grids cancel slides and size morphs before reconciliation");
assert.match(runtime, /gridHost\.track\(child\.animate\(/, "size morphs are tracked with the slides, so cancelling needs no getAnimations() scan");
assert.match(runtime, /pendingScroll = true/, "scroll during morph is retained for one catch-up");
assert.match(runtime, /node === document\.activeElement \|\| node\.contains\(document\.activeElement\)/, "focused cards remain mounted");
assert.match(runtime, /for \(const placement of visiblePlacements\)/, "virtualization mounts direct placements instead of closed batches");
const filterClickHandler = runtime.slice(runtime.indexOf("const onRailClick = (event) => {"));
assert.ok(
  filterClickHandler.indexOf("event.preventDefault();")
    < filterClickHandler.indexOf("if (nextFilter === filter && !search) {"),
  "active filter clicks are canceled before the same-filter no-op",
);
assert.match(runtime, /normalizeMasonrySettings/);
assert.match(runtime, /normalizeMasonrySettings\(artifact\.settings\)/, "retired public settings are normalized before compile");
assert.match(runtime, /settings,/, "normalized settings are passed to the layout compiler");
assert.match(runtime, /masonry-card__media--natural/, "catalog cards use a natural media surface");
assert.match(runtime, /querySelectorAll\("\.masonry-card__foreground"\)[\s\S]*is-masonry-media-ready/, "the single foreground keeps the replayable media entrance");
assert.match(runtime, /data-masonry-span|dataset\.masonrySpan/, "solver span is available for focused geometry QA");
assert.doesNotMatch(runtime, /presentationCanvas|fitMode|mediaCandidates|masonry-card__backplate|data-media-fit|media--canvas/, "legacy canvas, fit, and backplate consumers are removed");
assert.match(runtime, /artifactDataHash|artifactCacheIdentity|settingsHash/, "geometry cache identity includes artifact data");
assert.match(runtime, /diagnostics/, "invalid or incomplete compiler diagnostics are surfaced before mounting");
assert.match(runtime, /diagnosticCode && diagnosticCode !== "needs-media"/, "needs-media remains a non-fatal layout diagnostic");
assert.match(runtime, /masonryLayoutStatus = diagnosticCode/, "runtime surfaces non-fatal diagnostics on the grid");
assert.match(runtime, /export function compileMasonryGeometry/, "runtime geometry diagnostics have an executable seam");
assert.doesNotMatch(runtime, /const revealedCards = new Set\(\)/, "media reveal cannot be disabled permanently at module scope");
assert.match(runtime, /new IntersectionObserver\(/, "one catalog observer owns viewport re-entry");
assert.match(runtime, /intersectionRatio === 0/, "media re-arms only after a full viewport exit");
assert.match(runtime, /\.disconnect\(\)/, "catalog cleanup disconnects its viewport observer");
assert.match(runtime, /const updateLocalizedContent = \(\) => \{[\s\S]*?querySelector\("\.masonry-card__foreground"\)/, "foreground alone retains localized meaningful alt");
assert.match(runtime, /let cleaned = false;[\s\S]*if \(cleaned\) return;[\s\S]*signal\?\.removeEventListener\("abort", cleanup\)/, "manual cleanup is idempotent and releases the parent abort listener");
assert.match(viewerSource, /dialog\.showModal\(\)/, "expanded photo uses the native modal focus boundary");
assert.match(viewerSource, /const stops = \(\) => \[1, cover, 2 \* cover\]/, "buttons and wheel stop at fit, cover, and 2x-cover");
assert.match(viewerSource, /Math\.max\(viewport\.clientWidth \/ visualWidth, viewport\.clientHeight \/ visualHeight\)/, "cover uses the limiting viewport axis of the turned image instead of a fixed percentage");
assert.doesNotMatch(viewerSource, /resetButton/, "the viewer has no reset button; minus, middle click and tap return to fit (owner 2026-10-25)");
assert.match(viewerSource, /viewport\.addEventListener\("wheel"[\s\S]*?setScale\(nextStop\(event\.deltaY < 0 \? 1 : -1\), event\)/, "wheel zoom reuses the shared scale stops and cursor anchor");
assert.match(viewerSource, /event\.button === 1[\s\S]*?setScale\(1\)/, "middle click returns the shared zoom state to fit");
assert.match(viewerSource, /pointerdown[\s\S]*setPointerCapture[\s\S]*pointermove[\s\S]*pointercancel/, "viewer supports bounded pointer and touch pan cleanup");
assert.match(viewerSource, /event\.key === "ArrowLeft"[\s\S]*renderTransform\(\)/, "zoomed viewer exposes keyboard pan");
assert.match(viewerSource, /event\.key === "Tab"[\s\S]*visibleControls/, "viewer traps focus across enabled visible controls");
assert.match(viewerSource, /event\.preventDefault\(\);[\s\S]*event\.stopPropagation\(\);[\s\S]*close\(\);/, "dialog Escape closes before photo history sees it");
assert.match(motionSource, /lockLogicalScroll[\s\S]*unlockLogicalScroll/, "viewer scroll lock uses the logical-scroll owner");
assert.match(runtime, /heroImage: photoImage/, "viewer receives the rendered hero");
assert.match(frameSource, /detailLayout = primary\.mode/, "photo mode comes from viewport-aware golden geometry");
assert.match(detailSource, /mountMasonry\(container,[\s\S]*?softNavigation,/, "detail forwards the Barba remount context");
assert.match(motionSource, /softNavigation:\s*true/, "Barba marks destination remounts");
assert.match(frameSource, /computeDetailGeometry\(/, "the shared pure geometry owns responsive primary spans");
assert.doesNotMatch(runtime, /whenPhotoImageReady/, "morph feedback must not wait for a full image network request");
assert.match(detailSource, /GSAP 3\.15\.1[\s\S]*optional: true[\s\S]*SplitText 3\.15\.1[\s\S]*optional: true/, "animation-only dependencies should not block catalog mount");
assert.match(detailSource, /if \(!dependency\.optional\) throw error/, "required catalog dependencies should remain fail closed");

assert.match(motionSource, /addEventListener\("popstate",[\s\S]*window\.barba\.init\(/, "query popstate listener is registered before Barba init");
assert.match(motionSource, /barba\?\.history\?\.change\?\.\(nextHref, "popstate", event\)/, "handled query popstate synchronizes Barba before suppressing its transition");
assert.match(motionSource, /advertising\?\.getCurrentHref\?\.\(\) \|\| window\.barba\?\.history\?\.current\?\.url/, "query popstate uses the runtime's current pointer when native history is active");
assert.ok(
  motionSource.indexOf('window.barba?.history?.change?.(nextHref, "popstate", event)')
    < motionSource.indexOf("advertising.handlePopState?.("),
  "Barba pointer is synchronized before the query runtime applies destination state",
);
assert.match(hostSource, /plainLeftClick = \(event\) => event\.button === 0 && !event\.altKey && !event\.ctrlKey && !event\.metaKey && !event\.shiftKey/, "modified card activations keep native anchor behavior");
assert.match(runtime, /!plainLeftClick\(event\)\) return;/, "card clicks go through the shared plain-left-click guard");
assert.match(runtime, /retainedPhotoIds/, "catalog exposes an explicit bounded retention seam");
assert.match(detailSource, /getLogicalScroll|TruongThinhMotion/, "Advertising lifecycle receives the narrow logical-scroll facade");

console.log("[advertising-products-lifecycle] source contracts (soft baseline) passed");
