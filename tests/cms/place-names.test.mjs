// The names of the places of a photo (cms-editor-media R1).
import assert from "node:assert/strict";
import test from "node:test";
import { mediaPlaces } from "../../src/cms/media-ref.ts";
import { placeName } from "../../src/cms/place-names.ts";

test("every place of a photo has the name that Thuộc tính gives it", () => {
  const photo = { mediaId: "m" };
  const names = (type, data, id = "x") => mediaPlaces(type, data).map(({ place }) => placeName(type, id, data, place));
  assert.deepEqual(names("project", { cover: photo, blocks: [{ type: "paragraph" }, { type: "media-single", image: photo }, { type: "media-pair", images: [photo, photo] }], card: { media: [photo, photo] } }),
    ["Ảnh bìa", "Khối 2: Một media", "Khối 3: Hai ảnh, ảnh 1", "Khối 3: Hai ảnh, ảnh 2", "Tab Card, ảnh 1", "Tab Card, ảnh 2"]);
  assert.deepEqual(names("advertising-card", { mediaItems: [photo, photo] }), ["Ảnh 1", "Ảnh 2"]);
  assert.deepEqual(names("page-copy", { slots: { "dich-vu.title": { vi: "Ba *lĩnh vực*  chính" }, "dich-vu.image-2": photo } }, "home"), ["Ba lĩnh vực chính: Ảnh 2"]);
  assert.deepEqual([names("hero-slide", photo), names("client-logo", photo)], [[""], [""]], "a record that is one photo goes by its own name");
});
