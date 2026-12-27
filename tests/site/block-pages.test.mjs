// Block-built project page (projects R3): node --test tests/site/block-pages.test.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { readPageSource } from "../../scripts/site/sync-site-menu.mjs";
import { loadBlockContent } from "../../scripts/site/content-files.mjs";
import { GROUP_SLUG_EN } from "../../scripts/site/lib-pure.mjs";
import { SECTORS, newestFirst, renderBlockPage, renderHomeNews, renderProjectPage } from "../../scripts/site/block-pages.mjs";

const siteRoot = fileURLToPath(new URL("../../src/site/", import.meta.url));
const templateOf = (sector) => readPageSource(`${sector}/index.html`);
const template = templateOf("residential");
const { projects, news } = loadBlockContent(siteRoot);
const ctx = { projects: new Map(projects.map((page) => [page.id, page])), news: new Map(news.map((page) => [page.id, page])) };

// The stub pages here test the other kind fields; their layout errors are covered in layouts.test.mjs.
const LAYOUT_MESSAGE = /: (layout |needs at least \d+ media|blocks do not match layout)/;
const fieldErrorsWithoutLayout = async () => {
  const { kindFieldErrors } = await import("../../scripts/site/block-pages.mjs");
  return (...args) => kindFieldErrors(...args).filter((error) => !LAYOUT_MESSAGE.test(error));
};

