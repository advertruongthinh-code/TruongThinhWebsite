import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { ADVERTISING_CARDS, ADVERTISING_PAGES } from "../../src/site/advertising-products/catalog.mjs";
import { ROUTES } from "../../scripts/tooling/serve-static-parity.mjs";
import { GROUP_SLUG_EN, localeHtml, routeLocale } from "../../scripts/site/lib-pure.mjs";
import { NEWS_GROUPS, PROJECT_FILTERS, PROJECT_TYPES, newsListPages } from "../../scripts/site/block-pages.mjs";
import { loadBlockContent } from "../../scripts/site/content-files.mjs";
import { projectListPages } from "../../scripts/site/project-list.mjs";
import { OLD_SITE_PATHS, legacyRedirects, redirectsFile, slugRedirects } from "../../scripts/site/redirects.mjs";
import { PUBLIC_ORIGIN } from "../../scripts/site/lib.mjs";
import { OFFICE } from "../../scripts/site/shell.mjs";

test("static hosting gets the same localized HTML as the preview server", async () => {
  // 24 fixed routes (EN mobile-retail becomes a cluster page) plus two locales of each cluster page, product, card, project, News article, the News list page, and each moved path (legacyRedirects).
  const { projects, news } = loadBlockContent(fileURLToPath(new URL("../../src/site/", import.meta.url)));
  assert.equal(ROUTES.size, 23 + (ADVERTISING_PAGES.length + ADVERTISING_CARDS.length + projects.length + news.length + projectListPages(projects).length) * 2 + newsListPages(news, "vi").length + newsListPages(news, "en").length + legacyRedirects({ projects, news }).length);
  for (const [route, source] of ROUTES) {
    const locale = route.startsWith("/en/") ? "en" : "vi";
    const original = await readFile(new URL(`../../.site-output/${source}`, import.meta.url), "utf8");
    const deployed = await readFile(new URL(`../../.site-output${route}index.html`, import.meta.url), "utf8");
    // A VI route overwrites its source and keeps only the VI JSON-LD, so JSON-LD is left out here; the tests below check it per locale.
    const withoutLd = (html) => html.replace(/<script type="application\/ld\+json"[^>]*>[\s\S]*?<\/script>\s*/g, "");
    assert.equal(withoutLd(deployed), withoutLd(localeHtml(original, locale)), route);
    assert.match(deployed, new RegExp(`<html[^>]*lang="${locale}"`), route);
  }
});

