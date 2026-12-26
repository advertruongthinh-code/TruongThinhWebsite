// Shared page shell (site-shell R4): each source page holds <!-- shell:NAME --> markers; renderShell puts
// src/site/partials/NAME.html in their place, filling {{key}} from the page's row in SHELL_PAGES.
import { readFileSync } from "node:fs";
import path from "node:path";
import { PLAN_CTA, galleryTrack, portalCards, renderBlocks } from "./blocks.mjs";
import { siteRoot } from "./lib.mjs";

const PARTIALS = ["head", "boot", "styles", "route-veil", "header", "floating-cta", "menu", "footer", "scripts", "client-logos", "editorial-digits"];
// Page chrome before the page shell, the same on every page: route veil, header, floating CTA and menu.
const CHROME = ["route-veil", "header", "floating-cta", "menu"];
// Each partial is read at its first marker, so main's src/site, which lacks a partial added later, still builds in red-before.
const partials = {};
const partial = (name) => (partials[name] ??= name === "chrome"
  ? CHROME.map(partial).join("\n\n")
  : readFileSync(path.join(siteRoot, "partials", `${name}.html`), "utf8").trimEnd());

// Head office as Google Maps lists it (owner 2026-11-29): VI and EN text both find it on Maps, the link opens the place itself.
export const OFFICE = {
  name: "Quảng Cáo - Nội Thất TRƯỜNG THỊNH",
  // No-break spaces keep each place name on one line when the footer wraps.
  address: { vi: "E16 Đường Cảnh\u00a0Quan, Khu đô\u00a0thị Hưng\u00a0Phú, Phường Phú\u00a0Tân, tỉnh Vĩnh\u00a0Long", en: "E16 Đường Cảnh\u00a0Quan, Khu Đô\u00a0Thị Hưng\u00a0Phú Phố đi\u00a0bộ, Phú\u00a0Tân, Vĩnh\u00a0Long 930000, Vietnam" },
  postal: { streetAddress: "E16 Đường Cảnh Quan, Khu Đô Thị Hưng Phú", addressLocality: "Phú Tân", addressRegion: "Vĩnh Long", postalCode: "930000", addressCountry: "VN" },
  geo: { latitude: 10.2575424, longitude: 106.377428 },
  mapsHref: "https://www.google.com/maps?cid=6639589751384683438",
};
// Zalo's own icon (owner 2026-11-29: the Zalo buttons show it), one vector for the footer number, the floating CTA and the menu button;
// each copy gets its own mask id.
const zaloIconSource = readFileSync(path.join(siteRoot, "partials", "zalo-icon.svg"), "utf8").trimEnd();
const zaloIcon = (className, id) => zaloIconSource.replaceAll("{{zaloIconClass}}", className).replaceAll("{{zaloIconId}}", id);
const zalo = { zaloFooterIcon: zaloIcon("footer-icon", "footer-zalo-mask"), zaloCtaIcon: zaloIcon("zalo-icon", "cta-zalo-mask"), zaloMenuIcon: zaloIcon("zalo-icon", "menu-zalo-mask") };
const office = { ...zalo, officeVi: OFFICE.address.vi, officeEn: OFFICE.address.en, officeMaps: OFFICE.mapsHref };
const home = { ...office, extraScripts: "", logoVi: ", về trang chủ", logoEn: ", go to homepage", ctaKey: "floating" };
const project = { ctaAriaVi: "Trao đổi công trình qua Zalo", ctaAriaEn: "Discuss your project on Zalo", ctaKey: "floating-project" };
// Values copied as they were in each page before the shell existed (nav and Zalo labels differ by page on purpose).
// digitPrefix: the page prefix of the editorial number sprite ids (partials/editorial-digits.html), which the page's own <use> refer to.
// The floating CTA's link and text come from contact.json by ctaKey (K8); its aria-label stays per page, and an empty
// one follows the button text.
export const SHELL_PAGES = {
  "index.html": { ...home, route: "", navVi: "Điều hướng chính", navEn: "Primary navigation", logoVi: ", về đầu trang", logoEn: ", back to top", ctaAriaVi: "", ctaAriaEn: "" },
  "residential/index.html": { ...home, route: "residential/", digitPrefix: "residential", navVi: "Điều hướng trang nội thất nhà ở", navEn: "Residential spaces navigation", ctaAriaVi: "Gọi Zalo tư vấn nội thất nhà ở", ctaAriaEn: "Discuss home interiors on Zalo" },
  "commercial/index.html": { ...home, route: "commercial/", digitPrefix: "commercial", navVi: "Điều hướng trang nội thất kinh doanh", navEn: "Commercial spaces navigation", ctaAriaVi: "Gọi Zalo tư vấn nội thất kinh doanh", ctaAriaEn: "Discuss commercial interiors on Zalo" },
  "advertising-products/index.html": { ...home, ...project, route: "advertising-products/", navVi: "Điều hướng công trình và sản phẩm", navEn: "Projects and products navigation", logoEn: ", back to home", ctaKey: "floating-advertising",
    extraScripts: '\n<script defer src="/assets/vendor/lazysizes-5.3.2.min.js"></script>' },
  "about/index.html": { ...home, ...project, route: "about/", digitPrefix: "about", navVi: "Điều hướng trang giới thiệu", navEn: "About page navigation" },
  "privacy/index.html": { ...home, ...project, route: "privacy/", navVi: "Điều hướng trang chính sách bảo mật", navEn: "Privacy policy navigation" },
  "404.html": { ...home, ...project, route: "", navVi: "Điều hướng chính", navEn: "Primary navigation" },
};

