// "Thay ở chỗ này", "Thay ở mọi chỗ đang dùng" (cms-editor-media R1): another media in the place of one, in a record.
import assert from "node:assert/strict";
import test from "node:test";
import { pageMedia } from "../../src/cms/page-model.ts";
import { putMedia, takesMedia, whereUsed } from "../../src/cms/replace-media.ts";

const photo = (id) => ({ id, kind: "image", source: "r2", width: 3000, height: 2000 });
const film = (id, width = 1920, height = 1080) => ({ id, kind: "video", posterId: `${id}-poster`, width, height });
const library = new Map([photo("old"), photo("new"), photo("other"), film("film"), film("tall", 1080, 1920)].map((media) => [media.id, media]));
const ref = (mediaId, crop = [0, 0, 3000, 2000]) => ({ mediaId, crop });
const open = (type, data) => ({ record: { type, id: data.id }, data, media: ["news", "project"].includes(type) ? pageMedia(data) : null, mediaById: library });
const replace = (draft, id, places = whereUsed(draft, "old")) => putMedia(draft, places, library.get(id));
const project = () => open("project", {
  id: "p", cover: ref("old"),
  blocks: [{ type: "media-single", position: "wide", image: ref("old") }, { type: "media-pair", layout: "equal", images: [ref("other"), ref("old")] }],
  card: { width: 1, height: 1, media: [ref("other", [0, 0, 2000, 2000]), ref("old", [0, 0, 2000, 2000])] },
});

test("a page: every place of the photo gets the new one in the frame of that place, and the media list follows", () => {
  const draft = project();
  assert.equal(whereUsed(draft, "old").length, 3, "the card of a project follows its page, it is no place of its own");
  replace(draft, "new");
  const { cover, blocks, card } = draft.data;
  assert.deepEqual([cover.mediaId, blocks[0].image.mediaId, ...blocks[1].images.map(({ mediaId }) => mediaId)], ["new", "new", "other", "new"]);
  assert.deepEqual(draft.media.map(({ image }) => image.mediaId), ["new", "other", "new"]);
  assert.deepEqual(blocks[0].image.crop, [0, 0, 3000, 2000]);
  assert.deepEqual(card.media, [ref("other", [0, 0, 2000, 2000]), ref("new", [500, 0, 2000, 2000])], "the photo has left the page, so its card shows the new one in its own frame");
});

test("one place of a page: the others and the card keep the photo", () => {
  const draft = project();
  replace(draft, "new", [{ block: 1, nth: 1 }]);
  assert.deepEqual(whereUsed(draft, "old"), [{ field: "cover" }, { block: 0, nth: 0 }]);
  assert.equal(draft.data.card.media[1].mediaId, "old");
});

test("a photo that has left the page and is in the card already is in it once", () => {
  const draft = project();
  draft.data.card.media[0] = ref("new", [0, 0, 2000, 2000]);
  replace(draft, "new");
  assert.deepEqual(draft.data.card.media.map(({ mediaId }) => mediaId), ["new"]);
});

test("a placeholder that a card has more than once leaves one photo there", () => {
  const draft = project();
  draft.data.card.media = [ref("old"), ref("other"), ref("old")];
  replace(draft, "new");
  assert.deepEqual(draft.data.card.media.map(({ mediaId }) => mediaId), ["new", "other"]);
});

test("a video goes only where the frame takes one", () => {
  const draft = project();
  const [cover, wide, pair] = whereUsed(draft, "old");
  const takes = (place, id) => takesMedia(draft, place, library.get(id));
  assert.deepEqual([takes(cover, "film"), takes(wide, "film"), takes(pair, "film"), takes(wide, "tall"), takes(pair, "new")], [false, true, false, false, true]);
  replace(draft, "film", [wide]);
  assert.deepEqual([draft.data.blocks[0].image, draft.data.blocks[0].video, draft.media[0]], [undefined, { mediaId: "film" }, { video: { mediaId: "film" } }]);
  replace(draft, "new", [{ block: 0, nth: 0 }]);
  assert.deepEqual([draft.data.blocks[0].image.mediaId, draft.data.blocks[0].video, draft.media[0].video], ["new", undefined, undefined]);
  assert.equal(takesMedia(draft, pair, { ...photo("logo"), mime: "image/svg+xml" }), false);
});

test("a card, a hero slide and a slot of a standard page", () => {
  const card = open("advertising-card", { id: "c", coverMediaId: "old", media: ref("old", [0, 0, 2000, 2000]), mediaItems: [{ id: "old", kind: "image", ...ref("old", [0, 0, 2000, 2000]) }] });
  assert.deepEqual(whereUsed(card, "old"), [{ block: "mediaItems", nth: 0 }], "its cover is a copy");
  assert.deepEqual([takesMedia(card, { block: "mediaItems", nth: 0 }, film("square", 1000, 1000)), takesMedia(card, { block: "mediaItems", nth: 0 }, film("film"))], [true, false]);
  replace(card, "new");
  assert.deepEqual([card.data.coverMediaId, card.data.media.mediaId, card.data.mediaItems[0].crop], ["new", "new", [500, 0, 2000, 2000]]);

  const slide = open("hero-slide", { id: "home-a", page: "home", focal: { x: 1, y: 2 }, altVi: "Cũ", src: "/cu.webp", ...ref("old") });
  replace(slide, "new");
  assert.deepEqual(slide.data, { id: "home-a", page: "home", focal: { x: 1, y: 2 }, phoneMove: undefined, mediaId: "new" });

  const page = open("page-copy", { id: "home", slots: { "dich-vu.title": { vi: "Dịch vụ" }, "dich-vu.image-2": ref("old"), "dich-vu.image-3": ref("other") } });
  replace(page, "new");
  assert.equal(page.data.slots["dich-vu.image-2"].mediaId, "new");
  assert.equal(page.data.slots["dich-vu.image-3"].mediaId, "other");
});

test("a logo with another drawing keeps its names", () => {
  const draft = { record: { type: "client-logo", id: "bcj" }, data: { id: "bcj", name: "BCJ", nameEn: "BCJ Ltd", mediaId: "old", src: "/v/k/old.svg", viewBox: "0 0 1 1" }, media: null, mediaById: new Map() };
  putMedia(draft, [{}], { id: "new", kind: "image", mime: "image/svg+xml" });
  assert.deepEqual(draft.data, { id: "bcj", name: "BCJ", nameEn: "BCJ Ltd", mediaId: "new" });
});
