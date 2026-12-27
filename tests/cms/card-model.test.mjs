// Edits of an Advertising card (cms-editor-media R6): node --test tests/cms/card-model.test.mjs
import assert from "node:assert/strict";
import test from "node:test";
import { addProjectMedia, projectFrame, setProjectFrame, addCardMedia, centredCrop, frameOf, setCardCrop, setProjectCrop, setCardFrame, setCardMedia, setCardProducts, swapCardMedia } from "../../src/cms/card-model.ts";
import { fullErrors, pageMediaIds, shapeErrors } from "../../src/cms/contract.ts";
import { wireData } from "../../src/cms/draft-session.ts";
import { explain } from "../../src/cms/errors-vi.ts";
import { materialize } from "../../src/cms/media-ref.ts";
import { snapshotToFiles } from "../../src/cms/projection.ts";
import { validateAdvertisingMediaPool } from "../../src/site/advertising-products/media-contract.mjs";
import { ADVERTISING_TAG_REGISTRY } from "../../src/site/advertising-products/photo-tags.mjs";
import { ADVERTISING_CLUSTERS, ADVERTISING_PRODUCTS } from "../../src/site/advertising-products/taxonomy.mjs";
import { seed } from "./seed.mjs";

const { records, ctx } = seed();
const cards = () => structuredClone(records.filter(({ type }) => type === "advertising-card").map(({ data }) => data));
const TYPE = "advertising-card";
const photo = (id, width, height, more) => ({ id, kind: "image", source: "r2", hash: `sha256:${id}`, bytes: 1, mime: "image/jpeg", width, height, altVi: `Ảnh ${id}`, altEn: `Photo ${id}`, tags: [], ...more });
const library = new Map([...ctx.mediaById, ...[photo("one", 4000, 3001), photo("two", 3001, 4000), photo("bare", 900, 900, { altEn: "" })].map((media) => [media.id, media])]);
// What the Worker stores for an edited card, and what it says about it.
async function saved(data) {
  const wire = wireData(TYPE, data);
  assert.deepEqual(await shapeErrors(TYPE, wire, { id: data.id, mediaById: library }), []);
  const stored = (await materialize(TYPE, wire, library)).data;
  return { stored, told: (await fullErrors(TYPE, stored, { id: data.id, mediaById: library })).map((error) => explain(error)) };
}
const fresh = (edit = () => {}) => {
  const data = { id: "moi", productIds: ["signage/light-boxes"], tagIds: ["variant-halo-lightbox"], titleVi: "Hộp đèn", titleEn: "Light box", descriptionVi: "Chữ", descriptionEn: "Text" };
  edit(data);
  return data;
};

test("a card edited and saved keeps what its media are, not only where they come from", async () => {
  const [card] = cards().filter(({ mediaItems }) => mediaItems.length > 1);
  const { stored, told } = await saved({ ...card, titleVi: "Tên mới" });
  assert.deepEqual(stored, { ...card, titleVi: "Tên mới" });
  assert.deepEqual(told, []);
});

test("a new card with media of the library is complete, and the site can build it", async () => {
  const card = fresh((data) => { addCardMedia(data, library.get("one")); addCardMedia(data, library.get("two")); });
  assert.equal(card.coverMediaId, "one");
  assert.deepEqual(card.mediaItems.map(({ crop }) => crop[2] / crop[3]), [4 / 3, 4 / 3], "the second takes the frame of the first");
  const { stored, told } = await saved(card);
  assert.deepEqual(told, []);
  const files = snapshotToFiles({ records: { [TYPE]: [...cards(), stored], "home-projects": [{ ids: [] }], menu: [{ groups: [] }], contact: [{}] } }, { mediaOrigin: "https://media.example" });
  validateAdvertisingMediaPool(files["advertising-cards.json"], { tagRegistry: ADVERTISING_TAG_REGISTRY, clusters: ADVERTISING_CLUSTERS, products: ADVERTISING_PRODUCTS });
});

test("a file of the repo taken out of a card and put back passes too", async () => {
  const [card] = cards();
  const media = library.get(card.mediaItems[0].mediaId);
  setCardMedia(card, []);
  assert.equal(card.media, undefined);
  addCardMedia(card, { ...media, hash: `sha256:${"a".repeat(64)}` });
  assert.deepEqual((await saved(card)).told, []);
});

test("centredCrop is the ratio exactly, as large as fits and inside the media", () => {
  assert.deepEqual(centredCrop({ width: 4000, height: 3001 }, [3, 2]), [1, 168, 3999, 2666]);
  assert.deepEqual(centredCrop({ width: 1200, height: 1200 }, [3, 4]), [150, 0, 900, 1200]);
});

test("a new frame moves every media and drops the framing tag", async () => {
  const [card] = cards().filter(({ mediaItems }) => mediaItems.length > 1);
  setCardFrame(card, [2, 3], library);
  assert.deepEqual(frameOf(card.mediaItems), [2, 3]);
  assert.ok(card.mediaItems.every(({ crop }) => crop[2] * 3 === crop[3] * 2));
  assert.deepEqual(card.media.crop, card.mediaItems[0].crop);
  const { stored, told } = await saved(card);
  assert.deepEqual(told, []);
  const [built] = snapshotToFiles({ records: { [TYPE]: [stored], "home-projects": [{ ids: [] }], menu: [{ groups: [] }], contact: [{}] } })["advertising-cards.json"];
  assert.ok(built.tagIds.includes("format-portrait") && !built.tagIds.includes("format-landscape"));
});

