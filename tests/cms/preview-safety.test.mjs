// Editor preview safety (cms-editor R3, CMS plan E13): a draft string never reaches the preview HTML raw. Every string and number of a post, a
// project and the records of the standard pages is replaced in turn by markup; the draft must either fail shapeErrors (the preview then keeps the old HTML) or be escaped.
import assert from "node:assert/strict";
import test from "node:test";
import { shapeErrors } from "../../src/cms/contract.ts";
import { previewContext, renderCardPreview, renderPreview, renderStandardPreview, standardPageOf, unsafeFields, viewData } from "../../src/cms/preview-data.ts";
import { KINDS } from "../../scripts/site/block-pages.mjs";
import { loadBlockContent } from "../../scripts/site/content-files.mjs";
import { siteRoot } from "../../scripts/site/lib.mjs";
import { buildAdvertisingArtifact } from "../../src/site/advertising-products/catalog.mjs";
import { renderAdvertisingTemplate } from "../../scripts/site/advertising-template.mjs";
import { SLOT_PAGES } from "../../scripts/site/slots.mjs";
import { contact, readFrameSource, readShellSource } from "../../scripts/site/sync-site-menu.mjs";
import { repoPageCopy } from "../../scripts/cms/seed.mjs";
import { filesToRecords } from "../../src/cms/projection.ts";
import { seed } from "./seed.mjs";

const PAYLOAD = '"><img src=x onerror=PWN>';

function* leaves(node, path = []) {
  if (typeof node === "string" || typeof node === "number") yield path;
  else if (node && typeof node === "object") for (const [key, value] of Object.entries(node)) yield* leaves(value, [...path, key]);
}

test("no string of a draft reaches the preview HTML as markup", async () => {
  const content = loadBlockContent(siteRoot);
  const { ctx, find } = seed();
  const finish = { hasFile: () => false, mediaOrigin: "", headInline: "" };
  let rendered = 0;
  for (const [type, kind, pages] of [["news", "news", content.news], ["project", "projects", content.projects]]) {
    for (const { id } of pages.slice(0, 3)) {
      const page = find(type, id);
      for (const path of leaves(page)) {
        const draft = structuredClone(page);
        path.slice(0, -1).reduce((node, key) => node[key], draft)[path.at(-1)] = PAYLOAD;
        let html;
        try {
          const view = await viewData(type, draft, ctx.mediaById);
          if (unsafeFields(view).length || (await shapeErrors(type, view, { id: page.id, mediaById: ctx.mediaById })).length) continue; // the editor keeps the old preview
          const frame = readFrameSource(KINDS[kind].frame(view));
          html = renderPreview(type, frame, view, previewContext(content, contact, type, view), { finish });
        } catch {
          continue; // the build cannot render it at all: nothing reaches the iframe
        }
        rendered += 1;
        assert.ok(!html.includes(PAYLOAD), `${type} ${page.id} ${path.join(".")} reaches the HTML raw`);
      }
    }
  }
  assert.ok(rendered > 100, `${rendered} drafts rendered`);
});

test("no string of a shared record reaches a standard page as markup", async () => {
  const { records: seeded, ctx } = seed();
  const records = [...seeded, ...filesToRecords({ "page-copy.json": repoPageCopy() }).filter(({ type }) => type === "page-copy")];
  const published = (type) => records.filter((record) => record.type === type).map(({ data }) => data);
  const types = ["page-copy", "hero-slide", "home-projects", "menu", "contact", "client-logo"];
  const context = { news: published("news"), projects: published("project"), shared: Object.fromEntries(types.map((type) => [type, published(type)])) };
  assert.deepEqual(unsafeFields(context), [], "the published records pass the check the preview runs on them");
  const finish = { hasFile: () => false, mediaOrigin: "", headInline: "" };
  const reached = new Map();
  for (const type of types) {
    const data = published(type)[0];
    // A page has a hundred slots of two shapes: the first text and the first image stand for the rest.
    if (type === "page-copy") data.slots = Object.fromEntries([Object.entries(data.slots).find(([, slot]) => slot.vi), Object.entries(data.slots).find(([, slot]) => slot.src)]);
    for (const path of leaves(data)) {
      const draft = structuredClone(data);
      path.slice(0, -1).reduce((node, key) => node[key], draft)[path.at(-1)] = PAYLOAD;
      let html;
      try {
        const view = await viewData(type, draft, ctx.mediaById);
        if (unsafeFields(view).length || (await shapeErrors(type, view, { mediaById: ctx.mediaById })).length) continue;
        html = renderStandardPreview(type, readShellSource(SLOT_PAGES[standardPageOf(type, view)]), view, context, { orderScript: "", finish });
      } catch {
        continue;
      }
      reached.set(type, (reached.get(type) ?? 0) + 1);
      assert.ok(!html.includes(PAYLOAD), `${type} ${path.join(".")} reaches the HTML raw`);
    }
  }
  const { template } = renderAdvertisingTemplate(readShellSource("advertising-products/index.html"));
  const { pages } = buildAdvertisingArtifact();
  const [photo] = published("advertising-card");
  const video = structuredClone(photo);
  Object.assign(video.mediaItems[0], { kind: "video", posterSrc: photo.media.src, posterWidth: 1500, posterHeight: 1000 });
  for (const data of [photo, video]) for (const path of leaves(data)) {
    const draft = structuredClone(data);
    path.slice(0, -1).reduce((node, key) => node[key], draft)[path.at(-1)] = PAYLOAD;
    const view = await viewData("advertising-card", draft, ctx.mediaById);
    if (unsafeFields(view).length || (await shapeErrors("advertising-card", view, { mediaById: ctx.mediaById })).length) continue;
    const { html } = renderCardPreview(view, { template, pages }, context, { finish });
    reached.set("advertising-card", (reached.get("advertising-card") ?? 0) + 1);
    assert.ok(!html.includes(PAYLOAD), `card ${path.join(".")} reaches the HTML raw`);
  }
  assert.ok(["page-copy", "menu", "contact", "client-logo", "advertising-card"].every((type) => reached.get(type) > 0), JSON.stringify([...reached]));
});
