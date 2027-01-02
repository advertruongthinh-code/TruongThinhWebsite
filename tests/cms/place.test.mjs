import assert from "node:assert/strict";
import test from "node:test";
import { mediaPlaces } from "../../src/cms/media-ref.ts";
import { placeOf } from "../../src/cms/place.ts";

const photo = (mediaId) => ({ mediaId });

test("every photo of a record is given with its place", () => {
  const places = (type, data) => mediaPlaces(type, data).map(({ ref, place }) => [ref.mediaId, place]);
  const blocks = [{ type: "paragraph", text: { vi: "a", en: "a" } }, { type: "media-single", image: photo("a") }, { type: "media-single", video: photo("b") }, { type: "media-pair", images: [photo("c"), photo("d")] }];
  assert.deepEqual(places("project", { cover: photo("a"), blocks, card: { media: [photo("c"), photo("a")] } }), [
    ["a", { field: "cover" }],
    ["a", { block: 1, nth: 0 }],
    ["b", { block: 2, nth: 0 }],
    ["c", { block: 3, nth: 0 }],
    ["d", { block: 3, nth: 1 }],
    ["c", { field: "card", nth: 0 }],
    ["a", { field: "card", nth: 1 }],
  ]);
  assert.deepEqual(places("page-copy", { slots: { "hero.title": { vi: "a", en: "a" }, "dich-vu.image-1": photo("a"), "dich-vu.image-2": {} } }), [["a", { block: "dich-vu.image-1", nth: 0 }]]);
  assert.deepEqual(places("hero-slide", photo("a")), [["a", { block: "focal" }]]);
  assert.deepEqual(places("client-logo", photo("a")), [["a", { block: "logo" }]]);
  assert.deepEqual(places("advertising-card", { mediaItems: [photo("a"), photo("b")] }), [["a", { block: "mediaItems", nth: 0 }], ["b", { block: "mediaItems", nth: 1 }]]);
});

test("an input leads to its place on the page, its English half to the same one", () => {
  assert.deepEqual(placeOf("news", "blocks.12.items.0.text.en"), { block: 12, field: "blocks.12.items.0.text.en" });
  assert.deepEqual(placeOf("news", "description.en"), { block: "description", field: "description.en" });
  assert.deepEqual(placeOf("news", "slugEn"), { field: "slugEn" });
  assert.deepEqual(placeOf("advertising-card", "description.en"), { block: "description", field: "description.en" });
  assert.deepEqual(placeOf("advertising-card", "mediaItems.2"), { block: "mediaItems", nth: 2, field: "mediaItems.2" });
  assert.deepEqual(placeOf("advertising-card", "tagIds"), { field: "tagIds" });
  assert.deepEqual(placeOf("project", "title.en"), { block: "title", field: "title.en" });
  assert.deepEqual(placeOf("page-copy", "hero.title.en"), { block: "hero.title", field: "hero.title.en" });
  assert.deepEqual(placeOf("contact", "cta.home-1"), { block: "cta.home-1", field: "cta.home-1" });
  assert.deepEqual(placeOf("menu", "groups.1.title.en"), { block: "groups.1", field: "groups.1.title.en" });
  assert.deepEqual(placeOf("menu", "groups.1.items.3.label"), { block: "groups.1.items.3", field: "groups.1.items.3.label" });
  assert.deepEqual(placeOf("client-logo", "en"), { block: "logo", field: "en" });
  assert.deepEqual(placeOf("hero-slide", "en"), { block: "focal", field: "en" });
});
