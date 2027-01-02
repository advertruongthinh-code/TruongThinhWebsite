// The changes of clusters and products (advertising-taxonomy R2, R4) on the taxonomy and the cards of the repo.
import assert from "node:assert/strict";
import test from "node:test";
import { cardsLeft, changed, linksOf, pooled, repoTaxonomy } from "../../src/cms/taxonomy.ts";
import { ADVERTISING_MEDIA_MANIFEST } from "../../src/site/advertising-products/media-manifest.mjs";

const pool = pooled(ADVERTISING_MEDIA_MANIFEST.map(({ id, productIds, media }) => ({ id, products: JSON.stringify(productIds), width: media.width, height: media.height })));
const idsIn = ({ products }, cluster) => products.filter((product) => product.cluster === cluster).map(({ id }) => id);
const code = (expected) => (error) => error.code === expected;
const WORDS = { labelVi: "Biển mica", labelEn: "Acrylic signs", introVi: "Biển mica cho cửa hàng.", introEn: "Acrylic signs for shops.", slugVi: "bien-mica", slugEn: "acrylic-signs" };

test("a new name changes the name alone: the id, the link and the title of the page stay", () => {
  const next = changed(repoTaxonomy, { op: "rename", id: "signage/raised-letters", words: { labelVi: " Chữ nổi  và logo ", labelEn: "Raised letters and logos" } });
  const [before, after] = [repoTaxonomy, next].map(({ products }) => products.find(({ id }) => id === "signage/raised-letters"));
  assert.deepEqual(after, { ...before, labelVi: "Chữ nổi và logo", labelEn: "Raised letters and logos" });
  assert.deepEqual(next.clusters, repoTaxonomy.clusters);
  const cluster = changed(repoTaxonomy, { op: "rename", id: "signage", words: { labelVi: "Bảng hiệu", labelEn: "Signs", railVi: "Hiệu", railEn: "Sign" } }).clusters[0];
  assert.deepEqual(cluster, { ...repoTaxonomy.clusters[0], labelVi: "Bảng hiệu", labelEn: "Signs", railVi: "Hiệu", railEn: "Sign" });
  for (const words of [{ labelVi: "A" }, { labelVi: "A", labelEn: " " }, { labelVi: "A", labelEn: "B", slugVi: "c" }, { labelVi: "A".repeat(81), labelEn: "B" }, { labelVi: "\u200b", labelEn: "B" }, { labelVi: "A\u0000", labelEn: "B" }, null]) {
    assert.throws(() => changed(repoTaxonomy, { op: "rename", id: "signage/raised-letters", words }), code("shape"), JSON.stringify(words));
  }
  assert.throws(() => changed(repoTaxonomy, { op: "rename", id: "signage/none", words: { labelVi: "A", labelEn: "B" } }), code("not-found"));
});

test("a product moves among those of its cluster, a cluster among the clusters, and neither past the end", () => {
  const [first, second, third] = idsIn(repoTaxonomy, "signage");
  assert.deepEqual(idsIn(changed(repoTaxonomy, { op: "move", id: second, step: -1 }), "signage").slice(0, 3), [second, first, third]);
  assert.deepEqual(idsIn(changed(repoTaxonomy, { op: "move", id: second, step: 1 }), "signage").slice(0, 3), [first, third, second]);
  assert.deepEqual(changed(repoTaxonomy, { op: "move", id: "signage", step: 1 }).clusters.map(({ id }) => id).slice(0, 2), ["displays-booths", "signage"]);
  for (const [id, step] of [[first, -1], ["signage", -1], ["mobile-retail", 1]]) assert.throws(() => changed(repoTaxonomy, { op: "move", id, step }), code("shape"));
  assert.throws(() => changed(repoTaxonomy, { op: "move", id: first, step: 2 }), code("shape"));
});

test("a new product is the last of its cluster, and its link is one that no page has or had", () => {
  const next = changed(repoTaxonomy, { op: "add", cluster: "signage", words: WORDS });
  assert.deepEqual(next.products.at(-1), { id: "signage/acrylic-signs", cluster: "signage", ...WORDS });
  assert.equal(cardsLeft(pool, "signage/acrylic-signs"), 5);
  assert.equal(cardsLeft(pool, "signage/raised-letters"), 0);
  for (const slug of ["chu-noi", "bang-hieu-quang-cao", "quay-ban-hang-di-dong"]) assert.throws(() => changed(repoTaxonomy, { op: "add", cluster: "signage", words: { ...WORDS, slugVi: slug } }), code("slugVi"), slug);
  assert.throws(() => changed(repoTaxonomy, { op: "add", cluster: "signage", words: { ...WORDS, slugEn: "carts" } }), code("slugEn"));
  assert.throws(() => changed(repoTaxonomy, { op: "add", cluster: "signage", words: { ...WORDS, slugVi: "Biển mica" } }), code("shape"));
  assert.throws(() => changed(repoTaxonomy, { op: "add", cluster: "none", words: WORDS }), code("not-found"));
});

test("a product that changes cluster keeps its id and remembers the clusters it left, but not the one it is in", () => {
  const id = "signage/raised-letters";
  const move = (from, cluster) => changed(from, { op: "transfer", id, cluster }, pool);
  const there = move(repoTaxonomy, "office-signs");
  assert.equal(idsIn(there, "office-signs").at(-1), id);
  assert.deepEqual(there.products.at(-1).was, ["signage"]);
  assert.deepEqual(move(there, "signage").products.at(-1).was, ["office-signs"]);
  assert.deepEqual(move(move(there, "led-displays"), "office-signs").products.at(-1).was, ["signage", "led-displays"]);
  assert.throws(() => move(there, "office-signs"), code("shape"));
  assert.deepEqual(linksOf(there.products.at(-1), there.clusters.find(({ id: cluster }) => cluster === "office-signs")), { vi: "/advertising-products/bien-van-phong/chu-noi/", en: "/en/advertising-products/office-signs/raised-letters/" });
});

test("a product stays where its cluster would be without cards of one frame", () => {
  assert.throws(() => changed(repoTaxonomy, { op: "transfer", id: "mobile-retail/carts", cluster: "signage" }, pool), (error) => error.code === "pool-min" && error.missing.length === 4);
  const free = repoTaxonomy.products.filter(({ id, cluster }) => {
    try { return changed(repoTaxonomy, { op: "transfer", id, cluster: cluster === "signage" ? "office-signs" : "signage" }, pool); } catch { return false; }
  });
  assert.equal(free.length, repoTaxonomy.products.length - 1);
});
