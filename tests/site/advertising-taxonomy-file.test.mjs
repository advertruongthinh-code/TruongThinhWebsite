// The site built on clusters and products that the CMS changed (advertising-taxonomy R2, R4, R5).
// catalog.mjs reads the file when it loads, so every taxonomy is its own process.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { changed, pooled, repoTaxonomy } from "../../src/cms/taxonomy.ts";
import { ADVERTISING_MEDIA_MANIFEST } from "../../src/site/advertising-products/media-manifest.mjs";

const root = fileURLToPath(new URL("../../", import.meta.url));
const cards = pooled(ADVERTISING_MEDIA_MANIFEST.map(({ productIds, media }) => ({ products: JSON.stringify(productIds), width: media.width, height: media.height })));
const LETTERS = "signage/raised-letters";
const SCRIPT = `const { ADVERTISING_CARDS: cards, ADVERTISING_CATEGORIES: categories, ADVERTISING_PAGES: pages } = await import("./src/site/advertising-products/catalog.mjs");
const { redirectsFile } = await import("./scripts/site/redirects.mjs");
const { loadBlockContent } = await import("./scripts/site/content-files.mjs");
console.log(JSON.stringify({ pages, categories, clusters: cards.filter((card) => card.productIds.includes("${LETTERS}")).map(({ clusterIds }) => clusterIds), redirects: redirectsFile(loadBlockContent("src/site")) }));`;

function site(t, ...changes) {
  const dir = mkdtempSync(path.join(tmpdir(), "ad-taxonomy-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  cpSync(path.join(root, "src/site/content"), dir, { recursive: true });
  const taxonomy = changes.reduce((from, change) => changed(from, change, cards), repoTaxonomy);
  writeFileSync(path.join(dir, "advertising-taxonomy.json"), JSON.stringify(taxonomy));
  const { redirects, ...built } = JSON.parse(execFileSync(process.execPath, ["--input-type=module", "-e", SCRIPT], { cwd: root, env: { ...process.env, TT_CONTENT_DIR: dir }, encoding: "utf8", maxBuffer: 50_000_000 }));
  const to = new Map(redirects.trim().split("\n").map((line) => line.split(" ")).reverse()); // the first line of a path counts
  const live = new Set(built.pages.flatMap(({ vi, en }) => [`/advertising-products/${vi}/`, `/en/advertising-products/${en}/`]));
  for (const [from, target] of to) {
    assert.ok(!to.has(target), `${from} goes to ${target}, which goes on`);
    assert.ok(!live.has(from), `${from} has a page and redirects`);
    if (/^(?:\/en)?\/advertising-products\/(?!p\/)./.test(target)) assert.ok(live.has(target), `${from} goes to ${target}, which has no page`);
  }
  return { ...built, page: (id) => built.pages.find(({ filter }) => filter === id), to: (from) => to.get(from) };
}
const transfer = (cluster) => ({ op: "transfer", id: LETTERS, cluster });
const words = { labelVi: "Biển mica", labelEn: "Acrylic signs", introVi: "Biển mica.", introEn: "Acrylic signs.", slugVi: "bien-mica", slugEn: "acrylic-signs" };

test("a new name shows on the page, its link and title stay, and a new product waits for its cards", (t) => {
  const { page, pages, categories } = site(t, { op: "rename", id: LETTERS, words: { labelVi: "Chữ nổi và logo", labelEn: "Letters and logos" } },
    { op: "rename", id: "signage", words: { labelVi: "Biển hiệu", labelEn: "Signs", railVi: "Biển", railEn: "Signs" } }, { op: "move", id: "signage", step: 1 },
    { op: "add", cluster: "mobile-retail", words });
  const before = repoTaxonomy.products.find(({ id }) => id === LETTERS);
  assert.deepEqual([page(LETTERS).labelVi, page(LETTERS).vi, page(LETTERS).titleVi], ["Chữ nổi và logo", "bang-hieu-quang-cao/chu-noi", before.titleVi]);
  assert.deepEqual(categories.slice(0, 2).map(({ slug, titleVi }) => [slug, titleVi]), [["displays-booths", "Trưng bày"], ["signage", "Biển"]]);
  // Nor does the only other product of its cluster get a page beside the page of the cluster.
  assert.equal(pages.length, 29);
  assert.equal(page("mobile-retail/carts"), undefined);
});

test("the links a product leaves behind go straight to its page of today, and those of the old site with them", (t) => {
  const once = site(t, transfer("office-signs"));
  assert.equal(once.page(LETTERS).vi, "bien-van-phong/chu-noi");
  assert.ok(once.clusters.every((ids) => ids.includes("office-signs")));
  for (const old of ["/advertising-products/bang-hieu-quang-cao/chu-noi/", "/vi/advertising-products/bang-hieu-quang-cao/chu-noi/", "/mica"]) assert.equal(once.to(old), "/advertising-products/bien-van-phong/chu-noi/", old);
  assert.equal(once.to("/en/advertising-products/signage/raised-letters/"), "/en/advertising-products/office-signs/raised-letters/");
  const twice = site(t, transfer("office-signs"), transfer("led-displays"));
  for (const old of ["bang-hieu-quang-cao", "bien-van-phong"]) assert.equal(twice.to(`/advertising-products/${old}/chu-noi/`), "/advertising-products/man-hinh-bang-led/chu-noi/");
  const back = site(t, transfer("office-signs"), transfer("signage"));
  assert.equal(back.page(LETTERS).vi, "bang-hieu-quang-cao/chu-noi");
  assert.equal(back.to("/advertising-products/bien-van-phong/chu-noi/"), "/advertising-products/bang-hieu-quang-cao/chu-noi/");
});
