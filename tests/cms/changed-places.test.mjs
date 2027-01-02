import assert from "node:assert/strict";
import test from "node:test";
import { changedPlaces, nameOfPlace } from "../../src/cms/changed-places.ts";

const both = (vi) => ({ vi, en: vi });
const names = (type, id, before, after) => changedPlaces(type, before, after).map((place) => nameOfPlace(type, id, after, place));

test("each changed block of a post is one place, and what the page does not show is none", () => {
  const before = { slugVi: "a", title: both("A"), blocks: [{ type: "paragraph", text: both("1") }, { type: "quote", text: both("2") }] };
  const after = structuredClone(before);
  assert.deepEqual(changedPlaces("news", before, after), []);
  Object.assign(after, { slugVi: "b", title: { vi: "B", en: "C" } });
  after.blocks[1].text.vi = "3";
  after.blocks.push({ type: "media-single" });
  assert.deepEqual(changedPlaces("news", before, after).map(({ block }) => block), ["title", 1, 2]);
  assert.deepEqual(names("news", "x", before, after), ["Tên", "Khối 2: Trích dẫn", "Khối 3: Một media"]);
});

test("a slot, a card and the shared records have their places too", () => {
  assert.deepEqual(changedPlaces("page-copy", { slots: { "hero.title-1": both("A"), "hero.body-1": both("B") } }, { slots: { "hero.title-1": both("A"), "hero.body-1": both("C") } }).map(({ block }) => block), ["hero.body-1"]);
  assert.deepEqual(names("advertising-card", "x", { titleVi: "A", titleEn: "A", mediaItems: [{ id: 1 }] }, { titleVi: "B", titleEn: "B", mediaItems: [{ id: 2 }] }), ["Tên", "Ảnh 1"]);
  assert.deepEqual(names("contact", "x", { channels: { zalo: { href: "" } }, cta: {} }, { channels: { zalo: { href: "x" } }, cta: { menu: {} } }), ["Zalo", "Nút trong menu"]);
  assert.deepEqual(names("home-projects", "x", { ids: ["a", "b"] }, { ids: ["a", "c"] }), ["Công trình 2"]);
  assert.deepEqual(names("home-projects", "x", { ids: ["a", "b"] }, { ids: ["a", "b"], photos: { a: { mediaId: "m" } } }), ["Công trình 1"], "another photo of the same project");
  assert.deepEqual(changedPlaces("hero-slide", { mediaId: "a", focal: [1, 1] }, { mediaId: "b", focal: [2, 2] }).map(({ block }) => block), ["focal"]);
});
