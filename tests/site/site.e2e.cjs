#!/usr/bin/env node
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { chromium } = require("playwright");

const BASE_URL = (process.env.BASE_URL || "http://127.0.0.1:8787").replace(
  /\/+$/,
  "",
);
const BASE_ORIGIN = new URL(BASE_URL).origin;
const ROUTES = ["/", "/residential/", "/commercial/", "/advertising-products/", "/about/"];
const ADVERTISING_CATEGORY_SLUGS = ["kiosk-posm", "mobile-retail", "signage-raised-letters", "office-signs-wayfinding", "led-displays-lightboxes", "print-decals"];
const CANONICAL_ROUTES = [
  ...ROUTES,
  ...ADVERTISING_CATEGORY_SLUGS.map((slug) => `/advertising-products/${slug}/`),
  // Cluster and product pages (taxonomy R4) that the root page's two-tier rail links to.
  ...require("../../src/site/advertising-products/catalog.mjs").ADVERTISING_PAGES
    .map((page) => `/advertising-products/${page.vi}/`),
  // Card pages (media-seo R1) that the card links on masonry point to.
  ...require("../../src/site/advertising-products/catalog.mjs").ADVERTISING_CARDS
    .map((card) => `/advertising-products/p/${card.id}/`),
  // Project and news pages and their filter pages: same source as serve-static-parity.
  ...(() => {
    const blocks = require("../../scripts/site/block-pages.mjs");
    const { projectListRoutes } = require("../../scripts/site/project-list.mjs");
    const content = require("../../scripts/site/content-files.mjs").loadBlockContent(path.join(__dirname, "../../src/site/"));
    return [
      ...blocks.blockRoutes(content),
      ...projectListRoutes(content.projects),
      ...blocks.newsListRoutes(content.news),
    ].map(([route]) => route).filter((route) => route.startsWith("/"));
  })(),
];
const HEADER_ROUTES = ["/residential/", "/commercial/", "/projects/", "/advertising-products/"];
const VIEWPORTS = [
  { width: 320, height: 844 },
  { width: 390, height: 844 },
  { width: 768, height: 900 },
  { width: 1024, height: 900 },
  { width: 1440, height: 900 },
];
const HEADER_VIEWPORTS = [
  { width: 320, height: 844 },
  { width: 390, height: 844 },
  ...[749, 750, 751, 760, 768, 820, 950, 960, 961, 1024, 1200, 1201, 1280, 1366, 1440].map((width) => ({
    width,
    height: 900,
  })),
];
const SSR_CMS_HYDRATION_CASES = [
  {
    route: "/advertising-products/",
    locale: "vi",
    title: "Sản phẩm Quảng cáo | Trường Thịnh",
    description:
      "Sản phẩm quảng cáo gồm bảng hiệu, hộp đèn, LED, kệ trưng bày, in ấn và xe bán hàng cho cửa hàng, văn phòng. Sản xuất, lắp đặt tại Vĩnh Long, miền Tây.",
    heroTitle: "để thương hiệu luôn trong tầm mắt",
    navigationLabel: "Sản phẩm Quảng cáo",
  },
  {
    route: "/en/advertising-products/",
    locale: "en",
    title: "Advertising products | Trường Thịnh",
    description:
      "Advertising products covering signs, light boxes, LED, displays, print and carts for shops and offices, made and fitted in Vĩnh Long and the Mekong Delta.",
    heroTitle: "Keep your brand always in sight",
    navigationLabel: "Advertising products",
  },
  {
    route: "/en/about/",
    locale: "en",
    title: "About | Trường Thịnh",
    description: "Trường Thịnh experience, workshop, and way of working.",
    requiresStaticFallbackMismatch: true,
  },
];
const REPORT_DIR = process.env.TT_E2E_REPORT_DIR
  ? path.resolve(process.env.TT_E2E_REPORT_DIR)
  : path.join(__dirname, "reports");
const FAILURE_DIR = path.join(REPORT_DIR, "failures");
const REPORT_PATH = path.join(REPORT_DIR, "latest.json");
const SITE_ROOT = path.join(__dirname, "..", "..", "src", "site");
const PUBLIC_HTML = [
  ["index.html", "home"],
  ["residential/index.html", "residential"],
  ["commercial/index.html", "commercial"],
  ["advertising-products/index.html", "advertising-products"],
  ["about/index.html", "about"],
];

const startedAt = Date.now();
const results = [];
let browser;

const assert = require("node:assert");
// Source pages with the shared shell, menu and navbar rendered in (site-shell R4).
const { readPageSource } = require("../../scripts/site/sync-site-menu.mjs");

function unique(items) {
  return [...new Set(items.filter(Boolean))];
}

function routeSlug(route) {
  return route === "/" ? "home" : route.replace(/^\/|\/$/g, "").replace(/\//g, "-");
}

function safeFileName(value) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 96);
}

function pageUrl(route) {
  return new URL(route, `${BASE_URL}/`).href;
}

function canonicalPathname(value) {
  const pathname = new URL(value, `${BASE_URL}/`).pathname;
  return pathname === "/" ? "/" : `${pathname.replace(/\/+$/, "")}/`;
}

function prepareReportDirectories() {
  fs.mkdirSync(REPORT_DIR, { recursive: true });
  fs.rmSync(FAILURE_DIR, { recursive: true, force: true });
  fs.mkdirSync(FAILURE_DIR, { recursive: true });
}

function assertPersistentNavigationContracts() {
  const root = SITE_ROOT;
  const brandLockupPath = path.join(
    root,
    "assets/brand/truong-thinh-lockup.svg",
  );
  const barbaUrl = "/assets/vendor/barba-2.10.3.umd.js";
  const bootstraps = [];

  assert(
    fs.existsSync(brandLockupPath),
    "The canonical Trường Thịnh SVG lockup is missing",
  );
  const brandLockupSource = fs.readFileSync(brandLockupPath, "utf8");
  const brandGeometryAttributes = (source) => [...source.matchAll(
    /\b(?:viewBox|transform|d|x|y|font-family|font-size|font-weight|letter-spacing|word-spacing|textLength|lengthAdjust|fill)="[^"]*"/g,
  )].map((match) => match[0]);
  assert(
    /<svg\b[^>]*viewBox="[^\"]*594(?:\.0+)?[^\"]*"/.test(
      brandLockupSource,
    ) &&
      /<g\b(?=[^>]*\bid="truong-thinh-lockup")[^>]*\bfill="currentColor"[^>]*>/.test(
        brandLockupSource,
      ) &&
      /<g\b(?=[^>]*\bid="truong-thinh-mark")[^>]*\bclass="[^"]*\bbrand-lockup__mark\b"[^>]*>/.test(
        brandLockupSource,
      ) &&
      /<g\b(?=[^>]*\bid="truong-thinh-title")[^>]*\bclass="brand-lockup__title"[^>]*>/.test(
        brandLockupSource,
      ) &&
      /<g\b(?=[^>]*\bid="truong-thinh-subtitle")[^>]*\bclass="brand-lockup__subtitle" data-lang="vi"[^>]*>/.test(
        brandLockupSource,
      ) &&
      /<g\b(?=[^>]*\bid="truong-thinh-subtitle-en")[^>]*\bclass="brand-lockup__subtitle" data-lang="en" display="none"[^>]*>/.test(
        brandLockupSource,
      ) &&
      (brandLockupSource.match(/<g\b[^>]*\bbrand-lockup__mark\b[^>]*>[\s\S]*?<\/g>/)?.[0].match(/<path\b/g) || []).length === 4 &&
      !/<text\b/.test(brandLockupSource) &&
      !/<(?:use|image|style|metadata|clipPath|foreignObject)\b|\bhref\s*=|\bxlink:href\s*=/.test(
        brandLockupSource,
      ),
    "The canonical Trường Thịnh lockup must keep four mark paths and an outlined title and vi/en subtitle",
  );

  const { groups } = JSON.parse(fs.readFileSync(path.join(process.env.TT_CONTENT_DIR || path.join(SITE_ROOT, "content"), "menu.json"), "utf8"));
  const menuItems = groups.reduce((sum, { items }) => sum + items.length, 0);
  PUBLIC_HTML.forEach(([relativePath, namespace]) => {
    const source = readPageSource(relativePath);
    assert(
      source.includes(
          '<link rel="icon" type="image/svg+xml" href="/assets/brand/favicon-black.svg" media="(prefers-color-scheme: light)" />',
        ) &&
        source.includes(
          '<link rel="icon" type="image/svg+xml" href="/assets/brand/favicon-white.svg" media="(prefers-color-scheme: dark)" />',
        ) &&
        (source.match(/<link rel="icon"/g) || []).length === 2 &&
        !source.includes('<link rel="icon" href="data:," />'),
      `${relativePath} does not expose the adaptive Trường Thịnh favicon set`,
    );
    assert(
      /class="menu-close"[\s\S]*?<div class="menu-close__icon">[\s\S]*?<svg/.test(source),
      `${relativePath} does not expose an atomic close-icon motion wrapper`,
    );
    assert(
      /<div class="menu-close__icon">\s*<svg width="100%" height="100%" aria-hidden="true">\s*<line class="top" x1="0" y1="0" x2="100%" y2="100%"\s*\/>\s*<line class="middle" x1="100%" y1="0" x2="0" y2="100%"\s*\/>\s*<\/svg>\s*<\/div>/.test(source),
      `${relativePath} close icon does not retain the live full-extent line geometry`,
    );
    const bootstrap = source.match(
      /<script>\s*\(\(\) => \{[\s\S]*?window\.__tt(?:MotionBoot|BootFailOpenCount)[\s\S]*?<\/script>/,
    )?.[0];
    const bodyTag = source.match(/<body\b[^>]*>/)?.[0] || "";
    const containerTag =
      source.match(/<div\b[^>]*class="[^"]*\bpage-shell\b[^"]*"[^>]*>/)?.[0] ||
      "";
    const usesLocalEditorialMotion = [
      "index.html",
      "residential/index.html",
      "commercial/index.html",
      "advertising-products/index.html",
      "about/index.html",
    ].includes(relativePath);
    const scriptOrder = [
      usesLocalEditorialMotion ? "gsap-3.15.1.min.js" : "gsap@3.13.0",
      ...(usesLocalEditorialMotion ? ["SplitText-3.15.1.min.js"] : []),
      'src="/assets/vendor/locomotive-scroll-4.1.4.min.js"',
      barbaUrl,
      'src="/detail.js"',
      'src="/motion.js"',
    ].map((token) => source.lastIndexOf(token));

    assert(
      bodyTag.includes('data-barba="wrapper"'),
      `${relativePath} is not the persistent Barba wrapper`,
    );
    assert(
      containerTag.includes('data-barba="container"') &&
        containerTag.includes(`data-barba-namespace="${namespace}"`) &&
        containerTag.includes("data-scroll-container"),
      `${relativePath} has an invalid Barba/scroll container`,
    );
    assert(
      (source.match(/data-barba="container"/g) || []).length === 1,
      `${relativePath} does not contain exactly one Barba container`,
    );
    assert(
      scriptOrder.every((position) => position >= 0) &&
        scriptOrder.every(
          (position, index) => index === 0 || position > scriptOrder[index - 1],
        ),
      `${relativePath} has the wrong GSAP/Locomotive/Barba/detail/motion order`,
    );
    if (relativePath === "index.html") {
      assert(
        !source.includes("gsap@3.13.0") &&
          (source.match(/<script defer src="\/assets\/vendor\/gsap-3\.15\.1\.min\.js"><\/script>/g) || []).length === 1 &&
          (source.match(/<script defer src="\/assets\/vendor\/SplitText-3\.15\.1\.min\.js"><\/script>/g) || []).length === 1,
        "Home must load one paired local GSAP/SplitText set without the old CDN GSAP",
      );
    }
    assert(
      !/fonts\.googleapis\.com|fonts\.gstatic\.com|cdn\.jsdelivr\.net/.test(source),
      `${relativePath} must self-host fonts and libraries instead of Google Fonts or jsDelivr`,
    );
    assert(bootstrap, `${relativePath} has no motion startup handshake`);
    bootstraps.push(bootstrap.replaceAll("\r\n", "\n"));
    assert(
      Buffer.byteLength(bootstrap) <= 2_600 &&
        bootstrap.split(/\r?\n/).length <= 65,
      `${relativePath} motion handshake is too large (${Buffer.byteLength(bootstrap)} bytes, ${bootstrap.split(/\r?\n/).length} lines)`,
    );
    assert(
      bootstrap.includes("window.__ttMotionBoot") &&
        bootstrap.includes('addEventListener("error"') &&
        bootstrap.includes("if(b.claimed)return") &&
        bootstrap.includes("window.TruongThinhDetail?.mount") &&
        bootstrap.includes('addEventListener("pageshow"') &&
        bootstrap.includes('document.addEventListener("DOMContentLoaded",fail,{once:true,...s})') &&
        bootstrap.includes("setTimeout(fail,15000)") &&
        !bootstrap.includes("__ttBootFailOpenCount") &&
        !bootstrap.includes("motion-failed") &&
        !/onerror\s*=/.test(source),
      `${relativePath} does not use the minimal capture-error handshake`,
    );
    // The navbar list and menu are rendered by the build, so these checks read the output, not the source page with its markers.
    const built = fs.readFileSync(path.join(process.env.TT_SITE_OUT || path.join(SITE_ROOT, "..", "..", ".site-output"), relativePath), "utf8");
    const headerSource = built.match(/<header\b[\s\S]*?<\/header>/)?.[0];
    const menuSource = built.match(
      /<dialog\b(?=[^>]*\bid="site-menu")[\s\S]*?<\/dialog>/,
    )?.[0];
    assert(
      headerSource &&
        !/\blanguage-toggle\b|data-language-toggle/.test(headerSource) &&
        menuSource &&
        (menuSource.match(/data-language-option="(?:vi|en)"/g) || []).length === 2 &&
        (menuSource.match(/class="menu-group"/g) || []).length === 6 &&
        (menuSource.match(/class="menu-group__title"/g) || []).length === 6 &&
        (menuSource.match(/class="menu-group__links"/g) || []).length === 6 &&
        // Six groups (site-shell R4); the items are the author's (cms-content R7), and the build adds the newest posts to the News group.
        (menuSource.match(/class="menu-option"/g) || []).length >= menuItems &&
        !/<a\b[^>]*href="[^"]*#|data-menu-projects|data-social-placeholder/.test(menuSource) &&
        // Zalo's own icon on the Zalo button (owner 2026-11-29).
        /class="menu-appointment"[\s\S]*?<svg class="zalo-icon"[^>]*>\s*<mask id="menu-zalo-mask"/.test(menuSource) &&
        !/class="menu-foot"/.test(menuSource),
      `${relativePath} must own locale, appointment, and six groups inside the full menu only`,
    );
    // The header keeps the full label; the full menu splits small/large titles, so the full label lives in aria-label.
    const attribute = (tag, name) => tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1];
    const navbar = [...headerSource.matchAll(/<li[^>]*>\s*(<a\b[^>]*>)/g)].map(([, tag]) => tag);
    const titles = menuSource.match(/<a\b[^>]*class="menu-group__title"[^>]*>/g).slice(0, navbar.length);
    assert(
      navbar.every((link) => [["data-vi", "aria-label"], ["data-en", "data-en-aria-label"]].every((names) =>
        names.some((name) => menuSource.includes(` ${name}="${attribute(link, names[0])}"`)))),
      `${relativePath} has inconsistent project/product labels in the header or full menu`,
    );
    assert(
      headerSource &&
        /<a\b(?=[^>]*\bid="header-logo")(?=[^>]*\bclass="[^"]*\bbrand\b)/.test(
          headerSource,
        ) &&
        /<nav\b(?=[^>]*\bid="header-menu-items")(?=[^>]*\bclass="[^"]*\bdesktop-nav\b)[^>]*>\s*<ul>[\s\S]*<li[\s\S]*<\/ul>/.test(
          headerSource,
        ) &&
        (headerSource.match(/<li(?:\s[^>]*)?>\s*<a\b/g) || []).length === 4 &&
        navbar.every((link, index) => attribute(link, "href") === (attribute(titles[index], "href") ?? "#")) &&
        /<button\b(?=[^>]*\bid="header-menu-toggle")(?=[^>]*\bclass="[^"]*\bmenu-button\b)/.test(
          headerSource,
        ) &&
        /<svg\b(?=[^>]*\bid="header-toggle-svg")/.test(headerSource),
      `${relativePath} does not expose the persistent reference-compatible header shell`,
    );
    const headerBrand = headerSource?.match(
      /<a\b(?=[^>]*\bid="header-logo")[\s\S]*?<\/a>/,
    )?.[0];
    assert(
      headerBrand &&
        headerBrand.includes(
          'aria-label="TRƯỜNG THỊNH NỘI THẤT · QUẢNG CÁO, trang chủ"',
        ) &&
        headerBrand.includes(
          'data-en-aria-label="TRƯỜNG THỊNH INTERIORS · ADVERTISING, home"',
        ) &&
        /<svg class="brand-lockup" viewBox="[^"]*594[^"]*" aria-hidden="true" data-parity-media>[\s\S]*?<g class="brand-lockup__geometry" fill="currentColor">[\s\S]*?<\/svg>/.test(
          headerBrand,
        ) &&
        (headerBrand.match(/<g\b[^>]*\bbrand-lockup__mark\b[^>]*>[\s\S]*?<\/g>/)?.[0].match(/<path\b/g) || []).length === 4 &&
        !/<text\b/.test(headerBrand) &&
        /<g class="brand-lockup__title">/.test(headerBrand) &&
        /<g class="brand-lockup__subtitle" data-lang="vi">/.test(headerBrand) &&
        /<g class="brand-lockup__subtitle" data-lang="en" display="none">/.test(headerBrand) &&
        !/<span class="brand-copy"|<use\b|<image\b|<script\b|<style\b|<metadata\b/.test(
          headerBrand,
        ),
      `${relativePath} must inline the sanitized Trường Thịnh mark geometry and outlined wordmark`,
    );
    const menuBrand = menuSource?.match(
      /<a\b(?=[^>]*\bclass="[^"]*\bmenu-brand\b)[\s\S]*?<\/a>/,
    )?.[0];
    assert(
      menuBrand &&
        /<svg class="brand-lockup" viewBox="[^"]*594[^"]*" aria-hidden="true" data-parity-media>[\s\S]*?<g class="brand-lockup__geometry" fill="currentColor">[\s\S]*?<\/svg>/.test(
          menuBrand,
        ) &&
        (menuBrand.match(/<g\b[^>]*\bbrand-lockup__mark\b[^>]*>[\s\S]*?<\/g>/)?.[0].match(/<path\b/g) || []).length === 4 &&
        !/<text\b/.test(menuBrand) &&
        /<g class="brand-lockup__title">/.test(menuBrand) &&
        /<g class="brand-lockup__subtitle" data-lang="vi">/.test(menuBrand) &&
        /<g class="brand-lockup__subtitle" data-lang="en" display="none">/.test(menuBrand) &&
        !/<span class="menu-brand__copy"|<use\b|<image\b|<script\b|<style\b|<metadata\b/.test(
          menuBrand,
        ),
      `${relativePath} full-menu logo must inline the sanitized mark geometry and outlined wordmark`,
    );
    for (const [location, markup] of [["header", headerBrand], ["menu", menuBrand]]) {
      assert(
        JSON.stringify(brandGeometryAttributes(markup.match(/<svg\b[\s\S]*?<\/svg>/)[0])) ===
          JSON.stringify(brandGeometryAttributes(brandLockupSource)),
        `${relativePath} ${location} logo geometry must match the canonical SVG`,
      );
    }
  });

  assert(
    new Set(bootstraps).size === 1,
    "The five motion startup handshakes are not byte-identical",
  );

  const aboutSource = readPageSource("about/index.html");
  const projectsSource = readPageSource("advertising-products/index.html");
  const advertisingHero = projectsSource.match(
    /<section\b(?=[^>]*\bclass="[^"]*\bdetail-index-hero\b)[\s\S]*?<\/section>/,
  )?.[0];
  assert(
    advertisingHero?.includes("data-search-dock-top") && !advertisingHero.includes("data-scroll-cue"),
    "Advertising hero must hold the search bar slot and no scroll cue",
  );
  assert(
    !/<style\b/i.test(aboutSource) && !/<div class="hero-slides"[^>]*hidden/.test(aboutSource),
    "About must have no inline style block and no hidden duplicate hero carousel",
  );
  assert(
    !fs.existsSync(path.join(root, "products.js")) &&
      !/data-product-directory|data-product-info|data-product-directory-open/.test(
      projectsSource,
      ) &&
      !/src="\/products\.js"/.test(projectsSource),
    "Retired product dialogs/trigger/runtime still exist or load",
  );
  assert(
    /<link rel="stylesheet" href="\/detail\.css"\s*\/>/.test(
      readPageSource("index.html"),
    ),
    "Persistent Home shell does not preload detail styles for soft entries",
  );
}

// Owner baselines read from the source text (CSS values, copy, motion timing, function names): soft gate only (card #1672),
// because a refactor that keeps the page the same turns them red. TT_SOFT=1 TT_E2E_STATIC_ONLY=1 runs them.
function assertOwnerSourceBaselines() {
  const root = SITE_ROOT;
  const motionSource = fs.readFileSync(path.join(root, "motion.js"), "utf8");
  const finishCloseSource = motionSource.match(
    /const finishClose = \(restoreFocus = true\) => \{([\s\S]*?)\n {2}\};/,
  )?.[1] ?? "";
  assert(
    /const introOffset = heroIntroPending && index === 0 \? 1 : 0;/.test(
      motionSource,
    ),
    "Home hero solid intro must match Espacio's measured 1 second reveal",
  );
  const styleSource = fs.readFileSync(path.join(root, "style.css"), "utf8");
  const mediaNoSelectCss =
    styleSource.match(/:where\(img, picture, video, canvas, svg\)\s*\{[\s\S]*?\n\}/)?.[0] ?? "";
  assert(
    ["user-select: none", "-webkit-user-drag: none", "-webkit-touch-callout: none"].every((rule) =>
      mediaNoSelectCss.includes(rule),
    ),
    "Media must never be selectable, draggable or open the long-press menu site-wide",
  );
  // CMS slot keys (cms-plan part 2 K7) are not copy: the copy checks below read the pages without them.
  const withoutSlots = (html) => html.replace(/ data-slot="[^"]*"/g, "");
  const homeSource = withoutSlots(readPageSource("index.html"));
  const brandCss = styleSource.match(/\.brand\s*\{[\s\S]*?\n\}/)?.[0];
  const detailSource = fs.readFileSync(path.join(root, "detail.js"), "utf8");
  const detailCss = fs.readFileSync(path.join(root, "detail.css"), "utf8");
  const aboutSource = readPageSource("about/index.html");
  const residentialSource = withoutSlots(readPageSource("residential/index.html"));
  const commercialSource = withoutSlots(readPageSource("commercial/index.html"));
  const projectsSource = readPageSource("advertising-products/index.html");
  const storyArrowWrapperCss = styleSource.match(/\.story-arrow\s*\{[\s\S]*?\n\}/)?.[0] ?? "";
  const storyArrowCss = styleSource.match(/\.story-link svg\s*\{[\s\S]*?\n\}/)?.[0] ?? "";
  const storyArrowHoverCss = styleSource.match(/\.story-link:hover svg\s*\{[\s\S]*?\n\}/)?.[0] ?? "";
  assert(
    homeSource.includes('<span class="story-arrow">') &&
      homeSource.includes('viewBox="0 0 178.01 39.43"') &&
      homeSource.includes('x1="3.77" x2="174.25" y1="19.71" y2="19.71"') &&
      homeSource.includes('points="156.6 2.07 174.25 19.71 156.6 37.36"') &&
      /width:\s*200px/.test(storyArrowWrapperCss) &&
      /position:\s*relative/.test(storyArrowWrapperCss) &&
      /align-self:\s*center/.test(storyArrowWrapperCss) &&
      /overflow:\s*hidden/.test(storyArrowWrapperCss) &&
      /transform:\s*translateX\(12\.5%\)/.test(storyArrowWrapperCss) &&
      /width:\s*100%/.test(storyArrowCss) &&
      /position:\s*relative/.test(storyArrowCss) &&
      /left:\s*-5px/.test(storyArrowCss) &&
      /top:\s*-0\.5px/.test(storyArrowCss) &&
      /height:\s*auto/.test(storyArrowCss) &&
      /box-sizing:\s*content-box/.test(storyArrowCss) &&
      /vertical-align:\s*middle/.test(storyArrowCss) &&
      /transform:\s*translateX\(-25%\)/.test(storyArrowCss) &&
      /transition:\s*var\(--dur-base\) cubic-bezier\(0\.4, 0, 0\.2, 1\)/.test(storyArrowCss) &&
      /transform:\s*translateX\(0\)/.test(storyArrowHoverCss),
    "Story arrow must preserve Espacio's SVG geometry, baseline, and hover transition contract",
  );

  const residentialHeroContent = residentialSource.match(
    /<div class="hero-content">[\s\S]*?<\/div>/,
  )?.[0];
  assert(
    /class="hero detail-hero residential-hero"/.test(residentialSource) &&
      residentialHeroContent?.includes("NHÀ PHỐ · CĂN HỘ · HOMESTAY") &&
      residentialHeroContent?.includes('data-en="TOWNHOUSES · APARTMENTS · HOMESTAYS"') &&
      residentialHeroContent?.includes("Nơi tái tạo") &&
      residentialHeroContent?.includes("năng lượng sống") &&
      residentialHeroContent?.includes('data-en="A place to"') &&
      residentialHeroContent?.includes('data-en="recharge"') &&
      !residentialHeroContent?.includes("detail-hero-motto"),
    "Residential hero must use the approved two-line VI/EN copy without the retired motto",
  );

  const commercialHeroContent = commercialSource.match(
    /<div class="hero-content">[\s\S]*?<\/div>/,
  )?.[0];
  assert(
    /class="hero detail-hero commercial-hero"/.test(commercialSource) &&
      commercialHeroContent?.includes("SHOWROOM · CỬA HÀNG · CAFE · NHÀ HÀNG · VĂN PHÒNG · KHU LÀM VIỆC") &&
      commercialHeroContent?.includes('data-en="SHOWROOM · SHOP · CAFE · RESTAURANT · OFFICE · WORKSPACE"') &&
      commercialHeroContent?.replace(/<[^>]+>/g, "").includes("Thiết kế tối ưu") &&
      commercialHeroContent?.replace(/<[^>]+>/g, "").includes("Vận hành bền bỉ") &&
      commercialHeroContent?.includes('<span data-en="Designed to">Thiết kế</span> <em data-en="perform">tối ưu</em>') &&
      commercialHeroContent?.includes('<span data-en="Built to">Vận hành</span> <em data-en="last">bền bỉ</em>') &&
      !commercialHeroContent?.includes("detail-hero-motto"),
    "Commercial hero must use the approved Espacio-style two-line VI/EN copy without a separate motto",
  );

  const projectsHeroSection = projectsSource.match(
    /<section\b(?=[^>]*\bclass="[^"]*\bdetail-index-hero\b)[\s\S]*?<\/section>/,
  )?.[0];
  const projectsHeroContent = projectsHeroSection?.match(
    /<div\b(?=[^>]*\bclass="[^"]*\bhero-content\b)[^>]*>[\s\S]*?<\/div>/,
  )?.[0];
  assert(
    projectsHeroSection &&
      projectsHeroContent?.includes('class="hero-kicker"') &&
      projectsHeroContent?.includes("Sản phẩm tiêu biểu") &&
      projectsHeroContent?.includes('data-en="Our featured products"') &&
      projectsHeroContent?.includes("để thương hiệu") &&
      projectsHeroContent?.includes('<span data-en="always in">luôn trong</span> <em data-en="sight">tầm mắt</em>') &&
      projectsHeroContent?.includes('data-en="Keep your brand"') &&
      !projectsHeroContent?.includes("project-filters") &&
      !projectsHeroContent?.includes("detail-hero-motto") &&
      // Masonry pages have no scroll cue (owner 2026-11-18); the search bar takes the rail's place.
      !projectsHeroSection.includes("data-scroll-cue") &&
      projectsHeroSection.includes("data-search-dock-top") &&
      detailCss.includes("height: calc(100svh - 50px);") &&
      detailCss.includes("width: min(calc(100% - 2 * var(--gutter)), var(--frame));") &&
      styleSource.includes(".scroll-cue"),
    "Advertising hero must use the approved Projects-style copy, sibling filters, search top slot without a scroll cue, and viewport-minus-50 layout",
  );

  const clientLogoMarquee = homeSource.match(
    /<section\b(?=[^>]*\bclass="[^"]*\bcapability-marquee\b)[\s\S]*?<\/section>/,
  )?.[0];
  const clientLogoGroups = clientLogoMarquee?.match(
    /<div class="client-logo-marquee__group"(?: aria-hidden="true")?>[\s\S]*?<\/div>/g,
  );
  assert(
    clientLogoMarquee?.includes('class="client-logo-marquee__track"') &&
      clientLogoGroups?.length === 2 &&
      (clientLogoGroups[0].match(/class="client-logo-slot/g) || []).length === 12 &&
      (clientLogoGroups[1].match(/class="client-logo-slot/g) || []).length === 12 &&
      /\.client-logo-marquee__track\s*\{[\s\S]*?animation:\s*client-logo-marquee\s+25s\s+linear\s+infinite;/.test(
        styleSource,
      ) &&
      /\.client-logo-marquee__group\s*\{[\s\S]*?grid-template-columns:\s*repeat\(12,\s*var\(--client-logo-slot-width\)\);/.test(
        styleSource,
      ) &&
      /@keyframes client-logo-marquee\s*\{[\s\S]*?transform:\s*translate3d\(-50%,\s*0,\s*0\);/.test(
        styleSource,
      ),
    "The client-logo marquee must use two equal twelve-slot groups on one seamless -50% track",
  );

  assert(
    // WAAPI intro (compositor) and the fallback GSAP timeline share one approved timeline: power4.out, 0/0.3/1.5s.
    /\(1 - \(1 - index \/ 40\) \*\* 5\)[\s\S]*\[headerLogo, \[\{ transform: "scale\(0\)" \}, \{ transform: "none" \}\], 0, 1500\][\s\S]*"#header-menu-items > ul > li"[\s\S]*\{ transform: "translateY\(-150px\)" \}, \{ transform: "none" \}\], 300 \+ index \* 100, 1500\][\s\S]*\[toggle, \[\{ transform: "scaleX\(0\)" \}, \{ transform: "none" \}\], 1500, 1000\][\s\S]*const playsHeaderIntro = !settledStartup && !softNavigation && !document\.documentElement\.hasAttribute\("data-content-first"\);[\s\S]*: gsap\.timeline\(\{ defaults: \{ ease: "power4\.out" \}, paused: true \}\);[\s\S]*\.from\(headerLogo, \{ scale: 0, duration: 1\.5 \}\)[\s\S]*header\.querySelectorAll\("#header-menu-items > ul > li"\)[\s\S]*\{ y: -150, duration: 1\.5, stagger: 0\.1 \},\s*0\.3[\s\S]*header\.querySelector\("#header-toggle-svg"\)[\s\S]*\{ scaleX: 0, transformOrigin: "center", duration: 1 \},\s*1\.5/.test(
      motionSource,
    ) && brandCss && !/transition:\s*transform\b/.test(brandCss),
    "The direct-only header intro does not match the audited 0/0.3/1.5s timeline or is masked by a CSS transform transition",
  );
  assert(
    /\.site-header\s*\{[\s\S]*?box-sizing:\s*content-box;[\s\S]*?width:\s*calc\(100% - 70px\);[\s\S]*?padding:\s*35px 35px 0;[\s\S]*?grid-template-columns:\s*var\(--brand-header-track-width\) minmax\(0, 1fr\) 65px;[\s\S]*?grid-template-rows:\s*var\(--header-row-height\);[\s\S]*?align-content:\s*center;[\s\S]*?align-items:\s*normal;[\s\S]*?column-gap:\s*70px;[\s\S]*?\}/.test(
      styleSource,
    ) &&
      /@media \(max-width:\s*1200px\)[\s\S]*?\.site-header\s*\{[\s\S]*?width:\s*calc\(100% - 50px\);[\s\S]*?padding:\s*25px 25px 0;[\s\S]*?grid-template-columns:\s*var\(--brand-header-track-width\) minmax\(0, 1fr\) 65px;[\s\S]*?grid-template-rows:\s*var\(--header-row-height\);[\s\S]*?column-gap:\s*25px;/.test(
        styleSource,
      ) &&
      /\.desktop-nav ul\s*\{[\s\S]*?left:\s*-10%;[\s\S]*?margin:\s*1em 0;[\s\S]*?column-gap:\s*39\.4609375px;/.test(
        styleSource,
      ) &&
      /@media \(max-width:\s*1200px\)[\s\S]*?\.desktop-nav ul\s*\{[\s\S]*?left:\s*auto;[\s\S]*?column-gap:\s*44\.4609375px;/.test(
        styleSource,
      ) &&
      /@media \(max-width:\s*1024px\)[\s\S]*?\.menu-button\s*\{[\s\S]*?gap:\s*normal 70px;/.test(
        styleSource,
      ) &&
      /@media \(min-width:\s*751px\) and \(max-width:\s*960px\)[\s\S]*?\.desktop-nav\s*\{[\s\S]*?width:\s*min\(435\.875px, 100%\);/.test(
        styleSource,
      ) &&
      /@media \(min-width:\s*961px\) and \(max-width:\s*1400px\)[\s\S]*?\.desktop-nav\s*\{[\s\S]*?width:\s*calc\(100% \+ 30px\);[\s\S]*?min-width:\s*0;[\s\S]*?\.desktop-nav ul\s*\{[\s\S]*?left:\s*auto;[\s\S]*?width:\s*fit-content;[\s\S]*?max-width:\s*100%;[\s\S]*?margin-inline:\s*auto;[\s\S]*?grid-template-columns:[\s\S]*?max-content minmax\(0, 44\.4609375px\)[\s\S]*?max-content minmax\(0, 44\.4609375px\)[\s\S]*?max-content;[\s\S]*?column-gap:\s*0;/.test(
        styleSource,
      ) &&
      /\.desktop-nav\.is-space-hidden\s*\{[^}]*visibility:\s*hidden;[^}]*pointer-events:\s*none;/.test(styleSource) &&
      !/grid-template-rows:\s*repeat\(2, auto\);/.test(styleSource) &&
      /const measureDesktopNav = \(\) => \{[\s\S]*?desktopNav\.inert = hidden;/.test(motionSource) &&
      /@media \(max-width:\s*750px\)[\s\S]*?\.site-header\s*\{[\s\S]*?width:\s*calc\(100% - 40px\);[\s\S]*?padding:\s*var\(--header-collapsed-pad\) 20px 0;[\s\S]*?grid-template-columns:\s*var\(--brand-header-track-width\) minmax\(0, 1fr\) 65px;[\s\S]*?grid-template-rows:\s*var\(--header-row-height\);[\s\S]*?column-gap:\s*15px;[\s\S]*?\.desktop-nav ul\s*\{\s*display:\s*none;/.test(
        styleSource,
      ) &&
      /@media \(max-width:\s*680px\)[\s\S]*?\.menu-button\s*\{[\s\S]*?gap:\s*normal 30px;/.test(
        styleSource,
      ) &&
      /\.site-header\s*\{[\s\S]*?border-bottom:\s*0 solid transparent;/.test(
        styleSource,
      ) &&
      /\.site-header::before\s*\{[\s\S]*?border-bottom:\s*1px solid var\(--rule\);[\s\S]*?opacity:\s*0;[\s\S]*?\.site-header\.is-collapsed\s*\{[\s\S]*?border-bottom-width:\s*1px;[\s\S]*?\.site-header\.is-surface::before\s*\{\s*opacity:\s*1;/.test(
        styleSource,
      ),
    "The header separation, gutter, or 750/960/1200 breakpoint contract drifted",
  );
  assert(
    /:root\s*\{[\s\S]*?--brand-header-height:\s*67\.515625px;[\s\S]*?--brand-header-width:\s*260\.981741px;[\s\S]*?--brand-header-track-width:\s*260\.981741px;[\s\S]*?--brand-menu-height:\s*var\(--brand-header-height\);/.test(
      styleSource,
    ) &&
      !/\.site-header\.is-collapsed\s*\{[^}]*--brand-header-(?:height|width)\s*:/.test(
        styleSource,
      ) &&
      /@media \(max-width:\s*1200px\)[\s\S]*?:root\s*\{[\s\S]*?--brand-header-height:\s*57\.59375px;[\s\S]*?--brand-header-width:\s*222\.62872px;[\s\S]*?--brand-header-track-width:\s*222\.62872px;/.test(
        styleSource,
      ) &&
      /@media \(max-width:\s*750px\)[\s\S]*?:root\s*\{[\s\S]*?--brand-header-height:\s*57\.59375px;[\s\S]*?--brand-header-width:\s*222\.62872px;[\s\S]*?--brand-header-track-width:\s*191\.885904px;/.test(
        styleSource,
      ) &&
      /\.brand\s*\{[\s\S]*?display:\s*block;[\s\S]*?width:\s*max-content;[\s\S]*?align-self:\s*start;/.test(
        styleSource,
      ) &&
      /\.brand-lockup\s*\{[\s\S]*?display:\s*block;[\s\S]*?width:\s*auto;[\s\S]*?height:\s*var\(--brand-header-height\);[\s\S]*?overflow:\s*visible;[\s\S]*?fill:\s*currentColor;/.test(
        styleSource,
      ) &&
      // brand.md Motion: each strip flips around its own axis parallel to the left edge, only transform and opacity.
      /band\.style\.perspectiveOrigin = origin;[\s\S]*?const turn = \(angle\) => `rotate3d\(0\.5, -0\.866, 0, \$\{angle\}deg\)`;[\s\S]*?const delay = \(bands\.length - 1 - index\) \* stagger;/.test(
        motionSource,
      ) &&
      !/clipPath/.test(motionSource) &&
      /\.menu-brand\s*\{[\s\S]*?display:\s*block;[\s\S]*?width:\s*max-content;[\s\S]*?justify-self:\s*start;/.test(
        styleSource,
      ) &&
      /\.menu-brand \.brand-lockup\s*\{[\s\S]*?width:\s*auto;[\s\S]*?height:\s*var\(--brand-menu-height\);[\s\S]*?overflow:\s*visible;/.test(
        styleSource,
      ) &&
      !/\.menu-brand \.brand-lockup__copy[\s\S]*?transform:\s*scaleY/.test(
        styleSource,
      ) &&
      !/brand-mark|brand-copy|menu-brand__mark|menu-brand__copy/.test(styleSource),
    "The header and menu lockups must keep the approved precise true-bounds matrix, outlined wordmark, and visible geometry",
  );
  assert(
    /html\s*\{[\s\S]*?overflow-x:\s*hidden;/.test(styleSource) &&
      /body\s*\{[\s\S]*?overflow-x:\s*visible;/.test(styleSource),
    "The root must contain horizontal overflow while the body matches the live visible overflow contract",
  );
  assert(
    /\.heritage-montage\s*\{[\s\S]*?overflow-x:\s*clip;/.test(styleSource) &&
      /\.heritage-rows\s*\{[\s\S]*?overflow-x:\s*visible;/.test(styleSource) &&
      /\.heritage-text\s*\{[\s\S]*?clip-path:\s*inset\([\s\S]*?-0\.12em[\s\S]*?-0\.12em[\s\S]*?\);/.test(
        styleSource,
      ),
    "The heritage montage must contain layout overflow without clipping first or last glyph ink",
  );
  assert(
    /\.desktop-nav\s*\{[\s\S]*?font-size:\s*1rem;[\s\S]*?font-weight:\s*600;/.test(
      styleSource,
    ) &&
      /\.desktop-nav li\.selected a::after[\s\S]*?transform:\s*scaleX\(1\);[\s\S]*?transform-origin:\s*left center;/.test(
        styleSource,
      ) &&
      !/\.desktop-nav li\.selected a,[\s\S]*?\.desktop-nav a\[aria-current="page"\]\s*\{[\s\S]*?pointer-events:\s*none;/.test(styleSource) &&
      /\.menu-button svg\s*\{[\s\S]*?width:\s*35px;[\s\S]*?height:\s*19px;[\s\S]*?stroke-width:\s*3;/.test(
        styleSource,
      ),
    "Header nav typography, selected underline, or hamburger geometry drifted",
  );
  assert(
    /\.menu-group::after\s*\{[\s\S]*?height:\s*100%;[\s\S]*?transform:\s*scaleY\(0\);[\s\S]*?transform-origin:\s*top;[\s\S]*?transition:\s*transform var\(--dur-base\) linear;/.test(
      styleSource,
    ) &&
      /\.menu-open \.menu-group::after\s*\{[\s\S]*?transform:\s*scaleY\(1\);/.test(
        styleSource,
      ) &&
      !/transition:\s*height\b/.test(styleSource),
    "Full-menu dividers must animate on the compositor without height layout thrash",
  );
  assert(
    /\.desktop-nav a\s*\{[\s\S]*?scrollbar-color:\s*auto;[\s\S]*?\}/.test(
      styleSource,
    ) &&
      /\.desktop-nav a:focus-visible\s*\{[\s\S]*?outline:\s*none;[\s\S]*?outline-offset:\s*1px;[\s\S]*?\}/.test(
      styleSource,
    ) &&
      !/\.desktop-nav a:focus-visible::after[\s\S]*?transform:\s*scaleX\(1\)/.test(
        styleSource,
      ),
    "Desktop nav focus must match the live outline-only state without opening the hover underline",
  );
  assert(
    // Over a hero picture the PC header collapses as soon as the page moves; elsewhere after 100px (owner 2026-12-26).
    /const collapsed = \(overPicture && collapsesOverPicture\(scrollY\)\) \|\| scrollY > 100 \|\| document\.body\.classList\.contains\("is-detail"\);/.test(motionSource) &&
      // Scrolling up does not reveal the header on PC (owner 2026-11-22); touch screens keep it shown (owner 2026-11-29).
      !/directionStartY/.test(motionSource) &&
      // Where the page end brings it back is defined once (atHeaderEnd).
      /const atHeaderEnd = \(y, pageHeight = document\.documentElement\.scrollHeight\) => y >= \(pageEndTop \?\? pageHeight - window\.innerHeight \* 1\.25\);/.test(
        motionSource,
      ) &&
      /const headerHoverMedia = window\.matchMedia\(\s*"\(any-hover: hover\) and \(any-pointer: fine\)"\s*,?\s*\);/.test(
        motionSource,
      ) &&
      /document\.addEventListener\(\s*"mousemove",[\s\S]*headerHoverMedia\.matches && event\.screenY <= 350[\s\S]*classList\.toggle\("forceShow", canForceShow\)/.test(
        motionSource,
      ) &&
      /transform 1s cubic-bezier\(0, 0, 0\.1, 0\.99\)/.test(styleSource),
    "Header collapse, page end, pointer force-show, or transform timing drifted",
  );
  assert(
    !/\.language-toggle\s*\{/.test(styleSource) &&
      /header\.querySelector\("#header-logo"\)/.test(motionSource) &&
      // Logo text, nav and hamburger snap on a section tone change; a route change tweens them 0.3s expo.out like Espacio colorHeader (owner 2026-11-15, PR #966), at once while a hidden header waits to slide in (owner 2026-12-22, #1722);
      // on collapse and open the header reel shows each color on its side of the edge (owner 2026-12-24).
      /const colorHeader = \(color\) => \{[\s\S]*?querySelectorAll\("#header-logo, \.desktop-nav a, \.menu-button"\)[\s\S]*?setProperty\("color", color\)[\s\S]*?setProperty\("stroke", color\)[\s\S]*?\n {2}\};/.test(
        motionSource,
      ) &&
      /const colorHeader = \(color\) => \{[\s\S]*?if \(headerColorTween && env\.animate\(\)\) \{\s*gsap\.to\(texts, \{ color, duration: headerBeat, ease: "expo\.out" \}\);[\s\S]*?\n {2}\};/.test(motionSource) &&
      /headerColorTween = !routeHeaderSlidesIn;\s*updateHeader\(\);\s*headerColorTween = false;/.test(motionSource) &&
      (motionSource.match(/headerColorTween = (?!false)/g) || []).length === 1 &&
      !/fillTargets|brand-mark|brand-copy/.test(motionSource) &&
      /const \{ gsap, SplitText \} = window;[\s\S]*?gsap\.registerEase\("expo\.out",\s*\(progress\)\s*=>[\s\S]*?progress === 1 \? 1 : 1 - 2 \*\* \(-10 \* progress\)/.test(
        motionSource,
      ) &&
      /header\.querySelectorAll\("\.menu-button line"\)/.test(motionSource) &&
      // brand.md Motion: each strip flips around its own axis parallel to the left edge, only transform and opacity.
      /band\.style\.perspectiveOrigin = origin;[\s\S]*?const turn = \(angle\) => `rotate3d\(0\.5, -0\.866, 0, \$\{angle\}deg\)`;[\s\S]*?const delay = \(bands\.length - 1 - index\) \* stagger;/.test(
        motionSource,
      ) &&
      !/clipPath/.test(motionSource) &&
      /\.site-header\.is-brand-color \.brand-lockup/.test(styleSource) &&
      /const isExactCurrentUrl[\s\S]*?normalizePathname\(url\.pathname\)[\s\S]*?url\.search === window\.location\.search/.test(
        motionSource,
      ) &&
      motionSource.includes(
        `'[data-site-header] a[aria-current="page"], #site-menu a[aria-current="page"]'`,
      ) &&
      /link\.matches\([\s\S]*?\)\s*&&\s*isExactCurrentUrl\(destination\)[\s\S]*?event\.preventDefault\(\)[\s\S]*?event\.stopImmediatePropagation\(\)/.test(
        motionSource,
      ) &&
      /const currentParentLink =[\s\S]*?residential\|commercial\|advertising-products[\s\S]*?isAdvertisingPhotoUrl\([\s\S]*?setPageScroll\(pageState, 0, \{ instant: true \}\);[\s\S]*?closeMenu\(false\)/.test(
        motionSource,
      ) &&
      !/\.menu-nav a\[aria-current="page"\]\s*\{[\s\S]*?pointer-events:\s*none;/.test(styleSource) &&
      /html\.motion-fallback \.site-header \.brand-lockup[\s\S]*?fill:\s*currentColor\s*!important;[\s\S]*?html\.motion-fallback \.site-header \.menu-button line[\s\S]*?stroke:\s*currentColor\s*!important;/.test(
        styleSource,
      ),
    "Header text/hamburger color (snap on scroll, 0.3s on route) or the mark flip drifted",
  );
  assert(
    /\.menu-head\s*\{[\s\S]*?grid-template-columns:[\s\S]*?170px minmax\(0, 1fr\) minmax\(0, 1fr\) 50px;/.test(
      styleSource,
    ) &&
      /\.menu-nav\s*\{[\s\S]*?overflow-y:\s*auto;[\s\S]*?grid-template-columns:\s*repeat\(3, minmax\(0, 1fr\)\);/.test(
        styleSource,
      ) &&
      /@media \(max-width:\s*960px\)[\s\S]*?\.menu-nav\s*\{[\s\S]*?repeat\(2, minmax\(0, 1fr\)\)/.test(
        styleSource,
      ) &&
      /@media \(max-width:\s*578px\)[\s\S]*?\.menu-nav\s*\{[\s\S]*?grid-template-columns:\s*1fr/.test(
        styleSource,
      ),
    "Full menu does not match the 3/2/1 scroll-grid contract (site-shell R4)",
  );
  assert(
    /\.hero\s*\{(?=[^}]*position:\s*relative;)(?=[^}]*z-index:\s*1;)(?=[^}]*display:\s*grid;)(?=[^}]*overflow:\s*hidden;)[^}]*\}/.test(styleSource) &&
      /\.hero-slide\s*\{(?=[^}]*overflow:\s*hidden;)[^}]*\}/.test(styleSource),
    "Home hero must match the live stacking layer and clip scaled media at the slide boundary",
  );
  assert(
    /\.site-menu\s*\{[\s\S]*?display:\s*block;[\s\S]*?opacity:\s*0;[\s\S]*?pointer-events:\s*none;/.test(styleSource) &&
      /\.site-menu\[open\]\s*\{[\s\S]*?opacity:\s*1;[\s\S]*?pointer-events:\s*auto;/.test(styleSource) &&
      /\.site-menu::backdrop\s*\{[\s\S]*?opacity:\s*0;[\s\S]*?background:\s*transparent;[\s\S]*?transition:\s*none;/.test(styleSource) &&
      /@media \(prefers-reduced-motion:\s*reduce\)[\s\S]*?\.site-menu\s*\{[\s\S]*?animation:\s*none\s*!important;[\s\S]*?transition:\s*all 0s ease 0s\s*!important;/.test(styleSource) &&
      /\.menu-shutters\s*\{(?=[^}]*position:\s*absolute;)(?=[^}]*overflow:\s*visible;)[^}]*\}/.test(styleSource) &&
      /\.menu-shutters i\s*\{[\s\S]*?position:\s*relative;/.test(styleSource) &&
      /\.menu-nav\s*\{[\s\S]*?z-index:\s*10;[\s\S]*?opacity:\s*0;/.test(styleSource) &&
      /\.menu-language\s*\{[\s\S]*?width:\s*max-content;[\s\S]*?overflow:\s*hidden;/.test(styleSource) &&
      /\.menu-close__icon\s*\{[\s\S]*?position:\s*relative;[\s\S]*?display:\s*block;[\s\S]*?width:\s*25px;[\s\S]*?height:\s*25px;[\s\S]*?overflow:\s*visible;[\s\S]*?transition:\s*none;/.test(styleSource) &&
      /\.menu-close__icon svg\s*\{[\s\S]*?stroke:\s*var\(--ink-soft\);[\s\S]*?stroke-width:\s*3;/.test(styleSource) &&
      /\.menu-close__icon svg line\s*\{[\s\S]*?transform-origin:\s*center;[\s\S]*?transition:\s*transform var\(--dur-base\) ease-out;/.test(styleSource) &&
      /\.menu-close:hover \.menu-close__icon svg line\s*\{[\s\S]*?transform:\s*rotate\(90deg\);/.test(styleSource) &&
      !/\.menu-close:hover \.menu-close__icon\s*\{/.test(styleSource) &&
      /html\.motion-enabled \.site-menu:not\(\.is-active\) \.menu-brand\s*\{(?=[^}]*transform:\s*translateY\(-140px\);)(?=[^}]*opacity:\s*0;)[^}]*\}/.test(styleSource) &&
      /html\.motion-enabled \.site-menu:not\(\.is-active\) :is\([\s\S]*?\.menu-language > \[data-language-option\],[\s\S]*?\.menu-appointment,[\s\S]*?\.menu-close__icon[\s\S]*?\)\s*\{[\s\S]*?opacity:\s*0;/.test(styleSource) &&
      /html\.motion-enabled \.site-menu:not\(\.is-active\) \.menu-group\s*\{(?=[^}]*transform:\s*translateY\(-140px\);)(?=[^}]*opacity:\s*0;)[^}]*\}/.test(styleSource),
    "Full-menu closed state does not retain the live full-viewport opacity-zero geometry",
  );
  assert(
    motionSource.includes("const menuLanguageItems = [") &&
      motionSource.includes('...menuLanguage.querySelectorAll("[data-language-option]")') &&
      motionSource.includes("const menuAppointmentItems = [menuAppointment]") &&
      motionSource.includes('const menuCloseIcon = closeButton.querySelector(".menu-close__icon")') &&
      !motionSource.includes("menuCoverageAt") &&
      /\bfromTo\(menuBrand,.* 0\.3\)[\s\S]*\bfromTo\(menuLanguageItems,.* 0\.6\)[\s\S]*\bfromTo\(menuAppointmentItems,.* 0\.8\)[\s\S]*\bfromTo\(menuCloseIcon,.* 1\.15\)[\s\S]*\bfromTo\(menuNav,.* 0\.3\)[\s\S]*\bfromTo\(menuGroups,.* 0\.15\)[\s\S]*\bfromTo\(menuDetailItems,.* 0\.75\)/.test(motionSource) &&
      motionSource.includes("const setReducedMenuState = (opened) => {") &&
      (motionSource.match(/setReducedMenuState\(false\);/g) ?? []).length >= 2 &&
      (motionSource.match(/setReducedMenuState\(true\);/g) ?? []).length === 1 &&
      /if \(env\.reduced\(\)\)\s*\{[\s\S]*?setReducedMenuState\(false\);[\s\S]*?\}\s*else if \(!hasGsap\)/.test(finishCloseSource),
    "Full-menu descendant targets or relative GSAP sequence drifted from the live contract",
  );

  assert(
    /barba\.init\(\{[\s\S]*preventRunning:\s*true[\s\S]*timeout:\s*15_000[\s\S]*prefetchIgnore:\s*true/.test(
      motionSource,
    ) && /sync:\s*false/.test(motionSource),
    "Barba does not use the approved lifecycle options",
  );
  assert(
    /duration:\s*0\.75[\s\S]*ease:\s*"power4\.inOut"/.test(motionSource) &&
      /opacity:\s*0,[\s\S]*duration:\s*1,[\s\S]*ease:\s*"power4\.inOut"/.test(
        motionSource,
      ),
    "The approved 0.75s cover / 1s reveal veil timing changed",
  );
  assert(
    /async leave\(data\)[\s\S]*await coverRouteFromMenu\(\)[\s\S]*unmountPage\(\{ keepNativeHidden: true \}\);[\s\S]*data\.current\.container\.hidden\s*=\s*true/.test(
      motionSource,
    ),
    "The outgoing Barba container is not removed from flow while fully covered",
  );
  assert(
    !/const navigateTo\s*=/.test(motionSource),
    "The conflicting full-reload navigateTo interceptor still exists",
  );
  assert(
    /window\.TruongThinhDetail\s*=\s*\{[\s\S]*mount[\s\S]*unmount/.test(
      detailSource,
    ) &&
      /classList\.contains\("motion-fallback"\)[\s\S]*mount\(undefined,\s*\{\s*settled:\s*true\s*\}\)/.test(
        detailSource,
      ),
    "detail.js does not expose an idempotent mount/unmount lifecycle",
  );
  assert(
    !/<style\b/i.test(aboutSource) && detailCss.includes(".about-page .about-hero"),
    "About-only styles are not available after soft navigation",
  );
  assert(
    /const pinHeaderForRoute = \(\) => \{[\s\S]*transitionDuration = "0s"[\s\S]*classList\.remove\("is-hidden"\)/.test(
      motionSource,
    ) &&
      /const clearRouteEntry = \(\) => \{[\s\S]*classList\.remove\("is-route-pinned"\)/.test(
        motionSource,
      ),
    "Route lifecycle does not synchronously pin and later release the persistent header",
  );
  assert(
    /@media\s*\(scripting:\s*enabled\)[\s\S]*html:not\(\.motion-ready\):not\(\.route-enter\) \.hero-content[\s\S]*opacity:\s*0/.test(
      styleSource,
    ) &&
      /classList\.add\("motion-ready"\)/.test(motionSource) &&
      !/intro\.from\(\s*heroWords,[\s\S]{0,120}autoAlpha:\s*0/.test(
        motionSource,
      ) &&
      !/gsap\.set\(group,\s*\{\s*visibility:\s*"visible"\s*\}\)/.test(
        detailSource,
      ),
    "Direct-load hero text can flash or disappear from the accessibility tree",
  );
  assert(
    /scheduleHeroFrame[\s\S]*data-motion-hero-kicker[\s\S]*is-motion-inview/.test(
      detailSource,
    ) &&
      /scheduleHeroFrame[\s\S]*data-motion-hero-wrapper-zoom[\s\S]*is-motion-inview/.test(
        detailSource,
      ) &&
      /scheduleHeroFrame[\s\S]*data-motion-hero-media[\s\S]*is-motion-inview/.test(
        detailSource,
      ),
    "Detail hero entrance does not wait for an initial painted frame",
  );
  assert(
    /querySelectorAll\("img"\)[\s\S]*draggable\s*=\s*false/.test(detailSource) &&
      /dragstart[\s\S]*preventDefault/.test(detailSource) &&
      // Swiper ignores secondary mouse buttons (detail-pages R7).
      /new Swiper\(track,/.test(detailSource),
    "Gallery still allows native image drag or is not driven by Swiper",
  );
  assert(
    /const heroLabels = selectAll\("\[data-hero-label\]"\)/.test(motionSource) &&
      /heroLabels\.forEach[\s\S]*classList\.toggle\("is-active"/.test(
        motionSource,
      ) &&
      /timelines\.delete\(timeline\)/.test(motionSource),
    "Hero labels or completed timeline cleanup are not synchronized",
  );
  assert(
    /const cancelFrame[\s\S]*frames\.delete\(frame\)/.test(detailSource),
    "Canceled detail animation frames remain tracked",
  );
  assert(
    /window\.__ttMotionBoot\?\.claim\?\.\(\)/.test(motionSource) &&
      /window\.__ttMotionRuntimeHealthy\s*=\s*true/.test(motionSource) &&
      !/__ttBootFailOpen|__ttBootWatchdog|__ttBootFailOpenCount|motion-failed/.test(
        motionSource,
      ),
    "Healthy motion runtime does not claim the startup handshake cleanly",
  );
  assert(
    (aboutSource.match(/src="\/assets\/content\/shared\/tho-lap-thung-tu-go-xuong\.webp"/g) || [])
      .length === 1 &&
      !/<div class="hero-slides"[^>]*hidden/.test(aboutSource),
    "About still renders a hidden duplicate hero carousel/media request",
  );
}

function assertEspacioTypographyMotionSourceContracts() {
  for (const [relativePath] of PUBLIC_HTML) {
    const source = readPageSource(relativePath);
    // Masonry pages have no scroll cue (owner 2026-11-18).
    if (source.includes("masonry-section")) {
      assert(!source.includes("data-scroll-cue"), `${relativePath} is a masonry page without a scroll cue`);
      continue;
    }
    assert(
      (source.match(/\bdata-scroll-cue(?!-)/g) || []).length === 1 &&
        /<button\b[^>]*\bdata-scroll-cue\b[\s\S]*?\bdata-scroll-cue-label\b/.test(
          source,
        ),
      `${relativePath} must expose one interactive localized scroll cue`,
    );
  }
}

async function launchBrowser() {
  const requestedExecutable = process.env.PLAYWRIGHT_EXECUTABLE_PATH;
  const layoutScrollbarOptions = process.env.TT_E2E_ADVERTISING_GRID_ONLY === "1"
    ? { ignoreDefaultArgs: ["--hide-scrollbars"] }
    : {};
  const primaryOptions = {
    headless: true,
    ...layoutScrollbarOptions,
    ...(requestedExecutable ? { executablePath: requestedExecutable } : {}),
  };

  try {
    return await chromium.launch(primaryOptions);
  } catch (primaryError) {
    if (requestedExecutable) throw primaryError;

    const candidates =
      process.platform === "win32"
        ? [
            "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
            "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
          ]
        : [
            "/usr/bin/google-chrome",
            "/usr/bin/google-chrome-stable",
            "/usr/bin/chromium",
            "/usr/bin/chromium-browser",
          ];
    const executablePath = candidates.find((candidate) => fs.existsSync(candidate));
    if (!executablePath) throw primaryError;

    console.log(
      `[site-e2e] Playwright Chromium is unavailable; using ${executablePath}`,
    );
    return chromium.launch({ headless: true, executablePath, ...layoutScrollbarOptions });
  }
}

function monitorPage(page) {
  const trackedExternalTypes = new Set(["script", "stylesheet", "font"]);
  const diagnostics = {
    consoleErrors: [],
    pageErrors: [],
    requestFailures: [],
    badResponses: [],
  };

  page.on("console", (message) => {
    // Chromium GPU driver performance notes (software GL in CI) are not page diagnostics.
    if (/^\[\.WebGL-[^\]]+\]GL Driver Message \([^)]*\bPerformance\b/.test(message.text())) return;
    if (["error", "warning", "warn"].includes(message.type())) {
      diagnostics.consoleErrors.push(`${message.type()}: ${message.text()}`);
    }
  });
  page.on("pageerror", (error) => {
    diagnostics.pageErrors.push(error.message);
  });
  page.on("requestfailed", (request) => {
    try {
      const isSameOrigin = new URL(request.url()).origin === BASE_ORIGIN;
      if (!isSameOrigin && !trackedExternalTypes.has(request.resourceType())) return;
      // Images and videos aborted when leaving the page or removing a card (ERR_ABORTED) are browser behavior, not load errors. The 4K JXL
      // original and its thresholds stream through fetch (head-inline streamOriginal, progressive-loading R10), so their abort counts too.
      if (
        request.failure()?.errorText === "net::ERR_ABORTED" &&
        (["image", "media"].includes(request.resourceType()) ||
          (request.resourceType() === "fetch" && /\/assets\/content\/.+\.(?:jxl|json)$/.test(new URL(request.url()).pathname)))
      ) return;
      diagnostics.requestFailures.push(
        `${request.method()} ${request.url()} — ${
          request.failure()?.errorText || "request failed"
        }`,
      );
    } catch {}
  });
  page.on("response", (response) => {
    try {
      const request = response.request();
      const isSameOrigin = new URL(response.url()).origin === BASE_ORIGIN;
      if (
        response.status() >= 400 &&
        (isSameOrigin || trackedExternalTypes.has(request.resourceType()))
      ) {
        diagnostics.badResponses.push(`${response.status()} ${response.url()}`);
      }
    } catch {}
  });

  return diagnostics;
}

// Locomotive (from 981px) moves one fixed notch per wheel turn (scroll-feel R1); below 981px scrolling is native:
// wheel notch by notch until the header collapses (past 100px) or reopens.
async function wheelUntilCollapsed(page, collapsed = true) {
  for (let tick = 0; tick < 8; tick += 1) {
    await page.mouse.wheel(0, collapsed ? 220 : -220);
    await page.waitForTimeout(60);
    if ((await page.locator("[data-site-header].is-collapsed").count() > 0) === collapsed) return;
  }
}

async function waitForNavigationCleanup(page) {
  await page.waitForFunction(
    () => {
      if (!document.body) return false;
      const dialog = document.querySelector("#site-menu");
      const opener = document.querySelector("[data-menu-open]");
      const routeVeil = document.querySelector(".route-veil");
      const veilIsHidden =
        !routeVeil ||
        Number.parseFloat(getComputedStyle(routeVeil).opacity) <= 0.001;
      return (
        !document.documentElement.classList.contains("route-enter") &&
        !document.body.classList.contains("is-transitioning") &&
        !document.body.classList.contains("menu-open") &&
        !dialog?.open &&
        opener?.getAttribute("aria-expanded") === "false" &&
        veilIsHidden
      );
    },
    null,
    { timeout: 6_000 },
  );
}

async function waitForLoadedDocument(page) {
  await page.waitForLoadState("load", { timeout: 10_000 }).catch(() => {});
  await Promise.race([
    page.evaluate(() => document.fonts?.ready),
    page.waitForTimeout(3_000),
  ]).catch(() => {});
  await page.waitForFunction(
    () =>
      [...document.querySelectorAll(".hero-slide img")].every(
        (image) => !image.dataset.src && image.complete,
      ),
    null,
    { timeout: 5_000 },
  );
  await page
    .waitForLoadState("networkidle", { timeout: 5_000 })
    .catch(() => {});
  await waitForNavigationCleanup(page);
}

async function waitForPath(page, expectedPath) {
  await waitForCanonicalPath(page, expectedPath);
  await waitForLoadedDocument(page);
}

async function waitForCanonicalPath(page, expectedPath) {
  const expected = canonicalPathname(expectedPath);
  await page.waitForFunction(
    (target) => {
      const pathname = window.location.pathname === "/"
        ? "/"
        : `${window.location.pathname.replace(/\/+$/, "")}/`;
      return pathname === target;
    },
    expected,
    { timeout: 15_000 },
  );
}

async function findRouteLink(page, scope, expectedPath) {
  const expected = canonicalPathname(expectedPath);
  const links = page.locator(`${scope} a[href]`);
  const index = await links.evaluateAll(
    (anchors, target) =>
      anchors.findIndex((anchor) => {
        const pathname = new URL(anchor.href).pathname;
        const normalized =
          pathname === "/" ? "/" : `${pathname.replace(/\/+$/, "")}/`;
        return normalized === target;
      }),
    expected,
  );
  assert(index >= 0, `${scope} has no route link to ${expected}`);
  return links.nth(index);
}

async function assertDirectRouteContracts(page) {
  const contracts = await page.evaluate(() => {
    const inspect = (selector) => {
      const links = [...document.querySelectorAll(selector)].filter(
        (link) =>
          link.getAttribute("aria-disabled") !== "true" &&
          !link.matches("[data-language-option]"),
      );
      const internal = links
        .map((link) => ({
          href: link.getAttribute("href")?.trim(),
          url: new URL(link.href),
        }))
        .filter(({ url }) => url.origin === window.location.origin);
      return {
        hashHrefs: links
          .map((link) => link.getAttribute("href")?.trim())
          .filter((href) => href?.startsWith("#")),
        hrefs: internal.map(({ href }) => href),
      };
    };
    return {
      brandHref: document
        .querySelector("[data-site-header] .brand")
        ?.getAttribute("href"),
      brandLabel: document
        .querySelector("[data-site-header] .brand")
        ?.getAttribute("aria-label"),
      header: inspect("[data-site-header] a[href]"),
      menuPrimary: inspect(
        "#site-menu .menu-group:not(:last-child) > a.menu-group__title",
      ),
      menuLast: inspect("#site-menu .menu-group:nth-last-child(-n+2) a[href]"),
    };
  });
  const expectedHeader = ["/", ...HEADER_ROUTES].sort();
  const expectedMenu = [...HEADER_ROUTES, "/news/"].sort();
  // Box 05 lists News and its three newest posts (owner 2026-12-26), box 06 is About with the social links (owner 2026-12-27).
  const expectedLast = ["/about/", "/news/"];
  const headerHrefs = unique(contracts.header.hrefs).sort();
  const menuHrefs = unique(contracts.menuPrimary.hrefs).sort();
  const lastHrefs = unique(contracts.menuLast.hrefs).sort();

  assert(
    contracts.brandHref === "/",
    `Header brand href is ${JSON.stringify(contracts.brandHref)}; expected "/"`,
  );
  assert(
    contracts.brandLabel ===
      "TRƯỜNG THỊNH NỘI THẤT · QUẢNG CÁO, trang chủ",
    `Header brand label is ${JSON.stringify(contracts.brandLabel)}`,
  );
  assert(
    contracts.header.hashHrefs.length === 0,
    `Header contains hash routes: ${contracts.header.hashHrefs.join(", ")}`,
  );
  assert(
    contracts.menuPrimary.hashHrefs.length === 0,
    `Primary menu contains hash routes: ${contracts.menuPrimary.hashHrefs.join(", ")}`,
  );
  assert(
    JSON.stringify(headerHrefs) === JSON.stringify(expectedHeader),
    `Header routes are ${headerHrefs.join(", ")}; expected ${expectedHeader.join(", ")}`,
  );
  assert(
    JSON.stringify(menuHrefs) === JSON.stringify(expectedMenu),
    `Menu routes are ${menuHrefs.join(", ")}; expected ${expectedMenu.join(", ")}`,
  );
  assert(
    JSON.stringify(lastHrefs.filter((href) => !/^\/news\/./.test(href))) === JSON.stringify(expectedLast) &&
      lastHrefs.length === expectedLast.length + 3,
    `News and About routes are ${lastHrefs.join(", ")}; expected ${expectedLast.join(", ")} and three posts`,
  );
}

async function clickRouteLink(page, link, expectedPath) {
  try {
    await Promise.all([waitForPath(page, expectedPath), link.click()]);
  } catch (error) {
    const state = await page
      .evaluate(() => ({
        barbaCurrent: window.barba?.history?.current,
        barbaRunning: window.barba?.transitions?.isRunning,
        bodyClasses: document.body.className,
        currentUrl: window.location.href,
        routeVeilOpacity: Number.parseFloat(
          getComputedStyle(document.querySelector(".route-veil")).opacity,
        ),
        clickTrace: window.__ttClickTrace,
      }))
      .catch(() => ({}));
    throw new Error(
      `Route click did not reach ${canonicalPathname(expectedPath)}: ${error.message}; state=${JSON.stringify(state)}`,
    );
  }
}

async function traverseHistory(page, direction, expectedPath) {
  const pathReady = waitForPath(page, expectedPath);
  const traversal =
    direction === "back"
      ? page.goBack({ waitUntil: "domcontentloaded", timeout: 15_000 })
      : page.goForward({ waitUntil: "domcontentloaded", timeout: 15_000 });
  await Promise.all([pathReady, traversal]);
}

async function waitForMenuState(page, open) {
  await page.waitForFunction(
    (expectedOpen) => {
      const dialog = document.querySelector("#site-menu");
      const opener = document.querySelector("[data-menu-open]");
      const expectedFocus = expectedOpen
        ? dialog
        : opener;
      return (
        dialog?.open === expectedOpen &&
        document.body.classList.contains("menu-open") === expectedOpen &&
        opener?.getAttribute("aria-expanded") === String(expectedOpen) &&
        (expectedOpen
          ? expectedFocus?.contains(document.activeElement)
          : document.activeElement === expectedFocus)
      );
    },
    open,
    { timeout: 6_000 },
  );
}

async function waitForMenuVisualState(page) {
  await page.waitForFunction(
    () => {
      const dialog = document.querySelector("#site-menu");
      if (!dialog?.open || !dialog.classList.contains("is-active")) return false;
      const dividers = [...document.querySelectorAll("#site-menu .menu-group")]
        .map((group) => ({
          group,
          style: getComputedStyle(group, "::after"),
        }))
        .filter(({ style }) => style.display !== "none");
      const brand = dialog.querySelector(".menu-brand");
      const brandStyle = getComputedStyle(brand);
      const brandMatrix = new DOMMatrixReadOnly(brandStyle.transform);
      return (
        document.activeElement === dialog.querySelector("[data-menu-close]") &&
        Number.parseFloat(brandStyle.opacity) >= 0.999 &&
        Math.abs(brandMatrix.f) <= 0.5 &&
        dividers.every(({ group, style }) => {
          const targetHeight = group.getBoundingClientRect().height;
          const dividerHeight = Number.parseFloat(style.height);
          const matrix = new DOMMatrixReadOnly(style.transform);
          return (
            targetHeight > 0 &&
            Number.isFinite(dividerHeight) &&
            Math.abs(targetHeight - dividerHeight) <= 1 &&
            Math.abs(matrix.d - 1) <= 0.01
          );
        })
      );
    },
    null,
    { timeout: 6_000 },
  );
}

async function closeMenu(page) {
  await page.locator("[data-menu-close]").click();
  await waitForMenuState(page, false);
  await page.waitForFunction(
    () =>
      [...document.querySelectorAll(".menu-shutters i")].every(
        (shutter) => Math.abs(shutter.getBoundingClientRect().height) <= 0.5,
      ),
    null,
    { timeout: 1_000 },
  );
}

async function restoreHeaderForMenu(page) {
  const viewport = await page.viewportSize();
  await page.mouse.move(Math.max(1, Math.floor(viewport.width / 2)), 120);
  await page.mouse.wheel(0, -Math.max(900, viewport.height * 1.25));
  await page.waitForTimeout(120);
  const opener = page.locator("[data-menu-open]");
  await opener.focus();
  await page.waitForFunction(
    () => {
      const opener = document.querySelector("[data-menu-open]");
      const rect = opener?.getBoundingClientRect();
      return (
        document.activeElement === opener &&
        rect?.bottom > 0 &&
        rect?.top < window.innerHeight
      );
    },
    null,
    { timeout: 3_000 },
  );
}

async function openMenu(page) {
  await restoreHeaderForMenu(page);
  await page.locator("[data-menu-open]").click();
  await waitForMenuState(page, true);
  await waitForMenuVisualState(page);
}

async function gotoRoute(page, route) {
  const response = await page.goto(pageUrl(route), {
    waitUntil: "domcontentloaded",
    timeout: 20_000,
  });
  assert(response, `No navigation response for ${route}`);
  assert(
    response.status() < 400,
    `Navigation returned ${response.status()} for ${route}`,
  );
  await waitForLoadedDocument(page);
}

async function steppedScroll(page, viewport) {
  await page.mouse.move(
    Math.max(1, Math.floor(viewport.width / 2)),
    Math.max(1, Math.floor(viewport.height / 2)),
  );
  const distance = Math.max(700, Math.floor(viewport.height * 0.95));
  for (let index = 0; index < 90; index += 1) {
    const footerTop = await page.evaluate(() => {
      const footer = document.querySelector("footer");
      return footer ? footer.getBoundingClientRect().top : Infinity;
    });
    if (footerTop <= viewport.height * 0.72) break;
    await page.mouse.wheel(0, distance);
    await page.waitForTimeout(viewport.width >= 981 ? 80 : 35);
    await page.evaluate(async () => {
      // A wheel step can be taller than the gallery (instant scroll under reduced motion), so a track the page already
      // passed counts too: it is brought back into view before the sweep.
      const tracks = [...document.querySelectorAll("[data-gallery-track]")].filter(
        (track) => !track.dataset.qaLazySwept && track.getBoundingClientRect().top < innerHeight,
      );
      if (!tracks.length) return;
      const paint = () =>
        new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(resolve)),
        );
      // Sweep the track one width at a time so every lazy image (the 36-image Residential gallery) enters the load zone.
      for (const track of tracks) {
        if (track.getBoundingClientRect().bottom <= 0) {
          track.scrollIntoView({ block: "center", behavior: "instant" });
          await paint();
        }
        // The gallery loads Swiper near the viewport (detail-pages R7): wait, then slide past each image.
        for (let wait = 0; !track.swiper && wait < 120; wait += 1) await paint();
        if (track.swiper) {
          for (let index = 0; index < track.swiper.slides.length; index += 1) {
            track.swiper.slideTo(index, 0);
            await paint();
          }
          track.dataset.qaLazySwept = "swiper";
          continue;
        }
        for (let left = 0; left < track.scrollWidth; left += track.clientWidth) {
          track.scrollTo({ left, behavior: "instant" });
          await paint();
        }
        track.scrollTo({ left: track.scrollWidth, behavior: "instant" });
        track.dataset.qaLazySwept = "native";
      }
      await paint();
    });
  }
  await page.evaluate(() => {
    document.querySelectorAll("[data-gallery-track]").forEach((track) => {
      if (track.swiper) track.swiper.slideTo(track.swiper.slides.length - 1, 0);
      else track.scrollTo({ left: track.scrollWidth, behavior: "instant" });
    });
  });
}

async function settleLazyImagesAfterSteppedScroll(page) {
  const images = await page.locator('img[loading="lazy"]').elementHandles();
  for (const imageHandle of images) {
    const isVisible = await imageHandle.evaluate((image) => {
      if (!image.isConnected) return false;
      image.scrollIntoView({
        block: "center",
        inline: "center",
        behavior: "auto",
      });
      const style = getComputedStyle(image);
      return style.display !== "none" && style.visibility !== "hidden";
    });
    if (isVisible) {
      await imageHandle.evaluate(
        (image) =>
          new Promise((resolve) => {
            if (!image.isConnected) {
              resolve();
              return;
            }
            if (image.complete && image.naturalWidth > 0) {
              resolve();
              return;
            }
            const done = () => {
              image.removeEventListener("load", done);
              image.removeEventListener("error", done);
              resolve();
            };
            image.addEventListener("load", done, { once: true });
            image.addEventListener("error", done, { once: true });
            window.setTimeout(done, 1_500);
          }),
      );
    }
  }
}

async function assertPrimaryGallerySweep(page) {
  const state = await page.evaluate(() => {
    const tracks = [...document.querySelectorAll("[data-gallery-track]")];
    return {
      trackCount: tracks.length,
      unsweptTracks: tracks.filter((track) => !track.dataset.qaLazySwept).length,
      sweepModes: tracks.map((track) => track.dataset.qaLazySwept || "none"),
      swiperReady: tracks.map((track) => Boolean(track.swiper)),
      unloaded: tracks.flatMap((track, trackIndex) =>
        [...track.querySelectorAll('img[loading="lazy"]')]
          .map((image, imageIndex) => ({
            trackIndex,
            imageIndex,
            source: image.currentSrc || image.src,
            naturalWidth: image.naturalWidth,
          }))
          .filter((image) => image.naturalWidth <= 0),
      ),
    };
  });
  assert(
    state.trackCount === 0 ||
      (state.unsweptTracks === 0 && state.unloaded.length === 0),
    `Primary horizontal gallery sweep failed before recovery: ${JSON.stringify(state)}`,
  );
}

async function inspectRequiredImages(page) {
  await page
    .waitForFunction(
      () =>
        [...document.images]
          .filter((image) => {
            // Required = rendered; a LazySizes image that the virtual masonry window mounts before
            // scrolling (masonry R7, R8) becomes required when it intersects the viewport.
            const source = image.getAttribute("src") || image.dataset.src;
            if (!source || source.startsWith("data:") || !image.getClientRects().length) return false;
            if (!image.classList.contains("lazyload")) return true;
            const rect = image.getBoundingClientRect();
            return rect.bottom > 0 && rect.top < innerHeight && rect.right > 0 && rect.left < innerWidth;
          })
          .every(
            (image) =>
              image.naturalWidth > 0 &&
              (image.complete ||
                performance
                  .getEntriesByName(image.currentSrc)
                  .some((entry) => entry.responseEnd > 0)),
          ),
      null,
      { timeout: 10_000 },
    )
    .catch(() => {});

  return page.evaluate(() =>
    [...document.images]
      .filter((image) => {
        const source = image.getAttribute("src") || image.dataset.src;
        if (!source || source.startsWith("data:") || !image.getClientRects().length) return false;
        if (!image.classList.contains("lazyload")) return true;
        const rect = image.getBoundingClientRect();
        return rect.bottom > 0 && rect.top < innerHeight && rect.right > 0 && rect.left < innerWidth;
      })
      .map((image, index) => ({
        index,
        source: image.currentSrc || image.getAttribute("src") || image.dataset.src,
        complete: image.complete,
        naturalWidth: image.naturalWidth,
        responseComplete: performance
          .getEntriesByName(image.currentSrc)
          .some((entry) => entry.responseEnd > 0),
      }))
      .filter(
        (image) =>
          image.naturalWidth <= 0 ||
          (!image.complete && !image.responseComplete),
      ),
  );
}

function assertDiagnostics(diagnostics) {
  const issues = [
    ...unique(diagnostics.consoleErrors).map(
      (message) => `console.error: ${message}`,
    ),
    ...unique(diagnostics.pageErrors).map((message) => `pageerror: ${message}`),
    ...unique(diagnostics.requestFailures).map(
      (message) => `requestfailed: ${message}`,
    ),
    ...unique(diagnostics.badResponses).map(
      (message) => `bad response: ${message}`,
    ),
  ];
  assert(issues.length === 0, issues.join("\n"));
}

async function smokePage(page, route, viewport) {
  const diagnostics = monitorPage(page);
  await gotoRoute(page, route);

  const initialOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  await steppedScroll(page, viewport);
  await assertPrimaryGallerySweep(page);
  await settleLazyImagesAfterSteppedScroll(page);
  const finalOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  const brokenImages = await inspectRequiredImages(page);
  const themeColor = await page
    .locator('meta[name="theme-color"]')
    .getAttribute("content");
  const bootState = await page.evaluate(() => ({
    fallbackActive: document.documentElement.classList.contains("motion-fallback"),
    bootClaimed: window.__ttMotionBoot?.claimed,
    bootFallback: window.__ttMotionBoot?.fallback,
    runtimeHealthy: window.__ttMotionRuntimeHealthy,
  }));

  const issues = [];
  if (themeColor?.toLowerCase() !== "#ffffff") {
    issues.push(`theme color is not white: ${themeColor}`);
  }
  if (initialOverflow > 1) {
    issues.push(`horizontal overflow before scroll: ${initialOverflow}px`);
  }
  if (finalOverflow > 1) {
    issues.push(`horizontal overflow after scroll: ${finalOverflow}px`);
  }
  if (brokenImages.length) {
    issues.push(`images not loaded: ${JSON.stringify(brokenImages)}`);
  }
  if (
    bootState.fallbackActive ||
    bootState.bootFallback ||
    bootState.bootClaimed !== true ||
    bootState.runtimeHealthy !== true
  ) {
    issues.push(`normal path triggered fail-open: ${JSON.stringify(bootState)}`);
  }
  assert(issues.length === 0, issues.join("\n"));
  assertDiagnostics(diagnostics);
}

async function runPageCase(
  name,
  {
    route,
    viewport,
    reducedMotion = "no-preference",
    javaScriptEnabled = true,
    hasTouch = false,
    isMobile = false,
    deviceScaleFactor = 1,
  },
  testBody,
) {
  if (process.env.TT_E2E_P13_NAVBAR_ONLY === "1"
    && process.env.TT_E2E_P13_CASE
    && !name.includes(process.env.TT_E2E_P13_CASE)) return;
  const caseStartedAt = Date.now();
  const context = await browser.newContext({
    viewport,
    locale: "vi-VN",
    colorScheme: "light",
    reducedMotion,
    javaScriptEnabled,
    hasTouch,
    isMobile,
    deviceScaleFactor,
  });
  const page = await context.newPage();
  let failureScreenshot;

  try {
    await testBody(page);
    results.push({
      name,
      route,
      viewport: `${viewport.width}x${viewport.height}`,
      reducedMotion,
      status: "passed",
      durationMs: Date.now() - caseStartedAt,
    });
    console.log(`PASS ${name}`);
  } catch (error) {
    const screenshotName = `${safeFileName(name)}.png`;
    const screenshotPath = path.join(FAILURE_DIR, screenshotName);
    try {
      await page.screenshot({ path: screenshotPath, fullPage: false });
      failureScreenshot = path
        .relative(__dirname, screenshotPath)
        .replaceAll("\\", "/");
    } catch {}
    results.push({
      name,
      route,
      viewport: `${viewport.width}x${viewport.height}`,
      reducedMotion,
      status: "failed",
      durationMs: Date.now() - caseStartedAt,
      error: error instanceof Error ? error.message : String(error),
      ...(failureScreenshot ? { screenshot: failureScreenshot } : {}),
    });
    // Include the call line in this file to know which waitForFunction timed out when reading the CI log.
    const at = error?.stack?.split("\n").find((line) => line.includes("site.e2e.cjs"))?.trim() ?? "";
    console.error(`FAIL ${name}\n${error instanceof Error ? error.message : error}\n${at}`);
  } finally {
    await context.close();
  }
}

async function runSmokeMatrix() {
  for (const viewport of VIEWPORTS) {
    for (const route of ROUTES) {
      const name = `smoke ${routeSlug(route)} ${viewport.width}x${viewport.height}`;
      await runPageCase(name, { route, viewport }, (page) =>
        smokePage(page, route, viewport),
      );
    }
  }
}

async function runPortalAlignmentChecks() {
  // The three-tier portal is the home field portal (page-home R5); every portal without a link is a commitment card
  // (owner 2026-11-22), on the home page and on the sub-pages.
  for (const [label, path] of [["root", ""], ["residential", "residential/"], ["commercial", "commercial/"]]) {
  for (const locale of ["vi", "en"]) {
    for (const width of [320, 390, 430, 750, 751, 960, 961, 1024, 1200, 1201, 1329, 1440, 1569, 1920]) {
      if (path && ![320, 390, 961, 1440, 1920].includes(width)) continue;
      const viewport = { width, height: 900 };
      const route = `${locale === "en" ? "/en" : ""}/${path}`;
      await runPageCase(
        `${label} portal hierarchy and title anchor ${locale} ${width}x900`,
        { route, viewport },
        async (page) => {
          const diagnostics = monitorPage(page);
          await gotoRoute(page, route);
          const state = await page.evaluate(() => ({
            cards: [...document.querySelectorAll("#dich-vu .service-portal")].map(
              (card) => {
                const cardRect = card.getBoundingClientRect();
                const upper = card.querySelector(".portal-title__quiet");
                const title = card.querySelector(".portal-title__strong");
                const lower = card.querySelector(".portal-subtitle");
                const titleRect = title.getBoundingClientRect();
                const lowerRect = lower.getBoundingClientRect();
                const titleStyle = getComputedStyle(title);
                const lowerStyle = getComputedStyle(lower);
                // Portal without a kicker (Commercial type, owner 2026-10-27): drop the kicker measurements.
                const upperRect = upper?.getBoundingClientRect();
                const upperStyle = upper && getComputedStyle(upper);
                const kicker = upper
                  ? {
                      upperFontSize: Number.parseFloat(upperStyle.fontSize),
                      upperWeight: upperStyle.fontWeight,
                      upperOverflow: upper.scrollWidth - upper.clientWidth,
                      upperWhiteSpace: upperStyle.whiteSpace,
                      upperWithin: upperRect.left >= cardRect.left + 8 && upperRect.right <= cardRect.right - 8,
                      upperGap: titleRect.top - upperRect.bottom,
                    }
                  : {};
                return {
                  ...kicker,
                  hasKicker: Boolean(upper),
                  cardCenter: cardRect.top + cardRect.height / 2,
                  relativeTitleCenter:
                    titleRect.top + titleRect.height / 2 - cardRect.top,
                  titleCenter: titleRect.top + titleRect.height / 2,
                  titleFontSize: Number.parseFloat(titleStyle.fontSize),
                  titleWeight: titleStyle.fontWeight,
                  lowerFontSize: Number.parseFloat(lowerStyle.fontSize),
                  lowerWeight: lowerStyle.fontWeight,
                  titleOverflow: title.scrollWidth - title.clientWidth,
                  lowerOverflow: lower.scrollWidth - lower.clientWidth,
                  titleWhiteSpace: titleStyle.whiteSpace,
                  lowerWhiteSpace: lowerStyle.whiteSpace,
                  titleWithin: titleRect.left >= cardRect.left + 8 && titleRect.right <= cardRect.right - 8,
                  lowerWithin: lowerRect.left >= cardRect.left + 8 && lowerRect.right <= cardRect.right - 8,
                  lowerGap: lowerRect.top - titleRect.bottom,
                };
              },
            ),
            capabilityCards: [
              ...document.querySelectorAll(".service-portal:not([href])"),
            ].map((card) => {
              const cardRect = card.getBoundingClientRect();
              const copy = card.querySelector(".commitment-copy");
              if (!copy) return { commitment: false, html: card.outerHTML.slice(0, 120) };
              const copyRect = copy.getBoundingClientRect();
              const lines = [...card.querySelectorAll(".commitment-lead .portal-line")];
              const lineWidth = Math.max(...lines.map((line) => {
                const range = document.createRange();
                range.selectNodeContents(line);
                return range.getBoundingClientRect().width;
              }));
              const copyStyle = getComputedStyle(copy);
              return {
                commitment: true,
                group: [...document.querySelectorAll(".service-portals")].indexOf(card.parentElement),
                title: card.querySelector(".commitment-title")?.textContent.replace(/\s+/g, " ").trim(),
                leadLines: lines.length,
                hasBody: Boolean(card.querySelector(".commitment-body .portal-subtitle")?.textContent.trim()),
                leadFits: lineWidth <= cardRect.width - Number.parseFloat(copyStyle.paddingLeft) - Number.parseFloat(copyStyle.paddingRight) + 0.5,
                bottomAnchored: Math.abs(cardRect.bottom - copyRect.bottom) <= 1 && copyStyle.textAlign === "left",
                textShadow: copyStyle.textShadow !== "none",
                titleOffset: card.querySelector(".commitment-title").getBoundingClientRect().top - cardRect.top,
              };
            }),
            advertisingImage: (() => {
              const image = document.querySelector(
                "#dich-vu .service-portal:nth-child(3) img",
              );
              return image
                  ? {
                    // Original fallback src; currentSrc is the responsive AVIF/WebP variant.
                    src: new URL(image.getAttribute("src"), location.href).pathname,
                    declaredWidth: Number(image.getAttribute("width")),
                    declaredHeight: Number(image.getAttribute("height")),
                  }
                : null;
            })(),
            horizontalOverflow:
              document.documentElement.scrollWidth -
              document.documentElement.clientWidth,
          }));
          const zoomed = await page.evaluate(() => {
            document.documentElement.style.fontSize = "200%";
            const read = (selector) => [...document.querySelectorAll(selector)].map((element) => ({
              fontSize: Number.parseFloat(getComputedStyle(element).fontSize),
              overflow: element.scrollWidth - element.clientWidth,
              whiteSpace: getComputedStyle(element).whiteSpace,
              within: (() => {
                const card = element.closest(".service-portal");
                const cardRect = card.getBoundingClientRect();
                const rect = element.getBoundingClientRect();
                return rect.left >= cardRect.left + 8 && rect.right <= cardRect.right - 8;
              })(),
            }));
            const roles = {
              serviceTitles: read("#dich-vu .portal-title__strong"),
              serviceKickers: read("#dich-vu .portal-title__quiet"),
              serviceSubtitles: read("#dich-vu .portal-subtitle"),
            };
            return roles;
          });
          for (const [role, samples] of Object.entries(zoomed)) {
            if (path) continue;
            assert(
              samples.length === 3 && samples.every(({ overflow, whiteSpace, within }) => overflow <= 0.5 && whiteSpace === "nowrap" && within),
              `Portal ${role} clips or wraps at 200% text zoom for ${locale} ${width}px: ${JSON.stringify(samples)}`,
            );
            const sizes = samples.map(({ fontSize }) => fontSize);
            assert(
              Math.max(...sizes) - Math.min(...sizes) <= 0.01,
              `Portal ${role} peer sizes differ at ${locale} ${width}px: ${sizes.join(", ")}`,
            );
          }
          assert(
            state.cards.every((card) => card.titleOverflow <= 0.5 && card.lowerOverflow <= 0.5
              && card.titleWhiteSpace === "nowrap" && card.lowerWhiteSpace === "nowrap"
              && card.titleWithin && card.lowerWithin
              && (!card.hasKicker || (card.upperOverflow <= 0.5 && card.upperWhiteSpace === "nowrap" && card.upperWithin))),
            `Service portal text clips or wraps at ${locale} ${width}px: ${JSON.stringify(state.cards)}`,
          );
          assert(
            state.capabilityCards.every((card) => card.commitment),
            `Portal without a link must be a commitment card at ${route}: ${JSON.stringify(state.capabilityCards.filter((card) => !card.commitment))}`,
          );
          assert(
            state.capabilityCards.every((card) => card.leadLines === 2 && card.leadFits && card.hasBody && card.bottomAnchored && card.textShadow),
            `Commitment card text drifted at ${locale} ${width}px: ${JSON.stringify(state.capabilityCards)}`,
          );
          if (path) {
            // Sub-pages: residential types and items, commercial types; titles level within each row.
            const expected = { "residential/": 6, "commercial/": 3 }[path];
            assert(state.capabilityCards.length === expected, `Expected ${expected} commitment cards at ${route}, found ${state.capabilityCards.length}`);
            if (width >= 579) {
              for (const group of new Set(state.capabilityCards.map((card) => card.group))) {
                const offsets = state.capabilityCards.filter((card) => card.group === group).map((card) => card.titleOffset);
                assert(Math.max(...offsets) - Math.min(...offsets) <= 1, `Commitment titles not level at ${route} ${width}px: ${offsets.join(", ")}`);
              }
            }
            assert(state.horizontalOverflow <= 0, `Portals introduced ${state.horizontalOverflow}px horizontal overflow at ${route}`);
            assertDiagnostics(diagnostics);
            return;
          }
          assert(state.cards.length === 3, `Expected 3 portals, found ${state.cards.length}`);
          assert(
            new Set(state.cards.map(({ hasKicker }) => hasKicker)).size === 1,
            `Portal kicker must be all or none in a group at ${route}: ${JSON.stringify(state.cards)}`,
          );
          assert(
            state.capabilityCards.map((card) => card.title).join("|") ===
              (locale === "vi" ? "Tư vấn|Sản xuất|Chất lượng|Hậu mãi" : "Consultation|Production|Quality|Aftercare"),
            `Commitment portal titles drifted at ${locale}: ${state.capabilityCards.map((card) => card.title)}`,
          );
          assert(state.capabilityCards.length === 4, `Expected 4 commitment cards at ${locale}`);
          if (width >= 579) {
            const offsets = state.capabilityCards.map((card) => card.titleOffset);
            assert(Math.max(...offsets) - Math.min(...offsets) <= 1, `Commitment titles not level at ${locale} ${width}px: ${offsets.join(", ")}`);
          }
          assert(
            state.advertisingImage?.src ===
              "/assets/content/projects/san-pham-bang-hieu-chu-noi.webp" &&
              state.advertisingImage.declaredWidth === 2304 &&
              state.advertisingImage.declaredHeight === 3072,
            `Advertising portal image contract drifted at ${locale} ${width}px: ${JSON.stringify(state.advertisingImage)}`,
          );
          assert(
            state.cards.every(
              (card) =>
                card.titleWeight === "500" &&
                card.titleFontSize > card.lowerFontSize &&
                (card.hasKicker
                  ? card.titleFontSize > card.upperFontSize &&
                    card.upperFontSize >= card.lowerFontSize &&
                    card.upperWeight === card.lowerWeight &&
                    Math.abs(card.upperGap - 13.6) <= 0.25 &&
                    card.lowerGap > card.upperGap + 2
                  : card.lowerGap > 15.6) &&
                Math.abs(card.titleCenter - card.cardCenter) <= 1,
            ),
            `Portal hierarchy drifted at ${locale} ${width}px: ${JSON.stringify(state.cards)}`,
          );
          for (const role of ["titleFontSize", "upperFontSize", "lowerFontSize"]) {
            if (role === "upperFontSize" && !state.cards[0].hasKicker) continue;
            const sizes = state.cards.map((card) => card[role]);
            assert(
              Math.max(...sizes) - Math.min(...sizes) <= 0.01,
              `Service portal ${role} peer sizes differ at ${locale} ${width}px: ${sizes.join(", ")}`,
            );
          }
          const relativeCenters = state.cards.map(
            ({ relativeTitleCenter }) => relativeTitleCenter,
          );
          assert(
            Math.max(...relativeCenters) - Math.min(...relativeCenters) <= 1,
            `Portal relative title Y differs at ${locale} ${width}px: ${relativeCenters.join(", ")}`,
          );
          if (width >= 1024) {
            const titleCenters = state.cards.map(({ titleCenter }) => titleCenter);
            assert(
              Math.max(...titleCenters) - Math.min(...titleCenters) <= 1,
              `Desktop portal absolute title Y differs at ${locale} ${width}px: ${titleCenters.join(", ")}`,
            );
          }
          assert(
            state.horizontalOverflow <= 0,
            `Portal hierarchy introduced ${state.horizontalOverflow}px horizontal overflow`,
          );
          assertDiagnostics(diagnostics);
        },
      );
    }
  }
  }
}

async function runDirectHeaderRouteChecks() {
  const viewport = { width: 1440, height: 900 };
  const routePairs = [
    ["/", "/residential/"],
    ["/residential/", "/commercial/"],
    ["/commercial/", "/advertising-products/"],
    ["/advertising-products/", "/residential/"],
    ["/about/", "/residential/"],
  ];

  for (const [source, destination] of routePairs) {
    await runPageCase(
      `header route ${routeSlug(source)} to ${routeSlug(destination)}`,
      { route: source, viewport },
      async (page) => {
        const diagnostics = monitorPage(page);
        await gotoRoute(page, source);
        await assertDirectRouteContracts(page);
        const link = await findRouteLink(
          page,
          "[data-site-header]",
          destination,
        );
        await clickRouteLink(page, link, destination);
        assertDiagnostics(diagnostics);
      },
    );
  }
}

async function runHeaderParityChecks() {
  // px, type, colour, class and timing lines are owner baselines: they assert only in the soft gate. Runtime errors, sideways
  // overflow, a hidden laptop navbar, overlapping controls and the main header interactions are hard.
  const { SOFT } = await import("./harness.mjs");
  for (const viewport of HEADER_VIEWPORTS) {
    await runPageCase(
      `header geometry ${viewport.width}`,
      { route: "/", viewport },
      async (page) => {
        const diagnostics = monitorPage(page);
        await gotoRoute(page, "/");
        await page.waitForTimeout(2_600);
        const expanded = await page.evaluate(() => {
          const rect = (element) => {
            const value = element.getBoundingClientRect();
            return {
              bottom: value.bottom,
              height: value.height,
              left: value.left,
              right: value.right,
              top: value.top,
              width: value.width,
            };
          };
          const header = document.querySelector("[data-site-header]");
          const nav = header.querySelector("#header-menu-items");
          const navList = nav.querySelector("ul");
          const links = [...nav.querySelectorAll("a")];
          const headerStyle = getComputedStyle(header);
          const navStyle = getComputedStyle(nav);
          const listStyle = getComputedStyle(navList);
          return {
            clientWidth: document.documentElement.clientWidth,
            header: rect(header),
            padding: [
              headerStyle.paddingTop,
              headerStyle.paddingRight,
              headerStyle.paddingBottom,
              headerStyle.paddingLeft,
            ].map(Number.parseFloat),
            border: Number.parseFloat(headerStyle.borderBottomWidth),
            tracks: headerStyle.gridTemplateColumns
              .split(" ")
              .map(Number.parseFloat),
            rowTracks: headerStyle.gridTemplateRows
              .split(" ")
              .map(Number.parseFloat),
            gap: Number.parseFloat(headerStyle.columnGap),
            navDisplay: listStyle.display,
            navRows: listStyle.gridTemplateRows.split(" ").length,
            navFont: Number.parseFloat(navStyle.fontSize),
            navLine: Number.parseFloat(navStyle.lineHeight),
            labels: links.map((link) => link.textContent.trim()),
            brand: rect(header.querySelector("#header-logo")),
            lockup: rect(header.querySelector(".brand-lockup")),
            lockupPathCount: header.querySelectorAll(".brand-lockup__mark path").length,
            lockupHasUse: Boolean(header.querySelector(".brand-lockup use")),
            nav: rect(nav),
            navHidden: !nav.checkVisibility({ visibilityProperty: true }),
            navList: rect(navList),
            navListLeft: Number.parseFloat(listStyle.left),
            navListMargin: [listStyle.marginTop, listStyle.marginBottom].map(
              Number.parseFloat,
            ),
            navLinks: links.map((link) => {
              const linkStyle = getComputedStyle(link);
              return {
                ...rect(link),
                fontFamily: linkStyle.fontFamily,
                fontSize: linkStyle.fontSize,
                fontWeight: linkStyle.fontWeight,
                letterSpacing: linkStyle.letterSpacing,
                lineHeight: linkStyle.lineHeight,
              };
            }),
            firstLink: rect(links[0]),
            lastLink: rect(links.at(-1)),
            menu: rect(header.querySelector("#header-menu-toggle")),
            menuSvg: rect(header.querySelector("#header-toggle-svg")),
            stroke: Number.parseFloat(
              getComputedStyle(header.querySelector(".menu-button line")).strokeWidth,
            ),
            overflow:
              document.documentElement.scrollWidth -
              document.documentElement.clientWidth,
          };
        });
        const desktop = viewport.width > 1200;
        const mobile = viewport.width <= 750;
        const expectedPadding = desktop
          ? [35, 35, 0, 35]
          : mobile
            ? // Top 20px like the 20px side (owner 2026-12-13, #1430); sides 20px from 340px, 15px below (owner 2026-11-30).
              (viewport.width < 340 ? [20, 15, 0, 15] : [20, 20, 0, 20])
            : [25, 25, 0, 25];
        const expectedBrandTrack = expectedBrandHeaderTrackWidth(viewport.width);
        const expectedHeaderRow = desktop
          ? 67.515625
          : mobile
            ? 57.59375
            : 60.390625;
        if (SOFT) assert(
          Math.abs(expanded.header.width - expanded.clientWidth) <= 1 &&
            Math.abs(expanded.tracks[0] - expectedBrandTrack) <= 1 &&
            Math.abs(expanded.tracks.at(-1) - 65) <= 1 &&
            expanded.rowTracks.length === 1 &&
            Math.abs(expanded.rowTracks[0] - expectedHeaderRow) <= 0.01 &&
            Math.abs(
              expanded.header.height -
                (expectedHeaderRow + expectedPadding[0] + expectedPadding[2]),
            ) <= 0.02 &&
            Math.abs(expanded.gap - (desktop ? 70 : mobile ? 15 : 25)) <= 1 &&
            Math.abs(expanded.border) <= 0.1 &&
            expanded.padding.every(
              (value, index) => Math.abs(value - expectedPadding[index]) <= 1,
            ),
          `Expanded header geometry drifted at ${viewport.width}: ${JSON.stringify(expanded)}`,
        );
        if (SOFT) assert(
          expanded.navDisplay === (mobile ? "none" : "grid") &&
            // R2: when the nav would wrap it is hidden, so the header keeps one row.
            (mobile || expanded.navRows === 1) &&
            Math.abs(expanded.navFont - 16) <= 0.1 &&
            Math.abs(expanded.navLine - 22.4) <= 0.2 &&
            JSON.stringify(expanded.labels) ===
              JSON.stringify([
                "Không gian Nhà ở",
                "Không gian Kinh doanh",
                "Công trình",
                "Sản phẩm Quảng cáo",
              ]) &&
            expanded.lockupPathCount === 4 &&
            !expanded.lockupHasUse,
          `Header navigation contract drifted at ${viewport.width}: ${JSON.stringify(expanded)}`,
        );
        const rhythm = {
          751: { header: 85.391, nav: 60.391 },
          960: { header: 85.391, nav: 60.391 },
          1201: { header: 102.516, nav: 60.391 },
          1440: { header: 102.516, nav: 60.391 },
        }[viewport.width];
        if (SOFT && rhythm) {
          assert(
            Math.abs(expanded.header.height - rhythm.header) <= 0.25 &&
              Math.abs(expanded.nav.height - rhythm.nav) <= 1 &&
              expanded.navListMargin.every((value) => Math.abs(value - 16) <= 0.1) &&
              Math.abs(
                expanded.navListLeft -
                  // Offset left -10% only above 1400px; up to 1400 the nav is centered so the 4 VI labels are not hidden.
                  (viewport.width > 1400 ? expanded.nav.width * -0.1 : 0),
              ) <= 1,
            `Header vertical or x rhythm drifted at ${viewport.width}: ${JSON.stringify(expanded)}`,
          );
        }
        // Laptops 1280/1366 must show all 4 navbar items (previously hidden from 1201 to ~1340px).
        assert(
          viewport.width <= 1200 || !expanded.navHidden,
          `Navbar is hidden at ${viewport.width}`,
        );
        const expectedBrandWidth = expectedBrandHeaderWidth(viewport.width);
        const expectedBrandHeight = expectedBrandHeaderHeight(viewport.width);
        // The logo hugs the top edge of the padding area: phone top 20px (#1430), sides 20px from 340px, 15px below (owner 2026-11-30).
        const expectedBrandX = desktop ? 35 : mobile ? (viewport.width < 340 ? 15 : 20) : 25;
        const expectedBrandY = desktop ? 35 : mobile ? expectedPadding[0] : 25;
        // When the nav is hidden by R2 (is-space-hidden), only the logo and the menu button remain.
        const navShown = !mobile && !expanded.navHidden;
        const brandClearance = navShown
          ? expanded.firstLink.left - expanded.brand.right
          : expanded.menuSvg.left - expanded.brand.right;
        const menuClearance = navShown
          ? expanded.menuSvg.left - expanded.lastLink.right
          : Infinity;
        if (SOFT) assert(
          Math.abs(expanded.brand.left - expectedBrandX) <= 0.1 &&
            Math.abs(expanded.brand.top - expectedBrandY) <= 0.1 &&
            Math.abs(expanded.brand.width - expectedBrandWidth) <= 0.1 &&
            Math.abs(expanded.brand.height - expectedBrandHeight) <= 0.1 &&
            Math.abs(expanded.lockup.width - expectedBrandWidth) <= 0.1 &&
            Math.abs(expanded.lockup.height - expectedBrandHeight) <= 0.1 &&
            Math.abs(expanded.menuSvg.width - 35) <= 0.1 &&
            Math.abs(expanded.menuSvg.height - 19) <= 0.1 &&
            Math.abs(expanded.stroke - 3) <= 0.1 &&
            brandClearance >= 10 &&
            menuClearance >= 24 &&
            expanded.overflow <= 1,
          `Header controls overlap or overflow at ${viewport.width}: ${JSON.stringify(expanded)}`,
        );
        assert(
          brandClearance > 0 && menuClearance > 0 && expanded.overflow <= 1,
          `Header controls overlap or the page scrolls sideways at ${viewport.width}: ${JSON.stringify({ brandClearance, menuClearance, overflow: expanded.overflow })}`,
        );

        await page.mouse.move(viewport.width / 2, viewport.height - 80);
        await wheelUntilCollapsed(page);
        await page.waitForTimeout(1_500);
        const collapsed = await page.evaluate(() => {
          const header = document.querySelector("[data-site-header]");
          const style = getComputedStyle(header);
          const lockup = header
            .querySelector(".brand-lockup")
            .getBoundingClientRect();
          const navLinks = [
            ...header.querySelectorAll("#header-menu-items > ul > li > a"),
          ].map((link) => {
            const rect = link.getBoundingClientRect();
            const linkStyle = getComputedStyle(link);
            return {
              left: rect.left,
              width: rect.width,
              fontFamily: linkStyle.fontFamily,
              fontSize: linkStyle.fontSize,
              fontWeight: linkStyle.fontWeight,
              letterSpacing: linkStyle.letterSpacing,
              lineHeight: linkStyle.lineHeight,
            };
          });
          return {
            classes: header.className,
            height: header.getBoundingClientRect().height,
            lockup: [lockup.width, lockup.height],
            navLinks,
            padding: [
              style.paddingTop,
              style.paddingRight,
              style.paddingBottom,
              style.paddingLeft,
            ].map(Number.parseFloat),
            // The header background is drawn on ::before so it shrinks in the same FLIP beat (owner 2026-11-09).
            background: getComputedStyle(header, "::before").backgroundColor,
            border: Number.parseFloat(style.borderBottomWidth),
            overflow:
              document.documentElement.scrollWidth -
              document.documentElement.clientWidth,
          };
        });
        const collapsedSide = desktop ? 35 : mobile ? (viewport.width < 340 ? 15 : 20) : 25;
        const collapsedPad = mobile ? 20 : 10;
        const collapsedHeaderHeight = mobile
          ? 90.640625
          : 81.390625;
        if (SOFT) assert(
          collapsed.classes.includes("is-collapsed") &&
            Math.abs(collapsed.height - collapsedHeaderHeight) <= 0.02 &&
            Math.abs(collapsed.lockup[0] - expectedBrandHeaderWidth(viewport.width, true)) <= 0.1 &&
            Math.abs(collapsed.lockup[1] - 49.641) <= 0.1 &&
            collapsed.padding.every(
              (value, index) =>
                // --header-collapsed-pad: 20px on phones (#1430), 10px above.
                Math.abs(value - ([collapsedPad, collapsedSide, collapsedPad, collapsedSide][index])) <=
                1,
            ) &&
            collapsed.background === "rgb(255, 255, 255)" &&
            Math.abs(collapsed.border - 1) <= 0.1 &&
            collapsed.overflow <= 1,
          `Collapsed header geometry drifted at ${viewport.width}: ${JSON.stringify(collapsed)}`,
        );
        // Collapse read from the logo shrinking, not a class: the phone header itself grows when it collapses.
        assert(
          collapsed.lockup[1] < expanded.lockup.height && collapsed.overflow <= 1,
          `Header did not collapse on scroll or the page scrolls sideways at ${viewport.width}: ${JSON.stringify({ expanded: expanded.lockup, collapsed })}`,
        );
        if (SOFT && !mobile) {
          assert(
            collapsed.navLinks.length === expanded.navLinks.length &&
              collapsed.navLinks.every((link, index) => {
                const before = expanded.navLinks[index];
                return (
                  Math.abs(link.left - before.left) <= 1 &&
                  Math.abs(link.width - before.width) <= 1 &&
                  link.fontFamily === before.fontFamily &&
                  link.fontSize === before.fontSize &&
                  link.fontWeight === before.fontWeight &&
                  link.letterSpacing === before.letterSpacing &&
                  link.lineHeight === before.lineHeight
                );
              }),
            `Header links shifted or changed typography between expanded and sticky states at ${viewport.width}: ${JSON.stringify({ expanded: expanded.navLinks, collapsed: collapsed.navLinks })}`,
          );
        }
        assertDiagnostics(diagnostics);
      },
    );
  }

  await runPageCase(
    "header direct intro and soft-navigation persistence",
    { route: "/", viewport: { width: 1440, height: 900 } },
    async (page) => {
      // The header intro runs on WAAPI (motion.js createHeaderIntro): record every animate() call on the logo, nav items and
      // menu button to check the initial state, delay and duration like the old GSAP timeline (motion.md).
      await page.addInitScript(() => {
        window.__ttHeaderIntroAnimations = [];
        const animate = Element.prototype.animate;
        Element.prototype.animate = function (keyframes, options) {
          const index = [...(document.querySelectorAll("#header-menu-items > ul > li") || [])].indexOf(this);
          const target = this.id === "header-logo" ? "logo"
            : this.id === "header-toggle-svg" ? "toggle"
              : index >= 0 ? `nav-${index}` : null;
          if (target) {
            window.__ttHeaderIntroAnimations.push({
              target,
              from: keyframes?.[0]?.transform,
              delay: options?.delay ?? 0,
              duration: options?.duration,
              easing: options?.easing,
            });
          }
          return animate.call(this, keyframes, options);
        };
      });
      const diagnostics = monitorPage(page);
      await gotoRoute(page, "/");
      await page.waitForTimeout(3_300);
      const intro = await page.evaluate(() => ({
        final: {
          logo: new DOMMatrixReadOnly(
            getComputedStyle(document.querySelector("#header-logo")).transform,
          ).a,
          nav: [...document.querySelectorAll("#header-menu-items > ul > li")].map(
            (element) =>
              new DOMMatrixReadOnly(getComputedStyle(element).transform).m42,
          ),
          toggle: new DOMMatrixReadOnly(
            getComputedStyle(document.querySelector("#header-toggle-svg")).transform,
          ).a,
        },
        animations: window.__ttHeaderIntroAnimations || [],
      }));
      const byTarget = (target) => intro.animations.find((entry) => entry.target === target);
      const logo = byTarget("logo");
      const nav = [0, 1, 2].map((index) => byTarget(`nav-${index}`));
      const toggle = byTarget("toggle");
      if (SOFT) assert(
        logo?.from === "scale(0)" && nav.every((entry) => entry?.from === "translateY(-150px)") && toggle?.from === "scaleX(0)",
        `Direct header intro never exposed its audited start state: ${JSON.stringify(intro.animations)}`,
      );
      // Intro: logo 1.5s, nav at 0.3s spaced 0.1s apart, hamburger at 1.5s for 1s, same power4.out curve (motion.md).
      if (SOFT) assert(
        logo.delay === 0 && logo.duration === 1_500 &&
          nav.every((entry, index) => entry.delay === 300 + index * 100 && entry.duration === 1_500) &&
          toggle.delay === 1_500 && toggle.duration === 1_000 &&
          [logo, ...nav, toggle].every((entry) => /^linear\(/.test(entry.easing)) &&
          intro.final.logo >= 0.999 &&
          intro.final.nav.every((value) => Math.abs(value) <= 0.1) &&
          intro.final.toggle >= 0.999,
        `Direct header intro timing drifted: ${JSON.stringify(intro)}`,
      );

      const header = await page.locator("[data-site-header]").elementHandle();
      await page.evaluate(() => {
        window.__ttSoftHeaderFrames = [];
        const startedAt = performance.now();
        const matrix = (element) =>
          new DOMMatrixReadOnly(getComputedStyle(element).transform);
        const sample = () => {
          const logo = document.querySelector("#header-logo");
          const items = [...document.querySelectorAll("#header-menu-items > ul > li")];
          const toggle = document.querySelector("#header-toggle-svg");
          window.__ttSoftHeaderFrames.push({
            logo: matrix(logo).a,
            nav: items.map((item) => matrix(item).m42),
            toggle: matrix(toggle).a,
          });
          if (performance.now() - startedAt < 2_400) requestAnimationFrame(sample);
        };
        requestAnimationFrame(sample);
      });
      const link = await findRouteLink(
        page,
        "[data-site-header]",
        "/residential/",
      );
      await clickRouteLink(page, link, "/residential/");
      await page.waitForTimeout(500);
      assert(
        await header.evaluate(
          (element) => element === document.querySelector("[data-site-header]"),
        ),
        "Soft navigation replaced the persistent header",
      );
      const softFrames = await page.evaluate(() => window.__ttSoftHeaderFrames || []);
      if (SOFT) assert(
        softFrames.length > 0 &&
          softFrames.every(
            (frame) =>
              Math.abs(frame.logo - 1) <= 0.001 &&
              frame.nav.every((value) => Math.abs(value) <= 0.1) &&
              Math.abs(frame.toggle - 1) <= 0.001,
          ),
        "Header intro replayed during soft navigation",
      );
      assertDiagnostics(diagnostics);
    },
  );

  await runPageCase(
    "header synchronized tone tween",
    { route: "/", viewport: { width: 768, height: 900 } },
    async (page) => {
      const diagnostics = monitorPage(page);
      await gotoRoute(page, "/");
      await page.waitForTimeout(2_600);
      const trace = await page.evaluate(async () => {
        document.documentElement.style.scrollBehavior = "auto";
        const header = document.querySelector("[data-site-header]");
        const read = () => [
          getComputedStyle(header.querySelector(".brand-lockup")).fill,
          getComputedStyle(header.querySelector("#header-logo")).color,
          getComputedStyle(header.querySelector(".desktop-nav a")).color,
          getComputedStyle(header.querySelector(".menu-button line")).stroke,
        ];
        const frames = [];
        const startedAt = performance.now();
        scrollTo(0, 101);
        await new Promise((resolve) => {
          const sample = () => {
            frames.push({ time: performance.now() - startedAt, values: read() });
            if (performance.now() - startedAt < 1_000) requestAnimationFrame(sample);
            else resolve();
          };
          requestAnimationFrame(sample);
        });
        return frames;
      });
      const changed = trace[0].values.map((_, index) =>
        trace.findIndex(
          (frame) => frame.values[index] !== "rgb(255, 255, 255)",
        ),
      );
      const firstChanged = Math.min(...changed);
      const settled = trace.findIndex(
        (frame) =>
          frame.values.every((value) => value === "rgb(47, 47, 47)"),
      );
      // The real lockup, text, nav and hamburger keep the page-top color under the reel, whose copy shows the new one behind the edge, and all
      // take it in the frame the reel ends, 0.24s to 0.45s (owner 2026-12-24).
      if (SOFT) assert(
        firstChanged >= 0 &&
          Math.max(...changed) === firstChanged &&
          settled === firstChanged &&
          trace[firstChanged].time >= 200,
        `Header tone tween drifted: ${JSON.stringify({ changed, settled, at: trace[firstChanged]?.time })}`,
      );
      assertDiagnostics(diagnostics);
    },
  );

  await runPageCase(
    "header scroll direction pointer and interaction motion",
    // 961 to 980px: native scroll (Locomotive from 981px). The four-item navbar (#708) only shows from about 1040px, so the
    // hover and active-link part switches the viewport to 1100px.
    { route: "/residential/", viewport: { width: 970, height: 900 } },
    async (page) => {
      const diagnostics = monitorPage(page);
      await gotoRoute(page, "/residential/");
      await page.waitForTimeout(2_600);
      await page.evaluate(() => {
        document.documentElement.style.scrollBehavior = "auto";
        scrollTo(0, 4);
      });
      await page.waitForTimeout(80);
      if (SOFT) assert(
        !(await page.locator("[data-site-header]").evaluate((element) =>
          element.classList.contains("is-collapsed"),
        )),
        "Header collapsed before the page moved",
      );
      await page.evaluate(() => scrollTo(0, 5));
      await page.waitForTimeout(80);
      if (SOFT) assert(
        await page.locator("[data-site-header]").evaluate((element) =>
          element.classList.contains("is-collapsed"),
        ),
        "Header over the hero picture did not collapse as soon as the page moved",
      );
      await page.evaluate(() => scrollTo(0, 0));
      await page.mouse.move(100, 700);
      // Past the hero picture (one screen) by more than the way back up below: the header leaves with the picture (owner 2026-12-26).
      for (let index = 0; index < 14; index += 1) {
        await page.mouse.wheel(0, 100);
        await page.waitForTimeout(70);
      }
      await page.waitForTimeout(1_050);
      const hidden = await page.locator("[data-site-header]").evaluate((element) => {
        const style = getComputedStyle(element);
        return {
          classes: element.className,
          height: element.getBoundingClientRect().height,
          top: element.getBoundingClientRect().top,
          duration: style.transitionDuration,
          timing: style.transitionTimingFunction,
        };
      });
      if (SOFT) assert(
        hidden.classes.includes("is-hidden") &&
          Math.abs(hidden.top + hidden.height) <= 1 &&
          hidden.duration.includes("1s") &&
          hidden.timing.includes("cubic-bezier(0, 0, 0.1, 0.99)"),
        `Header did not hide with the audited transform: ${JSON.stringify(hidden)}`,
      );
      assert(hidden.top + hidden.height <= 1, `Header did not hide on scroll down: ${JSON.stringify(hidden)}`);
      await page.locator("[data-site-header]").dispatchEvent("pointermove", {
        pointerType: "touch",
        screenY: 100,
      });
      if (SOFT) assert(
        !(await page.locator("[data-site-header]").evaluate((element) =>
          element.classList.contains("forceShow"),
        )),
        "A touch pointer unexpectedly triggered the mouse-only force-show region",
      );
      await page.mouse.move(100, 100);
      await page.waitForTimeout(1_050);
      if (SOFT) assert(
        await page.locator("[data-site-header]").evaluate(
          (element) =>
            element.classList.contains("forceShow") &&
            Math.abs(element.getBoundingClientRect().top) <= 1,
        ),
        "A real top-region PointerEvent did not force-show the header",
      );
      const headerBox = () => page.locator("[data-site-header]").evaluate((element) => element.getBoundingClientRect().toJSON());
      // Waits for the header to reach a place, so a slower transition cannot be read mid-way.
      const headerReaches = (shown) => page.waitForFunction((want) => {
        const box = document.querySelector("[data-site-header]").getBoundingClientRect();
        return want ? Math.abs(box.top) <= 1 : box.bottom <= 1;
      }, shown, { timeout: 5_000 }).then(() => true, () => false);
      assert(await headerReaches(true), "Moving the pointer to the top region did not show the header");
      await page.mouse.move(100, 700);
      await page.waitForTimeout(1_050);
      if (SOFT) assert(
        await page.locator("[data-site-header]").evaluate(
          (element) =>
            !element.classList.contains("forceShow") &&
            element.getBoundingClientRect().top < -80,
        ),
        "Leaving the pointer force-show region did not restore the hidden state",
      );
      assert(await headerReaches(false), "Leaving the pointer top region did not hide the header again");
      for (let index = 0; index < 3; index += 1) {
        await page.mouse.wheel(0, -100);
        await page.waitForTimeout(70);
      }
      await page.waitForTimeout(1_050);
      // site-shell R3: scrolling up does not reveal the header (owner 2026-11-22).
      if (SOFT) assert(
        await page.locator("[data-site-header]").evaluate(
          (element) =>
            element.classList.contains("is-hidden") &&
            element.getBoundingClientRect().top < -80,
        ),
        "A 150px upward scroll showed the header",
      );
      assert((await headerBox()).bottom <= 1, "Scrolling up showed the header");

      await page.setViewportSize({ width: 1100, height: 900 });
      await page.waitForTimeout(600);
      const activeLink = page.locator('[data-site-header] > .desktop-nav a[aria-current="page"]');
      const hoverLink = page.locator("[data-site-header] > .desktop-nav a").nth(1);
      const underline = await activeLink.evaluate((element) => {
        const style = getComputedStyle(element, "::after");
        return {
          bottom: style.bottom,
          height: style.height,
          transform: new DOMMatrixReadOnly(style.transform).a,
        };
      });
      if (SOFT) assert(
        underline.height === "3px" &&
          underline.bottom === "-4px" &&
          Math.abs(underline.transform - 1) <= 0.01,
        `Selected underline geometry drifted: ${JSON.stringify(underline)}`,
      );
      // The header hidden by scrolling stays hidden across 981px (site-shell R3, #1700): the mouse at the top edge shows it first.
      await page.mouse.move(100, 30);
      assert(await headerReaches(true), "Moving the pointer to the top region after the resize did not show the header");
      await hoverLink.hover();
      await page.waitForTimeout(350);
      const hoverScale = await hoverLink.evaluate(
        (element) => new DOMMatrixReadOnly(getComputedStyle(element, "::after").transform).a,
      );
      if (SOFT) assert(Math.abs(hoverScale - 1) <= 0.01, "Nav underline did not reveal on hover");
      await page.locator("#header-menu-toggle").hover();
      await page.waitForTimeout(350);
      const lines = await page.locator("#header-toggle-svg line").evaluateAll((elements) =>
        elements.map(
          (element) => new DOMMatrixReadOnly(getComputedStyle(element).transform).a,
        ),
      );
      if (SOFT) assert(
        Math.abs(lines[0] - 0.5) <= 0.01 &&
          Math.abs(lines[1] - 2) <= 0.01 &&
          Math.abs(lines[2] - 0.5) <= 0.01,
        `Hamburger hover geometry drifted: ${JSON.stringify(lines)}`,
      );

      await page.evaluate(() => {
        document.documentElement.style.scrollBehavior = "auto";
        window.TruongThinhMotion.setLogicalScroll(600);
      });
      await page.mouse.move(100, 100);
      await page.waitForTimeout(1_050);
      const initial = await page.evaluate(() => {
        window.__ttSelectedHeader = document.querySelector("[data-site-header]");
        return {
          historyLength: history.length,
          logicalScroll: window.TruongThinhMotion.getLogicalScroll(),
          timeOrigin: performance.timeOrigin,
          url: window.location.href,
        };
      });
      const assertReturnedTop = async (input) => {
        const state = await page.evaluate(() => ({
          headerIdentity:
            window.__ttSelectedHeader === document.querySelector("[data-site-header]"),
          historyLength: history.length,
          logicalScroll: window.TruongThinhMotion.getLogicalScroll(),
          timeOrigin: performance.timeOrigin,
          url: window.location.href,
        }));
        assert(
            state.headerIdentity &&
              state.historyLength === initial.historyLength &&
              Math.abs(state.logicalScroll) <= 0.5 &&
              state.timeOrigin === initial.timeOrigin &&
              state.url === initial.url,
          `Selected nav ${input} did not return the current parent to top: ${JSON.stringify({ initial, state })}`,
        );
      };

      const box = await activeLink.boundingBox();
      assert(box, "Selected desktop link has no pointer geometry");
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      await page.waitForTimeout(500);
      await assertReturnedTop("pointer click");
      if (SOFT) assert(
        (await activeLink.evaluate((element) => getComputedStyle(element).pointerEvents)) !==
          "none",
        "Selected desktop link blocks pointer events",
      );

      await page.evaluate(() => window.TruongThinhMotion.setLogicalScroll(600));
      await activeLink.focus();
      await page.keyboard.press("Enter");
      await page.waitForTimeout(500);
      await assertReturnedTop("keyboard Enter");
      assertDiagnostics(diagnostics);
    },
  );

  await runPageCase(
    "touch screens keep the header shown and cannot force-show it",
    {
      route: "/residential/",
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
      deviceScaleFactor: 2,
    },
    async (page) => {
      const diagnostics = monitorPage(page);
      await gotoRoute(page, "/residential/");
      await page.waitForTimeout(2_600);
      await page.evaluate(() => {
        document.documentElement.style.scrollBehavior = "auto";
        scrollTo(0, 500);
      });
      await page.waitForTimeout(80);
      await page.evaluate(() => scrollTo(0, 700));
      await page.waitForTimeout(1_050);
      // Touch screens keep the navbar shown mid-page (owner 2026-11-29, site-shell R3).
      if (SOFT) assert(
        await page.locator("[data-site-header]").evaluate(
          (element) => !element.classList.contains("is-hidden") && Math.abs(element.getBoundingClientRect().top) <= 1,
        ),
        "Touch-only context hid the header mid-page",
      );
      assert(
        Math.abs(await page.locator("[data-site-header]").evaluate((element) => element.getBoundingClientRect().top)) <= 1,
        "Touch screen hid the header mid-page",
      );
      await page.touchscreen.tap(100, 100);
      await page.evaluate(() =>
        document.dispatchEvent(
          new MouseEvent("mousemove", { bubbles: true, screenY: 100 }),
        ),
      );
      await page.waitForTimeout(120);
      if (SOFT) assert(
        await page.locator("[data-site-header]").evaluate(
          (element) => !element.classList.contains("forceShow"),
        ),
        "Touch-only context triggered the mouse-only force-show region",
      );
      assertDiagnostics(diagnostics);
    },
  );
}

async function runPersistentBarbaNavigationChecks() {
  const viewport = { width: 1440, height: 900 };
  await runPageCase(
    "persistent Barba header and page lifecycle",
    { route: "/", viewport },
    async (page) => {
      await page.addInitScript(() => {
        window.__ttLocomotiveActive = 0;
        window.__ttLocomotiveMax = 0;
        Object.defineProperty(window, "LocomotiveScroll", {
          configurable: true,
          set(Base) {
            class TrackedLocomotiveScroll extends Base {
              constructor(...args) {
                super(...args);
                this.__ttTrackedAlive = true;
                window.__ttLocomotiveActive += 1;
                window.__ttLocomotiveMax = Math.max(
                  window.__ttLocomotiveMax,
                  window.__ttLocomotiveActive,
                );
              }

              destroy() {
                if (this.__ttTrackedAlive) {
                  this.__ttTrackedAlive = false;
                  window.__ttLocomotiveActive -= 1;
                }
                return super.destroy();
              }
            }
            Object.defineProperty(window, "LocomotiveScroll", {
              configurable: true,
              writable: true,
              value: TrackedLocomotiveScroll,
            });
          },
        });
      });
      const diagnostics = monitorPage(page);
      await gotoRoute(page, "/");
      const timeOrigin = await page.evaluate(() => performance.timeOrigin);
      const header = await page.locator("[data-site-header]").elementHandle();
      assert(header, "Persistent header is missing");

      await page.evaluate(() => {
        window.__ttRouteTrace = [];
        const startedAt = performance.now();
        const timer = window.setInterval(() => {
          const veil = document.querySelector(".route-veil");
          const transitioning = document.body.classList.contains(
            "is-transitioning",
          );
          window.__ttRouteTrace.push({
            time: performance.now() - startedAt,
            opacity: Number.parseFloat(getComputedStyle(veil).opacity),
            transitioning,
          });
          if (
            window.__ttRouteTrace.some((sample) => sample.transitioning) &&
            !transitioning &&
            Number.parseFloat(getComputedStyle(veil).opacity) <= 0.001
          ) {
            window.clearInterval(timer);
          }
        }, 16);
      });

      for (const destination of [
        "/residential/",
        "/commercial/",
        "/advertising-products/",
        "/residential/",
      ]) {
        await page.evaluate(() => {
          window.__ttOutgoingContainer = document.querySelector(
            '[data-barba="container"]',
          );
          window.__ttContainerTrace = [];
          window.__ttHeaderTrace = [];
          const header = document.querySelector("[data-site-header]");
          header.style.transitionDuration = "0s";
          // A scrolled-away header is clicked only when the mouse at the top edge brings it back (forceShow); without it the
          // header stays hidden under the veil by design (logo-route-crossfade R7, #1574).
          header.classList.add("is-hidden", "forceShow");
          void header.offsetHeight;
          header.style.removeProperty("transition-duration");
          document.addEventListener(
            "click",
            (event) => {
              window.__ttClickTrace = {
                defaultPrevented: event.defaultPrevented,
                href: event.target.closest("a[href]")?.href || "",
              };
              const startedAt = performance.now();
              const sample = () => {
                const veil = document.querySelector(".route-veil");
                const rect = header.getBoundingClientRect();
                const style = getComputedStyle(header);
                const channel = (value) =>
                  Number.parseFloat(value.match(/[\d.]+/)?.[0] || "NaN");
                const tone = [
                  getComputedStyle(header.querySelector(".brand-lockup")).fill,
                  getComputedStyle(header.querySelector("#header-logo")).color,
                  getComputedStyle(header.querySelector(".desktop-nav a")).color,
                  getComputedStyle(header.querySelector(".menu-button line")).stroke,
                ].map(channel);
                window.__ttHeaderTrace.push({
                  time: performance.now() - startedAt,
                  veilOpacity: Number.parseFloat(getComputedStyle(veil).opacity),
                  ink: header.classList.contains("is-ink"),
                  tone,
                  top: rect.top,
                  bottom: rect.bottom,
                  display: style.display,
                  opacity: Number.parseFloat(style.opacity),
                  visibility: style.visibility,
                });
              };
              sample();
              const timer = window.setInterval(() => {
                sample();
                if (
                  window.__ttHeaderTrace.some(
                    (entry) => entry.veilOpacity >= 0.99,
                  ) &&
                  !document.body.classList.contains("is-transitioning") &&
                  Number.parseFloat(
                    getComputedStyle(document.querySelector(".route-veil")).opacity,
                  ) <= 0.001
                ) {
                  window.clearInterval(timer);
                }
              }, 8);
            },
            { once: true },
          );
          const startedAt = performance.now();
          const timer = window.setInterval(() => {
            const veilOpacity = Number.parseFloat(
              getComputedStyle(document.querySelector(".route-veil")).opacity,
            );
            const containers = [
              ...document.querySelectorAll('[data-barba="container"]'),
            ];
            const outgoing = window.__ttOutgoingContainer;
            const visibleContainers = containers.filter((container) => {
              const style = getComputedStyle(container);
              const rect = container.getBoundingClientRect();
              return (
                !container.hidden &&
                style.display !== "none" &&
                Number.parseFloat(style.opacity) > 0.99 &&
                rect.bottom > 0 &&
                rect.top < window.innerHeight
              );
            }).length;
            window.__ttContainerTrace.push({
              time: performance.now() - startedAt,
              veilOpacity,
              transitioning: document.body.classList.contains("is-transitioning"),
              outgoingHidden: Boolean(outgoing?.hidden),
              visibleContainers,
            });
            if (
              window.__ttContainerTrace.some((sample) => sample.transitioning) &&
              !document.body.classList.contains("is-transitioning") &&
              veilOpacity <= 0.001
            ) {
              window.clearInterval(timer);
            }
          }, 8);
        });
        const link = await findRouteLink(
          page,
          "[data-site-header]",
          destination,
        );
        await Promise.all([
          waitForPath(page, destination),
          link.evaluate((element) => element.click()),
        ]);
        assert(
          await header.evaluate(
            (element) => element === document.querySelector("[data-site-header]"),
          ),
          `Header identity changed while entering ${destination}`,
        );
        const state = await page.evaluate(() => ({
          timeOrigin: performance.timeOrigin,
          containers: document.querySelectorAll('[data-barba="container"]').length,
          activeScroll: window.__ttLocomotiveActive,
          maxScroll: window.__ttLocomotiveMax,
          container: (() => {
            const element = document.querySelector('[data-barba="container"]');
            const style = getComputedStyle(element);
            const rect = element.getBoundingClientRect();
            return {
              opacity: Number.parseFloat(style.opacity),
              pointerEvents: style.pointerEvents,
              intersectsViewport:
                rect.bottom > 0 && rect.top < window.innerHeight,
            };
          })(),
          veilOpacity: Number.parseFloat(
            getComputedStyle(document.querySelector(".route-veil")).opacity,
          ),
          headerTrace: window.__ttHeaderTrace || [],
          trace: window.__ttContainerTrace || [],
        }));
        assert(state.timeOrigin === timeOrigin, "Soft navigation replaced the document");
        assert(state.containers === 1, `Found ${state.containers} Barba containers`);
        assert(
          state.activeScroll === 1 && state.maxScroll === 1,
          `Locomotive instances active/max: ${state.activeScroll}/${state.maxScroll}`,
        );
        assert(
          state.container.opacity === 1 &&
            state.container.pointerEvents !== "none" &&
            state.container.intersectsViewport &&
            state.veilOpacity <= 0.001,
          `Settled ${destination} container is not visible and interactive`,
        );
        assert(
          state.headerTrace.length > 0 &&
            state.headerTrace.every(
              (sample) =>
                sample.bottom > 0 &&
                sample.top < viewport.height &&
                sample.display !== "none" &&
                sample.visibility === "visible" &&
                sample.opacity >= 0.99,
            ),
          `Header left the viewport while entering ${destination}: ${JSON.stringify(state.headerTrace.slice(0, 4))}`,
        );
        // logo-route-crossfade R1 (owner 2026-11-15, Espacio timing): on click the header text eases to ink (#2f2f2f, 0.3s expo.out) and is
        // ink by the time the veil has covered the page; it only darkens on the way.
        const trace = state.headerTrace;
        const coverIndex = trace.findIndex((sample) => sample.veilOpacity >= 0.99);
        const isInk = (sample) => sample.tone.every((value) => Math.abs(value - 47) <= 1);
        const inkIndex = trace.findIndex((sample) => sample.ink && isInk(sample));
        const darkensToInk = trace.slice(1, inkIndex + 1)
          .every((sample, index) => sample.tone.every((value, toneIndex) => value <= trace[index].tone[toneIndex] + 1));
        assert(
          coverIndex >= 0 && inkIndex >= 0 && inkIndex <= coverIndex && darkensToInk,
          `Header route tone did not ease to ink before the veil covered ${destination}: ${JSON.stringify(
            { coverIndex, inkIndex, darkensToInk, trace: trace.map((sample) => [Math.round(sample.time), sample.veilOpacity, sample.ink ? 1 : 0, sample.tone.join("/")].join(" ")) },
          )}`,
        );
        const firstHidden = state.trace.find((sample) => sample.outgoingHidden);
        assert(
          firstHidden?.veilOpacity >= 0.99,
          `Outgoing ${destination} container left flow before the veil covered it`,
        );
        assert(
          state.trace.every(
            (sample) =>
              sample.veilOpacity >= 0.99 || sample.visibleContainers === 1,
          ),
          `${destination} exposed a blank or duplicate-content frame`,
        );
      }

      // About is a native document load (shell R6), so read the soft-route trace first.
      const trace = await page.evaluate(() => window.__ttRouteTrace || []);
      await openMenu(page);
      const aboutLink = await findRouteLink(page, "#site-menu", "/about/");
      await clickRouteLink(page, aboutLink, "/about/");
      const aboutState = await page.evaluate(() => ({
        minHeight: Number.parseFloat(
          getComputedStyle(document.querySelector(".about-hero")).minHeight,
        ),
        containers: document.querySelectorAll('[data-barba="container"]').length,
      }));
      assert(aboutState.minHeight > 600, "About styles disappeared after soft entry");
      assert(aboutState.containers === 1, "About entry left duplicate containers");

      const coveredIndex = trace.findIndex((sample) => sample.opacity >= 0.99);
      const transitionIndex = trace.findIndex((sample) => sample.transitioning);
      const revealStartedIndex = trace.findIndex(
        (sample, index) => index > coveredIndex && sample.opacity < 0.99,
      );
      const finishedIndex = trace.findIndex(
        (sample, index) =>
          index > revealStartedIndex &&
          !sample.transitioning &&
          sample.opacity <= 0.001,
      );
      assert(
        transitionIndex >= 0 &&
          coveredIndex > transitionIndex &&
          revealStartedIndex > coveredIndex &&
          finishedIndex > revealStartedIndex,
        `Route trace did not record cover → swap → reveal: ${JSON.stringify({ transitionIndex, coveredIndex, revealStartedIndex, finishedIndex, head: trace.slice(0, 6), length: trace.length })}`,
      );
      const coverMs = trace[coveredIndex].time - trace[transitionIndex].time;
      const revealMs =
        trace[finishedIndex].time - trace[revealStartedIndex].time;
      // The 0.75s power4.inOut cover (motion.md) reaches opacity 0.99 at about 0.62s; is-transitioning attaches after the tween
      // has run a few frames, so the measured value is shorter.
      assert(
        coverMs >= 450 && coverMs <= 1_000,
        `Route cover took ${coverMs.toFixed(0)}ms`,
      );
      assert(
        revealMs >= 650 && revealMs <= 1_250,
        `Route reveal took ${revealMs.toFixed(0)}ms`,
      );
      assertDiagnostics(diagnostics);
    },
  );
}

async function runEspacioRouteLogoTimingChecks() {
  // Mark colour and its timing are owner baselines (soft gate only); the route reveal not waiting for media is hard.
  const { SOFT } = await import("./harness.mjs");
  const viewport = { width: 1440, height: 900 };
  await runPageCase(
    "Espacio route logo destination timing",
    { route: "/", viewport },
    async (page) => {
      const diagnostics = monitorPage(page);
      await gotoRoute(page, "/");
      await page.evaluate(() => {
        window.__ttEspacioRouteTrace = [];
        const channel = (value) =>
          Number.parseFloat(value.match(/[\d.]+/)?.[0] || "NaN");
        const startedAt = performance.now();
        const timer = window.setInterval(() => {
          const header = document.querySelector("[data-site-header]");
          const veil = document.querySelector(".route-veil");
          const container = document.querySelector(
            '[data-barba="container"]:not([hidden])',
          );
          const sample = {
            time: performance.now() - startedAt,
            namespace: container?.dataset.barbaNamespace || "",
            transitioning: document.body.classList.contains("is-transitioning"),
            veil: Number.parseFloat(getComputedStyle(veil).opacity),
            logo: channel(getComputedStyle(header.querySelector("#header-logo")).color),
            brandColor: header.classList.contains("is-brand-color"),
          };
          window.__ttEspacioRouteTrace.push(sample);
          if (
            sample.namespace === "residential" &&
            !sample.transitioning &&
            sample.veil <= 0.001
          ) {
            window.clearInterval(timer);
          }
        }, 8);
      });
      const residentialLink = await findRouteLink(
        page,
        "[data-site-header]",
        "/residential/",
      );
      await clickRouteLink(page, residentialLink, "/residential/");
      const ordinaryTrace = await page.evaluate(
        () => window.__ttEspacioRouteTrace || [],
      );
      const destinationIndex = ordinaryTrace.findIndex(
        (sample) => sample.namespace === "residential",
      );
      const destinationToneUnderCover = ordinaryTrace.findIndex(
        (sample, index) =>
          index >= destinationIndex && sample.veil >= 0.99 && sample.logo > 80,
      );
      if (SOFT) assert(
        destinationIndex >= 0 && destinationToneUnderCover >= destinationIndex,
        `Residential destination tone did not start while the route veil was opaque: ${JSON.stringify(
          ordinaryTrace.slice(Math.max(0, destinationIndex - 2), destinationIndex + 18),
        )}`,
      );
      // logo-route-crossfade R1, R2 (Espacio timing since d874df82): the mark turns CMYK at the click, before the veil covers,
      // then back to white for the Residential photo hero.
      const clickIndex = ordinaryTrace.findIndex((sample) => sample.transitioning);
      if (SOFT) assert(
        clickIndex >= 0 &&
          ordinaryTrace.slice(clickIndex).some((sample) => sample.brandColor && sample.veil < 0.99) &&
          !ordinaryTrace.at(-1)?.brandColor,
        `Residential route did not flip the mark to CMYK at the click and back to white: ${JSON.stringify(
          ordinaryTrace.slice(Math.max(0, clickIndex - 2), clickIndex + 6).concat(ordinaryTrace.slice(-2)),
        )}`,
      );

      await page.evaluate(() => {
        window.__ttEspacioAdvertisingTrace = [];
        const rgb = (value) =>
          (value.match(/[\d.]+/g) || []).slice(0, 3).map(Number);
        const startedAt = performance.now();
        const timer = window.setInterval(() => {
          const header = document.querySelector("[data-site-header]");
          const veil = document.querySelector(".route-veil");
          const container = document.querySelector(
            '[data-barba="container"]:not([hidden])',
          );
          const sample = {
            time: performance.now() - startedAt,
            namespace: container?.dataset.barbaNamespace || "",
            transitioning: document.body.classList.contains("is-transitioning"),
            veil: Number.parseFloat(getComputedStyle(veil).opacity),
            colorState: header.classList.contains("is-brand-color"),
            fills: [...header.querySelectorAll(".brand-lockup__mark path")].map(
              (path) => rgb(getComputedStyle(path).fill),
            ),
            wordmark: rgb(
              getComputedStyle(header.querySelector(".brand-lockup__title")).fill,
            ),
          };
          window.__ttEspacioAdvertisingTrace.push(sample);
          if (
            sample.namespace === "advertising-products" &&
            !sample.transitioning &&
            sample.veil <= 0.001
          ) {
            window.clearInterval(timer);
          }
        }, 8);
      });
      const advertisingLink = await findRouteLink(
        page,
        "[data-site-header]",
        "/advertising-products/",
      );
      await clickRouteLink(page, advertisingLink, "/advertising-products/");
      const advertisingTrace = await page.evaluate(
        () => window.__ttEspacioAdvertisingTrace || [],
      );
      const advertisingStart = advertisingTrace.findIndex(
        (sample) => sample.namespace === "advertising-products",
      );
      // logo-route-crossfade R1, R3: the destination page mounts under an already fully covering veil so the mark is already CMYK, then stays CMYK as the veil opens.
      const cmykMark = (sample) =>
        sample.colorState &&
        sample.fills[1]?.[0] >= 245 &&
        sample.fills[1]?.[1] >= 225 &&
        sample.fills[2]?.[0] >= 220 &&
        sample.fills[2]?.[2] >= 100 &&
        sample.fills[3]?.[1] >= 145 &&
        sample.fills[3]?.[2] >= 210;
      if (SOFT) assert(
        advertisingStart >= 0 && advertisingTrace.slice(advertisingStart).every(cmykMark),
        `Advertising mark was not CMYK from mount under the veil: ${JSON.stringify(
          advertisingTrace.slice(Math.max(0, advertisingStart - 2), advertisingStart + 12),
        )}`,
      );
      if (SOFT) assert(
        advertisingTrace
          .slice(advertisingStart)
          .every((sample) =>
            sample.wordmark.every((channel) => channel >= 25 && channel <= 80),
          ),
        "Advertising entry recolored the wordmark instead of the mark only",
      );
      assertDiagnostics(diagnostics);
    },
  );

  let delayedHeroReleased = false;
  await runPageCase(
    "Espacio route reveal does not wait for destination media",
    { route: "/", viewport },
    async (page) => {
      const diagnostics = monitorPage(page);
      await gotoRoute(page, "/");
      // Images load by AVIF/WebP srcset variant (media-delivery R3).
      await page.route(/tu-ao-canh-lua-phong-ngu(?:-(?:240|480|960|1600|2048))?\.(?:avif|webp|jxl)$/, async (requestRoute) => {
        // Image slower than the whole route: veil covers for 0.75s, holds fully covered for at least 0.7s (logo-route-crossfade R2), then opens.
        await new Promise((resolve) => setTimeout(resolve, 3_200));
        delayedHeroReleased = true;
        await requestRoute.continue();
      });
      const link = await findRouteLink(
        page,
        "[data-site-header]",
        "/residential/",
      );
      await clickRouteLink(page, link, "/residential/");
      await page.waitForFunction(
        () => {
          const veil = document.querySelector(".route-veil");
          const container = document.querySelector(
            '[data-barba="container"][data-barba-namespace="residential"]',
          );
          return (
            container &&
            Number.parseFloat(getComputedStyle(veil).opacity) < 0.95
          );
        },
        null,
        { timeout: 3_000 },
      );
      const state = await page.evaluate(() => {
        const image = document.querySelector(
          '[data-barba-namespace="residential"] img[src*="tu-ao-canh-lua-phong-ngu"]',
        );
        return {
          complete: image?.complete,
          veil: Number.parseFloat(
            getComputedStyle(document.querySelector(".route-veil")).opacity,
          ),
        };
      });
      assert(
        !delayedHeroReleased && state.complete === false && state.veil < 0.95,
        `Route reveal waited for delayed destination media: ${JSON.stringify({ delayedHeroReleased, state })}`,
      );
      await page.waitForFunction(
        () =>
          document.querySelector(
            '[data-barba-namespace="residential"] img[src*="tu-ao-canh-lua-phong-ngu"]',
          )?.complete,
        null,
        { timeout: 5_000 },
      );
      assertDiagnostics(diagnostics);
    },
  );
}

async function runEspacioScrollCueChecks() {
  await runPageCase(
    "scroll cue letters enter and exit with a uniform stagger",
    { route: "/", viewport: { width: 1440, height: 900 } },
    async (page) => {
      const diagnostics = monitorPage(page);
      await gotoRoute(page, "/");
      const timing = await page.evaluate(async () => {
        const gsap = window.gsap;
        if (!gsap) return null;
        const originalTimeScale = gsap.globalTimeline.timeScale();
        try {
          gsap.globalTimeline.timeScale(2);
          window.dispatchEvent(new Event("languagechange"));
          const characters = [
            ...document.querySelectorAll(".scroll-cue-char"),
          ];
          const rows = characters.map((character) => ({
            character: character.textContent,
            enterStart: null,
            enterDone: null,
            exitStart: null,
          }));
          const startedAt = performance.now();
          const deadline = startedAt + 4_600;
          // Measurement resolution: GSAP only changes opacity each frame, a busy runner has 100ms frames so two letters may change in the same frame.
          let resolution = 0;
          let lastFrame = startedAt;
          const trackFrame = (now) => {
            resolution = Math.max(resolution, now - lastFrame);
            lastFrame = now;
            if (now < deadline) requestAnimationFrame(trackFrame);
          };
          requestAnimationFrame(trackFrame);
          let lastSample = startedAt;
          while (performance.now() < deadline) {
            const elapsed = performance.now() - startedAt;
            resolution = Math.max(resolution, performance.now() - lastSample);
            lastSample = performance.now();
            characters.forEach((character, index) => {
              const opacity = Number.parseFloat(
                getComputedStyle(character).opacity,
              );
              const row = rows[index];
              if (row.enterStart === null && opacity > 0.05) {
                row.enterStart = elapsed;
              }
              if (row.enterDone === null && opacity >= 0.95) {
                row.enterDone = elapsed;
              }
              if (
                row.enterDone !== null &&
                row.exitStart === null &&
                opacity < 0.95
              ) {
                row.exitStart = elapsed;
              }
            });
            await new Promise((resolve) => window.setTimeout(resolve, 8));
          }
          const intervals = (key) =>
            rows.slice(1).map((row, index) => row[key] - rows[index][key]);
          return {
            rows,
            resolution,
            enterIntervals: intervals("enterStart"),
            exitIntervals: intervals("exitStart"),
          };
        } finally {
          gsap.globalTimeline.timeScale(originalTimeScale);
        }
      });
      // The average lies within 25-80ms; each interval may deviate only by the measurement resolution of that run.
      const isUniform = (intervals) => {
        const mean = intervals.reduce((sum, interval) => sum + interval, 0) / intervals.length;
        const slack = Math.max(0, timing.resolution - 17);
        return intervals.length > 0 && mean >= 25 && mean <= 80 &&
          intervals.every((interval) => interval >= 25 - slack && interval <= 80 + slack);
      };
      assert(
        timing &&
          isUniform(timing.enterIntervals) &&
          isUniform(timing.exitIntervals),
        `Scroll cue stagger is not uniform per letter: ${JSON.stringify(timing)}`,
      );
      assertDiagnostics(diagnostics);
    },
  );

  const cases = [
    ...ROUTES,
    ...ROUTES.map((route) => route.replace(/^\//, "/en/")),
  ];
  for (const route of cases) {
    const viewport = { width: 1440, height: 900 };
    await runPageCase(
      `Espacio scroll cue ${route}`,
      { route, viewport },
      async (page) => {
        const diagnostics = monitorPage(page);
        await gotoRoute(page, route);
        const state = await page.evaluate(() => {
          const cue = document.querySelector("[data-scroll-cue]");
          const label = cue?.querySelector("[data-scroll-cue-label]");
          const rect = cue?.getBoundingClientRect();
          const styles = cue ? getComputedStyle(cue) : null;
          return {
            isButton: cue?.tagName === "BUTTON",
            label: label?.textContent.trim() || "",
            characters: [
              ...(label?.querySelectorAll(".scroll-cue-char") || []),
            ].map((character) => character.textContent),
            bottom: rect ? innerHeight - rect.bottom : Number.NaN,
            cueCount: document.querySelectorAll("[data-scroll-cue]").length,
            wordSpacingRatio: styles
              ? Number.parseFloat(styles.wordSpacing) /
                Number.parseFloat(styles.fontSize)
              : Number.NaN,
          };
        });
        // Pages with a masonry grid drop the cue (owner 2026-11-18, advertising-taxonomy, search-bar).
        if (route.includes("/advertising-products/")) {
          assert(state.cueCount === 0, `Masonry page ${route} shows a scroll cue: ${JSON.stringify(state)}`);
          assertDiagnostics(diagnostics);
          return;
        }
        const expectedLabel = route.startsWith("/en/")
          ? "SCROLL DOWN"
          : "CUỘN XUỐNG";
        const expectedViewportBottom = 45;
        assert(
          state.cueCount === 1 &&
            state.isButton &&
            state.label === expectedLabel &&
            state.characters.length ===
              [...expectedLabel].filter((character) => !/\s/u.test(character))
                .length &&
            state.characters.every((character) => !/\s/u.test(character)) &&
            Math.abs(state.bottom - expectedViewportBottom) <= 1 &&
            Math.abs(state.wordSpacingRatio - 0.1) <= 0.01,
          `Scroll cue contract drifted on ${route}: ${JSON.stringify(state)}`,
        );
        assertDiagnostics(diagnostics);
      },
    );
  }

  await runPageCase(
    "Espacio scroll cue responsive offsets",
    {
      route: "/advertising-products/",
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    },
    async (page) => {
      await gotoRoute(page, "/advertising-products/");
      // Masonry pages drop the cue on every screen (owner 2026-11-18).
      const count = await page.locator("[data-scroll-cue]").count();
      assert(count === 0, `Mobile advertising page shows ${count} scroll cue(s); expected none`);
    },
  );

  await runPageCase(
    "scroll cue cycle restarts after soft route and history",
    { route: "/", viewport: { width: 1440, height: 900 } },
    async (page) => {
      const diagnostics = monitorPage(page);
      const assertFreshCycle = async (label) => {
        await page.waitForSelector(".scroll-cue-char");
        const state = await page
          .locator(".scroll-cue-char")
          .first()
          .evaluate((character) => ({
            opacity: Number.parseFloat(getComputedStyle(character).opacity),
            top: Number.parseFloat(getComputedStyle(character).top),
          }));
        assert(
          state.opacity <= 0.01 && Math.abs(state.top + 20) <= 0.5,
          `${label} did not restart from the Espacio initial delay state: ${JSON.stringify(state)}`,
        );
      };
      const waitForReplacement = async (oldCue) => {
        await page.waitForFunction((cue) => !cue.isConnected, oldCue, {
          timeout: 6_000,
        });
      };

      await gotoRoute(page, "/");
      const homeCue = await page.locator("[data-scroll-cue]").elementHandle();
      const residentialLink = await findRouteLink(
        page,
        "[data-site-header]",
        "/residential/",
      );
      await Promise.all([
        waitForCanonicalPath(page, "/residential/"),
        residentialLink.click(),
      ]);
      await waitForReplacement(homeCue);
      await assertFreshCycle("Soft route entry");

      const residentialCue = await page
        .locator("[data-scroll-cue]")
        .elementHandle();
      await Promise.all([
        waitForCanonicalPath(page, "/"),
        page.goBack({ timeout: 15_000 }),
      ]);
      await waitForReplacement(residentialCue);
      await assertFreshCycle("History entry");
      assertDiagnostics(diagnostics);
    },
  );
}

async function runEspacioTypographyChecks() {
  // Weights and cap-heights are owner type baselines (soft gate only); sideways overflow and the scroll cue being shown are hard.
  const { SOFT } = await import("./harness.mjs");
  const localizedRoutes = [
    ...ROUTES,
    ...ROUTES.map((route) => route.replace(/^\//, "/en/")),
  ];
  for (const viewport of [
    { width: 390, height: 844 },
    { width: 1440, height: 900 },
  ]) {
    for (const route of localizedRoutes) {
      await runPageCase(
        `Espacio visible typography ${route} ${viewport.width}`,
        {
          route,
          viewport,
          hasTouch: viewport.width === 390,
          isMobile: viewport.width === 390,
        },
        async (page) => {
          const diagnostics = monitorPage(page);
          await gotoRoute(page, route);
          await page.evaluate(() => document.fonts?.ready);
          const state = await page.evaluate(() => {
            const isRendered = (element) => {
              const style = getComputedStyle(element);
              const rect = element.getBoundingClientRect();
              return (
                style.display !== "none" &&
                style.visibility !== "hidden" &&
                rect.width > 0 &&
                rect.height > 0
              );
            };
            const hasDirectText = (element) =>
              [...element.childNodes].some(
                (node) =>
                  node.nodeType === Node.TEXT_NODE && node.textContent.trim(),
              );
            const excluded = (element) =>
              element.closest(
                ".brand-lockup, svg, script, style, template, .sr-only, [hidden], [aria-hidden='true']",
              );
            const visibleText = [...document.body.querySelectorAll("*")]
              .filter(
                (element) =>
                  hasDirectText(element) && !excluded(element) && isRendered(element),
              )
              .map((element) => {
                const style = getComputedStyle(element);
                return {
                  selector: `${element.tagName.toLowerCase()}.${element.className || ""}`,
                  text: [...element.childNodes]
                    .filter((node) => node.nodeType === Node.TEXT_NODE)
                    .map((node) => node.textContent.trim())
                    .filter(Boolean)
                    .join(" ")
                    .slice(0, 80),
                  size: Number.parseFloat(style.fontSize),
                  weight: Number.parseFloat(style.fontWeight),
                  // Gallery title thin weight 300 following the Espacio sample, owner approved (detail-pages R7).
                  galleryTitle: Boolean(element.closest(".detail-gallery > h2")),
                };
              });
            const readRole = (selector) => {
              const element = document.querySelector(selector);
              if (!(element instanceof HTMLElement) || !isRendered(element)) {
                return null;
              }
              const style = getComputedStyle(element);
              const canvas = document.createElement("canvas");
              const context = canvas.getContext("2d");
              context.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
              return {
                selector,
                size: Number.parseFloat(style.fontSize),
                weight: Number.parseFloat(style.fontWeight),
                capHeight: context.measureText("H").actualBoundingBoxAscent,
              };
            };
            return {
              overflow:
                document.documentElement.scrollWidth -
                document.documentElement.clientWidth,
              // The masonry card counter "i/N" is 0.75rem regular like Pinterest's (media-card spec, owner 2026-11-10), outside the
              // 400 weight and 12.5px floors. It only shows when a card with 6+ media lands in the first viewport, which the random
              // card order decides, so without this exception the check failed at random.
              lightText: visibleText.filter((item) => item.weight < 400 && !item.galleryTitle && item.selector !== "span.card-media__count"),
              // Portal subtitle shrinks with the card width to stay on one line (page-home R5), not following the 12.5px floor.
              tinyText: visibleText.filter((item) => item.size < 12.5
                && !["span.portal-subtitle", "span.card-media__count"].includes(item.selector)),
              roles: {
                nav: readRole("#header-menu-items a"),
                cue: readRole("[data-scroll-cue]"),
                portal: readRole(".portal-copy strong"),
                editorial: readRole(".editorial-item p"),
                detailLabel: readRole(
                  ".detail-eyebrow, .detail-index-hero__kicker",
                ),
              },
            };
          });
          assert(
            state.overflow <= 1,
            `${route} ${viewport.width}px has ${state.overflow}px horizontal overflow`,
          );
          if (SOFT) assert(
            state.lightText.length === 0,
            `${route} ${viewport.width}px has visible text below weight 400: ${JSON.stringify(state.lightText)}`,
          );
          if (SOFT) assert(
            state.tinyText.length === 0,
            `${route} ${viewport.width}px has visible text below 12.5px: ${JSON.stringify(state.tinyText)}`,
          );
          // Masonry pages have no scroll cue (owner 2026-11-18).
          assert(
            route.includes("/advertising-products/") ? !state.roles.cue : Boolean(state.roles.cue),
            `Scroll cue shown on a masonry page or missing elsewhere on ${route}: ${JSON.stringify(state.roles.cue)}`,
          );
          if (SOFT) assert(
            route.includes("/advertising-products/") ? !state.roles.cue : state.roles.cue &&
              state.roles.cue.weight >= 600 &&
              state.roles.cue.capHeight >= 8 &&
              state.roles.cue.capHeight <= 11,
            `Scroll cue cap-height drifted on ${route}: ${JSON.stringify(state.roles.cue)}`,
          );
          if (SOFT && viewport.width === 1440) {
            assert(
              state.roles.nav &&
                state.roles.nav.weight >= 600 &&
                state.roles.nav.capHeight >= 10 &&
                state.roles.nav.capHeight <= 13,
              `Desktop nav cap-height drifted on ${route}: ${JSON.stringify(state.roles.nav)}`,
            );
          }
          if (route === "/" || route === "/en/") {
            // Portal title size follows the card width (page-home R5): 1440px measures 37px cap-height.
            const portalRange =
              viewport.width === 1440 ? [35, 47] : [31, 46];
            if (SOFT) assert(
              state.roles.portal &&
                state.roles.portal.weight >= 500 &&
                state.roles.portal.capHeight >= portalRange[0] &&
                state.roles.portal.capHeight <= portalRange[1],
              `Portal cap-height drifted on ${route}: ${JSON.stringify(state.roles.portal)}`,
            );
          } else if (state.roles.detailLabel) {
            if (SOFT) assert(
              state.roles.detailLabel.weight >= 600 &&
                state.roles.detailLabel.capHeight >= 8 &&
                state.roles.detailLabel.capHeight <= 11,
              `Detail label cap-height drifted on ${route}: ${JSON.stringify(state.roles.detailLabel)}`,
            );
          }
          // The process strip exists only on the detail page (detail-pages R8); the home page no longer has editorial.
          if (state.roles.editorial) {
            // Body text weighs 400 (Espacio weight roles, owner 2026-11-22 audit, 89a120f8).
            if (SOFT) assert(
              state.roles.editorial.weight === 400 &&
                Math.abs(state.roles.editorial.size - 16) <= 0.01 &&
                state.roles.editorial.capHeight >= 11 &&
                state.roles.editorial.capHeight <= 13,
              `Editorial body cap-height drifted on ${route}: ${JSON.stringify(state.roles.editorial)}`,
            );
          }
          assertDiagnostics(diagnostics);
        },
      );
    }
  }
}

async function runBarbaFailureFallbackCheck() {
  const viewport = { width: 1440, height: 900 };
  await runPageCase(
    "Barba request failure hard fallback",
    { route: "/residential/", viewport },
    async (page) => {
      const diagnostics = monitorPage(page);
      let failedBarbaRequest = false;
      await page.route("**/commercial/**", async (route) => {
        const isBarbaRequest = Boolean(route.request().headers()["x-barba"]);
        if (isBarbaRequest && !failedBarbaRequest) {
          failedBarbaRequest = true;
          await route.abort("failed");
          return;
        }
        await route.continue();
      });
      await gotoRoute(page, "/residential/");
      const timeOrigin = await page.evaluate(() => performance.timeOrigin);
      const link = await findRouteLink(
        page,
        "[data-site-header]",
        "/commercial/",
      );
      await clickRouteLink(page, link, "/commercial/");
      const nextTimeOrigin = await page.evaluate(() => performance.timeOrigin);
      assert(failedBarbaRequest, "The Barba request was not intercepted");
      assert(nextTimeOrigin > timeOrigin, "Failed Barba navigation did not hard reload");
      const filteredFailures = diagnostics.requestFailures.filter(
        (message) => !message.includes("/commercial/"),
      );
      diagnostics.requestFailures = filteredFailures;
      diagnostics.consoleErrors = diagnostics.consoleErrors.filter(
        (message) => !message.includes("net::ERR_FAILED"),
      );
      diagnostics.pageErrors = diagnostics.pageErrors.filter(
        (message) => message !== "Fetch error",
      );
      assertDiagnostics(diagnostics);
    },
  );
}

async function runHistoryNavigationChecks() {
  const viewport = { width: 390, height: 844 };
  for (const locale of ["vi", "en"]) {
    const homeRoute = `${locale === "en" ? "/en" : ""}/`;
    const residentialRoute = `${locale === "en" ? "/en" : ""}/residential/`;
    await runPageCase(
      `history restores navbar state ${locale}`,
      { route: homeRoute, viewport },
      async (page) => {
        const diagnostics = monitorPage(page);
        const setScroll = async (scrollY) => {
          await page.evaluate((value) => {
            document.documentElement.style.scrollBehavior = "auto";
            window.scrollTo(0, value);
          }, scrollY);
          await page.waitForFunction(
            (value) => Math.abs(window.scrollY - value) <= 2,
            scrollY,
          );
          await page.waitForTimeout(80);
        };
        const expectScroll = async (expected, label) => {
          const state = await page.evaluate(() => ({
            actual: window.scrollY,
            maximum: document.documentElement.scrollHeight - innerHeight,
          }));
          const clampedExpected = Math.min(expected, state.maximum);
          assert(
            Math.abs(state.actual - clampedExpected) <= 2,
            `${label}: expected ${clampedExpected}px, received ${state.actual}px`,
          );
        };
        const readHeaderState = () =>
          page.evaluate(() => {
            const header = document.querySelector("[data-site-header]");
            const rect = header?.getBoundingClientRect();
            const scrollContainer = document.querySelector(
              "[data-scroll-container]",
            );
            const scrollTransform = scrollContainer
              ? getComputedStyle(scrollContainer).transform
              : "none";
            const scrollMatrix =
              scrollTransform === "none"
                ? new DOMMatrixReadOnly()
                : new DOMMatrixReadOnly(scrollTransform);
            return {
              classes: header?.className || "",
              top: rect?.top ?? Number.NaN,
              height: rect?.height ?? Number.NaN,
              scrollY: window.scrollY,
              logicalScrollY: document.documentElement.classList.contains(
                "has-scroll-smooth",
              )
                ? Math.abs(scrollMatrix.m42)
                : window.scrollY,
            };
          });
        const expectExpandedVisible = async (label) => {
          const state = await readHeaderState();
          assert(
            !state.classes.includes("is-collapsed") &&
              !state.classes.includes("is-hidden") &&
              state.top >= -1,
            `${label}: expected expanded visible header, received ${JSON.stringify(state)}`,
          );
        };

        await gotoRoute(page, homeRoute);
        await page.evaluate(() => {
          const header = document.querySelector("[data-site-header]");
          header?.classList.add("is-collapsed", "is-hidden");
          window.dispatchEvent(
            new PageTransitionEvent("pageshow", { persisted: false }),
          );
        });
        // pageshow leaves the header to updateHeader on the next frame, so it slides back in: wait for the end state, not a fixed delay.
        await page
          .waitForFunction(() => {
            const header = document.querySelector("[data-site-header]");
            return (
              header &&
              !header.classList.contains("is-collapsed") &&
              !header.classList.contains("is-hidden") &&
              header.getBoundingClientRect().top >= -1
            );
          }, null, { timeout: 3000 })
          .catch(() => {});
        await expectExpandedVisible("Non-persisted pageshow at top");
        await setScroll(900);
        const firstResidentialLink = await findRouteLink(
          page,
          "[data-site-header]",
          residentialRoute,
        );
        await Promise.all([
          waitForPath(page, residentialRoute),
          firstResidentialLink.evaluate((link) => link.click()),
        ]);
        await expectScroll(0, "Normal residential entry");
        await setScroll(700);
        const brand = page.locator("#header-logo");
        await Promise.all([waitForPath(page, homeRoute), brand.click()]);
        await expectScroll(0, "Logo/Home navigation");
        await expectExpandedVisible("Logo/Home navigation");

        await setScroll(900);
        const residentialLink = await findRouteLink(
          page,
          "[data-site-header]",
          residentialRoute,
        );
        await Promise.all([
          waitForPath(page, residentialRoute),
          residentialLink.evaluate((link) => link.click()),
        ]);
        await expectScroll(0, "Normal residential entry");
        await traverseHistory(page, "back", homeRoute);
        await expectScroll(900, "Back to saved homepage");
        // 900px is past the hero picture, and a mouse is there to call the header back: it has left with the picture (R3, owner 2026-12-26).
        const restoredHome = await readHeaderState();
        assert(
          restoredHome.classes.includes("is-collapsed") &&
            restoredHome.classes.includes("is-hidden"),
          `Back did not derive sticky homepage header from restored scroll: ${JSON.stringify(restoredHome)}`,
        );
        await page.evaluate(() => {
          window.dispatchEvent(
            new PageTransitionEvent("pageshow", { persisted: true }),
          );
        });
        await page.waitForTimeout(120);
        const pageshowHome = await readHeaderState();
        assert(
          pageshowHome.scrollY >= 899 &&
            pageshowHome.classes.includes("is-collapsed") &&
            pageshowHome.classes.includes("is-hidden"),
          `Persisted pageshow retained stale homepage navbar state: ${JSON.stringify(pageshowHome)}`,
        );

        await traverseHistory(page, "forward", residentialRoute);
        await expectScroll(0, "Forward to residential");
        await expectExpandedVisible("Forward to residential");

        await setScroll(700);
        const beforeResize = await readHeaderState();
        assert(
          beforeResize.classes.includes("is-collapsed"),
          `Resize setup did not establish collapsed header: ${JSON.stringify(beforeResize)}`,
        );
        await page.setViewportSize({ width: 1024, height: 900 });
        await page.waitForTimeout(120);
        const desktopResize = await readHeaderState();
        assert(
          desktopResize.logicalScrollY >= 699 &&
            desktopResize.classes.includes("is-collapsed") &&
            !desktopResize.classes.includes("is-hidden"),
          `Resize retained stale navbar state instead of deriving from current scroll: ${JSON.stringify(desktopResize)}`,
        );
        await page.setViewportSize(viewport);
        await page.waitForTimeout(120);
        const mobileResize = await readHeaderState();
        assert(
          mobileResize.logicalScrollY >= 699 &&
            mobileResize.classes.includes("is-collapsed") &&
            !mobileResize.classes.includes("is-hidden"),
          `Resize back to native scroll retained stale navbar state: ${JSON.stringify(mobileResize)}`,
        );
        assertDiagnostics(diagnostics);
      },
    );
  }

  for (const locale of ["vi", "en"]) {
    const homeRoute = `${locale === "en" ? "/en" : ""}/`;
    const commercialRoute = `${locale === "en" ? "/en" : ""}/commercial/`;
    await runPageCase(
      `soft navigation releases persistent navbar focus ${locale}`,
      { route: homeRoute, viewport: { width: 1440, height: 900 } },
      async (page) => {
        const diagnostics = monitorPage(page);
        const header = page.locator("[data-site-header]");
        const expectAutoHidden = async (label) => {
          await page.mouse.move(100, 700);
          // The header leaves with the hero picture's bottom edge (R3), up to 900px down; smooth scroll moves ~43px per 100px wheel step.
          for (let index = 0; index < 30; index += 1) {
            await page.mouse.wheel(0, 100);
            await page.waitForTimeout(70);
          }
          await page.waitForTimeout(1_050);
          const state = await header.evaluate((element) => ({
            activeInside: element.contains(document.activeElement),
            classes: element.className,
            height: element.getBoundingClientRect().height,
            top: element.getBoundingClientRect().top,
          }));
          assert(
            !state.activeInside &&
              state.classes.includes("is-collapsed") &&
              state.classes.includes("is-hidden") &&
              Math.abs(state.top + state.height) <= 1,
            `${label}: persistent navbar focus prevented auto-hide: ${JSON.stringify(state)}`,
          );
        };

        await gotoRoute(page, homeRoute);
        const commercialLink = await findRouteLink(
          page,
          "[data-site-header]",
          commercialRoute,
        );
        await clickRouteLink(page, commercialLink, commercialRoute);
        await expectAutoHidden("Commercial after soft navigation");

        await page.mouse.move(100, 100);
        await page.waitForTimeout(1_050);
        const brand = page.locator("#header-logo");
        await clickRouteLink(page, brand, homeRoute);
        await expectAutoHidden("Homepage after soft navigation return");
        assertDiagnostics(diagnostics);
      },
    );
  }
}

async function runBfcacheCleanupCheck() {
  const viewport = { width: 1440, height: 900 };
  await runPageCase(
    "persisted pageshow clears menu and route transition state",
    { route: "/", viewport },
    async (page) => {
      const diagnostics = monitorPage(page);
      await gotoRoute(page, "/");
      await page.evaluate(() => {
        const dialog = document.querySelector("#site-menu");
        if (dialog && !dialog.open) dialog.showModal();
        document.body.classList.add("menu-open");
        document
          .querySelector("[data-menu-open]")
          ?.setAttribute("aria-expanded", "true");
        document.body.classList.add("is-transitioning");
        document.querySelector(".route-veil")?.style.setProperty("opacity", "1");
        window.dispatchEvent(
          new PageTransitionEvent("pageshow", { persisted: true }),
        );
      });
      await waitForNavigationCleanup(page);

      await openMenu(page);
      await page.locator("[data-menu-close]").click();
      await page.evaluate(() => {
        window.dispatchEvent(
          new PageTransitionEvent("pageshow", { persisted: true }),
        );
      });
      await waitForNavigationCleanup(page);
      await openMenu(page);
      await closeMenu(page);
      assertDiagnostics(diagnostics);
    },
  );
}

// The local preview sends `no-store` (static-release R8) so Chrome does not admit it to bfcache; the probe substitutes
// Cloudflare's default HTML headers to measure exactly as production does.
async function useProductionCacheHeaders(context) {
  await context.route("**/*", async (route) => {
    const response = await route.fetch();
    await route.fulfill({
      response,
      headers: { ...response.headers(), "cache-control": "public, max-age=0, must-revalidate" },
    });
  });
}

async function runRealBfcacheProbe() {
  const executablePath =
    process.env.SYSTEM_CHROME_PATH ||
    (process.platform === "win32"
      ? "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe"
      : chromium.executablePath());
  assert(
    fs.existsSync(executablePath),
    `System Chrome not found at ${executablePath}`,
  );
  const probeBrowser = await chromium.launch({
    executablePath,
    headless: true,
    ignoreDefaultArgs: ["--disable-back-forward-cache"],
  });
  const reasons = [];
  try {
    const context = await probeBrowser.newContext({
      viewport: { width: 1440, height: 900 },
    });
    await useProductionCacheHeaders(context);
    await context.addInitScript(() => {
      window.__ttRealBfcachePageshow = [];
      window.addEventListener("pageshow", (event) => {
        window.__ttRealBfcachePageshow.push({ persisted: event.persisted });
      });
    });
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    await cdp.send("Page.enable");
    cdp.on("Page.backForwardCacheNotUsed", (event) => reasons.push(event));

    await page.goto(pageUrl("/residential/"), {
      waitUntil: "load",
      timeout: 20_000,
    });
    await waitForLoadedDocument(page);
    await page.goto(pageUrl("/robots.txt"), {
      waitUntil: "load",
      timeout: 20_000,
    });
    await page.goBack({ waitUntil: "commit", timeout: 20_000 });
    await page.waitForTimeout(1_000);
    assert(
      canonicalPathname(page.url()) === "/residential/",
      `BFCache probe returned to ${page.url()}`,
    );

    const state = await page.evaluate(() => ({
      pageshow: window.__ttRealBfcachePageshow,
      runtimeHealthy: window.__ttMotionRuntimeHealthy,
    }));
    assert(
      state.pageshow.some((event) => event.persisted),
      `System Chrome did not restore from BFCache; reasons=${JSON.stringify(reasons)}`,
    );
    assert(state.runtimeHealthy, "BFCache-restored page lost its motion runtime");
    await openMenu(page);
    await page.locator("[data-menu-close]").click();
    await waitForMenuState(page, false);
    await context.close();
    console.log(
      `[site-e2e] real BFCache probe passed in Chrome ${await probeBrowser.version()}`,
    );
  } finally {
    await probeBrowser.close();
  }
}

async function runFailOpenRealBfcacheProbe() {
  const executablePath =
    process.env.SYSTEM_CHROME_PATH ||
    (process.platform === "win32"
      ? "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe"
      : chromium.executablePath());
  assert(
    fs.existsSync(executablePath),
    `System Chrome not found at ${executablePath}`,
  );
  const probeBrowser = await chromium.launch({
    executablePath,
    headless: true,
    ignoreDefaultArgs: ["--disable-back-forward-cache"],
  });
  const reasons = [];
  try {
    const context = await probeBrowser.newContext({
      viewport: { width: 1440, height: 900 },
    });
    await useProductionCacheHeaders(context);
    await context.addInitScript(() => {
      window.__ttFailOpenBfcachePageshow = [];
      window.addEventListener("pageshow", (event) => {
        window.__ttFailOpenBfcachePageshow.push({ persisted: event.persisted });
      });
    });
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    await cdp.send("Page.enable");
    cdp.on("Page.backForwardCacheNotUsed", (event) => reasons.push(event));
    await page.route("**/*motion.js*", (route) => route.abort("failed"));

    await page.goto(pageUrl("/advertising-products/?bfcache=fail-open"), {
      waitUntil: "load",
      timeout: 20_000,
    });
    await page.waitForFunction(() =>
      document.documentElement.classList.contains("motion-fallback"),
    );
    await page.locator("[data-menu-open]").click();
    await waitForMenuState(page, true);
    // Leaving while images still arrive lets Chrome evict the frozen page (IgnoreEventAndEvict, 9 of 92 local runs, main included).
    await page.waitForLoadState("networkidle");
    await page.goto(pageUrl("/robots.txt"), {
      waitUntil: "load",
      timeout: 20_000,
    });
    await page.goBack({ waitUntil: "commit", timeout: 20_000 });
    await page.waitForTimeout(1_000);
    assert(
      canonicalPathname(page.url()) === "/advertising-products/",
      `Fail-open BFCache probe returned to ${page.url()}`,
    );
    const state = await page.evaluate(() => ({
      pageshow: window.__ttFailOpenBfcachePageshow,
      fallback: window.__ttMotionBoot?.fallback,
      claimed: window.__ttMotionBoot?.claimed,
      dialogOpen: document.querySelector("#site-menu")?.open,
      menuOpen: document.body.classList.contains("menu-open"),
      expanded: document
        .querySelector("[data-menu-open]")
        ?.getAttribute("aria-expanded"),
    }));
    assert(
      state.pageshow.some((event) => event.persisted),
      `Fail-open page was not restored from BFCache; reasons=${JSON.stringify(reasons)}`,
    );
    assert(
      state.fallback === true &&
        state.claimed === false &&
        !state.dialogOpen &&
        !state.menuOpen &&
        state.expanded === "false",
      `Fail-open BFCache cleanup failed: ${JSON.stringify(state)}`,
    );
    await context.close();
    console.log(
      `[site-e2e] fail-open BFCache probe passed in Chrome ${await probeBrowser.version()}`,
    );
  } finally {
    await probeBrowser.close();
  }
}

async function runInternalLinkCheck() {
  const viewport = { width: 1440, height: 900 };
  await runPageCase(
    "all internal links resolve to valid routes and targets",
    { route: "/", viewport },
    async (page) => {
      const diagnostics = monitorPage(page);
      const internalLinks = [];
      const issues = [];

      for (const route of ROUTES) {
        await gotoRoute(page, route);
        const snapshot = await page.evaluate(
          ({ origin, source }) => {
            const links = [];
            const invalid = [];
            document.querySelectorAll("a[href]").forEach((anchor) => {
              const href = anchor.getAttribute("href");
              try {
                const url = new URL(href, document.baseURI);
                if (url.origin === origin) {
                  links.push({
                    source,
                    href,
                    url: url.href,
                    localeControl: anchor.matches(
                      "[data-language-option]",
                    ),
                  });
                }
              } catch (error) {
                invalid.push({
                  source,
                  href,
                  error: error instanceof Error ? error.message : String(error),
                });
              }
            });
            return {
              links,
              invalid,
              fragments: [...document.querySelectorAll('a[href*="#"]')].map(
                (anchor) => anchor.getAttribute("href"),
              ),
            };
          },
          { origin: BASE_ORIGIN, source: route },
        );
        internalLinks.push(...snapshot.links);
        issues.push(
          ...snapshot.fragments.map(
            (href) => `${route}: public fragment link remains: ${href}`,
          ),
        );
        issues.push(
          ...snapshot.invalid.map(
            ({ source, href, error }) =>
              `${source}: invalid href ${JSON.stringify(href)} (${error})`,
          ),
        );
      }

      const destinations = new Map();
      internalLinks.forEach((link) => {
        const url = new URL(link.url);
        url.hash = "";
        destinations.set(url.href, link);
      });
      for (const [url, link] of destinations) {
        const response = await page.context().request.get(url);
        if (response.status() >= 400) {
          issues.push(
            `${link.source}: ${link.href} returned HTTP ${response.status()}`,
          );
        }
        await response.dispose();
      }

      internalLinks.forEach((link) => {
        if (link.localeControl) return;
        const destination = new URL(link.url);
        const targetPath = canonicalPathname(destination.href);
        if (!CANONICAL_ROUTES.some((route) => canonicalPathname(route) === targetPath)) {
          issues.push(
            `${link.source}: ${link.href} points outside canonical routes`,
          );
        }
      });

      assert(issues.length === 0, unique(issues).join("\n"));
      assertDiagnostics(diagnostics);
    },
  );
}

async function runLanguagePersistenceCheck() {
  const viewport = { width: 390, height: 844 };
  await runPageCase(
    "VI EN contract changes and persists on all routes",
    { route: "/", viewport },
    async (page) => {
      const diagnostics = monitorPage(page);
      for (const route of ROUTES) {
        const routeWithState = route === "/" ? "/?locale=test" : route;
        const englishRoute = routeWithState.replace(/^\//, "/en/");
        await gotoRoute(page, routeWithState);
        await page.waitForFunction(
          () => document.documentElement.lang === "vi",
          null,
          { timeout: 3_000 },
        );

        const initial = await page.evaluate(() => {
          const leaf = [...document.querySelectorAll("main [data-en]")].find(
            (element) =>
              !element.closest(".hero-kicker, [data-motion-words], [data-motion-lines]") &&
              !element.matches(".hero-word"),
          );
          return {
            // The full menu splits small/large titles; a link's full name is the aria-label.
            projectLabels: [
              document
                .querySelector('[data-site-header] a[href="/advertising-products/"]')
                ?.textContent,
              document
                .querySelector('#site-menu .menu-group__title[href="/advertising-products/"]')
                ?.getAttribute("aria-label"),
            ].map((label) => label?.replace(/\s+/g, " ").trim()),
            title: document.title,
            meta: document.querySelector('meta[name="description"]')?.getAttribute("content"),
            text: leaf?.textContent?.replace(/\s+/g, " ").trim(),
          };
        });
        assert(
          initial.projectLabels.every(
            (label) => label === "Sản phẩm Quảng cáo",
          ),
          `${route}: Vietnamese project/product navigation labels differ`,
        );
        await gotoRoute(page, englishRoute);
        await page.waitForFunction(
          () => document.documentElement.lang === "en",
          null,
          { timeout: 3_000 },
        );
        const translated = await page.evaluate(() => {
          const meta = document.querySelector('meta[name="description"][data-en-content]');
          const text = [...document.querySelectorAll("main [data-en]")].find(
            (element) =>
              !element.closest(".hero-kicker, [data-motion-words], [data-motion-lines]") &&
              !element.matches(".hero-word"),
          );
          const image = document.querySelector("img[data-en-alt]");
          const labelled = document.querySelector("[data-en-aria-label]");
          return {
            // The full menu splits small/large titles; a link's full name is the aria-label.
            projectLabels: [
              document
                .querySelector('[data-site-header] a[href="/en/advertising-products/"]')
                ?.textContent,
              document
                .querySelector('#site-menu .menu-group__title[href="/en/advertising-products/"]')
                ?.getAttribute("aria-label"),
            ].map((label) => label?.replace(/\s+/g, " ").trim()),
            title: document.title,
            meta: meta?.getAttribute("content"),
            text: text?.textContent?.replace(/\s+/g, " ").trim(),
            expectedText: text?.dataset.en?.replace(/\s+/g, " ").trim(),
            alt: image?.getAttribute("alt"),
            expectedAlt: image?.dataset.enAlt,
            aria: labelled?.getAttribute("aria-label"),
            expectedAria: labelled?.dataset.enAriaLabel,
          };
        });
        assert(
          translated.title !== initial.title,
          `${route}: title did not translate`,
        );
        assert(
          translated.projectLabels.every(
            (label) => label === "Advertising products",
          ),
          `${route}: English project/product navigation labels differ`,
        );
        assert(
          translated.text !== initial.text &&
            translated.text === translated.expectedText,
          `${route}: visible copy did not translate`,
        );
        assert(
          translated.meta && translated.meta !== initial.meta,
          `${route}: meta description did not translate`,
        );
        assert(
          translated.alt === translated.expectedAlt,
          `${route}: image alt did not translate`,
        );
        assert(
          translated.aria === translated.expectedAria,
          `${route}: aria-label did not translate`,
        );
        if (route === "/") {
          const retainedState = await page.evaluate(() => ({ search: location.search, hash: location.hash }));
          assert(retainedState.search === "?locale=test" && retainedState.hash === "", `${route}: locale switch lost query or retained a fragment`);
        }

        await page.reload({ waitUntil: "domcontentloaded" });
        await waitForLoadedDocument(page);
        await page.waitForFunction(
          () => document.documentElement.lang === "en",
          null,
          { timeout: 3_000 },
        );
        const localeState = await page.locator("#site-menu").evaluate((dialog) => ({
          options: [...dialog.querySelectorAll("[data-language-option]")].map(
            (option) => option.dataset.languageOption,
          ),
          current: dialog
            .querySelector('[data-language-option][aria-current="true"]')
            ?.getAttribute("data-language-option"),
        }));
        assert(
          localeState.current === "en" &&
            JSON.stringify(localeState.options) === JSON.stringify(["vi", "en"]),
          `${route}: menu-owned English state did not persist across reload`,
        );
        await gotoRoute(page, routeWithState);
        assert((await page.evaluate(() => document.documentElement.lang)) === "vi", `${route}: locale toggle did not return to Vietnamese route`);
      }
      assertDiagnostics(diagnostics);
    },
  );
}

async function runLanguageScrollRetentionCheck() {
  const viewport = { width: 390, height: 844 };
  await runPageCase(
    "locale switch reloads the target page like F5: top, full intro, no history entry",
    { route: "/residential/?qa=scroll", viewport },
    async (page) => {
      const diagnostics = monitorPage(page);
      // Owner 2026-11-08 (site-shell R5): switching language reruns all motion like F5, i.e. reloads the destination page.
      const switchLocale = async (expectedUrl) => {
        const expectedLanguage = expectedUrl.startsWith("/en/") ? "en" : "vi";
        const before = await page.evaluate(() => ({
          historyIndex: navigation.currentEntry.index,
          scrollY: window.scrollY,
          timeOrigin: performance.timeOrigin,
        }));
        await page.evaluate(() => {
          document.querySelector("[data-site-header]")?.classList.remove("is-hidden");
          document.querySelector("[data-menu-open]")?.click();
        });
        await waitForMenuState(page, true);
        await waitForMenuVisualState(page);
        await Promise.all([
          page.waitForEvent("load", { timeout: 10_000 }),
          page
            .locator(`#site-menu [data-language-option="${expectedLanguage}"]`)
            .evaluate((button) => button.click()),
        ]);
        assert(
          (await page.evaluate(() => `${location.pathname}${location.search}${location.hash}`)) === expectedUrl,
          `Locale switch landed on the wrong URL (expected ${expectedUrl})`,
        );
        await page.waitForFunction(
          () =>
            window.TruongThinhMotion &&
            !document.documentElement.classList.contains("route-enter") &&
            !document.body.classList.contains("is-transitioning"),
          null,
          { timeout: 8_000 },
        );
        const after = await page.evaluate(() => ({
          historyIndex: navigation.currentEntry.index,
          language: document.documentElement.lang,
          scrollY: window.TruongThinhMotion.getLogicalScroll(),
          stored: localStorage.getItem("tt-lang"),
          timeOrigin: performance.timeOrigin,
        }));
        assert(
          after.timeOrigin !== before.timeOrigin &&
            after.historyIndex === before.historyIndex &&
            after.language === expectedLanguage &&
            after.stored === expectedLanguage &&
            after.scrollY <= 1 &&
            before.scrollY > 100,
          `Locale switch did not reload the page from the top like F5: ${JSON.stringify({ before, after })}`,
        );
      };
      const scrollDown = async () => {
        await page.evaluate(() => {
          document.documentElement.style.scrollBehavior = "auto";
          window.scrollTo(0, Math.min(1_700, document.documentElement.scrollHeight - innerHeight));
        });
        await page.waitForFunction(() => window.scrollY > 100);
      };

      await gotoRoute(page, "/residential/?qa=scroll");
      await scrollDown();
      await switchLocale("/en/residential/?qa=scroll");
      await scrollDown();
      await switchLocale("/residential/?qa=scroll");

      const routeTimeOrigin = await page.evaluate(() => performance.timeOrigin);
      const routeLink = await findRouteLink(
        page,
        "[data-site-header]",
        "/commercial/",
      );
      await Promise.all([
        waitForPath(page, "/commercial/"),
        routeLink.evaluate((link) => link.click()),
      ]);
      assert(
        (await page.evaluate(() => performance.timeOrigin)) === routeTimeOrigin &&
          (await page.evaluate(() => document.documentElement.lang)) === "vi",
        "Locale reload broke the next Barba route navigation",
      );
      assertDiagnostics(diagnostics);
    },
  );
}

async function runLocaleResponsivePreferenceChecks() {
  for (const testCase of [
    {
      label: "desktop smooth scroll",
      reducedMotion: "no-preference",
      viewport: { width: 1440, height: 900 },
    },
    {
      label: "mobile reduced motion",
      reducedMotion: "reduce",
      viewport: { width: 390, height: 844 },
    },
  ]) {
    await runPageCase(
      `locale switch reloads like F5 ${testCase.label}`,
      {
        route: "/residential/?qa=locale-mode",
        viewport: testCase.viewport,
        reducedMotion: testCase.reducedMotion,
      },
      async (page) => {
        const diagnostics = monitorPage(page);
        await gotoRoute(page, "/residential/?qa=locale-mode");
        if (testCase.viewport.width >= 981) {
          await page.mouse.move(
            Math.floor(testCase.viewport.width / 2),
            Math.floor(testCase.viewport.height / 2),
          );
          await page.mouse.wheel(0, 1_200);
          await page.waitForTimeout(900);
        } else {
          await page.evaluate(() => window.scrollTo(0, 1_200));
          await page.waitForTimeout(120);
        }
        const before = await page.evaluate(() => ({
          historyIndex: navigation.currentEntry.index,
          scrollY: window.TruongThinhMotion.getLogicalScroll(),
          timeOrigin: performance.timeOrigin,
        }));
        await page.evaluate(() => {
          document.querySelector("[data-site-header]")?.classList.remove("is-hidden");
          document.querySelector("[data-menu-open]")?.click();
        });
        await waitForMenuState(page, true);
        // Switching language reloads the destination page like F5 (site-shell R5): back to the page top, intro reruns.
        await Promise.all([
          page.waitForEvent("load", { timeout: 10_000 }),
          page
            .locator('#site-menu [data-language-option="en"]')
            .evaluate((link) => link.click()),
        ]);
        await page.waitForFunction(
          () =>
            window.TruongThinhMotion &&
            location.pathname === "/en/residential/" &&
            document.documentElement.lang === "en" &&
            !document.documentElement.classList.contains("route-enter") &&
            !document.body.classList.contains("is-transitioning"),
          null,
          { timeout: 8_000 },
        );
        const after = await page.evaluate(() => ({
          historyIndex: navigation.currentEntry.index,
          scrollY: window.TruongThinhMotion.getLogicalScroll(),
          search: location.search,
          timeOrigin: performance.timeOrigin,
        }));
        assert(
          after.timeOrigin !== before.timeOrigin &&
            after.historyIndex === before.historyIndex &&
            after.search === "?qa=locale-mode" &&
            before.scrollY > 20 &&
            after.scrollY <= 1,
          `${testCase.label} did not reload from the top like F5: ${JSON.stringify({ before, after })}`,
        );
        assertDiagnostics(diagnostics);
      },
    );
  }
}

async function runSsrCmsHydrationCheck(cases = SSR_CMS_HYDRATION_CASES) {
  const viewport = { width: 390, height: 844 };
  for (const expected of cases) {
    await runPageCase(
      `SSR CMS survives hydration ${routeSlug(expected.route)}`,
      { route: expected.route, viewport },
      async (page) => {
        const diagnostics = monitorPage(page);
        await gotoRoute(page, expected.route);
        const rendered = await page.evaluate(() => {
          const hero = document.querySelector(".hero");
          const normalize = (value) => value.replace(/\s+/g, " ").trim();
          const navigationLabel = (selector) => {
            const link = [...document.querySelectorAll(selector)].find((node) =>
              new URL(node.href).pathname.endsWith("/advertising-products/"),
            );
            const label = link?.matches("[data-vi], [data-en]")
              ? link
              : link?.querySelector("[data-vi], [data-en]");
            // The full menu splits small/large titles: a link's full name is in aria-label.
            return normalize(link?.getAttribute("aria-label") || label?.textContent || link?.textContent || "");
          };
          const title = document.querySelector("title[data-en]");
          const description = document.querySelector('meta[name="description"]');
          return {
            locale: document.documentElement.lang,
            title: document.title,
            sourceTitle: title?.dataset.en,
            description: description?.getAttribute("content"),
            sourceDescription: description?.dataset.enContent,
            kicker: normalize(hero?.querySelector(".hero-kicker")?.textContent || ""),
            heroTitle: normalize(hero?.querySelector("h1")?.textContent || ""),
            motto: normalize(hero?.querySelector("[data-cms=\"hero.motto\"]")?.textContent || ""),
            headerLabel: navigationLabel("[data-site-header] a[href]"),
            menuLabel: navigationLabel("#site-menu .menu-group a[href]"),
          };
        });
        assert(rendered.locale === expected.locale, `${expected.route}: wrong rendered locale`);
        // This case proves D1 SSR beats the static fallback; only the CMS Worker with D1 serves it
        // (cms.md, CMS dormant). On the static preview, the static data-en copy must stay alive instead.
        if (expected.requiresStaticFallbackMismatch && process.env.TT_E2E_D1 !== "1") {
          assert(
            rendered.title === rendered.sourceTitle && rendered.description === rendered.sourceDescription,
            `${expected.route}: static title or description was replaced after hydration`,
          );
          assertDiagnostics(diagnostics);
          return;
        }
        assert(rendered.title === expected.title, `${expected.route}: D1 title was replaced after hydration`);
        assert(rendered.description === expected.description, `${expected.route}: D1 description was replaced after hydration`);
        if (expected.kicker) {
          assert(rendered.kicker === expected.kicker, `${expected.route}: D1 hero kicker was replaced after hydration`);
        }
        if (expected.motto) {
          assert(rendered.motto === expected.motto, `${expected.route}: D1 hero motto was replaced after hydration`);
        }
        if (expected.heroTitle) {
          assert(rendered.heroTitle === expected.heroTitle, `${expected.route}: D1 hero title was replaced after hydration`);
        }
        if (expected.navigationLabel) {
          assert(
            rendered.headerLabel === expected.navigationLabel && rendered.menuLabel === expected.navigationLabel,
            `${expected.route}: header or full-menu label escaped its entity text`,
          );
        }
        if (expected.requiresStaticFallbackMismatch) {
          assert(
            rendered.sourceTitle !== expected.title && rendered.sourceDescription !== expected.description,
            `${expected.route}: assertion still relies on static data-en fallback values`,
          );
        }
        assertDiagnostics(diagnostics);
      },
    );
  }
}

async function runMenuChecks() {
  for (const viewport of [
    { width: 390, height: 844 },
    { width: 768, height: 900 },
    { width: 1024, height: 900 },
    { width: 1440, height: 900 },
  ]) {
    await runPageCase(
      `menu open close and route click ${viewport.width}x${viewport.height}`,
      { route: "/", viewport },
      async (page) => {
        const diagnostics = monitorPage(page);
        await gotoRoute(page, "/?locale=test");
        await restoreHeaderForMenu(page);
        await page.evaluate(() => {
          window.__menuLanguageOpacityTransitions = [];
          document
            .querySelectorAll("#site-menu .menu-language [data-language-option]")
            .forEach((link) => {
              ["transitionrun", "transitionstart", "transitionend", "transitioncancel"].forEach((type) => {
                link.addEventListener(type, (event) => {
                  if (event.propertyName === "opacity") {
                    window.__menuLanguageOpacityTransitions.push(`${type}:${event.propertyName}`);
                  }
                });
              });
            });
        });
        // Espacio's order (owner 2026-12-24, site-shell R4): copy comes in while the shutters still cover, only over a column already white.
        const opening = await page.locator("#site-menu").evaluate(async (dialog) => {
          const shutters = [...dialog.querySelectorAll(".menu-shutters i")];
          const copy = [...dialog.querySelectorAll(
            ".menu-brand, .menu-appointment, .menu-group__number, .menu-group__title, .menu-option, .menu-close__icon",
          )];
          const early = new Set();
          let partial = 0;
          document.querySelector("[data-menu-open]").click();
          for (;;) {
            await new Promise(requestAnimationFrame);
            const columns = shutters.map((shutter) => shutter.getBoundingClientRect()).filter((column) => column.width);
            if (columns.every((column) => column.bottom >= window.innerHeight - 1)) break;
            partial += 1;
            copy.filter((element) => element.checkVisibility({ checkOpacity: true })).forEach((element) => {
              const rect = element.getBoundingClientRect();
              const x = (rect.left + rect.right) / 2;
              const column = columns.find(({ left, right }) => x >= left && x <= right);
              if (column && Math.min(rect.bottom, window.innerHeight) > column.bottom + 1) early.add(element.getAttribute("class"));
            });
          }
          return { partial, early: [...early] };
        });
        assert(opening.partial > 0, `${viewport.width}x${viewport.height}: menu background never covered step by step`);
        assert(
          opening.early.length === 0,
          `${viewport.width}x${viewport.height}: menu copy appeared outside the white background ${opening.early.join(",")}`,
        );
        await waitForMenuState(page, true);
        await waitForMenuVisualState(page);
        const menuContract = await page.locator("#site-menu").evaluate((dialog) => ({
          closeText: dialog
            .querySelector("[data-menu-close]")
            ?.textContent?.trim(),
          titles: [...dialog.querySelectorAll(".menu-group__title")].map((link) => link.getAttribute("href")),
          childGroupCount: dialog.querySelectorAll(".menu-group__links").length,
          childItemCount: dialog.querySelectorAll(".menu-option").length,
          titleFontSizes: [...dialog.querySelectorAll(".menu-group__title")].map(
            (link) => Number.parseFloat(getComputedStyle(link).fontSize),
          ),
          fragmentLinkCount: [...dialog.querySelectorAll("a")].filter((link) => link.hash).length,
          dividers: [...dialog.querySelectorAll(".menu-group")].map((group) => {
            const rect = group.getBoundingClientRect();
            const style = getComputedStyle(group, "::after");
            return {
              height: rect.height,
              dividerHeight: Number.parseFloat(style.height) || 0,
              dividerDisplay: style.display,
            };
          }),
          fitsViewport: (() => {
            const rect = dialog.getBoundingClientRect();
            return rect.left >= -1 && rect.top >= -1 && rect.right <= window.innerWidth + 1 && rect.bottom <= window.innerHeight + 1;
          })(),
          scrollSize: `${dialog.scrollWidth}x${dialog.scrollHeight}/${window.innerWidth}x${window.innerHeight}`,
          overlaps: (() => {
            const links = [...dialog.querySelectorAll(".menu-group__title, .menu-option")];
            const overlaps = [];
            for (let index = 0; index < links.length; index += 1) {
              const first = links[index].getBoundingClientRect();
              for (let next = index + 1; next < links.length; next += 1) {
                const second = links[next].getBoundingClientRect();
                const overlapX = Math.min(first.right, second.right) - Math.max(first.left, second.left);
                const overlapY = Math.min(first.bottom, second.bottom) - Math.max(first.top, second.top);
                if (overlapX > 0.5 && overlapY > 0.5) overlaps.push(`${index}:${next}`);
              }
            }
            return overlaps;
          })(),
          languageOpacityTransitions: window.__menuLanguageOpacityTransitions || [],
          brandParity: (() => {
            const measure = (root) => {
              const lockup = root.querySelector(".brand-lockup");
              const dimensions = (element) => {
                const rect = element.getBoundingClientRect();
                return [rect.x, rect.y, rect.width, rect.height];
              };
              return {
                host: dimensions(root),
                lockup: dimensions(lockup),
                pathCount: lockup.querySelectorAll(".brand-lockup__mark path").length,
                textCount: lockup.querySelectorAll("text").length,
                hasUse: Boolean(lockup.querySelector("use")),
              };
            };
            return {
              header: measure(document.querySelector("#header-logo")),
              menu: measure(dialog.querySelector(".menu-brand")),
            };
          })(),
        }));
        assert(
          menuContract.closeText === "",
          `${viewport.width}x${viewport.height}: close control must be icon-only`,
        );
        const desktopLogo = viewport.width > 1200;
        const expectedHeaderWidth = expectedBrandHeaderWidth(viewport.width);
        const expectedHeaderHeight = expectedBrandHeaderHeight(viewport.width);
        const expectedMenuHostWidth = desktopLogo ? 260.981741 : 230.299324;
        const expectedMenuLockupWidth = expectedMenuHostWidth;
        const expectedMenuHeight = desktopLogo ? 67.515625 : 59.578125;
        // `.brand` aligns to start in the header row (style.css), so the lockup sits above the top padding.
        const headerPadding = desktopLogo ? 35 : viewport.width <= 750 ? 15 : 25;
        // Phones: top 20px (owner 2026-12-13, #1430); sides 20px from 340px, 15px below (owner 2026-11-30).
        const phoneHeader = viewport.width <= 750;
        const expectedHeaderPosition = [
          phoneHeader && viewport.width >= 340 ? 20 : headerPadding,
          phoneHeader ? 20 : headerPadding,
        ];
        const expectedMenuPosition = [desktopLogo ? 35 : 25, desktopLogo ? 35 : 25];
        assert(
          menuContract.brandParity.header.pathCount === 4 &&
            menuContract.brandParity.menu.pathCount === 4 &&
            menuContract.brandParity.header.textCount === 0 &&
            menuContract.brandParity.menu.textCount === 0 &&
            !menuContract.brandParity.header.hasUse &&
            !menuContract.brandParity.menu.hasUse &&
            menuContract.brandParity.header.host.every(
              (value, index) =>
                Math.abs(
                  value -
                    [
                      ...expectedHeaderPosition,
                      expectedHeaderWidth,
                      expectedHeaderHeight,
                    ][index],
                ) <= 0.25,
            ) &&
            menuContract.brandParity.menu.host.every(
              (value, index) =>
                Math.abs(
                  value -
                    [
                      ...expectedMenuPosition,
                      expectedMenuHostWidth,
                      expectedMenuHeight,
                    ][index],
                ) <= 0.25,
            ) &&
            menuContract.brandParity.header.host.every(
              (value, index) =>
                Math.abs(
                  value - menuContract.brandParity.header.lockup[index],
                ) <= 0.1,
            ) &&
            menuContract.brandParity.menu.lockup.every(
              (value, index) =>
                Math.abs(
                  value -
                    [
                      ...expectedMenuPosition,
                      expectedMenuLockupWidth,
                      expectedMenuHeight,
                    ][index],
                ) <= 0.25,
            ) &&
            menuContract.brandParity.menu.host.slice(0, 2).every(
                (value, index) =>
                  Math.abs(
                    value - menuContract.brandParity.menu.lockup[index],
                  ) <= 0.1,
            ),
          `${viewport.width}x${viewport.height}: header or full-menu lockup differs from live Espacio geometry ${JSON.stringify(menuContract.brandParity)}`,
        );
        assert(
          // Six groups (site-shell R4); projects and featured advertising groups follow menu.json, so child items are only bounded below.
          menuContract.childGroupCount === 6 &&
            menuContract.childItemCount >= 20 &&
            menuContract.fragmentLinkCount === 0 &&
            JSON.stringify(menuContract.titles) === JSON.stringify([
              "/residential/",
              "/commercial/",
              "/projects/",
              "/advertising-products/",
              "/news/",
              "/about/",
            ]),
          `${viewport.width}x${viewport.height}: menu groups or non-fragment child routes do not match the contract`,
        );
        // Columns 3/2/1 (site-shell R4): the last group in each row has no divider.
        const dividerIndexes = viewport.width >= 961
          ? [0, 1, 3, 4]
          : viewport.width >= 579
            ? [0, 2, 4]
            : [];
        assert(
          menuContract.dividers.every(({ height, dividerHeight, dividerDisplay }, index) =>
            dividerIndexes.includes(index)
              ? dividerDisplay !== "none" && Math.abs(height - dividerHeight) <= 1
              : dividerDisplay === "none" || dividerHeight <= 0.1,
          ),
          `${viewport.width}x${viewport.height}: menu dividers do not span their full grid rows`,
        );
        assert(
          menuContract.fitsViewport,
          `${viewport.width}x${viewport.height}: menu overflows viewport ${menuContract.scrollSize}`,
        );
        assert(
          menuContract.overlaps.length === 0,
          `${viewport.width}x${viewport.height}: settled menu links overlap ${menuContract.overlaps.join(",")}`,
        );
        assert(
          menuContract.titleFontSizes.length === 6 &&
            menuContract.titleFontSizes.every((size) => Math.abs(size - 28.8) <= 0.1),
          `${viewport.width}x${viewport.height}: menu title size drifted from 28.8px (1.8rem) ${JSON.stringify(menuContract.titleFontSizes)}`,
        );
        assert(
          menuContract.languageOpacityTransitions.length === 0,
          `${viewport.width}x${viewport.height}: language options emitted CSS opacity transitions ${menuContract.languageOpacityTransitions.join(",")}`,
        );
        await Promise.all([
          waitForCanonicalPath(page, "/en/"),
          page.locator('[data-language-option="en"]').evaluate((link) => link.click()),
        ]);
        await waitForLoadedDocument(page);
        assert((await page.evaluate(() => document.documentElement.lang)) === "en", "menu locale control did not navigate to English");
        assert((await page.evaluate(() => `${location.search}${location.hash}`)) === "?locale=test", "menu locale control lost query or retained a fragment");
        await openMenu(page);
        await Promise.all([
          waitForCanonicalPath(page, "/"),
          page.locator('[data-language-option="vi"]').evaluate((link) => link.click()),
        ]);
        await waitForLoadedDocument(page);
        assert((await page.evaluate(() => document.documentElement.lang)) === "vi", "menu locale control did not navigate to Vietnamese");
        assert((await page.evaluate(() => `${location.search}${location.hash}`)) === "?locale=test", "menu locale control did not retain query or clear the fragment");
        await openMenu(page);
        const routeLink = await findRouteLink(page, "#site-menu", "/residential/");
        await clickRouteLink(page, routeLink, "/residential/");
        await openMenu(page);
        const currentTitle = page.locator(
          '#site-menu .menu-group__title[aria-current="page"]',
        );
        assert(
          (await currentTitle.count()) === 1,
          `${viewport.width}x${viewport.height}: menu must expose one current title`,
        );
        const currentUrl = page.url();
        const mainFrameNavigations = [];
        const captureNavigation = (request) => {
          if (request.isNavigationRequest() && request.frame() === page.mainFrame()) {
            mainFrameNavigations.push(request.url());
          }
        };
        page.on("request", captureNavigation);
        await currentTitle.focus();
        await page.keyboard.press("Enter");
        await page.waitForTimeout(1_900);
        page.off("request", captureNavigation);
        // Shell R6: the current parent title returns to the top in place and closes the menu.
        const currentTitleState = await page.locator("#site-menu").evaluate(
          (dialog) => ({
            open: dialog.open,
            bodyOpen: document.body.classList.contains("menu-open"),
            scrollY: window.scrollY,
          }),
        );
        assert(
          page.url() === currentUrl &&
            mainFrameNavigations.length === 0 &&
            !currentTitleState.open &&
            !currentTitleState.bodyOpen &&
            currentTitleState.scrollY <= 1,
          `${viewport.width}x${viewport.height}: current menu title reloaded the page or did not return to the top: ${JSON.stringify(currentTitleState)}`,
        );
        await openMenu(page);
        const crossRouteTitle = await findRouteLink(
          page,
          "#site-menu",
          "/commercial/",
        );
        await crossRouteTitle.focus();
        await Promise.all([
          waitForCanonicalPath(page, "/commercial/"),
          page.keyboard.press("Enter"),
        ]);
        await waitForLoadedDocument(page);
        assertDiagnostics(diagnostics);
      },
    );
  }
}

// Main-grid expectation on the runtime path (masonry-live-layout R1, R2): packLive for the visit seed on the width's band, placed
// by replayLayout; a width no band covers or a failed replay means stackLayout. Related masonry keeps compileMasonryLayout.
async function expectedGridLayout({ artifact, filter = "all", layoutViewportWidth, seed }) {
  const { bandKey, replayLayout, stackLayout } = await import(pathToFileURL(path.join(SITE_ROOT, "masonry/replay.mjs")).href);
  const { LAYOUT_BANDS, livePool, packLive } = await import(pathToFileURL(path.join(SITE_ROOT, "masonry/pack.mjs")).href);
  const { filterRank, matchesFilter, normalizeMasonrySettings } = await import(pathToFileURL(path.join(SITE_ROOT, "masonry/layout.mjs")).href);
  const { shuffleWithSeed } = await import(pathToFileURL(path.join(SITE_ROOT, "masonry/random-order.mjs")).href);
  const band = LAYOUT_BANDS.find(({ key }) => key === bandKey(layoutViewportWidth));
  const settings = normalizeMasonrySettings(artifact.settings);
  const replayed = band && replayLayout({
    entries: packLive({ pool: livePool(artifact.cards, filter), band, seed, filter }), cards: artifact.cards, layoutViewportWidth, filter, settings,
  });
  return replayed || stackLayout({
    order: shuffleWithSeed(artifact.cards.filter((card) => matchesFilter(card, filter)), seed, `grid:${filter}`).sort((left, right) => filterRank(left, filter) - filterRank(right, filter)),
    layoutViewportWidth, filter, settings,
  });
}

// Masonry R4/R7: the runtime window is the organic layout seeded for this visit.
async function advertisingWindowIds(page, filter) {
  return (await advertisingWindow(page, filter)).map(({ id }) => id);
}

// `width` computes the window for a layout viewport that the page has not been resized to yet.
async function advertisingWindow(page, filter, width = null) {
  const { ADVERTISING_CATALOG_ARTIFACT: artifact } = await import(pathToFileURL(path.join(__dirname, "..", "..", ".site-output", "advertising-products", "catalog-artifact.mjs")).href);
  const { getVirtualWindow } = await import(pathToFileURL(path.join(SITE_ROOT, "masonry/layout.mjs")).href);
  const state = await page.evaluate(() => ({
    seed: window.TruongThinhMasonry.getBrowseState().seed,
    layoutViewportWidth: document.documentElement.clientWidth,
    scrollTop: Math.max(0, -document.querySelector("[data-project-grid]").getBoundingClientRect().top),
    viewportHeight: innerHeight,
  }));
  const geometry = await expectedGridLayout({ artifact, filter, layoutViewportWidth: width ?? state.layoutViewportWidth, seed: state.seed });
  return getVirtualWindow(geometry, { scrollTop: state.scrollTop, viewportHeight: state.viewportHeight, overscan: state.viewportHeight })
    .items.map((placement) => ({ id: placement.card.id, x: placement.x, y: placement.y }));
}

// Sample the masonry morph inside the page, timing from the triggering event: one CDP round trip under heavy load can be longer than
// the 0.4s slide, so a sample taken from the test side would only see settled cards. `fromMotion`: time from the first frame the card has a
// transform (slide starts), since a busy runner may not have built the new layout 20ms after the click.
const armMorphSamples = (page, { event = "click", delays, id = null, notCategory = null, fromMotion = false }) => page.evaluate(
  ({ event, delays, id, notCategory, fromMotion }) => {
    const grid = document.querySelector("[data-project-grid]");
    let pickedId = id;
    const sample = () => {
      const tile = pickedId
        ? grid.querySelector(`[data-masonry-card="${pickedId}"]`)
        : [...grid.querySelectorAll(".masonry-card")].find((item) => !item.hidden && item.dataset.masonryCategory !== notCategory);
      pickedId ||= tile?.dataset.masonryCard;
      const style = tile ? getComputedStyle(tile) : null;
      const rect = tile?.getBoundingClientRect();
      const gridRect = grid.getBoundingClientRect();
      // The card's slide (Web Animation, masonry-live-layout R7) in the shape of a CSS transition.
      const slide = tile?.getAnimations().find((animation) => animation.id === "masonry-slide")?.effect.getTiming();
      return {
        id: pickedId,
        delay: `${(slide?.delay || 0) / 1000}s`,
        duration: `${(slide?.duration || 0) / 1000}s`,
        property: slide ? "transform" : "none",
        transform: style?.transform,
        left: Number.parseFloat(style?.left || "0"),
        top: Number.parseFloat(style?.top || "0"),
        visualLeft: rect ? rect.left - gridRect.left : null,
        visualTop: rect ? rect.top - gridRect.top : null,
      };
    };
    window.__ttMorphSamples = new Promise((resolve) => {
      (event === "click" ? document : window).addEventListener(event, () => {
        const samples = [];
        // The rail click builds in the task after the click (masonry-live-layout R7): a sample waits, up to 1s, for its card to exist.
        const sampleWhenBuilt = (index, until = performance.now() + 1_000) => {
          const value = sample();
          if (value.visualLeft === null && performance.now() < until) return void requestAnimationFrame(() => sampleWhenBuilt(index, until));
          samples[index] = value;
          if (samples.filter(Boolean).length === delays.length) resolve(samples);
        };
        const start = () => delays.forEach((delay, index) => setTimeout(() => sampleWhenBuilt(index), delay));
        if (!fromMotion) return start();
        // If it has not slid after 1.5s, sample anyway so the assert reports the card that stood still.
        const deadline = performance.now() + 1_500;
        const wait = () => {
          const transform = sample().transform;
          if ((transform && transform !== "none") || performance.now() > deadline) start();
          else requestAnimationFrame(wait);
        };
        requestAnimationFrame(wait);
      }, { capture: true, once: true });
    });
  },
  { event, delays, id, notCategory, fromMotion },
);
const readMorphSamples = (page) => page.evaluate(() => window.__ttMorphSamples);

async function runAdvertisingFilterCheck() {
  // Slide timing and paths are motion (owner baseline): they assert only in the soft gate; the filter end state is hard.
  const { SOFT } = await import("./harness.mjs");
  const viewport = { width: 1440, height: 900 };
  await runPageCase(
    "advertising filter hides and reflows",
    { route: "/advertising-products/", viewport },
    async (page) => {
      const diagnostics = monitorPage(page);
      await gotoRoute(page, "/advertising-products/");
      await page.waitForFunction(
        () => document.querySelectorAll("[data-project-grid] .masonry-card").length > 0,
        null,
        { timeout: 3_000 },
      );
      // At the top the floating search bar covers the filter rail, so a click would first scroll the page and mount more cards than the
      // measured cohort: bring the rail to the upper part of the view before measuring.
      await page.evaluate(() => {
        const rail = document.querySelector('[data-masonry-filter="all"]').getBoundingClientRect();
        window.scrollTo({ top: scrollY + rail.top - 200, behavior: "instant" });
      });
      // The first window keeps mounting while the page settles (fonts, hero, catalog restore); measure the cohort once the set of mounted
      // cards has held still for 600ms.
      await page.waitForFunction(() => {
        const ids = [...document.querySelectorAll("[data-project-grid] .masonry-card")].map((tile) => tile.dataset.masonryCard).join();
        const now = performance.now();
        if (window.__ttCohortIds !== ids) Object.assign(window, { __ttCohortIds: ids, __ttCohortSince: now });
        return now - window.__ttCohortSince >= 600;
      }, null, { timeout: 8_000, polling: 100 });
      const before = await page.locator("[data-project-grid]").evaluate((grid) => ({
        height: grid.getBoundingClientRect().height,
        tiles: [...grid.querySelectorAll("[data-masonry-category]")].map(
          (tile) => {
            const rect = tile.getBoundingClientRect();
            const gridRect = grid.getBoundingClientRect();
            return {
              id: tile.dataset.masonryCard,
              category: tile.dataset.masonryCategory,
              left: rect.left - gridRect.left,
              top: rect.top - gridRect.top,
              transform: getComputedStyle(tile).transform,
            };
          },
        ),
      }));
      // Random order per visit, so picking an already-mounted card also opens its own filter's window.
      const categories = ["displays-booths", "mobile-retail", "signage", "office-signs", "led-displays", "printing-decals"];
      const windows = {};
      for (const category of categories) windows[category] = await advertisingWindow(page, category);
      // A card that stays at its old spot in the filter layout has no morph to measure; pick a card that must move.
      const survivorTile = before.tiles.find((tile) => windows[tile.category]?.some((entry) =>
        entry.id === tile.id && Math.hypot(entry.x - tile.left, entry.y - tile.top) > 2));
      assert(survivorTile, `No mounted card survives into its filter window: ${JSON.stringify(windows)}`);
      const survivorId = survivorTile.id;
      const filterSlug = survivorTile.category;
      await page.evaluate(() => {
        const grid = document.querySelector("[data-project-grid]");
        const snapshots = [];
        const capture = () => snapshots.push([...grid.querySelectorAll(".masonry-card")].map((tile) => tile.dataset.masonryCard));
        const observer = new MutationObserver(capture);
        observer.observe(grid, { childList: true });
        capture();
        window.__ttCohortProbe = { snapshots, observer };
        window.__ttAdvertisingFilterLayout = new Promise((resolve) => {
          window.addEventListener("site:layout", resolve, { once: true });
        });
      });
      await armMorphSamples(page, { delays: [0, 160], id: survivorId, fromMotion: true });
      await page.locator(`[data-masonry-filter="${filterSlug}"]`).click();
      await page.waitForFunction(
        (slug) => {
          return (
            document
              .querySelector(`[data-masonry-filter="${slug}"]`)
              ?.getAttribute("aria-current") === "true"
          );
        },
        filterSlug,
        { timeout: 3_000 },
      );
      const captureTrajectory = () => page.locator("[data-project-grid]").evaluate((grid, id) => {
        const tile = grid.querySelector(`[data-masonry-card="${id}"]`);
        const style = tile ? getComputedStyle(tile) : null;
        const rect = tile?.getBoundingClientRect();
        const gridRect = grid.getBoundingClientRect();
        const slide = tile?.getAnimations().find((animation) => animation.id === "masonry-slide")?.effect.getTiming();
        return {
          delay: `${(slide?.delay || 0) / 1000}s`,
          duration: `${(slide?.duration || 0) / 1000}s`,
          property: slide ? "transform" : "none",
          transform: style?.transform,
          left: Number.parseFloat(style?.left || "0"),
          top: Number.parseFloat(style?.top || "0"),
          visualLeft: rect ? rect.left - gridRect.left : null,
          visualTop: rect ? rect.top - gridRect.top : null,
        };
      }, survivorId);
      const [origin, during] = await readMorphSamples(page);
      if (SOFT) assert(
        during.duration?.split(",").some((value) => Math.abs(Number.parseFloat(value) - 0.4) < 0.01) &&
          during.delay?.split(",").every((value) => Math.abs(Number.parseFloat(value)) < 0.01) &&
          during.property?.includes("transform") &&
          during.transform &&
          during.transform !== "none",
        `Slide did not morph the filter survivor ${survivorId}: ${JSON.stringify({ origin, during })}`,
      );
      await page.evaluate(() => window.__ttAdvertisingFilterLayout);
      await page.waitForTimeout(450);
      const settledTrajectory = await captureTrajectory();
      await page.waitForTimeout(80);
      const stableTrajectory = await captureTrajectory();
      // Inline left/top hold the target from the first frame (FLIP, masonry-live-layout R7): travel starts at the visual origin.
      const travel = {
        x: settledTrajectory.left - origin.visualLeft,
        y: settledTrajectory.top - origin.visualTop,
      };
      const travelDistance = Math.hypot(travel.x, travel.y);
      const originToDestination = Math.hypot(origin.visualLeft - settledTrajectory.left, origin.visualTop - settledTrajectory.top);
      const duringToDestination = Math.hypot(during.visualLeft - settledTrajectory.left, during.visualTop - settledTrajectory.top);
      const observedTravelDistance = Math.hypot(during.visualLeft - origin.visualLeft, during.visualTop - origin.visualTop);
      if (SOFT) assert(
        travelDistance > 1 &&
          originToDestination > 2 && observedTravelDistance > 2 && duringToDestination > 2 &&
          duringToDestination < originToDestination &&
          Math.hypot(settledTrajectory.visualLeft - settledTrajectory.left, settledTrajectory.visualTop - settledTrajectory.top) <= 2 &&
          Math.hypot(stableTrajectory.visualLeft - settledTrajectory.visualLeft, stableTrajectory.visualTop - settledTrajectory.visualTop) <= 2,
        `Top-page destination did not travel monotonically from cached origin to settled coordinate: ${JSON.stringify({ origin, during, settledTrajectory, stableTrajectory })}`,
      );

      const after = await page.locator("[data-project-grid]").evaluate((grid) => ({
        height: grid.getBoundingClientRect().height,
        width: grid.clientWidth,
        tiles: [...grid.querySelectorAll("[data-masonry-category]")].map(
          (tile) => {
            const rect = tile.getBoundingClientRect();
            const gridRect = grid.getBoundingClientRect();
            return {
              id: tile.dataset.masonryCard,
              category: tile.dataset.masonryCategory,
              left: rect.left - gridRect.left,
              top: rect.top - gridRect.top,
              right: rect.right - gridRect.left,
              bottom: rect.bottom - gridRect.top,
              transform: getComputedStyle(tile).transform,
            };
          },
        ),
      }));
      const visible = after.tiles;
      const cohortSnapshots = await page.evaluate(() => {
        const probe = window.__ttCohortProbe;
        probe.observer.disconnect();
        delete window.__ttCohortProbe;
        return probe.snapshots;
      });
      const expectedWindow = await advertisingWindowIds(page, filterSlug);
      assert(JSON.stringify(after.tiles.map((tile) => tile.id).sort()) === JSON.stringify([...expectedWindow].sort()),
        "Settled filter DOM does not equal the expected normal virtual window");
      const allowedCohort = new Set([...before.tiles.map((tile) => tile.id), ...expectedWindow]);
      assert(cohortSnapshots.length > 1 && cohortSnapshots.every((ids) => ids.every((id) => allowedCohort.has(id))),
        `Filter cohort escaped old/new virtual-window union: ${JSON.stringify({ escaped: [...new Set(cohortSnapshots.flat())].filter((id) => !allowedCohort.has(id)), before: before.tiles.map((tile) => tile.id), expectedWindow: [...expectedWindow], cohortSnapshots })}`);
      assert(visible.length > 0, `${filterSlug} filter did not mount a top-page destination window`);
      assert(
        // A cluster includes cards with a secondary product in the cluster (taxonomy R1), so compare with the filter window instead of the category.
        visible.every((tile) => expectedWindow.includes(tile.id)),
        `A non-${filterSlug} tile remained visible`,
      );
      assert(
        after.height < before.height,
        `Project grid did not shrink: ${before.height}px → ${after.height}px`,
      );
      const noOverlap = visible.every((tile, index) =>
        tile.left >= -1 && tile.top >= -1 && tile.right <= after.width + 1 &&
        visible.slice(index + 1).every((next) =>
          Math.min(tile.right, next.right) - Math.max(tile.left, next.left) <= 1 ||
          Math.min(tile.bottom, next.bottom) - Math.max(tile.top, next.top) <= 1,
        ),
      );
      assert(noOverlap, `Filtered ${filterSlug} geometry overflowed or overlapped`);
      assert(
        (await page
          .locator(`[data-masonry-filter="${filterSlug}"]`)
          .getAttribute("aria-current")) === "true",
        "Active filter did not expose aria-current=true",
      );
      const nextSlug = categories.find((category) => category !== filterSlug);
      // A card with a product belonging to both clusters (taxonomy R1) is already mounted; the seed is random each visit, so pick a card that exists only in the next cluster.
      const nextId = (await advertisingWindowIds(page, nextSlug)).find((id) => !expectedWindow.includes(id));
      const categoryOriginMounted = await page.locator("[data-project-grid]").evaluate((grid, id) =>
        Boolean(grid.querySelector(`[data-masonry-card="${id}"]`)), nextId,
      );
      assert(!categoryOriginMounted, `${nextId} must not be mounted before category-to-category filter morph`);
      await armMorphSamples(page, { delays: [180], id: nextId });
      await page.locator(`[data-masonry-filter="${nextSlug}"]`).click();
      const [categoryDuring] = await readMorphSamples(page);
      await page.waitForTimeout(450);
      // A card new to the set is built at its target and does not slide across the sliding cards (masonry-live-layout R7, plan Q9 case 2).
      const categorySettled = await page.locator(`[data-masonry-card="${nextId}"]`).evaluate((node) => ({ left: node.style.left, top: node.style.top }));
      if (SOFT) assert(
        categoryDuring.transform === "none" && `${categoryDuring.left}px` === categorySettled.left && `${categoryDuring.top}px` === categorySettled.top &&
          Math.hypot(categoryDuring.visualLeft - categoryDuring.left, categoryDuring.visualTop - categoryDuring.top) <= 1,
        `A card new to the category was not built at its target: ${JSON.stringify({ categoryOriginMounted, categoryDuring, categorySettled })}`,
      );
      await armMorphSamples(page, { delays: [0, 160, 460], notCategory: nextSlug });
      await page.locator('[data-masonry-filter="all"]').click();
      await page.waitForFunction(
        () =>
          document.querySelector('[data-masonry-filter="all"]')?.getAttribute("aria-current") === "true",
        null,
        { timeout: 3_000 },
      );
      // A tile outside the category is new to the All set: it is built at its target and stands still while shared tiles slide
      // (masonry-live-layout R7, plan Q9 case 2).
      const reverseSamples = await readMorphSamples(page);
      const [reverseOrigin] = reverseSamples;
      if (SOFT) assert(
        reverseSamples.every((sample) => sample.id === reverseOrigin.id && sample.visualLeft !== null &&
          (!sample.transform || sample.transform === "none") && sample.property === "none" &&
          sample.left === reverseOrigin.left && sample.top === reverseOrigin.top &&
          Math.hypot(sample.visualLeft - sample.left, sample.visualTop - sample.top) <= 1),
        `Category-to-all unshared tile was not built at its target: ${JSON.stringify(reverseSamples)}`,
      );
      // The resize morph below is motion timing only.
      if (!SOFT) {
        assertDiagnostics(diagnostics);
        return;
      }
      await page.waitForTimeout(450);
      const beforeResize = await page.locator("[data-project-grid] .masonry-card").evaluateAll((tiles) =>
        tiles.map((tile) => ({ id: tile.dataset.masonryCard, x: Number.parseFloat(tile.style.left), y: Number.parseFloat(tile.style.top) })),
      );
      const resizeWindow = await advertisingWindow(page, "all", 1200);
      const resizeTarget = resizeWindow.find((placement) =>
        beforeResize.some((tile) => tile.id === placement.id && Math.hypot(tile.x - placement.x, tile.y - placement.y) > 2),
      );
      assert(resizeTarget, "No mounted card moves between the 1440 and 1200 layouts");
      await armMorphSamples(page, { event: "resize", delays: [180], id: resizeTarget.id });
      await page.setViewportSize({ width: 1200, height: 900 });
      const [resizeDuring] = await readMorphSamples(page);
      assert(
        resizeDuring.duration?.split(",").some((value) => Math.abs(Number.parseFloat(value) - 0.4) < 0.01) &&
          resizeDuring.delay?.split(",").every((value) => Math.abs(Number.parseFloat(value)) < 0.01) &&
          resizeDuring.transform && resizeDuring.transform !== "none",
        `Masonry resize did not retain an active position morph: ${JSON.stringify(resizeDuring)}`,
      );
      assertDiagnostics(diagnostics);
    },
  );
  await runPageCase(
    "advertising filter reduced motion is instant",
    { route: "/advertising-products/", viewport, reducedMotion: "reduce" },
    async (page) => {
      const diagnostics = monitorPage(page);
      await gotoRoute(page, "/advertising-products/");
      await page.locator('[data-masonry-filter="mobile-retail"]').click();
      await page.waitForFunction(
        () => document.querySelector('[data-masonry-filter="mobile-retail"]')?.getAttribute("aria-current") === "true",
        null,
        { timeout: 3_000 },
      );
      // Card order is random by seed, so no fixed id is certain to be in the virtual window; take a tile that is mounted.
      await page.waitForFunction(() => document.querySelector("[data-project-grid] .masonry-card"), null, { timeout: 3_000 });
      const reduced = await page.locator("[data-project-grid]").evaluate((grid) => {
        const tile = grid.querySelector(".masonry-card");
        const slide = tile.getAnimations().find((animation) => animation.id === "masonry-slide")?.effect.getTiming();
        return { duration: `${(slide?.duration || 0) / 1000}s`, transform: getComputedStyle(tile).transform };
      });
      assert(
        reduced.duration?.split(",").every((value) => Math.abs(Number.parseFloat(value)) < 0.01) &&
          (!reduced.transform || reduced.transform === "none"),
        `Reduced-motion filter retained position motion: ${JSON.stringify(reduced)}`,
      );
      assertDiagnostics(diagnostics);
    },
  );
  await runPageCase(
    "advertising scroll during filter motion catches up",
    { route: "/advertising-products/?category=mobile-retail", viewport: { width: 679, height: 900 } },
    async (page) => {
      const diagnostics = monitorPage(page);
      await gotoRoute(page, "/advertising-products/?category=mobile-retail");
      await page.waitForFunction(
        () => document.querySelector('[data-masonry-filter="mobile-retail"]')?.getAttribute("aria-current") === "true",
        null,
        { timeout: 3_000 },
      );
      await page.evaluate(() => {
        window.__ttPendingScrollLayoutEvents = 0;
        window.addEventListener("site:layout", () => {
          window.__ttPendingScrollLayoutEvents += 1;
        });
      });
      await page.locator('[data-masonry-filter="all"]').click();
      await page.waitForTimeout(50);
      const target = await page.locator("[data-project-grid]").evaluate((grid) =>
        grid.getBoundingClientRect().top + window.scrollY + 3000,
      );
      const scrollDuringMotion = await page.evaluate((y) => {
        document.documentElement.style.scrollBehavior = "auto";
        window.scrollTo(0, y);
        return window.scrollY;
      }, target);
      assert(scrollDuringMotion >= target - 2, `Native scroll did not reach the target during the filter morph: ${JSON.stringify({ scrollDuringMotion, target })}`);
      await page.waitForTimeout(650);
      const state = await page.locator("[data-project-grid]").evaluate((grid, y) => {
        const gridTop = grid.getBoundingClientRect().top + window.scrollY;
        const localScroll = y - gridTop;
        const expected = { top: Math.max(0, localScroll - innerHeight), bottom: localScroll + innerHeight * 2 };
        const tiles = [...grid.querySelectorAll(".masonry-card")].map((tile) => ({
          top: Number.parseFloat(tile.style.top),
          bottom: Number.parseFloat(tile.style.top) + Number.parseFloat(tile.style.height),
          instant: !tile.getAnimations().some((animation) => animation.id === "masonry-slide"),
        }));
        return {
          count: tiles.length,
          scrollY: window.scrollY,
          active: document.querySelector('[data-masonry-filter="all"]')?.getAttribute("aria-current"),
          expected,
          intersectsExpectedRange: tiles.some((tile) => tile.top >= expected.top && tile.top < expected.bottom),
          instant: tiles.every((tile) => tile.instant),
          layoutEvents: window.__ttPendingScrollLayoutEvents,
        };
      }, target);
      assert(state.active === "true", `All filter did not remain active during deferred scroll: ${JSON.stringify(state)}`);
      assert(state.scrollY >= target - 2 && state.count > 0 && state.count < 120 && state.intersectsExpectedRange && state.instant && state.layoutEvents === 1, `Virtual window did not catch up after the filter layout without a second site:layout (same page height, scroll-feel R1): ${JSON.stringify(state)}`);
      assertDiagnostics(diagnostics);
    },
  );
}

async function runPublicSelectionCheck({ advertisingOnly = false } = {}) {
  const routeSuffixes = advertisingOnly
    ? [{ name: "Advertising parent", path: "/advertising-products/" }]
    : [
        { name: "Home", path: "/" },
        { name: "Residential", path: "/residential/" },
        { name: "Commercial", path: "/commercial/" },
        { name: "Advertising parent", path: "/advertising-products/" },
        { name: "Advertising detail", path: "/advertising-products/kiosk-posm/" },
      ];
  for (const locale of ["vi", "en"]) {
    for (const route of routeSuffixes) {
      const pathname = `${locale === "en" ? "/en" : ""}${route.path}`;
      await runPageCase(
        `${route.name} public text selection ${locale}`,
        { route: pathname, viewport: { width: 1440, height: 900 } },
        async (page) => {
        const diagnostics = monitorPage(page);
        await gotoRoute(page, pathname);
        const selection = async () => page.evaluate(() => {
          const selectors = {
            heading: "main h1, main h2",
            body: "main p",
            caption: "main figcaption",
            nav: "[data-site-header] a",
            menu: "#site-menu a",
            filter: "[data-masonry-filter]",
            button: "[data-menu-open]",
          };
          return Object.fromEntries(
            Object.entries(selectors)
              .map(([role, selector]) => [role, document.querySelector(selector)])
              .filter(([, element]) => element)
              .map(([role, element]) => [role, getComputedStyle(element).userSelect]),
          );
        });
        const normal = await selection();
        assert(
          ["heading", "body", "nav", "menu", "button"].every((role) => role in normal) &&
          Object.values(normal).every((value) => value === "auto"),
          `${route.name} ${locale} public text roles lost normal user-select:auto: ${JSON.stringify(normal)}`,
        );
        await page.evaluate(() => document.documentElement.classList.add("has-scroll-dragging"));
        const dragging = await selection();
        assert(
          Object.values(dragging).every((value) => value === "none"),
          `${route.name} ${locale} scroll dragging did not temporarily disable public text selection: ${JSON.stringify(dragging)}`,
        );
        await page.evaluate(() => document.documentElement.classList.remove("has-scroll-dragging"));
        const restored = await selection();
        assert(
          Object.values(restored).every((value) => value === "auto"),
          `${route.name} ${locale} public text selection did not recover after dragging: ${JSON.stringify(restored)}`,
        );
        assertDiagnostics(diagnostics);
        },
      );
    }
  }
}

const runAdvertisingSelectionCheck = () => runPublicSelectionCheck({ advertisingOnly: true });

async function runAdvertisingFreshBarbaReadinessChecks({ expectedCardCount = null } = {}) {
  let runtimeContract;
  if (expectedCardCount !== null) {
    const { buildAdvertisingArtifact } = await import(
      pathToFileURL(path.join(SITE_ROOT, "advertising-products", "catalog.mjs")).href
    );
    const { getVirtualWindow } = await import(pathToFileURL(path.join(SITE_ROOT, "masonry/layout.mjs")).href);
    const artifact = buildAdvertisingArtifact();
    if (expectedCardCount === "current") expectedCardCount = artifact.cards.length;
    assert(
      artifact.cards.length === expectedCardCount,
      `Advertising Barba contract expected ${expectedCardCount} cards, got ${artifact.cards.length}`,
    );
    runtimeContract = { artifact, getVirtualWindow };
  }
  const cases = [
    { locale: "vi", viewport: { width: 1440, height: 900 }, slowVendor: true },
    { locale: "en", viewport: { width: 1440, height: 900 } },
    { locale: "vi", viewport: { width: 390, height: 844 } },
    { locale: "en", viewport: { width: 390, height: 844 } },
  ];
  for (const testCase of cases) {
    // Vietnamese lives at the root, English under /en (owner 2026-11-22).
    const home = testCase.locale === "vi" ? "/" : `/${testCase.locale}/`;
    const destination = `${home}advertising-products/`;
    await runPageCase(
      `fresh Home to Advertising Barba readiness ${testCase.locale} ${testCase.viewport.width}px`,
      { route: home, viewport: testCase.viewport },
      async (page) => {
        const diagnostics = monitorPage(page);
        let vendorIntercepted = false;
        if (testCase.slowVendor) {
          await page.route("**/assets/vendor/lazysizes-5.3.2.min.js", async (route) => {
            vendorIntercepted = true;
            const response = await route.fetch();
            await new Promise((resolve) => setTimeout(resolve, 180));
            await route.fulfill({ response });
          });
        }
        await gotoRoute(page, home);
        assert(
          await page.evaluate(() => !window.lazySizes),
          "fresh Home unexpectedly carried Advertising LazySizes before public navigation",
        );
        const linkScope = testCase.viewport.width <= 980 ? "#site-menu" : "[data-site-header]";
        if (linkScope === "#site-menu") await openMenu(page);
        const link = await findRouteLink(page, linkScope, destination);
        await Promise.all([waitForCanonicalPath(page, destination), link.click()]);
        await page.waitForFunction(
          () => {
            const grid = document.querySelector("[data-project-grid].masonry-grid");
            return Boolean(
              document.body.classList.contains("is-transitioning") &&
              grid?.querySelector(".masonry-card") &&
              window.gsap?.version === "3.15.1" &&
              typeof window.SplitText === "function" &&
              window.lazySizes?.loader,
            );
          },
          null,
          { timeout: 6_000 },
        );
        const state = await page.evaluate(async (cardCount) => {
          const grid = document.querySelector("[data-project-grid]");
          const artifactPath = "/advertising-products/catalog-artifact.mjs";
          const artifact = cardCount === null ? null : await import(artifactPath);
          return {
            grids: document.querySelectorAll("[data-project-grid].masonry-grid").length,
            lazySizes: Boolean(window.lazySizes?.loader),
            splitText: typeof window.SplitText === "function",
            gsap: window.gsap?.version,
            rawNoScript: grid?.textContent.trim().startsWith("<figure") || false,
            noscript: grid?.querySelector("noscript") !== null,
            path: window.location.pathname,
            tiles: grid?.querySelectorAll(".masonry-card").length || 0,
            tileIds: [...(grid?.querySelectorAll(".masonry-card") || [])].map(
              (tile) => tile.getAttribute("data-masonry-card"),
            ),
            gridHeight: Number.parseFloat(Reflect.get(grid || {}, "style")?.height || "0"),
            gridTop: grid ? grid.getBoundingClientRect().top + window.scrollY : 0,
            layoutViewportWidth: document.documentElement.clientWidth,
            scrollY: window.scrollY,
            viewportHeight: window.innerHeight,
            artifactCards: artifact?.ADVERTISING_CATALOG_ARTIFACT?.cards?.length ?? null,
            transitioning: document.body.classList.contains("is-transitioning"),
            seed: window.TruongThinhMasonry?.getBrowseState?.()?.seed ?? null,
          };
        }, expectedCardCount);
        const expectedRuntime = runtimeContract
          ? await (async () => {
              // The grid is laid out randomly per visit (masonry R4): same seed, same cache as the runtime.
              const layout = await expectedGridLayout({
                artifact: runtimeContract.artifact,
                layoutViewportWidth: state.layoutViewportWidth,
                seed: state.seed,
              });
              const scrollTop = Math.max(0, state.scrollY - state.gridTop);
              const visibleBottom = state.scrollY + state.viewportHeight - state.gridTop;
              // The first build mounts only the first 8 cards and the cards on screen; the rest of the window mounts after the
              // entry slide (advertising-masonry R7).
              const ids = runtimeContract.getVirtualWindow(layout, {
                scrollTop,
                viewportHeight: state.viewportHeight,
                overscan: state.viewportHeight,
              }).items.filter((placement) => placement.index < 8
                || (placement.y < visibleBottom && placement.y + placement.pixelHeight > scrollTop))
                .map((placement) => placement.card.id);
              return {
                ids,
                minHeight: layout.totalPixelHeight,
                maxHeight: layout.totalPixelHeight + state.viewportHeight + 2 * layout.interCardGap,
              };
            })()
          : null;
        assert(
          state.path === destination && state.transitioning && state.grids === 1 && state.tiles > 0 &&
            state.lazySizes && state.splitText && state.gsap === "3.15.1" &&
            !state.rawNoScript && !state.noscript &&
            (expectedCardCount === null || state.artifactCards === expectedCardCount) &&
            (!expectedRuntime || (
              JSON.stringify(state.tileIds) === JSON.stringify(expectedRuntime.ids) &&
              state.gridHeight >= expectedRuntime.minHeight - 0.05 &&
              state.gridHeight <= expectedRuntime.maxHeight + 0.05
            )),
          `fresh Barba Advertising readiness failed: ${JSON.stringify({ state, expectedRuntime })}`,
        );
        if (testCase.slowVendor) assert(vendorIntercepted, "bounded slow-vendor readiness interception did not run");
        await page.waitForFunction(() => !document.body.classList.contains("is-transitioning"));
        assertDiagnostics(diagnostics);
      },
    );
  }
}

async function runAdvertisingDependencyRecoveryChecks() {
  const vendorPattern = "**/assets/vendor/lazysizes-5.3.2.min.js";
  const installFailedVendor = (page) => page.evaluate(async () => {
    const script = document.createElement("script");
    script.setAttribute("src", "/assets/vendor/lazysizes-5.3.2.min.js");
    script.dataset.ttAdvertisingDependency = "/assets/vendor/lazysizes-5.3.2.min.js";
    script.dataset.ttAdvertisingStatus = "failed";
    document.head.append(script);
    await new Promise((resolve) => script.addEventListener("error", resolve, { once: true }));
  });

  await runPageCase(
    "advertising retries a vendor that failed before readiness listeners",
    { route: "/", viewport: { width: 1440, height: 900 } },
    async (page) => {
      let requests = 0;
      await page.route(vendorPattern, async (route) => {
        requests += 1;
        if (requests === 1) return route.abort("failed");
        const response = await route.fetch();
        return route.fulfill({ response });
      });
      await gotoRoute(page, "/");
      await installFailedVendor(page);
      const diagnostics = monitorPage(page);
      const state = await page.evaluate(async () => {
        await window.TruongThinhDetail.ensureAdvertisingDependencies();
        return { lazySizes: Boolean(window.lazySizes?.loader) };
      });
      assert(state.lazySizes && requests === 2, `Failed vendor did not retry exactly once: ${JSON.stringify({ state, requests })}`);
      assertDiagnostics(diagnostics);
    },
  );

  await runPageCase(
    "advertising rejects a failed existing vendor without hanging",
    { route: "/", viewport: { width: 1440, height: 900 } },
    async (page) => {
      await page.route(vendorPattern, (route) => route.abort("failed"));
      await gotoRoute(page, "/");
      await installFailedVendor(page);
      const state = await page.evaluate(async () => {
        const started = performance.now();
        const result = await Promise.race([
          window.TruongThinhDetail.ensureAdvertisingDependencies().then(
            () => "resolved",
            () => "rejected",
          ),
          new Promise((resolve) => setTimeout(() => resolve("timed-out"), 1_500)),
        ]);
        return { elapsed: performance.now() - started, result };
      });
      assert(
        state.result === "rejected" && state.elapsed < 1_500,
        `Failed existing vendor readiness hung instead of rejecting: ${JSON.stringify(state)}`,
      );
    },
  );
}

async function runAdvertisingHistoryRemountChecks() {
  const cases = [
    { locale: "vi", viewport: { width: 1440, height: 900 } },
    { locale: "en", viewport: { width: 390, height: 844 } },
  ];
  for (const testCase of cases) {
    // Vietnamese lives at the root, English under /en (owner 2026-11-22).
    const home = testCase.locale === "vi" ? "/" : `/${testCase.locale}/`;
    const advertising = `${home}advertising-products/`;
    await runPageCase(
      `advertising Home history remount ${testCase.locale} ${testCase.viewport.width}px`,
      { route: advertising, viewport: testCase.viewport },
      async (page) => {
        const diagnostics = monitorPage(page);
        const clickRoute = async (destination) => {
          const scope = testCase.viewport.width <= 980 ? "#site-menu" : "[data-site-header]";
          if (scope === "#site-menu") await openMenu(page);
          const link = await findRouteLink(page, scope, destination);
          await Promise.all([waitForPath(page, destination), link.click()]);
        };
        const catalogState = () => page.evaluate(() => {
          const grid = document.querySelector("[data-project-grid].masonry-grid");
          return {
            grids: document.querySelectorAll("[data-project-grid].masonry-grid").length,
            lazySizes: Boolean(window.lazySizes?.loader),
            splitText: typeof window.SplitText === "function",
            raw: grid?.textContent.trim().startsWith("<figure") || false,
            tiles: grid?.querySelectorAll(".masonry-card").length || 0,
          };
        });
        const assertCatalog = async (label) => {
          await page.waitForFunction(() => document.querySelectorAll("[data-project-grid].masonry-grid .masonry-card").length > 0);
          const state = await catalogState();
          assert(
            state.grids === 1 && state.tiles > 0 && state.lazySizes && state.splitText && !state.raw,
            `${label} did not converge on one ready catalog: ${JSON.stringify(state)}`,
          );
        };
        await gotoRoute(page, advertising);
        await assertCatalog("initial Advertising");
        await clickRoute(home);
        await clickRoute(advertising);
        await assertCatalog("Advertising after Home");
        try {
          await traverseHistory(page, "back", home);
          await traverseHistory(page, "forward", advertising);
        } catch (error) {
          const state = await page.evaluate(() => ({
            path: window.location.pathname,
            containers: [...document.querySelectorAll("[data-barba=container]")].map((container) => container.dataset.barbaNamespace),
            grids: document.querySelectorAll("[data-project-grid].masonry-grid").length,
          }));
          throw new Error(`Advertising history traversal failed: ${error.message}; state=${JSON.stringify(state)}`);
        }
        await assertCatalog("Advertising after Back/Forward");
        assertDiagnostics(diagnostics);
      },
    );
  }
}

async function runAdvertisingNoOpScrollCheck() {
  for (const width of [1440, 390]) {
    await runPageCase(
      `advertising same-frontier scroll is a no-op ${width}px`,
      { route: "/advertising-products/", viewport: { width, height: 900 } },
      async (page) => {
        const diagnostics = monitorPage(page);
        await gotoRoute(page, "/advertising-products/");
        await page.waitForFunction(() => document.querySelectorAll(".masonry-card").length > 0);
        const state = await page.evaluate(async () => {
          const grid = document.querySelector("[data-project-grid]");
          const ids = () => [...grid.querySelectorAll(".masonry-card")].map((tile) => tile.dataset.masonryCard).sort().join(",");
          const before = ids();
          const calls = { slides: 0, events: 0 };
          const originalAnimate = Element.prototype.animate;
          Element.prototype.animate = function (keyframes, options) {
            if (options?.id === "masonry-slide") calls.slides += 1;
            return originalAnimate.call(this, keyframes, options);
          };
          const count = () => { calls.events += 1; };
          window.addEventListener("site:layout", count);
          try {
            for (let index = 0; index < 4; index += 1) {
              window.dispatchEvent(innerWidth > 980
                ? new CustomEvent("site:scroll", { detail: { y: window.scrollY } })
                : new Event("scroll"));
            }
            await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
            return { before, after: ids(), ...calls };
          } finally {
            Element.prototype.animate = originalAnimate;
            window.removeEventListener("site:layout", count);
          }
        });
        assert(
          state.slides === 0 && state.events === 0 && state.before === state.after,
          `same-frontier scroll committed a catalog layout: ${JSON.stringify(state)}`,
        );
        assertDiagnostics(diagnostics);
      },
    );
  }
}

async function runAdvertisingRapidFilterCheck() {
  const { ADVERTISING_CATEGORIES, buildAdvertisingArtifact } = await import(pathToFileURL(path.join(SITE_ROOT, "advertising-products", "catalog.mjs")).href);
  const categorySlugs = ADVERTISING_CATEGORIES.map((category) => category.slug);
  const cards = Array.from({ length: 600 }, (_, index) => {
    const category = categorySlugs[index % categorySlugs.length];
    return {
      id: `rapid-${category}-${String(index).padStart(3, "0")}`,
      category,
      rank: index,
      sourceOrder: Math.floor(index / categorySlugs.length),
      media: {
        src: "/assets/content/projects/advertising-kiosk-posm-cover-v2.webp",
        width: 1536,
        height: 1024,
        altVi: "Mẫu kiểm tra rapid-filter",
        altEn: "Rapid-filter test sample",
      },
      titleVi: `Mẫu ${index}`,
      titleEn: `Sample ${index}`,
    };
  });
  const artifact = buildAdvertisingArtifact({ categories: ADVERTISING_CATEGORIES, cards });
  await runPageCase(
    "advertising rapid filter continues from visual coordinates",
    { route: "/advertising-products/", viewport: { width: 1440, height: 900 } },
    async (page) => {
      await page.addInitScript((injectedArtifact) => {
        Object.defineProperty(window, "__TT_ADVERTISING_ARTIFACT__", {
          configurable: true,
          value: injectedArtifact,
          writable: true,
        });
      }, artifact);
      // Only cards in both sets slide (plan Q9 case 2), so whether a travelling card lands far from the view depends on the shuffle:
      // pin the seed for a fixed layout.
      const { pinBrowseSeed } = await import("./harness.mjs");
      await pinBrowseSeed(page, process.env.TT_RAPID_SEED || "rapid-filter-1");
      const diagnostics = monitorPage(page);
      await gotoRoute(page, "/advertising-products/");
      await page.waitForFunction(
        () => document.querySelectorAll("[data-project-grid] .masonry-card").length > 0 &&
          document.querySelector('[data-masonry-filter="all"]')?.getAttribute("aria-current") === "true",
        null,
        { timeout: 3_000 },
      );
      await page.locator("[data-project-grid]").evaluate((grid) => {
        const gridTop = grid.getBoundingClientRect().top + window.scrollY;
        window.scrollTo({ top: gridTop, behavior: "instant" });
        window.dispatchEvent(new Event("scroll"));
      });
      await page.waitForTimeout(50);
      await page.locator('[data-masonry-filter="printing-decals"]').evaluate((control) => control.click());
      // The tap builds in a later task, after its pack when that is not ready (masonry-live-layout R7); an All tap before the build only
      // cancels it. Wait for the build, then tap All while its cards slide.
      await page.waitForFunction(() => document.querySelector('[data-masonry-filter="printing-decals"]')?.getAttribute("aria-current") === "true",
        null, { polling: "raf", timeout: 5_000 });
      await page.waitForTimeout(60);
      const rapidStart = await page.locator("[data-project-grid]").evaluate(async (grid) => {
        const gridRect = grid.getBoundingClientRect();
        const before = [...grid.querySelectorAll(".masonry-card")]
          .filter((tile) => !tile.hidden)
          .map((tile) => {
            const rect = tile.getBoundingClientRect();
            return { x: rect.left - gridRect.left, y: rect.top - gridRect.top };
          });
        const blockRapidTransitionEnd = (event) => {
          if (event.propertyName === "transform" &&
              event.target?.dataset?.masonryCategory === "printing-decals") {
            event.stopImmediatePropagation();
          }
        };
        grid.addEventListener("transitionend", blockRapidTransitionEnd, true);
        grid.__blockRapidTransitionEnd = blockRapidTransitionEnd;
        const scrollBefore = window.scrollY;
        // Slides of the first tap may still run: only a slide started by the All tap counts.
        const slidesOf = () => [...grid.querySelectorAll(".masonry-card")].flatMap((tile) => tile.getAnimations().filter((animation) => animation.id === "masonry-slide"));
        const earlier = new Set(slidesOf());
        grid.closest('[data-barba-namespace="advertising-products"]')
          ?.querySelector('[data-masonry-filter="all"]')?.click();
        await new Promise((resolve) => requestAnimationFrame(resolve));
        // The slide starts after the CTA task (masonry-live-layout R7), up to two frames later; cards hold their visual origins meanwhile.
        const sliding = () => slidesOf().some((animation) => !earlier.has(animation));
        for (let frame = 0; frame < 6 && !sliding(); frame += 1) {
          await new Promise((resolve) => requestAnimationFrame(resolve));
        }
        // The runtime reads visible coordinates in the frame after the click, so a sliding card has moved one more frame (up to ~14px at peak
        // speed) relative to `before`; take another sample in this frame so the morph origin matches one of the two.
        const frameRect = grid.getBoundingClientRect();
        const beforeFrame = [...grid.querySelectorAll(".masonry-card")]
          .filter((tile) => !tile.hidden)
          .map((tile) => {
            const rect = tile.getBoundingClientRect();
            return { x: rect.left - frameRect.left, y: rect.top - frameRect.top };
          });
        const membersBeforeScroll = [...grid.querySelectorAll(".masonry-card")]
          .filter((tile) => !tile.hidden)
          .map((tile) => tile.dataset.masonryCard);
        const scrollTarget = Math.min(
          document.documentElement.scrollHeight - innerHeight,
          scrollBefore + Math.round(innerHeight * 2),
        );
        const gridDocumentTop = grid.getBoundingClientRect().top + window.scrollY;
        const futureCenter = Math.max(0, scrollTarget - gridDocumentTop) + innerHeight * 0.5;
        // Inline top already holds each card's target (masonry-live-layout R7, FLIP). A card new to the set is built at its target
        // without a slide (plan Q9 case 2), so go back to All and track a printing card that is still mid-slide and travels again.
        const offset = (tile) => {
          const slide = tile.getAnimations().find((animation) => animation.id === "masonry-slide" && !earlier.has(animation));
          const [dx = 0, dy = 0] = (slide?.effect.getKeyframes()[0].transform.match(/-?[\d.]+(?=px)/g) || []).map(Number);
          return Math.hypot(dx, dy);
        };
        const tracked = [...grid.querySelectorAll(".masonry-card")]
          .filter((tile) => !tile.hidden && tile.dataset.masonryCategory === "printing-decals" && offset(tile) > 4)
          .sort((left, right) => Math.abs(Number.parseFloat(left.style.top) - futureCenter) - Math.abs(Number.parseFloat(right.style.top) - futureCenter))[0];
        if (!tracked) throw new Error("Rapid filter did not expose a travelling printing-decals item");
        // Keep tracking the card's slide: when motion ends it must be "finished", when cut off it is "idle".
        grid.__rapidMorph = tracked.getAnimations().find((animation) => animation.id === "masonry-slide" && !earlier.has(animation));
        if (!grid.__rapidMorph) throw new Error("Rapid filter did not start a slide on the tracked item");
        window.scrollTo({ top: scrollTarget, behavior: "instant" });
        window.dispatchEvent(new Event("scroll"));
        window.dispatchEvent(new CustomEvent("site:scroll", { detail: { y: window.scrollY } }));
        const morph = {
          duration: grid.__rapidMorph.effect.getComputedTiming().duration,
          from: grid.__rapidMorph.effect.getKeyframes()[0].transform,
          to: grid.__rapidMorph.effect.getKeyframes().at(-1).transform,
        };
        return { before, beforeFrame, membersBeforeScroll, morph, scrollBefore, scrollTarget, trackedId: tracked.dataset.masonryCard };
      });
      const { before, beforeFrame, membersBeforeScroll, morph, scrollTarget, trackedId } = rapidStart;
      const capture = () => page.locator("[data-project-grid]").evaluate((grid, id) => {
        const tile = [...grid.querySelectorAll(".masonry-card")]
          .find((item) => !item.hidden && item.dataset.masonryCard === id);
        const gridRect = grid.getBoundingClientRect();
        const rect = tile?.getBoundingClientRect();
        const style = tile ? getComputedStyle(tile) : null;
        return {
          members: [...grid.querySelectorAll(".masonry-card")].map((item) => item.dataset.masonryCard),
          morph: grid.__rapidMorph?.playState,
          transform: style?.transform,
          target: { x: Number.parseFloat(style?.left || "0"), y: Number.parseFloat(style?.top || "0") },
          visual: rect ? { x: rect.left - gridRect.left, y: rect.top - gridRect.top } : null,
        };
      }, trackedId);
      const origin = await capture();
      // A runner without GPU rasterizes the new area late after a long scroll, frames can lag a few hundred ms; measure mid-way by the transition's own time
      // instead of the clock.
      await page.waitForFunction(() => {
        const morph = document.querySelector("[data-project-grid]").__rapidMorph;
        return morph?.playState !== "running" || morph.currentTime >= 100;
      }, null, { polling: 10, timeout: 2_000 }).catch(() => {});
      const during = await capture();
      await page.waitForFunction((id) => {
        const grid = document.querySelector("[data-project-grid]");
        return grid.__rapidMorph?.playState !== "running" && !grid.querySelector(`[data-masonry-card="${id}"]`)?.style.transform;
      }, trackedId, { timeout: 2_000 }).catch(() => {});
      // A long scroll jump first holds places with placeholder cards, real cards build gradually under the frame budget (masonry R7).
      await page.waitForFunction(() => !document.querySelector(".masonry-ghost"), null, { timeout: 3_000 }).catch(() => {});
      const settled = await capture();
      await page.locator("[data-project-grid]").evaluate(async (grid, id) => {
        if (!grid.__blockRapidTransitionEnd) return;
        grid.removeEventListener("transitionend", grid.__blockRapidTransitionEnd, true);
        delete grid.__blockRapidTransitionEnd;
        const tile = grid.querySelector(`[data-masonry-card="${id}"]`);
        tile?.dispatchEvent(new TransitionEvent("transitionend", {
          bubbles: true,
          propertyName: "transform",
        }));
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      }, trackedId);
      const afterStaleEnd = await capture();
      // The slide starts at the target plus its first keyframe offset (FLIP) and plays the offset back to none.
      const [fromX, fromY] = (morph.from.match(/-?[\d.]+(?=px)/g) || []).map(Number);
      const seededOrigin = { x: origin.target.x + fromX, y: origin.target.y + fromY };
      const nearestOrigin = Math.min(...[...before, ...beforeFrame].map((slot) => Math.hypot(seededOrigin.x - slot.x, seededOrigin.y - slot.y)));
      const travel = Math.hypot(settled.target.x - seededOrigin.x, settled.target.y - seededOrigin.y);
      const progressed = Math.hypot(during.visual.x - seededOrigin.x, during.visual.y - seededOrigin.y);
      // A lagging frame on a runner may jump past the midpoint; the slide must end at the target it wrote at the start, within 0.4s.
      const morphGap = morph.to === "none" ? Math.hypot(origin.target.x - settled.target.x, origin.target.y - settled.target.y) : Infinity;
      const membershipChanged = membersBeforeScroll.length !== settled.members.length ||
        membersBeforeScroll.some((id) => !settled.members.includes(id)) ||
        settled.members.some((id) => !membersBeforeScroll.includes(id));
      const staleEndWasInert = JSON.stringify(afterStaleEnd.members) === JSON.stringify(settled.members) &&
        Math.hypot(afterStaleEnd.visual.x - afterStaleEnd.target.x, afterStaleEnd.visual.y - afterStaleEnd.target.y) <= 2 &&
        Math.hypot(afterStaleEnd.target.x - settled.target.x, afterStaleEnd.target.y - settled.target.y) <= 2 &&
        (!afterStaleEnd.transform || afterStaleEnd.transform === "none");
      assert(
        // The "during" sample only means something when caught mid-way; a lagging frame on a runner may let the 0.4s transition finish
          // before the measurement (morph "finished"), at which point the transform is none. A cut-off case still goes red at settled.morph and morphGap.
          (during.morph === "finished" || (during.transform && during.transform !== "none")) &&
          nearestOrigin <= 3 && travel > 1 && progressed > 2 && morph.duration === 400 && morphGap <= 2 &&
          membershipChanged && settled.morph === "finished" &&
          Math.hypot(settled.visual.x - settled.target.x, settled.visual.y - settled.target.y) <= 2 &&
          (!settled.transform || settled.transform === "none") &&
          staleEndWasInert &&
          Math.abs((await page.evaluate(() => window.scrollY)) - scrollTarget) <= 2,
        `Rapid filter snapped instead of continuing the coordinate slide: ${JSON.stringify({ before, membersBeforeScroll, origin, during, settled, afterStaleEnd, morph, morphGap, nearestOrigin, travel, progressed, membershipChanged, staleEndWasInert, scrollTarget })}`,
      );
      assertDiagnostics(diagnostics);
    },
  );
}

async function runAdvertisingDirectFailureCheck() {
  await runPageCase(
    "advertising direct persistent vendor failure settles without reload",
    { route: "/advertising-products/?direct-vendor-failure=1", viewport: { width: 1440, height: 900 } },
    async (page) => {
      await page.addInitScript(() => {
        window.name = String(Number(window.name || "0") + 1);
      });
      await page.route("**/assets/vendor/lazysizes-5.3.2.min.js", (route) => route.abort("failed"));
      await gotoRoute(page, "/advertising-products/?direct-vendor-failure=1");
      await page.waitForFunction(
        () => document.querySelector('[data-barba="container"]')?.dataset.masonryFallback === "failed",
        null,
        { timeout: 6_000 },
      );
      const state = await page.evaluate(() => {
        const grid = document.querySelector("[data-project-grid]");
        return {
          boots: Number(window.name),
          fallback: document.querySelector('[data-barba="container"]')?.dataset.masonryFallback,
          hidden: grid?.hidden,
          raw: grid?.textContent.trim().startsWith("<figure") || false,
          transitioning: document.body.classList.contains("is-transitioning"),
        };
      });
      assert(
        state.boots === 1 && state.fallback === "failed" && state.hidden && !state.raw && !state.transitioning,
        `Persistent direct vendor failure reloaded or left unsafe catalog content: ${JSON.stringify(state)}`,
      );
    },
  );
}

async function runProjectsProductsHeroEditorialCheck({ motionOnly = false } = {}) {
  const { SOFT } = await import("./harness.mjs");
  await runPageCase(
    "advertising hero text preserves the approved sequence when entered from another page",
    {
      route: "/residential/",
      viewport: { width: 1440, height: 900 },
    },
    async (page) => {
      const diagnostics = monitorPage(page);
      // A direct load shows the hero settled from the first paint (site-shell R7, first-load-parity.e2e.mjs); the sequence plays on a route.
      await gotoRoute(page, "/residential/");
      await page.waitForFunction(() => window.barba?.history?.current && !document.documentElement.classList.contains("route-enter")
        && !document.body.classList.contains("is-transitioning"));
      await page.evaluate(() => {
        /** @type {Array<Record<string, unknown>>} */
        const samples = [];
        const trace = { done: false, samples };
        Reflect.set(window, "__ttAdvertisingHeroTextTrace", trace);
        requestAnimationFrame(
          function start() {
            // The page being left stays in the document for a while: read the new container only.
            const container = document.querySelector('[data-barba-namespace="advertising-products"]');
            if (!container) return void requestAnimationFrame(start);
            const startedAt = performance.now();
            /** @param {Element | null} target */
            const matrix = (target) =>
              target
                ? new DOMMatrixReadOnly(getComputedStyle(target).transform)
                : null;
            const sample = () => {
              const kicker = container.querySelector(
                "[data-motion-hero-kicker]",
              );
              const title = container.querySelector(
                "[data-motion-words][data-motion-hero-title]",
              );
              const wrapper = container.querySelector(
                "[data-motion-hero-wrapper-zoom]",
              );
              const words = [...(title?.querySelectorAll(".motion-word") || [])];
              const filters = [
                ...document.querySelectorAll("[data-masonry-filter]"),
              ];
              const kickerMatrix = matrix(kicker);
              const wrapperMatrix = matrix(wrapper);
              const elapsed = performance.now() - startedAt;
              const latest = {
                elapsed,
                filterOpacities: filters.map((filter) =>
                  Number.parseFloat(getComputedStyle(filter).opacity),
                ),
                filterTransforms: filters.map((filter) =>
                  matrix(filter)?.f || 0,
                ),
                kickerOpacity: Number.parseFloat(
                  kicker ? getComputedStyle(kicker).opacity : "NaN",
                ),
                kickerX: kickerMatrix?.e || 0,
                motionReady:
                  document.documentElement.classList.contains("motion-ready"),
                wordOpacities: words.map((word) =>
                  Number.parseFloat(getComputedStyle(word).opacity),
                ),
                wrapperScale: wrapperMatrix?.a || 1,
              };
              trace.samples.push(latest);
              // Sample until the entrance has settled, not for a fixed 3.2s from DOMContentLoaded: a loaded 2-core runner starts
              // the timeline a few hundred ms later and the fixed window cut the last filter short of opacity 1. The 10s cap
              // keeps an entrance that never finishes red.
              const settled = latest.motionReady && latest.filterOpacities.length === 7
                && [...latest.filterOpacities, ...latest.wordOpacities].every((opacity) => opacity >= 0.999)
                && latest.filterTransforms.every((offset) => Math.abs(offset) <= 0.05)
                && Math.abs(latest.kickerX) <= 0.05 && latest.wrapperScale <= 1.001;
              if (elapsed < 3_200 || (!settled && elapsed < 10_000)) requestAnimationFrame(sample);
              else trace.done = true;
            };
            sample();
          },
        );
        window.barba.go("/advertising-products/");
      });
      await page.waitForFunction(
        () => Reflect.get(window, "__ttAdvertisingHeroTextTrace")?.done,
        null,
        { timeout: 15_000 },
      );
      const trace = await page.evaluate(
        () => Reflect.get(window, "__ttAdvertisingHeroTextTrace").samples,
      );
      const ready = trace.find((sample) => sample.motionReady);
      const kickerMid = trace.find(
        (sample) =>
          sample.kickerOpacity > 0.05 &&
          sample.kickerOpacity < 0.95 &&
          sample.kickerX < -3,
      );
      const filterStart = trace.find(
        (sample) =>
          sample.filterOpacities.length === 7 &&
          sample.filterOpacities.every((opacity) => opacity <= 0.05) &&
          sample.filterTransforms.every((offset) => offset >= 18),
      );
      const filterMid = trace.find(
        (sample) =>
          sample.filterOpacities.some(
            (opacity) => opacity > 0.05 && opacity < 0.95,
          ) &&
          sample.filterOpacities.some((opacity) => opacity <= 0.05),
      );
      const wordStart = trace.find(
        (sample) =>
          sample.wordOpacities.length === 7 &&
          sample.wordOpacities.every((opacity) => opacity <= 0.05),
      );
      const wordMid = trace.find(
        (sample) =>
          sample.wordOpacities.some((opacity) => opacity >= 0.95) &&
          sample.wordOpacities.some((opacity) => opacity <= 0.05),
      );
      const final = trace.at(-1);

      assert(
        ready?.kickerOpacity <= 0.05 && ready.kickerX <= -55 && kickerMid,
        `Advertising hero kicker skipped its delayed left-to-right reveal: ${JSON.stringify({ ready, kickerMid })}`,
      );
      assert(
        filterStart && filterMid &&
          final.filterOpacities.every((opacity) => opacity >= 0.99) &&
          final.filterTransforms.every((offset) => Math.abs(offset) <= 0.5),
        `Advertising hero filters did not preserve their staggered entrance: ${JSON.stringify({ filterStart, filterMid, final })}`,
      );
      assert(
        wordStart && wordMid &&
          final.wordOpacities.every((opacity) => opacity >= 0.99) &&
          trace[0].wrapperScale >= 1.18 && final.wrapperScale <= 1.01,
        `Advertising hero title left the approved word-fade and wrapper-zoom sequence: ${JSON.stringify({ wordStart, wordMid, first: trace[0], final })}`,
      );
      assertDiagnostics(diagnostics);
    },
  );

  if (motionOnly) return;

  const cases = [
    { viewport: { width: 320, height: 640 } },
    { viewport: { width: 390, height: 844 } },
    { viewport: { width: 768, height: 900 } },
    { viewport: { width: 1024, height: 900 } },
    { viewport: { width: 1440, height: 900 } },
    {
      viewport: { width: 390, height: 844 },
      reducedMotion: "reduce",
    },
  ];

  for (const locale of ["vi", "en"]) {
    for (const testCase of cases) {
      const { viewport, reducedMotion = "no-preference" } = testCase;
      await runPageCase(
        `projects editorial hero ${locale} ${viewport.width}x${viewport.height} ${reducedMotion}`,
        {
          route: `${locale === "en" ? "/en" : ""}/advertising-products/`,
          viewport,
          reducedMotion,
        },
        async (page) => {
          const diagnostics = monitorPage(page);
          await gotoRoute(page, `${locale === "en" ? "/en" : ""}/advertising-products/`);
          await page.waitForFunction(
            () =>
              [...document.querySelectorAll(".detail-index-hero .project-filter")].every(
                (filter) => {
                  const styles = getComputedStyle(filter);
                  return styles.visibility !== "hidden" && Number.parseFloat(styles.opacity) > 0.99;
                },
              ),
            null,
            { timeout: 5_000 },
          );
          const hero = await page.locator(".detail-index-hero").evaluate((element) => {
            const parseColor = (value) => value.match(/[\d.]+/g)?.map(Number) || [];
            const isInk = (value) => {
              const channels = parseColor(value);
              return channels.length >= 3 && channels[0] <= 64 && channels[1] <= 64 && channels[2] <= 64;
            };
            const isWhite = (value) => {
              const channels = parseColor(value);
              return channels.length >= 3 && channels[0] >= 245 && channels[1] >= 245 && channels[2] >= 245;
            };
            const normalize = (value) => value.replace(/\s+/g, " ").trim();
            const rect = (target) => {
              const bounds = target.getBoundingClientRect();
              return {
                top: bounds.top,
                right: bounds.right,
                bottom: bounds.bottom,
                left: bounds.left,
                width: bounds.width,
                height: bounds.height,
              };
            };
            const heading = element.querySelector("h1");
            const headingRect = rect(heading);
            const lineRects = [...heading.querySelectorAll(".detail-hero-line-mask")].map(rect);
            const textRects = [...heading.querySelectorAll("[data-motion-word-source]")].map((source) => {
              const range = document.createRange();
              range.selectNodeContents(source);
              const bounds = range.getBoundingClientRect();
              return {
                left: bounds.left,
                right: bounds.right,
                width: bounds.width,
                center: bounds.left + bounds.width / 2,
              };
            });
            const activeFilter = element.querySelector('.project-filter[aria-current="true"]');
            const activeFilterStyles = getComputedStyle(activeFilter);
            const activeFilterAfter = getComputedStyle(activeFilter, "::after");
            const header = document.querySelector("[data-site-header]");
            const styles = getComputedStyle(element);
            const heroRect = rect(element);
            const contentRect = rect(element.querySelector(".hero-content"));
            const kicker = element.querySelector(".hero-kicker");
            const kickerRect = rect(kicker);
            const filtersRect = rect(element.querySelector(".project-filters"));
            const gridRect = rect(document.querySelector("[data-project-grid]"));
            // A multi-media card prepends the next media's hidden layer while it loads (media-card R4 slideshow, owner 2026-11-13).
            const firstImageRect = rect(
              document.querySelector("[data-project-grid] img:not([hidden])"),
            );
            const mobile = window.innerWidth <= 680;
            const expectedGutter = mobile
              ? 15
              : Number.parseFloat(
                  getComputedStyle(document.documentElement).getPropertyValue("--gutter"),
                );

            return {
              backgroundIsWhite: isWhite(styles.backgroundColor),
              filterBorders: [...element.querySelectorAll(".project-filter")].map((filter) => getComputedStyle(filter).borderStyle),
              hasHeroSlides: element.querySelector(".hero-slides") !== null,
              // The search bar (root Advertising page only, owner 2026-11-22) keeps an empty img for an uploaded photo; it is not hero media.
              hasHeroMedia: [...element.querySelectorAll("img, figure")].some((node) => !node.closest(".search-bar")),
              hasHeroKicker: Boolean(kicker),
              hasHeroMotto: element.querySelector(".detail-hero-motto") !== null,
              oneH1: document.querySelectorAll("main h1").length === 1,
              headerIsInk: header?.classList.contains("is-ink") === true,
              headingColorIsInk: isInk(getComputedStyle(heading).color),
              headingFits: heading.scrollWidth <= heading.clientWidth + 1 && headingRect.left >= -1 && headingRect.right <= window.innerWidth + 1 && lineRects.every((line) => line.left >= -1 && line.right <= window.innerWidth + 1),
              headingFontSize: Number.parseFloat(getComputedStyle(heading).fontSize),
              strongLineStyle: (() => {
                const strong = heading.querySelector(".detail-title__strong");
                const accent = strong?.querySelector("em");
                const style = strong && getComputedStyle(strong);
                const accentStyle = accent && getComputedStyle(accent);
                return style && accentStyle ? { lineStyle: style.fontStyle, fontStyle: accentStyle.fontStyle, fontWeight: accentStyle.fontWeight, accentText: normalize(accent.textContent) } : null;
              })(),
              headingLineCount: lineRects.length,
              headingText: normalize(heading.textContent),
              kickerText: normalize(kicker.textContent),
              letterSpacing: Number.parseFloat(getComputedStyle(heading).letterSpacing),
              titleAlignment:
                textRects.length === 2 &&
                (mobile
                  ? textRects.every(
                      (textRect) =>
                        Math.abs(
                          textRect.center -
                            (headingRect.left + headingRect.width / 2),
                        ) <= 2,
                    )
                  : Math.abs(textRects[0].left - headingRect.left) <= 2 &&
                    Math.abs(textRects[1].right - headingRect.right) <= 2),
              // Devices with hover: the underline is an ::after that runs like nav (taxonomy R3); touch devices keep text-decoration.
              activeUnderlineVisible: matchMedia("(hover: hover) and (pointer: fine)").matches
                ? activeFilterAfter.transform === "matrix(1, 0, 0, 1, 0, 0)" && activeFilterAfter.height === "3px"
                : activeFilterStyles.textDecorationLine.includes("underline") && activeFilterStyles.textDecorationThickness === "3px" && activeFilterStyles.textUnderlineOffset === "4px",
              contentIsWithinHero: [contentRect, kickerRect, headingRect, filtersRect].every(
                (rect) =>
                  rect.top >= heroRect.top - 1 &&
                  rect.bottom <= heroRect.bottom + 1 &&
                  rect.left >= heroRect.left - 1 &&
                  rect.right <= heroRect.right + 1,
              ),
              titleBlockStartsWithinHero: headingRect.top >= heroRect.top - 1,
              kickerLeadsTitle:
                kickerRect.top < headingRect.top &&
                kickerRect.bottom <= headingRect.top + 1,
              // A long cluster label makes the tablet rail wrap to several lines and grow upward; the rail must still sit below the title or in the bottom 40% of the hero.
              filtersAreLower: filtersRect.top >= Math.min(headingRect.bottom, heroRect.top + heroRect.height * 0.6),
              viewportMinusFifty:
                heroRect.top <= 1 &&
                Math.abs(heroRect.height - (window.innerHeight - 50)) <= 1,
              gridStartsAtHero:
                Math.abs(gridRect.top - heroRect.bottom) <= 1 &&
                Math.abs(firstImageRect.top - heroRect.bottom) <= 1,
              gridEntersViewport: gridRect.top < window.innerHeight,
              gridGutterMatches:
                Math.abs(gridRect.left - expectedGutter) <= 1 &&
                Math.abs(window.innerWidth - gridRect.right - expectedGutter) <= 1,
              noHorizontalOverflow: document.documentElement.scrollWidth - window.innerWidth <= 1,
              tone: element.dataset.headerTone,
            };
          });

          const expectedTitle =
            locale === "en"
              ? "Keep your brand always in sight"
              : "để thương hiệu luôn trong tầm mắt";
          const expectedKicker =
            locale === "en"
              ? "Our featured products"
              : "Sản phẩm tiêu biểu";
          assert(!hero.hasHeroSlides && !hero.hasHeroMedia && hero.hasHeroKicker && !hero.hasHeroMotto && hero.oneH1, `${locale} ${viewport.width}x${viewport.height}: Projects-style text hierarchy or media-free hero contract failed ${JSON.stringify({ slides: hero.hasHeroSlides, media: hero.hasHeroMedia, kicker: hero.hasHeroKicker, motto: hero.hasHeroMotto, oneH1: hero.oneH1 })}`);
          assert(hero.gridEntersViewport && hero.contentIsWithinHero && hero.titleBlockStartsWithinHero && hero.headingFits && hero.noHorizontalOverflow, `${locale} ${viewport.width}x${viewport.height}: hero layout or horizontal bounds failed`);
          if (SOFT) {
            assert(hero.tone === "ink" && hero.headerIsInk, `${locale} ${viewport.width}x${viewport.height}: header did not start in ink tone`);
            assert(hero.backgroundIsWhite && hero.headingColorIsInk, `${locale} ${viewport.width}x${viewport.height}: editorial hero is not white with ink content`);
            assert(hero.viewportMinusFifty && hero.gridStartsAtHero, `${locale} ${viewport.width}x${viewport.height}: hero does not end 50px before the viewport with the first project row attached`);
            assert(hero.kickerText === expectedKicker && hero.kickerLeadsTitle, `${locale} ${viewport.width}x${viewport.height}: hero kicker copy or order changed`);
            assert(hero.headingText === expectedTitle && hero.headingLineCount === 2 && hero.titleAlignment, `${locale} ${viewport.width}x${viewport.height}: two-line title changed or lost its reference alignment ${JSON.stringify({ text: hero.headingText, lines: hero.headingLineCount, aligned: hero.titleAlignment })}`);
            assert(hero.headingFontSize <= 112.1 && hero.letterSpacing >= -4.49, `${locale} ${viewport.width}x${viewport.height}: hero title exceeded the editorial type bounds`);
            // Only "tầm mắt" / "sight" is italic, and every italic hero part is bold 600 (owner 2026-11-22).
            assert(hero.strongLineStyle?.lineStyle === "normal" && hero.strongLineStyle?.fontStyle === "italic" && hero.strongLineStyle?.fontWeight === "600" && hero.strongLineStyle?.accentText === (locale === "en" ? "sight" : "tầm mắt"), `${locale} ${viewport.width}x${viewport.height}: hero emphasis is not only the bold italic last words ${JSON.stringify(hero.strongLineStyle)}`);
            assert(hero.filterBorders.every((border) => border === "none") && hero.activeUnderlineVisible, `${locale} ${viewport.width}x${viewport.height}: filters are not plain text controls with an active underline`);
            assert(hero.filtersAreLower && hero.gridGutterMatches, `${locale} ${viewport.width}x${viewport.height}: lower filter rhythm or grid gutter failed`);
          }
          const kioskFilter = page.locator('[data-masonry-filter="displays-booths"]');
          await kioskFilter.focus();
          assert(
            await kioskFilter.evaluate((filter) => document.activeElement === filter),
            `${locale} ${viewport.width}x${viewport.height}: kiosk filter cannot receive keyboard focus`,
          );

          if (viewport.width <= 390) {
            const firstFilter = page.locator('[data-masonry-filter="all"]');
            const lastFilter = page.locator('[data-masonry-filter="mobile-retail"]');
            await firstFilter.focus();
            for (let index = 0; index < 6; index += 1) {
              await page.keyboard.press("Tab");
            }
            const mobileFilters = await page.locator(".project-filters").evaluate((filters) => {
              const last = filters.lastElementChild;
              const rect = last.getBoundingClientRect();
              const container = filters.getBoundingClientRect();
              return {
                isScrollable: filters.scrollWidth > filters.clientWidth,
                lastFits: rect.left >= container.left - 1 && rect.right <= container.right + 1,
              };
            });
            assert(
              await lastFilter.evaluate((filter) => document.activeElement === filter),
              `${locale} ${viewport.width}x${viewport.height}: Tab did not reach the final mobile filter`,
            );
            assert(mobileFilters.isScrollable && mobileFilters.lastFits, `${locale} ${viewport.width}x${viewport.height}: keyboard focus did not bring the final mobile filter into view`);
            await page.keyboard.press("Enter");
            await page.waitForFunction(
              () => document.querySelector('[data-masonry-filter="mobile-retail"]')?.getAttribute("aria-current") === "true",
              null,
              { timeout: 3_000 },
            );
            await page.keyboard.press("Space");
            assert(
              (await lastFilter.getAttribute("aria-current")) === "true",
              `${locale} ${viewport.width}x${viewport.height}: Space did not preserve final filter activation`,
            );
          }

          assertDiagnostics(diagnostics);
        },
      );
    }
  }
}

async function runAdvertisingGridFocusedChecks() {
  const { ADVERTISING_CATEGORIES, buildAdvertisingArtifact } = await import(pathToFileURL(path.join(SITE_ROOT, "advertising-products", "catalog.mjs")).href);
  const { MASONRY_LAYOUT_VERSION, isWideMedia } = await import(pathToFileURL(path.join(SITE_ROOT, "masonry/layout.mjs")).href);
  const { verifyLayout } = await import(pathToFileURL(path.join(SITE_ROOT, "masonry/replay.mjs")).href);
  const artifact = buildAdvertisingArtifact();
  const matrixWidths = [320, 390, 640, 750, 768, 960, 1024, 1200, 1440, 1920, 2560];
  const contractBoundaryWidths = [750, 960, 1200];
  const columnBoundaryWidths = [500, 735, 990];
  const thresholdWidths = [...new Set([...contractBoundaryWidths, ...columnBoundaryWidths])]
    .flatMap((width) => [width - 1, width, width + 1]);
  const widths = [...new Set([...matrixWidths, ...thresholdWidths])].sort((left, right) => left - right);
  // The algorithm version is pinned by the advertising-products-layout unit test; here only check that the artifact shipped with the compiler.
  assert(artifact.layoutAlgorithmVersion === MASONRY_LAYOUT_VERSION, `Advertising artifact version ${artifact.layoutAlgorithmVersion} differs from compiler ${MASONRY_LAYOUT_VERSION}`);
  assert(
    artifact.cards.every((card) => !Object.prototype.hasOwnProperty.call(card, "presentationCanvas") && !Object.prototype.hasOwnProperty.call(card, "fitMode") && !Object.prototype.hasOwnProperty.call(card, "layoutSpan")),
    "Advertising artifact retained legacy canvas or span authoring fields",
  );
  for (const width of widths) {
    await runPageCase(
      `advertising grid ${width}px`,
      { route: "/advertising-products/", viewport: { width, height: 900 } },
      async (page) => {
        const diagnostics = monitorPage(page);
        await gotoRoute(page, "/advertising-products/");
        await page.waitForFunction(
          () => document.querySelectorAll("[data-project-grid] .masonry-card").length > 0,
          null,
          { timeout: 3_000 },
        );
        await page.evaluate(() => document.fonts?.ready);
        const measured = await page.locator("[data-project-grid]").evaluate((grid) => {
          const gridBounds = grid.getBoundingClientRect();
          const tiles = [...grid.querySelectorAll(".masonry-card")].map((tile) => {
            const rect = tile.getBoundingClientRect();
            const media = tile.querySelector(".masonry-card__media");
            return {
              id: tile.dataset.masonryCard,
              left: Number.parseFloat(tile.style.left),
              top: Number.parseFloat(tile.style.top),
              width: Number.parseFloat(tile.style.width),
              height: Number.parseFloat(tile.style.height),
              visualLeft: rect.left - gridBounds.left,
              visualTop: rect.top - gridBounds.top,
              mediaWidth: media?.getBoundingClientRect().width ?? 0,
              mediaHeight: media?.getBoundingClientRect().height ?? 0,
              images: media?.querySelectorAll("img").length ?? 0,
              // A card with several media also holds the next one of its slideshow (media-card, ab177877); never two of the same.
              duplicateImages: media ? (() => {
                const images = [...media.querySelectorAll("img")];
                return images.length - new Set(images.map((image) => image.dataset.masonryMediaItem ?? image.currentSrc)).size;
              })() : 0,
              fitMode: media?.getAttribute("data-media-fit"),
            };
          });
          return {
            viewportWidth: document.documentElement.clientWidth,
            left: gridBounds.left,
            right: document.documentElement.clientWidth - gridBounds.right,
            width: gridBounds.width,
            overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
            tiles,
            outerToken: Number.parseFloat(getComputedStyle(grid.closest(".masonry-section")).getPropertyValue("--masonry-outer")),
            gapToken: Number.parseFloat(getComputedStyle(grid).getPropertyValue("--masonry-gap")),
            // The card name shows only on a real mouse hover (owner 2026-11-09), takes no space; otherwise there is no caption.
            captionCount: grid.querySelectorAll("figcaption:not(.masonry-card__title)").length,
          };
        });
        const expectedOuter = measured.viewportWidth <= 750 ? 15 : measured.viewportWidth <= 1200 ? 25 : 35;
        const expectedGap = measured.viewportWidth <= 960 ? 15 : measured.viewportWidth <= 1200 ? 25 : 35;
        // advertising-masonry R5: no max width, C = min(4, max(2, floor((W + G) / (220 + G)))).
        const expectedGridWidth = measured.viewportWidth - 2 * expectedOuter;
        const expectedEffectiveOuter = expectedOuter;
        const expectedColumns = Math.min(4, Math.max(2, Math.floor((expectedGridWidth + expectedGap) / (220 + expectedGap))));
        const expectedCardWidth = (expectedGridWidth - expectedGap * (expectedColumns - 1)) / expectedColumns;
        // The grid is laid out in the visit's random order (random browse): rebuild with the same seed as the runtime.
        const seed = await page.evaluate(() => window.TruongThinhMasonry.getBrowseState().seed);
        const expectedLayout = await expectedGridLayout({ artifact, layoutViewportWidth: measured.viewportWidth, seed });
        /** @type {Map<string, any>} */
        const expectedById = new Map();
        expectedLayout.placements.forEach((placement) => expectedById.set(placement.card.id, placement));
        assert(expectedLayout.columns >= 2 && expectedLayout.columns <= 4 && expectedLayout.placements.every((placement) => placement.width === 1 || (expectedLayout.columns >= 3 && isWideMedia(placement.card.media))), `${width}px compiler lost 2..4 columns or spans a non-golden-ratio photo (R5)`);
        const noOverlap = measured.tiles.every((tile, index) => measured.tiles.slice(index + 1).every((next) =>
          Math.min(tile.left + tile.width, next.left + next.width) - Math.max(tile.left, next.left) <= 0.05 ||
          Math.min(tile.top + tile.height, next.top + next.height) - Math.max(tile.top, next.top) <= 0.05,
        ));
        const withinGrid = measured.tiles.every((tile) => tile.left >= -0.05 && tile.left + tile.width <= measured.width + 0.05);
        assert(measured.outerToken === expectedOuter, `${width}px outer token expected ${expectedOuter}, got ${measured.outerToken}`);
        assert(Math.abs(measured.left - expectedEffectiveOuter) <= 0.05, `${width}px effective outer left expected ${expectedEffectiveOuter}, got ${measured.left}`);
        assert(Math.abs(measured.right - expectedEffectiveOuter) <= 0.05, `${width}px effective outer right expected ${expectedEffectiveOuter}, got ${measured.right}`);
        assert(Math.abs(measured.width - expectedGridWidth) <= 0.05, `${width}px grid width expected ${expectedGridWidth}, got ${measured.width}`);
        assert(expectedColumns >= 2 && expectedColumns <= 4, `${width}px expected column contract escaped 2..4: ${expectedColumns}`);
        assert(expectedLayout.columns === expectedColumns, `${width}px compiler columns expected ${expectedColumns}, got ${expectedLayout.columns}`);
        // A golden-ratio card spans 2 columns in a grid of 3+ columns (R5); each card's width is compared with its placement in the check below.
        assert(measured.tiles.every((tile) => [1, 2].some((span) => Math.abs(tile.width - (span * expectedCardWidth + (span - 1) * expectedGap)) <= 0.05)), `${width}px card width is neither one nor two columns: ${JSON.stringify(measured.tiles.slice(0, 6))}`);
        assert(measured.gapToken === expectedGap, `${width}px gap token expected ${expectedGap}, got ${measured.gapToken}`);
        assert(measured.overflow <= 1 && withinGrid, `${width}px horizontal overflow or out-of-grid tile: ${JSON.stringify({ overflow: measured.overflow, withinGrid })}`);
        assert(measured.tiles.length > 0 && measured.tiles.length < 120, `${width}px virtual DOM count ${measured.tiles.length}`);
        assert(noOverlap, `${width}px grid has overlapping runtime tiles`);
        assert(measured.captionCount === 0, `${width}px Advertising grid retains caption nodes`);
        const drifted = measured.tiles.find((tile) => {
          const expected = expectedById.get(tile.id);
          // A card cropped at the bottom edge (R6, at most CROP_CAP) keeps the original image ratio when the crop mediaBleed is added back.
          return !(expected && Math.abs(tile.left - expected.x) <= 0.05 && Math.abs(tile.top - expected.y) <= 0.05 &&
            Math.abs(tile.width - expected.pixelWidth) <= 0.05 && Math.abs(tile.height - expected.pixelHeight) <= 0.05 &&
            Math.abs(tile.mediaWidth - expected.pixelWidth) <= 0.05 && Math.abs(tile.mediaHeight - expected.mediaPixelHeight) <= 0.05 &&
            Math.abs(tile.mediaWidth / (tile.mediaHeight + (expected.mediaBleed ?? 0)) - expected.card.media.width / expected.card.media.height) <= 0.01 &&
            Math.abs(tile.height - tile.mediaHeight) <= 0.05 &&
            tile.images >= 1 && tile.duplicateImages === 0 && tile.fitMode === null &&
            Math.abs(tile.visualLeft - tile.left) <= 0.05 && Math.abs(tile.visualTop - tile.top) <= 0.05);
        });
        assert(!drifted, `${width}px runtime geometry drifted from the replayed cache layout: ${JSON.stringify({ tile: drifted, expected: drifted && expectedById.get(drifted.id) && (({ x, y, pixelWidth, pixelHeight, mediaPixelHeight, mediaBleed }) => ({ x, y, pixelWidth, pixelHeight, mediaPixelHeight, mediaBleed }))(expectedById.get(drifted.id)) })}`);
        // Staggering is now a build-time score, not a hard rule (advertising-masonry R6): check no holes, correct gaps, crop within the cap.
        const verified = verifyLayout(expectedLayout);
        assert(verified.ok, `${width}px replayed layout fails verifyLayout: ${JSON.stringify(verified.errors.slice(0, 5))}`);

        const firstPass = await page.locator("[data-project-grid]").evaluate((grid) =>
          [...grid.querySelectorAll(".masonry-card")].map((tile) => `${tile.dataset.masonryCard}:${tile.style.left}:${tile.style.top}`),
        );
        await page.locator('[data-masonry-filter="displays-booths"]').click();
        await page.locator('[data-masonry-filter="all"]').click();
        // Wait for the grid to settle (no transform, no fade, no animation left, positions still between two reads) instead of
        // a fixed 450ms: a busy runner still leaves the kiosk card at its old spot, and a fading card has not left the DOM at read time.
        await page.waitForFunction(() => {
          const grid = document.querySelector("[data-project-grid]");
          const tiles = [...grid.querySelectorAll(".masonry-card")];
          const key = tiles.map((tile) => `${tile.dataset.masonryCard}:${tile.style.left}:${tile.style.top}`).join();
          // The media-colors placeholder of a card whose image has not arrived loops forever (media-delivery); only finite motion counts.
          const settled = !grid.getAnimations({ subtree: true })
            .filter((animation) => animation.effect?.getComputedTiming().iterations !== Infinity).length &&
            tiles.every((tile) => getComputedStyle(tile).transform === "none" && getComputedStyle(tile).opacity === "1") &&
            key === window.__ttGridKey;
          window.__ttGridKey = key;
          return settled;
        }, null, { polling: 100, timeout: 5_000 });
        const secondPass = await page.locator("[data-project-grid]").evaluate((grid) =>
          [...grid.querySelectorAll(".masonry-card")].map((tile) => `${tile.dataset.masonryCard}:${tile.style.left}:${tile.style.top}`),
        );
        assert(JSON.stringify(secondPass) === JSON.stringify(firstPass), `${width}px filter round-trip changed the loaded deterministic prefix: ${JSON.stringify({ firstPass, secondPass })}`);
        assertDiagnostics(diagnostics);
      },
    );
  }

  for (const width of [751, 1201]) {
    await runPageCase(
      `advertising grid ${width}px with layout scrollbar`,
      { route: "/advertising-products/", viewport: { width, height: 900 } },
      async (page) => {
        const diagnostics = monitorPage(page);
        await page.addInitScript((scrollbarWidth) => {
          const installLayoutScrollbar = () => {
            if (!document.documentElement) return false;
            Object.defineProperty(document.documentElement, "clientWidth", {
              configurable: true,
              get: () => innerWidth - scrollbarWidth,
            });
            const layoutStyle = document.createElement("style");
            layoutStyle.textContent = `body { width: calc(100vw - ${scrollbarWidth}px) !important; }`;
            document.documentElement.prepend(layoutStyle);
            return true;
          };
          if (installLayoutScrollbar()) return;
          const observer = new MutationObserver(() => {
            if (!installLayoutScrollbar()) return;
            observer.disconnect();
          });
          observer.observe(document, { childList: true });
        }, 17);
        await gotoRoute(page, "/advertising-products/");
        await page.waitForFunction(() => {
          const grid = document.querySelector("[data-project-grid]");
          const index = grid?.closest(".masonry-section");
          if (!grid || !index) return false;
          const outer = Number.parseFloat(getComputedStyle(index).getPropertyValue("--masonry-outer"));
          const expectedOuter = document.documentElement.clientWidth <= 750 ? 15 : document.documentElement.clientWidth <= 1200 ? 25 : 35;
          const expectedWidth = Math.min(document.documentElement.clientWidth - 2 * expectedOuter, 1500);
          return outer === expectedOuter && Math.abs(grid.getBoundingClientRect().width - expectedWidth) <= 0.05;
        });
        const measured = await page.locator("[data-project-grid]").evaluate((grid) => {
          const bounds = grid.getBoundingClientRect();
          const index = grid.closest(".masonry-section");
          return {
            innerWidth: window.innerWidth,
            clientWidth: document.documentElement.clientWidth,
            left: bounds.left,
            right: document.documentElement.clientWidth - bounds.right,
            width: bounds.width,
            outerToken: Number.parseFloat(getComputedStyle(index).getPropertyValue("--masonry-outer")),
          };
        });
        const expectedOuter = measured.clientWidth <= 750 ? 15 : measured.clientWidth <= 1200 ? 25 : 35;
        const expectedWidth = Math.min(measured.clientWidth - 2 * expectedOuter, 1500);
        const expectedEffectiveOuter = (measured.clientWidth - expectedWidth) / 2;
        assert(measured.innerWidth > measured.clientWidth, `${width}px did not create a layout-scrollbar width split: ${JSON.stringify(measured)}`);
        assert(measured.outerToken === expectedOuter, `${width}px scrollbar outer token expected ${expectedOuter}: ${JSON.stringify(measured)}`);
        assert(Math.abs(measured.width - expectedWidth) <= 0.05, `${width}px scrollbar grid width expected ${expectedWidth}: ${JSON.stringify(measured)}`);
        assert(
          Math.abs(measured.left - expectedEffectiveOuter) <= 0.05 && Math.abs(measured.right - expectedEffectiveOuter) <= 0.05,
          `${width}px scrollbar margins expected ${expectedEffectiveOuter}: ${JSON.stringify(measured)}`,
        );
        assertDiagnostics(diagnostics);
      },
    );
  }

  await runPageCase(
    "advertising legacy rank-v2 artifact fails before layout",
    { route: "/advertising-products/", viewport: { width: 1440, height: 900 } },
    async (page) => {
      await page.addInitScript((injectedArtifact) => {
        window.__TT_ADVERTISING_ARTIFACT__ = injectedArtifact;
        // Counts card slides: a bad artifact must fail before any card is laid out.
        window.__ttMasonrySlides = 0;
        const animate = Element.prototype.animate;
        Element.prototype.animate = function (keyframes, options) {
          if (options?.id === "masonry-slide") window.__ttMasonrySlides += 1;
          return animate.call(this, keyframes, options);
        };
      }, { ...artifact, layoutAlgorithmVersion: "advertising-rank-v2" });
      await gotoRoute(page, "/advertising-products/");
      await page.waitForFunction(
        () => document.querySelector('[data-barba="container"]')?.dataset.masonryFallback === "failed",
        null,
        { timeout: 6_000 },
      );
      const state = await page.evaluate(() => ({
        slides: window.__ttMasonrySlides,
        fallback: document.querySelector('[data-barba="container"]')?.dataset.masonryFallback,
        gridHidden: document.querySelector("[data-project-grid]")?.hidden,
      }));
      assert(state.slides === 0 && state.fallback === "failed" && state.gridHidden, `rank-v2 artifact did not fail before layout: ${JSON.stringify(state)}`);
    },
  );

  await runPageCase(
    "advertising empty v6 artifact fails before layout",
    { route: "/advertising-products/", viewport: { width: 1440, height: 900 } },
    async (page) => {
      await page.addInitScript((injectedArtifact) => {
        window.__TT_ADVERTISING_ARTIFACT__ = injectedArtifact;
        // Counts card slides: a bad artifact must fail before any card is laid out.
        window.__ttMasonrySlides = 0;
        const animate = Element.prototype.animate;
        Element.prototype.animate = function (keyframes, options) {
          if (options?.id === "masonry-slide") window.__ttMasonrySlides += 1;
          return animate.call(this, keyframes, options);
        };
      }, { ...artifact, cards: [] });
      await gotoRoute(page, "/advertising-products/");
      await page.waitForFunction(
        () => document.querySelector('[data-barba="container"]')?.dataset.masonryFallback === "failed",
        null,
        { timeout: 6_000 },
      );
      const state = await page.evaluate(() => ({
        slides: window.__ttMasonrySlides,
        fallback: document.querySelector('[data-barba="container"]')?.dataset.masonryFallback,
        gridHidden: document.querySelector("[data-project-grid]")?.hidden,
      }));
      assert(state.slides === 0 && state.fallback === "failed" && state.gridHidden, `empty v6 artifact did not fail before layout: ${JSON.stringify(state)}`);
    },
  );
}

async function runAdvertisingKeyboardVirtualizationCheck() {
  const { buildAdvertisingArtifact } = await import(
    pathToFileURL(path.join(SITE_ROOT, "advertising-products", "catalog.mjs")).href
  );
  const { getVirtualWindow } = await import(pathToFileURL(path.join(SITE_ROOT, "masonry/layout.mjs")).href);
  const artifact = buildAdvertisingArtifact();

  await runPageCase(
    "advertising keyboard crosses virtual frontiers",
    { route: "/advertising-products/", viewport: { width: 1440, height: 900 } },
    async (page) => {
      const diagnostics = monitorPage(page);
      await gotoRoute(page, "/advertising-products/");
      await page.waitForFunction(() => document.querySelectorAll("[data-project-grid] .masonry-card").length > 0);
      const layoutViewportWidth = await page.evaluate(() => document.documentElement.clientWidth);
      // Tab order follows the browse visit's random order (R4): rebuild with the same seed and pool as the runtime.
      const seed = await page.evaluate(() => window.TruongThinhMasonry.getBrowseState().seed);
      const layout = await expectedGridLayout({ artifact, layoutViewportWidth, seed });
      const expected = layout.placements.map((placement) => placement.card);
      // Virtual window ceiling: the largest number of cards getVirtualWindow returns at any scroll position. Locomotive scrolls smoothly (lerp) and
      // the runtime receives the position via site:scroll a few ms off from when the test reads gridTop, so comparing with the just-measured scroll range would flake;
      // if virtualization lost its limit, domCount would exceed this ceiling by far (the whole list).
      let maxWindowCount = 0;
      for (let top = 0; top <= layout.totalPixelHeight; top += 4) {
        // The keep zone (removed when more than two viewports away) is the ceiling on mounted cards (advertising-masonry R7).
        maxWindowCount = Math.max(maxWindowCount, getVirtualWindow(layout, { scrollTop: top, viewportHeight: 900, overscan: 900, releaseOverscan: 1800 }).retained.length);
      }
      const readState = () => page.locator("[data-project-grid]").evaluate((grid) => {
        const activeItem = document.activeElement?.closest("[data-masonry-card]");
        const gridTop = grid.getBoundingClientRect().top + window.scrollY;
        return {
          activeId: activeItem?.getAttribute("data-masonry-card"),
          activeRole: activeItem?.getAttribute("role"),
          activePosition: Number(activeItem?.getAttribute("aria-posinset")),
          activeSetSize: Number(activeItem?.getAttribute("aria-setsize")),
          gridRole: grid.getAttribute("role"),
          domCount: grid.querySelectorAll(".masonry-card").length,
          mountedPositions: [...grid.querySelectorAll(".masonry-card")]
            .map((item) => item.getAttribute("aria-posinset"))
            .filter((value) => value !== null)
            .map(Number),
          gridTop,
          scrollY: window.scrollY,
        };
      });

      await page.locator(`[data-masonry-card="${expected[0].id}"] a`).focus();
      const states = [];
      for (let index = 0; index < expected.length; index += 1) {
        let state;
        if (index > 0) {
          // A multi-media card has its own media buttons after its link (media-card R7); Tab past them to the next card.
          for (let stop = 0; stop < 8; stop += 1) {
            await page.keyboard.press("Tab");
            await page.waitForTimeout(25);
            state = await readState();
            if (state.activeId !== expected[index - 1].id) break;
          }
        } else state = await readState();
        assert(
          state.activeId === expected[index].id,
          `Tab left canonical advertising order before item ${index + 1}: ${JSON.stringify(state)}`,
        );
        assert(
          state.domCount <= maxWindowCount + 1 && state.domCount < expected.length,
          `Keyboard virtualization became unbounded at item ${index + 1}: ${JSON.stringify({ state, maxWindowCount })}`,
        );
        states.push(state);
      }

      assert(
        states.every((state, index) => state.gridRole === "list" && state.activeRole === "listitem" &&
          state.activePosition === index + 1 && state.activeSetSize === expected.length),
        `Advertising virtual-list semantics drifted: ${JSON.stringify(states.filter((state, index) =>
          state.gridRole !== "list" || state.activeRole !== "listitem" || state.activePosition !== index + 1 || state.activeSetSize !== expected.length))}`,
      );
      // The backward frontier depends on the lerp speed so build it deterministically: pull the page to the top, the last focused card must be kept (R7).
      await page.evaluate(() => window.TruongThinhMotion.setLogicalScroll(0));
      await page.waitForFunction(
        (id) => !document.querySelector(`[data-project-grid] [data-masonry-card="${id}"]`),
        expected.at(-2).id,
      );
      const endState = await readState();
      assert(
        endState.activeId === expected.at(-1).id && endState.mountedPositions.includes(expected.length),
        `Focused advertising card was not retained outside the virtual window: ${JSON.stringify(endState)}`,
      );
      const endMounted = new Set(endState.mountedPositions);
      const firstBackwardPosition = expected.length - 1;
      assert(!endMounted.has(firstBackwardPosition), `No backward virtual frontier remained after item ${expected.length}: ${JSON.stringify([...endMounted])}`);
      for (let index = expected.length - 2; index >= expected.length - 12; index -= 1) {
        await page.keyboard.press("Shift+Tab");
        await page.waitForTimeout(25);
        const state = await readState();
        assert(
          state.activeId === expected[index].id && state.activePosition === index + 1,
          `Shift+Tab failed to cross backward virtual frontier at item ${index + 1}: ${JSON.stringify(state)}`,
        );
      }
      assertDiagnostics(diagnostics);
    },
  );
}

async function runAdvertisingMediaEntranceChecks() {
  const { buildAdvertisingArtifact } = await import(
    pathToFileURL(path.join(SITE_ROOT, "advertising-products", "catalog.mjs")).href
  );
  const artifact = buildAdvertisingArtifact();
  // The grid is laid out randomly per visit (masonry R4): the deepest card is taken from the layout rebuilt with the same seed, same cache as the runtime.
  const deepestTarget = async (page) => {
    const seed = await page.evaluate(() => window.TruongThinhMasonry.getBrowseState().seed);
    const layout = await expectedGridLayout({ artifact, layoutViewportWidth: 1440, seed });
    return layout.placements.reduce((deepest, placement) =>
      placement.y > deepest.y ? placement : deepest);
  };
  // Images load by srcset variant (media-delivery R3): normalize variant URLs to the original WebP path to compare.
  const basePath = (url) => new URL(url, "http://localhost").pathname
    .replace(/(?:-(?:240|480|960|1600|2048))?\.(?:avif|webp|jxl)$/, ".webp");

  for (const locale of ["vi", "en"]) {
    const route = `${locale === "en" ? "/en" : ""}/advertising-products/`;
    await runPageCase(
      `advertising media entrance ${locale}`,
      { route, viewport: { width: 1440, height: 900 } },
      async (page) => {
        const diagnostics = monitorPage(page);
        let targetImageDelayed = false;
        let target = null;
        // The preview sends no-store (static-release R8), the demo caches content images for a day (_headers). A re-entering card needs the image
        // to be available like the demo, so change the header via CDP Fetch; page.route would make Playwright disable the HTTP cache.
        const cdp = await page.context().newCDPSession(page);
        cdp.on("Fetch.requestPaused", async ({ requestId, request, responseStatusCode, responseHeaders = [] }) => {
          if (target !== null && basePath(request.url) === basePath(target.card.media.src)) {
            targetImageDelayed = true;
            await new Promise((resolve) => setTimeout(resolve, 180));
          }
          // A response still paused when the case closes its page has nobody left to answer; any other error is real.
          const response = await cdp.send("Fetch.getResponseBody", { requestId }).catch((error) => {
            if (/has been closed/.test(error.message)) return null;
            throw error;
          });
          if (!response) return;
          const { body } = response;
          await cdp.send("Fetch.fulfillRequest", {
            requestId,
            responseCode: responseStatusCode,
            responseHeaders: [
              ...responseHeaders.filter(({ name }) => name.toLowerCase() !== "cache-control"),
              { name: "Cache-Control", value: "public, max-age=86400" },
            ],
            body,
          }).catch((error) => console.error(error.message));
        });
        await cdp.send("Fetch.enable", { patterns: [{ urlPattern: "*/assets/content/*", requestStage: "Response" }] });
        await gotoRoute(page, route);
        await page.waitForFunction(
          () => document.querySelectorAll("[data-project-grid] .masonry-card").length > 0,
          null,
          { timeout: 6_000 },
        );
        target = await deepestTarget(page);
        const gridTop = await page.locator("[data-project-grid]").evaluate(
          (grid) => grid.getBoundingClientRect().top + window.scrollY,
        );
        const initiallyMounted = await page.locator(
          `[data-masonry-card="${target.card.id}"]`,
        ).count();
        assert(
          initiallyMounted === 0,
          `${locale} media entrance target was already inside the initial virtual window`,
        );

        const trace = await page.evaluate(async ({ targetId, scrollTop }) => {
          const trace = [{
            elapsed: -1,
            imageOpacity: -1,
            imageReady: false,
            currentSrc: "",
            complete: false,
            naturalWidth: 0,
            intersectsViewport: false,
            opacityAnimations: [],
            shellOpacity: -1,
          }];
          const startedAt = performance.now();
          let readyAt = -1;
          window.scrollTo({ top: scrollTop, behavior: "instant" });
          await new Promise((resolve) => {
            const sample = () => {
              const tile = document.querySelector(`[data-masonry-card="${targetId}"]`);
              const image = tile?.querySelector(".masonry-card__foreground");
              if (tile && image instanceof HTMLImageElement) {
                const imageStyle = getComputedStyle(image);
                const tileRect = tile.getBoundingClientRect();
                trace.push({
                  elapsed: performance.now() - startedAt,
                  imageOpacity: Number.parseFloat(imageStyle.opacity),
                  imageReady: image.classList.contains("is-masonry-media-ready"),
                  currentSrc: image.currentSrc,
                  complete: image.complete,
                  naturalWidth: image.naturalWidth,
                  intersectsViewport: tileRect.bottom > 0 && tileRect.top < innerHeight,
                  // Reveal Kính runs image opacity with Web Animations, not CSS transitions (loading glass R2).
                  opacityAnimations: image.getAnimations()
                    .filter((animation) => animation.effect.getKeyframes().some((frame) => "opacity" in frame))
                    .map((animation) => {
                      const { delay, duration, endTime, easing } = animation.effect.getComputedTiming();
                      return { delay, duration, endTime, easing };
                    }),
                  shellOpacity: Number.parseFloat(getComputedStyle(tile).opacity),
                  blur: image.style.filter.startsWith("blur("),
                  // Frosted reveal (progressive-loading R9, owner 2026-11-12): the image is shown under the Flow frame, whose still turns
                  // transparent while the grid canvas draws the frosted copy and clears it.
                  frosted: tile.querySelector("[data-masonry-loading-skeleton]")?.style.opacity === "0",
                });
                if (image.classList.contains("is-masonry-media-ready") && image.naturalWidth && !trace.at(-1).blur
                  && readyAt < 0) {
                  readyAt = performance.now();
                }
              }
              // A heavily loaded machine makes frames sparse: sample until the image reaches its final opacity and the blur is removed, not on a fixed mark.
              if (
                (readyAt < 0 && performance.now() - startedAt < 6_000) ||
                (readyAt >= 0 && trace.at(-1).imageOpacity < 0.999 && performance.now() - readyAt < 3_000)
              ) requestAnimationFrame(sample);
              else resolve(undefined);
            };
            requestAnimationFrame(sample);
          });
          return trace.slice(1);
        }, { targetId: target.card.id, scrollTop: gridTop + target.y - 200 });
        // The image is ready but not fully shown because the opacity fade is running (a sparse frame may not fall mid-fade).
        const fading = trace.find((sample) => sample.intersectsViewport && sample.imageReady &&
          sample.imageOpacity < 0.98 && sample.opacityAnimations.length > 0);
        const final = trace.at(-1);
        const firstReady = trace.find((sample) => sample.imageReady);
        // 0.6s rhythm (design-system motion.md, image in card): the image shows 0.13s to 0.39s, cubic-bezier(0.65, 0, 0.35, 1).
        const fade = fading?.opacityAnimations[0];
        // progressive-loading R9: the image waits hidden under its Flow frame, never blurred, then shows within the 0.6s reveal: through the frosted
        // copy on the grid canvas, or the crossfade when the canvas does not draw that frame yet (both owner 2026-11-12).
        assert(
          targetImageDelayed && final?.imageReady && final.imageOpacity >= 0.999 && !final.blur &&
            final.currentSrc && final.complete && final.naturalWidth > 0 &&
            trace.every((sample) => !sample.blur) &&
            trace.filter((sample) => !sample.imageReady).every((sample) => sample.imageOpacity === 0) &&
            ((fade && Math.abs(fade.delay - 130) <= 5 && Math.abs(fade.endTime - 390) <= 5 &&
              fade.easing === "cubic-bezier(0.65, 0, 0.35, 1)") ||
              // Frosted: the still turns transparent as the image is shown, and the frame stays until the glass clears (0.6s).
              (firstReady && trace.some((sample) => sample.intersectsViewport && sample.imageReady && sample.frosted
                && sample.elapsed - firstReady.elapsed <= 600))) &&
            trace.every((sample) => sample.shellOpacity >= 0.999),
          `${locale} fresh deep card skipped the 0.6s reveal (frosted or image fade): ${JSON.stringify(trace)}`,
        );

        const captureReplay = async (cycle) => {
          await page.evaluate((scrollTop) => window.scrollTo({ top: scrollTop, behavior: "instant" }), gridTop);
          await page.waitForFunction(
            (targetId) => !document.querySelector(`[data-masonry-card="${targetId}"]`),
            target.card.id,
            { timeout: 6_000 },
          );
          const replay = await page.evaluate(async ({ targetId, scrollTop }) => {
            const events = [];
            const capture = (event) => {
              if (
                event.target?.classList?.contains("masonry-card__foreground") &&
                event.target.closest("[data-masonry-card]")?.dataset.masonryCard === targetId &&
                event.propertyName === "opacity"
              ) {
                events.push(event.type);
              }
            };
            for (const type of ["transitionrun", "transitionstart", "transitionend"]) {
              document.addEventListener(type, capture, true);
            }
            window.scrollTo({ top: scrollTop, behavior: "instant" });
            const samples = [];
            const startedAt = performance.now();
            let mountedAt = -1;
            let readyAt = -1;
            await new Promise((resolve) => {
              const sample = () => {
                const tile = document.querySelector(`[data-masonry-card="${targetId}"]`);
                const image = tile?.querySelector(".masonry-card__foreground");
                if (tile && image) {
                  if (mountedAt < 0) mountedAt = performance.now();
                  if (
                    readyAt < 0 &&
                    image.classList.contains("is-masonry-media-ready")
                  ) readyAt = performance.now();
                  const rect = tile.getBoundingClientRect();
                  samples.push({
                    opacity: Number.parseFloat(getComputedStyle(image).opacity),
                    ready: image.classList.contains("is-masonry-media-ready"),
                    intersectsViewport: rect.bottom > 0 && rect.top < innerHeight,
                    shellOpacity: Number.parseFloat(getComputedStyle(tile).opacity),
                    // The skeleton is a canvas, the reveal Kính has data-glass-reveal, an image waiting to load carries a blur (progressive-loading R9).
                    overlay: Boolean(tile.querySelector("canvas, [data-glass-reveal]"))
                      || image.style.filter.startsWith("blur("),
                    animations: tile.getAnimations({ subtree: true })
                      .filter((animation) => animation.playState === "running").length,
                  });
                }
                if (
                  (mountedAt < 0 && performance.now() - startedAt < 3_000) ||
                  (mountedAt >= 0 && readyAt < 0 && performance.now() - mountedAt < 3_000) ||
                  (readyAt >= 0 && performance.now() - readyAt < 750)
                ) requestAnimationFrame(sample);
                else resolve(undefined);
              };
              requestAnimationFrame(sample);
            });
            for (const type of ["transitionrun", "transitionstart", "transitionend"]) {
              document.removeEventListener(type, capture, true);
            }
            return { events, samples, decodeMs: readyAt - mountedAt };
          }, { targetId: target.card.id, scrollTop: gridTop + target.y - 200 });
          // loading-glass R3: a card re-entering after fully leaving the viewport (including virtualization remount) shows the image directly at final
          // opacity, with no skeleton, Kính or crossfade. Virtualization creates a new img, and a cached image still needs decoding so it is
          // blank while decoding: one to three frames, up to 300ms on a busy cloud machine; the 500ms ceiling catches a wait on something else. A busy runner
          // has one 590ms long frame, so a blank of up to three frames also counts as decoding even past 500ms.
          const visible = replay.samples.filter((sample) => sample.intersectsViewport);
          const firstReady = visible.findIndex((sample) => sample.ready);
          const blankFrames = replay.samples.findIndex((sample) => sample.ready);
          // A long jump is a fast swipe: the card replaces a placeholder card so the image fades in over 0.45s with one opacity animation
          // (loading-glass R10); a cached image not yet decoded when the real card attaches goes into the blurred-image flow, so the blur layer remains during the fade.
          // Outside that fade there is still no skeleton, Kính or CSS transition.
          const fading = (sample) => sample.animations === 1;
          assert(
            firstReady >= 0 && (replay.decodeMs <= 500 || blankFrames <= 3) &&
              visible.every((sample, index) => (index < firstReady ? sample.opacity === 0 : sample.ready &&
                (sample.opacity >= 0.999 || fading(sample))) && sample.shellOpacity >= 0.999 && (!sample.overlay || (sample.ready && fading(sample))) &&
                (sample.animations === 0 || fading(sample))) &&
              // A runner without GPU may lag a frame longer than the sampling window: an animation still running means the fade is not done, not stuck.
              (visible.at(-1).opacity >= 0.999 || fading(visible.at(-1))) &&
              replay.events.length === 0,
            `${locale} media re-entry cycle ${cycle} replayed its entrance instead of showing at once: ${JSON.stringify(replay)}`,
          );
          const partial = await page.evaluate(async (targetId) => {
            const events = [];
            const capture = (event) => {
              if (
                event.target?.classList?.contains("masonry-card__foreground") &&
                event.target.closest("[data-masonry-card]")?.dataset.masonryCard === targetId &&
                event.propertyName === "opacity"
              ) {
                events.push(event.type);
              }
            };
            document.addEventListener("transitionrun", capture, true);
            window.scrollBy(0, 24);
            await new Promise((resolve) => setTimeout(resolve, 180));
            document.removeEventListener("transitionrun", capture, true);
            const tile = document.querySelector(`[data-masonry-card="${targetId}"]`);
            const rect = tile?.getBoundingClientRect();
            return {
              events,
              intersectsViewport: Boolean(rect && rect.bottom > 0 && rect.top < innerHeight),
            };
          }, target.card.id);
          assert(
            partial.intersectsViewport && partial.events.length === 0,
            `${locale} partial visibility restarted media fade in cycle ${cycle}: ${JSON.stringify(partial)}`,
          );
        };
        await captureReplay(1);
        await captureReplay(2);
        assertDiagnostics(diagnostics);
      },
    );

    await runPageCase(
      `advertising media entrance reduced ${locale}`,
      { route, viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" },
      async (page) => {
        const diagnostics = monitorPage(page);
        await gotoRoute(page, route);
        await page.waitForFunction(
          () => document.querySelectorAll("[data-project-grid] .masonry-card").length > 0,
          null,
          { timeout: 6_000 },
        );
        const target = await deepestTarget(page);
        const gridTop = await page.locator("[data-project-grid]").evaluate(
          (grid) => grid.getBoundingClientRect().top + window.scrollY,
        );
        await page.evaluate(
          (scrollTop) => window.scrollTo({ top: scrollTop, behavior: "instant" }),
          gridTop + target.y - 200,
        );
        await page.waitForFunction(
          (targetId) => document.querySelector(
            `[data-masonry-card="${targetId}"] .masonry-card__foreground.is-masonry-media-ready`,
          ),
          target.card.id,
          { timeout: 6_000 },
        );
        const state = await page.locator(
          `[data-masonry-card="${target.card.id}"]`,
        ).evaluate((tile) => {
          const image = tile.querySelector(".masonry-card__foreground");
          const imageStyle = getComputedStyle(image);
          return {
            reduced: matchMedia("(prefers-reduced-motion: reduce)").matches,
            imageOpacity: Number.parseFloat(imageStyle.opacity),
            transitionDurations: imageStyle.transitionDuration
              .split(",")
              .map((value) => Number.parseFloat(value)),
            shellOpacity: Number.parseFloat(getComputedStyle(tile).opacity),
          };
        });
        assert(
          state.reduced && state.imageOpacity >= 0.999 &&
            state.transitionDurations.every((duration) => duration <= 0.01) &&
            state.shellOpacity >= 0.999,
          `${locale} reduced-motion media entrance was not instant: ${JSON.stringify(state)}`,
        );
        assertDiagnostics(diagnostics);
      },
    );
  }
}

async function runAdvertisingMediaFocusedChecks() {
  const { ADVERTISING_CATEGORIES, buildAdvertisingArtifact } = await import(
    pathToFileURL(path.join(SITE_ROOT, "advertising-products", "catalog.mjs")).href
  );
  const { compileMasonryLayout, getVirtualWindow, matchesFilter } = await import(
    pathToFileURL(path.join(SITE_ROOT, "masonry/layout.mjs")).href
  );
  const artifact = buildAdvertisingArtifact();
  const categoryOrder = artifact.categories.map((category) => category.slug);
  // The number of cards per group is decided by the catalog (taxonomy adds images); here check media is not duplicated, rank is contiguous, FIFO.
  const expectedCounts = Object.fromEntries(categoryOrder.map((slug) => [slug, artifact.cards.filter((card) => card.category === slug).length]));
  const expectedMediaPaths = new Set(
    artifact.cards.map((card) => new URL(card.media.src, "http://localhost").pathname),
  );
  const expectedCardCount = Object.values(expectedCounts).reduce((sum, count) => sum + count, 0);
  assert(artifact.cards.length === expectedCardCount, `Advertising artifact expected ${expectedCardCount} cards, got ${artifact.cards.length}`);
  assert(expectedMediaPaths.size === expectedCardCount, `Advertising artifact expected ${expectedCardCount} unique media paths, got ${expectedMediaPaths.size}`);
  assert(
    artifact.cards.every((card, index) => card.rank === index),
    `Advertising artifact ranks must be continuous from 0 through ${expectedCardCount - 1}`,
  );
  for (const category of artifact.categories) {
    const cards = artifact.cards
      .filter((card) => card.category === category.slug)
      .sort((left, right) => left.sourceOrder - right.sourceOrder || left.id.localeCompare(right.id));
    const layout = compileMasonryLayout({
      cards: artifact.cards,
      categoryOrder,
      datasetVersion: artifact.datasetVersion,
      filter: category.slug,
      layoutViewportWidth: 1440,
    });
    // The cluster layout includes cards with a secondary product in the cluster (taxonomy R1), ordered by sourceOrder then id.
    const pool = artifact.cards.filter((card) => matchesFilter(card, category.slug))
      .sort((left, right) => left.sourceOrder - right.sourceOrder || left.id.localeCompare(right.id));
    assert(
      cards.length === expectedCounts[category.slug] &&
        cards.every((card, index) => card.sourceOrder === index) &&
        layout.placements.length === pool.length &&
        // Layout order is FIFO by source; the visual order (by top) may differ when a two-column card drops to a lower bottom (R5).
        layout.diagnostics.placementOrder.every((id, index) => id === pool[index].id) &&
        new Set(layout.placements.map(({ card }) => card.id)).size === pool.length &&
        pool.every(({ id }) => layout.placements.some(({ card }) => card.id === id)),
      `${category.slug} count or pool order drifted`,
    );
  }
  const rankedLayout = compileMasonryLayout({
    cards: artifact.cards,
    categoryOrder,
    datasetVersion: artifact.datasetVersion,
    filter: "all",
    layoutViewportWidth: 1440,
  });
  assert(
    rankedLayout.placements.length === expectedCardCount &&
      rankedLayout.placements.map((placement) => placement.card.rank).sort((left, right) => left - right)
        .every((rank, index) => rank === index),
    `All layout did not retain all ${expectedCardCount} ranked cards`,
  );
  // The grid is laid out in the visit's random order (random browse): rebuild with the same seed and pool as the runtime.
  const browseLayout = async (page, filter, layoutViewportWidth) => expectedGridLayout({
    artifact, filter, layoutViewportWidth, seed: await page.evaluate(() => window.TruongThinhMasonry.getBrowseState().seed),
  });

  const readGridState = (page) => page.locator("[data-project-grid]").evaluate((grid) => {
    const bounds = grid.getBoundingClientRect();
    const tiles = [...grid.querySelectorAll(".masonry-card:not([hidden])")].map((tile) => {
      const rect = tile.getBoundingClientRect();
      const image = tile.querySelector(".masonry-card__foreground");
      return {
        id: tile.dataset.masonryCard,
        category: tile.dataset.masonryCategory,
        left: Number.parseFloat(tile.style.left),
        top: Number.parseFloat(tile.style.top),
        width: Number.parseFloat(tile.style.width),
        height: Number.parseFloat(tile.style.height),
        visualLeft: rect.left - bounds.left,
        visualTop: rect.top - bounds.top,
        source: image?.dataset.src || (image?.currentSrc ? new URL(image.currentSrc).pathname : ""),
        transitionDuration: getComputedStyle(tile).transitionDuration,
        transform: getComputedStyle(tile).transform,
      };
    });
    return {
      tiles,
      totalDomCount: grid.querySelectorAll(".masonry-card").length,
      gridTop: bounds.top + window.scrollY,
      gridWidth: bounds.width,
      gridHeight: Number.parseFloat(grid.style.height),
      scrollY: window.scrollY,
      viewportHeight: window.innerHeight,
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      rawHtmlText: /(?:<|&lt;)figure\b/i.test(grid.textContent),
      noscript: grid.querySelector("noscript") !== null,
      activeFilter: document.querySelector('[data-masonry-filter][aria-current="true"]')?.getAttribute("data-masonry-filter"),
      categoryQuery: new URLSearchParams(location.search).get("category"),
      pathname: location.pathname,
    };
  });
  const assertGridState = (state, layout, label) => {
    const localScroll = Math.max(0, state.scrollY - state.gridTop);
    const windowed = getVirtualWindow(layout, {
      scrollTop: localScroll,
      viewportHeight: state.viewportHeight,
      overscan: state.viewportHeight,
      releaseOverscan: 2 * state.viewportHeight,
    });
    // The build zone must be fully present; built cards may only remain in the keep zone (two viewports), in layout order (masonry R7).
    const expected = windowed.retained;
    const expectedById = new Map(expected.map((placement) => [placement.card.id, placement]));
    const domIds = state.tiles.map((tile) => tile.id);
    const inLayoutOrder = domIds.every((id, index) => index === 0 || expected.findIndex((p) => p.card.id === id) > expected.findIndex((p) => p.card.id === domIds[index - 1]));
    const overlap = state.tiles.some((first, index) => state.tiles.slice(index + 1).some((second) =>
      Math.min(first.left + first.width, second.left + second.width) - Math.max(first.left, second.left) > 0.05 &&
      Math.min(first.top + first.height, second.top + second.height) - Math.max(first.top, second.top) > 0.05,
    ));
    const checks = {
      order: inLayoutOrder && windowed.items.every((placement) => domIds.includes(placement.card.id)),
      geometry: state.tiles.every((tile) => {
          const placement = expectedById.get(tile.id);
          return placement && Math.abs(tile.left - Reflect.get(placement, "x")) <= 0.05 &&
            Math.abs(tile.top - Reflect.get(placement, "y")) <= 0.05 &&
            Math.abs(tile.width - Reflect.get(placement, "pixelWidth")) <= 0.05 &&
            Math.abs(tile.height - Reflect.get(placement, "pixelHeight")) <= 0.05 &&
            Math.abs(tile.visualLeft - tile.left) <= 1 && Math.abs(tile.visualTop - tile.top) <= 1 &&
            tile.transitionDuration.split(",").every((value) => Math.abs(Number.parseFloat(value)) < 0.01) &&
            (!tile.transform || tile.transform === "none") &&
            tile.left >= -0.05 && tile.left + tile.width <= state.gridWidth + 0.05;
        }),
      boundedDom: state.tiles.length > 0 && state.tiles.length < expectedCardCount && state.totalDomCount === state.tiles.length,
      gridHeight: state.gridHeight >= layout.totalPixelHeight - 0.05
        && state.gridHeight <= layout.totalPixelHeight + state.viewportHeight + 2 * layout.interCardGap + 0.05,
      safeSurface: state.overflow <= 1 && !overlap && !state.rawHtmlText && !state.noscript,
    };
    assert(Object.values(checks).every(Boolean),
      `${label} virtual window, geometry, or source-text safety failed: ${JSON.stringify({ checks, state, expected: expected.map((placement) => placement.card.id) })}`);
  };

  // Scroll, resize and filter rebuild the window via rAF and then run the 0.4s transition; a loaded machine lags by a few hundred ms more.
  // Wait for the grid to match the expected layout; on timeout throw the last mismatch error.
  const settledGridState = async (page, layout, label, timeout = 5_000) => {
    const deadline = Date.now() + timeout;
    for (;;) {
      const state = await readGridState(page);
      try {
        assertGridState(state, layout, label);
        return state;
      } catch (error) {
        if (Date.now() > deadline) throw error;
        await page.waitForTimeout(50);
      }
    }
  };

  await runPageCase(
    `advertising ${expectedCardCount}-media lazy virtual window`,
    { route: "/advertising-products/", viewport: { width: 1440, height: 900 } },
    async (page) => {
      const diagnostics = monitorPage(page);
      const mediaRequestPaths = new Set();
      const mediaResponseStatuses = new Map();
      // The browser loads responsive variants (name.jxl, name-480.webp, name-1600.jxl...); normalize to the card's original file.
      const originalPath = (pathname) => pathname.replace(/(?:-(?:240|480|960|1600|2048))?\.(?:avif|webp|jxl)$/, ".webp");
      const mediaPath = (url) => originalPath(new URL(url).pathname);
      page.on("request", (request) => {
        const pathname = mediaPath(request.url());
        if (request.resourceType() === "image" && pathname.startsWith("/assets/content/projects/advertising/")) {
          mediaRequestPaths.add(pathname);
        }
      });
      page.on("response", (response) => {
        const pathname = mediaPath(response.url());
        if (response.request().resourceType() !== "image" || !pathname.startsWith("/assets/content/projects/advertising/")) return;
        const previous = mediaResponseStatuses.get(pathname);
        mediaResponseStatuses.set(pathname, previous ? `${previous},${response.status()}` : String(response.status()));
      });
      await gotoRoute(page, "/advertising-products/");
      await page.waitForFunction(
        () => document.querySelectorAll("[data-project-grid] .masonry-card").length > 0,
        null,
        { timeout: 6_000 },
      );
      await page.waitForTimeout(500);
      const initial = await readGridState(page);
      const pageLayout = await browseLayout(page, "all", 1440);
      assertGridState(initial, pageLayout, "initial direct load");
      await page.waitForFunction(() => document.querySelector("[data-project-grid] .masonry-card__foreground")?.classList.contains("is-masonry-media-ready"));
      const hoverTile = page.locator("[data-project-grid] .masonry-card").first();
      await hoverTile.hover();
      await page.waitForTimeout(700);
      const naturalHoverScale = await hoverTile.locator(".masonry-card__foreground:not([hidden])").first().evaluate((image) =>
        new DOMMatrixReadOnly(getComputedStyle(image).transform).a,
      );
      // media-card R3: a card does not zoom its media on hover, it only overlays darkness (checked in site-media-card-m01b).
      assert(naturalHoverScale === 1, `Natural advertising hover scale is ${naturalHoverScale}`);
      // Moving the mouse off the grid: a card re-attached under the pointer runs the hover darkness (R3), not the image's entrance effect.
      await page.mouse.move(0, 0);
      const initialTileIds = initial.tiles.map((tile) => tile.id);
      let timeOrigin = await page.evaluate(() => performance.timeOrigin);
      const initialRequests = new Set(mediaRequestPaths);
      // A mounted card may load every one of its media: the next slide during the dwell (media-card R4, owner 2026-11-22) and, on PC,
      // the 240 file of each other media for its frosted wait layer (media-card R5, owner 2026-11-12).
      const cardMedia = new Map(require("../../src/site/advertising-products/catalog.mjs").ADVERTISING_CARDS
        .map((card) => [card.id, card.mediaItems.flatMap((item) => [item.src, item.posterSrc]).filter(Boolean).map(originalPath)]));
      const initialSources = new Set(initial.tiles.flatMap((tile) => [originalPath(tile.source), ...(cardMedia.get(tile.id) || [])]));
      assert(
        initialRequests.size > 0 && initialRequests.size < expectedCardCount &&
          [...initialRequests].every((pathname) => initialSources.has(pathname)),
        `Initial lazy requests escaped the mounted virtual window: ${JSON.stringify({ requests: [...initialRequests], sources: [...initialSources] })}`,
      );

      for (const language of ["en", "vi"]) {
        await openMenu(page);
        await page.locator(`#site-menu [data-language-option="${language}"]`).click();
        await page.waitForFunction(
          (expected) =>
            document.documentElement.lang === expected &&
            // Vietnamese lives at the root, English under /en (owner 2026-11-22).
            location.pathname === (expected === "vi" ? "/" : `/${expected}/`) + "advertising-products/" &&
            !document.querySelector("#site-menu")?.hasAttribute("open") &&
            // Wait for the language-switch page change to finish: the page is still scaling and the menu does not accept clicks yet.
            !document.body.classList.contains("is-transitioning"),
          language,
          { timeout: 6_000 },
        );
        await page.waitForTimeout(500);
        const localized = await settledGridState(page, pageLayout, `${language} locale round-trip`);
        // Switching language reloads the page like F5 (site-shell R5, #735) but keeps the seed through the handoff (advertising-masonry):
        // new page, same card order.
        const reloadedOrigin = await page.evaluate(() => performance.timeOrigin);
        assert(
          JSON.stringify(localized.tiles.map((tile) => tile.id)) === JSON.stringify(initialTileIds) &&
            reloadedOrigin !== timeOrigin,
          `${language} locale round-trip must reload like F5 and keep the ${expectedCardCount}-card order`,
        );
        timeOrigin = reloadedOrigin;
      }

      for (const category of artifact.categories) {
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.locator(`[data-masonry-filter="${category.slug}"]`).click();
        await page.waitForFunction(
          (slug) => document.querySelector(`[data-masonry-filter="${slug}"]`)?.getAttribute("aria-current") === "true",
          category.slug,
          { timeout: 3_000 },
        );
        // A card is pinned only once the transition runs fully (R6); a busy runner does that later than 400ms.
        await page.waitForFunction(
          () => [...document.querySelectorAll("[data-project-grid] .masonry-card")].every((tile) => ["", "none"].includes(tile.style.transform)),
          null,
          { timeout: 3_000 },
        );
        const filteredLayout = await browseLayout(page, category.slug, 1440);
        const filtered = await settledGridState(page, filteredLayout, `${category.slug} filter`);
        assert(
          // A cluster has its own page so the URL is the cluster page path, no more ?category= (taxonomy R4).
          filtered.activeFilter === category.slug && filtered.categoryQuery === null &&
            filtered.pathname === `/advertising-products/${category.slugVi}/` &&
            filtered.tiles.every((tile) => matchesFilter(artifact.cards.find(({ id }) => id === tile.id), category.slug)),
          `${category.slug} filter retained a wrong category or URL state`,
        );
      }

      await page.evaluate(() => window.scrollTo(0, 0));
      await page.locator('[data-masonry-filter="all"]').click();
      await page.waitForFunction(
        () => document.querySelector('[data-masonry-filter="all"]')?.getAttribute("aria-current") === "true",
        null,
        { timeout: 3_000 },
      );
      await page.waitForTimeout(500);
      await page.setViewportSize({ width: 1200, height: 900 });
      await page.waitForTimeout(500);
      const resizedLayout = await browseLayout(page, "all", 1200);
      await settledGridState(page, resizedLayout, "1200px resize");

      await page.setViewportSize({ width: 1440, height: 900 });
      await page.waitForTimeout(500);
      await page.waitForFunction(() => {
        const card = document.querySelector("[data-project-grid] .masonry-card");
        const image = card?.querySelector(".masonry-card__foreground:not([hidden])");
        return image?.classList.contains("is-masonry-media-ready")
          && Number.parseFloat(getComputedStyle(image).opacity) >= 0.999;
      });
      const replayFixtureId = await page.locator("[data-project-grid] .masonry-card").first().evaluate((card) => {
        window.__ttAdvertisingOneShotNode = card;
        return card.dataset.masonryCard;
      });
      const gridTop = await page.locator("[data-project-grid]").evaluate((grid) => grid.getBoundingClientRect().top + window.scrollY);
      // The pointer is still on the filter button: scrolling slides cards under it, and hovering a multi-media card
      // (media-card R3, R7 merged cards) loads its next item, which is not a lazy-window request. Park it off the grid.
      await page.mouse.move(0, 0);
      const step = 450;
      // The shared queue never cancels a download (media-card R5, owner 2026-11-12), so a file asked for by a card mounted at an earlier
      // step may start now: count every media of every card mounted so far.
      const mounted = new Set(initialSources);
      for (let localY = 0; localY <= pageLayout.totalPixelHeight; localY += step) {
        const requestedBefore = new Set(mediaRequestPaths);
        await page.evaluate((scrollTop) => window.scrollTo(0, scrollTop), gridTop + localY);
        await page.waitForTimeout(180);
        const state = await settledGridState(page, pageLayout, `stepped scroll ${localY}px`);
        for (const tile of state.tiles) [originalPath(tile.source), ...(cardMedia.get(tile.id) || [])].forEach((media) => mounted.add(media));
        const requestedNow = [...mediaRequestPaths].filter((pathname) => !requestedBefore.has(pathname));
        assert(
          requestedNow.every((pathname) => mounted.has(pathname)),
          `Lazy request started outside the mounted window at ${localY}px: ${JSON.stringify({ requestedNow, mounted: [...mounted] })}`,
        );
      }
      await page.waitForFunction(
        () => window.__ttAdvertisingOneShotNode && !window.__ttAdvertisingOneShotNode.isConnected,
        null,
        { timeout: 3_000 },
      );
      await page.waitForTimeout(800);
      const requested = new Set(mediaRequestPaths);
      const responded = new Set(mediaResponseStatuses.keys());
      const badResponses = [...mediaResponseStatuses].filter(([, statuses]) =>
        statuses.split(",").some((status) => Number(status) !== 200));
      assert(
        // Every card shown, plus other media of multi-media cards (slideshow next image, PC 240 wait files), never a file outside the catalog.
        [...expectedMediaPaths].every((pathname) => requested.has(pathname)) &&
          [...requested].every((pathname) => [...cardMedia.values()].some((media) => media.includes(pathname))) &&
          responded.size === requested.size && [...requested].every((pathname) => responded.has(pathname)) &&
          badResponses.length === 0,
        `Stepped lazy sweep did not load the ${expectedCardCount} card media (and only catalog media) with HTTP 200: ${JSON.stringify({ requested: [...requested], expected: [...expectedMediaPaths], badResponses })}`,
      );

      // The pointer is still on the filter button just clicked: a card re-attached under it runs the 600ms hover darkness (R3), not the entrance effect.
      await page.mouse.move(0, 0);
      await page.evaluate((scrollTop) => window.scrollTo(0, scrollTop), gridTop);
      await page.waitForFunction(
        (id) => {
          const current = document.querySelector(`[data-project-grid] [data-masonry-card="${id}"]`);
          // A multi-media card keeps its other media layers hidden (media-card R5); the shown layer is the one checked.
          const image = current?.querySelector(".masonry-card__foreground:not([hidden])");
          return current && current !== window.__ttAdvertisingOneShotNode
            && image?.classList.contains("is-masonry-media-ready");
        },
        replayFixtureId,
        // The re-attach waits for the virtual window to reach the card after the scroll; 3s ran out on a 2-core CI runner. "Immediately"
        // is checked below on the node itself (no entrance animation, full opacity), not by this wait.
        { timeout: 8_000 },
      );
      const replay = await page.locator("[data-project-grid]").evaluate((grid, id) => {
        const current = grid.querySelector(`[data-masonry-card="${id}"]`);
        const image = current?.querySelector(".masonry-card__foreground:not([hidden])");
        // A multi-media card may already be sliding to its next media (slideshow, media-card R4, owner 2026-11-13): the strip moves
        // its lanes by transform and the pill changes tone, which is not an entrance replay (the entrance fades opacity).
        const keyframeKeys = new Set(["offset", "computedOffset", "easing", "composite", "transform", "translate"]);
        const slide = (animation) => animation.transitionProperty
          ? ["color", "background-color"].includes(animation.transitionProperty) && Boolean(animation.effect?.target?.closest?.(".card-media__pill"))
          : animation.effect?.getKeyframes().every((frame) => Object.keys(frame).every((key) => keyframeKeys.has(key)));
        // A card that replaces a temp card of a fast or far scroll (loading-glass R10) fades its loaded media in over 0.6s: the R3
        // exception, not an entrance replay. A loaded 2-core runner gets there on this jump back to the top; a fast machine mounts directly.
        // 600ms is GHOST_FADE_MS (masonry/mount-budget.mjs).
        const ghostFade = (animation) => Boolean(current?.masonryGhost?.isConnected) && image && animation.effect?.target === image
          && animation.effect.getTiming().duration === 600 && animation.effect.getTiming().delay === 0
          && JSON.stringify(animation.effect.getKeyframes().map(({ opacity }) => opacity)) === JSON.stringify(["0", "1"]);
        const running = current?.getAnimations({ subtree: true })
          .filter((animation) => animation.playState === "running" && !slide(animation));
        const ghostFades = running?.filter(ghostFade) ?? [];
        return {
          ghostFades: ghostFades.length,
          oldConnected: window.__ttAdvertisingOneShotNode?.isConnected,
          sameNode: current === window.__ttAdvertisingOneShotNode,
          ready: image?.classList.contains("is-masonry-media-ready"),
          opacity: image ? Number.parseFloat(getComputedStyle(image).opacity) : -1,
          runningAnimations: running ? running.length - ghostFades.length : -1,
          animations: running
            ?.map((animation) => `${animation.animationName || animation.transitionProperty}:${animation.effect?.target?.className}`),
        };
      }, replayFixtureId);
      // loading-glass R3, masonry R8: a card whose image already loaded shows the image immediately on re-attach, without rerunning the entrance effect.
      assert(
        !replay.oldConnected && !replay.sameNode && replay.ready &&
          (replay.ghostFades > 0 || replay.opacity >= 0.999) && replay.runningAnimations === 0,
        `Virtual remount replayed its media entrance instead of showing it at once: ${JSON.stringify(replay)}`,
      );
      await page.waitForFunction(
        () => {
          const image = document.querySelector("[data-project-grid] .masonry-card__foreground:not([hidden])");
          return image && Number.parseFloat(getComputedStyle(image).opacity) >= 0.999;
        },
        null,
        { timeout: 2_000 },
      );
      const focusedCard = page.locator("[data-project-grid] .masonry-card").first();
      const focusedId = await focusedCard.getAttribute("data-masonry-card");
      await focusedCard.evaluate((card) => card.setAttribute("data-qa-focus-retention", "true"));
      await focusedCard.locator("a").focus();
      const focusedBefore = await page.locator("[data-project-grid]").evaluate((grid) => ({
        activeId: document.activeElement?.closest("[data-masonry-card]")?.getAttribute("data-masonry-card"),
        retained: grid.querySelector("[data-qa-focus-retention]")?.getAttribute("data-masonry-card"),
      }));
      assert(
        focusedId && focusedBefore.activeId === focusedId && focusedBefore.retained === focusedId,
        `Virtual card did not receive focus before deep scroll: ${JSON.stringify({ focusedId, focusedBefore })}`,
      );
      const focusedTarget = gridTop + Math.max(0, pageLayout.totalPixelHeight - 900);
      // html has scroll-behavior: smooth; scroll instantly so the virtual window measures correctly at focusedTarget.
      await page.evaluate((scrollTop) => window.scrollTo({ top: scrollTop, behavior: "instant" }), focusedTarget);
      const focusedWindowCount = getVirtualWindow(pageLayout, {
        scrollTop: Math.max(0, focusedTarget - gridTop),
        viewportHeight: 900,
        overscan: 900,
      }).items.length;
      await page.waitForTimeout(400);
      // A busy runner unmounts the cards left behind a frame or two later; give it up to 3s before counting.
      await page.waitForFunction((limit) => document.querySelectorAll("[data-project-grid] .masonry-card").length <= limit,
        focusedWindowCount + 1, { timeout: 3_000 }).catch(() => {});
      const focusedState = await page.locator("[data-project-grid]").evaluate((grid, id) => {
        const retained = grid.querySelector(`[data-masonry-card="${id}"]`);
        return {
          activeId: document.activeElement?.closest("[data-masonry-card]")?.getAttribute("data-masonry-card"),
          retained: retained?.getAttribute("data-qa-focus-retention"),
          connected: retained?.isConnected,
          totalDomCount: grid.querySelectorAll(".masonry-card").length,
        };
      }, focusedId);
      assert(
        focusedId && focusedState.activeId === focusedId && focusedState.retained === "true" && focusedState.connected &&
          focusedState.totalDomCount <= focusedWindowCount + 1 && focusedState.totalDomCount < expectedCardCount,
        `Focused virtual card was replaced or DOM became unbounded: ${JSON.stringify({ focusedId, focusedBefore, focusedWindowCount, focusedState })}`,
      );
      assertDiagnostics(diagnostics);
    },
  );

  await runAdvertisingCompatibilityChecks();
}
async function runAdvertisingCompatibilityChecks() {
  const { ADVERTISING_CATEGORIES, ADVERTISING_LEGACY_CATEGORIES } = await import(pathToFileURL(path.join(SITE_ROOT, "advertising-products", "catalog.mjs")).href);
  const categoryTitles = new Map(ADVERTISING_LEGACY_CATEGORIES.map((category) => [category.slug, { vi: category.titleVi, en: category.titleEn }]));
  // The compatibility page redirects to the new cluster page by the locale's slug (taxonomy R4); EN mobile-retail is the cluster page itself.
  const clusterPath = (slug, locale) => `${locale === "en" ? "/en" : ""}/advertising-products/${ADVERTISING_CATEGORIES.find((category) => category.legacySlug === slug)?.[locale === "en" ? "slugEn" : "slugVi"]}/`;
  for (const locale of ["vi", "en"]) {
    for (const slug of ADVERTISING_CATEGORY_SLUGS) {
      await runPageCase(
        `advertising compatibility ${locale}/${slug}`,
        { route: `${locale === "en" ? "/en" : ""}/advertising-products/${slug}/?photo=stale-photo&tag=stale-tag&category=stale-category`, viewport: { width: 390, height: 844 } },
        async (page) => {
          const diagnostics = monitorPage(page);
          await gotoRoute(page, `${locale === "en" ? "/en" : ""}/advertising-products/${slug}/?photo=stale-photo&tag=stale-tag&category=stale-category`);
          const url = new URL(page.url());
          assert(
            url.origin === BASE_ORIGIN && canonicalPathname(url) === clusterPath(slug, locale) &&
              !url.searchParams.has("category") && !/\/p\/[^/]+\/$/.test(url.pathname) && !url.searchParams.has("tag"),
            `${locale}/${slug} did not cleanly replace to its cluster page: ${url}`,
          );
          const photoState = await page.locator("[data-detail-view]").evaluate((view) => ({ hidden: view.hidden, active: view.dataset.detailId || null }));
          assert(photoState.hidden && !photoState.active, `compatibility route must leave the reusable photo view inactive: ${JSON.stringify(photoState)}`);
          // The page replaces its own address from <head>: when the rest of its HTML is still arriving, Chromium reports that document as aborted.
          const replaced = `GET ${pageUrl(`${locale === "en" ? "/en" : ""}/advertising-products/${slug}/?photo=stale-photo&tag=stale-tag&category=stale-category`)} — net::ERR_ABORTED`;
          diagnostics.requestFailures = diagnostics.requestFailures.filter((failure) => failure !== replaced);
          assertDiagnostics(diagnostics);
        },
      );
    }
  }
  for (const [locale, slug] of [["vi", "kiosk-posm"], ["en", "print-decals"]]) {
    await runPageCase(
      `advertising compatibility no-js fallback ${locale}/${slug}`,
      { route: `${locale === "en" ? "/en" : ""}/advertising-products/${slug}/`, viewport: { width: 390, height: 844 } },
      async (page) => {
        const response = await page.request.get(pageUrl(`${locale === "en" ? "/en" : ""}/advertising-products/${slug}/`));
        const html = await response.text();
        assert(response.ok() && html.includes(`<link rel="canonical" href="${clusterPath(slug, locale)}"`) && /<noscript[\s>]/i.test(html) && html.includes(`url=${clusterPath(slug, locale)}`) && html.replaceAll("&amp;", "&").includes(categoryTitles.get(slug)?.[locale]), `${locale}/${slug} raw localized fallback drifted`);
      },
    );
    const context = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 390, height: 844 } });
    const noJsPage = await context.newPage();
    try {
      await noJsPage.goto(pageUrl(`${locale === "en" ? "/en" : ""}/advertising-products/${slug}/`), { waitUntil: "domcontentloaded" });
      await noJsPage.waitForURL((url) => canonicalPathname(url) === clusterPath(slug, locale), { timeout: 5_000 });
    } finally { await context.close(); }
  }
}

// Replaced by the AD-BROWSE-R1 photo detail; CAROUSEL_ONLY aliases the compatibility to avoid assertions on the retired composition.
async function runAdvertisingThreeThousandCardProbe() {
  const { ADVERTISING_CATEGORIES, buildAdvertisingArtifact } = await import(pathToFileURL(path.join(SITE_ROOT, "advertising-products", "catalog.mjs")).href);
  const { compileMasonryLayout, getVirtualWindow } = await import(pathToFileURL(path.join(SITE_ROOT, "masonry/layout.mjs")).href);
  const { inspectAdvertisingGrid } = await import(pathToFileURL(path.resolve("tests/site/advertising-grid-oracle.mjs")).href);
  const svg = (width, height, fill) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="${width}" height="${height}" fill="${fill}"/></svg>`)}`;
  const viewport = { width: 1440, height: 900 };
  const interCardGap = 35;
  // R5: masonry is as wide as the viewport minus two margins, with no max width.
  const cardWidth = (viewport.width - 70 - interCardGap * 3) / 4;
  const quantum = 0.125 * cardWidth;
  const rowStep = 8 * cardWidth;
  const patterns = [[2, 3, 4], [3, 5, 2], [4, 2, 5], [5, 4, 3]];
  const bottoms = [];
  const cards = Array.from({ length: 3000 }, (_, index) => {
    const row = Math.floor(index / 4);
    const column = index % 4;
    const deltas = patterns[row % patterns.length];
    const phases = [0, deltas[0] * quantum, (deltas[0] + deltas[1]) * quantum, (deltas[0] + deltas[1] + deltas[2]) * quantum];
    const bottom = (row + 1) * rowStep + phases[column];
    const top = row ? bottoms[index - 4] + interCardGap : 0;
    const mediaPixelHeight = bottom - top;
    bottoms.push(bottom);
    return {
      id: `benchmark-${String(index).padStart(4, "0")}`,
      category: "displays-booths",
      rank: index,
      sourceOrder: index,
      media: {
        src: svg(cardWidth, mediaPixelHeight, ["#8ba9bf", "#c0aa88", "#8da88d", "#b38b8b"][column]),
        // The media contract requires positive integer width/height; multiply by 4 then round to keep the original ratio.
        width: Math.round(cardWidth * 4),
        height: Math.round(mediaPixelHeight * 4),
        altVi: "Mẫu kiểm tra ảo hóa",
        altEn: "Virtualization test sample",
      },
      titleVi: `Mẫu ${index}`,
      titleEn: `Sample ${index}`,
    };
  });
  const artifact = buildAdvertisingArtifact({ categories: ADVERTISING_CATEGORIES, cards });
  const feasibleLayout = compileMasonryLayout({
    cards: artifact.cards,
    categoryOrder: artifact.categories.map((category) => category.slug),
    datasetVersion: artifact.datasetVersion,
    settings: artifact.settings,
    filter: "all",
    layoutViewportWidth: viewport.width,
  });
  const feasibleInspection = inspectAdvertisingGrid({ layout: feasibleLayout, placements: feasibleLayout.placements });
  assert(feasibleInspection.valid && feasibleLayout.placements.length === 3000 && feasibleLayout.diagnostics.operations <= 300000, `3K fixture is not independently feasible: ${JSON.stringify({ operations: feasibleLayout.diagnostics.operations, violations: feasibleInspection.violations.slice(0, 3) })}`);
  // The grid is laid out in the browse visit's random order (R4): rebuild with the same seed and pool as the runtime.
  // The artifact injected into the page declares no cache: the runtime lays out stackLayout (advertising-masonry R6).
  const browseLayout = async (page, filter, layoutViewportWidth) => expectedGridLayout({
    artifact, filter, layoutViewportWidth, seed: await page.evaluate(() => window.TruongThinhMasonry.getBrowseState().seed),
  });
  const scrollTargetFor = async (page, layout, id) => {
    const target = layout.placements.find((placement) => placement.card.id === id);
    if (!target) throw new Error(`artifact placement missing: ${id}`);
    const gridTop = await page.locator("[data-project-grid]").evaluate((grid) => grid.getBoundingClientRect().top + window.scrollY);
    return gridTop + target.y;
  };
  // html has scroll-behavior: smooth; scroll instantly so the position is available immediately.
  const scrollInstant = (page, top) => page.evaluate((scrollTop) => window.scrollTo({ top: scrollTop, behavior: "instant" }), top);
  await runPageCase(
    "advertising 3000-card virtual window",
    { route: "/advertising-products/", viewport },
    async (page) => {
      await page.addInitScript((injectedArtifact) => {
        window.__TT_ADVERTISING_ARTIFACT__ = injectedArtifact;
      }, artifact);
      const diagnostics = monitorPage(page);
      await gotoRoute(page, "/advertising-products/");
      await page.waitForFunction(
        () => document.querySelectorAll("[data-project-grid] .masonry-card").length > 0,
        null,
        { timeout: 3_000 },
      );
      const composition = await page.locator("[data-project-grid]").evaluate((grid, injectedArtifact) => {
        const records = new Map(injectedArtifact.cards.map((card) => [card.id, card]));
        return [...grid.querySelectorAll(".masonry-card")].slice(0, 28).map((tile) => {
          const record = records.get(tile.dataset.masonryCard);
          const media = tile.querySelector(".masonry-card__media");
          const foreground = tile.querySelector(".masonry-card__foreground");
          const bounds = media.getBoundingClientRect();
          return {
            id: record.id,
            expectedRatio: record.media.width / record.media.height,
            renderedRatio: bounds.width / bounds.height,
            layoutSpan: Number(tile.dataset.masonrySpan),
            fitAttribute: media.getAttribute("data-media-fit"),
            foregrounds: media.querySelectorAll(".masonry-card__foreground").length,
            foregroundAlt: foreground?.alt,
            foregroundFit: foreground ? getComputedStyle(foreground).objectFit : null,
          };
        });
      }, artifact);
      assert(composition.every((entry) => entry.layoutSpan === 1 && Math.abs(entry.renderedRatio - entry.expectedRatio) <= 0.01), `one-column media geometry drift: ${JSON.stringify(composition)}`);
      assert(composition.every((entry) => entry.fitAttribute === null && entry.foregrounds === 1 && entry.foregroundAlt === "Mẫu kiểm tra ảo hóa"), `natural media gained legacy canvas treatment: ${JSON.stringify(composition)}`);
      const initialGeometryHeight = await page.locator("[data-project-grid]").evaluate((grid) => Number.parseFloat(grid.style.height));
      assert(initialGeometryHeight > 200_000, `3000-card injection did not reach runtime: grid height ${initialGeometryHeight}`);
      const deepLayout = await browseLayout(page, "all", await page.evaluate(() => document.documentElement.clientWidth));
      // The deep card is the card at presentation position 2800 of the browse visit, not a fixed id.
      const deepId = deepLayout.placements[2800].card.id;
      const target = await scrollTargetFor(page, deepLayout, deepId);
      await scrollInstant(page, target);
      await page.waitForTimeout(600);
      const nearFrontier = await page.locator("[data-project-grid]").evaluate((grid, deepId) => {
        const tiles = [...grid.querySelectorAll(".masonry-card")];
        const rectangles = tiles.map((tile) => {
          const rect = tile.getBoundingClientRect();
          return { id: tile.dataset.masonryCard, left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom };
        });
        const overlap = rectangles.some((first, index) => rectangles.slice(index + 1).some((second) =>
          Math.min(first.right, second.right) - Math.max(first.left, second.left) > 0.5 &&
          Math.min(first.bottom, second.bottom) - Math.max(first.top, second.top) > 0.5,
        ));
        return {
          count: tiles.length,
          has2800: Boolean(grid.querySelector(`[data-masonry-card="${deepId}"]`)),
          ids: tiles.map((tile) => tile.dataset.masonryCard),
          hasEarly: Boolean(grid.querySelector('[data-masonry-card="tt-0000"]')),
          height: Number.parseFloat(grid.style.height),
          gridTop: grid.getBoundingClientRect().top + window.scrollY,
          scrollY: window.scrollY,
          overflow: document.documentElement.scrollWidth - innerWidth,
          overlap,
          prefix: tiles.slice(0, 24).map((tile) => `${tile.dataset.masonryCard}:${tile.style.left}:${tile.style.top}`),
        };
      }, deepId);
      const expectedDeepWindow = getVirtualWindow(deepLayout, {
        scrollTop: Math.max(0, nearFrontier.scrollY - nearFrontier.gridTop),
        viewportHeight: viewport.height,
        overscan: viewport.height,
      }).items.map((placement) => placement.card.id);
      assert(nearFrontier.has2800 && !nearFrontier.hasEarly && JSON.stringify(nearFrontier.ids) === JSON.stringify(expectedDeepWindow), `index 2800 virtual window diverged from the full layout: ${JSON.stringify({ count: nearFrontier.count, actual: nearFrontier.ids, expected: expectedDeepWindow, scrollY: nearFrontier.scrollY })}`);
      assert(nearFrontier.count > 0 && nearFrontier.count < 120, `3000-card DOM window is unbounded: ${nearFrontier.count}`);
      assert(nearFrontier.height > target, "geometry spacer does not preserve deep scroll extent");
      assert(nearFrontier.scrollY >= target - 2, "deep scroll position was not retained");
      assert(nearFrontier.overflow <= 1 && !nearFrontier.overlap, "deep virtual window has overflow or overlap");

      await page.locator('[data-masonry-filter="mobile-retail"]').click();
      await page.locator('[data-masonry-filter="all"]').click();
      // A filter brings the grid top into view; let that scroll finish before jumping back to the deep position.
      await page.waitForFunction(() => document.querySelector('[data-masonry-filter="all"]')?.getAttribute("aria-current") === "true");
      await page.waitForFunction(() => {
        const y = Math.round(window.scrollY);
        window.__ttStillPolls = window.__ttStillY === y ? (window.__ttStillPolls || 0) + 1 : 0;
        window.__ttStillY = y;
        return window.__ttStillPolls >= 3;
      }, null, { polling: 100, timeout: 8_000 });
      await scrollInstant(page, target);
      await page.waitForTimeout(600);
      const afterFilter = await page.locator("[data-project-grid]").evaluate((grid) => ({
        scrollY: window.scrollY,
        prefix: [...grid.querySelectorAll(".masonry-card")].slice(0, 24).map((tile) => `${tile.dataset.masonryCard}:${tile.style.left}:${tile.style.top}`),
      }));
      assert(afterFilter.scrollY >= target - 2, `filter round-trip shifted deep scroll position: ${afterFilter.scrollY} < ${target}`);
      assert(JSON.stringify(afterFilter.prefix) === JSON.stringify(nearFrontier.prefix), "filter round-trip changed the remounted deterministic window");

      await page.setViewportSize({ width: 1200, height: 900 });
      await page.waitForTimeout(500);
      const resizedLayout = await browseLayout(page, "all", await page.evaluate(() => document.documentElement.clientWidth));
      const resizedTarget = await scrollTargetFor(page, resizedLayout, deepId);
      await scrollInstant(page, resizedTarget);
      // Relaying 3000 cards for the new width can take longer than a frame budget on a busy runner.
      await page.waitForFunction((id) => Boolean(document.querySelector(`[data-project-grid] [data-masonry-card="${id}"]`)), deepId, { timeout: 5_000 })
        .catch(() => {});
      await page.waitForTimeout(300);
      const afterResize = await page.locator("[data-project-grid]").evaluate((grid, deepId) => ({
        count: grid.querySelectorAll(".masonry-card").length,
        overflow: document.documentElement.scrollWidth - innerWidth,
        has2800: Boolean(grid.querySelector(`[data-masonry-card="${deepId}"]`)),
      }), deepId);
      assert(afterResize.count > 0 && afterResize.count < 120 && afterResize.overflow <= 1 && afterResize.has2800, `resize lost the bounded deep virtual window: ${JSON.stringify(afterResize)}`);
      assertDiagnostics(diagnostics);
    },
  );
}

async function runAdvertisingLocaleLifecycleChecks() {
  const { ADVERTISING_CATEGORIES, buildAdvertisingArtifact } = await import(pathToFileURL(path.join(SITE_ROOT, "advertising-products", "catalog.mjs")).href);
  const virtualizedCards = Array.from({ length: 3000 }, (_, index) => {
    const kiosk = index < 3;
    const primaryKiosk = index === 0;
    return {
      id: kiosk ? `kiosk-posm-${String(index + 1).padStart(2, "0")}` : `locale-${String(index).padStart(4, "0")}`,
      category: kiosk ? "displays-booths" : "mobile-retail",
      rank: index,
      sourceOrder: kiosk ? index : index - 3,
      media: {
        src: "/assets/content/projects/advertising-kiosk-posm-cover-v2.webp",
        width: 1536,
        height: 1024,
        altVi: primaryKiosk ? "Gian hàng triển lãm do Trường Thịnh thực hiện" : "Mẫu kiểm tra ảo hóa",
        altEn: primaryKiosk ? "Exhibition booths made by Trường Thịnh" : "Virtualization test sample",
      },
      titleVi: primaryKiosk ? "Gian hàng triển lãm" : `Mẫu ${index}`,
      titleEn: primaryKiosk ? "Exhibition booths" : `Sample ${index}`,
    };
  });
  const artifact = buildAdvertisingArtifact({ categories: ADVERTISING_CATEGORIES, cards: virtualizedCards });
  await runPageCase(
    "advertising locale SplitText and focused filter lifecycle",
    { route: "/advertising-products/", viewport: { width: 1440, height: 900 } },
    async (page) => {
      const diagnostics = monitorPage(page);
      await page.addInitScript((injectedArtifact) => {
        window.__TT_ADVERTISING_ARTIFACT__ = injectedArtifact;
      }, artifact);
      await gotoRoute(page, "/advertising-products/");
      const snapshot = () => page.evaluate(() => {
        const title = document.querySelector("#page-title");
        const lines = [...document.querySelectorAll("[data-motion-lines] .motion-line")];
        return {
          language: document.documentElement.lang,
          title: title?.textContent?.replace(/\s+/g, " ").trim(),
          aria: title?.getAttribute("aria-label"),
          lineCount: lines.length,
          duplicateLines: document.querySelectorAll("[data-motion-lines] .motion-line .motion-line").length > 0,
        };
      });
      // Switching language reloads the destination page like F5 (site-shell R5); the artifact is re-injected via addInitScript.
      const switchLanguage = async (language) => {
        const before = await page.evaluate(() => performance.timeOrigin);
        await openMenu(page);
        await Promise.all([
          page.waitForEvent("load", { timeout: 10_000 }),
          page.locator(`#site-menu [data-language-option="${language}"]`).click(),
        ]);
        await page
          .waitForFunction(
            (expected) => document.documentElement.lang === expected &&
              location.pathname.startsWith((expected === "vi" ? "/" : `/${expected}/`) + "advertising-products/") &&
              window.TruongThinhMasonry?.getBrowseState?.() &&
              // Page just loaded: the filter rail finishes showing (entrance) before the test scrolls down to the grid.
              [...document.querySelectorAll("[data-masonry-filter]")].every((filter) => getComputedStyle(filter).visibility === "visible") &&
              !document.documentElement.classList.contains("route-enter") &&
              !document.body.classList.contains("is-transitioning"),
            language,
            { timeout: 15_000 },
          )
          .catch((error) => {
            throw new Error(`language ${language} did not finish loading: ${error.message}`);
          });
        assert(await page.evaluate(() => performance.timeOrigin) !== before, "locale switch must reload the page like F5");
      };
      const virtualizeKiosk = async () => {
        // Random order per browse visit (advertising-masonry R4): rebuild the layout with the same seed to know the kiosk position.
        const seed = await page.evaluate(() => window.TruongThinhMasonry.getBrowseState().seed);
        // The artifact injected into the page declares no cache: the runtime lays out stackLayout (advertising-masonry R6).
        const layout = await expectedGridLayout({
          artifact, seed, layoutViewportWidth: await page.evaluate(() => document.documentElement.clientWidth),
        });
        const kiosk = layout.placements.find((placement) => placement.card.id === "kiosk-posm-01");
        // Scroll to the placement farthest from the kiosk so the kiosk surely leaves the virtualized DOM.
        const far = layout.placements.reduce((best, placement) => (Math.abs(placement.y - kiosk.y) > Math.abs(best.y - kiosk.y) ? placement : best));
        const gridTop = await page.locator("[data-project-grid]").evaluate((grid) => grid.getBoundingClientRect().top + window.scrollY);
        await page.evaluate((scrollTop) => window.scrollTo({ top: scrollTop, behavior: "instant" }), gridTop + far.y);
        await page
          .waitForFunction(() => !document.querySelector('[data-masonry-card="kiosk-posm-01"]'))
          .catch((error) => {
            throw new Error(`virtualized kiosk did not leave the DOM: ${error.message}`);
          });
        await page.evaluate((scrollTop) => window.scrollTo({ top: scrollTop, behavior: "instant" }), Math.max(0, gridTop + kiosk.y - 100));
        await page
          .waitForFunction(() => Boolean(document.querySelector('[data-masonry-card="kiosk-posm-01"]')))
          .catch(async (error) => {
            const state = await page.locator("[data-project-grid]").evaluate((grid) => ({
              rectTop: grid.getBoundingClientRect().top,
              scrollY: window.scrollY,
              rendered: [...grid.querySelectorAll(".masonry-card")].slice(0, 8).map((tile) => tile.dataset.masonryCard),
            }));
            throw new Error(`virtualized kiosk did not remount: ${error.message}; ${JSON.stringify(state)}`);
          });
      };
      const vi = await snapshot();
      await switchLanguage("en");
      const en = await snapshot();
      await switchLanguage("vi");
      const viAgain = await snapshot();
      assert(vi.language === "vi" && en.language === "en" && viAgain.language === "vi", `locale cycle failed: ${JSON.stringify({ vi, en, viAgain })}`);
      assert(vi.title === "để thương hiệu luôn trong tầm mắt" && vi.aria === vi.title && en.title === "Keep your brand always in sight" && en.aria === en.title && viAgain.title === vi.title && viAgain.aria === vi.title && !vi.duplicateLines && !en.duplicateLines && !viAgain.duplicateLines, `SplitText locale content/ARIA/wrappers drifted: ${JSON.stringify({ vi, en, viAgain })}`);

      await page.locator("#cta-title").scrollIntoViewIfNeeded();
      await page.waitForTimeout(280);
      const activeReveal = () => page.evaluate(() => {
        const lines = [...document.querySelectorAll("#cta-title .motion-line")];
        const values = lines.map((line) => {
          const style = getComputedStyle(line);
          return new DOMMatrixReadOnly(style.transform).f;
        });
        return { count: lines.length, values, nested: document.querySelectorAll("#cta-title .motion-line .motion-line").length };
      });
      const beforeResize = await activeReveal();
      await page.setViewportSize({ width: 1200, height: 900 });
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(220);
      const afterResize = await activeReveal();
      const resized = await snapshot();
      assert(beforeResize.count > 0 && beforeResize.nested === 0 && afterResize.count > 0 && afterResize.nested === 0 && !resized.duplicateLines && resized.lineCount > 0 && afterResize.values.some((value, index) => Math.abs(value - beforeResize.values[index]) > 0.1) && afterResize.values.some((value) => value > -20), `SplitText active resize/font lifecycle snapped or duplicated wrappers: ${JSON.stringify({ beforeResize, afterResize, resized })}`);

      await page.setViewportSize({ width: 960, height: 900 });
      await page.waitForTimeout(400);
      await switchLanguage("en");
      await virtualizeKiosk();
      const localizedCard = await page.locator("[data-project-grid]").evaluate((grid) => {
        const card = grid.querySelector('[data-masonry-card="kiosk-posm-01"]');
        const link = card?.querySelector("a");
        const image = card?.querySelector(".masonry-card__foreground");
        return { filter: document.querySelector('[data-masonry-filter="all"]')?.textContent?.trim(), title: card?.querySelector("figcaption.masonry-card__title")?.textContent, alt: image?.alt, href: link?.getAttribute("href") };
      });
      assert(localizedCard.filter === "All" && localizedCard.title === "Exhibition booths" && localizedCard.alt === "Exhibition booths made by Trường Thịnh" && localizedCard.href === "/en/advertising-products/p/kiosk-posm-01/", `English catalog locale or hover title did not survive remount: ${JSON.stringify(localizedCard)}`);

      await switchLanguage("vi");
      await virtualizeKiosk();
      const localizedViCard = await page.locator("[data-project-grid]").evaluate((grid) => {
        const card = grid.querySelector('[data-masonry-card="kiosk-posm-01"]');
        const link = card?.querySelector("a");
        const image = card?.querySelector(".masonry-card__foreground");
        return { filter: document.querySelector('[data-masonry-filter="all"]')?.textContent?.trim(), title: card?.querySelector("figcaption.masonry-card__title")?.textContent, alt: image?.alt, href: link?.getAttribute("href") };
      });
      assert(localizedViCard.filter === "Tất cả" && localizedViCard.title === "Gian hàng triển lãm" && localizedViCard.alt === "Gian hàng triển lãm do Trường Thịnh thực hiện" && localizedViCard.href === "/advertising-products/p/kiosk-posm-01/", `Vietnamese catalog locale or hover title did not survive remount: ${JSON.stringify(localizedViCard)}`);

      // Focus a tile removed by the filter (kiosk belongs to displays-booths); after reload, the first tile in the DOM depends on the scroll position.
      await page.locator('[data-masonry-card="kiosk-posm-01"] a').focus();
      await page.evaluate(() => document.querySelector('[data-masonry-filter="mobile-retail"]')?.click());
      await page.waitForTimeout(250);
      const filterFocus = await page.evaluate(() => {
        const active = document.activeElement;
        const zero = [...document.querySelectorAll(".masonry-card")].filter((tile) => {
          if (tile.hidden) return false;
          const rect = tile.getBoundingClientRect();
          return Math.abs(rect.left) < 0.5 && Math.abs(rect.top) < 0.5;
        }).length;
        return { active: active?.getAttribute("data-masonry-filter"), zero };
      });
      assert(filterFocus.active === "mobile-retail" && filterFocus.zero === 0, `focused filter left stale fallback tile: ${JSON.stringify(filterFocus)}`);
      assertDiagnostics(diagnostics);
    },
  );
}

async function runResidentialHeroTextCheck() {
  const cases = [
    { viewport: { width: 320, height: 844 } },
    { viewport: { width: 390, height: 844 } },
    { viewport: { width: 768, height: 900 } },
    { viewport: { width: 1024, height: 900 } },
    { viewport: { width: 1440, height: 900 } },
    {
      viewport: { width: 390, height: 844 },
      reducedMotion: "reduce",
    },
  ];

  for (const locale of ["vi", "en"]) {
    for (const testCase of cases) {
      const { viewport, reducedMotion = "no-preference" } = testCase;
      await runPageCase(
        `residential hero text ${locale} ${viewport.width}x${viewport.height} ${reducedMotion}`,
        { route: `${locale === "en" ? "/en" : ""}/residential/`, viewport, reducedMotion },
        async (page) => {
          const diagnostics = monitorPage(page);
          await gotoRoute(page, `${locale === "en" ? "/en" : ""}/residential/`);
          await page.waitForFunction(
            () => {
              const kicker = document.querySelector(".residential-hero .hero-kicker");
              const title = document.querySelector(".residential-hero h1");
              const words = [...(title?.querySelectorAll(".motion-word") || [])];
              const sources = [
                ...(title?.querySelectorAll("[data-motion-word-source]") || []),
              ];
              const visibleTitleNodes = matchMedia(
                "(prefers-reduced-motion: reduce)",
              ).matches
                ? sources
                : words;
              return (
                kicker &&
                title &&
                Number.parseFloat(getComputedStyle(kicker).opacity) > 0.99 &&
                visibleTitleNodes.length > 0 &&
                visibleTitleNodes.every(
                  (word) => Number.parseFloat(getComputedStyle(word).opacity) > 0.99,
                )
              );
            },
            null,
            { timeout: 4_000 },
          );

          const hero = await page.locator(".residential-hero").evaluate((element) => {
            const rect = (node) => {
              const value = node.getBoundingClientRect();
              return {
                top: value.top,
                right: value.right,
                bottom: value.bottom,
                left: value.left,
                width: value.width,
                height: value.height,
              };
            };
            const textRect = (node) => {
              const range = document.createRange();
              range.selectNodeContents(node);
              return rect(range);
            };
            const normalize = (value) => value.replace(/\s+/g, " ").trim();
            const content = element.querySelector(".hero-content");
            const kicker = element.querySelector(".hero-kicker");
            const heading = element.querySelector("h1");
            const sources = [...heading.querySelectorAll("[data-motion-word-source]")];
            const contentRect = rect(content);
            const kickerTextRect = textRect(kicker);
            const textRects = sources.map(textRect);
            const sourceFontSizes = sources.map((source) =>
              Number.parseFloat(getComputedStyle(source).fontSize),
            );
            const contentCenter = contentRect.left + contentRect.width / 2;

            return {
              kicker: normalize(kicker.textContent),
              title: normalize(heading.textContent),
              lines: sources.map((source) => normalize(source.textContent)),
              hasMotto: element.querySelector(".detail-hero-motto") !== null,
              slideCount: element.querySelectorAll(".hero-slide").length,
              mediaCount: element.querySelectorAll("[data-motion-hero-media]").length,
              motionToggleCount: element.querySelectorAll("[data-motion-toggle]").length,
              scrollCueCount: element.querySelectorAll("[data-scroll-cue]").length,
              contentRect,
              kickerTextRect,
              textRects,
              sourceFontSizes,
              contentCenter,
              textCenters: textRects.map((value) => value.left + value.width / 2),
              uppercase: getComputedStyle(heading).textTransform === "uppercase",
              // Phone shows no kicker (hero-typography R2): the kicker is only a 1px box for screen readers.
              kickerHidden: kicker.getBoundingClientRect().width <= 1,
              verticalOrder:
                (window.innerWidth <= 750 || kickerTextRect.bottom < textRects[0].top) &&
                textRects[0].top < textRects[1].top,
              inViewport: [...(window.innerWidth <= 750 ? [] : [kickerTextRect]), ...textRects].every(
                (value) =>
                  value.top >= -1 &&
                  value.bottom <= window.innerHeight + 1 &&
                  value.left >= -1 &&
                  value.right <= window.innerWidth + 1,
              ),
              noHorizontalOverflow:
                document.documentElement.scrollWidth - window.innerWidth <= 1,
            };
          });

          const expected =
            locale === "vi"
              ? {
                  kicker: "NHÀ PHỐ · CĂN HỘ · HOMESTAY",
                  title: "Nơi tái tạo năng lượng sống",
                  lines: ["Nơi tái tạo", "năng lượng sống"],
                }
              : {
                  kicker: "TOWNHOUSES · APARTMENTS · HOMESTAYS",
                  title: "A place to recharge",
                  lines: ["A place to", "recharge"],
                };
          assert(
            hero.kicker === expected.kicker &&
              hero.title === expected.title &&
              JSON.stringify(hero.lines) === JSON.stringify(expected.lines) &&
              !hero.hasMotto &&
              // Slideshow like the home page (detail-pages R5): slide count follows the content, no zoom into the page itself.
              hero.slideCount > 1 &&
              hero.mediaCount === 0 &&
              hero.motionToggleCount === 1 &&
              hero.scrollCueCount === 1,
            `${locale} ${viewport.width}x${viewport.height}: residential hero copy or reading order drifted`,
          );
          assert(
            hero.uppercase &&
              hero.verticalOrder &&
              hero.inViewport &&
              hero.noHorizontalOverflow &&
              hero.contentRect.width <= 1001,
            `${locale} ${viewport.width}x${viewport.height}: residential hero text escaped its Espacio-style bounds`,
          );

          if (viewport.width > 680) {
            assert(
              // Short line pairs gather evenly in the middle, the kicker follows line 1 (hero-typography R2).
              Math.abs((hero.textRects[0].left - hero.contentRect.left) - (hero.contentRect.right - hero.textRects[1].right)) <= 2 &&
                Math.abs(hero.kickerTextRect.left - hero.textRects[0].left - 8) <= 2 &&
                hero.sourceFontSizes.every((size) => size <= 112.1),
              `${locale} ${viewport.width}x${viewport.height}: residential desktop title lost its left/right composition`,
            );
          } else {
            assert(
              hero.textCenters.every(
                (center) => Math.abs(center - hero.contentCenter) <= 2,
              ) && (viewport.width > 750 ? Math.abs(
                hero.kickerTextRect.left + hero.kickerTextRect.width / 2 - hero.contentCenter,
              ) <= 2 : hero.kickerHidden),
              `${locale} ${viewport.width}x${viewport.height}: residential mobile title is not centered`,
            );
          }
          assertDiagnostics(diagnostics);
        },
      );
    }
  }
}

async function runCommercialHeroTextCheck() {
  const cases = [
    { viewport: { width: 320, height: 844 } },
    { viewport: { width: 390, height: 844 } },
    { viewport: { width: 768, height: 900 } },
    { viewport: { width: 1024, height: 900 } },
    { viewport: { width: 1440, height: 900 } },
    {
      viewport: { width: 390, height: 844 },
      reducedMotion: "reduce",
    },
  ];

  for (const locale of ["vi", "en"]) {
    for (const testCase of cases) {
      const { viewport, reducedMotion = "no-preference" } = testCase;
      await runPageCase(
        `commercial hero text ${locale} ${viewport.width}x${viewport.height} ${reducedMotion}`,
        { route: `${locale === "en" ? "/en" : ""}/commercial/`, viewport, reducedMotion },
        async (page) => {
          const diagnostics = monitorPage(page);
          await gotoRoute(page, `${locale === "en" ? "/en" : ""}/commercial/`);
          await page.waitForFunction(
            () => {
              const kicker = document.querySelector(".commercial-hero .hero-kicker");
              const title = document.querySelector(".commercial-hero h1");
              const words = [...(title?.querySelectorAll(".motion-word") || [])];
              const sources = [
                ...(title?.querySelectorAll("[data-motion-word-source]") || []),
              ];
              const visibleTitleNodes = matchMedia(
                "(prefers-reduced-motion: reduce)",
              ).matches
                ? sources
                : words;
              return (
                kicker &&
                title &&
                Number.parseFloat(getComputedStyle(kicker).opacity) > 0.99 &&
                visibleTitleNodes.length > 0 &&
                visibleTitleNodes.every(
                  (word) => Number.parseFloat(getComputedStyle(word).opacity) > 0.99,
                )
              );
            },
            null,
            { timeout: 4_000 },
          );

          const hero = await page.locator(".commercial-hero").evaluate((element) => {
            const rect = (node) => {
              const value = node.getBoundingClientRect();
              return {
                top: value.top,
                right: value.right,
                bottom: value.bottom,
                left: value.left,
                width: value.width,
                height: value.height,
              };
            };
            const textRect = (node) => {
              const range = document.createRange();
              range.selectNodeContents(node);
              return rect(range);
            };
            const normalize = (value) => value.replace(/\s+/g, " ").trim();
            const content = element.querySelector(".hero-content");
            const kicker = element.querySelector(".hero-kicker");
            const heading = element.querySelector("h1");
            const sources = [...heading.querySelectorAll("[data-motion-word-source]")];
            const contentRect = rect(content);
            const kickerTextRect = textRect(kicker);
            const textRects = sources.map(textRect);
            const sourceStyles = sources.map((source) => getComputedStyle(source));
            const contentCenter = contentRect.left + contentRect.width / 2;

            return {
              kicker: normalize(kicker.textContent),
              title: normalize(heading.textContent),
              lines: sources.map((source) => normalize(source.textContent)),
              hasMotto: element.querySelector(".detail-hero-motto") !== null,
              slideCount: element.querySelectorAll(".hero-slide").length,
              mediaCount: element.querySelectorAll("[data-motion-hero-media]").length,
              motionToggleCount: element.querySelectorAll("[data-motion-toggle]").length,
              scrollCueCount: element.querySelectorAll("[data-scroll-cue]").length,
              contentRect,
              kickerTextRect,
              textRects,
              sourceFontSizes: sourceStyles.map((style) =>
                Number.parseFloat(style.fontSize),
              ),
              contentCenter,
              // Phone hangs the period (.text-hang-end): center computed from the text part, excluding the punctuation.
              // A line with emphasized text (em) contains several [data-en]: the center runs from the left edge of the first part to the right edge of the last part.
              letterCenters: sources.map((source) => {
                const parts = [...source.querySelectorAll("[data-en]")];
                const values = (parts.length ? parts : [source]).map(textRect);
                return (values[0].left + values.at(-1).right) / 2;
              }),
              uppercase: getComputedStyle(heading).textTransform === "uppercase",
              // Phone shows no kicker (hero-typography R2): the kicker is only a 1px box for screen readers.
              kickerHidden: kicker.getBoundingClientRect().width <= 1,
              verticalOrder:
                (window.innerWidth <= 750 || kickerTextRect.bottom < textRects[0].top) &&
                textRects[0].top < textRects[1].top,
              inViewport: [...(window.innerWidth <= 750 ? [] : [kickerTextRect]), ...textRects].every(
                (value) =>
                  value.top >= -1 &&
                  value.bottom <= window.innerHeight + 1 &&
                  value.left >= -1 &&
                  value.right <= window.innerWidth + 1,
              ),
              noHorizontalOverflow:
                document.documentElement.scrollWidth - window.innerWidth <= 1,
            };
          });

          const expected =
            locale === "vi"
              ? {
                  // Six clusters like the three portal titles (detail-pages R4 table, owner 2026-11-22).
                  kicker: "SHOWROOM · CỬA HÀNG · CAFE · NHÀ HÀNG · VĂN PHÒNG · KHU LÀM VIỆC",
                  title: "Thiết kế tối ưu Vận hành bền bỉ",
                  lines: ["Thiết kế tối ưu", "Vận hành bền bỉ"],
                }
              : {
                  kicker: "SHOWROOM · SHOP · CAFE · RESTAURANT · OFFICE · WORKSPACE",
                  title: "Designed to perform Built to last",
                  lines: ["Designed to perform", "Built to last"],
                };
          assert(
            hero.kicker === expected.kicker &&
              hero.title === expected.title &&
              JSON.stringify(hero.lines) === JSON.stringify(expected.lines) &&
              !hero.hasMotto &&
              // Slideshow like the home page (detail-pages R5): slide count follows the content, no zoom into the page itself.
              hero.slideCount > 1 &&
              hero.mediaCount === 0 &&
              hero.motionToggleCount === 1 &&
              hero.scrollCueCount === 1,
            `${locale} ${viewport.width}x${viewport.height}: commercial hero copy or reading order drifted`,
          );
          assert(
            hero.uppercase &&
              hero.verticalOrder &&
              hero.inViewport &&
              hero.noHorizontalOverflow &&
              hero.contentRect.width <= 1001,
            `${locale} ${viewport.width}x${viewport.height}: commercial hero text escaped its Espacio-style bounds`,
          );

          if (viewport.width > 680) {
            assert(
                // Short line pairs gather evenly in the middle, the kicker follows line 1 (hero-typography R2).
              Math.abs((hero.textRects[0].left - hero.contentRect.left) - (hero.contentRect.right - hero.textRects[1].right)) <= 2 &&
                Math.abs(hero.kickerTextRect.left - hero.textRects[0].left - 8) <= 2 &&
                hero.sourceFontSizes.every((size) => size <= 92.1),
              `${locale} ${viewport.width}x${viewport.height}: commercial desktop title lost its left/right composition`,
            );
          } else {
            assert(
              hero.letterCenters.every(
                (center) => Math.abs(center - hero.contentCenter) <= 2,
              ) &&
                (viewport.width > 750
                  ? Math.abs(
                    hero.kickerTextRect.left +
                      hero.kickerTextRect.width / 2 -
                      hero.contentCenter,
                  ) <= 2
                  : hero.kickerHidden),
              `${locale} ${viewport.width}x${viewport.height}: commercial mobile title is not centered`,
            );
          }
          assertDiagnostics(diagnostics);
        },
      );
    }
  }
}

async function runGalleryCheck() {
  const viewport = { width: 1440, height: 900 };
  await runPageCase(
    "commercial gallery layout and mouse drag",
    { route: "/commercial/", viewport },
    async (page) => {
      const diagnostics = monitorPage(page);
      await gotoRoute(page, "/commercial/");
      const track = page.locator("[data-gallery-track]");
      await track.scrollIntoViewIfNeeded();
      // R7: Swiper loads when the gallery is near the viewport.
      await page.waitForFunction(
        () => document.querySelector("[data-gallery-track]")?.swiper?.initialized,
        null,
        { timeout: 8_000 },
      );
      // R7: images share one height, width follows the real ratio, caption under the image, no prev/next buttons.
      const layout = await track.evaluate((element) =>
        [...element.querySelectorAll(".detail-gallery__item")].map((item) => {
          const img = item.querySelector("img");
          const image = img.getBoundingClientRect();
          const caption = item.querySelector("figcaption").getBoundingClientRect();
          return {
            height: image.height,
            ratioDrift: Math.abs(
              image.width / image.height - img.getAttribute("width") / img.getAttribute("height"),
            ),
            captionGap: caption.top - image.bottom,
          };
        }),
      );
      const heights = layout.map((item) => item.height);
      assert(
        layout.length >= 2 &&
          Math.max(...heights) - Math.min(...heights) <= 1 &&
          Math.abs(heights[0] - 720) <= 1 &&
          layout.every((item) => item.ratioDrift < 0.01 && Math.abs(item.captionGap - 10) <= 1),
        `Gallery images are not equal height, true ratio and captioned below: ${JSON.stringify(layout)}`,
      );

      await track.evaluate((element) => {
        window.__ttGalleryDrag = { nativeDrags: 0, minTranslate: 0 };
        element.swiper.on("setTranslate", (swiper, translate) => {
          window.__ttGalleryDrag.minTranslate = Math.min(window.__ttGalleryDrag.minTranslate, translate);
        });
        element.addEventListener("dragstart", () => {
          window.__ttGalleryDrag.nativeDrags += 1;
        });
      });
      const imageBox = await page
        .locator("[data-gallery-track] img")
        .first()
        .boundingBox();
      assert(imageBox, "Gallery image has no mouse target");
      const startX = imageBox.x + imageBox.width * 0.72;
      // Middle of the image's visible part; scroll-padding under the sticky header can put its center below the fold.
      const y = (Math.max(imageBox.y, 0) + Math.min(imageBox.y + imageBox.height, viewport.height)) / 2;
      // R7: image hover like Espacio, no zoom, grab cursor.
      await page.mouse.move(startX, y);
      await page.waitForTimeout(650);
      const hover = await page.locator("[data-gallery-track] img").first().evaluate((image) => ({
        transform: getComputedStyle(image).transform,
        cursor: getComputedStyle(image).cursor,
      }));
      assert(
        hover.transform === "none" && hover.cursor === "grab",
        `Gallery hover must not zoom and must show grab: ${JSON.stringify(hover)}`,
      );
      await page.mouse.down();
      await page.mouse.move(startX - 220, y, { steps: 12 });
      await page.mouse.up();
      await page.waitForTimeout(700);
      const pagination = page.locator("[data-gallery-pagination] .swiper-pagination-bullet");
      const drag = await page.evaluate(() => ({
        ...window.__ttGalleryDrag,
        activeIndex: document.querySelector("[data-gallery-track]").swiper.activeIndex,
        activeBullet: [...document.querySelectorAll("[data-gallery-pagination] .swiper-pagination-bullet")]
          .findIndex((bullet) => bullet.classList.contains("swiper-pagination-bullet-active")),
      }));
      assert(
        drag.minTranslate <= -150 && drag.activeIndex === 1 && drag.activeBullet === 1,
        `Gallery drag must follow the mouse then snap to the next image with its dot active: ${JSON.stringify(drag)}`,
      );
      assert(drag.nativeDrags === 0, `Gallery emitted ${drag.nativeDrags} dragstart events`);

      // R7: a drag starting in the gap between caption and dot row (outside the track) does not select the caption (owner report 2026-10-17).
      const captionBox = await page.locator("[data-gallery-track] figcaption").nth(1).boundingBox();
      assert(captionBox, "Gallery caption has no mouse target");
      const captionY = captionBox.y + captionBox.height + 8;
      await page.mouse.move(captionBox.x + captionBox.width * 0.6, captionY);
      await page.mouse.down();
      await page.mouse.move(captionBox.x - 160, captionY - 120, { steps: 12 });
      await page.mouse.up();
      const selected = await page.evaluate(() => window.getSelection().toString());
      assert(selected === "", `Gallery drag selected text: ${JSON.stringify(selected)}`);
      await page.waitForTimeout(700);

      // R7: 8px round dots like Espacio, clicking a dot goes to the image.
      const dots = await pagination.evaluateAll((bullets) => bullets.map((bullet) => {
        const style = getComputedStyle(bullet);
        return [bullet.getBoundingClientRect().width, style.borderRadius, style.opacity];
      }));
      assert(
        dots.length === (await page.locator(".detail-gallery__item").count())
          && dots.every(([size, radius]) => size === 8 && radius === "50%")
          && dots.filter(([, , opacity]) => opacity === "1").length === 1,
        `Gallery dots drifted from Espacio: ${JSON.stringify(dots)}`,
      );
      await pagination.nth(2).click();
      await page.waitForFunction(
        () => document.querySelector("[data-gallery-track]").swiper.activeIndex === 2,
        null,
        { timeout: 2_000 },
      );
      assertDiagnostics(diagnostics);
    },
  );
}

async function runEarlyHeroAccessibilityCheck() {
  const viewport = { width: 1440, height: 900 };
  await runPageCase(
    "direct hero stays in early accessibility tree without a final-state flash",
    { route: "/residential/", viewport },
    async (page) => {
      const diagnostics = monitorPage(page);
      let releaseMotion;
      const motionGate = new Promise((resolve) => {
        releaseMotion = resolve;
      });
      await page.route("**/*motion.js*", async (route) => {
        await motionGate;
        await route.continue();
      });
      const response = await page.goto(pageUrl("/residential/"), {
        waitUntil: "commit",
        timeout: 20_000,
      });
      assert(response && response.status() < 400, "Residential commit failed");
      await page.locator("h1").waitFor({ state: "attached" });
      await page.waitForFunction(
        () =>
          [...document.styleSheets].some((sheet) =>
            sheet.href?.endsWith("/style.css"),
          ),
        null,
        { timeout: 3_000 },
      );
      const cdp = await page.context().newCDPSession(page);
      await cdp.send("Accessibility.enable");
      const tree = await cdp.send("Accessibility.getFullAXTree");
      const heading = tree.nodes.find(
        (node) =>
          node.role?.value === "heading" &&
          node.properties?.some(
            (property) =>
              property.name === "level" && property.value?.value === 1,
          ),
      );
      assert(
        // Compare normalized text: the build's orphan tie puts no-break spaces in titles (hero-typography R7).
        heading?.name?.value?.normalize("NFC").replace(/\s+/g, " ").toLowerCase().includes("nơi tái tạo".normalize("NFC")),
        `Early AX h1 missing: ${JSON.stringify(heading?.name?.value)}`,
      );
      const early = await page.locator("h1").evaluate((element) => {
        const style = getComputedStyle(element);
        const contentStyle = getComputedStyle(
          element.closest(".hero-content") || element,
        );
        const veil = document.querySelector(".route-veil");
        return {
          opacity: Number.parseFloat(contentStyle.opacity),
          veilOpacity: veil ? Number.parseFloat(getComputedStyle(veil).opacity) : 0,
          visibility: style.visibility,
        };
      });
      releaseMotion();
      // Direct load keeps the hero under the route-enter veil instead of fading the content.
      assert(
        (early.opacity <= 0.01 || early.veilOpacity >= 0.99) && early.visibility === "visible",
        `Early hero is not opacity-held and AX-visible: ${JSON.stringify(early)}`,
      );
      await page.waitForLoadState("domcontentloaded");
      await waitForLoadedDocument(page);
      const final = await page.locator("h1").evaluate((element) => {
        const style = getComputedStyle(element);
        const contentStyle = getComputedStyle(
          element.closest(".hero-content") || element,
        );
        return {
          opacity: Number.parseFloat(contentStyle.opacity),
          visibility: style.visibility,
        };
      });
      assert(
        final.opacity >= 0.99 && final.visibility === "visible",
        `Hero did not finish visible: ${JSON.stringify(final)}`,
      );
      assertDiagnostics(diagnostics);
    },
  );
}

async function runDetailHeroEntryChecks() {
  const viewport = { width: 1440, height: 900 };
  for (const entry of [
    {
      route: "/advertising-products/",
      selector: "[data-motion-hero-wrapper-zoom]",
      label: "project hero wrapper",
      // A masonry page opened directly shows its text at once, with no intro (site-shell R7, owner 2026-12-27).
      settled: true,
    },
    {
      route: "/about/",
      selector: "[data-motion-hero-media]",
      label: "about hero media",
    },
  ]) {
    await runPageCase(
      `${entry.label} direct entry ${entry.settled ? "stands settled from the first frame" : "runs 1.2 to 1 over 2.5s"}`,
      { route: entry.route, viewport },
      async (page) => {
        const diagnostics = monitorPage(page);
        await page.addInitScript((selector) => {
          window.__ttDirectHeroTrace = { done: false, samples: [] };
          const findTarget = () => {
            const target = document.querySelector(selector);
            if (!target) {
              requestAnimationFrame(findTarget);
              return;
            }
            const startedAt = performance.now();
            const sample = () => {
              const matrix = new DOMMatrixReadOnly(
                getComputedStyle(target).transform,
              );
              const elapsed = performance.now() - startedAt;
              window.__ttDirectHeroTrace.samples.push({
                elapsed,
                inview: target.classList.contains("is-motion-inview"),
                scale: matrix.a,
              });
              if (elapsed < 4_000) requestAnimationFrame(sample);
              else window.__ttDirectHeroTrace.done = true;
            };
            sample();
          };
          requestAnimationFrame(findTarget);
        }, entry.selector);
        const response = await page.goto(pageUrl(entry.route), {
          waitUntil: "domcontentloaded",
          timeout: 20_000,
        });
        assert(response && response.status() < 400, `${entry.label} load failed`);
        await page.waitForFunction(() => window.__ttDirectHeroTrace?.done, null, {
          timeout: 8_000,
        });
        const trace = await page.evaluate(() => window.__ttDirectHeroTrace);
        if (entry.settled) {
          const moved = trace.samples.find((sample) => Math.abs(sample.scale - 1) > 0.01);
          assert(!moved, `${entry.label} plays its intro on text already on screen: ${JSON.stringify(moved)}`);
          assertDiagnostics(diagnostics);
          return;
        }
        const start = trace.samples[0];
        // Zoom runs when the veil opens; a busy runner starts a few hundred ms late so measure from the first frame where scale decreases.
        const moving = trace.samples.find((sample) => sample.scale < start.scale - 0.005);
        const middle = trace.samples.find((sample) => moving && sample.elapsed >= moving.elapsed + 350);
        const end = trace.samples.at(-1);
        assert(
          start.scale >= 1.18 && moving?.elapsed <= 1_500 && middle?.scale > 1.01,
          `${entry.label} did not expose a painted 1.2 start: ${JSON.stringify({ start, moving, middle })}`,
        );
        assert(
          end.inview && end.scale <= 1.01,
          `${entry.label} did not settle near scale 1: ${JSON.stringify(end)}`,
        );
        assertDiagnostics(diagnostics);
      },
    );
  }

  const softEntries = [
    {
      label: "project hero wrapper",
      selector: "[data-motion-hero-wrapper-zoom]",
      source: "/",
      destination: "/advertising-products/",
      trigger: async (page) => {
        const link = await findRouteLink(
          page,
          "[data-site-header]",
          "/advertising-products/",
        );
        await link.click();
      },
    },
  ];

  for (const entry of softEntries) {
    await runPageCase(
      `${entry.label} soft entry runs 1.2 to 1 over 2.5s`,
      { route: entry.source, viewport },
      async (page) => {
        const diagnostics = monitorPage(page);
        await gotoRoute(page, entry.source);
        await page.evaluate((selector) => {
          window.__ttSoftHeroTrace = { done: false, samples: [] };
          let attached = false;
          const attach = (target) => {
            if (attached) return;
            attached = true;
            const startedAt = performance.now();
            const sample = () => {
              const matrix = new DOMMatrixReadOnly(
                getComputedStyle(target).transform,
              );
              const elapsed = performance.now() - startedAt;
              const { samples } = window.__ttSoftHeroTrace;
              samples.push({
                elapsed,
                inview: target.classList.contains("is-motion-inview"),
                scale: matrix.a,
              });
              // Sample 2.7s past the first moving frame (the zoom starts once the veil hold ends), capped at 6s.
              const moving = samples.find((item) => item.scale < samples[0].scale - 0.005);
              if ((moving && elapsed >= moving.elapsed + 2_700) || elapsed >= 6_000) {
                window.__ttSoftHeroTrace.done = true;
                return;
              }
              requestAnimationFrame(sample);
            };
            sample();
          };
          const observer = new MutationObserver(() => {
            const target = document.querySelector(selector);
            if (!target) return;
            observer.disconnect();
            attach(target);
          });
          observer.observe(document.body, { childList: true, subtree: true });
        }, entry.selector);
        await entry.trigger(page);
        await waitForPath(page, entry.destination);
        await page.waitForFunction(() => window.__ttSoftHeroTrace?.done, null, {
          timeout: 8_000,
        });
        const trace = await page.evaluate(() => window.__ttSoftHeroTrace);
        const start = trace.samples[0];
        // The new container is in the DOM while the veil still covers for its minimum 0.7s hold (logo-route-crossfade R2);
        // the entrance mounts when the hold ends, so measure the zoom from its first moving frame.
        const moving = trace.samples.find((sample) => sample.scale < start.scale - 0.005);
        const middle = trace.samples.find((sample) => moving && sample.elapsed >= moving.elapsed + 350);
        const end = trace.samples.at(-1);
        assert(
          start.scale >= 1.18 &&
            moving?.elapsed <= 2_000 &&
            middle?.scale < start.scale &&
            middle.scale > 1.01,
          `${entry.label} soft entry missed its painted start: ${JSON.stringify({ start, moving, middle })}`,
        );
        assert(
          end.inview && end.scale <= 1.01,
          `${entry.label} soft entry did not settle: ${JSON.stringify(end)}`,
        );
        assertDiagnostics(diagnostics);
      },
    );
  }
}

// fonts.ready skips unicode-range subsets not yet requested; a late subset rewraps the filter rows.
async function projectFinalGeometry(page) {
  let previous = await readProjectFinalGeometry(page);
  for (let attempt = 0; attempt < 20; attempt += 1) {
    await page.waitForTimeout(100);
    const current = await readProjectFinalGeometry(page);
    if (JSON.stringify(current) === JSON.stringify(previous)) return current;
    previous = current;
  }
  return previous;
}

async function readProjectFinalGeometry(page) {
  return page.evaluate(() => {
    const rect = (element) => {
      const value = element.getBoundingClientRect();
      return {
        top: value.top,
        left: value.left,
        width: value.width,
        height: value.height,
      };
    };
    const selectors = {
      header: "[data-site-header]",
      hero: ".detail-index-hero",
      content: ".detail-index-hero .hero-content",
      heading: ".detail-index-hero h1",
      filters: ".detail-index-hero .project-filters",
    };
    const elements = Object.fromEntries(
      Object.entries(selectors).map(([name, selector]) => [
        name,
        document.querySelector(selector),
      ]),
    );
    const veil = document.querySelector(".route-veil");
    const container = document.querySelector('[data-barba="container"]');
    const contentStyle = getComputedStyle(elements.content);
    const header = elements.header;
    return {
      rects: Object.fromEntries(
        Object.entries(elements).map(([name, element]) => [name, rect(element)]),
      ),
      filterRects: [...document.querySelectorAll(".project-filter")].map(rect),
      lineRects: [...document.querySelectorAll(".detail-hero-line-mask")].map(rect),
      headerLeafTone: [
        getComputedStyle(header.querySelector(".brand-lockup")).fill,
        getComputedStyle(header.querySelector("#header-logo")).color,
        getComputedStyle(header.querySelector(".desktop-nav a")).color,
        getComputedStyle(header.querySelector(".menu-button line")).stroke,
      ],
      bodyTransitioning: document.body.classList.contains("is-transitioning"),
      containerHidden: container.hidden,
      contentOpacity: Number.parseFloat(contentStyle.opacity),
      contentTransform: contentStyle.transform,
      fallbackActive: document.documentElement.classList.contains("motion-fallback"),
      headingInsideHero:
        elements.heading.getBoundingClientRect().top >=
          elements.hero.getBoundingClientRect().top &&
        elements.heading.getBoundingClientRect().bottom <=
          elements.hero.getBoundingClientRect().bottom,
      horizontalOverflow:
        document.documentElement.scrollWidth - document.documentElement.clientWidth,
      veilOpacity: Number.parseFloat(getComputedStyle(veil).opacity),
      veilPointerEvents: getComputedStyle(veil).pointerEvents,
    };
  });
}

function assertProjectGeometryMatch(normal, fallback, label, skip = []) {
  const compareRect = (expected, actual, target) => {
    for (const key of ["top", "left", "width", "height"]) {
      assert(
        Math.abs(expected[key] - actual[key]) <= 1,
        `${label} ${target}.${key} drifted ${Math.abs(expected[key] - actual[key]).toFixed(2)}px`,
      );
    }
  };
  for (const [name, expected] of Object.entries(normal.rects)) {
    if (!skip.includes(name)) compareRect(expected, fallback.rects[name], name);
  }
  assert(
    normal.filterRects.length === fallback.filterRects.length &&
      normal.lineRects.length === fallback.lineRects.length,
    `${label} final-state element count changed`,
  );
  normal.filterRects.forEach((rect, index) =>
    compareRect(rect, fallback.filterRects[index], `filter-${index}`),
  );
  if (!skip.includes("content")) normal.lineRects.forEach((rect, index) =>
    compareRect(rect, fallback.lineRects[index], `line-${index}`),
  );
}

async function homeFinalGeometry(page) {
  return page.evaluate(() => {
    const rect = (element) => {
      const value = element.getBoundingClientRect();
      return {
        top: value.top,
        left: value.left,
        width: value.width,
        height: value.height,
      };
    };
    const selectors = {
      header: "[data-site-header]",
      hero: ".hero",
      slides: ".hero-slides",
      content: ".hero-content",
      portal: ".service-portal",
    };
    const elements = Object.fromEntries(
      Object.entries(selectors).map(([name, selector]) => [
        name,
        document.querySelector(selector),
      ]),
    );
    const veil = document.querySelector(".route-veil");
    const container = document.querySelector('[data-barba="container"]');
    const header = elements.header;
    return {
      rects: Object.fromEntries(
        Object.entries(elements).map(([name, element]) => [name, rect(element)]),
      ),
      headerLeafTone: [
        getComputedStyle(header.querySelector(".brand-lockup")).fill,
        getComputedStyle(header.querySelector("#header-logo")).color,
        getComputedStyle(header.querySelector(".desktop-nav a")).color,
        getComputedStyle(header.querySelector(".menu-button line")).stroke,
      ],
      bodyTransitioning: document.body.classList.contains("is-transitioning"),
      containerHidden: container.hidden,
      contentOpacity: Number.parseFloat(getComputedStyle(elements.content).opacity),
      fallbackActive: document.documentElement.classList.contains("motion-fallback"),
      headerVisible:
        elements.header.getBoundingClientRect().bottom > 0 &&
        elements.header.getBoundingClientRect().top < innerHeight,
      horizontalOverflow:
        document.documentElement.scrollWidth - document.documentElement.clientWidth,
      veilOpacity: Number.parseFloat(getComputedStyle(veil).opacity),
      veilPointerEvents: getComputedStyle(veil).pointerEvents,
    };
  });
}

// Phone: the hero title size shrinks per sentence as motion.js measures (hero-typography R2); without motion.js it falls back to the shared size, so
// skip the title box when comparing geometry at phone width.
const phoneTitleRects = (width) => (width <= 750 ? ["content", "heading"] : []);

function assertHomeGeometryMatch(normal, fallback, label, skip = []) {
  for (const [name, expected] of Object.entries(normal.rects)) {
    if (skip.includes(name)) continue;
    for (const key of ["top", "left", "width", "height"]) {
      const drift = Math.abs(expected[key] - fallback.rects[name][key]);
      assert(drift <= 1, `${label} ${name}.${key} drifted ${drift.toFixed(2)}px`);
    }
  }
}

async function runMotionAbortFailOpenChecks() {
  const { SOFT } = await import("./harness.mjs");
  for (const fixture of [
    { route: "/", expected: 255, label: "dark home" },
    { route: "/advertising-products/", expected: 47, label: "ink projects" },
  ]) {
    await runPageCase(
      `post-route-pin fallback restores header leaves on ${fixture.label}`,
      { route: fixture.route, viewport: { width: 1440, height: 900 } },
      async (page) => {
        const diagnostics = monitorPage(page);
        await gotoRoute(page, fixture.route);
        await page.waitForTimeout(2_600);
        let pendingRoute;
        let releaseRoute;
        let markRouteSeen;
        const routeSeen = new Promise((resolve) => {
          markRouteSeen = resolve;
        });
        await page.route("**/residential/**", async (route) => {
          pendingRoute = route;
          markRouteSeen();
          await new Promise((resolve) => {
            releaseRoute = resolve;
          });
        });
        // A route held while the case fails early would hang context.close(); always release the route.
        try {
          const target = await findRouteLink(
            page,
            "[data-site-header]",
            "/residential/",
          );
          await target.evaluate((element) => element.click());
          // Bounded: if the route never arrives, report the page state instead of hanging until the CI job timeout.
          let stalled;
          const seenOrStalled = await Promise.race([
            routeSeen.then(() => "seen"),
            new Promise((resolve) => {
              stalled = setTimeout(() => resolve("stalled"), 15_000);
            }),
          ]);
          clearTimeout(stalled);
          if (seenOrStalled === "stalled") {
            const state = await page.evaluate(() => ({
              path: location.pathname,
              body: document.body.className,
              header: document.querySelector("[data-site-header]")?.className,
              boot: window.__ttMotionBoot,
            })).catch((error) => ({ evaluateError: error.message }));
            releaseRoute?.();
            throw new Error(`Route /residential/ was never requested after click: ${JSON.stringify(state)}`);
          }
          await page.waitForFunction(() =>
            document.querySelector("[data-site-header]")?.classList.contains("is-route-pinned"),
          );
          await page.evaluate(() => {
            document.documentElement.classList.add("motion-fallback");
            document.body.classList.remove(
              "is-transitioning",
              "menu-open",
              "motion-paused",
            );
          });
          const tone = await page.evaluate(() => {
            const header = document.querySelector("[data-site-header]");
            const channel = (value) =>
              Number.parseFloat(value.match(/[\d.]+/)?.[0] || "NaN");
            return [
              getComputedStyle(header.querySelector(".brand-lockup")).fill,
              getComputedStyle(header.querySelector("#header-logo")).color,
              getComputedStyle(header.querySelector(".desktop-nav a")).color,
              getComputedStyle(header.querySelector(".menu-button line")).stroke,
            ].map(channel);
          });
          assert(
            tone.every((value) => Math.abs(value - fixture.expected) <= 1),
            `Fallback did not restore ${fixture.label} leaf tone: ${JSON.stringify(tone)}`,
          );
          assertDiagnostics(diagnostics);
          await pendingRoute.abort("failed");
          releaseRoute();
          await page.unroute("**/residential/**");
        } finally {
          releaseRoute?.();
        }
      },
    );
  }

  for (const viewport of [
    { width: 320, height: 844 },
    { width: 1440, height: 900 },
  ]) {
    await runPageCase(
      `motion abort matches settled home geometry ${viewport.width}x${viewport.height}`,
      { route: "/", viewport },
      async (page) => {
        await gotoRoute(page, "/");
        await page.waitForTimeout(2_800);
        const normal = await homeFinalGeometry(page);
        await page.route("**/*motion.js*", (route) => route.abort("failed"));
        await page.goto(pageUrl(`/?motion-abort=${viewport.width}`), {
          waitUntil: "load",
          timeout: 20_000,
        });
        await page.waitForFunction(() =>
          document.documentElement.classList.contains("motion-fallback"),
        );
        await page.evaluate(() => document.fonts.ready);
        await page.evaluate(
          () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
        );
        const fallback = await homeFinalGeometry(page);
        assertHomeGeometryMatch(normal, fallback, `${viewport.width}x${viewport.height}`, phoneTitleRects(viewport.width));
        assert(
          fallback.fallbackActive &&
            fallback.headerVisible &&
            JSON.stringify(fallback.headerLeafTone) ===
              JSON.stringify(normal.headerLeafTone) &&
            fallback.contentOpacity >= 0.99 &&
            !fallback.containerHidden &&
            !fallback.bodyTransitioning &&
            fallback.horizontalOverflow <= 1 &&
            fallback.veilOpacity <= 0.001 &&
            fallback.veilPointerEvents === "none",
          `Home fail-open is not final-state safe: ${JSON.stringify({ normal, fallback })}`,
        );
      },
    );
  }

  for (const viewport of [
    { width: 320, height: 844 },
    { width: 1440, height: 900 },
  ]) {
    await runPageCase(
      `motion abort matches settled projects geometry ${viewport.width}x${viewport.height}`,
      { route: "/advertising-products/", viewport },
      async (page) => {
        const pageErrors = [];
        page.on("pageerror", (error) => pageErrors.push(error.message));
        await gotoRoute(page, "/advertising-products/");
        await page.evaluate(() => document.fonts.ready);
        await page.waitForTimeout(2_800);
        const normal = await projectFinalGeometry(page);
        const healthy = await page.evaluate(() => ({
          claimed: window.__ttMotionBoot?.claimed,
          fallback: window.__ttMotionBoot?.fallback,
          runtime: window.__ttMotionRuntimeHealthy,
        }));
        assert(
          healthy.claimed === true &&
            healthy.fallback === false &&
            healthy.runtime === true,
          `Healthy startup used fallback: ${JSON.stringify(healthy)}`,
        );

        await page.route("**/*motion.js*", (route) => route.abort("failed"));
        const started = Date.now();
        const response = await page.goto(
          pageUrl(`/advertising-products/?motion-abort=${viewport.width}`),
          { waitUntil: "load", timeout: 20_000 },
        );
        assert(response && response.status() < 400, "Project fail-open load failed");
        await page.waitForFunction(
          () => document.documentElement.classList.contains("motion-fallback"),
          null,
          { timeout: 4_000 },
        );
        const captureErrorMs = Date.now() - started;
        await page.evaluate(() => document.fonts.ready);
        await page.evaluate(
          () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
        );
        const fallback = await projectFinalGeometry(page);
        assertProjectGeometryMatch(
          normal,
          fallback,
          `${viewport.width}x${viewport.height}`,
          phoneTitleRects(viewport.width),
        );
        assert(
          captureErrorMs < 2_000 &&
            fallback.fallbackActive &&
            JSON.stringify(fallback.headerLeafTone) ===
              JSON.stringify(normal.headerLeafTone) &&
            fallback.contentOpacity >= 0.99 &&
            fallback.headingInsideHero &&
            !fallback.containerHidden &&
            fallback.horizontalOverflow <= 1 &&
            fallback.veilOpacity <= 0.001 &&
            fallback.veilPointerEvents === "none" &&
            !fallback.bodyTransitioning,
          `Project capture-error fallback is not final-state safe: ${JSON.stringify({ captureErrorMs, normal, fallback })}`,
        );

        const cdp = await page.context().newCDPSession(page);
        await cdp.send("Accessibility.enable");
        const tree = await cdp.send("Accessibility.getFullAXTree");
        const heading = tree.nodes.find(
          (node) =>
            node.role?.value === "heading" &&
            node.properties?.some(
              (property) =>
                property.name === "level" && property.value?.value === 1,
            ),
        );
        assert(
          heading?.name?.value === "để thương hiệu luôn trong tầm mắt",
          `Fail-open h1 missing from AX tree: ${JSON.stringify(heading?.name?.value)}`,
        );
        // Grid mounts a virtual window (masonry R7) in random order per visit (masonry R4), so the first
        // window may hold no kiosk tile; it only needs other tiles for the filter to remove. The filtered
        // check below proves kiosk tiles appear.
        const filterState = await page.evaluate(() => {
          const categories = [
            ...document.querySelectorAll("[data-project-grid] [data-masonry-category]"),
          ].map((tile) => tile.dataset.masonryCategory);
          return {
            kioskTiles: categories.filter((category) => category === "displays-booths").length,
            otherTiles: categories.filter((category) => category !== "displays-booths").length,
          };
        });
        assert(
          filterState.otherTiles > 0,
          `Fail-open fixture cannot prove filtering: ${JSON.stringify(filterState)}`,
        );
        await page.locator('[data-masonry-filter="displays-booths"]').click();
        await page.waitForFunction(
          () =>
            document
              .querySelector('[data-masonry-filter="displays-booths"]')
              ?.getAttribute("aria-current") === "true",
        );
        const filteredState = await page.evaluate(() => ({
          visible: [
            ...document.querySelectorAll(
              "[data-project-grid] [data-masonry-category]",
            ),
          ]
            .filter((tile) => !tile.hidden)
            .map((tile) => tile.dataset.masonryCategory),
        }));
        assert(
          filteredState.visible.length > 0 &&
            filteredState.visible.every((category) => category === "displays-booths"),
          `Fail-open filter did not isolate kiosk tiles: ${JSON.stringify(filteredState)}`,
        );
        await page.locator('[data-masonry-filter="all"]').click();
        await page.waitForFunction(
          () =>
            document
              .querySelector('[data-masonry-filter="all"]')
              ?.getAttribute("aria-current") === "true" &&
            [
              ...document.querySelectorAll(
                "[data-project-grid] [data-masonry-category]",
              ),
            ].some((tile) => !tile.hidden && tile.dataset.masonryCategory !== "displays-booths"),
        );
        await page.locator("[data-menu-open]").click();
        await waitForMenuState(page, true);
        await page.locator("[data-menu-close]").click();
        await waitForMenuState(page, false);
        assert(pageErrors.length === 0, pageErrors.join("\n"));
      },
    );
  }

  await runPageCase(
    "fallback locale links work in the full menu",
    { route: "/", viewport: { width: 390, height: 844 } },
    async (page) => {
      await page.route("**/*motion.js*", (route) => route.abort("failed"));
      for (const route of ["", "advertising-products/"]) {
        const viPath = `/${route}`;
        const enPath = `/en/${route}`;
        const expectFallbackScroll = async () => {
          await page.waitForFunction(() =>
            document.documentElement.classList.contains("motion-fallback"),
          );
          await page.waitForFunction(() => Math.abs(window.scrollY - 640) <= 2);
        };
        const switchLocale = async (language, expectedPath) => {
          await page.locator("[data-menu-open]").click();
          await waitForMenuState(page, true);
          await Promise.all([
            page.waitForURL(
              (url) =>
                url.pathname === expectedPath &&
                url.search === "?fallback=locale" &&
                url.hash === "",
            ),
            page.locator(`[data-language-option="${language}"]`).click(),
          ]);
          await expectFallbackScroll();
        };
        await page.goto(pageUrl(`${viPath}?fallback=locale`), {
          waitUntil: "load",
        });
        await page.waitForFunction(() =>
          document.documentElement.classList.contains("motion-fallback"),
        );
        // Wait for the Advertising catalog to finish building: a catalog attached after scrolling pulls the page from 640 back to about 132.
        await page.evaluate(() => window.TruongThinhDetail?.mount());
        await page.evaluate(() => {
          document.documentElement.style.scrollBehavior = "auto";
          window.scrollTo(0, 640);
        });
        await page.waitForFunction(() => Math.abs(window.scrollY - 640) <= 2);
        await switchLocale("en", enPath);
        await switchLocale("vi", viPath);
        await page.waitForFunction(
          () => !document.body.classList.contains("menu-open"),
        );
      }
    },
  );

  await runPageCase(
    "motion failure fails open without an opaque veil",
    { route: "/residential/", viewport: { width: 390, height: 844 } },
    async (page) => {
      await page.route("**/*motion.js*", (route) => route.abort("failed"));
      await page.goto(pageUrl("/residential/"), { waitUntil: "load" });
      await page.waitForFunction(() =>
        document.documentElement.classList.contains("motion-fallback"),
      );
      const state = await page.evaluate(() => {
        const header = document.querySelector("[data-site-header]");
        const veil = document.querySelector(".route-veil");
        const headerRect = header.getBoundingClientRect();
        return {
          brandColor: getComputedStyle(document.querySelector(".brand")).color,
          headerVisible: headerRect.bottom > 0 && headerRect.top < innerHeight,
          routeEnter: document.documentElement.classList.contains("route-enter"),
          veilOpacity: Number.parseFloat(getComputedStyle(veil).opacity),
          veilPointerEvents: getComputedStyle(veil).pointerEvents,
        };
      });
      assert(
        state.headerVisible &&
          !state.routeEnter &&
          state.veilOpacity <= 0.001 &&
          state.veilPointerEvents === "none",
        `Route veil did not fail open: ${JSON.stringify(state)}`,
      );
      if (SOFT) assert(state.brandColor === "rgb(255, 255, 255)", `Brand color after fail-open changed: ${state.brandColor}`);
    },
  );

  await runPageCase(
    "slow motion keeps the route veil until the runtime claims",
    { route: "/residential/", viewport: { width: 1440, height: 900 } },
    async (page) => {
      const { quietFor } = await import("./harness.mjs");
      const held = [];
      await page.route("**/*motion.js*", (route) => { held.push(route); });
      const navigation = page.goto(pageUrl("/residential/?slow-motion=1"), { waitUntil: "load", timeout: 20_000 });
      await page.waitForFunction(() => document.body, null, { timeout: 3_000 });
      // Past the old 2.5 s watchdog, the page must still be under the veil, no fail open.
      await quietFor(page, 2_800);
      const waiting = await page.evaluate(() => ({
        routeEnter: document.documentElement.classList.contains("route-enter"),
        fallback: document.documentElement.classList.contains("motion-fallback"),
        claimed: window.__ttMotionBoot?.claimed,
      }));
      assert(waiting.routeEnter && !waiting.fallback && waiting.claimed === false, `Slow motion did not hold the veil: ${JSON.stringify(waiting)}`);
      await Promise.all(held.map((route) => route.continue()));
      await navigation;
      await page.waitForFunction(() => window.__ttMotionBoot?.claimed === true && !document.documentElement.classList.contains("route-enter"), null, { timeout: 6_000 });
    },
  );

  await runPageCase(
    "slow motion on a page with a masonry claims late without failing open",
    { route: "/advertising-products/", viewport: { width: 1440, height: 900 } },
    async (page) => {
      await page.route("**/*motion.js*", async (route) => {
        const response = await route.fetch();
        await new Promise((resolve) => setTimeout(resolve, 3_400));
        await route.fulfill({ response });
      });
      const navigation = page.goto(pageUrl("/advertising-products/?slow-motion=1"), {
        waitUntil: "load",
        timeout: 20_000,
      });
      await page.waitForFunction(() => document.body, null, { timeout: 3_000 });
      // Past the old 2.5 s watchdog, the page still shows its text without a veil (site-shell R7), no fail open.
      await page.waitForTimeout(2_800);
      const waiting = await page.evaluate(() => ({
        routeEnter: document.documentElement.classList.contains("route-enter"),
        fallback: document.documentElement.classList.contains("motion-fallback"),
        veilOpacity: Number.parseFloat(getComputedStyle(document.querySelector(".route-veil")).opacity),
        claimed: window.__ttMotionBoot?.claimed,
      }));
      assert(
        !waiting.routeEnter && !waiting.fallback && waiting.veilOpacity <= 0.001 && waiting.claimed === false,
        `Slow motion failed open or veiled the page: ${JSON.stringify(waiting)}`,
      );
      await navigation;
      await page.waitForFunction(
        () =>
          window.__ttMotionRuntimeHealthy === true &&
          !document.documentElement.hasAttribute("data-content-first") &&
          Number.parseFloat(getComputedStyle(document.querySelector(".route-veil")).opacity) <= 0.001,
        null,
        { timeout: 6_000 },
      );
      await page.waitForFunction(
        () => Number.parseFloat(getComputedStyle(document.querySelector(".detail-index-hero .hero-content")).opacity) >= 0.99,
        null,
        { timeout: 6_000 },
      );
      const boot = await page.evaluate(() => ({
        claimed: window.__ttMotionBoot?.claimed,
        fallback: window.__ttMotionBoot?.fallback,
        fallbackClass: document.documentElement.classList.contains("motion-fallback"),
      }));
      assert(
        boot.claimed === true && boot.fallback === false && !boot.fallbackClass,
        `Slow motion fell back instead of claiming: ${JSON.stringify(boot)}`,
      );
      // The page reports its own layouts up to half a second after the mount, no veil covers them any more: count only the filter's.
      const { quietFor } = await import("./harness.mjs");
      await quietFor(page, 1_500);
      await page.evaluate(() => {
        window.__ttLateFilterLayoutEvents = 0;
        window.addEventListener("site:layout", () => {
          window.__ttLateFilterLayoutEvents += 1;
        });
      });
      // The first cluster in the rail sits in row one; clicking a cluster in the lower row scrolls the page and hides the header before opening the menu.
      await page.locator('[data-masonry-filter="signage"]').click();
      await page.waitForFunction(
        () =>
          document
            .querySelector('[data-masonry-filter="signage"]')
            ?.getAttribute("aria-current") === "true" &&
          window.__ttLateFilterLayoutEvents === 1,
      );
      await page.waitForTimeout(300);
      assert(
        (await page.evaluate(() => window.__ttLateFilterLayoutEvents)) === 1,
        "Slow motion mounted duplicate filter listeners",
      );
      // The filter moved the page to the grid, so the PC header has left with it (R3, owner 2026-12-26): the mouse at the top edge calls it back.
      await page.mouse.move(0, 0);
      await page.locator("[data-menu-open]").click();
      await waitForMenuState(page, true);
      await page.locator("[data-menu-close]").click();
      await waitForMenuState(page, false);
    },
  );
}

async function runDelayedDetailFallbackChecks() {
  const detailPattern = "**/*detail.js*";
  const motionPattern = "**/*motion.js*";
  const delayResponse = (delay) => async (route) => {
    const response = await route.fetch();
    await new Promise((resolve) => setTimeout(resolve, delay));
    await route.fulfill({ response });
  };
  const waitForAdvertisingCatalog = async (page) => {
    await page.waitForFunction(
      () => {
        const grid = document.querySelector("[data-project-grid].masonry-grid");
        return Boolean(
          grid?.querySelector(".masonry-card") &&
          window.lazySizes?.loader &&
          typeof window.SplitText === "function" &&
          window.gsap?.version === "3.15.1",
        );
      },
      null,
      { timeout: 8_000 },
    );
    await page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
    );
  };
  const exerciseFilter = async (page, category) => {
    await waitForAdvertisingCatalog(page);
    await page.evaluate(() => {
      // One layout pass starts every card slide of the main grid in one synchronous loop (host layoutMotion).
      if (!window.__ttDelayedDetailMasonryProbe) {
        const animate = Element.prototype.animate;
        let inPass = false;
        window.__ttDelayedDetailMasonryProbe = true;
        Element.prototype.animate = function (keyframes, options) {
          if (options?.id === "masonry-slide" && !inPass && this.closest?.("[data-project-grid].masonry-grid")) {
            inPass = true;
            window.__ttDelayedDetailMasonryLayouts += 1;
            queueMicrotask(() => { inPass = false; });
          }
          return animate.call(this, keyframes, options);
        };
      }
      window.__ttDelayedDetailMasonryLayouts = 0;
    });
    await page.evaluate((selector) => {
      const control = document.querySelector(selector);
      if (!(control instanceof HTMLElement)) throw new Error(`Missing filter: ${selector}`);
      control.click();
    }, `[data-masonry-filter="${category}"]`);
    // Wait for the filter to apply. A pass may start no slide at all: cards newly mounted by the virtual window are placed
    // directly, so which cards slide depends on the random order; a second runtime would still add a second pass.
    await page.waitForFunction((activeCategory) => {
      const active = document.querySelector(`[data-masonry-filter="${activeCategory}"]`)?.getAttribute("aria-current") === "true";
      const visible = [...document.querySelectorAll("[data-project-grid] [data-masonry-category]")].filter((tile) => !tile.hidden);
      return active && visible.length > 0
        && (activeCategory === "all" || visible.every((tile) => tile.dataset.masonryCategory === activeCategory));
    }, category, { timeout: 3_000 });
    await page.waitForTimeout(500);
    return page.evaluate((activeCategory) => {
      const tiles = [
        ...document.querySelectorAll(
          "[data-project-grid] [data-masonry-category]",
        ),
      ];
      return {
        active: document
          .querySelector(`[data-masonry-filter="${activeCategory}"]`)
          ?.getAttribute("aria-current"),
        masonryLayouts: window.__ttDelayedDetailMasonryLayouts,
        total: tiles.length,
        unique: new Set(tiles.map((tile) => tile.dataset.masonryCard)).size === tiles.length,
        visible: tiles
          .filter((tile) => !tile.hidden)
          .map((tile) => tile.dataset.masonryCategory),
      };
    }, category);
  };
  const assertFilter = (state, category, label) => {
    assert(
      state.active === "true" &&
        state.masonryLayouts <= 1 &&
        state.unique &&
        state.total < 120 &&
        state.visible.length > 0 &&
        (category === "all"
          ? new Set(state.visible).size > 1
          : state.visible.every((item) => item === category)),
      `${label} filter is inert or duplicated: ${JSON.stringify(state)}`,
    );
  };

  for (const viewport of [
    { width: 320, height: 844 },
    { width: 1440, height: 900 },
  ]) {
    await runPageCase(
      `delayed detail mounts filters once with failed or slow motion ${viewport.width}x${viewport.height}`,
      { route: "/advertising-products/", viewport },
      async (page) => {
        await page.route(detailPattern, delayResponse(4_200));
        await page.route(motionPattern, (route) => route.abort("failed"));
        let abortedNavigationError;
        const abortedNavigation = page
          .goto(
            pageUrl(`/advertising-products/?delayed-detail-abort=${viewport.width}`),
            { waitUntil: "load", timeout: 20_000 },
          )
          .catch((error) => {
            abortedNavigationError = error;
            return null;
          });
        await page.waitForFunction(
          () => document.documentElement.classList.contains("motion-fallback"),
          null,
          { timeout: 5_000 },
        );
        await waitForAdvertisingCatalog(page);
        const abortedResponse = await abortedNavigation;
        assert(
          abortedResponse &&
            !abortedNavigationError &&
            abortedResponse.status() < 400,
          `Delayed-detail abort page did not load: ${abortedNavigationError}`,
        );
        assertFilter(
          await exerciseFilter(page, "displays-booths"),
          "displays-booths",
          "Delayed-detail abort kiosk",
        );
        assertFilter(
          await exerciseFilter(page, "all"),
          "all",
          "Delayed-detail abort All",
        );

        await page.unroute(detailPattern);
        await page.unroute(motionPattern);
        await page.route(detailPattern, delayResponse(4_200));
        await page.route(motionPattern, delayResponse(6_000));
        let delayedNavigationError;
        const delayedNavigation = page
          .goto(
            pageUrl(`/advertising-products/?delayed-detail-veil=${viewport.width}`),
            { waitUntil: "load", timeout: 20_000 },
          )
          .catch((error) => {
            delayedNavigationError = error;
            return null;
          });
        await page.waitForFunction(() => document.body, null, { timeout: 4_000 });
        await page.waitForTimeout(4_500);
        const waiting = await page.evaluate(() => ({
          claimed: window.__ttMotionBoot?.claimed,
          fallback: document.documentElement.classList.contains("motion-fallback"),
        }));
        assert(
          waiting.claimed === false && !waiting.fallback,
          `Delayed scripts failed open instead of waiting: ${JSON.stringify(waiting)}`,
        );
        const delayedResponse = await delayedNavigation;
        assert(
          delayedResponse &&
            !delayedNavigationError &&
            delayedResponse.status() < 400,
          `Delayed-detail veil page did not load: ${delayedNavigationError}`,
        );
        await page.waitForFunction(
          () =>
            window.__ttMotionRuntimeHealthy === true &&
            window.__ttMotionBoot?.fallback === false &&
            !document.documentElement.classList.contains("motion-fallback"),
          null,
          { timeout: 5_000 },
        );
        await waitForLoadedDocument(page);
        await waitForAdvertisingCatalog(page);
        assertFilter(
          await exerciseFilter(page, "displays-booths"),
          "displays-booths",
          "Delayed-detail veil kiosk",
        );
        assertFilter(
          await exerciseFilter(page, "all"),
          "all",
          "Delayed-detail veil All",
        );
      },
    );
  }
}

async function runSlowMotionBootCheck() {
  await runPageCase(
    "slow motion never fails open and reloads the switched locale after claim",
    { route: "/", viewport: { width: 1440, height: 900 } },
    async (page) => {
      await page.route("**/*motion.js*", async (route) => {
        const response = await route.fetch();
        await new Promise((resolve) => setTimeout(resolve, 4_500));
        await route.fulfill({ response });
      });
      let navigationError;
      const navigation = page
        .goto(pageUrl("/?claim-release=1"), {
          waitUntil: "load",
          timeout: 20_000,
        })
        .catch((error) => {
          navigationError = error;
          return null;
        });
      await page.waitForFunction(() => document.body, null, { timeout: 4_000 });
      await page.waitForTimeout(3_000);
      const waiting = await page.evaluate(() => ({
        routeEnter: document.documentElement.classList.contains("route-enter"),
        fallback: window.__ttMotionBoot?.fallback,
        fallbackClass: document.documentElement.classList.contains("motion-fallback"),
      }));
      assert(
        waiting.routeEnter && waiting.fallback === false && !waiting.fallbackClass,
        `Slow motion failed open before the runtime arrived: ${JSON.stringify(waiting)}`,
      );
      await page.waitForFunction(
        () => window.__ttMotionBoot?.claimed === true && window.__ttMotionRuntimeHealthy === true,
        null,
        { timeout: 5_000 },
      );
      await page.evaluate(() => {
        window.__ttTakeoverHeaderTrace = { done: false, samples: [] };
        const startedAt = performance.now();
        const sample = () => {
          const header = document.querySelector("[data-site-header]");
          const rect = header.getBoundingClientRect();
          const style = getComputedStyle(header);
          const elapsed = performance.now() - startedAt;
          window.__ttTakeoverHeaderTrace.samples.push({
            elapsed,
            bottom: rect.bottom,
            top: rect.top,
            display: style.display,
            opacity: Number.parseFloat(style.opacity),
            visible: rect.bottom > 0 && rect.top < innerHeight,
          });
          if (elapsed < 2_200) requestAnimationFrame(sample);
          else window.__ttTakeoverHeaderTrace.done = true;
        };
        sample();
      });
      const response = await navigation;
      assert(response && !navigationError, `Claim-race load failed: ${navigationError}`);
      // The runtime takeover keeps the header visible and settles once, before any locale switch hides it (site-shell R5).
      await page.waitForFunction(() => window.__ttTakeoverHeaderTrace?.done, null, {
        timeout: 4_000,
      });
      const takeover = await page.evaluate(() => window.__ttTakeoverHeaderTrace.samples);
      assert(
        takeover.length > 30 &&
          takeover.every(
            (sample) => sample.display !== "none" && sample.opacity >= 0.99 && sample.visible,
          ),
        `Runtime takeover did not settle once: ${JSON.stringify(takeover.slice(0, 8))}`,
      );
      await waitForNavigationCleanup(page);
      const historyIndex = await page.evaluate(() => navigation.currentEntry.index);
      const targetRequests = [];
      page.on("request", (request) => {
        const url = new URL(request.url());
        if (
          request.method() === "GET" &&
          url.origin === BASE_ORIGIN &&
          canonicalPathname(url.href) === "/en/" &&
          url.search === "?claim-release=1"
        ) {
          targetRequests.push(request.resourceType());
        }
      });
      await page.locator("[data-menu-open]").click();
      await waitForMenuState(page, true);
      await page.locator('[data-language-option="en"]').click();
      await page.waitForURL(
        (url) =>
          canonicalPathname(url.href) === "/en/" &&
          url.search === "?claim-release=1" &&
          url.hash === "",
        { timeout: 8_000 },
      );
      // site-shell R5: after the claim the runtime switches with location.replace and the page reloads like F5; the
      // fail-open handler would use location.assign and add a history entry.
      await page.waitForFunction(() => document.body, null, { timeout: 4_000 });
      await page.waitForTimeout(1_000);
      const reloaded = await page.evaluate(() => ({
        historyIndex: navigation.currentEntry.index,
        lang: document.documentElement.lang,
        fallback: window.__ttMotionBoot?.fallback,
        fallbackClass: document.documentElement.classList.contains("motion-fallback"),
      }));
      assert(
        targetRequests.length === 1 &&
          targetRequests[0] === "document" &&
          reloaded.historyIndex === historyIndex &&
          reloaded.lang === "en" &&
          reloaded.fallback !== true &&
          !reloaded.fallbackClass,
        `Locale switch after claim did not reload in place of the entry: ${JSON.stringify({ targetRequests, historyIndex, reloaded })}`,
      );
      // motion.js is still delayed on the reloaded page: it waits for the runtime again instead of failing open.
      await page.waitForFunction(
        () => window.__ttMotionBoot?.claimed === true && window.__ttMotionRuntimeHealthy === true,
        null,
        { timeout: 8_000 },
      );
    },
  );
}

async function runHeroCarouselLifecycleCheck() {
  const viewport = { width: 1440, height: 900 };
  for (const route of ["/residential/", "/commercial/"]) {
    await runPageCase(
      `service hero runs the home slideshow ${route}`,
      { route, viewport },
      async (page) => {
        const diagnostics = monitorPage(page);
        await gotoRoute(page, route);
        const state = await page.locator(".hero").evaluate((hero) => ({
          slideCount: hero.querySelectorAll(".hero-slide").length,
          mediaCount: hero.querySelectorAll("[data-motion-hero-media]").length,
          labelCount: hero.querySelectorAll("[data-hero-label]").length,
          motionToggleCount: hero.querySelectorAll("[data-motion-toggle]").length,
          scrollCueCount: hero.querySelectorAll("[data-scroll-cue]").length,
        }));
        // detail-pages R5: same slideshow and stop button as the home page, no separate 1.2 zoom into the page.
        assert(
          state.slideCount > 1 &&
            state.mediaCount === 0 &&
            state.labelCount === 0 &&
            state.motionToggleCount === 1 &&
            state.scrollCueCount === 1,
          `Service hero lost the home slideshow UI: ${JSON.stringify(state)}`,
        );
        assertDiagnostics(diagnostics);
      },
    );
  }

  await runPageCase(
    "about hero keeps the scroll cue without chapter tabs",
    { route: "/about/", viewport },
    async (page) => {
      const diagnostics = monitorPage(page);
      await gotoRoute(page, "/about/");
      const state = await page.locator(".about-hero").evaluate((hero) => ({
        scrollCueCount: hero.querySelectorAll("[data-scroll-cue]").length,
      }));
      assert(
        state.scrollCueCount === 1,
        `About hero chapter/cue contract drifted: ${JSON.stringify(state)}`,
      );
      assertDiagnostics(diagnostics);
    },
  );
}

async function runHeroCrossFadeContinuityChecks() {
  // page-home R3, detail-pages R5: every slide is shuffled by Math.random. The first call (head script) picks slide floor(0.2n) as the
  // first image and preload; later calls are descending keys so the remaining slides are reversed. A DPR 1.75 phone checks that sizes does not deviate from preload.
  for (const [route, viewport] of [
    ["/", { width: 1440, height: 900 }],
    ["/", { width: 412, height: 823, deviceScaleFactor: 1.75, isMobile: true, hasTouch: true }],
    ["/residential/", { width: 1440, height: 900 }],
    ["/commercial/", { width: 1440, height: 900 }],
  ]) {
    await runPageCase(
      `hero randomizes the first slide per load ${routeSlug(route)} ${viewport.width}`,
      { route, viewport: { width: viewport.width, height: viewport.height }, ...viewport },
      async (page) => {
        const diagnostics = monitorPage(page);
        const requests = [];
        page.on("request", (request) => requests.push(new URL(request.url()).pathname));
        await page.addInitScript(() => {
          const values = [0.2, ...Array.from({ length: 63 }, (_, index) => 0.99 - index * 0.01)];
          Math.random = () => values.shift() ?? 0.5;
          // The tier each image first loads: R10 later swaps in the original, streamed as a blob (progressive-loading R10).
          document.addEventListener("load", ({ target }) => { target.firstSrc ??= target.currentSrc; }, true);
        });
        await gotoRoute(page, route);
        await page.waitForFunction(() => document.querySelector(".hero-slide img").firstSrc);
        const state = await page.evaluate(() => {
          const slides = [...document.querySelectorAll(".hero-slide")];
          const image = slides[0].querySelector("img");
          const preload = document.querySelector('link[rel="preload"][as="image"]');
          return {
            order: slides.map((slide) => slide.dataset.slide).join(","),
            active: slides.flatMap((slide, index) => (slide.classList.contains("is-active") ? [index] : [])).join(","),
            priority: image.getAttribute("fetchpriority"),
            name: image.getAttribute("src").split("/").pop().replace(/\.webp$/, ""),
            current: image.firstSrc.replace(location.origin, ""),
            preload: preload?.imageSrcset,
            unhydratedFirst: image.hasAttribute("data-src"),
          };
        });
        const count = state.order.split(",").length;
        const first = Math.floor(0.2 * count);
        const expected = [first, ...Array.from({ length: count }, (_, index) => count - 1 - index).filter((index) => index !== first)];
        assert(
          state.order === expected.join(",") && state.active === "0" && state.priority === "high" && !state.unhydratedFirst
            && state.preload?.split(", ").some((candidate) => candidate.startsWith(`${state.current} `)),
          `Hero random first slide contract drifted: ${JSON.stringify(state)}`,
        );
        const firstImageRequests = requests.filter((path) => new RegExp(`/${state.name}(?:-(?:240|480|960|1600|2048))?\\.(?:avif|webp|jxl)$`).test(path));
        // The original, loaded additionally when the page is idle (progressive-loading R10), is not a duplicate load; the frame-fit version is a single request.
        const fitted = firstImageRequests.filter((path) => /-(?:240|480|960|1600|2048)\.\w+$/.test(path));
        assert(fitted.length <= 1 && firstImageRequests.length - fitted.length <= 1 && firstImageRequests.length,
          `First hero image requested once: ${firstImageRequests.join(" ")}`);
        assertDiagnostics(diagnostics);
      },
    );
  }

  const cases = [
    { route: "/", viewport: { width: 1440, height: 900 } },
    { route: "/", viewport: { width: 390, height: 844 } },
    { route: "/residential/", viewport: { width: 1440, height: 900 } },
    { route: "/commercial/", viewport: { width: 1440, height: 900 } },
  ];

  for (const testCase of cases) {
    await runPageCase(
      `hero cross-fade preserves incoming zoom continuity ${routeSlug(testCase.route)} ${testCase.viewport.width}`,
      testCase,
      async (page) => {
        const diagnostics = monitorPage(page);
        await gotoRoute(page, testCase.route);
        const result = await page.evaluate(async () => {
          const slides = [...document.querySelectorAll(".hero-slide")];
          const scaleOf = (element) => {
            const matrix = new DOMMatrixReadOnly(getComputedStyle(element).transform);
            return Math.hypot(matrix.a, matrix.b);
          };
          const samples = [];
          const times = [];
          let activeIndex = slides.findIndex((slide) =>
            slide.classList.contains("is-active"),
          );
          let transitions = 0;
          let pendingHandoff;
          let maxIncomingStartVelocity = 0;
          window.gsap.globalTimeline.timeScale(4);

          await new Promise((resolve) => {
            let startedAt;
            const sample = (now) => {
              startedAt ??= now;
              const nextActiveIndex = slides.findIndex((slide) =>
                slide.classList.contains("is-active"),
              );
              const current = slides.map((slide) => ({
                opacity: Number.parseFloat(getComputedStyle(slide).opacity),
                scale: scaleOf(slide.querySelector("img")),
              }));
              if (pendingHandoff) {
                const elapsed = Math.max(1, now - pendingHandoff.time) / 1_000;
                maxIncomingStartVelocity = Math.max(
                  maxIncomingStartVelocity,
                  Math.abs(
                    current[pendingHandoff.index].scale - pendingHandoff.scale,
                  ) / elapsed,
                );
                pendingHandoff = undefined;
              }
              if (nextActiveIndex !== activeIndex) {
                transitions += 1;
                activeIndex = nextActiveIndex;
                pendingHandoff = {
                  index: activeIndex,
                  scale: current[activeIndex].scale,
                  time: now,
                };
              }
              samples.push(current);
              times.push(now);
              // Each slide 5s, timeScale 4: 1.25s per slide, plus 1.2s spare to see the loop around.
              if (now - startedAt < slides.length * 1_250 + 1_200) requestAnimationFrame(sample);
              else resolve();
            };
            requestAnimationFrame(sample);
          });

          let maxVisibleScaleJump = 0;
          let maxCrossFadeSumError = 0;
          for (let frame = 1; frame < samples.length; frame += 1) {
            const previous = samples[frame - 1];
            const current = samples[frame];
            // Normalize to one 60fps frame: a busy runner dropping frames makes even zoom jump farther between two samples.
            const frameScale = 1_000 / 60 / Math.max(1_000 / 60, times[frame] - times[frame - 1]);
            current.forEach((sample, index) => {
              if (sample.opacity > 0.01 || previous[index].opacity > 0.01) {
                maxVisibleScaleJump = Math.max(
                  maxVisibleScaleJump,
                  Math.abs(sample.scale - previous[index].scale) * frameScale,
                );
              }
            });
            const visible = current.filter(
              ({ opacity }) => opacity > 0.01 && opacity < 0.99,
            );
            if (visible.length === 2) {
              maxCrossFadeSumError = Math.max(
                maxCrossFadeSumError,
                Math.abs(1 - visible[0].opacity - visible[1].opacity),
              );
            }
          }
          return {
            frames: samples.length,
            slideCount: slides.length,
            transitions,
            maxVisibleScaleJump,
            maxCrossFadeSumError,
            maxIncomingStartVelocity,
          };
        });

        assert(
          result.transitions >= result.slideCount,
          `Hero did not complete a wrapped cycle: ${JSON.stringify(result)}`,
        );
        assert(
          result.maxVisibleScaleJump <= 0.003,
          `Incoming hero image scale jumped during cross-fade: ${JSON.stringify(result)}`,
        );
        assert(
          result.maxCrossFadeSumError <= 0.03,
          `Hero cross-fade opacity lost continuity: ${JSON.stringify(result)}`,
        );
        assert(
          result.maxIncomingStartVelocity <= 0.02,
          `Incoming hero zoom started with a visible velocity step: ${JSON.stringify(result)}`,
        );
        assertDiagnostics(diagnostics);
      },
    );
  }
}

// WCAG contrast of two computed colours; 0 when the background is not opaque, so text on a missing surface fails.
function contrastRatio(text, background) {
  const [light, dark] = [text, background].map((color) => {
    const [r, g, b] = color.match(/[\d.]+/g).slice(0, 3)
      .map((value) => value / 255)
      .map((value) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }).sort((a, b) => b - a);
  return background.startsWith("rgb(") ? (light + 0.05) / (dark + 0.05) : 0;
}

async function runWhiteOverlayMediaFallbackCheck() {
  const { SOFT } = await import("./harness.mjs");
  const viewport = { width: 1440, height: 900 };
  // Slide 0 comes from the hero data file, with no hard-coded hero image name (content-independent-tests R1).
  const heroAsset = `**/${path.basename(
    JSON.parse(fs.readFileSync(path.join(SITE_ROOT, "content", "hero-slides.json"), "utf8")).home[0].src,
  )}`;
  const cases = [
    {
      name: "home hero",
      route: "/?media-fallback=hero",
      asset: heroAsset,
      surface: ".hero",
      image: ".hero-slide.is-active img",
      text: ".hero-content",
      overlay: ".hero-shade",
    },
    {
      name: "home hero reduced motion",
      route: "/?media-fallback=hero-reduced",
      asset: heroAsset,
      surface: ".hero",
      image: ".hero-slide.is-active img",
      text: ".hero-content",
      overlay: ".hero-shade",
      reducedMotion: "reduce",
    },
    {
      name: "about hero",
      route: "/about/?media-fallback=about",
      asset: "**/tho-lap-thung-tu-go-xuong.webp",
      surface: ".about-hero",
      image: ".hero-photo img",
      text: ".hero-content",
      overlay: ".hero-shade",
    },
    {
      name: "service portal",
      route: "/?media-fallback=portal",
      asset: "**/tu-bep-nha-pho-gieng-troi.webp",
      surface: "#dich-vu .service-portal:first-child",
      image: "img",
      text: ".portal-copy",
      overlay: ".portal-shade",
      scroll: true,
    },
    {
      name: "detail CTA",
      route: "/commercial/?media-fallback=cta",
      asset: "**/khao-sat-mat-bang-kinh-doanh.webp",
      surface: ".detail-cta",
      image: ":scope > img, :scope > picture > img",
      text: ".detail-cta__copy",
      pseudoOverlay: true,
      scroll: true,
    },
    {
      name: "legacy closer",
      route: "/?media-fallback=legacy",
      asset: "**/xuong-cnc-san-xuat-do-go.webp",
      surface: ".legacy-closer",
      image: ":scope > img, :scope > picture > img",
      text: ".legacy-copy",
      overlay: ".legacy-shade",
      scroll: true,
    },
  ];

  for (const testCase of cases) {
    await runPageCase(
      `white overlay media fallback ${testCase.name}`,
      {
        route: testCase.route,
        viewport,
        reducedMotion: testCase.reducedMotion,
      },
      async (page) => {
        const diagnostics = monitorPage(page);
        let releaseMedia;
        let markMediaSeen;
        const mediaGate = new Promise((resolve) => {
          releaseMedia = resolve;
        });
        const mediaSeen = new Promise((resolve) => {
          markMediaSeen = resolve;
        });
        // Gate which responsive AVIF/WebP variant the browser picks for this asset.
        const assetName = testCase.asset.replace("**/", "").replace(/\.webp$/, "");
        // The home hero picks its first image with Math.random (page-home R3); pin slide 0 so the gate has the right asset.
        if (testCase.surface === ".hero") await page.addInitScript(() => { Math.random = () => 0; });
        await page.route(new RegExp(`/${assetName}(?:-(?:240|480|960|1600|2048))?\\.(?:webp|avif|jxl)$`), async (route) => {
          markMediaSeen();
          await mediaGate;
          await route.continue();
        });

        const response = await page.goto(pageUrl(testCase.route), {
          waitUntil: "domcontentloaded",
          timeout: 20_000,
        });
        assert(response && response.status() < 400, `${testCase.name}: navigation failed`);
        await page.waitForFunction(
          () => Reflect.get(window, "__ttMotionRuntimeHealthy") === true,
        );
        if (testCase.scroll) {
          await page.locator(testCase.surface).scrollIntoViewIfNeeded();
        }
        await Promise.race([
          mediaSeen,
          page.waitForTimeout(5_000).then(() => {
            throw new Error(`${testCase.name}: delayed media request was not observed`);
          }),
        ]);

        const before = await page.locator(testCase.surface).evaluate(
          (surface, selectors) => {
            const image = surface.querySelector(selectors.image);
            const text = surface.querySelector(selectors.text);
            const textStyle = getComputedStyle(text);
            const overlayStyle = selectors.pseudoOverlay
              ? getComputedStyle(surface, "::after")
              : selectors.overlay
                ? getComputedStyle(surface.querySelector(selectors.overlay))
                : null;
            return {
              background: getComputedStyle(surface).backgroundColor,
              imageOpacity: Number.parseFloat(getComputedStyle(image).opacity),
              textColor: textStyle.color,
              textVisible:
                textStyle.visibility !== "hidden" &&
                Number.parseFloat(textStyle.opacity) > 0.99,
              overlayHidden:
                overlayStyle === null ||
                overlayStyle.visibility === "hidden" ||
                overlayStyle.display === "none",
            };
          },
          {
            image: testCase.image,
            text: testCase.text,
            overlay: testCase.overlay,
            pseudoOverlay: testCase.pseudoOverlay,
          },
        );
        assert(
          before.imageOpacity <= 0.01 &&
            before.textVisible &&
            contrastRatio(before.textColor, before.background) >= 4.5 &&
            before.overlayHidden,
          `${testCase.name}: copy was not readable while media was still loading: ${JSON.stringify(before)}`,
        );
        if (SOFT) assert(
          before.background === "rgb(43, 44, 43)" &&
            before.textColor === "rgb(255, 255, 255)",
          `${testCase.name}: loading surface color baseline drifted: ${JSON.stringify(before)}`,
        );

        releaseMedia();
        await page.waitForFunction(
          ({ surface, image, overlay, pseudoOverlay }) => {
            const loadingSurface = document.querySelector(surface);
            const media = loadingSurface?.querySelector(image);
            const overlayStyle = pseudoOverlay
              ? getComputedStyle(loadingSurface, "::after")
              : overlay
                ? getComputedStyle(loadingSurface?.querySelector(overlay))
                : null;
            return (
              media?.parentElement.classList.contains("is-media-settled") &&
              media.complete &&
              media.naturalWidth > 0 &&
              Number.parseFloat(getComputedStyle(media).opacity) > 0.99 &&
              (overlayStyle === null || overlayStyle.visibility !== "hidden")
            );
          },
          {
            surface: testCase.surface,
            image: testCase.image,
            overlay: testCase.overlay,
            pseudoOverlay: testCase.pseudoOverlay,
          },
          { timeout: 6_000 },
        );
        assertDiagnostics(diagnostics);
      },
    );
  }
}

async function runHomeHeroTypesettingChecks() {
  const { SOFT } = await import("./harness.mjs");
  const viewports = [
    { width: 320, height: 912 },
    { width: 768, height: 912 },
    { width: 1569, height: 912 },
  ];
  const locales = [
    { locale: "vi", lines: ["Làm chắc", "Làm khác"] },
    { locale: "en", lines: ["Built solid", "Made different"] },
  ];

  for (const { locale, lines: expectedLines } of locales) {
    for (const viewport of viewports) {
      const route = `${locale === "en" ? "/en" : ""}/?hero-typeset-check=1`;
      await runPageCase(
        `home hero copy and line gap ${locale} ${viewport.width}x${viewport.height}`,
        { route, viewport, reducedMotion: "reduce" },
        async (page) => {
          const diagnostics = monitorPage(page);
          await gotoRoute(page, route);
          const state = await page.evaluate(() => {
            const heading = document.querySelector(".hero h1");
            const lines = [...heading.querySelectorAll(".hero-line-mask")];
            const rects = lines.map((line) => line.getBoundingClientRect());
            // hero-typography R2: font size lives on each line, line 2 pulled up 0.2em.
            const fontSize = Number.parseFloat(getComputedStyle(lines[1]).fontSize);
            return {
              lines: lines.map((line) => line.textContent.replace(/\s+/g, " ").trim()),
              gap: rects[1]?.top - rects[0]?.bottom,
              fontSize,
              horizontalOverflow:
                document.documentElement.scrollWidth - document.documentElement.clientWidth,
            };
          });
          const gapRatio = state.gap / state.fontSize;

          assert(state.lines.length === 2 && state.lines.every(Boolean), `Home hero ${locale} title is missing a line at ${viewport.width}px: ${JSON.stringify(state.lines)}`);
          if (SOFT) assert(
            JSON.stringify(state.lines) === JSON.stringify(expectedLines),
            `Home hero ${locale} copy drifted at ${viewport.width}px: ${JSON.stringify(state.lines)}`,
          );
          if (SOFT) assert(
            gapRatio >= -0.205 && gapRatio <= -0.195,
            `Home hero line gap is not the intended -0.2em at ${viewport.width}px: ${JSON.stringify({ gap: state.gap, fontSize: state.fontSize, gapRatio })}`,
          );
          assert(
            state.horizontalOverflow <= 1,
            `Home hero overflowed horizontally at ${viewport.width}px by ${state.horizontalOverflow}px`,
          );
          assertDiagnostics(diagnostics);
        },
      );
    }
  }
}

async function runHomeHeroIntroReadabilityCheck() {
  const { SOFT } = await import("./harness.mjs");
  const route = "/?hero-intro-check=1";
  const viewport = { width: 768, height: 900 };

  await runPageCase(
    "home hero holds a shortened solid surface before the slideshow",
    { route, viewport },
    async (page) => {
      const diagnostics = monitorPage(page);
      await page.addInitScript(() => {
        window.__ttHeroIntroTrace = { done: false, samples: [] };
        addEventListener(
          "DOMContentLoaded",
          () => {
            let startedAt;
            const sample = (now) => {
              startedAt ??= now;
              const hero = document.querySelector(".hero[data-hero-intro]");
              const slides = [...document.querySelectorAll(".hero-slide")];
              const words = [...document.querySelectorAll(".hero-word")];
              window.__ttHeroIntroTrace.samples.push({
                elapsed: now - startedAt,
                background: hero ? getComputedStyle(hero).backgroundColor : "",
                maxSlideOpacity: Math.max(
                  0,
                  ...slides.map((slide) =>
                    Number.parseFloat(getComputedStyle(slide).opacity),
                  ),
                ),
                visibleWordCount: words.filter(
                  (word) => Number.parseFloat(getComputedStyle(word).opacity) >= 0.95,
                ).length,
                wordCount: words.length,
              });
              if (now - startedAt < 3_400) requestAnimationFrame(sample);
              else window.__ttHeroIntroTrace.done = true;
            };
            requestAnimationFrame(sample);
          },
          { once: true },
        );
      });

      await gotoRoute(page, route);
      await page.waitForFunction(() => window.__ttHeroIntroTrace?.done, null, {
        timeout: 8_000,
      });
      const trace = await page.evaluate(() => window.__ttHeroIntroTrace);
      const solidSamples = trace.samples.filter(
        ({ elapsed }) => elapsed >= 250 && elapsed <= 850,
      );
      const mediaWaitsForShortHold = trace.samples.some(
        ({ elapsed, maxSlideOpacity }) =>
          elapsed >= 900 &&
          elapsed <= 1_000 &&
          maxSlideOpacity <= 0.08 &&
          Number.isFinite(maxSlideOpacity),
      );
      const fadeSamples = trace.samples.filter(
        ({ elapsed }) => elapsed >= 1_100 && elapsed <= 2_450,
      );
      const finalSamples = trace.samples.filter(({ elapsed }) => elapsed >= 2_750);

      // Cover the whole 250-850ms window instead of counting samples: a busy runner running under 60fps has fewer frames.
      assert(
        solidSamples[0]?.elapsed <= 320 &&
          solidSamples.at(-1).elapsed >= 780 &&
          solidSamples.every(({ maxSlideOpacity }) => maxSlideOpacity <= 0.02),
        `Home hero did not hold the solid reading surface: ${JSON.stringify(trace.samples.slice(0, 12))}`,
      );
      if (SOFT) assert(
        solidSamples.every(({ background }) => background === "rgb(43, 44, 43)"),
        `Home hero solid surface color baseline drifted: ${JSON.stringify(trace.samples.slice(0, 12))}`,
      );
      assert(
        mediaWaitsForShortHold,
        "Home hero media appeared before the shortened solid hold completed",
      );
      assert(
        fadeSamples.some(
          ({ maxSlideOpacity }) =>
            maxSlideOpacity >= 0.08 && maxSlideOpacity <= 0.92,
        ),
        "Home hero first image did not fade in after the solid hold",
      );
      assert(
        finalSamples.some(({ maxSlideOpacity }) => maxSlideOpacity >= 0.99),
        "Home hero first image did not finish visible",
      );
      assertDiagnostics(diagnostics);
    },
  );

  await runPageCase(
    "home hero skips the solid hold for reduced motion",
    { route, viewport, reducedMotion: "reduce" },
    async (page) => {
      const diagnostics = monitorPage(page);
      await gotoRoute(page, route);
      const state = await page.evaluate(() => {
        const slides = [...document.querySelectorAll(".hero-slide")];
        return {
          activeOpacity: Number.parseFloat(
            getComputedStyle(slides.find((slide) => slide.classList.contains("is-active"))).opacity,
          ),
          activeVisibility: getComputedStyle(
            slides.find((slide) => slide.classList.contains("is-active")),
          ).visibility,
        };
      });

      assert(
        state.activeOpacity >= 0.99 && state.activeVisibility === "visible",
        `Reduced-motion home hero did not show its active image immediately: ${JSON.stringify(state)}`,
      );
      assertDiagnostics(diagnostics);
    },
  );

}

async function runPhysicalWheelTransformChecks() {
  const cases = [
    { name: "home hero", route: "/", selector: ".hero-slides", axis: "y", limit: 12 },
    { name: "residential hero", route: "/residential/", selector: ".hero-slides", axis: "y", limit: 12 },
    { name: "commercial hero", route: "/commercial/", selector: ".hero-slides", axis: "y", limit: 12 },
    { name: "about hero", route: "/about/", selector: "[data-motion-hero-media]", axis: "y", limit: 12 },
    { name: "home project strip", route: "/", selector: ".blk-projects__track", axis: "x", limit: 1 },
  ];

  for (const testCase of cases) {
    await runPageCase(
      `physical wheel keeps ${testCase.name} transform continuous`,
      { route: testCase.route, viewport: { width: 1440, height: 900 } },
      async (page) => {
        const diagnostics = monitorPage(page);
        await gotoRoute(page, testCase.route);
        await page.waitForTimeout(300);
        await page.evaluate((selector) => {
          const target = document.querySelector(selector);
          window.__ttWheelTransformTrace = { marks: [], samples: [] };
          let frames = 0;
          const sample = (time) => {
            const rect = target.getBoundingClientRect();
            window.__ttWheelTransformTrace.samples.push({
              time,
              x: rect.x,
              y: rect.y,
            });
            if ((frames += 1) < 150) requestAnimationFrame(sample);
          };
          requestAnimationFrame(sample);
        }, testCase.selector);
        await page.waitForTimeout(100);
        await page.evaluate(() =>
          window.__ttWheelTransformTrace.marks.push(performance.now()),
        );
        await page.mouse.move(720, 450);
        await page.mouse.wheel(0, 720);
        await page.waitForTimeout(650);
        await page.evaluate(() =>
          window.__ttWheelTransformTrace.marks.push(performance.now()),
        );
        await page.mouse.wheel(0, 720);
        await page.waitForTimeout(1_800);
        const result = await page.evaluate(({ axis, selector }) => {
          const { marks, samples } = window.__ttWheelTransformTrace;
          const target = document.querySelector(selector);
          const style = getComputedStyle(target);
          const frameRates = samples.slice(1).map((sample, index) => {
            const previous = samples[index];
            const elapsed = Math.max(1, sample.time - previous.time);
            return {
              time: sample.time,
              rate:
                (Math.abs(sample[axis] - previous[axis]) * 16.667) / elapsed,
            };
          });
          const peakAfter = (mark) =>
            Math.max(
              0,
              ...frameRates
                .filter(({ time }) => time >= mark && time <= mark + 620)
                .map(({ rate }) => rate),
            );
          return {
            firstPeak: peakAfter(marks[0]),
            secondPeak: peakAfter(marks[1]),
            transitionProperty: style.transitionProperty,
            transform: style.transform,
            translate: style.translate,
          };
        }, testCase);
        assert(
          Number.isFinite(result.firstPeak) &&
            Number.isFinite(result.secondPeak) &&
            result.firstPeak <= testCase.limit &&
            result.secondPeak <= testCase.limit,
          `${testCase.name} jumped on a physical wheel event: ${JSON.stringify(result)}`,
        );
        assertDiagnostics(diagnostics);
      },
    );
  }
}

async function runNoScriptHeroCheck() {
  const viewport = { width: 390, height: 844 };
  await runPageCase(
    "hero remains visible without JavaScript",
    { route: "/residential/", viewport, javaScriptEnabled: false },
    async (page) => {
      const response = await page.goto(pageUrl("/residential/"), {
        waitUntil: "load",
        timeout: 20_000,
      });
      assert(response && response.status() < 400, "No-script route load failed");
      await page.waitForTimeout(800);
      const state = await page.locator("h1").evaluate((element) => {
        const style = getComputedStyle(element);
        const rect = element.getBoundingClientRect();
        return {
          opacity: Number.parseFloat(style.opacity),
          visibility: style.visibility,
          intersects: rect.bottom > 0 && rect.top < innerHeight,
        };
      });
      assert(
        state.opacity >= 0.99 && state.visibility === "visible" && state.intersects,
        `No-script hero is hidden: ${JSON.stringify(state)}`,
      );
    },
  );
}

async function runHomeMotionRegressionCheck() {
  const { SOFT } = await import("./harness.mjs");
  const motionSource = fs.readFileSync(
    path.join(SITE_ROOT, "motion.js"),
    "utf8",
  );
  const styleSource = fs.readFileSync(
    path.join(SITE_ROOT, "style.css"),
    "utf8",
  );
  if (SOFT) {
    assert(
      /const introOffset = heroIntroPending && index === 0 \? 1 : 0;/.test(
        motionSource,
      ) &&
        // Desktop zooms 1.06 to 1 through heroMotion; phone zoom 1.1 or 8% pan (page-home R3, 56ade288) goes through the same moveTo.
        /\[\{ scale: 1\.06 \}, \{ scale: 1 \}\][\s\S]*\.\.\.moveTo, duration: 6\.6, ease: "sine\.inOut"[\s\S]*duration: 1\.6[\s\S]*introOffset \+ 5,[\s\S]*\.call\(\(\) => startSlide\(nextIndex\), null, introOffset \+ 5\)/.test(
        motionSource,
        ),
      "The home hero zoom/cross-fade contract changed",
    );
    assert(
      !/@view-transition\s*\{[\s\S]*navigation:\s*auto/.test(styleSource) &&
        !/view-transition-name:\s*site-header/.test(styleSource) &&
        !/["'](?:pageswap|pagereveal)["']/.test(motionSource),
      "Automatic cross-document View Transition code is still active",
    );
    const routeMotionTokens = [
      "const coverRoute = () => {",
      'document.body.classList.add("is-transitioning")',
      "const fade = new Promise((resolve) => {",
      "opacity: 1,",
      "duration: 0.75,",
      'ease: "power4.inOut"',
      "return fade;",
      "async leave(data) {",
      "await coverRouteFromMenu();",
      "data.current.container.hidden = true;",
    ];
    let routeMotionCursor = -1;
    assert(
      routeMotionTokens.every((token) => {
        routeMotionCursor = motionSource.indexOf(token, routeMotionCursor + 1);
        return routeMotionCursor >= 0;
      }) &&
        /const playRouteEnter[\s\S]*opacity:\s*0,[\s\S]*duration:\s*1,[\s\S]*ease:\s*"power4\.inOut"/.test(
          motionSource,
        ),
      "The approved veil entry/exit route motion changed",
    );
    assert(
      /const hardNavigate[\s\S]*window\.location\.assign/.test(
        motionSource,
      ),
      "The route request failure fallback changed",
    );
    assert(
      /const ink =\s*\(routeTransitionActive && \(routeMarkHeld \? routeVeilInk : !routeDestinationReady\)\) \|\|/.test(
        motionSource,
      ),
      "Route transitions do not force the header to an ink tone over the white veil",
    );
    const clearRouteSource = motionSource.slice(
      motionSource.indexOf("const clearRouteEntry = () => {"),
      motionSource.indexOf("const playRouteEnter = () => {"),
    );
    assert(
      clearRouteSource.indexOf('document.body.classList.remove("is-transitioning")') <
        clearRouteSource.indexOf("updateHeader()"),
      "Route cleanup recalculates header tone before clearing transition state",
    );
    assert(
      !/is-transitioning \.site-header[\s\S]{0,180}transition:\s*none\s*!important/.test(
        styleSource,
      ),
      "Route navigation still disables all site-header transitions",
    );
  }
  assert(
    !/scrollbar-width:\s*none|::-webkit-scrollbar\s*\{\s*display:\s*none/.test(
      styleSource,
    ),
    "A public horizontal region still hides its scrollbar",
  );
  const viewport = { width: 1440, height: 900 };
  await runPageCase(
    "home masks and project hover preserve copy",
    { route: "/", viewport },
    async (page) => {
      const diagnostics = monitorPage(page);
      await gotoRoute(page, "/");
      await page.evaluate(() => window.localStorage.setItem("tt-lang", "vi"));
      await page.reload({ waitUntil: "domcontentloaded" });
      await waitForLoadedDocument(page);

      const contract = await page.evaluate(() => {
        const masks = [
          ...document.querySelectorAll(
            ".heritage-text, .portal-title-mask, .portal-title__quiet, .portal-title__strong",
          ),
        ];
        const subtitles = [
          ...document.querySelectorAll("#dich-vu .portal-subtitle"),
        ];
        const header = document.querySelector("[data-site-header]");
        const brandLockup = header.querySelector(".brand-lockup");
        const veil = document.querySelector(".route-veil");
        const media = [
          ...document.querySelectorAll(".project-card__media"),
        ];
        return {
          paper: getComputedStyle(document.body).backgroundColor,
          fontFamily: getComputedStyle(document.body).fontFamily,
          masks: masks.map((mask) => {
            const fontSize = Number.parseFloat(
              getComputedStyle(mask.firstElementChild || mask).fontSize,
            );
            return {
              text: mask.textContent.trim(),
              overflow: getComputedStyle(mask).overflow,
              clipPath: getComputedStyle(mask).clipPath,
              inkOverflow: Number.parseFloat(
                getComputedStyle(mask).getPropertyValue(
                  "--mask-ink-overflow",
                ),
              ),
              inkOverflowTop: Number.parseFloat(
                getComputedStyle(mask).getPropertyValue(
                  "--mask-ink-overflow-top",
                ),
              ),
              inkOverflowBottom: Number.parseFloat(
                getComputedStyle(mask).getPropertyValue(
                  "--mask-ink-overflow-bottom",
                ),
              ),
              fontSize,
            };
          }),
          portalSubtitleCount: subtitles.length,
          // The runtime wraps the portal image in a media frame and picks a variant (media-delivery R1); read the authored src.
          portalSources: [...document.querySelectorAll("#dich-vu .service-portal img")].map(
            (image) => new URL(image.getAttribute("src"), location.href).pathname,
          ),
          routeShell: {
            headerZ: Number.parseInt(getComputedStyle(header).zIndex, 10),
            veilZ: Number.parseInt(getComputedStyle(veil).zIndex, 10),
            headerDisplay: getComputedStyle(header).display,
            headerVisibility: getComputedStyle(header).visibility,
            headerOpacity: getComputedStyle(header).opacity,
            brandLockup: [
              Math.round(Number.parseFloat(getComputedStyle(brandLockup).width)),
              Math.round(Number.parseFloat(getComputedStyle(brandLockup).height)),
            ],
          },
          media: media.map((item) => ({
            overflow: getComputedStyle(item).overflow,
            height: item.getBoundingClientRect().height,
          })),
          track: {
            speed: document.querySelector(".blk-projects__track")?.dataset.scrollSpeed,
            direction: document.querySelector(".blk-projects__track")?.dataset
              .scrollDirection,
          },
          hero: {
            hasKicker: Boolean(document.querySelector(".hero-kicker")),
            sources: [...document.querySelectorAll(".hero-slide img")].map(
              // currentSrc is the runtime AVIF/WebP variant (media-delivery R1); compare the authored src.
              (image) => new URL(image.getAttribute("src"), location.href).pathname,
            ),
          },
          heritage: {
            maxWidth: getComputedStyle(
              document.querySelector(".heritage-rows"),
            ).maxWidth,
            sources: [...document.querySelectorAll(".heritage-image img")].map(
              // currentSrc is the runtime AVIF/WebP variant (media-delivery R1); compare the authored src.
              (image) => new URL(image.getAttribute("src"), location.href).pathname,
            ),
            frames: [...document.querySelectorAll(".heritage-image")].map(
              (frame) => {
                const style = getComputedStyle(frame);
                return [
                  Math.round(Number.parseFloat(style.width)),
                  Math.round(Number.parseFloat(style.height)),
                ];
              },
            ),
          },
        };
      });

      assert(
        contract.portalSources.length > 0 &&
          contract.portalSources.every((source) => /^\/assets\/content\//.test(source)),
        `Home service portal sources missing: ${contract.portalSources.join(", ")}`,
      );
      assert(
        contract.routeShell.headerZ > contract.routeShell.veilZ &&
          contract.routeShell.headerDisplay !== "none" &&
          contract.routeShell.headerVisibility === "visible" &&
          contract.routeShell.headerOpacity === "1",
        `Route veil can hide the persistent site header: ${JSON.stringify(contract.routeShell)}`,
      );
      assert(!contract.hero.hasKicker, "Home hero still has the retired kicker");
      // The hero image list is cross-checked by qa:content against the slides array (content-independent-tests R2); here only check the invariant:
      // every slide received a content image src, no duplicates.
      assert(
        contract.hero.sources.length > 1 &&
          new Set(contract.hero.sources).size === contract.hero.sources.length &&
          contract.hero.sources.every((source) => /^\/assets\/content\/projects\/[^/]+\.webp$/.test(source)),
        `Home hero sources drifted: ${contract.hero.sources.join(", ")}`,
      );
      assert(
        contract.heritage.sources.length > 0 &&
          contract.heritage.sources.every((source) => /^\/assets\/content\//.test(source)),
        `Heritage montage sources missing: ${contract.heritage.sources.join(", ")}`,
      );
      if (SOFT) {
        assert(contract.paper === "rgb(255, 255, 255)", "Home paper is not white");
        assert(
          contract.fontFamily.includes("Plus Jakarta Sans"),
          `Primary font changed: ${contract.fontFamily}`,
        );
        assert(
          contract.portalSubtitleCount === 3,
          `Home service portal subtitle count changed: ${contract.portalSubtitleCount}`,
        );
        assert(
          JSON.stringify(contract.portalSources) ===
            JSON.stringify([
              "/assets/content/projects/tu-bep-nha-pho-gieng-troi.webp",
              "/assets/content/projects/thiet-ke-quan-cafe-go-cnc.webp",
              "/assets/content/projects/san-pham-bang-hieu-chu-noi.webp",
            ]),
          `Home service portal sources changed: ${contract.portalSources.join(", ")}`,
        );
        // Design System Header: expanded lockup 260.97 x 67.52 above 1200px.
        assert(
          contract.routeShell.brandLockup[0] === 261 &&
            contract.routeShell.brandLockup[1] === 68,
          `Expanded brand lockup baseline changed: ${JSON.stringify(contract.routeShell.brandLockup)}`,
        );
        assert(
          contract.heritage.maxWidth === "1300px" &&
            contract.heritage.frames.every(
              ([width, height]) => width === 187 && height === 144,
            ),
          `Heritage montage layout changed: ${contract.heritage.maxWidth}, ${JSON.stringify(contract.heritage.frames)}`,
        );
        assert(
          JSON.stringify(contract.heritage.sources) ===
            JSON.stringify([
              "/assets/content/shared/tho-moc-lay-dau-van-go.webp",
              "/assets/content/shared/phac-thao-tu-trung-bay.webp",
              "/assets/content/shared/nut-that-day-thung-chac.webp",
              "/assets/content/shared/tu-console-go-mat-da.webp",
            ]),
          `Heritage montage sources changed: ${contract.heritage.sources.join(", ")}`,
        );
      }
      assert(contract.masks.length >= 14, "Home text masks are incomplete");
      assert(
        contract.masks.every(
          ({
            overflow,
            clipPath,
            inkOverflow,
            inkOverflowTop,
            inkOverflowBottom,
            fontSize,
          }) =>
            overflow === "visible" &&
            clipPath !== "none" &&
            inkOverflow >= fontSize * 0.2 &&
            inkOverflowTop >= fontSize * 0.2 &&
            inkOverflowBottom >= fontSize * 0.2,
        ),
        "A text mask can clip Vietnamese font ink",
      );
      assert(
        contract.media.length === require(path.join(SITE_ROOT, "content", "home-projects.json")).length &&
          // An image frame waiting to load gets overflow: clip from .media-gate (media-delivery R6), hidden once loaded; both clip the mask.
          contract.media.every(({ overflow }) => overflow === "hidden" || overflow === "clip"),
        "Project media masks are missing or do not clip their image",
      );
      if (SOFT) {
        assert(
          // 1440px with a mouse: Espacio's 420px cards (page-home R8, owner 2026-12-19).
          contract.media.every(({ height }) => Math.abs(height - 420) <= 1),
          "Project media masks are unequal",
        );
        assert(
          contract.track.speed === "4" &&
            contract.track.direction === "horizontal",
          "Project track lost the reference horizontal parallax",
        );
      }

      const readPortal = () =>
        page.evaluate(() => {
          const card = document.querySelector("#dich-vu .service-portal");
          const title = card.querySelector(".portal-title__quiet");
          const line = title.querySelector(".portal-line");
          const subtitle = card.querySelector(".portal-subtitle");
          return {
            cardTop: card.getBoundingClientRect().top,
            titleTop: title.getBoundingClientRect().top,
            subtitleTop: subtitle?.getBoundingClientRect().top ?? null,
            lineY: new DOMMatrix(getComputedStyle(line).transform).f,
            lineFontSize: Number.parseFloat(getComputedStyle(line).fontSize),
            subtitleOpacity: subtitle
              ? Number.parseFloat(getComputedStyle(subtitle).opacity)
              : null,
          };
        });
      await page.mouse.move(viewport.width / 2, viewport.height / 2);
      let portal = await readPortal();
      for (
        let index = 0;
        index < 12 &&
        !(portal.cardTop < viewport.height && portal.titleTop > viewport.height);
        index += 1
      ) {
        await page.mouse.wheel(0, 350);
        await page.waitForTimeout(300);
        portal = await readPortal();
      }
      assert(
        portal.cardTop < viewport.height && portal.titleTop > viewport.height,
        "Could not isolate the portal card-before-title trigger frame",
      );
      assert(
        portal.lineY > portal.lineFontSize * 1.5,
        "Portal title animated when only its card entered",
      );
      // page-home R5: the service portal carries kicker, title and subtitle.
      assert(portal.subtitleTop !== null, "Portal subtitle is missing");

      for (
        let index = 0;
        index < 8 && portal.titleTop >= viewport.height;
        index += 1
      ) {
        await page.mouse.wheel(0, 350);
        await page.waitForTimeout(250);
        portal = await readPortal();
      }
      assert(
        portal.titleTop < viewport.height,
        "Portal title did not enter the viewport",
      );
      await page.waitForFunction(
        () => {
          const title = document.querySelector(
            "#dich-vu .portal-title__quiet",
          );
          const line = title?.querySelector(".portal-line");
          return (
            title?.getBoundingClientRect().top < window.innerHeight &&
            new DOMMatrix(getComputedStyle(line).transform).f <
              Number.parseFloat(getComputedStyle(line).fontSize) * 1.5
          );
        },
        null,
        { timeout: 1_500 },
      );
      await page.waitForTimeout(2_000);
      portal = await readPortal();
      assert(
        Math.abs(portal.lineY + portal.lineFontSize * 0.1) <= 1,
        `Portal title ended at the wrong y: ${portal.lineY}`,
      );

      const firstCard = page.locator(".project-card").first();
      await firstCard.hover();
      await page.waitForTimeout(700);
      const hover = await firstCard.evaluate((card) => {
        const media = card.querySelector(".project-card__media");
        const image = media.querySelector("img");
        const caption = card.querySelector("figcaption, .blk-projects__name");
        const mediaRect = media.getBoundingClientRect();
        const imageRect = image.getBoundingClientRect();
        const captionRect = caption.getBoundingClientRect();
        return {
          scale: new DOMMatrix(getComputedStyle(image).transform).a,
          captionOpacity: Number.parseFloat(getComputedStyle(caption).opacity),
          visibleImageBottom: Math.min(imageRect.bottom, mediaRect.bottom),
          captionTop: captionRect.top,
        };
      });
      assert(hover.scale >= 1.14, `Project hover scale is ${hover.scale}`);
      assert(
        hover.captionOpacity >= 0.99,
        "Project caption did not appear on hover",
      );
      assert(
        hover.visibleImageBottom <= hover.captionTop,
        "Zoomed project image escaped its mask and covered the caption",
      );
      assertDiagnostics(diagnostics);
    },
  );
}

const BRAND_SHELL_VIEWPORTS = [
  { width: 320, height: 844 },
  { width: 390, height: 844 },
  { width: 768, height: 900 },
  { width: 959, height: 900 },
  { width: 981, height: 900 },
  { width: 1024, height: 900 },
  { width: 1199, height: 900 },
  { width: 1440, height: 900 },
  { width: 1569, height: 900 },
];

const BRAND_HEADER_BBOX_MATRIX = [
  { label: "expanded >1200px", width: 1440, height: 67.516 },
  { label: "expanded 768-1200px at 1200px", width: 1200, height: 57.594 },
  { label: "expanded 768-1200px at 768px", width: 768, height: 57.594 },
  { label: "expanded <=767px", width: 767, height: 57.594 },
  { label: "sticky compact", width: 1440, height: 49.641, sticky: true },
];

const BRAND_LOCKUP_ROUTE_CASES = ["vi", "en"].flatMap((locale) =>
  PUBLIC_HTML.map(([relativePath]) => {
    const suffix =
      relativePath === "index.html"
        ? "/"
        : `/${relativePath.replace(/\/index\.html$/, "")}/`;
    return { locale, route: `${locale === "en" ? "/en" : ""}${suffix}` };
  }),
);

const FOOTER_SOCIALS = ["facebook", "tiktok", "youtube"];
// Head office address and social links come from their single sources (shell OFFICE, contact.json).
const HEAD_OFFICE_ADDRESS = require("../../scripts/site/shell.mjs").OFFICE.address.vi;
const SOCIAL_HREFS = Object.fromEntries(
  FOOTER_SOCIALS.map((name) => [
    name,
    JSON.parse(fs.readFileSync(path.join(__dirname, "../../src/site/content/contact.json"), "utf8")).channels[name].href || null,
  ]),
);
function expectedBrandHeaderHeight(width, sticky = false) {
  if (sticky) return 49.641;
  return width > 1200 ? 67.516 : 57.594;
}

async function runSharedMediaHoverPortalChecks() {
  for (const locale of ["vi", "en"]) {
    await runPageCase(
      `shared media-hover portal ${locale}`,
      { route: `${locale === "en" ? "/en" : ""}/`, viewport: { width: 1440, height: 900 } },
      async (page) => {
        const diagnostics = monitorPage(page);
        await gotoRoute(page, `${locale === "en" ? "/en" : ""}/`);
        // Only linked portals zoom on hover; a portal without a link keeps its image still (owner 2026-11-22).
        const stillPortal = page.locator("#nang-luc .service-portal").first();
        await stillPortal.scrollIntoViewIfNeeded();
        await stillPortal.hover();
        await page.waitForTimeout(650);
        const stillScale = await stillPortal.locator("img").evaluate((image) => new DOMMatrixReadOnly(getComputedStyle(image).transform).a);
        assert(Math.abs(stillScale - 1) < 0.001, `Portal without a link must not zoom at ${locale}: ${stillScale}`);
        await page.mouse.move(0, 0);
        const allPortals = page.locator("#dich-vu .service-portal");
        assert((await allPortals.count()) === 3, `Expected three shared media portals at ${locale}`);
        for (let index = 0; index < 3; index += 1) {
          const sharedPortal = allPortals.nth(index);
          const sharedImage = sharedPortal.locator(".media-hover-zoom");
          await sharedPortal.scrollIntoViewIfNeeded();
          const beforeRect = await sharedPortal.boundingBox();
          await sharedPortal.hover();
          await page.waitForTimeout(650);
          const state = await sharedImage.evaluate((image) => {
            const style = getComputedStyle(image);
            return {
              scale: new DOMMatrixReadOnly(style.transform).a,
              duration: style.transitionDuration,
              easing: style.transitionTimingFunction,
              origin: style.transformOrigin,
            };
          });
          const afterRect = await sharedPortal.boundingBox();
          assert(Math.abs(state.scale - 1.15) < 0.01
            && state.duration === "0.6s"
            && state.easing === "ease-out"
            && state.origin.startsWith(`${beforeRect.width / 2}px`)
            && Math.abs(beforeRect.width - afterRect.width) <= 0.1
            && Math.abs(beforeRect.height - afterRect.height) <= 0.1,
          `Shared portal ${index + 1} motion drifted at ${locale}: ${JSON.stringify({ state, beforeRect, afterRect })}`);
          await page.mouse.move(0, 0);
        }
        const portal = page.locator("#dich-vu .service-portal").first();
        const image = portal.locator(".media-hover-zoom");
        const subtitle = portal.locator(".portal-subtitle");
        const shadeBefore = await portal.locator(".portal-shade").evaluate((shade) => getComputedStyle(shade).backgroundColor);
        await portal.hover();
        await page.waitForTimeout(650);
        const hover = await image.evaluate((image) => {
          const style = getComputedStyle(image);
          return {
            scale: new DOMMatrixReadOnly(style.transform).a,
            duration: style.transitionDuration,
            easing: style.transitionTimingFunction,
          };
        });
        assert(Math.abs(hover.scale - 1.15) < 0.01, `Portal hover zoom drifted at ${locale}: ${hover.scale}`);
        assert(
          hover.duration === "0.6s" && hover.easing === "ease-out",
          `Portal hover timing drifted at ${locale}: ${JSON.stringify(hover)}`,
        );
        const shadeAfter = await portal.locator(".portal-shade").evaluate((shade) => getComputedStyle(shade).backgroundColor);
        assert(shadeAfter === shadeBefore, `Portal hover must keep the shade at ${locale}`);
        await page.mouse.move(0, 0);
        await portal.focus();
        await page.waitForTimeout(650);
        const focus = await image.evaluate((image) => {
          const style = getComputedStyle(image);
          return {
            scale: new DOMMatrixReadOnly(style.transform).a,
            duration: style.transitionDuration,
            easing: style.transitionTimingFunction,
          };
        });
        assert(Math.abs(focus.scale - 1.15) < 0.01, `Portal keyboard focus zoom drifted at ${locale}: ${focus.scale}`);
        assert(
          focus.duration === "0.6s" && focus.easing === "ease-out",
          `Portal keyboard focus timing drifted at ${locale}: ${JSON.stringify(focus)}`,
        );
        assert(
          Math.abs(await subtitle.evaluate((element) => new DOMMatrixReadOnly(getComputedStyle(element, "::after").transform).a) - 1) < 0.01,
          `Portal keyboard focus keeps subtitle underline at ${locale}`,
        );
        await page.emulateMedia({ reducedMotion: "reduce" });
        const reduced = await image.evaluate((image) => {
          const style = getComputedStyle(image);
          return { transform: style.transform, duration: style.transitionDuration };
        });
        assert(
          reduced.transform === "none" && reduced.duration === "0s",
          `Portal reduced motion removes zoom and transition at ${locale}: ${JSON.stringify(reduced)}`,
        );
        assertDiagnostics(diagnostics);
      },
    );
  }
  for (const route of ["/residential/", "/commercial/", "/about/"]) {
    await runPageCase(
      `shared media-hover detail ${route}`,
      { route, viewport: { width: 1440, height: 900 } },
      async (page) => {
        const diagnostics = monitorPage(page);
        await gotoRoute(page, route);
        // Gallery has no zoom (detail-pages R7, runGalleryCheck).
        const triggers = page.locator(".detail-cta");
        const count = await triggers.count();
        // Every detail page dropped the duo (Residential and Commercial in 29a144f7, About in its redesign); only the CTA zooms.
        assert(count === 1, `Expected 1 CTA hover target on ${route}, got ${count}`);
        for (let index = 0; index < count; index += 1) {
          const trigger = triggers.nth(index);
          assert(await trigger.evaluate((element) => element.classList.contains("media-hover-zoom-trigger")),
            `${route} target ${index + 1} is not a shared hover trigger`);
          await trigger.scrollIntoViewIfNeeded();
          await trigger.hover();
          await page.waitForTimeout(650);
          const scale = await trigger.locator(".media-hover-zoom").evaluate((image) =>
            new DOMMatrixReadOnly(getComputedStyle(image).transform).a);
          assert(Math.abs(scale - 1.15) < 0.01, `${route} target ${index + 1} hover zoom drifted: ${scale}`);
          await page.mouse.move(0, 0);
        }
        await page.emulateMedia({ reducedMotion: "reduce" });
        await triggers.first().hover();
        const reduced = await triggers.first().locator(".media-hover-zoom").evaluate((image) => getComputedStyle(image).transform);
        assert(reduced === "none", `${route} reduced motion keeps hover zoom: ${reduced}`);
        assertDiagnostics(diagnostics);
      },
    );
  }
}

function expectedBrandHeaderWidth(width, sticky = false) {
  if (sticky) return 191.885904;
  return width > 1200 ? 260.981741 : 222.62872;
}

function expectedBrandHeaderTrackWidth(width) {
  if (width <= 750) return 191.885904;
  return width > 1200 ? 260.981741 : 222.62872;
}

async function waitForBrandFonts(page) {
  await page.evaluate(async () => {
    if (document.fonts?.ready) await document.fonts.ready;
  });
}

function extractSourceFooter(source, relativePath) {
  const matches = [...source.matchAll(/<footer\b[\s\S]*?<\/footer>/g)].map(
    (match) => match[0],
  );
  assert(
    matches.length === 1,
    relativePath + " must contain exactly one canonical footer",
  );
  return matches[0];
}

function extractInlineBrandLockups(source, relativePath) {
  const lockups = [
    ...source.matchAll(
      /<svg\b(?=[^>]*\bclass="[^"]*\bbrand-lockup\b)[^>]*>[\s\S]*?<\/svg>/g,
    ),
  ].map((match) => match[0]);
  assert(
    lockups.length === 2,
    relativePath +
      " must expose exactly two inline brand lockups (header and full menu); found " +
      lockups.length,
  );
  return lockups;
}

function assertBrandShellSourceContracts() {
  const footerSources = [];
  let lockupCount = 0;
  const styleSource = fs.readFileSync(path.join(SITE_ROOT, "style.css"), "utf8");
  const motionSource = fs.readFileSync(path.join(SITE_ROOT, "motion.js"), "utf8");

  PUBLIC_HTML.forEach(([relativePath]) => {
    const source = readPageSource(relativePath);
    const lockups = extractInlineBrandLockups(source, relativePath);
    lockupCount += lockups.length;

    lockups.forEach((lockup, index) => {
      const mark = lockup.match(
        /<g\b(?=[^>]*\bclass="[^"]*\bbrand-lockup__mark\b)[^>]*>[\s\S]*?<\/g>/,
      )?.[0];
      assert(
        mark &&
          (mark.match(/<path\b/g) || []).length === 4 &&
          !/<text\b/.test(lockup) &&
          /<g class="brand-lockup__title">/.test(lockup) &&
          /<g class="brand-lockup__subtitle" data-lang="vi">/.test(lockup) &&
          /<g class="brand-lockup__subtitle" data-lang="en" display="none">/.test(lockup) &&
          !/<(?:use|image|style|metadata|title|desc|foreignObject)\b|\bhref\s*=|\bxlink:href\s*=/.test(
            lockup,
          ),
        relativePath +
          " lockup " +
          (index + 1) +
          " must keep four mark paths and the outlined title with vi and en subtitles",
      );
    });

    const footer = extractSourceFooter(source, relativePath);
    assert(
      footer.includes('id="lien-he"') && footer.includes(HEAD_OFFICE_ADDRESS),
      relativePath + " footer is missing the confirmed head-office address",
    );

    let previousSocialIndex = -1;
    FOOTER_SOCIALS.forEach((social) => {
      const item = footer.match(
        new RegExp(
          '<(?:a|span|button)\\b(?=[^>]*\\bdata-footer-social="' +
            social +
            '")(?=[^>]*\\baria-label=")[^>]*' +
            (SOCIAL_HREFS[social] ? "" : 'aria-disabled="true"[^>]*') +
            '>[\\s\\S]*?<\\/(?:a|span|button)>',
        ),
      )?.[0];
      assert(
        item &&
          (SOCIAL_HREFS[social]
            ? /^<a\b/.test(item) && item.includes('href="' + SOCIAL_HREFS[social] + '"') && /\btarget="_blank"/.test(item) && !/aria-disabled|tabindex="-1"/.test(item.match(/^<[^>]*>/)[0])
            : !/<(?:a|span|button)\b[^>]*\bhref\s*=/.test(item) && (!/^<a\b/.test(item) || /\btabindex="-1"/.test(item))) &&
          /<svg\b[^>]*\bviewBox="0 0 24 24"/.test(item) &&
          /currentColor/.test(item) &&
          !/\bstroke(?:-width)?=/.test(item) &&
          !/\bfill="none"/.test(item),
        relativePath +
          " footer social placeholder " +
          social +
          " must be inline, monochrome, and a real link when contact.json has its href, else disabled and unfocusable",
      );
      const socialIndex = footer.indexOf('data-footer-social="' + social + '"');
      assert(
        socialIndex > previousSocialIndex,
        relativePath + " footer social order changed at " + social,
      );
      previousSocialIndex = socialIndex;
    });
    footerSources.push(footer.replace(/\s+/g, " ").trim());
  });

  assert(
    lockupCount === 10,
    "The five routes must expose ten inline Trường Thịnh lockups; found " +
      lockupCount,
  );
  assert(
    !/\.brand-lockup__(?:title|subtitle|copy)\s*\{[^}]*transform:\s*[^;}]*scale[XY]/.test(
      styleSource,
    ) && !/\blengthAdjust="spacingAndGlyphs"/.test(styleSource),
    "Brand locale width must not scale glyphs",
  );
  assert(
    !/html\[lang="en"\]\s+\.brand-lockup__(?:title|subtitle)\s*\{/.test(
      styleSource,
    ),
    "English brand text must inherit the canonical Vietnamese font size, tracking, and baseline",
  );
  assert(
    new Set(footerSources).size === 1,
    "Footer markup is not canonical across the five public routes",
  );
  assert(
    /--brand-header-height:\s*57\.59375px;/.test(styleSource) &&
      /--brand-header-height:\s*67\.515625px;/.test(styleSource) &&
      /height:\s*min\(49\.640625px,\s*var\(--header-collapsed-row-height\)\)/.test(styleSource) &&
      /--header-row-height:\s*67\.515625px;/.test(styleSource) &&
      /--header-collapsed-row-height:\s*60\.390625px;/.test(styleSource) &&
      /@media \(max-width:\s*1200px\)[\s\S]*?--header-row-height:\s*60\.390625px;[\s\S]*?--header-collapsed-row-height:\s*60\.390625px;/.test(
        styleSource,
      ) &&
      /@media \(max-width:\s*750px\)[\s\S]*?--header-row-height:\s*57\.59375px;[\s\S]*?--header-collapsed-row-height:\s*49\.640625px;/.test(
        styleSource,
      ),
    "Header brand bbox and independent Espacio row-height matrices drifted",
  );
  assert(
    /const stagger = 50;[\s\S]*?const delay = \(bands\.length - 1 - index\) \* stagger;/.test(motionSource) &&
      !/\.brand-lockup__mark path\s*\{[\s\S]*?transition:\s*fill|is-brand-color-reset/.test(
        styleSource,
      ) &&
      !/logoMotionVariants|searchParams\.get\(\s*"logo-motion"|playHeaderMarkColorMotion/.test(
        motionSource,
      ) &&
      /\.menu-brand \.brand-lockup\s*\{[\s\S]*?--logo-mark-yellow:\s*#ffed00;[\s\S]*?--logo-mark-magenta:\s*#e5097f;[\s\S]*?--logo-mark-cyan:\s*#00a0e3;/.test(
        styleSource,
      ) &&
      !/function resetMenuMarkColor\(/.test(motionSource) &&
      !/\.call\(\(\) => dialog\.classList\.add\("is-brand-color"\)/.test(
        motionSource,
      ) &&
      /\.site-header\.is-brand-color \.brand-lockup/.test(styleSource) &&
      /function syncHeaderBrandSurface\(whiteSurface\b[^)]*\)[\s\S]*?paintHeaderMark\("is-brand-color", \{ from: markBlack \}\)/.test(
        motionSource,
      ) &&
      /classList\.toggle\(\s*"is-logo-ink"\s*,\s*collapsed\s*\)/.test(
        motionSource,
      ) &&
      /function playHeaderLockupScaleMotion\(beforeRect\)[\s\S]*?gsap\.fromTo\([\s\S]*?scaleX[\s\S]*?scaleY[\s\S]*?duration:\s*headerBeatNow,[\s\S]*?ease:\s*"expo\.out"/.test(
        motionSource,
      ) &&
      /if \(collapsedChanged\)[\s\S]*?playHeaderLockupScaleMotion\(logoBeforeRect\)/.test(
        motionSource,
      ) &&
      !/killTweensOf\(logoTarget\)/.test(motionSource),
    "Header/menu mark color must use the selected band flip sequence without dead variants while the lockup scale runs on the scroll-speed header beat",
  );
}

async function runResponsiveResizeRegressionChecks() {
  await runPageCase(
    "responsive resize clears the desktop scroll coordinate system",
    { route: "/", viewport: { width: 1199, height: 900 } },
    async (page) => {
      const diagnostics = monitorPage(page);
      await gotoRoute(page, "/");
      await page.keyboard.press("End");
      await page.waitForTimeout(1_800);
      const desktop = await page.evaluate(() => {
        const shell = document.querySelector(".page-shell");
        const matrix = new DOMMatrixReadOnly(getComputedStyle(shell).transform);
        return {
          scrollY: window.scrollY,
          hasSmooth: document.documentElement.classList.contains("has-scroll-smooth"),
          shellTop: shell.getBoundingClientRect().top,
          shellTransformY: matrix.m42,
        };
      });
      assert(
        desktop.hasSmooth &&
          desktop.scrollY <= 1 &&
          desktop.shellTransformY < -1000,
        "Resize probe did not reach the desktop Locomotive state: " +
          JSON.stringify(desktop),
      );

      await page.setViewportSize({ width: 959, height: 900 });
      await page.waitForTimeout(1_200);
      const mobile = await page.evaluate(() => {
        const shell = document.querySelector(".page-shell");
        const shellStyle = getComputedStyle(shell);
        const shellRect = shell.getBoundingClientRect();
        const landmarks = [
          ...document.querySelectorAll("main > section, main > figure, footer"),
        ].filter((element) => {
          const rect = element.getBoundingClientRect();
          return rect.bottom > 0 && rect.top < innerHeight;
        });
        return {
          scrollY: window.scrollY,
          shellTop: shellRect.top,
          shellTransform: shellStyle.transform,
          landmarks: landmarks.length,
          overflow: document.documentElement.scrollWidth - innerWidth,
        };
      });
      assert(
        Math.abs(mobile.shellTop + mobile.scrollY) <= 4 &&
          (mobile.shellTransform === "none" ||
            mobile.shellTransform === "matrix(1, 0, 0, 1, 0, 0)") &&
          mobile.landmarks > 0 &&
          mobile.overflow <= 1,
        "1199px to 959px resize left native scroll and page-shell transforms doubled: " +
          JSON.stringify({ desktop, mobile }),
      );
      assertDiagnostics(diagnostics);
    },
  );
}

async function runMenuResizeRegressionCheck() {
  await runPageCase(
    "menu resize does not restart background smooth scroll",
    { route: "/", viewport: { width: 1199, height: 900 } },
    async (page) => {
      const diagnostics = monitorPage(page);
      await gotoRoute(page, "/");
      await openMenu(page);
      await page.setViewportSize({ width: 959, height: 900 });
      await page.waitForTimeout(700);
      await page.setViewportSize({ width: 1199, height: 900 });
      await page.waitForTimeout(1_000);
      const before = await page.evaluate(() => {
        const shell = document.querySelector(".page-shell");
        return {
          menuOpen: document.querySelector("#site-menu")?.open === true,
          bodyOpen: document.body.classList.contains("menu-open"),
          hasSmooth: document.documentElement.classList.contains("has-scroll-smooth"),
          scrollY: window.scrollY,
          shellTop: shell.getBoundingClientRect().top,
          shellTransform: getComputedStyle(shell).transform,
        };
      });
      await page.keyboard.press("End");
      await page.waitForTimeout(1_800);
      const after = await page.evaluate(() => {
        const shell = document.querySelector(".page-shell");
        return {
          menuOpen: document.querySelector("#site-menu")?.open === true,
          bodyOpen: document.body.classList.contains("menu-open"),
          hasSmooth: document.documentElement.classList.contains("has-scroll-smooth"),
          scrollY: window.scrollY,
          shellTop: shell.getBoundingClientRect().top,
          shellTransform: getComputedStyle(shell).transform,
        };
      });
      assert(
        before.menuOpen &&
          before.bodyOpen &&
          !before.hasSmooth &&
          after.menuOpen &&
          after.bodyOpen &&
          !after.hasSmooth &&
          Math.abs(after.scrollY - before.scrollY) <= 2 &&
          Math.abs(after.shellTop - before.shellTop) <= 4 &&
          (after.shellTransform === "none" ||
            after.shellTransform === "matrix(1, 0, 0, 1, 0, 0)"),
        "Open menu crossed 981px and allowed a new smooth instance/background scroll: " +
          JSON.stringify({ before, after }),
      );
      assertDiagnostics(diagnostics);
    },
  );
}

async function readBrandLockupRuntimeState(page) {
  return page.evaluate(() => {
    const rect = (element) => {
      const value = element?.getBoundingClientRect();
      if (!value) return null;
      return {
        top: value.top,
        right: value.right,
        bottom: value.bottom,
        left: value.left,
        width: value.width,
        height: value.height,
      };
    };
    const union = (elements) => {
      const rects = elements.map(rect).filter(Boolean);
      if (!rects.length) return null;
      const top = Math.min(...rects.map((value) => value.top));
      const right = Math.max(...rects.map((value) => value.right));
      const bottom = Math.max(...rects.map((value) => value.bottom));
      const left = Math.min(...rects.map((value) => value.left));
      return { top, right, bottom, left, width: right - left, height: bottom - top };
    };
    const measure = (root) => {
      const lockup = root?.querySelector(".brand-lockup");
      const mark = lockup?.querySelector(".brand-lockup__mark");
      const title = lockup?.querySelector(".brand-lockup__title");
      // The wordmark is outlined glyphs; the subtitle has one group per locale and only the active one renders.
      const subtitles = [...(lockup?.querySelectorAll(".brand-lockup__subtitle") || [])];
      const visibleSubtitles = subtitles.filter((group) => getComputedStyle(group).display !== "none");
      const subtitle = visibleSubtitles[0];
      // First glyphs (T; N or I) have flat tops and sit on the baseline, so their box is the cap body.
      const firstGlyph = (group) => group?.querySelector("path");
      const capHeight = (group) => rect(firstGlyph(group))?.height;
      const baselineY = (group) => rect(firstGlyph(group))?.bottom ?? null;
      const titleExtent = rect(title);
      const subtitleExtent = subtitle ? rect(subtitle) : null;
      const text = [title, subtitle].filter(Boolean);
      const markRect = union([mark]);
      const textRect = union(text);
      const trueRect = union([mark, ...text]);
      const svgRect = rect(lockup);
      const textInk = [titleExtent, subtitleExtent].every(Boolean)
        ? {
            top: Math.min(titleExtent.top, subtitleExtent.top),
            right: Math.max(titleExtent.right, subtitleExtent.right),
            bottom: Math.max(titleExtent.bottom, subtitleExtent.bottom),
            left: Math.min(titleExtent.left, subtitleExtent.left),
          }
        : null;
      if (textInk) {
        textInk.width = textInk.right - textInk.left;
        textInk.height = textInk.bottom - textInk.top;
      }
      const inkRect = markRect && textInk
        ? {
            top: Math.min(markRect.top, textInk.top),
            right: Math.max(markRect.right, textInk.right),
            bottom: Math.max(markRect.bottom, textInk.bottom),
            left: Math.min(markRect.left, textInk.left),
          }
        : null;
      if (inkRect) {
        inkRect.width = inkRect.right - inkRect.left;
        inkRect.height = inkRect.bottom - inkRect.top;
      }
      return {
        svgRect,
        markRect,
        textRect,
        trueRect,
        titleExtent,
        subtitleExtent,
        visibleSubtitleLangs: visibleSubtitles.map((group) => group.dataset.lang),
        textInk,
        inkRect,
        titleCapHeight: capHeight(title),
        subtitleCapHeight: capHeight(subtitle),
        titleBaselineY: baselineY(title),
        subtitleBaselineY: baselineY(subtitle),
        pathCount: mark?.querySelectorAll("path").length || 0,
        titleGlyphCount: title?.querySelectorAll("path").length || 0,
        subtitleGlyphCount: subtitle?.querySelectorAll("path").length || 0,
        hasUse: Boolean(lockup?.querySelector("use")),
        textCount: lockup?.querySelectorAll("text").length || 0,
        titleTransform: title ? getComputedStyle(title).transform : null,
        subtitleTransform: subtitle ? getComputedStyle(subtitle).transform : null,
        overflow:
          inkRect &&
          svgRect &&
          {
            left: svgRect.left - inkRect.left,
            right: inkRect.right - svgRect.right,
            top: svgRect.top - inkRect.top,
            bottom: inkRect.bottom - svgRect.bottom,
          },
      };
    };
    return {
      lang: document.documentElement.lang,
      header: measure(document.querySelector("#header-logo")),
      menu: measure(document.querySelector("#site-menu")),
    };
  });
}

function assertBrandLockupRuntimeState(state, label, width) {
  const subtitleToTitleBodyRatio = 0.618;
  const subtitleToTitleBodyTolerance = 0.005;
  const tolerance = 0.5;
  const validate = (measurement, name) => {
    const isVietnamese = state.lang === "vi";
    const y = measurement?.markRect?.height / 6;
    const titleBodyHeight = measurement?.titleCapHeight;
    const subtitleBodyHeight = measurement?.subtitleCapHeight;
    const interlineInkGap = measurement?.subtitleExtent?.top - measurement?.titleExtent?.bottom;
    const bodyInkHeight = measurement?.textInk?.height;
    // Paddings use the lockup frame (the unsnapped mark box): the small-size mark snap may shift the drawn mark by half a device pixel (brand.md).
    const topPadding = measurement?.textInk?.top - measurement?.svgRect?.top;
    const bottomPadding = measurement?.svgRect?.bottom - measurement?.textInk?.bottom;
    const markToTextInkGap =
      Math.min(
        measurement?.titleExtent?.left || Infinity,
        measurement?.subtitleExtent?.left || Infinity,
      ) - measurement?.markRect?.right;
    assert(
      measurement &&
        measurement.pathCount === 4 &&
        !measurement.hasUse &&
        measurement.textCount === 0 &&
        measurement.titleGlyphCount === 11 &&
        measurement.subtitleGlyphCount === (isVietnamese ? 16 : 21) &&
        JSON.stringify(measurement.visibleSubtitleLangs) === JSON.stringify([state.lang]) &&
        measurement.titleTransform === "none" &&
        measurement.subtitleTransform === "none" &&
        measurement.markRect &&
        measurement.textRect &&
        measurement.trueRect &&
        measurement.markRect.height > 0 &&
        titleBodyHeight > 0 &&
        subtitleBodyHeight > 0 &&
        measurement.titleExtent &&
        measurement.subtitleExtent &&
        measurement.textInk &&
        Number.isFinite(y) &&
        Math.abs(subtitleBodyHeight / titleBodyHeight - subtitleToTitleBodyRatio) <=
          subtitleToTitleBodyTolerance &&
        interlineInkGap >= -tolerance &&
        Math.abs(topPadding - y) <= tolerance &&
        Math.abs(markToTextInkGap - y) <= tolerance &&
        measurement.subtitleExtent.top >= measurement.titleExtent.bottom - tolerance &&
        measurement.titleExtent &&
        measurement.subtitleExtent &&
        measurement.titleExtent.width > 0 &&
        measurement.subtitleExtent.width > 0 &&
        Math.abs(measurement.titleExtent.width - measurement.subtitleExtent.width) <= tolerance &&
        (isVietnamese
          ? Math.abs(bodyInkHeight - 4 * y) <= tolerance &&
            Math.abs(bottomPadding - y) <= tolerance &&
            Math.abs(measurement.titleExtent.left - measurement.subtitleExtent.left) <= tolerance &&
            Math.abs(measurement.titleExtent.right - measurement.subtitleExtent.right) <= tolerance &&
            interlineInkGap <= 0.5 * y + tolerance
          : true),
      label +
        " " +
        name +
        " must keep the locale brand metrics and fitted title/subtitle widths: " +
        JSON.stringify({
          lang: state.lang,
          checks: {
            bodyRatio: Math.abs(subtitleBodyHeight / titleBodyHeight - subtitleToTitleBodyRatio) <= subtitleToTitleBodyTolerance,
            accentBounds: Math.abs(bodyInkHeight - 4 * y) <= tolerance,
            topPadding: Math.abs(topPadding - y) <= tolerance,
            bottomPadding: Math.abs(bottomPadding - y) <= tolerance,
            markGap: Math.abs(markToTextInkGap - y) <= tolerance,
            leftEdge: Math.abs(measurement.titleExtent.left - measurement.subtitleExtent.left) <= tolerance,
            rightEdge: Math.abs(measurement.titleExtent.right - measurement.subtitleExtent.right) <= tolerance,
            compactGap: interlineInkGap >= -tolerance && interlineInkGap <= 0.5 * y + tolerance,
            width: Math.abs(measurement.titleExtent.width - measurement.subtitleExtent.width) <= tolerance,
          },
          y,
          titleBodyHeight,
          subtitleBodyHeight,
          interlineInkGap,
          bodyInkHeight,
          topPadding,
          bottomPadding,
          markToTextInkGap,
          measurement,
        }),
    );
    assert(
      Object.values(measurement.overflow).every((value) => Number(value) <= tolerance),
      label +
        " " +
        name +
        " true lockup ink escapes its SVG viewBox: " +
        JSON.stringify(measurement),
    );
    assert(
      measurement.svgRect.right - measurement.textInk.right >= 0.5,
      label + " " + name + " text ink must retain clearance inside the logo hit area",
    );
  };
  validate(state.header, "header");
  validate(state.menu, "menu");
}

function assertBrandLocaleMetricParity(viState, enState, label) {
  const tolerance = 0.5;
  for (const name of ["header", "menu"]) {
    const vi = viState[name];
    const en = enState[name];
    const viBaselineGap = vi.subtitleBaselineY - vi.titleBaselineY;
    const enBaselineGap = en.subtitleBaselineY - en.titleBaselineY;
    assert(
      Math.abs(vi.titleCapHeight - en.titleCapHeight) <= 0.01 &&
        Math.abs(vi.subtitleCapHeight - en.subtitleCapHeight) <= 0.01 &&
        Math.abs(viBaselineGap - enBaselineGap) <= tolerance &&
        ["top", "right", "bottom", "left"].every(
          (edge) => Math.abs(vi.titleExtent[edge] - en.titleExtent[edge]) <= tolerance,
        ) &&
        Math.abs(vi.titleExtent.width - en.titleExtent.width) <= tolerance &&
        Math.abs(en.subtitleExtent.width - en.titleExtent.width) <= tolerance,
      `${label} ${name} English text must inherit Vietnamese character metrics while fitting the canonical title width: ` +
        JSON.stringify({ vi, en, viBaselineGap, enBaselineGap }),
    );
  }
}

async function runBrandLockupRuntimeChecks() {
  for (const viewport of BRAND_SHELL_VIEWPORTS) {
    await runPageCase(
      "brand lockup true bbox " + viewport.width,
      { route: "/", viewport },
      async (page) => {
        const diagnostics = monitorPage(page);
        await gotoRoute(page, "/");
        await waitForBrandFonts(page);
        await openMenu(page);
        await waitForBrandFonts(page);
        const state = await readBrandLockupRuntimeState(page);
        assertBrandLockupRuntimeState(
          state,
          viewport.width + "x" + viewport.height,
          viewport.width,
        );
        assertDiagnostics(diagnostics);
      },
    );
  }

  await runPageCase(
    "brand lockup English inherits Vietnamese character metrics",
    { route: "/", viewport: { width: 390, height: 844 } },
    async (page) => {
      const diagnostics = monitorPage(page);
      await gotoRoute(page, "/");
      await waitForBrandFonts(page);
      await openMenu(page);
      await waitForBrandFonts(page);
      const viState = await readBrandLockupRuntimeState(page);
      await gotoRoute(page, "/en/");
      await waitForBrandFonts(page);
      await openMenu(page);
      await waitForBrandFonts(page);
      const enState = await readBrandLockupRuntimeState(page);
      assertBrandLocaleMetricParity(viState, enState, "390x844");
      assertDiagnostics(diagnostics);
    },
  );

  for (const { locale, route } of BRAND_LOCKUP_ROUTE_CASES) {
    await runPageCase(
      `brand lockup locale wordmark ${locale} ${route}`,
      { route, viewport: { width: 390, height: 844 } },
      async (page) => {
        const diagnostics = monitorPage(page);
        await gotoRoute(page, route);
        await waitForBrandFonts(page);
        await openMenu(page);
        await waitForBrandFonts(page);
        const state = await readBrandLockupRuntimeState(page);
        assertBrandLockupRuntimeState(state, route + " 390x844", 390);
        assertDiagnostics(diagnostics);
      },
    );
  }

  await runPageCase(
    "brand lockup English desktop geometry",
    { route: "/en/", viewport: { width: 1440, height: 900 } },
    async (page) => {
      const diagnostics = monitorPage(page);
      await gotoRoute(page, "/en/");
      await waitForBrandFonts(page);
      await openMenu(page);
      await waitForBrandFonts(page);
      assertBrandLockupRuntimeState(
        await readBrandLockupRuntimeState(page),
        "/en/ 1440x900",
        1440,
      );
      assertDiagnostics(diagnostics);
    },
  );

  if (process.env.TT_E2E_BRAND_LOCKUP_ONLY !== "1") {
    await runBrandColorMotionCheck();
  }
}

async function runBrandColorMotionCheck() {
  for (const { locale, viewport } of [
    { locale: "vi", viewport: { width: 390, height: 844 } },
    { locale: "vi", viewport: { width: 1440, height: 900 } },
    { locale: "en", viewport: { width: 1440, height: 900 } },
  ]) {
    const route = `${locale === "en" ? "/en" : ""}/advertising-products/`;
    await runPageCase(
      `direct white-surface header replays black to CMYK ${locale} ${viewport.width}`,
      { route, viewport },
      async (page) => {
        const diagnostics = monitorPage(page);
        await page.addInitScript(() => {
          window.__ttWhiteSurfaceLogoTrace = { done: false, samples: [] };
          const findMark = () => {
            const paths = [
              ...document.querySelectorAll(
                "#header-logo .brand-lockup__mark path",
              ),
            ];
            if (paths.length !== 4) {
              requestAnimationFrame(findMark);
              return;
            }
            const startedAt = performance.now();
            const sample = () => {
              const elapsed = performance.now() - startedAt;
              window.__ttWhiteSurfaceLogoTrace.samples.push({
                elapsed,
                fills: paths.map((path) => getComputedStyle(path).fill),
                // Flip layer: each strip has an old face (black) and a new face (CMYK).
                front: [
                  ...document.querySelectorAll(
                    "#header-logo .brand-lockup__mark-flip > span > span:first-child",
                  ),
                ].map((face) => face.dataset.fill),
                back: [
                  ...document.querySelectorAll(
                    "#header-logo .brand-lockup__mark-flip > span > span:last-child",
                  ),
                ].map((face) => face.dataset.fill),
                totals: [
                  ...document.querySelectorAll(
                    "#header-logo .brand-lockup__mark-flip > span > span:last-child",
                  ),
                ].map((face) => {
                  const timing = face.getAnimations()[0]?.effect?.getTiming();
                  return timing ? timing.delay + timing.duration : 0;
                }),
              });
              // The flip starts after the header beat (0.1s) from page mount, sometimes mounting late: sample until the flip layer
              // is built and then removed (ceiling 2.5s) instead of stopping hard at 1.15s.
              const flipGone = !document.querySelector("#header-logo .brand-lockup__mark-flip");
              const trace = window.__ttWhiteSurfaceLogoTrace;
              trace.seen ||= !flipGone;
              if (elapsed < 1_150 || (!(trace.seen && flipGone) && elapsed < 2_500)) requestAnimationFrame(sample);
              else window.__ttWhiteSurfaceLogoTrace.done = true;
            };
            sample();
          };
          requestAnimationFrame(findMark);
        });
        const response = await page.goto(pageUrl(route), {
          waitUntil: "domcontentloaded",
          timeout: 20_000,
        });
        assert(response && response.status() < 400, `${route} load failed`);
        await page.waitForFunction(
          () => window.__ttWhiteSurfaceLogoTrace?.done,
          null,
          { timeout: 4_000 },
        );
        const trace = await page.evaluate(
          () => window.__ttWhiteSurfaceLogoTrace.samples,
        );
        const black = [
          "rgb(43, 42, 41)",
          "rgb(43, 42, 41)",
          "rgb(43, 42, 41)",
          "rgb(43, 42, 41)",
        ];
        const cmyk = [
          "rgb(43, 42, 41)",
          "rgb(255, 237, 0)",
          "rgb(229, 9, 127)",
          "rgb(0, 160, 227)",
        ];
        // Each strip flips from black to CMYK, cyan first, black finishing last at 0.41s (owner 2026-12-13, #1418), then the flip layer is removed. Sample once the
        // animation is attached: a busy runner has a frame where the flip layer is built but the animation is not yet attached (totals 0).
        const flipping = trace.find(
          ({ fills, front, back, totals }) =>
            JSON.stringify(front) === JSON.stringify(black) &&
            JSON.stringify(back) === JSON.stringify(cmyk) &&
            JSON.stringify(fills) === JSON.stringify(cmyk) &&
            totals.every((total) => total > 0),
        );
        const settled = trace.at(-1);
        assert(
          JSON.stringify(flipping?.totals) === JSON.stringify([410, 360, 310, 260]) &&
            settled.front.length === 0 &&
            JSON.stringify(settled.fills) === JSON.stringify(cmyk),
          `Direct white-surface mark did not flip black to CMYK in 0.41s:${JSON.stringify({ flipping, settled })}`,
        );
        assertDiagnostics(diagnostics);
      },
    );
  }

  await runPageCase(
    "direct heritage fragment resolves header mark to CMYK",
    { route: "/#tay-nghe", viewport: { width: 1440, height: 900 } },
    async (page) => {
      const diagnostics = monitorPage(page);
      await gotoRoute(page, "/#tay-nghe");
      await page.evaluate(() => {
        document.documentElement.style.overflow = "auto";
        window.location.hash = "tay-nghe";
      });
      await page.waitForFunction(
        () =>
          Math.abs(
            document.querySelector("#tay-nghe")?.getBoundingClientRect().top ||
              Infinity,
          ) < window.innerHeight,
        null,
        { timeout: 4_000 },
      );
      await page.waitForTimeout(1_100);
      const state = await page.evaluate(() => {
        const header = document.querySelector("[data-site-header]");
        return {
          className: header?.className || "",
          fills: [
            ...header?.querySelectorAll(".brand-lockup__mark path") || [],
          ].map((path) => getComputedStyle(path).fill),
        };
      });
      const cmyk = [
        "rgb(43, 42, 41)",
        "rgb(255, 237, 0)",
        "rgb(229, 9, 127)",
        "rgb(0, 160, 227)",
      ];
      assert(
        state.className.includes("is-brand-color") &&
          !state.className.includes("is-brand-inverse") &&
          JSON.stringify(state.fills) === JSON.stringify(cmyk),
        `Direct #tay-nghe header mark must be CMYK on its white surface: ${JSON.stringify(state)}`,
      );
      assertDiagnostics(diagnostics);
    },
  );

  await runPageCase(
    "hamburger brand enters with CMYK mark from first visible frame",
    { route: "/", viewport: { width: 1440, height: 900 } },
    async (page) => {
      const diagnostics = monitorPage(page);
      await gotoRoute(page, "/");
      await waitForBrandFonts(page);
      const before = await page.evaluate(() => {
        const readTiming = (path) => ({ fill: getComputedStyle(path).fill });
        const menuPaths = [
          ...document.querySelectorAll(
            "#site-menu .menu-brand .brand-lockup__mark path",
          ),
        ];
        const headerPaths = [
          ...document.querySelectorAll(
            "#header-logo .brand-lockup__mark path",
          ),
        ];
        return {
          header: headerPaths.map(readTiming),
          menu: menuPaths.map(readTiming),
        };
      });
      assert(
        JSON.stringify(before.menu.map(({ fill }) => fill)) ===
          JSON.stringify([
            "rgb(43, 42, 41)",
            "rgb(255, 237, 0)",
            "rgb(229, 9, 127)",
            "rgb(0, 160, 227)",
          ]) &&
          before.header.length === 4,
        "Closed hamburger mark or header sequence does not preserve its CMYK/1s color contract: " +
          JSON.stringify(before),
      );
      await page.locator("[data-menu-open]").click();
      await page.waitForFunction(() => {
        const brand = document.querySelector("#site-menu .menu-brand");
        return (
          document.querySelector("#site-menu")?.open &&
          Number.parseFloat(getComputedStyle(brand).opacity) > 0.001
        );
      });
      const firstVisible = await page.evaluate(() => {
        const brand = document.querySelector("#site-menu .menu-brand");
        const matrix = new DOMMatrixReadOnly(getComputedStyle(brand).transform);
        return {
          opacity: Number.parseFloat(getComputedStyle(brand).opacity),
          translateY: matrix.m42,
          menuFills: [
            ...document.querySelectorAll(
              "#site-menu .menu-brand .brand-lockup__mark path",
            ),
          ].map((path) => getComputedStyle(path).fill),
          headerFills: [
            ...document.querySelectorAll(
              "#header-logo .brand-lockup__mark path",
            ),
          ].map((path) => getComputedStyle(path).fill),
        };
      });
      assert(
        firstVisible.opacity > 0.001 &&
          firstVisible.translateY >= -140.5 &&
          firstVisible.translateY <= 0.5 &&
          JSON.stringify(firstVisible.menuFills) ===
            JSON.stringify([
              "rgb(43, 42, 41)",
              "rgb(255, 237, 0)",
              "rgb(229, 9, 127)",
              "rgb(0, 160, 227)",
            ]) &&
          JSON.stringify(firstVisible.headerFills) ===
            JSON.stringify(before.header.map(({ fill }) => fill)),
        "Hamburger first visible frame must be CMYK while preserving its -140px to 0px entrance and header color: " +
          JSON.stringify({ before, firstVisible }),
      );
      await page.waitForTimeout(700);
      const after = await page.evaluate(() => ({
        fills: [
          ...document.querySelectorAll(
            "#site-menu .menu-brand .brand-lockup__mark path",
          ),
        ].map((path) => getComputedStyle(path).fill),
      }));
      assert(
        JSON.stringify(after.fills) ===
          JSON.stringify([
            "rgb(43, 42, 41)",
            "rgb(255, 237, 0)",
            "rgb(229, 9, 127)",
            "rgb(0, 160, 227)",
          ]),
        "Hamburger mark changed after first visible CMYK frame: " +
          JSON.stringify(after),
      );

      await closeMenu(page);
      await page.locator("[data-menu-open]").click();
      await page.waitForFunction(() => {
        const brand = document.querySelector("#site-menu .menu-brand");
        return (
          document.querySelector("#site-menu")?.open &&
          Number.parseFloat(getComputedStyle(brand).opacity) > 0.001
        );
      });
      const reopened = await page.evaluate(() => [
        ...document.querySelectorAll(
          "#site-menu .menu-brand .brand-lockup__mark path",
        ),
      ].map((path) => getComputedStyle(path).fill));
      assert(
        JSON.stringify(reopened) ===
          JSON.stringify([
            "rgb(43, 42, 41)",
            "rgb(255, 237, 0)",
            "rgb(229, 9, 127)",
            "rgb(0, 160, 227)",
          ]),
        "Reopened hamburger mark flashed monochrome before its first visible frame: " +
          JSON.stringify(reopened),
      );
      await closeMenu(page);
      const readHeaderFills = () =>
        page.locator("#header-logo").evaluate((logo) => [
          ...logo.querySelectorAll(".brand-lockup__mark path"),
        ].map((path) => getComputedStyle(path).fill));
      const expandedFills = await readHeaderFills();
      await page.mouse.move(720, 820);
      await wheelUntilCollapsed(page);
      await page.waitForFunction(() =>
        document
          .querySelector("[data-site-header]")
          ?.classList.contains("is-collapsed"),
      );
      await page.waitForTimeout(1_100);
      const stickyFills = await readHeaderFills();
      await page.keyboard.press("Home");
      await page.waitForFunction(() =>
        !document
          .querySelector("[data-site-header]")
          ?.classList.contains("is-collapsed"),
      );
      await page.waitForTimeout(1_100);
      const returnedFills = await readHeaderFills();
      assert(
        expandedFills.every((fill) => fill === "rgb(255, 255, 255)") &&
          JSON.stringify(stickyFills) ===
            JSON.stringify([
              "rgb(43, 42, 41)",
              "rgb(255, 237, 0)",
              "rgb(229, 9, 127)",
              "rgb(0, 160, 227)",
            ]) &&
          returnedFills.every((fill) => fill === "rgb(255, 255, 255)"),
        "Header mark did not complete both monochrome-to-CMYK directions: " +
          JSON.stringify({ expandedFills, stickyFills, returnedFills }),
      );
      assertDiagnostics(diagnostics);
    },
  );

  await runPageCase(
    "reduced-motion hamburger mark starts CMYK",
    {
      route: "/",
      viewport: { width: 390, height: 844 },
      reducedMotion: "reduce",
    },
    async (page) => {
      const diagnostics = monitorPage(page);
      await gotoRoute(page, "/");
      await openMenu(page);
      const reduced = await page.evaluate(() => {
        const brand = document.querySelector("#site-menu .menu-brand");
        const matrix = new DOMMatrixReadOnly(getComputedStyle(brand).transform);
        return {
          opacity: Number.parseFloat(getComputedStyle(brand).opacity),
          translateY: matrix.m42,
          fills: [
            ...document.querySelectorAll(
              "#site-menu .menu-brand .brand-lockup__mark path",
            ),
          ].map((path) => getComputedStyle(path).fill),
        };
      });
      assert(
        reduced.opacity >= 0.999 &&
          Math.abs(reduced.translateY) <= 0.5 &&
          JSON.stringify(reduced.fills) ===
            JSON.stringify([
              "rgb(43, 42, 41)",
              "rgb(255, 237, 0)",
              "rgb(229, 9, 127)",
              "rgb(0, 160, 227)",
            ]),
        "Reduced-motion hamburger mark must be visible at its CMYK endpoint: " +
          JSON.stringify(reduced),
      );
      assertDiagnostics(diagnostics);
    },
  );

  await runPageCase(
    "white-to-white soft route preserves CMYK mark",
    { route: "/", viewport: { width: 390, height: 844 } },
    async (page) => {
      const diagnostics = monitorPage(page);
      const cmyk = [
        "rgb(43, 42, 41)",
        "rgb(255, 237, 0)",
        "rgb(229, 9, 127)",
        "rgb(0, 160, 227)",
      ];
      const black = cmyk.map(() => "rgb(43, 42, 41)");
      await gotoRoute(page, "/");
      await page.locator("#tay-nghe").scrollIntoViewIfNeeded();
      await page.waitForFunction(
        () =>
          document
            .querySelector("[data-site-header]")
            ?.classList.contains("is-brand-color"),
        null,
        { timeout: 4_000 },
      );
      await page.waitForTimeout(1_100);
      const before = await page.evaluate(() =>
        [...document.querySelectorAll("#header-logo .brand-lockup__mark path")].map(
          (path) => getComputedStyle(path).fill,
        ),
      );
      assert(
        JSON.stringify(before) === JSON.stringify(cmyk),
        `White section did not settle to CMYK before soft route: ${JSON.stringify(before)}`,
      );
      await page.evaluate(() => {
        const trace = { running: true, samples: [] };
        window.__ttWhiteToWhiteTrace = trace;
        const sample = () => {
          if (!trace.running) return;
          trace.samples.push(
            [...document.querySelectorAll("#header-logo .brand-lockup__mark path")].map(
              (path) => getComputedStyle(path).fill,
            ),
            // The old face of the flip layer is also the color displayed while the mark flips.
            [
              ...document.querySelectorAll(
                "#header-logo .brand-lockup__mark-flip > span > span:first-child",
              ),
            ].map((face) => face.dataset.fill),
          );
          requestAnimationFrame(sample);
        };
        sample();
      });
      const link = await findRouteLink(
        page,
        "[data-site-header]",
        "/advertising-products/",
      );
      await Promise.all([
        waitForPath(page, "/advertising-products/"),
        link.evaluate((node) => node.click()),
      ]);
      await page.waitForTimeout(1_100);
      const after = await page.evaluate(() => {
        const trace = window.__ttWhiteToWhiteTrace;
        if (trace) trace.running = false;
        return {
          fills: [
            ...document.querySelectorAll(
              "#header-logo .brand-lockup__mark path",
            ),
          ].map((path) => getComputedStyle(path).fill),
          samples: trace?.samples || [],
        };
      });
      assert(
        JSON.stringify(after.fills) === JSON.stringify(cmyk) &&
          !after.samples.some(
            (fills) => JSON.stringify(fills) === JSON.stringify(black),
          ),
        `White-to-white soft route reset the mark: ${JSON.stringify(after)}`,
      );
      assertDiagnostics(diagnostics);
    },
  );

  await runPageCase(
    "hamburger close preserves visible CMYK until hidden",
    { route: "/", viewport: { width: 1440, height: 900 } },
    async (page) => {
      const diagnostics = monitorPage(page);
      const cmyk = [
        "rgb(43, 42, 41)",
        "rgb(255, 237, 0)",
        "rgb(229, 9, 127)",
        "rgb(0, 160, 227)",
      ];
      await gotoRoute(page, "/");
      await openMenu(page);
      const before = await page.evaluate(() => [
        ...document.querySelectorAll(
          "#site-menu .menu-brand .brand-lockup__mark path",
        ),
      ].map((path) => getComputedStyle(path).fill));
      assert(
        JSON.stringify(before) === JSON.stringify(cmyk),
        `Hamburger did not settle to CMYK before close: ${JSON.stringify(before)}`,
      );
      await page.locator("[data-menu-close]").click();
      await page.waitForTimeout(120);
      const during = await page.evaluate(() => ({
        open: document.querySelector("#site-menu")?.open,
        fills: [
          ...document.querySelectorAll(
            "#site-menu .menu-brand .brand-lockup__mark path",
          ),
        ].map((path) => getComputedStyle(path).fill),
      }));
      assert(
        during.open && JSON.stringify(during.fills) === JSON.stringify(cmyk),
        `Hamburger close changed visible mark color: ${JSON.stringify(during)}`,
      );
      await waitForMenuState(page, false);
      const after = await page.evaluate(() => [
        ...document.querySelectorAll(
          "#site-menu .menu-brand .brand-lockup__mark path",
        ),
      ].map((path) => getComputedStyle(path).fill));
      assert(
        JSON.stringify(after) === JSON.stringify(cmyk),
        `Hamburger mark changed after dialog hidden: ${JSON.stringify(after)}`,
      );
      assertDiagnostics(diagnostics);
    },
  );

  await runPageCase(
    "direct dark load paints white mark without color motion",
    { route: "/", viewport: { width: 1440, height: 900 } },
    async (page) => {
      const diagnostics = monitorPage(page);
      await page.addInitScript(() => {
        window.__ttDirectDarkFillTransitions = 0;
        document.addEventListener("transitionrun", (event) => {
          if (
            event.propertyName === "fill" &&
            event.target?.matches?.("#header-logo .brand-lockup__mark path")
          ) {
            window.__ttDirectDarkFillTransitions += 1;
          }
        });
      });
      const response = await page.goto(pageUrl("/"), {
        waitUntil: "domcontentloaded",
        timeout: 20_000,
      });
      assert(response && response.status() < 400, "Direct dark route load failed");
      await page.evaluate(
        () => new Promise((resolve) => requestAnimationFrame(resolve)),
      );
      const state = await page.evaluate(() => ({
        classes: document.querySelector("[data-site-header]")?.className || "",
        transitions: window.__ttDirectDarkFillTransitions,
        rising: document.querySelectorAll(".brand-lockup__mark-flip").length,
        fills: [
          ...document.querySelectorAll("#header-logo .brand-lockup__mark path"),
        ].map((path) => getComputedStyle(path).fill),
      }));
      assert(
        state.fills.length === 4 &&
          state.fills.every((fill) => fill === "rgb(255, 255, 255)") &&
          !state.classes.includes("is-brand-color") &&
          state.transitions === 0 &&
          state.rising === 0,
        `Direct dark load did not paint white immediately: ${JSON.stringify(state)}`,
      );
      assertDiagnostics(diagnostics);
    },
  );

  await runPageCase(
    "history white surfaces preserve CMYK without black replay",
    { route: "/", viewport: { width: 390, height: 844 } },
    async (page) => {
      const diagnostics = monitorPage(page);
      const cmyk = [
        "rgb(43, 42, 41)",
        "rgb(255, 237, 0)",
        "rgb(229, 9, 127)",
        "rgb(0, 160, 227)",
      ];
      await page.addInitScript(() => {
        const key = "tt-brand-history-saw-black";
        const sample = () => {
          const fills = [
            ...document.querySelectorAll(
              "#header-logo .brand-lockup__mark path",
            ),
          ].map((path) => getComputedStyle(path).fill);
          const underlay = [
            ...document.querySelectorAll(
              "#header-logo .brand-lockup__mark-flip > span > span:first-child",
            ),
          ].map((face) => face.dataset.fill);
          if (
            [fills, underlay].some(
              (layer) =>
                layer.length === 4 &&
                layer.every((fill) => fill === "rgb(43, 42, 41)"),
            )
          ) {
            sessionStorage.setItem(key, "1");
          }
          requestAnimationFrame(sample);
        };
        requestAnimationFrame(sample);
      });
      const readState = () =>
        page.evaluate(() => ({
          path: window.location.pathname,
          fills: [
            ...document.querySelectorAll("#header-logo .brand-lockup__mark path"),
          ].map((path) => getComputedStyle(path).fill),
          sawBlack: sessionStorage.getItem("tt-brand-history-saw-black") === "1",
        }));
      await gotoRoute(page, "/");
      await page.locator("#tay-nghe").scrollIntoViewIfNeeded();
      await page.waitForFunction(
        (expected) => {
          const fills = [
            ...document.querySelectorAll(
              "#header-logo .brand-lockup__mark path",
            ),
          ].map((path) => getComputedStyle(path).fill);
          // Wait for the CMYK layer flip to finish so the scroll position is stable before leaving the page.
          return (
            JSON.stringify(fills) === JSON.stringify(expected) &&
            !document.querySelector(".brand-lockup__mark-flip")
          );
        },
        cmyk,
        { timeout: 4_000 },
      );
      const advertising = "/advertising-products/";
      await page.evaluate(() =>
        sessionStorage.removeItem("tt-brand-history-saw-black"),
      );
      const link = await findRouteLink(page, "[data-site-header]", advertising);
      await Promise.all([
        waitForPath(page, advertising),
        link.evaluate((node) => node.click()),
      ]);
      await page.waitForTimeout(1_100);
      const onAdvertising = await readState();
      assert(
        JSON.stringify(onAdvertising.fills) === JSON.stringify(cmyk),
        `Advertising history entry did not settle to CMYK: ${JSON.stringify(onAdvertising)}`,
      );
      await page.evaluate(() =>
        sessionStorage.removeItem("tt-brand-history-saw-black"),
      );
      await traverseHistory(page, "back", "/");
      await page.waitForTimeout(1_100);
      const back = await readState();
      assert(
        JSON.stringify(back.fills) === JSON.stringify(cmyk) && !back.sawBlack,
        `Back navigation replayed black on a white surface: ${JSON.stringify(back)}`,
      );
      await page.evaluate(() =>
        sessionStorage.removeItem("tt-brand-history-saw-black"),
      );
      await traverseHistory(page, "forward", advertising);
      await page.waitForTimeout(1_100);
      const forward = await readState();
      assert(
        JSON.stringify(forward.fills) === JSON.stringify(cmyk) &&
          !forward.sawBlack,
        `Forward navigation replayed black on a white surface: ${JSON.stringify(forward)}`,
      );
      assertDiagnostics(diagnostics);
    },
  );
}

async function runBrandHeaderBboxMatrixChecks() {
  // Logo px, class and scale-motion lines are owner baselines (soft gate only); runtime errors, sideways overflow, a logo
  // that overlaps the menu button and a missing logo are hard.
  const { SOFT } = await import("./harness.mjs");
  for (const locale of ["vi", "en"]) {
    await runPageCase(
      `brand header narrow controls ${locale} 320px`,
      { route: `${locale === "en" ? "/en" : ""}/`, viewport: { width: 320, height: 844 } },
      async (page) => {
        const diagnostics = monitorPage(page);
        await gotoRoute(page, `${locale === "en" ? "/en" : ""}/`);
        await waitForBrandFonts(page);
        await page.waitForFunction(
          () => {
            const transform = getComputedStyle(document.querySelector("#header-logo")).transform;
            if (transform === "none") return true;
            const matrix = new DOMMatrixReadOnly(transform);
            return Math.abs(matrix.a - 1) <= 0.0005 && Math.abs(matrix.d - 1) <= 0.0005 &&
              Math.abs(matrix.e) <= 0.05 && Math.abs(matrix.f) <= 0.05;
          },
          null,
          { timeout: 6_000 },
        );
        const geometry = await page.evaluate(() => {
          const logo = document.querySelector("#header-logo").getBoundingClientRect();
          const button = document.querySelector("#header-menu-toggle").getBoundingClientRect();
          const icon = document.querySelector("#header-toggle-svg").getBoundingClientRect();
          return {
            logoHeight: logo.height,
            iconClearance: icon.left - logo.right,
            hitboxClearance: button.left - logo.right,
            overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          };
        });
        if (SOFT) assert(
          Math.abs(geometry.logoHeight - 57.59375) <= 0.05 &&
            geometry.iconClearance >= 24 && geometry.hitboxClearance >= 0 &&
            geometry.overflow <= 1,
          `The 320px logo must preserve its height and clear the menu: ${JSON.stringify(geometry)}`,
        );
        assert(
          geometry.iconClearance > 0 && geometry.hitboxClearance >= 0 && geometry.overflow <= 1,
          `The 320px logo overlaps the menu button or the page scrolls sideways: ${JSON.stringify(geometry)}`,
        );
        assertDiagnostics(diagnostics);
      },
    );
  }
  for (const matrixCase of BRAND_HEADER_BBOX_MATRIX) {
    const viewport = { width: matrixCase.width, height: 900 };
    await runPageCase(
      "brand header bbox " + matrixCase.label,
      { route: "/", viewport },
      async (page) => {
        const diagnostics = monitorPage(page);
        await gotoRoute(page, "/");
        await waitForBrandFonts(page);
        await page.waitForFunction(
          () => {
            const logo = document.querySelector("#header-logo");
            if (!logo) return false;
            const transform = getComputedStyle(logo).transform;
            if (transform === "none") return true;
            const matrix = new DOMMatrixReadOnly(transform);
            return (
              Math.abs(matrix.a - 1) <= 0.0005 &&
              Math.abs(matrix.d - 1) <= 0.0005 &&
              Math.abs(matrix.b) <= 0.0005 &&
              Math.abs(matrix.c) <= 0.0005
            );
          },
          null,
          { timeout: 6_000 },
        );
        if (matrixCase.sticky) {
          await page.mouse.move(viewport.width / 2, viewport.height - 80);
          await wheelUntilCollapsed(page);
          await page.waitForFunction(
            () =>
              document
                .querySelector("[data-site-header]")
                ?.classList.contains("is-collapsed"),
            null,
            { timeout: 6_000 },
          );
          await page.waitForFunction(
            () => {
              const transform = getComputedStyle(
                document.querySelector("#header-logo"),
              ).transform;
              if (transform === "none") return true;
              const matrix = new DOMMatrixReadOnly(transform);
              return (
                Math.abs(matrix.a - 1) <= 0.0005 &&
                Math.abs(matrix.d - 1) <= 0.0005 &&
                Math.abs(matrix.e) <= 0.05 &&
                Math.abs(matrix.f) <= 0.05
              );
            },
            null,
            { timeout: 6_000 },
          );
        }
        const state = await page.evaluate(() => {
          const header = document.querySelector("[data-site-header]");
          const lockup = header?.querySelector(".brand-lockup");
          const rect = lockup?.getBoundingClientRect();
          const trueElements = [
            lockup?.querySelector(".brand-lockup__mark"),
            lockup?.querySelector(".brand-lockup__title"),
            lockup?.querySelector(".brand-lockup__subtitle"),
          ].filter((element) => element instanceof SVGGraphicsElement);
          const trueRects = trueElements.map((element) =>
            element.getBoundingClientRect(),
          );
          const trueTop = Math.min(...trueRects.map((value) => value.top));
          const trueRight = Math.max(...trueRects.map((value) => value.right));
          const trueBottom = Math.max(...trueRects.map((value) => value.bottom));
          const trueLeft = Math.min(...trueRects.map((value) => value.left));
          return {
            classes: header?.className || "",
            lockup: rect
              ? {
                  left: rect.left,
                  right: rect.right,
                  top: rect.top,
                  bottom: rect.bottom,
                  width: rect.width,
                  height: rect.height,
                }
              : null,
            trueBox: {
              left: trueLeft,
              right: trueRight,
              top: trueTop,
              bottom: trueBottom,
              width: trueRight - trueLeft,
              height: trueBottom - trueTop,
            },
          };
        });
        const expected = expectedBrandHeaderHeight(
          matrixCase.width,
          matrixCase.sticky,
        );
        const expectedCollapsed = Boolean(matrixCase.sticky);
        if (SOFT) assert(
          (expectedCollapsed ===
            state.classes.includes("is-collapsed")) &&
            state.lockup &&
            Math.abs(state.lockup.height - expected) <= 0.05 &&
            Math.abs(state.trueBox.height - expected) <= 0.05,
          `${matrixCase.label} must expose ${expected}px header logo bbox: ` +
            JSON.stringify({ expected, state }),
        );
        assert(state.lockup?.height > 0 && state.trueBox.height > 0, `${matrixCase.label}: header logo not drawn: ${JSON.stringify(state)}`);
        assertDiagnostics(diagnostics);
      },
    );
  }

  for (const scaleWidth of [1440, 390]) {
  await runPageCase(
    `brand header whole-lockup scale motion ${scaleWidth}px`,
    { route: "/", viewport: { width: scaleWidth, height: 900 } },
    async (page) => {
      const diagnostics = monitorPage(page);
      await gotoRoute(page, "/");
      await waitForBrandFonts(page);
      await page.waitForFunction(
        () => {
          const logo = document.querySelector("#header-logo");
          if (!(logo instanceof Element)) return false;
          const transform = getComputedStyle(logo).transform;
          if (transform === "none") return true;
          const matrix = new DOMMatrixReadOnly(transform);
          return (
            Math.abs(matrix.a - 1) <= 0.0005 &&
            Math.abs(matrix.d - 1) <= 0.0005 &&
            Math.abs(matrix.e) <= 0.05 &&
            Math.abs(matrix.f) <= 0.05
          );
        },
        null,
        { timeout: 6_000 },
      );

      const armProbe = () =>
        page.evaluate(() => {
          const logo = document.querySelector("#header-logo");
          if (!(logo instanceof HTMLElement)) {
            throw new Error("Header logo is unavailable");
          }
          const probe = {
            done: false,
            samples: Array(),
          };
          Reflect.set(window, "__brandScaleProbe", probe);
          const startedAt = performance.now();
          const sample = () => {
            const rect = logo.getBoundingClientRect();
            const transform = getComputedStyle(logo).transform;
            const matrix =
              transform === "none"
                ? new DOMMatrixReadOnly()
                : new DOMMatrixReadOnly(transform);
            const elapsed = performance.now() - startedAt;
            probe.samples.push({
              elapsed,
              height: rect.height,
              scaleX: matrix.a,
              scaleY: matrix.d,
            });
            // Locomotive needs a few wheel notches to pass 100px and collapse, a busy runner lags further: the window covers both the wheel notches and the tween.
            if (elapsed < 2_000) requestAnimationFrame(sample);
            else probe.done = true;
          };
          requestAnimationFrame(sample);
        });

      const readProbe = () =>
        page.evaluate(() => {
          const logo = document.querySelector("#header-logo");
          if (!(logo instanceof Element)) {
            throw new Error("Header logo is unavailable");
          }
          return {
            ...Reflect.get(window, "__brandScaleProbe"),
            finalTransform: getComputedStyle(logo).transform,
          };
        });

      await page.mouse.move(scaleWidth / 2, 820);
      await armProbe();
      await wheelUntilCollapsed(page);
      await page.waitForFunction(() =>
        document
          .querySelector("[data-site-header]")
          ?.classList.contains("is-collapsed"),
      );
      await page.waitForFunction(
        () => Reflect.get(window, "__brandScaleProbe")?.done === true,
      );
      const collapse = await readProbe();

      await armProbe();
      await wheelUntilCollapsed(page, false);
      await page.waitForFunction(
        () =>
          !document
            .querySelector("[data-site-header]")
            ?.classList.contains("is-collapsed"),
      );
      await page.waitForFunction(
        () => Reflect.get(window, "__brandScaleProbe")?.done === true,
      );
      const expand = await readProbe();

      const hasIntermediateHeight = (samples, min, max) =>
        samples.some(
          ({ height }) => height > min + 0.5 && height < max - 0.5,
        );
      const finalHeight = (samples) => samples.at(-1)?.height;
      if (SOFT) assert(
        hasIntermediateHeight(collapse.samples, 49.641, expectedBrandHeaderHeight(scaleWidth)) &&
          hasIntermediateHeight(expand.samples, 49.641, expectedBrandHeaderHeight(scaleWidth)) &&
          collapse.samples.some(({ scaleX }) => Math.abs(scaleX - 1) > 0.01) &&
          expand.samples.some(({ scaleX }) => Math.abs(scaleX - 1) > 0.01) &&
          Math.abs(finalHeight(collapse.samples) - 49.641) <= 0.1 &&
          Math.abs(finalHeight(expand.samples) - expectedBrandHeaderHeight(scaleWidth)) <= 0.1 &&
          collapse.finalTransform === "none" &&
          expand.finalTransform === "none",
        "Header lockup must scale continuously between expanded and sticky endpoints: " +
          JSON.stringify({ collapse, expand }),
      );
      assertDiagnostics(diagnostics);
    },
  );
  }

  for (const testCase of [
    {
      name: "brand header scale settles mobile changed-size state",
      viewport: { width: 767, height: 900 },
      reducedMotion: "no-preference",
    },
    {
      name: "brand header scale respects reduced motion",
      viewport: { width: 1440, height: 900 },
      reducedMotion: "reduce",
    },
  ]) {
    await runPageCase(
      testCase.name,
      {
        route: "/",
        viewport: testCase.viewport,
        reducedMotion: testCase.reducedMotion,
      },
      async (page) => {
        const diagnostics = monitorPage(page);
        await gotoRoute(page, "/");
        await waitForBrandFonts(page);
        await page.waitForFunction(
          () => {
            const logo = document.querySelector("#header-logo");
            if (!(logo instanceof Element)) return false;
            const transform = getComputedStyle(logo).transform;
            if (transform === "none") return true;
            const matrix = new DOMMatrixReadOnly(transform);
            return (
              Math.abs(matrix.a - 1) <= 0.0005 &&
              Math.abs(matrix.d - 1) <= 0.0005 &&
              Math.abs(matrix.e) <= 0.05 &&
              Math.abs(matrix.f) <= 0.05
            );
          },
          null,
          { timeout: 6_000 },
        );
        await page.mouse.move(
          testCase.viewport.width / 2,
          testCase.viewport.height - 80,
        );
        await wheelUntilCollapsed(page);
        await page.waitForFunction(() =>
          document
            .querySelector("[data-site-header]")
            ?.classList.contains("is-collapsed"),
        );
        await page.waitForFunction(
          (soft) => {
            const logo = document.querySelector("#header-logo");
            const lockup = logo?.querySelector(".brand-lockup");
            const transform = logo ? getComputedStyle(logo).transform : "";
            const matrix =
              transform === "none"
                ? new DOMMatrixReadOnly()
                : new DOMMatrixReadOnly(transform);
            return (
              logo &&
              lockup &&
              Math.abs(matrix.a - 1) <= 0.0005 &&
              Math.abs(matrix.d - 1) <= 0.0005 &&
              Math.abs(matrix.e) <= 0.05 &&
              Math.abs(matrix.f) <= 0.05 &&
              (!soft || Math.abs(lockup.getBoundingClientRect().height - 49.641) <= 0.1)
            );
          },
          SOFT,
          { timeout: 6_000 },
        );
        const state = await page.evaluate(() => {
          const transform = getComputedStyle(
            document.querySelector("#header-logo"),
          ).transform;
          const matrix =
            transform === "none"
              ? new DOMMatrixReadOnly()
              : new DOMMatrixReadOnly(transform);
          return {
            transform,
            scaleX: matrix.a,
            scaleY: matrix.d,
            height: document
              .querySelector("#header-logo .brand-lockup")
              .getBoundingClientRect().height,
          };
        });
        if (SOFT) assert(
          Math.abs(state.scaleX - 1) <= 0.0005 &&
            Math.abs(state.scaleY - 1) <= 0.0005 &&
            Math.abs(state.height - 49.641) <= 0.1,
          testCase.name + " must settle without spatial transform: " +
            JSON.stringify(state),
        );
        assertDiagnostics(diagnostics);
      },
    );
  }
}

async function readFooterRuntimeState(page) {
  return page.evaluate(([FOOTER_SOCIALS, headOfficeAddress]) => {
    const footer = document.querySelector("footer");
    const candidates = [footer, ...footer.querySelectorAll("*")];
    const fullWidthLines = [];
    candidates.forEach((element) => {
      const rect = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      if (
        Number.parseFloat(style.borderTopWidth) >= 1 &&
        rect.width >= innerWidth - 2
      ) {
        fullWidthLines.push({
          type: "border-top",
          left: rect.left,
          right: rect.right,
          width: rect.width,
        });
      }
      if (
        Number.parseFloat(style.borderBottomWidth) >= 1 &&
        rect.width >= innerWidth - 2
      ) {
        fullWidthLines.push({
          type: "border-bottom",
          left: rect.left,
          right: rect.right,
          width: rect.width,
        });
      }
      ["::before", "::after"].forEach((pseudo) => {
        const pseudoStyle = getComputedStyle(element, pseudo);
        const pseudoWidth = Number.parseFloat(pseudoStyle.width);
        if (
          pseudoStyle.content !== "none" &&
          Number.parseFloat(pseudoStyle.height) <= 2 &&
          Number.isFinite(pseudoWidth) &&
          pseudoWidth >= innerWidth - 2
        ) {
          fullWidthLines.push({
            type: pseudo,
            left: rect.left,
            right: rect.left + pseudoWidth,
            width: pseudoWidth,
          });
        }
      });
    });
    return {
      spacing: footer
        ? {
            marginTop: Number.parseFloat(getComputedStyle(footer).marginTop),
            paddingBottom: Number.parseFloat(
              getComputedStyle(footer).paddingBottom,
            ),
          }
        : null,
      address: footer?.textContent?.includes(headOfficeAddress),
      social: FOOTER_SOCIALS.map((name) => {
        const item = footer?.querySelector('[data-footer-social="' + name + '"]');
        const svg = item?.querySelector("svg");
        const svgRect = svg?.getBoundingClientRect();
        return {
          name,
          tag: item?.tagName || null,
          ariaDisabled: item?.getAttribute("aria-disabled"),
          href: item?.getAttribute("href"),
          tabIndex: item?.tabIndex,
          label: item?.getAttribute("aria-label"),
          svg: svg?.outerHTML || null,
          viewBox: svg?.getAttribute("viewBox") || null,
          width: svgRect?.width || 0,
          height: svgRect?.height || 0,
          hasStroke: Boolean(svg?.querySelector("[stroke]")),
        };
      }),
      fullWidthLines,
      overflow: document.documentElement.scrollWidth - innerWidth,
    };
  }, [FOOTER_SOCIALS, HEAD_OFFICE_ADDRESS]);
}

async function runFooterRuntimeChecks() {
  const { SOFT } = await import("./harness.mjs");
  for (const route of ROUTES) {
    for (const viewport of [
      { width: 390, height: 844 },
      { width: 1440, height: 900 },
    ]) {
      await runPageCase(
        "canonical footer " + routeSlug(route) + " " + viewport.width,
        { route, viewport },
        async (page) => {
          const diagnostics = monitorPage(page);
          await gotoRoute(page, route);
          await page.evaluate(() => {
            document.documentElement.style.scrollBehavior = "auto";
            window.scrollTo(0, document.documentElement.scrollHeight);
          });
          await page.waitForTimeout(350);
          const state = await readFooterRuntimeState(page);
          // Value matches footer-consistency.e2e.mjs; Advertising browse drops the gap because the skeleton batch fills that space.
          const expectedTopGap = route.endsWith("/advertising-products/") ? 0 : viewport.width <= 750 ? 48 : 64;
          assert(
            state.address &&
              state.social.every(
                (item) =>
                  item.tag &&
                  (SOCIAL_HREFS[item.name]
                    ? item.ariaDisabled === null && item.href === SOCIAL_HREFS[item.name] && item.tabIndex >= 0
                    : item.ariaDisabled === "true" && item.href === null && item.tabIndex < 0) &&
                  item.label &&
                  item.svg,
              ) &&
              state.overflow <= 1,
            "Footer runtime contract failed on " +
              route +
              " at " +
              viewport.width +
              ": " +
              JSON.stringify(state),
          );
          if (SOFT) assert(
            state.spacing?.marginTop === expectedTopGap &&
              // Desktop vertical padding 3.5vw (1440px: 50.4px), portrait phone 32px; no lane left for the floating CTA.
              Math.abs(state.spacing.paddingBottom - (viewport.width <= 750 ? 32 : 50.4)) <= 0.1 &&
              state.social.every(
                (item) =>
                  item.viewBox === "0 0 24 24" &&
                  // Round icon (owner 2026-12-13): a 38px disc with 6px padding leaves a 26px glyph box.
                  Math.abs(item.width - 26) <= 0.1 &&
                  Math.abs(item.height - 26) <= 0.1 &&
                  !item.hasStroke,
              ) &&
              state.fullWidthLines.some(
                (line) =>
                  line.left <= 1 && line.right >= viewport.width - 1,
              ),
            "Footer visual baseline drifted on " +
              route +
              " at " +
              viewport.width +
              ": " +
              JSON.stringify(state),
          );
          assertDiagnostics(diagnostics);
        },
      );
    }
  }
}

async function readHeritageResponsiveState(page) {
  return page.evaluate(() => {
    const section = document.querySelector("#tay-nghe");
    const toRect = (element) => {
      const value = element?.getBoundingClientRect();
      if (!value) return null;
      return {
        top: value.top,
        right: value.right,
        bottom: value.bottom,
        left: value.left,
        width: value.width,
        height: value.height,
      };
    };
    const union = (rects) => {
      const values = rects.filter(Boolean);
      if (!values.length) return null;
      const top = Math.min(...values.map((value) => value.top));
      const right = Math.max(...values.map((value) => value.right));
      const bottom = Math.max(...values.map((value) => value.bottom));
      const left = Math.min(...values.map((value) => value.left));
      return { top, right, bottom, left, width: right - left, height: bottom - top };
    };
    const parseInsetClip = (clipPath, maskRect) => {
      const match = clipPath.match(/^inset\(([^)]+)\)$/);
      if (!match || !maskRect) return null;
      const values = match[1]
        .trim()
        .split(/\s+/)
        .map((value) => Number.parseFloat(value))
        .filter((value) => Number.isFinite(value));
      if (!values.length || values.length > 4) return null;
      const top = values[0];
      const right = values[1] ?? top;
      const bottom = values[2] ?? top;
      const left = values[3] ?? right;
      return {
        top: maskRect.top + top,
        right: maskRect.right - right,
        bottom: maskRect.bottom - bottom,
        left: maskRect.left + left,
      };
    };
    const rangeRect = (element) => {
      if (!element) return null;
      const range = document.createRange();
      range.selectNodeContents(element);
      return toRect(range);
    };
    const rows = [...(section?.querySelectorAll(".heritage-row") || [])];
    const masks = [...(section?.querySelectorAll(".heritage-text") || [])];
    return {
      innerWidth,
      scrollY: window.scrollY,
      section: toRect(section),
      edgeRows: rows
        .filter((row) =>
          row.matches(".heritage-row--start, .heritage-row--end"),
        )
        .map((row) => {
          const lineRects = [...row.querySelectorAll(".heritage-line")].map(
            rangeRect,
          );
          const imageRects = [...row.querySelectorAll(".heritage-image")].map(
            toRect,
          );
          return {
            className: row.className,
            text: row.textContent.trim(),
            rowRect: toRect(row),
            trueRect: union([...lineRects, ...imageRects]),
          };
        }),
      masks: masks.map((mask) => {
        const line = mask.querySelector(".heritage-line");
        const maskRect = toRect(mask);
        const style = getComputedStyle(mask);
        const lineStyle = line ? getComputedStyle(line) : null;
        const fontSize = Number.parseFloat(lineStyle?.fontSize || "0");
        const lineTransform = lineStyle
          ? new DOMMatrixReadOnly(lineStyle.transform).f
          : NaN;
        return {
          text: mask.textContent.trim(),
          maskRect,
          lineRect: toRect(line),
          glyphRect: rangeRect(line),
          clipRect: parseInsetClip(style.clipPath, maskRect),
          clipPath: style.clipPath,
          overflow: style.overflow,
          fontSize,
          lineTransform,
          inkOverflow: Number.parseFloat(
            style.getPropertyValue("--mask-ink-overflow"),
          ),
          inkOverflowTop: Number.parseFloat(
            style.getPropertyValue("--mask-ink-overflow-top"),
          ),
          inkOverflowBottom: Number.parseFloat(
            style.getPropertyValue("--mask-ink-overflow-bottom"),
          ),
        };
      }),
    };
  });
}

function assertHeritageResponsiveState(state, label) {
  assert(
    state.section &&
      state.section.bottom > 0 &&
      state.section.top < 900 &&
      state.edgeRows.length === 2,
    label + " could not bring #tay-nghe into view: " + JSON.stringify(state),
  );

  const unsafeRows = state.edgeRows.filter(
    ({ trueRect, rowRect }) =>
      !trueRect ||
      !rowRect ||
      trueRect.left < 6 ||
      trueRect.right > state.innerWidth - 6 ||
      rowRect.left < 6 ||
      rowRect.right > state.innerWidth - 6,
  );
  assert(
    unsafeRows.length === 0,
    label +
      " heritage edge row true bbox must keep a 6px safe inset: " +
      JSON.stringify({ innerWidth: state.innerWidth, rows: state.edgeRows }),
  );

  const clippedMasks = state.masks.filter(
    ({ clipRect, glyphRect, lineRect, overflow, clipPath, fontSize, inkOverflow, inkOverflowTop, inkOverflowBottom }) =>
      overflow !== "visible" ||
      !/^inset\(/.test(clipPath) ||
      !clipRect ||
      !glyphRect ||
      !lineRect ||
      !Number.isFinite(fontSize) ||
      fontSize <= 0 ||
      inkOverflow < fontSize * 0.2 ||
      inkOverflowTop < fontSize * 0.2 ||
      inkOverflowBottom < fontSize * 0.2 ||
      glyphRect.top < clipRect.top - 1 ||
      glyphRect.right > clipRect.right + 1 ||
      glyphRect.bottom > clipRect.bottom + 1 ||
      glyphRect.left < clipRect.left - 1 ||
      lineRect.top < clipRect.top - 1 ||
      lineRect.right > clipRect.right + 1 ||
      lineRect.bottom > clipRect.bottom + 1 ||
      lineRect.left < clipRect.left - 1,
  );
  assert(
    state.masks.length === 8 && clippedMasks.length === 0,
    label +
      " heritage text clip-path cuts a glyph or lacks ink clearance: " +
      JSON.stringify({ masks: state.masks, clippedMasks }),
  );
}

async function runHeritageResponsiveClippingChecks() {
  for (const width of [959, 1199, 1440]) {
    await runPageCase(
      "homepage heritage clipping " + width,
      { route: "/", viewport: { width, height: 900 } },
      async (page) => {
        const diagnostics = monitorPage(page);
        await gotoRoute(page, "/");
        await page.locator("#tay-nghe").scrollIntoViewIfNeeded();
        await page.waitForTimeout(2_500);
        const state = await readHeritageResponsiveState(page);
        assertHeritageResponsiveState(state, width + "x900");
        assertDiagnostics(diagnostics);
      },
    );
  }
}

// Bbox, lockup and footer have their own modes (BRAND_HEADER_BBOX, BRAND_LOCKUP, FOOTER); resize with the menu open is in MENU_RESIZE.
async function runBrandShellFocusedChecks() {
  await runResponsiveResizeRegressionChecks();
  assertBrandShellSourceContracts();
  await runHeritageResponsiveClippingChecks();
}

async function runReducedMotionChecks() {
  const cases = [
    ...ROUTES.map((route) => ({ route, viewport: { width: 390, height: 844 } })),
    { route: "/", viewport: { width: 1024, height: 900 } },
  ];
  for (const { route, viewport } of cases) {
    await runPageCase(
      `reduced motion ${routeSlug(route)} ${viewport.width}x${viewport.height}`,
      { route, viewport, reducedMotion: "reduce" },
      async (page) => {
        await smokePage(page, route, viewport);
        const state = await page.evaluate(() => ({
          reduced: matchMedia("(prefers-reduced-motion: reduce)").matches,
          hiddenRevealCount: [...document.querySelectorAll(".reveal")]
            .filter((element) => {
              const style = getComputedStyle(element);
              return style.visibility === "hidden" || Number(style.opacity) === 0;
            }).length,
        }));
        assert(state.reduced, "Browser did not emulate reduced motion");
        assert(
          state.hiddenRevealCount === 0,
          `${state.hiddenRevealCount} reveal elements remained hidden with reduced motion`,
        );
        if (route === "/") {
          const readCloseIcon = () => page.locator(".menu-close__icon").evaluate((icon) => {
            const style = getComputedStyle(icon);
            // A closed dialog is display:none, where the resolved transform is "none"; read the computed one.
            const matrix = icon.computedStyleMap().get("transform").toMatrix();
            return {
              opacity: Number.parseFloat(style.opacity),
              transform: [matrix.a, matrix.b, matrix.c, matrix.d, matrix.e, matrix.f],
            };
          });
          const beforeIcon = await readCloseIcon();
          await openMenu(page);
          const endIcon = await readCloseIcon();
          await closeMenu(page);
          const cleanupIcon = await readCloseIcon();
          const cleanup = await page.evaluate(() => {
            const body = getComputedStyle(document.body);
            return {
              bodyOpen: document.body.classList.contains("menu-open"),
              bodyOverflowX: body.overflowX,
              dialogOpen: document.querySelector("#site-menu")?.open,
              horizontalOverflow:
                document.documentElement.scrollWidth -
                document.documentElement.clientWidth,
              heights: [...document.querySelectorAll(".menu-shutters i")].map(
                (shutter) => shutter.getBoundingClientRect().height,
              ),
            };
          });
          const quarterTurn = (value) =>
            Math.abs(value[0]) <= 0.001 &&
            Math.abs(value[1] - 1) <= 0.001 &&
            Math.abs(value[2] + 1) <= 0.001 &&
            Math.abs(value[3]) <= 0.001;
          const identity = (value) =>
            Math.abs(value[0] - 1) <= 0.001 &&
            Math.abs(value[1]) <= 0.001 &&
            Math.abs(value[2]) <= 0.001 &&
            Math.abs(value[3] - 1) <= 0.001;
          assert(
            !cleanup.bodyOpen &&
              !cleanup.dialogOpen &&
              cleanup.bodyOverflowX === "visible" &&
              cleanup.horizontalOverflow <= 0.5 &&
              cleanup.heights.length === 4 &&
              cleanup.heights.every(
                (height) => Math.abs(height) <= 0.5,
              ),
            `Reduced-motion menu cleanup did not restore zero-height shutters: ${JSON.stringify(cleanup)}`,
          );
          assert(
            beforeIcon.opacity <= 0.001 &&
              quarterTurn(beforeIcon.transform) &&
              endIcon.opacity >= 0.999 &&
              identity(endIcon.transform) &&
              cleanupIcon.opacity <= 0.001 &&
              quarterTurn(cleanupIcon.transform),
            `Reduced-motion menu close state drifted across before/end/cleanup: ${JSON.stringify({ beforeIcon, endIcon, cleanupIcon })}`,
          );
        }
      },
    );
  }
}

async function runP13NavbarChecks() {
  // The four-item navbar (#708) is hidden from 1201 to about 1320px because it overlaps the logo (#719), so measure at 1440px.
  const viewport = { width: 1440, height: 912 };
  const parentRoutes = ["residential", "commercial", "advertising-products"];
  const setLogicalScroll = async (page, value) => {
    const expected = await page.evaluate((scrollY) => {
      if (!window.TruongThinhMotion?.setLogicalScroll?.(scrollY)) {
        throw new Error("Logical scroll adapter is unavailable");
      }
      return window.TruongThinhMotion.getLogicalScroll();
    }, value);
    await page.waitForFunction(
      (scrollY) => Math.abs(window.TruongThinhMotion.getLogicalScroll() - scrollY) <= 1,
      expected,
    );
    return expected;
  };
  const readNavigationState = (page) => page.evaluate(() => ({
    historyLength: history.length,
    logicalScroll: window.TruongThinhMotion.getLogicalScroll(),
    timeOrigin: performance.timeOrigin,
    url: location.href,
  }));
  const waitForLogicalTop = (page) => page.waitForFunction(
    () => Math.abs(window.TruongThinhMotion.getLogicalScroll()) <= 0.5,
  );
  const probeNativeLink = (link) => link.evaluate((element) => {
    const variants = [
      ["ctrl", { ctrlKey: true }],
      ["meta", { metaKey: true }],
      ["shift", { shiftKey: true }],
      ["middle", { button: 1 }],
      ["target", { target: "_blank" }],
      ["download", { download: "probe.html" }],
    ];
    return variants.map(([name, settings]) => {
      const originalPrevent = Event.prototype.preventDefault;
      const originalStop = Event.prototype.stopImmediatePropagation;
      const originalTarget = element.getAttribute("target");
      const originalDownload = element.getAttribute("download");
      let documentPrevented = false;
      let documentStopped = false;
      Event.prototype.preventDefault = function preventDefaultProbe() {
        if (this.currentTarget === document) documentPrevented = true;
        return originalPrevent.call(this);
      };
      Event.prototype.stopImmediatePropagation = function stopProbe() {
        if (this.currentTarget === document) documentStopped = true;
        return originalStop.call(this);
      };
      if (settings.target) element.setAttribute("target", settings.target);
      if (settings.download) element.setAttribute("download", settings.download);
      const stopNative = (event) => originalPrevent.call(event);
      window.addEventListener("click", stopNative, { once: true });
      element.dispatchEvent(new MouseEvent("click", {
        bubbles: true,
        cancelable: true,
        button: settings.button || 0,
        ctrlKey: Boolean(settings.ctrlKey),
        metaKey: Boolean(settings.metaKey),
        shiftKey: Boolean(settings.shiftKey),
      }));
      window.removeEventListener("click", stopNative);
      Event.prototype.preventDefault = originalPrevent;
      Event.prototype.stopImmediatePropagation = originalStop;
      if (originalTarget === null) element.removeAttribute("target");
      else element.setAttribute("target", originalTarget);
      if (originalDownload === null) element.removeAttribute("download");
      else element.setAttribute("download", originalDownload);
      return { name, documentPrevented, documentStopped };
    });
  });

  for (const locale of ["vi", "en"]) {
    for (const slug of parentRoutes) {
      const route = `${locale === "en" ? "/en" : ""}/${slug}/`;
      await runPageCase(
        `P1.3 current navbar returns ${route} to logical top`,
        { route, viewport },
        async (page) => {
          const diagnostics = monitorPage(page);
          await gotoRoute(page, route);
          const link = await findRouteLink(page, "[data-site-header]", route);
          assert(
            (await link.getAttribute("aria-current")) === "page",
            `${route}: current parent navbar link is not selected`,
          );
          assert(
            (await link.evaluate((element) => getComputedStyle(element).pointerEvents)) !== "none",
            `${route}: current parent navbar link blocks pointer input`,
          );

          await setLogicalScroll(page, 700);
          const pointerBefore = await readNavigationState(page);
          await page.mouse.move(0, 0); // calls the header back mid-page (R3)
          await link.click();
          await waitForLogicalTop(page);
          const pointerAfter = await readNavigationState(page);
          assert(
            pointerAfter.url === pointerBefore.url
              && pointerAfter.historyLength === pointerBefore.historyLength
              && pointerAfter.timeOrigin === pointerBefore.timeOrigin,
            `${route}: pointer re-click changed route/history/document ${JSON.stringify({ pointerBefore, pointerAfter })}`,
          );

          await setLogicalScroll(page, 700);
          const keyboardBefore = await readNavigationState(page);
          await link.focus();
          await page.keyboard.press("Enter");
          await waitForLogicalTop(page);
          const keyboardAfter = await readNavigationState(page);
          assert(
            keyboardAfter.url === keyboardBefore.url
              && keyboardAfter.historyLength === keyboardBefore.historyLength
              && keyboardAfter.timeOrigin === keyboardBefore.timeOrigin,
            `${route}: keyboard re-click changed route/history/document ${JSON.stringify({ keyboardBefore, keyboardAfter })}`,
          );
          assertDiagnostics(diagnostics);
        },
      );
    }
  }

  await runPageCase(
    "P1.3 Advertising parent from a group returns to All and keeps native link behavior",
    { route: "/advertising-products/", viewport },
    async (page) => {
      const diagnostics = monitorPage(page);
      const route = "/advertising-products/?category=mobile-retail&campaign=retained";
      await gotoRoute(page, route);
      await page.evaluate(() => {
        if (!window.TruongThinhMasonry?.replaceTag?.("use-sampling")) {
          throw new Error("Advertising tag setup failed");
        }
      });
      await page.waitForFunction(
        () => new URL(location.href).searchParams.get("tag") === "use-sampling",
      );
      const link = await findRouteLink(page, "[data-site-header]", route);
      await setLogicalScroll(page, 700);
      const before = await readNavigationState(page);
      await page.mouse.move(0, 0); // calls the header back mid-page (R3)
      await link.click();
      // masonry R3: when in a group, the Advertising navbar adds a history entry back to All, dropping group and tag, in the same document.
      await page.waitForFunction(() => !new URL(location.href).searchParams.has("category"));
      const after = await readNavigationState(page);
      const query = new URL(after.url).searchParams;
      assert(
        !query.has("tag") && query.get("campaign") === "retained"
          && after.historyLength === before.historyLength + 1
          && after.timeOrigin === before.timeOrigin,
        `Advertising parent from a group did not return to All: ${JSON.stringify({ before, after })}`,
      );

      const nativeResults = await probeNativeLink(link);
      assert(
        nativeResults.every((entry) => !entry.documentPrevented && !entry.documentStopped),
        `Modified/target/download link was intercepted: ${JSON.stringify(nativeResults)}`,
      );
      assertDiagnostics(diagnostics);
    },
  );

  await runPageCase(
    "P1.3 full menu current parent closes and returns to top",
    { route: "/en/commercial/", viewport },
    async (page) => {
      const diagnostics = monitorPage(page);
      await gotoRoute(page, "/en/commercial/");
      await setLogicalScroll(page, 1_600);
      await openMenu(page);
      const before = await readNavigationState(page);
      assert(before.logicalScroll > 100, `Menu setup unexpectedly reached top: ${JSON.stringify(before)}`);
      const link = await findRouteLink(page, "#site-menu .menu-nav", "/en/commercial/");
      const nativeResults = await probeNativeLink(link);
      assert(
        nativeResults.every((entry) => !entry.documentPrevented && !entry.documentStopped),
        `Menu modified/target/download link was intercepted: ${JSON.stringify(nativeResults)}`,
      );
      const menuAfterNativeProbes = await page.locator("#site-menu").evaluate((dialog) => ({
        active: dialog.classList.contains("is-active"),
        bodyOpen: document.body.classList.contains("menu-open"),
        open: dialog.open,
      }));
      assert(
        menuAfterNativeProbes.open
          && menuAfterNativeProbes.active
          && menuAfterNativeProbes.bodyOpen,
        `Native link probes unexpectedly closed the full menu: ${JSON.stringify(menuAfterNativeProbes)}`,
      );
      await link.click({ timeout: 3_000 });
      await waitForNavigationCleanup(page);
      await waitForLogicalTop(page);
      const after = await readNavigationState(page);
      assert(
        after.url === before.url
          && after.historyLength === before.historyLength
          && after.timeOrigin === before.timeOrigin,
        `Menu re-click changed route/history/document ${JSON.stringify({ before, after })}`,
      );
      assertDiagnostics(diagnostics);
    },
  );

  await runPageCase(
    "P1.3 Advertising menu option still changes category",
    { route: "/advertising-products/", viewport },
    async (page) => {
      const diagnostics = monitorPage(page);
      await gotoRoute(page, "/advertising-products/?category=kiosk-posm");
      const historyIndex = await page.evaluate(() => navigation.currentEntry.index);
      await openMenu(page);
      // The menu points straight to the cluster page (taxonomy R4).
      // The groups in the menu are the 5 groups with the most products per menu.json (#703), not a fixed mobile-retail.
      const link = page.locator(
        '#site-menu .menu-option[href="/advertising-products/in-an-decal/"]',
      ).first();
      assert(await link.count(), "Advertising menu has no printing-decals option");
      await link.click();
      await page.waitForFunction(
        () => location.pathname === "/advertising-products/in-an-decal/",
      );
      await waitForNavigationCleanup(page);
      const state = await page.evaluate(() => ({
        activeFilter: document
          .querySelector('[data-masonry-filter="printing-decals"]')
          ?.getAttribute("aria-current"),
        historyIndex: navigation.currentEntry.index,
        url: location.href,
      }));
      assert(
        state.activeFilter === "true" && state.historyIndex === historyIndex + 1,
        `Advertising menu category did not navigate: ${JSON.stringify(state)}`,
      );
      assertDiagnostics(diagnostics);
    },
  );

  await runPageCase(
    "P1.3 Advertising photo navbar still returns through query navigation",
    { route: "/advertising-products/", viewport },
    async (page) => {
      const diagnostics = monitorPage(page);
      const route = "/advertising-products/?category=kiosk-posm&tag=use-sampling&photo=kiosk-posm-07";
      await gotoRoute(page, route);
      await page.waitForFunction(
        () => document.querySelector("[data-detail-view]")?.dataset.detailId === "kiosk-posm-07",
      );
      const before = await readNavigationState(page);
      const link = await findRouteLink(page, "[data-site-header]", route);
      await link.click();
      await page.waitForFunction(() => !/\/p\/[^/]+\/$/.test(new URL(location.href).pathname));
      await page.waitForFunction(
        () => !document.body.classList.contains("is-detail"),
      );
      const after = await readNavigationState(page);
      assert(
        new URL(after.url).pathname === "/advertising-products/"
          && after.historyLength === before.historyLength + 1
          && after.timeOrigin === before.timeOrigin,
        `Photo navbar bypassed parent query navigation ${JSON.stringify({ before, after })}`,
      );
      assertDiagnostics(diagnostics);
    },
  );

  await runPageCase(
    "P1.3 Advertising menu falls back when the catalog adapter is unavailable",
    { route: "/advertising-products/", viewport },
    async (page) => {
      const diagnostics = monitorPage(page);
      await page.route("**/masonry/runtime.mjs*", (request) => request.abort());
      await gotoRoute(page, "/advertising-products/?photo=kiosk-posm-07");
      const unavailable = await page.evaluate(() => ({
        adapter: Boolean(window.TruongThinhMasonry?.getAdapter?.()),
        motion: Boolean(window.TruongThinhMotion),
      }));
      assert(
        unavailable.motion && !unavailable.adapter,
        `Dependency-failure setup did not isolate the catalog adapter: ${JSON.stringify(unavailable)}`,
      );
      await openMenu(page);
      const link = await findRouteLink(
        page,
        "#site-menu .menu-nav",
        "/advertising-products/",
      );
      await link.click();
      await page.waitForFunction(
        () => !/\/p\/[^/]+\/$/.test(new URL(location.href).pathname),
        null,
        { timeout: 8_000 },
      );
      await waitForLoadedDocument(page);
      assert(
        diagnostics.pageErrors.length === 0 && diagnostics.badResponses.length === 0,
        `Dependency fallback raised a runtime error: ${JSON.stringify(diagnostics)}`,
      );
      assert(
        diagnostics.requestFailures.some((failure) => failure.includes("masonry/runtime.mjs")),
        `Catalog dependency failure was not observed: ${JSON.stringify(diagnostics)}`,
      );
    },
  );

  await runPageCase(
    "P1.3 closed menu cannot cover the mobile photo primary",
    {
      route: "/advertising-products/",
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    },
    async (page) => {
      const diagnostics = monitorPage(page);
      await gotoRoute(
        page,
        "/advertising-products/?category=kiosk-posm&photo=kiosk-posm-07",
      );
      await page.waitForFunction(
        () => document.body.classList.contains("is-detail"),
      );
      await page.waitForFunction(() => !document.documentElement.classList.contains("route-enter"));
      // Touch screens hide the "Xem lớn hơn" button, tap the primary image to open the viewer (viewer-touch-zoom R7).
      // Aim at the photo frame: in the pinterest layout the primary column also holds the info and thumbnails under it.
      const hit = await page.locator("[data-detail-primary] [data-detail-hero]").evaluate((primary) => {
        const rect = primary.getBoundingClientRect();
        const x = rect.left + rect.width / 2;
        const y = rect.top + rect.height / 2;
        const target = document.elementFromPoint(x, y);
        return {
          primaryHit: primary.contains(target),
          closedMenuHit: Boolean(target?.closest("#site-menu")),
          x,
          y,
        };
      });
      assert(
        hit.primaryHit && !hit.closedMenuHit,
        `Closed full menu covered the photo primary: ${JSON.stringify(hit)}`,
      );
      await page.touchscreen.tap(hit.x, hit.y);
      await page.waitForFunction(
        () => document.querySelector("[data-detail-dialog]")?.open,
      );
      assertDiagnostics(diagnostics);
    },
  );

  // The image detail is always collapsed at every scrollY (advertising-detail R10); hidden and shown with scroll direction like Residential.
  const exercisePhysicalHeader = async (page, route, touch, alwaysCollapsed = false) => {
    await gotoRoute(page, route);
    if (/\/p\/[^/]+\/$/.test(new URL(route, "https://invalid.local").pathname)) {
      await page.waitForFunction(
        () => document.body.classList.contains("is-detail"),
      );
    }
    // Touch screens keep the header shown (owner 2026-11-29, site-shell R3).
    const snapshot = () => page.locator("[data-site-header]").evaluate((header) => ({
      collapsed: header.classList.contains("is-collapsed"),
      hidden: header.classList.contains("is-hidden") || header.getBoundingClientRect().bottom <= 0,
      logicalScroll: window.TruongThinhMotion.getLogicalScroll(),
      top: header.getBoundingClientRect().top,
    }));
    const top = await snapshot();
    let cdp;
    const touchSwipe = async (fromY, toY) => {
      cdp ||= await page.context().newCDPSession(page);
      const x = 5;
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchStart",
        touchPoints: [{ x, y: fromY }],
      });
      // Controlled swipe tests the direction without overshooting the compact header zone.
      for (let step = 1; step <= 12; step += 1) {
        await cdp.send("Input.dispatchTouchEvent", {
          type: "touchMove",
          touchPoints: [{ x, y: fromY + ((toY - fromY) * step) / 12 }],
        });
        await page.waitForTimeout(50);
      }
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      await page.evaluate(async () => {
        let previous = window.scrollY;
        let stableFrames = 0;
        for (let frame = 0; frame < 180; frame += 1) {
          await new Promise(requestAnimationFrame);
          const current = window.scrollY;
          stableFrames = Math.abs(current - previous) < 0.5 ? stableFrames + 1 : 0;
          previous = current;
          if (stableFrames >= 6) return;
        }
        throw new Error("Native touch inertia did not settle");
      });
    };
    const physicalScroll = async (direction, distance) => {
      if (touch) {
        const down = direction === "down";
        const fromY = down ? 720 : 180;
        const toY = down ? Math.max(80, fromY - distance) : Math.min(780, fromY + distance);
        await touchSwipe(fromY, toY);
      } else {
        await page.mouse.move(5, 700);
        // Wheel in small steps until the page has moved `distance`, then let the smooth scroll settle. A fixed number of turns
        // lands in different places per platform: Locomotive's wheel step is 2.5 times longer on Windows (virtual-scroll
        // mouseMultiplier 1 there, 0.4 elsewhere), so the Windows runner scrolled 1725px down for 650 and stayed mid-page.
        const logical = () => page.evaluate(() => Reflect.get(window, "TruongThinhMotion").getLogicalScroll());
        const sign = direction === "down" ? 1 : -1;
        const start = await logical();
        for (let index = 0; index < 80; index += 1) {
          const now = await logical();
          if (sign * (now - start) >= distance || (sign < 0 && now <= 0)) break;
          await page.mouse.wheel(0, sign * 40);
          await page.waitForTimeout(50);
        }
        let last = await logical();
        for (let index = 0; index < 30; index += 1) {
          await page.waitForTimeout(100);
          const now = await logical();
          if (Math.abs(now - last) < 0.5) break;
          last = now;
        }
      }
    };

    // Residential with a mouse: the header stays over the hero picture and leaves with it (site-shell R3, owner 2026-12-26), so go past it.
    await physicalScroll("down", touch ? 650 : 1000);
    await page.waitForFunction(
      () => window.TruongThinhMotion.getLogicalScroll() > 150,
    );
    await page.waitForFunction(
      (touch) => {
        const header = document.querySelector("[data-site-header]");
        if (touch) return !header?.classList.contains("is-hidden") && Math.abs(header?.getBoundingClientRect().top || 0) <= 1;
        return header?.classList.contains("is-hidden") || header?.getBoundingClientRect().bottom <= 0;
      },
      touch,
      { timeout: 4_000 },
    );
    const down = await snapshot();
    // Back up over the hero picture, where the header shows again; on a page without one scrolling up mid-page does not show it.
    await physicalScroll("up", touch ? 300 : 500);
    // Advertising detail with a mouse: the header scrolls away with the page and scrolling up mid-page does not show it
    // (site-shell R3, owner 2026-11-23); touch keeps the shared behaviour.
    const scrollAway = alwaysCollapsed && !touch;
    await page.waitForFunction(
      (scrollAway) => {
        const header = document.querySelector("[data-site-header]");
        if (window.TruongThinhMotion.getLogicalScroll() <= 100) return false;
        if (scrollAway) return header?.classList.contains("is-hidden");
        return !header?.classList.contains("is-hidden")
          && Math.abs(header?.getBoundingClientRect().top || 0) <= 1;
      },
      scrollAway,
      { timeout: 4_000 },
    );
    const up = await snapshot();
    for (let index = 0; index < 4 && (await snapshot()).logicalScroll > 1; index += 1) {
      await physicalScroll("up", 650);
      await page.waitForTimeout(120);
    }
    await page.waitForFunction(
      (collapsed) => {
        const header = document.querySelector("[data-site-header]");
        return window.TruongThinhMotion.getLogicalScroll() <= 1
          && header?.classList.contains("is-collapsed") === collapsed
          && !header?.classList.contains("is-hidden")
          && Math.abs(header?.getBoundingClientRect().top || 0) <= 1;
      },
      alwaysCollapsed,
      { timeout: 5_000 },
    );
    return { top, down, up, restored: await snapshot() };
  };

  for (const input of [
    { label: "desktop wheel", touch: false, viewport },
    { label: "mobile touch", touch: true, viewport: { width: 390, height: 844 } },
  ]) {
    await runPageCase(
      `P1.3 shared photo header matches Residential with ${input.label}`,
      {
        route: "/residential/",
        viewport: input.viewport,
        hasTouch: input.touch,
        isMobile: input.touch,
      },
      async (page) => {
        const diagnostics = monitorPage(page);
        const residential = await exercisePhysicalHeader(page, "/residential/", input.touch);
        const advertising = await exercisePhysicalHeader(
          page,
          "/advertising-products/p/kiosk-posm-07/",
          input.touch,
          true,
        );
        for (const [name, state] of Object.entries({ residential, advertising })) {
          const collapsedAtTop = name === "advertising";
          assert(
            state.top.collapsed === collapsedAtTop && !state.top.hidden && Math.abs(state.top.top) <= 1
              && state.down.collapsed && state.down.hidden === !input.touch && state.down.logicalScroll > 150
              && state.up.collapsed && state.up.hidden === (collapsedAtTop && !input.touch) && state.up.logicalScroll > 100
              && state.restored.collapsed === collapsedAtTop && !state.restored.hidden
              && state.restored.logicalScroll <= 1 && Math.abs(state.restored.top) <= 1,
            `${input.label} ${name} header state drifted: ${JSON.stringify(state)}`,
          );
        }
        assertDiagnostics(diagnostics);
      },
    );
  }

  await runPageCase(
    "P1.3 homepage logo remains the top-scroll control",
    { route: "/", viewport },
    async (page) => {
      const diagnostics = monitorPage(page);
      await gotoRoute(page, "/");
      await setLogicalScroll(page, 700);
      const before = await readNavigationState(page);
      await page.locator("#header-logo").click();
      await waitForLogicalTop(page);
      const after = await readNavigationState(page);
      assert(
        after.url === before.url
          && after.historyLength === before.historyLength
          && after.timeOrigin === before.timeOrigin,
        `Homepage logo top-scroll contract drifted ${JSON.stringify({ before, after })}`,
      );
      assertDiagnostics(diagnostics);
    },
  );
}

function writeReport() {
  const passed = results.filter((result) => result.status === "passed").length;
  const failed = results.length - passed;
  const report = {
    generatedAt: new Date().toISOString(),
    baseUrl: BASE_URL,
    durationMs: Date.now() - startedAt,
    summary: {
      checks: results.length,
      passed,
      failed,
    },
    results,
  };
  fs.writeFileSync(REPORT_PATH, `${JSON.stringify(report, null, 2)}\n`, "utf8");
  return report;
}

async function main() {
  const brandShellOnly = process.env.TT_E2E_BRAND_SHELL_ONLY === "1";
  const espacioTypeMotionOnly =
    process.env.TT_E2E_ESPACIO_TYPE_MOTION_ONLY === "1";
  // `--static` is the same mode for pnpm qa:static, which cannot set an environment variable on Windows.
  if (process.env.TT_E2E_STATIC_ONLY === "1" || process.argv.includes("--static")) {
    if (brandShellOnly) {
      assertBrandShellSourceContracts();
    } else if (espacioTypeMotionOnly) {
      assertPersistentNavigationContracts();
      assertEspacioTypographyMotionSourceContracts();
    } else {
      assertPersistentNavigationContracts();
      const { SOFT } = await import("./harness.mjs");
      if (SOFT) assertOwnerSourceBaselines();
    }
    console.log("[site-e2e] static contracts passed");
    return;
  }
  prepareReportDirectories();
  if (espacioTypeMotionOnly) {
    assertEspacioTypographyMotionSourceContracts();
  }
  if (process.env.TT_E2E_REAL_BFCACHE_ONLY === "1") {
    await runRealBfcacheProbe();
    return;
  }
  if (process.env.TT_E2E_FAILOPEN_BFCACHE_ONLY === "1") {
    await runFailOpenRealBfcacheProbe();
    return;
  }
  browser = await launchBrowser();
  try {
    if (brandShellOnly) {
      await runBrandShellFocusedChecks();
    } else if (espacioTypeMotionOnly) {
      await runEspacioRouteLogoTimingChecks();
      await runEspacioScrollCueChecks();
      await runEspacioTypographyChecks();
    } else if (process.env.TT_E2E_P13_NAVBAR_ONLY === "1") {
      await runP13NavbarChecks();
    } else if (process.env.TT_E2E_SCROLL_CUE_ONLY === "1") {
      await runEspacioScrollCueChecks();
    } else if (process.env.TT_E2E_MENU_RESIZE_ONLY === "1") {
      await runMenuResizeRegressionCheck();
    } else if (process.env.TT_E2E_BRAND_HEADER_BBOX_ONLY === "1") {
      await runBrandHeaderBboxMatrixChecks();
    } else if (process.env.TT_E2E_BRAND_LOCKUP_ONLY === "1") {
      await runBrandLockupRuntimeChecks();
    } else if (process.env.TT_E2E_BRAND_COLOR_ONLY === "1") {
      await runBrandColorMotionCheck();
    } else if (process.env.TT_E2E_MENU_ONLY === "1") {
      await runMenuChecks();
    } else if (process.env.TT_E2E_PORTAL_ONLY === "1") {
      await runPortalAlignmentChecks();
    } else if (process.env.TT_E2E_P5_MEDIA_HOVER_ONLY === "1") {
      await runSharedMediaHoverPortalChecks();
    } else if (process.env.TT_E2E_FOOTER_ONLY === "1") {
      await runFooterRuntimeChecks();
    } else if (process.env.TT_E2E_LOCALE_MODES_ONLY === "1") {
      await runLocaleResponsivePreferenceChecks();
    } else if (process.env.TT_E2E_LOCALE_SCROLL_ONLY === "1") {
      await runLanguageScrollRetentionCheck();
    } else if (process.env.TT_E2E_LOCALE_ONLY === "1") {
      await runLanguagePersistenceCheck();
      await runLanguageScrollRetentionCheck();
      await runLocaleResponsivePreferenceChecks();
    } else if (process.env.TT_E2E_FRAGMENT_ONLY === "1") {
      await runDirectHeaderRouteChecks();
      await runInternalLinkCheck();
      await runLanguagePersistenceCheck();
      await runLanguageScrollRetentionCheck();
    } else if (process.env.TT_E2E_HEADER_GEOMETRY_ONLY === "1") {
      await runHeaderParityChecks();
    } else if (process.env.TT_E2E_HISTORY_ONLY === "1") {
      await runHistoryNavigationChecks();
    } else if (process.env.TT_E2E_HEADER_ONLY === "1") {
      await runHeaderParityChecks();
      await runDirectHeaderRouteChecks();
      await runPersistentBarbaNavigationChecks();
      await runHistoryNavigationChecks();
      await runLanguagePersistenceCheck();
      await runLanguageScrollRetentionCheck();
      await runMenuChecks();
      await runReducedMotionChecks();
      await runHeroCrossFadeContinuityChecks();
    } else if (process.env.TT_E2E_FAILOPEN_ONLY === "1") {
      await runMotionAbortFailOpenChecks();
    } else if (process.env.TT_E2E_DELAYED_DETAIL_ONLY === "1") {
      await runDelayedDetailFallbackChecks();
    } else if (process.env.TT_E2E_FULL_FAILURES_ONLY === "1") {
      for (const testCase of [
        { route: "/commercial/", viewport: { width: 768, height: 900 } },
        { route: "/residential/", viewport: { width: 1024, height: 900 } },
        { route: "/residential/", viewport: { width: 1440, height: 900 } },
        { route: "/advertising-products/", viewport: { width: 1440, height: 900 } },
      ]) {
        await runPageCase(
          `full-suite lazy image retry ${routeSlug(testCase.route)} ${testCase.viewport.width}`,
          testCase,
          (page) => smokePage(page, testCase.route, testCase.viewport),
        );
      }
      await runHomeMotionRegressionCheck();
    } else if (process.env.TT_E2E_WHEEL_ONLY === "1") {
      await runPhysicalWheelTransformChecks();
    } else if (process.env.TT_E2E_BOOT_RACE_ONLY === "1") {
      await runSlowMotionBootCheck();
    } else if (process.env.TT_E2E_HERO_INTRO_ONLY === "1") {
      await runHomeHeroTypesettingChecks();
      await runHomeHeroIntroReadabilityCheck();
    } else if (process.env.TT_E2E_MEDIA_FALLBACK_ONLY === "1") {
      await runWhiteOverlayMediaFallbackCheck();
    } else if (process.env.TT_E2E_HERO_CONTINUITY_ONLY === "1") {
      await runHeroCrossFadeContinuityChecks();
    } else if (process.env.TT_E2E_DETAIL_HERO_ONLY === "1") {
      await runDetailHeroEntryChecks();
      await runHeroCarouselLifecycleCheck();
    } else if (process.env.TT_E2E_REDUCED_ONLY === "1") {
      await runReducedMotionChecks();
    } else if (process.env.TT_E2E_RESIDENTIAL_HERO_ONLY === "1") {
      await runResidentialHeroTextCheck();
    } else if (process.env.TT_E2E_COMMERCIAL_HERO_ONLY === "1") {
      await runCommercialHeroTextCheck();
    } else if (process.env.TT_E2E_ADVERTISING_HERO_MOTION_ONLY === "1") {
      await runProjectsProductsHeroEditorialCheck({ motionOnly: true });
    } else if (process.env.TT_E2E_ADVERTISING_HERO_ONLY === "1") {
      await runProjectsProductsHeroEditorialCheck();
    } else if (process.env.TT_E2E_ADVERTISING_GRID_ONLY === "1") {
      await runAdvertisingGridFocusedChecks();
    } else if (process.env.TT_E2E_ADVERTISING_KEYBOARD_ONLY === "1") {
      await runAdvertisingKeyboardVirtualizationCheck();
    } else if (process.env.TT_E2E_ADVERTISING_MEDIA_ENTRANCE_ONLY === "1") {
      await runAdvertisingMediaEntranceChecks();
      await runAdvertisingFreshBarbaReadinessChecks({ expectedCardCount: "current" });
      await runAdvertisingHistoryRemountChecks();
    } else if (process.env.TT_E2E_ADVERTISING_CAROUSEL_ONLY === "1") {
      await runAdvertisingCompatibilityChecks();
    } else if (process.env.TT_E2E_ADVERTISING_COMPATIBILITY_ONLY === "1") {
      await runAdvertisingCompatibilityChecks();
    } else if (process.env.TT_E2E_ADVERTISING_MEDIA_ONLY === "1") {
      await runAdvertisingMediaFocusedChecks();
    } else if (process.env.TT_E2E_ADVERTISING_3K_ONLY === "1") {
      await runAdvertisingThreeThousandCardProbe();
    } else if (process.env.TT_E2E_ADVERTISING_LOCALE_LIFECYCLE_ONLY === "1") {
      await runAdvertisingLocaleLifecycleChecks();
    } else if (process.env.TT_E2E_ADVERTISING_PROOF_ONLY === "1") {
      await runAdvertisingNoOpScrollCheck();
      await runAdvertisingFilterCheck();
    } else if (process.env.TT_E2E_ADVERTISING_SELECTION_ONLY === "1") {
      await runAdvertisingSelectionCheck();
    } else if (process.env.TT_E2E_ADVERTISING_HISTORY_ONLY === "1") {
      await runAdvertisingHistoryRemountChecks();
    } else if (process.env.TT_E2E_ADVERTISING_RAPID_FILTER_ONLY === "1") {
      await runAdvertisingRapidFilterCheck();
    } else if (process.env.TT_E2E_ADVERTISING_DIRECT_FAILURE_ONLY === "1") {
      await runAdvertisingDirectFailureCheck();
    } else if (process.env.TT_E2E_ADVERTISING_DEFAULT_ONLY === "1") {
      await runSsrCmsHydrationCheck(
        SSR_CMS_HYDRATION_CASES.filter((testCase) =>
          testCase.route.includes("/advertising-products/"),
        ),
      );
      await runAdvertisingFreshBarbaReadinessChecks();
      await runAdvertisingDependencyRecoveryChecks();
      await runAdvertisingHistoryRemountChecks();
      await runAdvertisingFilterCheck();
      // Fast filtering with scroll runs in the RAPID_FILTER mode (adv-grid suite).
      await runAdvertisingNoOpScrollCheck();
      await runAdvertisingDirectFailureCheck();
      await runPublicSelectionCheck();
      await runDelayedDetailFallbackChecks();
    } else if (process.env.TT_E2E_M1_ONLY === "1") {
      // Hero detail, carousel, cross-fade and wheel have their own modes (DETAIL_HERO, HERO_CONTINUITY, WHEEL).
      await runPersistentBarbaNavigationChecks();
      await runEarlyHeroAccessibilityCheck();
      await runGalleryCheck();
      await runNoScriptHeroCheck();
    } else if (process.env.TT_E2E_M2_ONLY === "1") {
      await runMotionAbortFailOpenChecks();
      await runDelayedDetailFallbackChecks();
      await runSlowMotionBootCheck();
      await runDetailHeroEntryChecks();
      await runHeroCarouselLifecycleCheck();
    } else {
      await runSmokeMatrix();
      await runPortalAlignmentChecks();
      await runDirectHeaderRouteChecks();
      await runPersistentBarbaNavigationChecks();
      await runBarbaFailureFallbackCheck();
      await runHistoryNavigationChecks();
      await runBfcacheCleanupCheck();
      await runInternalLinkCheck();
      await runLanguagePersistenceCheck();
      await runLanguageScrollRetentionCheck();
      await runSsrCmsHydrationCheck();
      await runMenuChecks();
      await runProjectsProductsHeroEditorialCheck();
      await runResidentialHeroTextCheck();
      await runCommercialHeroTextCheck();
      await runAdvertisingFilterCheck();
      await runGalleryCheck();
      await runEarlyHeroAccessibilityCheck();
      await runDetailHeroEntryChecks();
      await runHeroCarouselLifecycleCheck();
      await runWhiteOverlayMediaFallbackCheck();
      await runHomeHeroTypesettingChecks();
      await runHomeHeroIntroReadabilityCheck();
      await runHeroCrossFadeContinuityChecks();
      await runPhysicalWheelTransformChecks();
      await runNoScriptHeroCheck();
      await runMotionAbortFailOpenChecks();
      await runDelayedDetailFallbackChecks();
      await runSlowMotionBootCheck();
      await runHomeMotionRegressionCheck();
      await runReducedMotionChecks();
    }
  } finally {
    await browser.close();
  }

  const report = writeReport();
  console.log(
    `[site-e2e] ${report.summary.passed}/${report.summary.checks} passed; report: ${REPORT_PATH}`,
  );
  if (report.summary.failed > 0) process.exitCode = 1;
}

main().catch(async (error) => {
  if (browser) await browser.close().catch(() => {});
  results.push({
    name: "suite startup",
    status: "failed",
    durationMs: Date.now() - startedAt,
    error: error instanceof Error ? error.message : String(error),
  });
  prepareReportDirectories();
  const report = writeReport();
  console.error(error);
  console.error(`[site-e2e] report: ${REPORT_PATH}`);
  if (report.summary.failed > 0) process.exitCode = 1;
});