test("the privacy policy page is public in both languages for the Google sign-in consent screen", async () => {
  const sitemap = await readFile(new URL("../../.site-output/sitemap-pages.xml", import.meta.url), "utf8");
  for (const [route, title] of [["/privacy/", "Chính sách bảo mật"], ["/en/privacy/", "Privacy Policy"]]) {
    assert.match(sitemap, new RegExp(`<loc>${PUBLIC_ORIGIN}${route}</loc>`), route);
    const html = await readFile(new URL(`../../.site-output${route}index.html`, import.meta.url), "utf8");
    // The build ties the last two words with a no-break space, which \s matches.
    assert.match(html, new RegExp(`<h1[^>]*>${title.replaceAll(" ", "\\s")}</h1>`), route);
    assert.doesNotMatch(html, /<meta name="robots" content="noindex/, route);
  }
});

test("production serves the canonical host, staging its subdomain, and no workers.dev URL is public", async () => {
  const config = await readFile(new URL("../../wrangler.static.toml", import.meta.url), "utf8");
  const domains = [...config.matchAll(/^\[\[(env\.production\.)?routes\]\]\npattern = "([^"]+)"\ncustom_domain = true$/gm)]
    .map((match) => `${match[1] ? "production" : "staging"} ${match[2]}`);
  const host = new URL(PUBLIC_ORIGIN).host;
  assert.deepEqual(domains, [`staging staging.${host}`, `production ${host}`]);
  assert.equal(config.match(/^workers_dev = false$/gm)?.length, 2, "workers.dev off for staging and production");
  assert.equal(config.match(/^preview_urls = false$/gm)?.length, 2, "preview URLs off for staging and production");
  assert.doesNotMatch(config, /^workers_dev = true$/m);
});

test("every path gets the security headers of static-release R9", async () => {
  const built = await readFile(new URL("../../.site-output/_headers", import.meta.url), "utf8");
  const all = built.match(/^\/\*\r?\n((?: {2}.+\r?\n)+)/m)?.[1] ?? "";
  const headers = Object.fromEntries(all.trim().split(/\r?\n/).map((line) => {
    const colon = line.indexOf(":");
    return [line.slice(0, colon).trim(), line.slice(colon + 1).trim()];
  }));
  assert.equal(headers["X-Content-Type-Options"], "nosniff");
  assert.equal(headers["Referrer-Policy"], "strict-origin-when-cross-origin");
  assert.equal(headers["X-Frame-Options"], "SAMEORIGIN");
  assert.equal(headers["Cross-Origin-Opener-Policy"], "same-origin-allow-popups");
  assert.equal(headers["Permissions-Policy"], "camera=(), microphone=(), geolocation=(), payment=(), usb=()");
  // The CMS editor serves this file too (scripts/cms/build-admin.mjs copies .site-output) and needs <base href="/admin/">;
  // script-src waits for the CMS React rewrite (ops card #16, step B1).
  assert.deepEqual(headers["Content-Security-Policy"].split(/;\s*/), ["frame-ancestors 'self'", "object-src 'none'", "base-uri 'self'"]);
});

test("demo and preview serve the localized 404 page for unknown paths", async () => {
  const output = (file) => readFile(new URL(`../../.site-output/${file}`, import.meta.url), "utf8");
  const config = await readFile(new URL("../../wrangler.static.toml", import.meta.url), "utf8");
  assert.match(config, /^not_found_handling = "404-page"$/m);
  assert.match(await output("404.html"), /<html[^>]*lang="vi"[\s\S]*<h1 id="page-title">404<\/h1>[\s\S]*không còn ở đây/);
  assert.match(await output("en/404.html"), /<html[^>]*lang="en"[\s\S]*<h1 id="page-title">404<\/h1>[\s\S]*no longer here or has\smoved/);
});

test("Vietnamese lives at the root: no built page links /vi/, and old /vi/ URLs answer 301 (owner 2026-11-22)", async () => {
  const redirects = (await readFile(new URL("../../.site-output/_redirects", import.meta.url), "utf8")).trim().split("\n");
  assert.deepEqual(redirects.slice(-2), ["/vi / 301", "/vi/* /:splat 301"], "prefix fallback comes after every specific line");
  assert.ok(redirects.slice(0, -2).every((line) => !/ \/vi\//.test(line)), "no redirect targets a /vi/ URL");
  for (const [route, source] of ROUTES) {
    assert.ok(!route.startsWith("/vi/"), route);
    const html = await readFile(new URL(`../../.site-output${route}index.html`, import.meta.url), "utf8");
    assert.ok(!/(?:href|content|url)=["']?(?:https:\/\/truongthinhads\.vn)?\/vi\//.test(html), `${route} (${source}) links /vi/`);
  }
});

test("old Sapo URLs answer one 301 to a real page (seo R4)", async () => {
  const lines = (await readFile(new URL("../../.site-output/_redirects", import.meta.url), "utf8")).trim().split("\n");
  const from = lines.map((line) => line.split(" ")[0]);
  for (const [to, slugs] of Object.entries(OLD_SITE_PATHS)) {
    assert.ok(!from.includes(to), `${to} is final, not another redirect`);
    const html = await readFile(new URL(`../../.site-output${to}index.html`, import.meta.url), "utf8");
    assert.doesNotMatch(html, /http-equiv="refresh"/, `${to} is a real page`);
    for (const slug of slugs) {
      assert.equal(lines[from.indexOf(`/${slug}`)], `/${slug} ${to} 301`);
      assert.ok(!ROUTES.has(`/${slug}/`), `/${slug}/ is a page of the new site`);
    }
  }
  assert.ok(!from.includes("/san-pham-khuyen-mai"), "an old URL without a matching page stays a 404");
});

// EN group slugs (bilingual-required R3): every group has an English slug, no EN page links or lives at a Vietnamese one, and the old EN paths 301.
test("EN group pages use English slugs and the old EN paths answer 301", async () => {
  const groupKeys = [...Object.keys(NEWS_GROUPS), ...Object.values(PROJECT_FILTERS), ...Object.keys(PROJECT_TYPES)];
  assert.deepEqual(groupKeys.filter((key) => !GROUP_SLUG_EN[key]), [], "every group has an English slug");
  assert.equal(new Set(Object.values(GROUP_SLUG_EN)).size, Object.keys(GROUP_SLUG_EN).length, "English slugs are unique");
  const vietnamese = new RegExp(`/en/(?:news|projects)/(?:${groupKeys.filter((key) => GROUP_SLUG_EN[key] !== key).join("|")})/`);
  for (const route of ROUTES.keys()) {
    if (!route.startsWith("/en/")) continue;
    const html = await readFile(new URL(`../../.site-output${route}index.html`, import.meta.url), "utf8");
    const isMoved = route.match(vietnamese);
    // A moved path is only the redirect fallback page; every other EN page neither lives at nor links a Vietnamese group slug.
    if (isMoved) assert.match(html, /http-equiv="refresh"/, `${route} is a redirect page`);
    else assert.doesNotMatch(html, new RegExp(`(?:href|content)="(?:https://truongthinhads\\.vn)?${vietnamese.source}`), `${route} links a Vietnamese group slug`);
  }
  const lines = redirectsFile(loadBlockContent(fileURLToPath(new URL("../../src/site/", import.meta.url)))).split("\n");
  for (const [from, to] of [["/en/news/nha-o/", "/en/news/homes/"], ["/en/projects/kinh-doanh/", "/en/projects/commercial/"], ["/en/projects/nha-pho/", "/en/projects/townhouses/"], ["/en/projects/homestay-hotel/", "/en/projects/homestays-hotels/"]]) {
    assert.ok(lines.includes(`${from} ${to} 301`), `${from} -> ${to}`);
  }
  assert.ok(!lines.some((line) => /^\/en\/\S+ \/en\/(?:news|projects)\/(?:nha-o|kinh-doanh|nha-pho|can-ho)\//.test(line)), "no 301 points at a Vietnamese group slug");
});

const content = loadBlockContent(fileURLToPath(new URL("../../src/site/", import.meta.url)));
const [article] = content.news;

test("an old slug of a live page gets one 301 per locale to its current slug", () => {
  const redirects = [{ type: "news", locale: "vi", slug: "bai-cu", id: article.id }, { type: "news", locale: "en", slug: "old-post", id: article.id }];
  assert.deepEqual(slugRedirects(redirects, content), [["/news/bai-cu/", `/news/${article.slugVi}/`], ["/en/news/old-post/", `/en/news/${article.slugEn}/`]]);
  assert.match(redirectsFile(content, redirects), new RegExp(`^/news/bai-cu/ /news/${article.slugVi}/ 301$`, "m"));
  assert.equal(redirectsFile(content, redirects).split("\n").length, redirectsFile(content).split("\n").length + 2);
  assert.doesNotMatch(redirectsFile(content, redirects), /^\/vi\/news\/bai-cu\//m);
  const lines = redirectsFile(content, redirects).split("\n");
  assert.ok(lines.indexOf(`/news/bai-cu/ /news/${article.slugVi}/ 301`) < lines.indexOf("/vi / 301"));
});

test("a slug of a page that is not projected, or equal to the current slug, gets no redirect", () => {
  assert.deepEqual(slugRedirects([{ type: "news", locale: "vi", slug: "bai-cu", id: "not-there" }], content), []);
  assert.deepEqual(slugRedirects([{ type: "news", locale: "vi", slug: article.slugVi, id: article.id }], content), []);
  assert.equal(redirectsFile(content), redirectsFile(content, []));
});

test("redirectsFile stops the build above 1,900 lines", () => {
  const fill = (count) => Array.from({ length: count }, (_, index) => ({ type: "news", locale: "en", slug: `old-${index}`, id: article.id }));
  const base = redirectsFile(content).split("\n").length - 1;
  assert.doesNotThrow(() => redirectsFile(content, fill(1900 - base)));
  assert.throws(() => redirectsFile(content, fill(1901 - base)), /_redirects has 1901 lines, limit 1900/);
});

test("no VI-only path is left in the site, build or CMS code (bilingual plan QĐ5, owner 2026-11-29)", async () => {
  for (const dir of ["src", "scripts"]) {
    for (const entry of await readdir(new URL(`../../${dir}/`, import.meta.url), { recursive: true, withFileTypes: true })) {
      if (!entry.isFile() || !/\.(m?js|cjs|html|css)$/.test(entry.name)) continue;
      const path = `${entry.parentPath}/${entry.name}`;
      assert.ok(!/\bnoEn\b|data-vi-only|bilingualPicks/.test(await readFile(path, "utf8")), `${path} still has a VI-only path`);
    }
  }
});

// Bilingual-required R4 (owner 2026-11-29, QĐ4): an EN page shows no Vietnamese text except proper nouns. Allowed: the brand, partner and
// place names, the office address as Google writes it, familiar dishes, and sign text followed by its EN meaning in parentheses.
const VIETNAMESE = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i;
const PROPER_NOUNS = [
  OFFICE.name, OFFICE.address.en, OFFICE.postal.streetAddress, OFFICE.postal.addressLocality,
  "Trường Thịnh", "Bến Tre", "Trà Vinh", "Cần Thơ", "Đồng Tháp", "Vĩnh Long", "Minh Đức", "Cửu Long", "An Cường", "Triều Chen",
  "bánh mì", "chè", "Tết", "café", "cafés",
].map((phrase) => phrase.replace(/\s+/g, " ")).sort((left, right) => right.length - left.length);
const allowedRemoved = (text) => PROPER_NOUNS.reduce((rest, phrase) => rest.replace(new RegExp(`(?<![\\p{L}])${phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}])`, "giu"), " "), text.replace(/\s+/g, " "));
// Words with Vietnamese letters that are not sign text glossed by "(EN meaning)": the gloss comes within the next four words and
// every word before it is still sign text (Vietnamese letters or a capital), so "gỗ for cafés (...)" is not glossed.
const isSignWord = (word) => VIETNAMESE.test(word) || /^\p{Lu}/u.test(word);
const glossed = (words, index) => {
  for (const next of words.slice(index + 1, index + 5)) {
    if (next.startsWith("(")) return true;
    if (!isSignWord(next)) return false;
  }
  return false;
};
const strayWords = (text) => {
  const words = allowedRemoved(text).split(" ");
  return words.filter((word, index) => VIETNAMESE.test(word) && !glossed(words, index));
};
const pageTexts = (html) => {
  const texts = [];
  for (const [, json] of html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)) {
    const collect = (value) => (typeof value === "string" ? !/^https?:/.test(value) && texts.push(value) : value && typeof value === "object" && Object.values(value).forEach(collect));
    collect(JSON.parse(json));
  }
  const body = html.replace(/<script\b[\s\S]*?<\/script>|<style\b[\s\S]*?<\/style>|<!--[\s\S]*?-->/g, " ");
  for (const [, , value] of body.matchAll(/\s(alt|aria-label|title|content|placeholder)="([^"]*)"/g)) texts.push(value);
  texts.push(...body.replace(/<[^>]*>/g, "\n").split("\n").filter((line) => line.trim()));
  return texts;
};

test("EN pages show no Vietnamese text outside proper nouns, in text, attributes and JSON-LD (bilingual plan QĐ4)", async () => {
  const stray = new Map();
  for (const route of ROUTES.keys()) {
    if (!route.startsWith("/en/")) continue;
    for (const text of pageTexts(await readFile(new URL(`../../.site-output${route}index.html`, import.meta.url), "utf8"))) {
      for (const word of strayWords(text)) if (!stray.has(word)) stray.set(word, `${route}: ${text.slice(0, 120)}`);
    }
  }
  assert.deepEqual([...stray.values()], [], "Vietnamese words on EN pages; translate them or gloss sign text as VI (EN)");
});

test("every page keeps one JSON-LD per locale: none left marked, an EN page's JSON-LD is English", async () => {
  for (const route of ROUTES.keys()) {
    const html = await readFile(new URL(`../../.site-output${route}index.html`, import.meta.url), "utf8");
    assert.doesNotMatch(html, /data-ld-locale/, route);
    const languages = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
      .flatMap(([, json]) => JSON.parse(json)["@graph"]).flatMap((node) => (node.inLanguage ? [node.inLanguage] : []));
    assert.ok(languages.every((language) => language === routeLocale(route)), `${route}: ${languages}`);
  }
});

test("strayWords allows proper nouns and glossed sign text, flags plain Vietnamese", () => {
  assert.deepEqual(strayWords("Lightbox reading CÀ PHÊ PHỐ CŨ (Old Town Coffee) for a bánh mì café in Bến Tre, Trường Thịnh"), []);
  assert.deepEqual(strayWords("Kiosk gỗ for cafés"), ["gỗ"]);
  assert.deepEqual(strayWords("Kiosk gỗ for cafés (wood)"), ["gỗ"]);
  assert.deepEqual(strayWords("Lễ Vu Quy (bride's send-off ceremony) wedding arch, lotus neon reading Thư giãn (Relax)"), []);
});
