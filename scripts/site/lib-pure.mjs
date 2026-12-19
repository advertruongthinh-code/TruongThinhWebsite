// Pure helpers of scripts/site (cms R7): no Node built-ins, no packages, so the build, the admin Worker and the browser
// import the same code. File and size checks stay in lib.mjs.
// media-src.mjs imports this module back; only function bodies use absoluteSrc, so the cycle is safe at load.
import { absoluteSrc } from "./media-src.mjs";

export const PUBLIC_ORIGIN = "https://truongthinhads.vn";
// Content images are WebP only, under assets/content, kebab-case path (media-delivery R5).
export const IMAGE_SRC = /^\/assets\/content\/[a-z0-9/-]+\.webp$/;

export const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]);

// Field checks of one image reference: src shape, then VI and EN alt. isSrc lets the Worker also accept variant src (P1).
// A bad src returns only that error, the alt checks run only on a good src.
export function imageFieldErrors(image, where, isSrc = (src) => IMAGE_SRC.test(src)) {
  if (!image || !isSrc(image.src ?? "")) return [`${where}: src must be /assets/content/<kebab-case>.webp`];
  const errors = ["altVi", "altEn"].filter((field) => typeof image[field] !== "string" || !image[field].trim()).map((field) => `${where}: missing ${field}`);
  if (image.focal !== undefined && !isFocal(image.focal)) errors.push(`${where}: focal x and y must be 0-100`);
  return errors;
}
// Optional focal point of an image, percent of its width and height: the build writes it as object-position, so every frame ratio crops
// around it and object-fit: cover never shows an empty band (no stored rectangle that a different frame ratio would not fit).
const isFocal = (point) => [point?.x, point?.y].every((value) => Number.isFinite(value) && value >= 0 && value <= 100);

// English slugs of the group pages (News groups, project sectors and types), keyed by the Vietnamese slug that stays the key and the VI path.
// An EN path is visible text and cannot change once Google indexed it (bilingual-required R3); old EN paths 301 to these.
export const GROUP_SLUG_EN = {
  "nha-o": "homes", "kinh-doanh": "commercial", "quang-cao": "advertising", "xu-huong": "trends",
  "nha-pho": "townhouses", "can-ho": "apartments", "homestay-khach-san": "homestays-hotels", "quan-cafe": "cafes",
  "nha-hang": "restaurants", "showroom-cua-hang": "showrooms-stores", "van-phong": "offices",
};
export const groupSlug = (slug, locale) => (locale === "en" ? GROUP_SLUG_EN[slug] : slug);

// Structured data shared by every page kind (SEO audit 2026-11-15): breadcrumb trail and list pages as CollectionPage + ItemList.
// Items are [name, path] with a site path; JSON is escaped so it cannot close its script tag.
const absolute = (pathname) => `${PUBLIC_ORIGIN}${pathname}`;
export const breadcrumbLd = (items) => ({
  "@type": "BreadcrumbList",
  itemListElement: items.map(([name, pathname], index) => ({ "@type": "ListItem", position: index + 1, name, item: absolute(pathname) })),
});
// locale marks a script of one language: the build writes a VI and an EN script, localeHtml keeps the page's own (bilingual plan QĐ4).
export const ldScript = (graph, locale) => `<script type="application/ld+json"${locale ? ` data-ld-locale="${locale}"` : ""}>${JSON.stringify({ "@context": "https://schema.org", "@graph": graph }).replace(/</g, "\\u003c")}</script>`;
export const localizedLd = (graphOf) => ["vi", "en"].map((locale) => ldScript(graphOf(locale), locale)).join("\n    ");
// Home page path of a locale, the first breadcrumb item.
export const homePath = (locale) => `${localePrefix(locale)}/`;
export const collectionLd = ({ path: pathname, name, description, items, crumbs }) => [
  { "@type": "CollectionPage", "@id": absolute(pathname), url: absolute(pathname), name, description,
    mainEntity: { "@type": "ItemList", itemListElement: items.map(([itemName, itemPath], index) => ({ "@type": "ListItem", position: index + 1, name: itemName, url: absolute(itemPath) })) } },
  breadcrumbLd(crumbs),
];
// Absolute canonical and hreflang links for a page whose VI and EN paths are given.
// en null: the page has VI only (cms-content R2), so no EN alternate.
export const alternateLinks = (vi, en) => en ? [
  `<link rel="canonical" href="${absolute(vi)}" data-en-href="${absolute(en)}" />`,
  `<link rel="alternate" hreflang="vi" href="${absolute(vi)}" />`,
  `<link rel="alternate" hreflang="en" href="${absolute(en)}" />`,
  `<link rel="alternate" hreflang="x-default" href="${absolute(vi)}" />`,
] : [`<link rel="canonical" href="${absolute(vi)}" />`];
// Brand suffix of every page title (tab title, og:title); a pipe, not a dash (card #1532).
export const TITLE_SUFFIX = " | Trường Thịnh";

