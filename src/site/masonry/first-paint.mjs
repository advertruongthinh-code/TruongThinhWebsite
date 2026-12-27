// Inlined into every Advertising page by advertising-template.mjs, right before </main>. A card page opened directly shows its name, description
// and price button from the first paint (site-shell R7, owner 2026-12-27): fills the photo view from the static block of the page and lays it
// out as the runtime will, with the photo frame empty. The runtime then takes the view over in place (revealPhotoView in runtime.mjs).
import { applyDetailGeometry, createInfoMeasure, detailFrameOptions, layoutViewportHeight, measuredDetailGeometry, renderDescription } from "./detail-frame.mjs";
import { masonrySpacing } from "./layout.mjs";
import { syncScrollBox } from "./scroll-box.mjs";

const view = document.querySelector("[data-detail-view]");
const card = document.querySelector("[data-masonry-card-static]");

if (card && document.documentElement.hasAttribute("data-content-first")) {
  const part = (name) => view.querySelector(`[data-detail-${name}]`);
  const parts = { view, info: part("info"), description: part("description"), descriptionBox: part("description-box"), expand: part("expand") };
  const imageWidth = Number(card.dataset.coverWidth);
  const imageHeight = Number(card.dataset.coverHeight);
  const ratio = imageWidth / imageHeight;
  renderDescription(parts.description, card.querySelector("p").textContent);
  // The page source names a placeholder photo; without a src the frame stays its plain waiting surface.
  [part("image"), part("background")].forEach((image) => image.removeAttribute("src"));
  const count = card.querySelectorAll("figure").length;
  if (count > 1) {
    // Holds the height of the thumbnail strip, which the runtime builds (renderPrimaryThumbs).
    const strip = document.createElement("div");
    strip.className = "detail-view__media-thumbs";
    strip.dataset.firstThumbs = "";
    strip.inert = true;
    strip.style.setProperty("--detail-thumb-ratio", String(ratio));
    strip.append(...Array.from({ length: count }, () => document.createElement("button")));
    parts.descriptionBox.before(strip);
  }
  if (card.dataset.coverColor) view.style.setProperty("--first-paint-color", card.dataset.coverColor);
  view.dataset.firstPaint = "";
  view.hidden = false;
  // Detail has no hero, its header is always collapsed (advertising-detail R10).
  document.querySelector(".site-header")?.classList.add("is-collapsed");
  const lay = () => {
    if (!("firstPaint" in view.dataset)) return;
    const layoutViewportWidth = document.documentElement.clientWidth;
    view.style.setProperty("--gutter", `${masonrySpacing(layoutViewportWidth).outer}px`);
    const options = detailFrameOptions(parts, {
      layoutViewportWidth, viewportHeight: layoutViewportHeight(), fullDescription: /** @type {any} */ (window).TruongThinhEnv.phone.matches,
    });
    const measure = createInfoMeasure(parts, ratio);
    applyDetailGeometry(view, measuredDetailGeometry({ ...options, imageWidth, imageHeight },
      { measureDescriptionHeight: measure, measureDescriptionMinimumHeight: measure }), ratio);
    // Its bar narrows the text column of a description that scrolls.
    syncScrollBox(part("description-scroll"), part("description-bar"));
  };
  lay();
  document.fonts.ready.then(lay);
  addEventListener("resize", lay);
}
