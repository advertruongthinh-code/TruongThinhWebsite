import assert from "node:assert/strict";
import test from "node:test";
import { LAYOUTS, layoutErrors } from "../../src/cms/layouts.ts";
import { ratioErrors } from "../../src/cms/ratios.ts";
import { blockTexts, fitCrops, kindOf, layoutChoices, layoutSketch, listedAt, pageMedia, relayout, setPhoto, swapPhoto } from "../../src/cms/page-model.ts";

const item = (n) => ({ image: { mediaId: `m${n}`, crop: [0, 0, 1200, 800] } });
const media = (count) => Array.from({ length: count }, (_, n) => item(n));
const withLayout = (kind, id, blocks) => ({ id: "p", layout: id, blocks });

test("every layout rebuilds to a chain layoutErrors accepts, at its lowest and highest media count", () => {
  for (const [id, { kind, min, max }] of Object.entries(LAYOUTS)) {
    for (const count of new Set([min, Math.min(max, min + 3), max])) {
      const { blocks, error } = relayout(kind, { blocks: [] }, id, media(count));
      assert.equal(error, undefined, `${id} ${count}`);
      assert.deepEqual(layoutErrors(kind, withLayout(kind, id, blocks)).filter((e) => e.level === "shape"), [], `${id} ${count}`);
      assert.equal(pageMedia({ blocks }).length, count, `${id} ${count}`);
      assert.equal(new Set(blocks.map((block) => block.id)).size, blocks.length, `${id} ids`);
    }
  }
});

test("switching layout keeps the text and ids of blocks of the same type, in order", () => {
  const first = relayout("news", { blocks: [] }, "news-2-5", media(3)).blocks;
  first[0].text = { vi: "mở bài", en: "intro" };
  const second = relayout("news", { blocks: first }, "news-6-11", media(7)).blocks;
  assert.equal(second[0].id, first[0].id);
  assert.deepEqual(second[0].text, { vi: "mở bài", en: "intro" });
  assert.equal(second.some((block) => block.type === "quote"), false, "no quote the page did not have");
  const withQuote = relayout("news", { blocks: [...second, { id: "q", type: "quote", text: { vi: "a", en: "b" } }] }, "news-6-11", media(7)).blocks;
  assert.ok(withQuote.some((block) => block.type === "quote"));
});

test("a count the layout cannot hold is an error, not a broken page", () => {
  assert.equal(relayout("news", { blocks: [] }, "news-2-5", media(6)).error, "over-max");
  assert.equal(relayout("news", { blocks: [] }, "news-6-11", media(5)).error, "below-min");
});

test("layoutChoices opens by count and words what is missing or too much (R4)", () => {
  const rows = Object.fromEntries(layoutChoices("news", 5).map((row) => [row.id, row]));
  assert.equal(rows["news-2-5"].open, true);
  assert.equal(rows["news-6-11"].open, false);
  assert.equal(rows["news-6-11"].note, "thêm 1 media để mở");
  assert.equal(layoutChoices("news", 7).find((row) => row.id === "news-2-5").note, "bớt 2 media hoặc chọn layout lớn hơn");
  assert.equal(layoutChoices("news", 1).find((row) => row.id === "news-2-5").open, true, "the lowest layout always opens");
  assert.equal(kindOf("project"), "projects");
});

test("layoutSketch draws the chain with real frame counts, clamped into the layout, without the shared end blocks (R4)", () => {
  const two = layoutSketch("news-2-5", 2, false);
  assert.deepEqual(two.map((block) => block.type), ["paragraph", "media-single", "paragraph", "media-single"], "the empty pair drops with its paragraph");
  assert.deepEqual(layoutSketch("news-6-11", 3, false).filter((block) => block.frames).map((block) => block.frames), [1, 2, 1, 2], "below min draws the minimum");
  assert.equal(layoutSketch("news-6-11", 6, false).some((block) => block.type === "quote"), false);
  assert.equal(layoutSketch("news-6-11", 6, true).some((block) => block.type === "quote"), true);
  assert.equal(layoutSketch("project-4-5", 4, false).some((block) => ["project-slider", "cta-arrow", "contact-quick"].includes(block.type)), false);
  assert.deepEqual(layoutSketch("news-2-5", 9, false), layoutSketch("news-2-5", 5, false), "above max draws the maximum");
  assert.equal(layoutSketch("news-12-16", 13, false).filter((block) => block.type === "media-pair").at(-1).extra, "right-large");
  for (const id of Object.keys(LAYOUTS)) for (let count = 0; count <= 40; count += 1) assert.ok(layoutSketch(id, count, true).length > 0, `${id} at ${count}`);
});

