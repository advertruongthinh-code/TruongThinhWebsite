import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { ADVERTISING_CARDS, ADVERTISING_PAGES } from "../../src/site/advertising-products/catalog.mjs";
import { ROUTES } from "../../scripts/tooling/serve-static-parity.mjs";
import { GROUP_SLUG_EN, localeHtml } from "../../scripts/site/lib-pure.mjs";
import { NEWS_GROUPS, PROJECT_FILTERS, PROJECT_TYPES, newsListPages } from "../../scripts/site/block-pages.mjs";
import { loadBlockContent } from "../../scripts/site/content-files.mjs";
import { projectListPages } from "../../scripts/site/project-list.mjs";
import { legacyRedirects, redirectsFile, slugRedirects } from "../../scripts/site/redirects.mjs";
import { PUBLIC_ORIGIN } from "../../scripts/site/lib.mjs";

test("static hosting gets the same localized HTML as the preview server", async () => {
  // 24 fixed routes (EN mobile-retail becomes a cluster page) plus two locales of each cluster page, product, card, project, News article, the News list page, and each moved path (legacyRedirects).
  const { projects, news } = loadBlockContent(fileURLToPath(new URL("../../src/site/", import.meta.url)));
  assert.equal(ROUTES.size, 23 + (ADVERTISING_PAGES.length + ADVERTISING_CARDS.length + projects.length + news.length + projectListPages(projects).length) * 2 + newsListPages(news, "vi").length + newsListPages(news, "en").length + legacyRedirects({ projects, news }).length);
  for (const [route, source] of ROUTES) {
    const locale = route.startsWith("/en/") ? "en" : "vi";
    const original = await readFile(new URL(`../../.site-output/${source}`, import.meta.url), "utf8");
    const deployed = await readFile(new URL(`../../.site-output${route}index.html`, import.meta.url), "utf8");
    assert.equal(deployed, localeHtml(original, locale), route);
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
