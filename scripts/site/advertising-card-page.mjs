// One Advertising card as the build writes it: its entry in the catalog and its page. Pure module, no Node built-ins: the build
// (catalog.mjs, prepare-static-assets.mjs) and the editor preview (src/cms/preview-data.ts) call the same functions.
import { ADVERTISING_CLUSTERS, ADVERTISING_PRODUCTS } from "../../src/site/advertising-products/taxonomy.mjs";
import { MEDIA_COLORS } from "../../src/site/media-lib/colors.mjs";
import { mediaColorKey } from "../../src/site/media-lib/responsive-image.mjs";
import { sampleLine } from "../../src/site/masonry/ask-price.mjs";
import { detailBreadcrumb } from "../../src/site/masonry/detail-frame.mjs";
import { PUBLIC_ORIGIN, alternateLinks, breadcrumbLd, cardHref, descriptionPatch, escapeHtml, homePath, languageLinks, localePrefix, localized, localizedLd, ogImageTag, replaceCounted, titleTag } from "./lib-pure.mjs";
import { absoluteSrc } from "./media-src.mjs";

const clusterIdByProductId = new Map(ADVERTISING_PRODUCTS.map((product) => [product.id, product.cluster]));

// Catalog entry of a card record. mediaItems, coverMediaId: checked by the caller (validateAdvertisingCardMedia on the build).
export function compileCard(record, { mediaItems, coverMediaId }) {
  const card = { ...record };
  const media = { ...record.media };
  // Set again below or by the catalog; layoutSpan is an old field.
  for (const key of ["media", "mediaItems", "coverMediaId", "rank", "layoutSpan"]) delete card[key];
  for (const key of ["id", "sourceOrder"]) delete media[key];
  return {
    ...card,
    // A card belongs to the cluster of its main product (taxonomy R1); test fixtures without productIds keep their category.
    category: card.productIds ? clusterIdByProductId.get(card.productIds[0]) : card.category,
    // The photo's products are also product-group tags, so ?tag= and the suggestion button work with the new products (taxonomy R7).
    // clusterIds: the cluster of each product, in productIds order, for filtering and ranking by cluster (taxonomy R1).
    ...(card.productIds ? {
      tagIds: [...card.productIds, ...card.tagIds],
      clusterIds: card.productIds.map((id) => clusterIdByProductId.get(id)),
    } : {}),
    media,
    mediaItems,
    coverMediaId,
  };
}

// Path of an Advertising list page; the root page has an empty slug.
export const pageHref = (locale, page) => `${localePrefix(locale)}/advertising-products/${page[locale] ? `${page[locale]}/` : ""}`;
export const pageLink = (page) => localized("a", { vi: page.labelVi, en: page.labelEn }, ` href="${pageHref("vi", page)}" data-en-href="${pageHref("en", page)}"`);
// Locale field of a catalog entry: "label" gives labelVi or labelEn.
export const field = (entry, name, locale) => entry[`${name}${locale === "vi" ? "Vi" : "En"}`];
// Breadcrumb trail: home, then the given list pages from the root page down.
export const advertisingCrumbs = (locale, trail) => [["Trường Thịnh", homePath(locale)], ...trail.map((entry) => [field(entry, "label", locale), pageHref(locale, entry)])];
// The slogan becomes p.hero-title keeping its look (owner 2026-11-08); the h1 is the page's keyword name (media-seo R6).
export const sloganPatch = [/<h1 id="page-title"([^>]*)>([\s\S]*?)<\/h1>/, '<p id="page-title" class="hero-title"$1>$2</p>', "slogan"];

