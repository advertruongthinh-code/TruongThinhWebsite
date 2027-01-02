// The primary block of a card page: what its boxes hold and measure. The runtime and the inline first-paint script (first-paint.mjs) both
// build it from here, so the text painted before any script file stands exactly where the runtime puts it.
import { columnsForWidth, computeDetailGeometry } from "./layout.mjs";

// The detail thumbnail strip spans the info column: the whole number of slots `base` high (width `base` times the media ratio) plus the 8px gap
// that fit, each widened to share the leftover (owner 2026-11-12). Every thumbnail keeps its media's ratio (owner 2026-11-14; media of one
// card share one ratio), so the value is the thumbnail width. `base` is CSS --thumb-base, a share of the screen height (owner 2026-11-24).
const detailThumbSize = (width, ratio, base) => (width + 8) / Math.max(1, Math.floor((width + 8) / (base * ratio + 8))) - 8;
const thumbBase = (node) => parseFloat(getComputedStyle(node).getPropertyValue("--thumb-base")) || 60;
// Collapsed header: row height, padding at both ends and the 1px border (style.css --header-collapsed-pad).
export const collapsedHeaderHeight = () => {
  const root = getComputedStyle(document.documentElement);
  return (Number.parseFloat(root.getPropertyValue("--header-collapsed-row-height")) || 0)
    + 2 * (Number.parseFloat(root.getPropertyValue("--header-collapsed-pad")) || 10) + 1;
};
// Height of the layout viewport, read from a probe: innerHeight moves with a phone's address bar. motion.js reads the same probe.
export const layoutViewportHeight = () => {
  let probe = document.querySelector(".site-viewport-metrics");
  if (!probe) {
    probe = document.createElement("div");
    probe.className = "site-viewport-metrics";
    probe.setAttribute("aria-hidden", "true");
    document.body.append(probe);
  }
  return probe.getBoundingClientRect().height || innerHeight;
};

// Detail breadcrumb (owner 2026-11-14): the card's cluster (short rail name), then its main product; no root level. Every level is a filter
// with a page, so each crumb is a real link; a level with no page is left out. pages is artifact.pages, categories carry the rail names.
export function detailBreadcrumb(card, { categories = [], pages = [] } = {}) {
  if (!card) return [];
  const pageByFilter = new Map(pages.map((page) => [page.filter, page]));
  const cluster = categories.find((entry) => entry.slug === card.category);
  const product = pageByFilter.get(card.productIds?.[0]);
  return [
    cluster && pageByFilter.has(cluster.slug) && { filter: cluster.slug, labelVi: cluster.titleVi, labelEn: cluster.titleEn },
    product && product.filter !== card.category && { filter: product.filter, labelVi: product.labelVi, labelEn: product.labelEn },
  ].filter(Boolean);
}

// Description text (media-seo R7, owner 2026-11-22): a blank line opens a new paragraph, a line starting "• " is a bullet
// with a hanging indent. Built from text nodes only, the description stays plain text in data.
export const renderDescription = (node, text) => {
  let gap = false;
  const rows = [];
  for (const line of text.split("\n")) {
    if (!line.trim()) { gap = rows.length > 0; continue; }
    const row = document.createElement("span");
    row.className = line.startsWith("• ") ? "detail-description__bullet" : "detail-description__line";
    if (gap) row.classList.add("is-new-paragraph");
    if (line.startsWith("• ")) {
      const mark = document.createElement("span");
      const body = document.createElement("span");
      mark.textContent = "•";
      body.textContent = line.slice(2);
      row.append(mark, body);
    } else row.textContent = line;
    rows.push(row);
    gap = false;
  }
  node.replaceChildren(...rows);
};

// view, info, description, descriptionBox, expand below: the photo view and its [data-detail-*] nodes.
// Everything computeDetailGeometry takes from the page rather than from the card.
export function detailFrameOptions({ view, expand }, { layoutViewportWidth, viewportHeight, fullDescription }) {
  const viewStyle = getComputedStyle(view);
  const expandStyle = expand ? getComputedStyle(expand) : null;
  return {
    layoutViewportWidth, viewportHeight, fullDescription, columns: columnsForWidth(layoutViewportWidth),
    // The header on detail is always collapsed (advertising-detail R10).
    headerHeight: collapsedHeaderHeight(),
    safeTop: parseFloat(viewStyle.getPropertyValue("--masonry-safe-top")) || 0,
    safeBottom: parseFloat(viewStyle.getPropertyValue("--masonry-safe-bottom")) || 0,
    minimumImageZoneHeight: expandStyle ? Math.ceil(expand.offsetHeight + 2 * (parseFloat(expandStyle.bottom) || 0)) : 0,
  };
}

