// R2 video rungs (cms-plan part 2 K5, task E4): node --test tests/cms/video-ref.test.mjs
import assert from "node:assert/strict";
import test from "node:test";
import { validateAdvertisingCardMedia } from "../../src/site/advertising-products/media-contract.mjs";
import { validateBlockPage } from "../../scripts/site/blocks.mjs";
import { resolveVideoRungs, videoRung } from "../../scripts/site/media-src.mjs";
import { addCardMedia, setCardMedia, videoFrame } from "../../src/cms/card-model.ts";
import { fullErrors, shapeErrors } from "../../src/cms/contract.ts";
import { materialize, variantKey } from "../../src/cms/media-ref.ts";
import { previewSrcs } from "../../src/cms/preview-data.ts";
import { snapshotToFiles } from "../../src/cms/projection.ts";
import { seed } from "./seed.mjs";

const KEY = "e5".repeat(16);
const DIR = `https://media.test/v/${KEY}/`;
const variants = { [KEY]: { kind: "video", rungs: [240, 480, 960, 1920], hasAudio: true } };

test("videoRung: largest rung not above the limit, else the smallest", () => {
  assert.equal(videoRung([240, 480, 960, 1920], 960), 960);
  assert.equal(videoRung([240, 480], 960), 480);
  assert.equal(videoRung([1920], 480), 1920);
});

test("resolveVideoRungs overrides src and cardSrc from the manifest, not what the client sent", () => {
  const card = { kind: "video", hlsSrc: `${DIR}master.m3u8`, src: "https://evil.test/x.mp4", cardSrc: "/x.mp4", posterSrc: `${DIR}p.webp`, width: 1920, height: 1080 };
  const block = { video: { hlsSrc: `${DIR}master.m3u8`, poster: `${DIR}p.webp`, width: 640, height: 360 } };
  resolveVideoRungs({ cards: [{ mediaItems: [card] }], news: [{ blocks: [block] }] }, variants);
  assert.equal(card.src, `${DIR}960.mp4`);
  assert.equal(card.cardSrc, `${DIR}480.mp4`);
  assert.equal(card.hasAudio, true);
  assert.equal(block.video.src, `${DIR}480.mp4`, "640 wide: the 480 rung");
  assert.equal(block.video.cardSrc, undefined, "a block video has no card file");
});

test("a video or its R2 poster without a manifest stops the build naming the key; repo videos are left alone", () => {
  assert.throws(() => resolveVideoRungs([{ hlsSrc: `${DIR}master.m3u8`, width: 10 }], {}), new RegExp(`no video manifest for key ${KEY}`));
  const poster = `https://media.test/v/${"99".repeat(16)}/p.webp`;
  assert.throws(() => resolveVideoRungs([{ hlsSrc: `${DIR}master.m3u8`, poster, width: 10 }], variants), /no manifest for key 9999/);
  const repo = { hlsSrc: "/assets/content/videos/a/master.m3u8", src: "/assets/content/videos/a/960.mp4", width: 1920 };
  resolveVideoRungs([repo], {});
  assert.equal(repo.src, "/assets/content/videos/a/960.mp4");
});

// A News post whose wide frame holds a video (cms-content R5).
function withVideo(change = {}) {
  const { ctx, records } = seed();
  const page = structuredClone(records.find(({ type, data }) => type === "news" && data.blocks.some((block) => block.type === "media-single" && block.position === "wide")).data);
  const block = page.blocks.find((each) => each.type === "media-single" && each.position === "wide");
  const video = { id: "clip-01", kind: "video", source: "r2", hash: "md5:1", mime: "video/mp4", width: 1920, height: 1080, duration: 12, posterId: "bia-01", altVi: "Quay bếp", altEn: "Kitchen clip", tags: [], ...change };
  const poster = { id: "bia-01", kind: "image", source: "r2", hash: "md5:2", mime: "image/jpeg", width: 1600, height: 900, altVi: "Bìa", altEn: "Cover", tags: [] };
  delete block.image;
  block.video = { mediaId: "clip-01", src: "https://evil.test/x.mp4", poster: "/x.webp" };
  return { page, block, ctx: { ...ctx, mediaById: new Map([...ctx.mediaById, [video.id, video], [poster.id, poster]]) }, video, poster };
}

test("a video goes from the media record into the page, the content file of the build and the preview", async () => {
  const { page, ctx, video, poster } = withVideo();
  assert.deepEqual(await shapeErrors("news", page, ctx), []);
  const { data, uses } = await materialize("news", page, ctx.mediaById);
  const stored = data.blocks.find((block) => block.video).video;
  const [key, posterKey] = [await variantKey(video.hash, [0, 0, 1920, 1080]), await variantKey(poster.hash, [0, 0, 1600, 900])];
  assert.deepEqual(stored, { mediaId: "clip-01", hlsSrc: `/v/${key}/master.m3u8`, poster: `/v/${posterKey}/bia-01.webp`, width: 1920, height: 1080, altVi: "Quay bếp", altEn: "Kitchen clip" });
  assert.deepEqual(uses.filter(({ mediaId }) => ["clip-01", "bia-01"].includes(mediaId)).map((use) => use.key), [key, posterKey]);
  const about = async (record) => (await validateBlockPage(record, { checkImage: () => [], projects: ctx.projects, news: ctx.news })).filter((error) => /video/.test(error));
  assert.deepEqual(await about(data), []);

  const [file] = snapshotToFiles({ records: { news: [data], "home-projects": [{ ids: [] }], menu: [{ groups: [] }], contact: [{}] } }, { mediaOrigin: "https://media.test" })["news.json"];
  resolveVideoRungs(file, { [key]: { rungs: [480, 960], hasAudio: false }, [posterKey]: {} });
  const built = file.blocks.find((block) => block.video).video;
  assert.deepEqual([built.src, built.poster], [`https://media.test/v/${key}/960.mp4`, `https://media.test/v/${posterKey}/bia-01.webp`]);
  assert.deepEqual(await about(file), []);

  const shown = previewSrcs("news", structuredClone(data)).blocks.find((block) => block.video).video;
  assert.deepEqual([shown.src, shown.poster], ["/api/admin/media-file?id=clip-01", "/api/admin/media-file?id=bia-01"]);
});