for (const sector of SECTORS) test(`${sector} project page carries its own head, language links and blocks`, () => {
  const project = projects.find((page) => page.sector === sector);
  assert.ok(project, `projects.json has a ${sector} project`);
  const html = renderProjectPage(templateOf(sector), project, ctx);
  assert.match(html, new RegExp(`<title data-en="${project.seoTitle.en} | Trường Thịnh">${project.seoTitle.vi} | Trường Thịnh</title>`));
  assert.match(html, new RegExp(`<link rel="canonical" href="https://truongthinhads.vn/projects/${project.slugVi}/" data-en-href="https://truongthinhads.vn/en/projects/${project.slugEn}/" />`));
  assert.match(html, /<link rel="alternate" hreflang="x-default"/);
  // One JSON-LD per locale (bilingual plan QĐ4): the EN one reads the EN title and the EN breadcrumb.
  const ld = Object.fromEntries([...html.matchAll(/<script type="application\/ld\+json" data-ld-locale="(vi|en)">([\s\S]*?)<\/script>/g)].map(([, locale, json]) => [locale, JSON.parse(json)["@graph"]]));
  for (const locale of ["vi", "en"]) {
    assert.equal(ld[locale][0]["@type"], "Article");
    assert.equal(ld[locale][0].headline, project.title[locale]);
    assert.deepEqual(ld[locale][1].itemListElement.map(({ item }) => item.replace("https://truongthinhads.vn", "")),
      locale === "vi" ? ["/", "/projects/", `/projects/${project.slugVi}/`] : ["/en/", "/en/projects/", `/en/projects/${project.slugEn}/`]);
  }
  assert.ok(html.includes(`content="${project.description.vi}"`));
  assert.ok(html.includes(`href="/projects/${project.slugVi}/" data-language-option="vi"`));
  assert.ok(html.includes(`href="/en/projects/${project.slugEn}/" data-language-option="en"`));
  assert.ok(html.includes('data-barba-namespace="project"'));
  assert.ok(!html.includes("preloadHero("), "hero preload call removed");
  assert.equal((html.match(/<h1\b/g) ?? []).length, 1, "one h1 from the hero block");
  // A project page belongs to Projects: the navbar underlines Projects and the menu marks the Projects group, not the sector frame.
  assert.deepEqual(html.match(/<li class="selected"><a href="[^"]+"/g), ['<li class="selected"><a href="/projects/"']);
  assert.deepEqual(html.match(/href="[^"]+" aria-current="page"/g), ['href="/projects/" aria-current="page"', 'href="/projects/" aria-current="page"']);
});

test("a changed template anchor stops the build instead of shipping a page without SEO", () => {
  assert.throws(() => renderProjectPage(template.replace(/<title\b/, "<titlex"), projects[0], ctx), /anchor "title" matched 0 times/);
});

test("News list: newest first, 12 per page, group pages with group chips, thin group pages noindex, year paths redirect", async () => {
  const { newsListPages, newsYearRedirects } = await import("../../scripts/site/block-pages.mjs");
  const fields = (id) => ({ slugVi: id, slugEn: id, title: { vi: id, en: id }, cover: { src: `/${id}.webp`, width: 3, height: 2, altVi: id, altEn: id } });
  const post = (index, group) => ({ id: `p${index}`, group, published: `2026-10-${String(index + 1).padStart(2, "0")}`, ...fields(`p${index}`) });
  const posts = [...Array.from({ length: 12 }, (_, index) => post(index, "nha-o")), post(12, "xu-huong"), { id: "old", group: "nha-o", published: "2025-12-31", ...fields("old") }];
  const pages = newsListPages(posts);
  assert.deepEqual(pages.map((page) => page.path), ["/news/", "/news/page/2/", "/news/nha-o/", "/news/nha-o/page/2/", "/news/xu-huong/"]);
  assert.equal(pages[0].posts[0].id, "p12");
  assert.deepEqual(pages[0].groups, ["nha-o", "xu-huong"]);
  assert.equal(pages[1].posts.length, 2);
  assert.deepEqual(newsYearRedirects(posts), [["/news/2026/", "/news/"], ["/news/2025/", "/news/"]]);
  // A group page under 5 posts is noindex, follow; the filter row is "Tất cả" plus the groups that have posts.
  const { renderNewsListPage } = await import("../../scripts/site/block-pages.mjs");
  const frame = readPageSource("about/index.html");
  assert.ok(renderNewsListPage(frame, pages[4]).includes('<meta name="robots" content="noindex, follow" />'));
  assert.doesNotMatch(renderNewsListPage(frame, pages[2]), /noindex/);
  assert.doesNotMatch(renderNewsListPage(frame, pages[0]), /noindex/);
  const chips = [...renderNewsListPage(frame, pages[4]).matchAll(/class="blk-news-filter__chip" href="([^"]+)"(?: data-en-href="[^"]+")?(?: aria-current="true")?/g)].map((match) => match[0].includes("aria-current") ? `${match[1]}*` : match[1]);
  assert.deepEqual(chips, ["/news/", "/news/nha-o/", "/news/xu-huong/*"]);
  // The EN group pages use the English slug in route, chips, pager and language switch (bilingual-required R3).
  assert.deepEqual(newsListPages(posts, "en").map((page) => page.path), ["/news/", "/news/page/2/", "/news/homes/", "/news/homes/page/2/", "/news/trends/"]);
  assert.deepEqual(newsListPages(posts, "en").map((page) => page.paths.vi), pages.map((page) => page.path));
  const enGroup = renderNewsListPage(frame, newsListPages(posts, "en")[2]);
  assert.ok(enGroup.includes('data-en-href="/en/news/homes/"') && enGroup.includes('data-en-href="/en/news/trends/"'), "EN chips");
  assert.ok(enGroup.includes('href="/news/homes/page/2/"'), "pager follows the page locale");
  assert.ok(enGroup.includes('href="/en/news/homes/" data-language-option="en"') && enGroup.includes('href="/news/nha-o/" data-language-option="vi"'), "language switch");
  // Espacio layout: the first article is a large card (image loads immediately for LCP), the next 4 are a 2x2 grid, the rest are horizontal row cards (lazy).
  const list = renderNewsListPage(frame, pages[0]);
  const main = list.match(/<div class="blk-news-list__main">([\s\S]*?)<\/div>/)[1];
  const quad = list.match(/<div class="blk-news-list__quad">([\s\S]*?)<\/div>/)[1];
  assert.deepEqual([...main.matchAll(/<a class="blk-news-card([^"]*)" href="([^"]+)"/g)].map((match) => [match[1], match[2]]), [[" blk-news-card--main", "/news/p12/"]]);
  assert.match(main, /loading="eager" fetchpriority="high" sizes="\(max-width: 960px\) 100vw, 50vw"/);
  assert.deepEqual([...quad.matchAll(/<a class="blk-news-card" href="([^"]+)"/g)].map((match) => match[1]), ["/news/p11/", "/news/p10/", "/news/p9/", "/news/p8/"]);
  assert.equal((list.match(/class="blk-news-card blk-news-card--row"/g) ?? []).length, 7);
  const side = list.match(/<div class="blk-news-list__side">([\s\S]*)<\/div>\s*<\/div>/)[1];
  assert.equal((side.match(/loading="lazy"/g) ?? []).length, 11);
});

test("News article head: group label links to its group page in both languages", () => {
  const post = news[0];
  const html = renderBlockPage("news", readPageSource("about/index.html"), post, ctx);
  assert.ok(html.includes(`<a class="blk-article-head__group" href="/news/${post.group}/" data-en-href="/en/news/${GROUP_SLUG_EN[post.group]}/"`), "group link VI and EN");
  // Espacio article head: white (ink header), "News / group" crumb, then title, then date.
  assert.match(html, /blk-article-head--post[^>]*data-header-tone="ink"[\s\S]*?blk-article-head__crumb[\s\S]*?<h1[\s\S]*?blk-article-head__date/);
});

test("home News strip: every post of the home set, newest first, each with group, title and Read more like Espacio", () => {
  const html = renderHomeNews(news);
  const set = news.filter((post) => post.homeNews);
  assert.ok(set.length > 3, "the repo set rotates");
  assert.equal((html.match(/class="home-news__item"/g) ?? []).length, set.length);
  assert.equal((html.match(/class="home-news__group"/g) ?? []).length, set.length);
  assert.equal((html.match(/class="home-news__more"/g) ?? []).length, set.length);
  const newest = set.toSorted((left, right) => right.published.localeCompare(left.published) || left.id.localeCompare(right.id));
  // Dealt newest first into 3 cells; the first post of each cell shows, the rest wait idle and out of reach (news R4).
  const cells = html.split('<div class="home-news__cell">').slice(1)
    .map((cell) => [...cell.matchAll(/class="home-news__item" href="\/news\/([^/]+)\/"[^>]*?( data-idle inert)?>/g)].map(([, slug, idle]) => [slug, Boolean(idle)]));
  assert.equal(cells.length, 3);
  cells.forEach((cell, index) => assert.deepEqual(cell, newest.filter((_, order) => order % 3 === index).map((post, round) => [post.slugVi, round > 0])));
  assert.ok(!html.includes(" hidden"), "the build hides nothing with display: none");
});

test("every page links to News from the hamburger menu only: title, all news and the three newest posts", () => {
  const newest = newestFirst(news).slice(0, 3).map(({ slugVi }) => slugVi);
  for (const file of ["index.html", "about/index.html", "residential/index.html", "commercial/index.html", "advertising-products/index.html", "404.html"]) {
    const html = readPageSource(file);
    assert.equal((html.match(/href="\/news\/"/g) ?? []).length, 2, file);
    const group = html.match(/<a class="menu-group__title" href="\/news\/"[\s\S]*?<\/div>/)[0];
    assert.match(group, /<a class="menu-option" href="\/news\/" data-en="All news"[^>]*>Tất cả tin tức<\/a>/, file);
    // Owner 2026-12-26: the box lists the newest posts, so a new post shows here without an edit to menu.json.
    assert.deepEqual([...group.matchAll(/href="\/news\/([^/"]+)\/"/g)].map(([, slug]) => slug), newest, file);
  }
});

test("kind fields: project sector and type, News group, date and reserved slugs", async () => {
  const kindFieldErrors = await fieldErrorsWithoutLayout();
  assert.deepEqual(kindFieldErrors("projects", { sector: "commercial", type: "van-phong", slugVi: "a", slugEn: "b" }, "p"), []);
  assert.deepEqual(kindFieldErrors("projects", { sector: "office", type: "van-phong" }, "p"), ["p: sector phải là residential, commercial", "p: type phải là loại thuộc mảng office: "]);
  // The CTA block closes every project page (owner 2026-11-22).
  const blocks = (...types) => types.map((type) => ({ type }));
  assert.deepEqual(kindFieldErrors("projects", { sector: "commercial", type: "van-phong", slugVi: "a", slugEn: "b", blocks: blocks("project-slider", "cta-arrow", "contact-quick") }, "p"), []);
  assert.deepEqual(kindFieldErrors("projects", { sector: "commercial", type: "van-phong", slugVi: "a", slugEn: "b", blocks: blocks("contact-quick", "project-slider", "cta-arrow") }, "p"), ["p: contact-quick (CTA) must be the last block"]);
  assert.deepEqual(kindFieldErrors("projects", { sector: "residential", type: "van-phong" }, "p"), ["p: type phải là loại thuộc mảng residential: nha-pho, can-ho, homestay-khach-san"]);
  assert.deepEqual(kindFieldErrors("news", { group: "nha-o", published: "2026-11-07", slugVi: "a", slugEn: "b" }, "n"), []);
  assert.deepEqual(kindFieldErrors("news", { group: "nha-o", published: "2026-11-07", slugVi: "2026", slugEn: "b" }, "n"), ["n: id hoặc slug 2026 trùng đường dẫn nhóm, năm hoặc phân trang"]);
  assert.deepEqual(kindFieldErrors("news", { group: "khac", published: "7/11/2026", slugVi: "page", slugEn: "xu-huong" }, "n"), [
    "n: group phải là nha-o, kinh-doanh, quang-cao, xu-huong",
    "n: published phải là YYYY-MM-DD",
    "n: id hoặc slug page trùng đường dẫn nhóm, năm hoặc phân trang",
    "n: id hoặc slug xu-huong trùng đường dẫn nhóm, năm hoặc phân trang",
  ]);
  assert.deepEqual(kindFieldErrors("news", { group: "nha-o", published: "2026-02-31", slugVi: "a", slugEn: "b" }, "n"), ["n: published phải là YYYY-MM-DD"], "no such day");
  // id is the source file directory news/<id>/index.html: a clash with a group, year or pagination page would overwrite the list page.
  for (const id of ["page", "kinh-doanh", "2025"]) assert.deepEqual(kindFieldErrors("news", { id, group: "nha-o", published: "2026-11-07", slugVi: "a", slugEn: "b" }, "n"), [`n: id hoặc slug ${id} trùng đường dẫn nhóm, năm hoặc phân trang`]);
});

test("Projects list: all, sectors with projects, every type; filter slugs are reserved; artifact passes the advertising card contract", async () => {
  const { projectTypeHref } = await import("../../scripts/site/block-pages.mjs");
  const kindFieldErrors = await fieldErrorsWithoutLayout();
  const { projectListPages } = await import("../../scripts/site/project-list.mjs");
  const pages = projectListPages([{ id: "a", sector: "commercial", type: "van-phong" }, { id: "b", sector: "commercial", type: "quan-cafe" }]);
  assert.deepEqual(pages.map((page) => [page.path, page.projects.length]), [
    ["/projects/", 2], ["/projects/kinh-doanh/", 2], ["/projects/nha-pho/", 0], ["/projects/can-ho/", 0], ["/projects/homestay-khach-san/", 0],
    ["/projects/quan-cafe/", 1], ["/projects/nha-hang/", 0], ["/projects/showroom-cua-hang/", 0], ["/projects/van-phong/", 1],
  ]);
  const { buildProjectArtifact } = await import("../../scripts/site/project-list.mjs");
  const { validateMasonryCards } = await import("../../src/site/masonry/layout.mjs");
  const projects = [
    { id: "a", sector: "commercial", type: "van-phong", slugVi: "a", slugEn: "a-en", title: { vi: "A", en: "A" }, cover: { src: "/a.webp", width: 300, height: 200, altVi: "a", altEn: "a" },
      // Multi-media card: images the editor chose for the card (card.media), in the chosen order.
      card: { width: 3, height: 2, media: [{ src: "/a4.webp", width: 1536, height: 1024, altVi: "a4", altEn: "a4" }, { src: "/a2.webp", width: 3072, height: 2048, altVi: "a2", altEn: "a2" }] } },
    { id: "b", sector: "residential", type: "can-ho", slugVi: "b", slugEn: "b-en", title: { vi: "B", en: "B" }, cover: { src: "/b.webp", width: 200, height: 300, altVi: "b", altEn: "b" } },
  ];
  const artifact = buildProjectArtifact(projects, { a: "rgb(1 2 3)" });
  assert.doesNotThrow(() => validateMasonryCards(artifact.cards, { categoryOrder: artifact.categories.map((entry) => entry.slug), requireNonEmpty: true }));
  assert.deepEqual(artifact.cards.find((card) => card.id === "a").href, { vi: "/projects/a/", en: "/en/projects/a-en/" });
  assert.deepEqual(artifact.cards.find((card) => card.id === "a").mediaItems.map((item) => item.src), ["/a4.webp", "/a2.webp"]);
  assert.equal(artifact.cards.find((card) => card.id === "a").media.src, "/a4.webp");
  // An image with leftover area relative to the card frame (different ratio) is rejected.
  assert.deepEqual(kindFieldErrors("projects", { sector: "commercial", type: "van-phong", id: "x", slugVi: "x", slugEn: "x", card: { width: 3, height: 2, media: [{ src: "/x.webp", width: 200, height: 300, altVi: "x", altEn: "x" }] } }, "p"), ["p: card.media[0] khác tỷ lệ khung thẻ 3x2"]);
  assert.equal(artifact.cards.find((card) => card.id === "b").mediaItems.length, 1);
  assert.deepEqual(artifact.pages.map((page) => page.filter), ["all", "nha-o", "kinh-doanh", "nha-pho", "can-ho", "homestay-khach-san", "quan-cafe", "nha-hang", "showroom-cua-hang", "van-phong"]);
  assert.equal(projectTypeHref("can-ho", "en"), "/en/projects/apartments/");
  assert.deepEqual(pages.slice(0, 3).map((page) => page.paths), [{ vi: "/projects/", en: "/projects/" }, { vi: "/projects/kinh-doanh/", en: "/projects/commercial/" }, { vi: "/projects/nha-pho/", en: "/projects/townhouses/" }]);
  assert.deepEqual(artifact.pages.map((page) => page.en), ["", "homes", "commercial", "townhouses", "apartments", "homestays-hotels", "cafes", "restaurants", "showrooms-stores", "offices"]);
  assert.deepEqual(kindFieldErrors("projects", { sector: "residential", type: "can-ho", slugVi: "nha-o", slugEn: "can-ho" }, "p"), ["p: id hoặc slug nha-o trùng đường dẫn lọc công trình", "p: id hoặc slug can-ho trùng đường dẫn lọc công trình"]);
});

test("Projects SEO: every filter page has its own title and a meta of at most 155 characters; detail pages use seoTitle; renamed slug redirects", async () => {
  const { FILTER_SEO, RENAMED_FILTER_SLUGS, projectListPages, renderRedirectPage } = await import("../../scripts/site/project-list.mjs");
  const kindFieldErrors = await fieldErrorsWithoutLayout();
  const pages = projectListPages(projects);
  for (const { filter } of pages) {
    assert.equal(filter.name, FILTER_SEO[filter.slug ?? "all"].title, filter.slug);
    for (const locale of ["vi", "en"]) assert.ok(filter.description[locale].length <= 155, `${filter.slug} ${locale} meta length`);
    for (const locale of ["vi", "en"]) assert.ok(filter.intro[locale].includes("Trường Thịnh"), `${filter.slug} ${locale} intro names who does the work`);
  }
  assert.equal(new Set(pages.map(({ filter }) => filter.name.vi)).size, pages.length, "one keyword per page");
  assert.ok(projects.every((project) => project.seoTitle?.vi && project.seoTitle.en), "every project has seoTitle");
  assert.equal(new Set(projects.map((project) => project.seoTitle.vi)).size, projects.length, "seoTitle unique");
  assert.deepEqual(kindFieldErrors("projects", { id: "x", slugVi: "x", slugEn: "x", sector: "commercial", type: "van-phong", seoTitle: { vi: "a" } }, "p"), ["p.seoTitle: missing EN text"]);
  assert.deepEqual(RENAMED_FILTER_SLUGS, { "homestay-hotel": "homestay-khach-san", "cafe-nha-hang": "quan-cafe" });
  assert.match(renderRedirectPage("/projects/homestay-khach-san/"), /<meta http-equiv="refresh" content="0; url=\/projects\/homestay-khach-san\/">/);
});

test("menu: exactly 6 groups, at most 12 items, labels and links checked; a link to a gone page is reported", async () => {
  const { MENU_ITEMS, menuErrors } = await import("../../scripts/site/block-pages.mjs");
  const menu = JSON.parse(readFileSync(new URL("../../src/site/content/menu.json", import.meta.url), "utf8"));
  const ctx = { projects: new Map([["nha-gieng-troi", {}]]), news: new Map(), clusters: [{ slug: "signage" }], projectTypes: ["nha-pho"] };
  const groups = (list) => ({ groups: list });
  assert.deepEqual(menuErrors(groups(menu.groups.slice(0, 5)), ctx, "m"), ["m: menu phải có đúng 6 nhóm"]);
  assert.deepEqual(menuErrors(groups([...menu.groups, menu.groups[0]]), ctx, "m"), ["m: menu phải có đúng 6 nhóm"]);
  const one = (group) => groups([group, ...menu.groups.slice(1)]);
  const item = { label: { vi: "A", en: "A" }, link: "page:residential" };
  assert.deepEqual(menuErrors(one({ ...menu.groups[0], items: Array(MENU_ITEMS + 1).fill(item) }), ctx, "m"), ["m: nhóm 1 có tối đa 12 mục con"]);
  assert.deepEqual(menuErrors(one({ ...menu.groups[0], items: [{ link: "page:residential" }] }), ctx, "m").length, 1, "a page link needs a label");
  assert.deepEqual(menuErrors(one({ ...menu.groups[0], items: [{ ...item, link: "/residential/" }] }), ctx, "m").length, 1, "a link uses the link syntax");
  assert.deepEqual(menuErrors(one({ ...menu.groups[0], title: { vi: "Nhà ở" } }), ctx, "m").length, 1);
  const gone = menuErrors(menu, ctx, "m");
  assert.ok(gone.includes("m: nhóm 3: page:project/can-ho-go-soi trỏ trang không còn"));
  assert.ok(!gone.some((message) => message.includes("nha-gieng-troi") || message.includes("contact:")));
});

test("Projects page: artifact JSON cannot close its script; empty type chips hidden except on their own page", async () => {
  const { buildProjectArtifact, projectListPages, renderProjectListPage } = await import("../../scripts/site/project-list.mjs");
  const template = readPageSource("advertising-products/index.html");
  const projects = [{ id: "a", sector: "commercial", type: "van-phong", slugVi: "a", slugEn: "a-en", title: { vi: "A </script><b>", en: "A" }, cover: { src: "/a.webp", width: 300, height: 200, altVi: "a", altEn: "a" } }];
  const artifact = buildProjectArtifact(projects);
  const pages = projectListPages(projects);
  const html = (slug) => renderProjectListPage(template, pages.find((page) => (page.filter.slug ?? null) === slug), artifact);
  const script = html(null).match(/<script type="application\/json" data-project-artifact>([\s\S]*?)<\/script>/)[1];
  assert.ok(!script.includes("</"), "no </ inside the artifact script");
  assert.equal(JSON.parse(script).cards[0].titleVi, "A </script><b>");
  const chip = (page, filter) => page.match(new RegExp(`<a class="project-filter"[^>]*data-masonry-filter="${filter}"[^>]*>`))[0];
  assert.match(chip(html(null), "can-ho"), / hidden/, "an empty type has no chip on the root page");
  assert.doesNotMatch(chip(html(null), "van-phong"), / hidden/, "a type with projects keeps its chip");
  assert.doesNotMatch(chip(html("can-ho"), "can-ho"), / hidden/, "an empty type keeps its own chip on its page");
  assert.match(html("can-ho"), /class="projects-empty"/, "the empty line is in the page; CSS shows it when the grid has no card");
  // The grid part is taken from the Advertising page shell: the advertising content must be fully replaced.
  assert.doesNotMatch(html(null).match(/<main[\s\S]*<\/main>/)[0], /advertising-products\/standee|Dấu ấn tiếp theo/, "no Advertising tile or CTA copy left in the grid");
  assert.match(html(null), /aria-label="Ảnh công trình"[\s\S]*Không gian tiếp theo/, "project label and CTA copy replace the Advertising ones");
  assert.match(html("van-phong"), /class="projects-empty"[^>]* hidden/, "a filter with projects hides the empty line");
  // The rail lists Tất cả and the types only, residential first (owner 2026-11-15); sector pages keep no chip.
  assert.deepEqual([...html(null).matchAll(/<a class="project-filter"[^>]*data-masonry-filter="([^"]+)"/g)].map((match) => match[1]),
    ["all", "nha-pho", "can-ho", "homestay-khach-san", "quan-cafe", "nha-hang", "showroom-cua-hang", "van-phong"]);
  // The only h1 is the filter keyword name; the slogan keeps its look as p.hero-title (owner 2026-11-15).
  const { FILTER_SEO } = await import("../../scripts/site/project-list.mjs");
  for (const slug of [null, "van-phong"]) {
    assert.deepEqual([...html(slug).matchAll(/<h1\b[^>]*>([^<]*)<\/h1>/g)].map((match) => match[1]), [FILTER_SEO[slug ?? "all"].title.vi], `${slug} h1`);
    assert.match(html(slug), /<p id="page-title" class="hero-title"/);
  }
});

test("a menu without the link of the frame page, or with a link twice, still builds pages with one current mark per list", async () => {
  const { newsListPages, renderNewsListPage } = await import("../../scripts/site/block-pages.mjs");
  const marks = (html) => [...html.matchAll(/<a[^>]*href="([^"]+)"[^>]* aria-current="page"/g)].map(([, href]) => href);
  const project = projects.find(({ sector }) => sector === "commercial");
  // The owner sends the big entry "Kinh doanh" to the list of projects: no link to /commercial/ is left, /projects/ is there twice.
  const frame = templateOf("commercial").replaceAll(' aria-current="page"', "").replaceAll('<li class="selected">', "<li>").replaceAll('href="/commercial/"', 'href="/projects/"')
    .replace('href="/projects/" data-language-option="vi"', 'href="/commercial/" data-language-option="vi"');
  assert.deepEqual(marks(renderProjectPage(frame, project, ctx)), ["/projects/", "/projects/"]);
  const about = readPageSource("about/index.html").replaceAll('href="/news/"', 'href="/about/"');
  assert.deepEqual(marks(renderNewsListPage(about, newsListPages(news)[0])).filter((href) => href !== "/news/"), []);
});