// Bilingual element: VI text inside, EN in data-en, which localeHtml swaps in on an EN route.
export const localized = (tag, text, attributes = "") => `<${tag}${attributes} data-en="${escapeHtml(text.en ?? "")}">${escapeHtml(text.vi)}</${tag}>`;
// Content image with VI and EN alt; a focal point becomes object-position (see isFocal).
export const image = (media, attributes = 'loading="lazy"') =>
  `<img src="${escapeHtml(media.src)}" width="${media.width}" height="${media.height}" alt="${escapeHtml(media.altVi)}" data-en-alt="${escapeHtml(media.altEn)}"${media.focal ? ` style="object-position: ${media.focal.x}% ${media.focal.y}%"` : ""} ${attributes} />`;

// Frame patches (build of block, list and card pages from a page template): each anchor must match exactly `expected` times,
// so a changed template stops the build instead of emitting a page with a stale title, language link or namespace.
// A string anchor is literal on both sides; a RegExp anchor replaces every match and its string replacement may use $1.
export const replaceCounted = (html, pattern, replacement, name, expected = 1) => {
  const count = typeof pattern === "string" ? html.split(pattern).length - 1 : (html.match(new RegExp(pattern.source, `${pattern.flags}g`)) ?? []).length;
  if (count !== expected) throw new Error(`frame anchor "${name}" matched ${count} times, expected ${expected}`);
  if (typeof pattern === "string") return html.replaceAll(pattern, typeof replacement === "function" ? replacement : () => replacement);
  return html.replace(new RegExp(pattern.source, pattern.flags.includes("g") ? pattern.flags : `${pattern.flags}g`), replacement);
};
// Patches for replaceCounted, [pattern, replacement, name].
export const titleTag = ({ vi, en }, suffix = TITLE_SUFFIX) => localized("title", { vi: vi + suffix, en: en + suffix });
export const ogImageTag = (src) => `<meta property="og:image" content="${absoluteSrc(src, PUBLIC_ORIGIN)}" />`;
export const descriptionPatch = ({ vi, en }) => [/(<meta\s+name="description"\s+content=")[^"]*("\s+data-en-content=")[^"]*"/,
  (_match, before, middle) => `${before}${escapeHtml(vi)}${middle}${escapeHtml(en)}"`, "meta description"];
// The language switch of a frame page points at the frame's own path (`from`, VI form); a built page points it at its own VI and EN paths.
export const languageLinks = (from, vi, en) => [
  [`href="${from}" data-language-option="vi"`, `href="${vi}" data-language-option="vi"`, "language vi"],
  [`href="/en${from}" data-language-option="en"`, `href="${en}" data-language-option="en"`, "language en"],
];
// A page title without the brand suffix is the page's keyword name.
export const pageName = ({ titleVi, titleEn }) => ({ vi: titleVi.replace(TITLE_SUFFIX, ""), en: titleEn.replace(TITLE_SUFFIX, "") });
// The page's keyword name as its h1 (media-seo R6): screen readers and search engines read it; the visible kicker and slogan keep their look.
export const pageNameHeading = ({ vi, en }) => `<h1 class="sr-only" data-en="${escapeHtml(en)}">${escapeHtml(vi)}</h1>`;
// Public URL prefix per locale (owner 2026-11-22): Vietnamese pages live at the root, English under /en; old /vi/ URLs 301 to the root.
export const localePrefix = (locale) => (locale === "en" ? "/en" : "");
// Route of one Advertising card page (build and the editor's staging links).
export const cardHref = (locale, card) => `${localePrefix(locale)}/advertising-products/p/${card.id}/`;
export const routeLocale = (pathname) => (/^\/en(?:\/|$)/.test(pathname) ? "en" : "vi");

function attribute(tag, name) {
  return new RegExp(`(?<![\\w-])${name.replace(/[.*+?^${}()|[\\]\\]/g, "\\$&") }="([^"]*)"`, "i").exec(tag)?.[1] ?? null;
}

function setAttribute(tag, name, value) {
  const pattern = new RegExp(`(?<![\\w-])${name.replace(/[.*+?^${}()|[\\]\\]/g, "\\$&") }="[^"]*"`, "i");
  if (pattern.test(tag)) return tag.replace(pattern, () => `${name}="${value}"`);
  return tag.replace(/\s*\/?\s*>$/, (ending) => ` ${name}="${value}"${ending}`);
}

const ATTRIBUTE = String.raw`(?:\s+[\w:-]+(?:="[^"]*")?)`;
const EN_TEXT_ELEMENT = new RegExp(String.raw`<([a-z][\w:-]*)(${ATTRIBUTE}*?\s+data-en="([^"]*)"${ATTRIBUTE}*\s*)>[\s\S]*?<\/\1\s*>`, "gi");
const LOCALE_LD = /<script type="application\/ld\+json" data-ld-locale="(vi|en)">([\s\S]*?)<\/script>(?:\n\s*)?/g;
// Switches a built page to one locale: swaps data-en text and attributes, keeps the JSON-LD of that locale, prefixes links.
export function localeHtml(source, locale = "vi") {
  let html = source.replace(/<html\b[^>]*>/i, (tag) => setAttribute(setAttribute(tag, "lang", locale), "data-route-locale", locale));
  if (locale === "en") {
    html = html.replace(/<[^>]+>/g, (tag) => {
      let output = tag;
      for (const name of ["alt", "aria-label", "content", "href"]) {
        const english = attribute(output, `data-en-${name}`);
        if (english === null) continue;
        const vietnamese = attribute(output, name);
        if (vietnamese !== null && attribute(output, `data-vi-${name}`) === null) output = setAttribute(output, `data-vi-${name}`, vietnamese);
        output = setAttribute(output, name, english);
      }
      return output;
    });
    // Attributes match as whole name="value" tokens, so text such as "data-en=" inside another attribute value is not read as one.
    html = html.replace(EN_TEXT_ELEMENT, (_match, tag, attributes, english) => `<${tag}${attributes}>${english}</${tag}>`);
  }
  html = html.replace(LOCALE_LD, (_match, scriptLocale, json) => (scriptLocale === locale ? `<script type="application/ld+json">${json}</script>` : ""));
  return html.replace(/<a\b[^>]*>/gi, (tag) => {
    if (/\bdata-language-option\s*=/.test(tag)) return tag;
    const href = attribute(tag, "href");
    if (!href?.startsWith("/") || href.startsWith("//")) return tag;
    const path = href.replace(/^\/(?:vi|en)(?=\/|$)/, "");
    return setAttribute(tag, "href", `${localePrefix(locale)}${path || "/"}`);
  });
}
