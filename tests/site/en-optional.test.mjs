// EN optional for Projects and News (cms-content R2): node --test tests/site/en-optional.test.mjs
import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { readPageSource } from "../../scripts/site/sync-site-menu.mjs";
import { loadBlockContent } from "../../scripts/site/content-files.mjs";
import { blockRoutes, newsListPages, newsListRoutes, renderBlockPage, renderNewsListPage } from "../../scripts/site/block-pages.mjs";
import { slugRedirects } from "../../scripts/site/redirects.mjs";
import { enMissing } from "../../src/cms/contract.mjs";

const siteRoot = fileURLToPath(new URL("../../src/site/", import.meta.url));
const { news } = loadBlockContent(siteRoot);
// Three posts; the newest loses its EN description, so it is VI only.
const posts = news.toSorted((left, right) => right.published.localeCompare(left.published)).slice(0, 3).map((post) => structuredClone(post));
assert.equal(posts.length, 3, "news.json has 3 posts");
const viOnly = posts[0];
delete viOnly.description.en;
viOnly.noEn = enMissing("news", viOnly).length > 0;
const ctx = { projects: new Map(), news: new Map(posts.map((post) => [post.id, post])), clusters: [], projectTypes: [], contact: null };

test("enMissing names the missing EN field", () => {
  assert.deepEqual(enMissing("news", viOnly), ["description.en"]);
  assert.deepEqual(enMissing("news", posts[1]), []);
});

test("a VI-only post has no EN route, so no EN file and no EN sitemap URL", () => {
  const routes = blockRoutes({ news: posts }).map(([route]) => route);
  assert.ok(routes.includes(`/news/${viOnly.slugVi}/`));
  assert.ok(!routes.some((route) => route.startsWith("/en/") && route.includes(viOnly.slugEn)), "no EN route");
  assert.equal(routes.filter((route) => route.startsWith("/en/")).length, 2);
});

test("the VI page of a VI-only post has no EN alternate and its language link goes to the EN news list", () => {
  const html = renderBlockPage("news", readPageSource("about/index.html"), viOnly, ctx);
  assert.doesNotMatch(html, /hreflang="en"/);
  assert.match(html, new RegExp(`<link rel="canonical" href="https://truongthinhads.vn/news/${viOnly.slugVi}/" />`));
  assert.ok(html.includes('href="/en/news/" data-language-option="en"'));
});

test("the EN list leaves out the VI-only post and the VI list keeps all three", () => {
  const vi = newsListPages(posts, "vi").find(({ path }) => path === "/news/");
  const en = newsListPages(posts, "en").find(({ path }) => path === "/news/");
  assert.equal(vi.posts.length, 3);
  assert.equal(en.posts.length, 2);
  assert.ok(!en.posts.includes(viOnly));
  assert.ok(newsListRoutes(posts).some(([route, source]) => route === "/en/news/" && source === "en/news/index.html"));
  // A VI list page without an EN twin sends its language link to the EN news root.
  const frame = readPageSource("about/index.html");
  const group = newsListPages([viOnly], "vi")[1];
  assert.equal(group.hasPair, false);
  const html = renderNewsListPage(frame, group);
  assert.doesNotMatch(html, /hreflang="en"/);
  assert.ok(html.includes('href="/en/news/" data-language-option="en"'));
});

test("home news set: a VI-only post in the set stops the build (owner 2026-11-29: the set is shared by VI and EN)", async () => {
  const { validateHomeNews } = await import("../../scripts/site/home-news.mjs");
  assert.match(validateHomeNews(posts).join(), new RegExp(`${viOnly.id} has no EN`));
});

test("old and kept EN slugs of a VI-only post go to the EN news list", () => {
  const lines = slugRedirects([{ type: "news", locale: "en", slug: "old-slug", id: viOnly.id }], { news: posts });
  assert.deepEqual(lines, [["/en/news/old-slug/", "/en/news/"], [`/en/news/${viOnly.slugEn}/`, "/en/news/"]]);
});

test("an inline link to a VI-only record goes to the EN list on EN", async () => {
  const { resolveLink } = await import("../../src/cms/links.mjs");
  assert.deepEqual(resolveLink(`page:news/${viOnly.id}`, ctx), { vi: `/news/${viOnly.slugVi}/`, en: "/en/news/", external: false });
});

test("an empty banner hrefEn makes the page VI only and is not a link error", async () => {
  const { validateBlockPage } = await import("../../scripts/site/blocks.mjs");
  const banner = { type: "banner-links", items: [{ title: { vi: "A" }, image: viOnly.cover, hrefVi: "/news/", hrefEn: "" }] };
  const page = { ...structuredClone(posts[1]), blocks: [banner] };
  assert.deepEqual(enMissing("news", page), ["blocks[0].items[0].title.en", "blocks[0].items[0].hrefEn"]);
  const errors = await validateBlockPage(page, { checkImage: () => [], en: "optional" });
  assert.ok(!errors.some((error) => error.includes("hrefEn")), errors.join("\n"));
});

