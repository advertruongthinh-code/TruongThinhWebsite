import assert from "node:assert/strict";
import test from "node:test";
import { evenSides, textsOf } from "../../src/cms/texts.ts";

const both = (vi, en = vi) => ({ vi, en });

test("the texts typed on the page: name, path and whether Enter is a new line", () => {
  const page = { title: both("Tên"), description: both("Mô tả"), blocks: [
    { type: "hero-project", tagline: [both("a"), both("b")] },
    { type: "facts-grid", items: [{ label: both("Khu vực"), text: both("TP.HCM") }] },
    { type: "paragraph", text: both("Đoạn") },
    { type: "media-single", image: { altVi: "x" }, caption: both("Chú thích") },
  ] };
  const list = (type, data) => textsOf(type, data).map(({ name, text, lines }) => [name, text.vi, lines]);
  assert.deepEqual(list("project", page), [
    ["title", "Tên", false], ["description", "Mô tả", true], ["blocks.0.tagline.0", "a", false], ["blocks.0.tagline.1", "b", false],
    ["blocks.1.items.0.label", "Khu vực", false], ["blocks.1.items.0.text", "TP.HCM", false],
    ["blocks.2.text", "Đoạn", true], ["blocks.3.caption", "Chú thích", false],
  ]);
  assert.deepEqual(textsOf("project", page)[5].path.en, ["blocks", "1", "items", "0", "text", "en"]);
  const card = { titleVi: "Kệ", descriptionVi: "Gỗ", descriptionEn: "Wood" };
  assert.deepEqual(list("advertising-card", card), [["title", "Kệ", false], ["description", "Gỗ", true]]);
  assert.deepEqual(textsOf("advertising-card", card)[1].path, { vi: ["descriptionVi"], en: ["descriptionEn"] });
  assert.deepEqual(list("page-copy", { slots: { "hero.title": both("a"), "hero.link": both("b"), "hero.image-1": { mediaId: "x" } } }), [["hero.title", "a", true], ["hero.link", "b", false]]);
  const menu = { groups: [{ title: both("Nhà ở"), items: [{ link: "page:projects", label: both("Tất cả") }, { link: "page:project/a" }] }] };
  assert.deepEqual(list("menu", menu), [["groups.0.title", "Nhà ở", false], ["groups.0.items.0.label", "Tất cả", false]]);
});

test("sides that cannot be paired show the words of the language on show", () => {
  const shown = (text, locale, kind = "paragraph") => {
    const page = { title: both("t"), blocks: [{ type: kind, text }] };
    evenSides("news", page, locale);
    return page.blocks[0].text;
  };
  assert.deepEqual(shown(both("Nội thất *gỗ* mới", "New furniture"), "vi"), both("Nội thất *gỗ* mới"), "the mark that was just put on is seen before the other language has it");
  assert.deepEqual(shown(both("Nội thất *gỗ* mới", "New furniture"), "en"), both("New furniture"));
  assert.deepEqual(shown(both("5\\^ *gỗ*", "5"), "vi"), both("5\\^ *gỗ*"));
  assert.deepEqual(shown(both("Một", "One\n\n*Two*"), "en"), both("One\n\n*Two*"), "one more paragraph");
  assert.deepEqual(shown(both("• a\n• b", "• a"), "vi", "paragraph"), both("• a\n• b"));
  for (const even of [both("*gỗ* mới", "new *wood*"), both("*gỗ*", ""), both("Một\n\nHai", "One\n\nTwo")]) assert.deepEqual(shown(structuredClone(even), "vi"), even);
  const page = { slots: { "hero.title": both("a *b*", "c") } };
  evenSides("page-copy", page, "vi");
  assert.deepEqual(page.slots["hero.title"], both("a *b*"));
});
