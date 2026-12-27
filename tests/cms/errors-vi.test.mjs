import assert from "node:assert/strict";
import test from "node:test";
import { blockInput, explain, textName } from "../../src/cms/errors-vi.ts";

test("explain words an error and says where it is", () => {
  assert.deepEqual(explain({ message: "chon: blocks[3].text: missing VI text", level: "missing" }), { text: "Chưa có chữ tiếng Việt.", block: 3, field: null, chip: "VI: Khối 4, chữ" });
  assert.deepEqual(explain({ message: "chon.title: missing VI text", level: "missing" }), { text: "Chưa có chữ tiếng Việt.", block: null, field: "title", chip: "VI: Tên" });
  assert.equal(explain({ message: "x", code: "layout-locked", missing: 1 }).text, "Layout này cần thêm 1 media.");
  assert.equal(explain({ message: "chon: crop must be 3:2", code: "crop-ratio" }).text, "Khung cắt ảnh chưa đúng tỉ lệ của chỗ đặt.");
  assert.equal(explain({ message: "something new" }).text, "Chưa hợp lệ: something new");
});

// cms-editor R4 (owner 2026-11-29): the Còn thiếu panel names each empty VI or EN field as a chip.
test("explain gives a chip naming each empty VI or EN field", () => {
  const chip = (message) => explain({ message, level: "missing" }).chip;
  assert.equal(chip("chon.description: missing EN text"), "EN: Mô tả");
  assert.equal(chip("chon: missing slugEn"), "EN: Link");
  assert.equal(chip("chon.blocks[2].items[1].title: missing EN text"), "EN: Khối 3 mục 2, tiêu đề");
  assert.equal(chip("chon.blocks[0].tagline[1]: missing EN text"), "EN: Khối 1, dòng 2");
  assert.equal(chip("chon.blocks[4].items[0].hrefEn: missing link"), "EN: Khối 5 mục 1, link");
  assert.equal(chip("anh-1: missing altEn"), "EN: Alt ảnh");
  assert.equal(chip("chon.cover: missing altEn"), "EN: Ảnh bìa, alt");
  assert.equal(chip("chon.blocks[3].images[1]: missing altEn"), "EN: Khối 4, alt ảnh 2");
  assert.equal(chip("chon.blocks[2].items[0].image: missing altVi"), "VI: Khối 3 mục 1, alt ảnh");
  assert.equal(chip("chon.seoTitle: missing EN text"), "EN: Tiêu đề SEO");
  assert.equal(chip("the-1.description: missing EN text"), "EN: Mô tả");
  assert.equal(chip("chon.blocks[4].items[0].hrefEn: invalid link"), null);
  assert.equal(chip("chon: crop must be 3:2"), null);
});

test("explain names the media and the record of a reused photo", () => {
  const message = "tu-ao: media backdrop is already used by advertising-card kiosk-1 (one photo, one page)";
  assert.equal(explain({ message, code: "media-reuse" }).text, "Ảnh backdrop đã dùng ở advertising-card kiosk-1. Mỗi ảnh chỉ đặt ở một trang.");
});

test("textName names a text of a block for its input", () => {
  assert.deepEqual([["text"], ["tagline", "1"], ["items", "0", "label"]].map(textName), ["Chữ", "Dòng 2", "Mục 1, nhãn"]);
});

test("a missing cover, a taken path and the input of a text of a block", () => {
  assert.equal(explain({ message: "chon.cover: src must be /assets/content/<kebab-case>.webp" }).text, "Chưa chọn ảnh bìa.");
  assert.equal(explain({ message: "chon: id hoặc slug page trùng đường dẫn nhóm, năm hoặc phân trang" }).text, "Link này trùng link của một trang danh sách. Đặt link khác.");
  assert.equal(blockInput("chon.blocks[0].text: missing VI text"), "blocks.0.text");
  assert.equal(blockInput("chon.blocks[2].items[1].title: missing EN text"), "blocks.2.items.1.title.en");
  assert.equal(blockInput("chon.blocks[3].images[1]: missing altEn"), null);
  assert.equal(blockInput("chon.title: missing EN text"), null);
});