test("fitCrops gives a new placement a centred crop at the nearest allowed ratio, one ratio per equal pair", async () => {
  const mediaById = new Map([["m0", { id: "m0", width: 3000, height: 2000, source: "upload" }], ["m1", { id: "m1", width: 2000, height: 3000, source: "upload" }]]);
  const blocks = [{ id: "a", type: "media-pair", layout: "equal", images: [{ mediaId: "m0" }, { mediaId: "m1" }] }];
  const data = { id: "p", blocks };
  fitCrops("news", data, mediaById);
  const [one, two] = blocks[0].images;
  assert.deepEqual(one.crop, [0, 0, 3000, 2000]);
  assert.equal(two.crop[2] / two.crop[3] > 1.4, true, "the second image follows the pair's 3:2");
  assert.deepEqual(ratioErrors("news", data, mediaById, "p"), []);
});

test("setPhoto writes the kept point of a photo to the page and to its list, beside the crop", () => {
  const photo = { mediaId: "a", crop: [0, 0, 3, 2] };
  const data = { blocks: [{ type: "hero-project", image: photo }] };
  const media = [{ image: { ...photo } }];
  setPhoto({ data, media }, 0, 0, { focal: { x: 20, y: 70 } });
  assert.deepEqual([data.blocks[0].image, media[0].image], [{ ...photo, focal: { x: 20, y: 70 } }, { ...photo, focal: { x: 20, y: 70 } }]);
});

test("swapPhoto puts another media at one place of the page and of its list; blocks that do not follow the list have no such place", () => {
  const photos = ["a", "b", "c"].map((mediaId) => ({ mediaId, crop: [0, 0, 3, 4] }));
  const data = { blocks: [{ type: "media-text", image: photos[0] }, { type: "media-pair", images: [photos[1], photos[2]] }] };
  const media = photos.map((image) => ({ image: { ...image } }));
  assert.equal(listedAt({ data, media }, 1, 1), 2);
  assert.equal(listedAt({ data, media: media.slice(1) }, 1, 1), -1);
  swapPhoto({ data, media }, 1, 1, "d");
  swapPhoto({ data, media }, 0, 0, "e");
  const ids = (list) => list.map(({ image }) => image.mediaId);
  assert.deepEqual([ids(pageMedia(data)), ids(media)], [["e", "b", "d"], ["e", "b", "d"]]);
  assert.deepEqual(data.blocks[1].images[1], { mediaId: "d" }, "without the crop of the photo before it");
});

test("at the frame of one media a video takes the place of a photo, and a photo that of the video", () => {
  const data = { blocks: [{ type: "media-text", image: { mediaId: "a" } }, { type: "media-single", position: "wide", image: { mediaId: "b", crop: [0, 0, 3, 2] } }] };
  const media = structuredClone(pageMedia(data));
  const frame = { type: "media-single", position: "wide" };
  swapPhoto({ data, media }, 1, 0, "film", "video");
  assert.deepEqual([data.blocks[1], media[1]], [{ ...frame, video: { mediaId: "film" } }, { video: { mediaId: "film" } }]);
  assert.equal(listedAt({ data, media }, 1, 0), 1);
  swapPhoto({ data, media }, 1, 0, "c");
  assert.deepEqual([data.blocks[1], media[1]], [{ ...frame, image: { mediaId: "c" } }, { image: { mediaId: "c" } }]);
  assert.deepEqual(media[0], { image: { mediaId: "a" } });
});

test("a photo that the page has at another place changes places with the one there", () => {
  const photos = ["a", "b", "c"].map((mediaId) => ({ mediaId, crop: [0, 0, 3, 4] }));
  const data = { blocks: [{ type: "media-text", image: photos[0] }, { type: "media-pair", images: [photos[1], photos[2]] }] };
  const media = photos.map((image) => ({ image: { ...image } }));
  swapPhoto({ data, media }, 0, 0, "c");
  for (const list of [pageMedia(data), media]) assert.deepEqual(list, ["c", "b", "a"].map((mediaId) => ({ image: mediaId === "b" ? photos[1] : { mediaId } })));
});

test("blockTexts lists every vi/en text of a block and skips images", () => {
  const found = blockTexts({ type: "facts-grid", items: [{ label: { vi: "a", en: "b" }, text: { vi: "c", en: "d" } }], image: { altVi: "x", altEn: "y" } });
  assert.deepEqual(found.map(({ path }) => path.join(".")), ["items.0.label", "items.0.text"]);
});

test("relayout answers an error, not a throw, for the legacy layout", () => {
  assert.equal(relayout("news", { blocks: [] }, "legacy", []).error, "layout-unknown");
});

test("a video outside a single-media frame is an error, never dropped", () => {
  const video = { video: { mediaId: "clip-01" } };
  assert.equal(relayout("news", { blocks: [] }, "news-2-5", [item(0), item(1), item(2), video]).error, "video-slot", "a single frame beside a text is not a wide one");
  assert.equal(relayout("news", { blocks: [] }, "news-2-5", [video, item(1), item(2)]).error, undefined, "a video in the first single frame is fine");
  const inPair = relayout("news", { blocks: [] }, "news-2-5", [item(0), video, item(2), item(3), item(4)]);
  assert.equal(inPair.error, "video-slot");
});