test("dropElements skips script text, ignores attribute values and refuses an unclosed match", async () => {
  const { dropElements } = await import("../../scripts/site/html-elements.mjs");
  assert.equal(dropElements('<div><script>"</div>"</script><p data-vi-only>x</p></div>', "data-vi-only"), '<div><script>"</div>"</script></div>');
  assert.equal(dropElements('<p data-en="a data-vi-only b">x</p>', "data-vi-only"), '<p data-en="a data-vi-only b">x</p>');
  assert.throws(() => dropElements('<img data-vi-only src="a">', "data-vi-only"), /without a closing tag/);
});

// Break tests (independent review 2026-11-23): each goes red if its K3 piece is removed.
const { localeHtml } = await import("../../scripts/site/lib-pure.mjs");
const { renderBlocks } = await import("../../scripts/site/blocks.mjs");
const page = { id: "host", blocks: [] };
const newsCardsHtml = (block) => renderBlocks({ ...page, blocks: [{ type: "news-cards", id: "b", ...block }] }, ctx);

test("localeHtml drops data-vi-only on EN and data-en-only on VI", () => {
  const html = '<html lang="vi"><body><p data-vi-only>A</p><p data-en-only data-en="B">B</p><p data-en="C">C</p></body></html>';
  const en = localeHtml(html, "en");
  const vi = localeHtml(html, "vi");
  assert.ok(!en.includes(">A<") && en.includes(">B<") && en.includes(">C<"), en);
  assert.ok(vi.includes(">A<") && !vi.includes("data-en-only") && vi.includes(">C<"), vi);
});

test("news-cards with chosen ids: the VI-only post shows on VI and is gone on EN", () => {
  const html = newsCardsHtml({ newsIds: posts.map((post) => post.id) });
  assert.ok(localeHtml(html, "vi").includes(`/news/${viOnly.slugVi}/`));
  const en = localeHtml(html, "en");
  assert.ok(!en.includes(viOnly.slugVi) && !en.includes(`/en/news/${viOnly.slugEn}/`), en);
  assert.ok(en.includes(`/en/news/${posts[1].slugEn}/`));
});

test("news-cards picked automatically: EN picks only posts with EN", () => {
  const en = localeHtml(newsCardsHtml({}), "en");
  assert.ok(!en.includes(viOnly.slugVi), "the VI-only post is not an EN pick");
});

test("menu: a VI-only project is a VI-only option with no EN href", async () => {
  const { renderMenuNav } = await import("../../scripts/site/sync-site-menu.mjs");
  const { projects } = loadBlockContent(siteRoot);
  const project = { ...structuredClone(projects[0]), noEn: true };
  const menu = { groups: [{ title: { vi: "Công trình", en: "Projects" }, link: "page:projects", items: [{ link: `page:project/${project.id}` }] }] };
  const nav = renderMenuNav(menu, { projects: new Map([[project.id, project]]) });
  const option = nav.match(new RegExp(`<a class="menu-option" href="/projects/${project.slugVi}/"[^>]*>`))?.[0];
  assert.ok(option, nav);
  assert.match(option, /data-vi-only/);
  assert.doesNotMatch(option, /data-en-href/);
  assert.ok(!localeHtml(`<html lang="vi"><body>${nav}</body></html>`, "en").includes(`/projects/${project.slugVi}/`));
});

test("projects artifact marks a VI-only card and the EN runtime leaves it out", async () => {
  const { buildProjectArtifact } = await import("../../scripts/site/project-list.mjs");
  const { projects } = loadBlockContent(siteRoot);
  const list = projects.slice(0, 2).map((project) => structuredClone(project));
  list[0].noEn = true;
  const cards = buildProjectArtifact(list).cards;
  const card = cards.find(({ id }) => id === list[0].id);
  assert.equal(card.noEn, true);
  assert.equal(card.href.en, undefined);
  assert.equal(cards.find(({ id }) => id === list[1].id).noEn, undefined);
  const { readFileSync } = await import("node:fs");
  const detail = readFileSync(new URL("../../src/site/detail.js", import.meta.url), "utf8");
  assert.match(detail, /document\.documentElement\.lang === "en"\s*\?\s*\{ \.\.\.artifact, cards: artifact\.cards\.filter\(\(card\) => !card\.noEn\) \}/);
});

test("recordSlugs keeps an empty slugEn out of the unique index", async () => {
  const { recordSlugs } = await import("../../src/cms/contract.mjs");
  assert.deepEqual(recordSlugs("news", { slugVi: "bai", slugEn: "" }), { vi: "bai", en: null });
});