test("a video needs a 16:9 frame of its own, and its two descriptions before it goes live", async () => {
  const codes = async ({ page, ctx }) => (await shapeErrors("news", page, ctx)).map(({ code }) => code);
  assert.deepEqual(await codes(withVideo({ height: 1920 })), ["video-ratio"]);
  const cropped = withVideo();
  cropped.block.video.crop = [0, 0, 4000, 10];
  assert.deepEqual(await codes(cropped), ["crop"]);
  const photo = withVideo();
  photo.block.video = { mediaId: "bia-01" };
  assert.deepEqual(await codes(photo), ["media-kind"]);
  const own = withVideo();
  own.block.video = { src: "/assets/content/x.webp", legacySrc: "/assets/content/x.webp", width: 16, height: 9 };
  assert.deepEqual(await codes(own), ["media-id"]);
  const { page, ctx } = withVideo({ altEn: " " });
  const { data } = await materialize("news", page, ctx.mediaById);
  assert.ok((await validateBlockPage(data, { checkImage: () => [], projects: ctx.projects, news: ctx.news })).some((error) => /video: missing altEn/.test(error)));
});

// An Advertising card with a 16:9 photo and a video (cms-editor-media R6).
function cardWithVideo(change) {
  const { ctx, video, poster } = withVideo(change);
  const photo = { ...poster, id: "anh-01", hash: "md5:3", altVi: "Kệ", altEn: "Shelf" };
  const card = { id: "ke-thu", titleVi: "Kệ", titleEn: "Shelf", descriptionVi: "Kệ", descriptionEn: "Shelf", productIds: ["displays-booths/display-shelves-cabinets"], tagIds: ["use-shop"] };
  addCardMedia(card, video);
  addCardMedia(card, photo);
  return { card, video, poster, ctx: { ...ctx, mediaById: new Map([...ctx.mediaById, [photo.id, photo]]) } };
}

test("a video in an Advertising card reaches the build with its poster, sizes and length; the poster is the picture of the card", async () => {
  const { card, ctx, video, poster } = cardWithVideo();
  assert.deepEqual(await shapeErrors("advertising-card", card, ctx), []);
  const { data, uses } = await materialize("advertising-card", card, ctx.mediaById);
  const [key, posterKey] = [await variantKey(video.hash, [0, 0, 1920, 1080]), await variantKey(poster.hash, [0, 0, 1600, 900])];
  assert.ok([key, posterKey].every((each) => uses.some((use) => use.key === each)), "the card waits for both");
  assert.deepEqual((await fullErrors("advertising-card", data, ctx)).map(({ message }) => message).filter((message) => /media|ratio/i.test(message)), []);

  const [file] = snapshotToFiles({ records: { "advertising-card": [data], "home-projects": [{ ids: [] }], menu: [{ groups: [] }], contact: [{}] } }, { mediaOrigin: "https://media.test" })["advertising-cards.json"];
  resolveVideoRungs(file, { [key]: { rungs: [480, 960], hasAudio: true }, [posterKey]: {} });
  const clip = validateAdvertisingCardMedia(file).mediaItems[0];
  const still = `https://media.test/v/${posterKey}/bia-01.webp`;
  assert.deepEqual(clip, { id: "clip-01", kind: "video", hlsSrc: `https://media.test/v/${key}/master.m3u8`, src: `https://media.test/v/${key}/960.mp4`, cardSrc: `https://media.test/v/${key}/480.mp4`,
    posterSrc: still, posterWidth: 1600, posterHeight: 900, durationSeconds: 12, hasAudio: true, width: 1920, height: 1080, altVi: "Quay bếp", altEn: "Kitchen clip" });
  assert.deepEqual([file.media.src, file.media.width], [still, 1600]);

  const shown = previewSrcs("advertising-card", structuredClone(data)).mediaItems[0];
  assert.deepEqual([shown.src, shown.posterSrc], ["/api/admin/media-file?id=clip-01", "/api/admin/media-file?id=bia-01"]);
});

test("a card takes only a video that has one of its frames, and keeps that frame while the video is in it", async () => {
  const codes = async ({ card, ctx }) => (await shapeErrors("advertising-card", card, ctx)).map(({ code }) => code);
  assert.deepEqual(await codes(cardWithVideo({ width: 1080, height: 1920 })), ["video-ratio"]);
  const swapped = cardWithVideo();
  swapped.card.mediaItems[0].kind = "image";
  swapped.card.mediaItems[1].kind = "video";
  assert.deepEqual(await codes(swapped), ["media-kind", "media-kind"]);
  const { card } = cardWithVideo();
  assert.deepEqual(videoFrame(card.mediaItems), [16, 9]);
  setCardMedia(card, card.mediaItems.slice(1));
  assert.equal(videoFrame(card.mediaItems), undefined);
});