// Heights the info column needs at a width: its natural height, or with `basePrimary` the least it can shrink to. The solver asks for both at
// the same width: measure once, each measurement forces one style and layout pass of info (decision phone-frame-budget).
// `texts`: every description the box will show; the natural height is that of the tallest one.
export function createInfoMeasure({ view, info, description, descriptionBox }, ratio, texts = []) {
  const measures = new Map();
  const measureOnce = (width, mode) => {
    view.dataset.detailLayout = mode;
    const previousWidth = info.style.width;
    const previousHeight = info.style.height;
    try {
      info.style.width = `${width}px`;
      info.style.height = "auto";
      // Measure with the thumbnail size this width will get, the strip height follows it.
      info.style.setProperty("--detail-thumb-size", `${detailThumbSize(width, ratio, thumbBase(info))}px`);
      // A locale change runs a scale(0.9) transition on main: the rect shrinks with the scale so divide again by the set width,
      // otherwise info is 10% shorter and the description is clipped.
      const infoRect = info.getBoundingClientRect();
      const naturalHeight = Math.ceil(infoRect.width ? infoRect.height * width / infoRect.width : infoRect.height);
      const controls = [...info.children].filter(node => node !== descriptionBox
        && !node.hidden);
      const controlsHeight = controls.reduce((sum, node) => {
        const style = getComputedStyle(node);
        return sum + node.offsetHeight + (parseFloat(style.marginTop) || 0) + (parseFloat(style.marginBottom) || 0);
      }, 0);
      const lineHeight = parseFloat(getComputedStyle(description).lineHeight);
      const gap = parseFloat(getComputedStyle(info).rowGap) || 0;
      const shownHeight = description.offsetHeight;
      const shown = [...description.childNodes];
      const tallest = Math.max(shownHeight, ...texts.map((text) => {
        renderDescription(description, text);
        return description.offsetHeight;
      }));
      if (texts.length) description.replaceChildren(...shown);
      return {
        naturalHeight: naturalHeight + tallest - shownHeight,
        // A long description keeps at least three lines so the scroll area stays readable (owner 2026-10-24).
        floor: Math.ceil(controlsHeight + Math.min(3 * lineHeight, shownHeight)
          + controls.length * gap) + 1,
      };
    } finally {
      info.style.width = previousWidth;
      info.style.height = previousHeight;
      info.style.removeProperty("--detail-thumb-size");
    }
  };
  return (width, mode, basePrimary = null) => {
    if (!info) return 0;
    const key = `${width}:${mode}`;
    if (!measures.has(key)) measures.set(key, measureOnce(width, mode));
    else view.dataset.detailLayout = mode;
    const { naturalHeight, floor } = measures.get(key);
    return basePrimary ? floor : naturalHeight;
  };
}

// Primary geometry, settled in two passes when info can be measured: the first gives the info width, the second takes its heights.
export function measuredDetailGeometry(options, { measureDescriptionHeight, measureDescriptionMinimumHeight } = {}) {
  const base = computeDetailGeometry(options);
  if (typeof measureDescriptionHeight !== "function" && typeof measureDescriptionMinimumHeight !== "function") return base;
  return computeDetailGeometry({ ...options,
    descriptionHeight: typeof measureDescriptionHeight === "function" ? measureDescriptionHeight(base.descriptionWidth, base.mode) : 0,
    minimumDescriptionHeight: typeof measureDescriptionMinimumHeight === "function" ? measureDescriptionMinimumHeight(base.descriptionWidth, base.mode, base) : 0 });
}

export function applyDetailGeometry(view, primary, ratio) {
  view.dataset.detailLayout = primary.mode;
  view.dataset.masonryPrimarySpan = String(primary.span);
  for (const [key, value] of Object.entries({
    top: primary.top, gap: primary.gap, "primary-width": primary.width, "primary-height": primary.height,
    "image-zone-width": primary.imageZoneWidth, "image-zone-height": primary.imageZoneHeight,
    "description-width": primary.descriptionWidth, "description-height": primary.descriptionHeight,
    "internal-gap": primary.internalGap,
    "thumb-size": detailThumbSize(primary.descriptionWidth, ratio, thumbBase(view)),
  })) view.style.setProperty(`--detail-${key}`, `${value}px`);
}