test("a card says what it lacks: media, cover, tag, a second alt, one frame", async () => {
  const says = async (edit) => (await saved(fresh(edit))).told.map(({ text, field }) => [text, field]);
  assert.deepEqual(await says(() => {}), [["Card chưa có media.", "mediaItems"]]);
  const two = (data) => { addCardMedia(data, library.get("one")); addCardMedia(data, library.get("two")); };
  assert.deepEqual(await says((data) => { two(data); setCardMedia(data, data.mediaItems.slice(1)); }), [["Chưa chọn ảnh bìa.", "mediaItems"]]);
  assert.deepEqual(await says((data) => { two(data); data.tagIds = undefined; }), [["Chưa chọn tag.", "tagIds"]]);
  assert.deepEqual(await says((data) => addCardMedia(data, library.get("bare"))), [["Media thiếu mô tả (alt).", "mediaItems"]]);
  assert.deepEqual(await says((data) => { two(data); data.mediaItems[1].crop = [0, 0, 3000, 3000]; }), [["Các media chưa cùng khung card. Bấm lại một khung để đưa mọi media về khung đó.", "frame"]]);
});

test("two media with the same alt are named", async () => {
  library.set("same", photo("same", 2000, 1500, { altVi: "Ảnh one" }));
  const { told } = await saved(fresh((data) => { addCardMedia(data, library.get("one")); addCardMedia(data, library.get("same")); }));
  assert.deepEqual(told.map(({ text }) => text), ["Hai media trùng mô tả ảnh: one và same."]);
});

test("a main product of another cluster takes the card there; one of the same cluster keeps its group", () => {
  const card = cards().find(({ productIds, category }) => productIds[0].startsWith("signage/") && category);
  const { category } = card;
  setCardProducts(card, ["signage/raised-letters", "signage/light-boxes"]);
  assert.equal(card.category, category);
  setCardProducts(card, ["mobile-retail/carts"]);
  assert.equal(card.category, undefined);
});

// cms-editor-media R7
test("a crop goes to one media of a card, and to the cover copy when it is the cover's; a photo from before the CMS is its original then", () => {
  const items = [{ id: "a", mediaId: "a", src: "old.webp", legacySrc: "old.webp" }, { id: "b", mediaId: "b", crop: [0, 0, 20, 20] }];
  const card = { coverMediaId: "a", mediaItems: items, media: { mediaId: "a" } };
  setCardCrop(card, "a", [5, 5, 10, 10]);
  assert.deepEqual([card.mediaItems.map(({ crop }) => crop), card.media.crop], [[[5, 5, 10, 10], [0, 0, 20, 20]], [5, 5, 10, 10]]);
  assert.equal(card.mediaItems[0].legacySrc, undefined);
  assert.deepEqual(setProjectCrop({ width: 1, height: 1, media: items }, 0, [5, 5, 10, 10]), { width: 1, height: 1, media: [{ mediaId: "a", crop: [5, 5, 10, 10] }, items[1]] });
});

test("another media takes the place of one, in the frame of the card; in the place of the cover it is the cover", () => {
  const card = { coverMediaId: "a", mediaItems: [{ id: "a", mediaId: "a", crop: [0, 0, 30, 20] }, { id: "b", mediaId: "b", crop: [0, 0, 60, 40] }] };
  const photo = (id) => ({ id, kind: "image", width: 400, height: 400, hash: `sha256:${id}`, source: "r2" });
  swapCardMedia(card, 1, photo("c"));
  assert.deepEqual([card.mediaItems.map(({ id }) => id), card.coverMediaId], [["a", "c"], "a"]);
  swapCardMedia(card, 0, photo("d"));
  assert.deepEqual([card.mediaItems.map(({ id }) => id), card.coverMediaId, card.media.mediaId], [["d", "c"], "d", "d"]);
  assert.deepEqual(card.mediaItems.map(({ crop }) => crop[2] / crop[3]), [1.5, 1.5]);
});

test("a project card made of its page's media passes the contract; its old photos leave with their frame", async () => {
  const { ctx: context, find } = seed();
  const page = find("project", "can-ho-go-soi");
  const card = async () => {
    const { data } = await materialize("project", wireData("project", page), context.mediaById);
    return [...await shapeErrors("project", data, context), ...await fullErrors("project", data, context)].map((error) => explain(error)).filter(({ field }) => field === "card").map(({ text }) => text);
  };
  assert.deepEqual(projectFrame(page.card), [16, 9]);
  const media = [...pageMediaIds(page)].map((id) => context.mediaById.get(id));
  page.card = addProjectMedia(page.card, media[0]);
  assert.equal(page.card.media.length, 3);
  assert.deepEqual(await card(), [], "a new photo fits the frame of the old ones");
  page.card = setProjectFrame(page.card, [2, 3], pageMediaIds(page), context.mediaById);
  assert.deepEqual(page.card.media.map(({ mediaId }) => mediaId), [media[0].id]);
  assert.deepEqual(await card(), ["Card công trình cần ít nhất 2 media."]);
  page.card = addProjectMedia(page.card, media[1]);
  assert.deepEqual(await card(), []);
  page.card = addProjectMedia(undefined, media[0]);
  assert.ok(projectFrame(page.card), "the first photo of a new card chooses the nearest frame");
});