export const renderShell = (source, pageId) => {
  const params = SHELL_PAGES[pageId];
  if (!params) throw new Error(`${pageId} has no shell row`);
  return source.replace(/^( *)<!-- shell:([a-z-]+) -->/gm, (_match, indent, name) => {
    if (name !== "chrome" && !PARTIALS.includes(name)) throw new Error(`${pageId}: unknown shell marker ${name}`);
    return partial(name)
      .replace(/\{\{(\w+)\}\}/g, (_key, key) => {
        if (!(key in params)) throw new Error(`${pageId}: shell key ${key} missing`);
        return params[key];
      })
      .split("\n").map((line) => (line ? indent + line : line)).join("\n");
  });
};

// Page parts filled from data: <!-- gallery:NAME --> becomes the Residential or Commercial gallery track the media-carousel block
// also uses (partials/galleries.json), <!-- portal-cards:NAME --> a run of commitment or typology cards (partials/portal-cards.json),
// <!-- plan-cta:NAME --> the drawing or icons of the floor-plan invitation (blocks.mjs),
// <!-- blocks:NAME --> a text page's sections in the News block set (partials/NAME.json, { blocks }, through renderBlocks).
// Readers of a page's slots (build, seed, assign-slots) run it on the raw source first.
// Each file is read at its first marker: a source tree without markers (main's src/site/ in red-before) builds without it.
const partData = {};
const readPart = (file) => (partData[file] ??= JSON.parse(readFileSync(path.join(siteRoot, "partials", file), "utf8")));
const entry = (file, kind, name) => {
  const data = readPart(file)[name];
  if (!data) throw new Error(`unknown ${kind} ${name}`);
  return data;
};
const DATA_PARTS = {
  gallery: (name) => galleryTrack(entry("galleries.json", "gallery", name)),
  "portal-cards": (name) => portalCards(entry("portal-cards.json", "portal-cards", name)),
  // No link context: text with page: or contact: links stays in the page (the privacy rights paragraph and its data-channel numbers).
  "plan-cta": (name) => PLAN_CTA[name].split("\n"),
  blocks: (name) => renderBlocks(readPart(`${name}.json`), {}).split("\n"),
};
export const renderDataParts = (source) => source.replace(/^( *)<!-- (gallery|portal-cards|plan-cta|blocks):([a-z-]+) -->/gm, (_match, indent, kind, name) =>
  DATA_PARTS[kind](name).map((line) => indent + line).join("\n"));
