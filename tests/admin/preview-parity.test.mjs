// Editor preview parity (cms-editor R3 Gherkin, CMS plan E13): the preview pipeline of the browser (renderBlockPage, finishPage, localeHtml)
// gives the exact HTML the build wrote, for every News post, project and standard page of the repo, in both languages. Run after `pnpm prepare:site`.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { textsOf } from "../../src/cms/texts.ts";
import { previewContext, previewPath, renderCardPreview, renderPreview, renderStandardPreview, standardPageOf, viewData } from "../../src/cms/preview-data.ts";
import { KINDS, pageHref } from "../../scripts/site/block-pages.mjs";
import { loadBlockContent } from "../../scripts/site/content-files.mjs";
import { siteRoot } from "../../scripts/site/lib.mjs";
import { headInlineSource } from "../../scripts/site/head-inline-source.mjs";
import { contact, readFrameSource, readShellSource } from "../../scripts/site/sync-site-menu.mjs";
import { buildAdvertisingArtifact } from "../../src/site/advertising-products/catalog.mjs";
import { REPO_TAXONOMY, setTaxonomy } from "../../src/site/advertising-products/taxonomy.mjs";
import { validateMasonryCards } from "../../src/site/masonry/layout.mjs";
import { renderAdvertisingTemplate } from "../../scripts/site/advertising-template.mjs";
import { SLOT_PAGES } from "../../scripts/site/slots.mjs";
import { repoPageCopy } from "../../scripts/cms/seed.mjs";
import { filesToRecords } from "../../src/cms/projection.ts";
import { seed } from "../cms/seed.mjs";

const out = ".site-output";

test("the preview HTML equals the built HTML of every post and project", { skip: !existsSync(path.join(out, "index.html")) && "site not built" }, () => {
  const content = loadBlockContent(siteRoot);
  const headInline = `<script>\n${headInlineSource()}</script>`;
  const finish = { hasFile: (url) => existsSync(path.join(out, url)), mediaOrigin: "", headInline };
  let compared = 0;
  for (const [type, kind, pages] of [["news", "news", content.news], ["project", "projects", content.projects]]) {
    const context = (page) => previewContext(content, contact, type, page);
    for (const page of pages) {
      const frame = readFrameSource(KINDS[kind].frame(page));
      for (const locale of ["vi", "en"]) {
        const built = readFileSync(path.join(out, pageHref(kind, locale, page), "index.html"), "utf8");
        assert.equal(renderPreview(type, frame, page, context(page), { locale, finish }), built, `${type} ${page.id} ${locale}`);
        compared += 1;
      }
    }
  }
  assert.ok(compared > 20, `${compared} pages compared`);
});

