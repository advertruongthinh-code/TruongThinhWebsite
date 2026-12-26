// Editor preview parity (cms-editor R3 Gherkin, CMS plan E13): the preview pipeline of the browser (renderBlockPage, finishPage, localeHtml)
// gives the exact HTML the build wrote, for every News post, project and standard page of the repo, in both languages. Run after `pnpm prepare:site`.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { previewContext, previewPath, renderPreview, renderStandardPreview, standardPageOf, viewData } from "../../src/cms/preview-data.ts";
import { KINDS, pageHref } from "../../scripts/site/block-pages.mjs";
import { loadBlockContent } from "../../scripts/site/content-files.mjs";
import { siteRoot } from "../../scripts/site/lib.mjs";
import { headInlineSource } from "../../scripts/site/head-inline-source.mjs";
import { contact, readFrameSource, readShellSource } from "../../scripts/site/sync-site-menu.mjs";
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

test("editor mode only adds data-block-index to block roots", { skip: !existsSync(path.join(out, "index.html")) && "site not built" }, () => {
  const content = loadBlockContent(siteRoot);
  const page = content.news[0];
  const frame = readFrameSource(KINDS.news.frame(page));
  const finish = { hasFile: () => false, mediaOrigin: "", headInline: "" };
  const plain = renderPreview("news", frame, page, previewContext(content, contact, "news", page), { finish });
  const marked = renderPreview("news", frame, page, previewContext(content, contact, "news", page, { editor: true }), { finish });
  assert.equal(marked.replace(/ data-block-index="\d+"/g, ""), plain);
  assert.equal((marked.match(/data-block-index="/g) ?? []).length, page.blocks.length);
});

// The published records as the `context` command answers them, from the seed.
const SHARED = ["page-copy", "hero-slide", "home-projects", "menu", "contact", "client-logo"];
const { records: seeded, ctx } = seed();
const records = [...seeded, ...filesToRecords({ "page-copy.json": repoPageCopy() }).filter(({ type }) => type === "page-copy")];
const published = (type) => records.filter((record) => record.type === type).toSorted((a, b) => a.position - b.position).map(({ data }) => data);
const context = { news: published("news"), projects: published("project"), shared: Object.fromEntries(SHARED.map((type) => [type, published(type)])) };
const orderScript = readFileSync(path.join(siteRoot, "hero-order-inline.js"), "utf8");
const standard = async (type, data, finish, locale = "vi") => {
  const view = await viewData(type, data, ctx.mediaById);
  return renderStandardPreview(type, readShellSource(SLOT_PAGES[standardPageOf(type, view)]), view, context, { locale, orderScript, finish });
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