// Card page (media-seo R1, R2, R4, R6): the root page template carrying the name, description, all card media in HTML (AI bots do not
// run JS), JSON-LD and absolute URLs on the real domain so Google Images and AI bots lead back to the right card. detail.css hides the
// static block when JS is on because the runtime builds detail with the same content by path.
export const cardUrl = (locale, card) => `${PUBLIC_ORIGIN}${cardHref(locale, card)}`;
const coverOf = (card) => card.mediaItems.find(({ id }) => id === card.coverMediaId) ?? card.mediaItems[0];
export const mediaImage = (item) => (item.kind === "video" ? item.posterSrc : item.src);
const mediaSize = (item) => (item.kind === "video" ? [item.posterWidth, item.posterHeight] : [item.width, item.height]);
// Meta and JSON-LD descriptions take the opening paragraph only; the bullets below it are page copy (media-seo R7).
const openingOf = (text) => text.split(/\n\s*\n/)[0].trim();
const renderCardStatic = (card, pages) => {
  const listPages = [...new Set([...card.clusterIds, ...card.productIds])]
    .map((id) => pages.find(({ filter }) => filter === id)).filter(Boolean);
  const cover = coverOf(card);
  const [color] = MEDIA_COLORS[mediaColorKey(mediaImage(cover))] ?? [];
  return [
    `<article class="masonry-card-static" data-masonry-card-static data-cover-width="${cover.width}" data-cover-height="${cover.height}"${color ? ` data-cover-color="${color}"` : ""}>`,
    localized("h1", { vi: card.titleVi, en: card.titleEn }),
    // data-no-tie here and below: the runtime writes the same text from data, and the description keeps its line breaks.
    localized("p", { vi: card.descriptionVi, en: card.descriptionEn }, " data-no-tie"),
    ...card.mediaItems.map((item) => {
      const [width, height] = mediaSize(item);
      return `<figure><img src="${mediaImage(item)}" width="${width}" height="${height}" loading="lazy" decoding="async" alt="${escapeHtml(item.altVi)}" data-en-alt="${escapeHtml(item.altEn)}" /></figure>`;
    }),
    `<p>${listPages.map(pageLink).join(" ")}</p>`,
    "</article>",
  ].join("");
};
// The parts of the photo view known from the card alone, so the first paint has them (masonry/first-paint.mjs); the runtime writes the same.
const railNames = ADVERTISING_CLUSTERS.map(({ id, railVi, railEn }) => ({ slug: id, titleVi: railVi, titleEn: railEn }));
const breadcrumbList = (card, pages) => `<ol>${detailBreadcrumb(card, { categories: railNames, pages }).map(({ filter, labelVi, labelEn }) => {
  const page = pages.find((entry) => entry.filter === filter);
  return `<li>${localized("a", { vi: labelVi, en: labelEn }, ` href="${pageHref("vi", page)}" data-en-href="${pageHref("en", page)}" data-detail-crumb="${filter}" data-no-tie`)}</li>`;
}).join("")}</ol>`;
const askLine = (card) => {
  const cover = coverOf(card);
  const line = (locale) => sampleLine({ locale, title: field(cover, "title", locale) ?? field(card, "title", locale),
    index: card.mediaItems.indexOf(cover) + 1, total: card.mediaItems.length });
  return localized("p", { vi: line("vi"), en: line("en") }, ' class="detail-view__ask" data-ask-sample data-no-tie');
};
// Every image is an ImageObject (video takes its poster); creator and creditText suffice for Google Image metadata.
// ponytail: no VideoObject because video media has no publish date and uploadDate is required, add the date to the media contract when real video exists
const cardJsonLd = (card, trail) => localizedLd((locale) => {
  const url = cardUrl(locale, card);
  const owner = { "@type": "Organization", name: "Trường Thịnh", url: `${PUBLIC_ORIGIN}/` };
  return [
    { "@type": "WebPage", "@id": url, url, name: field(card, "title", locale), description: openingOf(field(card, "description", locale)), inLanguage: locale,
      primaryImageOfPage: { "@id": absoluteSrc(mediaImage(coverOf(card)), PUBLIC_ORIGIN) } },
    breadcrumbLd([...advertisingCrumbs(locale, trail), [field(card, "title", locale), cardHref(locale, card)]]),
    ...card.mediaItems.map((item) => ({
      "@type": "ImageObject", "@id": absoluteSrc(mediaImage(item), PUBLIC_ORIGIN), contentUrl: absoluteSrc(mediaImage(item), PUBLIC_ORIGIN),
      name: field(item, "alt", locale), creator: owner, creditText: "Trường Thịnh",
    })),
  ];
});
// card: a catalog entry; template: renderAdvertisingTemplate; pages: the root page, then every cluster and product page (`pages` of the artifact).
// A direct card page keeps the grid hidden; its cache waits until the grid is needed (runtime preloadMasonry).
export const renderCardPage = (card, template, pages) => [
  [/<title\b[^>]*>[\s\S]*?<\/title>/, () => [
    titleTag({ vi: card.titleVi, en: card.titleEn }),
    ...alternateLinks(cardHref("vi", card), cardHref("en", card)),
    ogImageTag(mediaImage(coverOf(card))),
    cardJsonLd(card, ["all", ...card.clusterIds.slice(0, 1)].map((id) => pages.find(({ filter }) => filter === id))),
  ].join("\n    "), "title"],
  descriptionPatch({ vi: openingOf(card.descriptionVi), en: openingOf(card.descriptionEn) }),
  // h1 is the card name in the static block.
  sloganPatch,
  ['<main id="noi-dung">', () => `<main id="noi-dung">${renderCardStatic(card, pages)}`, "card static"],
  ['data-en-aria-label="Category"></nav>', () => `data-en-aria-label="Category">${breadcrumbList(card, pages)}</nav>`, "breadcrumb"],
  ['<p class="detail-view__ask" data-ask-sample></p>', () => askLine(card), "ask line"],
  ...languageLinks("/advertising-products/", cardHref("vi", card), cardHref("en", card)),
  ['data-barba-namespace="advertising-products"', 'data-barba-namespace="advertising-products" data-search-off', "namespace"],
].reduce((html, [pattern, replacement, name]) => replaceCounted(html, pattern, replacement, name), template);