test("editor mode only adds the marks of the blocks and of their texts", { skip: !existsSync(path.join(out, "index.html")) && "site not built" }, () => {
  const content = loadBlockContent(siteRoot);
  const page = content.news[0];
  const frame = readFrameSource(KINDS.news.frame(page));
  const finish = { hasFile: () => false, mediaOrigin: "", headInline: "" };
  const plain = renderPreview("news", frame, page, previewContext(content, contact, "news", page), { finish });
  const marked = renderPreview("news", frame, page, previewContext(content, contact, "news", page, { editor: true }), { finish });
  assert.equal(marked.replace(/ data-(block-index|text|place)="[^"]*"/g, ""), plain);
  assert.equal((marked.match(/data-block-index="/g) ?? []).length, page.blocks.length);
  const names = new Set([...marked.matchAll(/ data-text="([^"]*)"/g)].map(([, name]) => name));
  assert.deepEqual([...names].toSorted(), textsOf("news", page).map(({ name }) => name).toSorted());
});

// The published records as the `context` command answers them, from the seed.
const SHARED = ["page-copy", "hero-slide", "home-projects", "menu", "contact", "client-logo"];
const { records: seeded, ctx } = seed();
const records = [...seeded, ...filesToRecords({ "page-copy.json": repoPageCopy() }).filter(({ type }) => type === "page-copy")];
const published = (type) => records.filter((record) => record.type === type).toSorted((a, b) => a.position - b.position).map(({ data }) => data);
const context = { news: published("news"), projects: published("project"), shared: Object.fromEntries(SHARED.map((type) => [type, published(type)])) };
const orderScript = readFileSync(path.join(siteRoot, "hero-order-inline.js"), "utf8");
const standard = async (type, data, finish, locale = "vi", editor = false) => {
  const view = await viewData(type, data, ctx.mediaById);
  return renderStandardPreview(type, readShellSource(SLOT_PAGES[standardPageOf(type, view)]), view, context, { locale, orderScript, finish, editor });
};

test("a standard page and every record shown on it preview as the built page", { skip: !existsSync(path.join(out, "index.html")) && "site not built" }, async () => {
  const finish = { hasFile: (url) => existsSync(path.join(out, url)), mediaOrigin: "", headInline: `<script>\n${headInlineSource()}</script>` };
  const pages = new Set();
  for (const type of SHARED) {
    // Every slide and logo gives the same three pages: the first one of each page is enough.
    const seen = new Set();
    for (const data of context.shared[type]) {
      const page = standardPageOf(type, data);
      if (seen.has(page)) continue;
      seen.add(page);
      for (const locale of ["vi", "en"]) {
        const href = previewPath(type, data, locale);
        assert.equal(await standard(type, data, finish, locale), readFileSync(path.join(out, href, "index.html"), "utf8"), `${type} ${data.id ?? "main"} ${href}`);
        pages.add(href);
      }
    }
  }
  assert.deepEqual([...pages].sort(), ["/", "/about/", "/commercial/", "/en/", "/en/about/", "/en/commercial/", "/en/residential/", "/residential/"]);
});

test("an unsaved change of a shared record is on its page", async () => {
  const finish = { hasFile: () => false, mediaOrigin: "", headInline: "" };
  const has = (html, part) => assert.ok(html.includes(part), `${part} is on the page`);
  const edited = (type, id, change) => {
    const data = structuredClone(context.shared[type].find((row) => row.id === id));
    change(data);
    return standard(type, data, finish);
  };
  const text = "ChữVừaGõ"; // one word: tieOrphans changes spaces
  has(await edited("page-copy", "about", (data) => { Object.values(data.slots).find((slot) => slot.vi).vi = text; }), text);
  has(await edited("menu", undefined, (data) => { data.groups[0].title.vi = text; }), text);
  has(await edited("contact", undefined, (data) => { data.cta["home-1"].vi = text; }), text);
  has(await edited("client-logo", context.shared["client-logo"][0].id, (data) => { data.name = text; }), text);
  const slide = context.shared["hero-slide"].find(({ page }) => page === "commercial");
  has(await edited("hero-slide", slide.id, (data) => { Object.assign(data, { focal: { x: 12.5, y: 87.5 }, phoneMove: { kind: "zoom-out" } }); }), "--hero-focal-x: 12.5%; --hero-focal-y: 87.5%");
  const [first, ...rest] = context.shared["home-projects"][0].ids;
  const strip = await edited("home-projects", undefined, (data) => { data.ids = [...rest, first]; });
  assert.notEqual(strip, await edited("home-projects", undefined, () => {}));
});

test("in the editor a page has a mark at each place of its records, and at each place of the records that it holds", async () => {
  const finish = { hasFile: () => false, mediaOrigin: "", headInline: "" };
  const marks = async (type, data, locale) => [...(await standard(type, data, finish, locale, true)).matchAll(/<\w+ data-(?:place|part)="([^"]+)"[^>]*>(?:\s*<img[^>]* alt="([^"]*)")?/g)].map(([, name, alt]) => [name, alt]);
  const names = async (type, data, locale) => [...new Set((await marks(type, data, locale)).map(([name]) => name))].sort();
  const [[strip], [menu], [contact]] = ["home-projects", "menu", "contact"].map((type) => context.shared[type]);
  for (const locale of ["vi", "en"]) {
    assert.deepEqual(await names("menu", menu, locale), menu.groups.flatMap(({ items }, nth) => [`groups.${nth}`, ...items.map((_item, index) => `groups.${nth}.items.${index}`)]).sort());
    assert.deepEqual(await names("contact", contact, locale), [...Object.keys(contact.channels).map((key) => `channels.${key}`), ...["floating", "home-1", "home-2", "menu"].map((key) => `cta.${key}`)].sort());
    for (const page of context.shared["page-copy"]) {
      const heroes = context.shared["hero-slide"].filter((slide) => slide.page === page.id).map(({ id }) => `hero-slide:${id} focal`);
      const own = page.id === "home" ? [...strip.ids.map((_id, nth) => `home-projects:main ids.${nth}`), ...context.shared["client-logo"].map(({ id }) => `client-logo:${id} logo`)] : [];
      assert.deepEqual(await names("page-copy", page, locale), [...heroes, ...own].sort(), page.id);
    }
  }
  const logo = context.shared["client-logo"][3];
  const home = context.shared["page-copy"].find(({ id }) => id === "home");
  assert.ok((await marks("page-copy", home)).filter(([name]) => name === `client-logo:${logo.id} logo`).some(([, alt]) => alt === logo.name), "the mark is on the logo itself");
});

test("an entry of the menu keeps its name in the record when one before it has no page; only words of its own are typed there", async () => {
  const finish = { hasFile: () => false, mediaOrigin: "", headInline: "" };
  const menu = structuredClone(context.shared.menu[0]);
  const [{ id, title }] = context.projects;
  menu.groups[2].items = [{ link: "page:project/khong-con" }, { link: `page:project/${id}` }, { link: "page:projects", label: { vi: "Tất cả", en: "All" } }];
  const html = await standard("menu", menu, finish, "vi", true);
  const [, ...entries] = [...html.matchAll(/data-place="groups\.2[^>]*>/g)].map(([tag]) => tag);
  assert.deepEqual(entries.map((tag) => [/data-place="([^"]+)"/.exec(tag)[1], /data-text="([^"]+)"/.exec(tag)?.[1], /data-vi="([^"]+)"/.exec(tag)[1]]), [
    ["groups.2.items.1", undefined, title.vi], ["groups.2.items.2", "groups.2.items.2.label", "Tất cả"],
  ]);
  assert.doesNotMatch(await standard("menu", menu, finish), /data-(place|text)="groups/, "the built page has no names");
});

// Owner 2026-12-27: the client logos of the CMS were from before the EN name, and no page with them had a preview.
test("a missing EN on a standard page leaves its place empty in the preview: a logo of another record, a text and an alt of the open one", async () => {
  const finish = { hasFile: () => false, mediaOrigin: "", headInline: "" };
  const old = { ...context, shared: { ...context.shared, "client-logo": context.shared["client-logo"].map((logo) => ({ ...logo, nameEn: undefined })) } };
  const [logo] = old.shared["client-logo"];
  for (const type of SHARED) for (const data of old.shared[type]) {
    const view = await viewData(type, data, ctx.mediaById);
    const page = readShellSource(SLOT_PAGES[standardPageOf(type, view)]);
    if (!page.includes("client-logo-marquee")) continue;
    for (const [locale, alt] of [["vi", logo.name], ["en", ""]]) {
      const html = renderStandardPreview(type, page, view, old, { locale, orderScript, finish });
      assert.ok(html.match(/<img class="client-logo-image"[^>]*>/)[0].includes(` alt="${alt}"`), `${type} ${data.id ?? "main"} ${locale}`);
    }
  }
  const home = structuredClone(context.shared["page-copy"].find(({ id }) => id === "home"));
  const text = "ChữVừaGõ";
  const slots = Object.entries(home.slots);
  const [label, label2] = slots.filter(([, slot]) => slot.vi).map(([id]) => id);
  const [photo] = slots.find(([, slot]) => slot.altVi);
  home.slots[label] = { vi: text, en: "" };
  home.slots[label2] = { vi: text };
  Object.assign(home.slots[photo], { altVi: text, altEn: "" });
  const slotOf = (html, id) => html.match(new RegExp(`<([a-z0-9]+)[^>]*data-slot="${id}"[^>]*>(?:[^<]*</\\1>)?`))[0];
  const [vi, en] = [await standard("page-copy", home, finish), await standard("page-copy", home, finish, "en")];
  for (const id of [label, label2]) {
    assert.ok(slotOf(vi, id).includes(`>${text}</`), id);
    assert.ok(slotOf(en, id).includes("></"), `${id} shows no VI on the EN page`);
  }
  assert.ok(slotOf(vi, photo).includes(` alt="${text}"`));
  assert.ok(slotOf(en, photo).includes(' alt=""'));
});

const artifact = buildAdvertisingArtifact();
const advertising = { ...renderAdvertisingTemplate(readShellSource("advertising-products/index.html")), pages: artifact.pages };
const cardPreview = async (data, options) => renderCardPreview(await viewData("advertising-card", data, ctx.mediaById), advertising, context, options);

test("a card previews as its built page, with its own entry of the built catalog", { skip: !existsSync(path.join(out, "index.html")) && "site not built" }, async () => {
  const finish = { hasFile: (url) => existsSync(path.join(out, url)), mediaOrigin: "", headInline: `<script>\n${headInlineSource()}</script>` };
  const cards = published("advertising-card");
  // One card of each number of photos stands for the others; the catalog entry is checked for all.
  const shown = new Set(new Map(cards.map((card) => [card.mediaItems.length, card])).values());
  for (const card of cards) {
    const { catalog } = await cardPreview(card, { finish: { hasFile: () => false, mediaOrigin: "", headInline: "" } });
    const built = artifact.cards.find(({ id }) => id === card.id);
    const patched = catalog(artifact).cards;
    assert.deepEqual({ ...patched.find(({ id }) => id === card.id), related: built.related }, built, card.id);
    assert.equal(patched.length, artifact.cards.length);
    if (shown.has(card)) for (const locale of ["vi", "en"]) {
      const { html } = await cardPreview(card, { locale, finish });
      const href = previewPath("advertising-card", card, locale);
      assert.equal(html.replace(/<script>window\.__TT_ADVERTISING_ARTIFACT__.*?<\/script>/, ""), readFileSync(path.join(out, href, "index.html"), "utf8"), href);
    }
  }
  assert.ok(shown.size > 4, `${shown.size} pages compared`);
  // The editor's page has the marks of its places on top, and nothing else.
  const [card] = [...shown].filter(({ mediaItems }) => mediaItems.length === 2);
  const [{ html }, { html: marked }] = await Promise.all([{ finish }, { finish, editor: true }].map((options) => cardPreview(card, options)));
  assert.equal(marked.replace(/ data-(place|text|media-ids)="[^"]*"/g, ""), html);
  assert.deepEqual([...marked.matchAll(/ data-place="([^"]*)"/g)].map(([, place]) => place).toSorted(), ["description", "mediaItems", "title"]);
  assert.ok(marked.includes(` data-media-ids="${card.mediaItems.map(({ id }) => id).join(" ")}"`));
});

test("a card shows the cluster and product names and links of the CMS, not those of the last build", async () => {
  const card = published("advertising-card").find(({ productIds }) => productIds[0] === "signage/raised-letters");
  const { clusters, products } = REPO_TAXONOMY;
  const moved = ({ id }) => id === "signage/raised-letters";
  setTaxonomy({ clusters: clusters.map((cluster) => cluster.id === "office-signs" ? { ...cluster, railVi: "Cụm đổi tên" } : cluster),
    products: products.map((product) => moved(product) ? { ...product, cluster: "office-signs", labelVi: "Chữ đổi tên" } : product) });
  try {
    const { html, catalog } = await cardPreview(card, { finish: { hasFile: () => false, mediaOrigin: "", headInline: "" } });
    const href = "/advertising-products/bien-van-phong/chu-noi/";
    assert.match(html, new RegExp(`<a[^>]* href="${href}"[^>]*>Chữ đổi tên</a>`));
    const now = catalog(artifact);
    assert.equal(now.pages.find(({ filter }) => filter === card.productIds[0]).vi, "bien-van-phong/chu-noi");
    assert.equal(now.categories.find(({ slug }) => slug === "office-signs").titleVi, "Cụm đổi tên");
  } finally { setTaxonomy(REPO_TAXONOMY); }
});

test("an unsaved card change is on its page and in the catalog; a new card goes last in its cluster, one without media has no page", async () => {
  const finish = { hasFile: () => false, mediaOrigin: "", headInline: "" };
  const [card] = published("advertising-card");
  const { html, catalog } = await cardPreview({ ...card, titleVi: "ChữVừaGõ" }, { finish });
  assert.ok(html.includes("ChữVừaGõ"));
  assert.equal(catalog(artifact).cards.find(({ id }) => id === card.id).titleVi, "ChữVừaGõ");
  const fresh = { id: "card-moi", productIds: card.productIds, titleVi: "Card mới" };
  assert.equal(await cardPreview(fresh, { finish }), null);
  const [photo] = card.mediaItems;
  const added = await cardPreview({ ...fresh, mediaItems: [{ ...photo, id: "card-moi" }] }, { finish }); // no EN, no description yet
  assert.ok(added.html.includes(photo.src));
  // The page refuses a catalog that is not ranked as the build ranks it.
  const categoryOrder = artifact.categories.map(({ slug }) => slug);
  const orderOf = ({ cards }, id) => {
    validateMasonryCards(cards, { categoryOrder });
    const { category } = cards.find((entry) => entry.id === id);
    return cards.filter((entry) => entry.category === category).map((entry) => entry.id);
  };
  assert.equal(orderOf(added.catalog(artifact), "card-moi").at(-1), "card-moi");
  assert.equal(added.catalog(artifact).cards.length, artifact.cards.length + 1);
  const moved = await cardPreview({ ...card, productIds: ["mobile-retail/carts"] }, { finish });
  assert.equal(orderOf(moved.catalog(artifact), card.id).at(-1), card.id);
});

test("a new post previews before it has a cover, a description, a date or blocks", () => {
  const content = loadBlockContent(siteRoot);
  const finish = { hasFile: () => false, mediaOrigin: "", headInline: "" };
  for (const [type, kind, fields] of [["news", "news", { group: "nha-o" }], ["project", "projects", { sector: "residential", type: "can-ho" }]]) {
    const page = { id: "bai-moi", slugVi: "bai-moi", title: { vi: "TênVừaGõ", en: "" }, ...fields };
    const html = renderPreview(type, readFrameSource(KINDS[kind].frame(page)), page, previewContext(content, contact, type, page, { editor: true }), { finish });
    assert.ok(html.includes("TênVừaGõ"), type);
    assert.doesNotMatch(html, /undefined\/|NaN/, type);
  }
});
