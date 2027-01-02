// Edits of the menu and the contact record (cms-editor R7): node --test tests/cms/site-model.test.mjs
import assert from "node:assert/strict";
import test from "node:test";
import { fullErrors, shapeErrors } from "../../src/cms/contract.ts";
import { explain } from "../../src/cms/errors-vi.ts";
import { wireData } from "../../src/cms/draft-session.ts";
import { CHANNEL_NAMES, CTA_NAMES, motionOf, setMotion, setPair, setPhone } from "../../src/cms/site-model.ts";
import { CONTACT_CHANNELS, CTA_KEYS } from "../../scripts/site/slots.mjs";
import { seed } from "./seed.mjs";

const { records, ctx } = seed();
const dataOf = (type) => structuredClone(records.find((record) => record.type === type).data);
const told = async (type, data) => [...await shapeErrors(type, data, ctx), ...await fullErrors(type, data, ctx)].map((error) => explain(error)).map(({ text, field }) => ({ text, field }));

test("every channel and button of the site has a name in the panel", () => {
  assert.deepEqual(Object.keys(CHANNEL_NAMES), CONTACT_CHANNELS);
  assert.deepEqual(Object.keys(CTA_NAMES), CTA_KEYS);
});

test("an optional text goes with its last letter and is told while one side is empty", async () => {
  const menu = dataOf("menu");
  const [group] = menu.groups;
  const project = menu.groups.flatMap(({ items }) => items).find(({ link }) => link.startsWith("page:project/"));
  setPair(project, "label", "vi", "Căn hộ mẫu");
  assert.equal((await told("menu", menu)).length, 1);
  setPair(project, "label", "en", "Sample flat");
  setPair(group, "aria", "vi", "");
  setPair(group, "aria", "en", " ");
  assert.ok(!("aria" in group));
  assert.deepEqual(await told("menu", menu), []);
  setPair(project, "label", "vi", "");
  setPair(project, "label", "en", "");
  assert.deepEqual(await told("menu", menu), []);
});

test("a problem of the menu names its place and leads to its group", async () => {
  const menu = dataOf("menu");
  menu.groups[1].items.push({ link: "" });
  assert.deepEqual(await told("menu", menu), [{ text: `Mục lớn 2, mục con ${menu.groups[1].items.length}: cần tên cả hai tiếng và một link đúng.`, field: "groups.1" }]);
  menu.groups[1].items.pop();
  menu.groups[2].items.push({ link: "page:project/khong-co" });
  assert.deepEqual(await told("menu", menu), [{ text: "Mục lớn 3: có link trỏ tới trang không còn.", field: "groups.2" }]);
});

test("a phone number is typed as it reads and dials with the country code", async () => {
  const contact = dataOf("contact");
  const { hotline, office } = contact.channels;
  setPhone(hotline, "0949.131 050");
  assert.deepEqual(hotline, { href: "tel:+84949131050", text: "0949.131 050" });
  setPhone(office, "");
  assert.deepEqual(office, { href: "" });
  assert.deepEqual(await told("contact", contact), []);
  setPhone(hotline, "gọi anh Thịnh");
  assert.deepEqual(await told("contact", contact), [{ text: "Số điện thoại chỉ có chữ số, có thể bắt đầu bằng dấu +.", field: "channels.hotline" }]);
});

test("a button without a text or a working channel is named", async () => {
  const contact = dataOf("contact");
  contact.cta["home-1"].en = "";
  contact.channels.zalo.href = "zalo.me/1";
  contact.cta.floating.channel = "youtube";
  assert.deepEqual(await told("contact", contact), [
    { text: "Link phải bắt đầu bằng https://.", field: "channels.zalo" },
    { text: "Trang chủ, thẻ địa điểm: cần chữ cả hai tiếng.", field: "cta.home-1" },
    { text: "Nút nổi: kênh chưa có link nên nút sẽ hiện mờ.", field: "cta.floating" },
  ]);
});

test("an emptied slot of a standard page saves and shows the placeholder", async () => {
  const slots = { "dich-vu.image-1": {}, "dich-vu.text-1": { vi: "", en: "" }, "dich-vu.text-2": { vi: "Nhà ở", en: "" }, "dich-vu.title": { vi: "Ba *lĩnh vực", en: "Three" } };
  assert.deepEqual(await told("page-copy", { id: "home", slots: { "dich-vu.image-1": {}, "dich-vu.text-1": { vi: "", en: "" } } }), []);
  assert.deepEqual((await told("page-copy", { id: "home", slots })).map(({ field }) => field), ["dich-vu.title", "dich-vu.text-2.en"]);
  assert.equal(explain({ message: "home.dich-vu.text-2: missing EN text" }).chip, "EN: Chữ 2");
  assert.equal(explain({ message: "about.media.image-1: missing altVi" }).chip, "VI: Ảnh 1");
});

test("the strip of the homepage tells what it lacks in words", async () => {
  assert.deepEqual((await told("home-projects", { ids: ["can-ho-go-soi"] })).map(({ text }) => text), ["Dải cần đúng 5 công trình."]);
  assert.deepEqual((await told("home-projects", { ids: ["can-ho-go-soi", "khong-co", "tiem-banh-ngot", "nha-gieng-troi", "nha-pho-indochine"] })), [{ text: "Có công trình trong dải không còn trên site.", field: "ids.1" }]);
});

test("a hero slide or a logo with another photo keeps its own fields on the way to the Worker", () => {
  const slide = { id: "home-hero-a", page: "home", mediaId: "a", focal: { x: 50, y: 50 }, phoneMove: { kind: "zoom-out" } };
  assert.deepEqual(wireData("hero-slide", { ...slide, src: "/v/k/a.webp", width: 10, height: 5, altVi: "", altEn: "" }), slide);
  const logo = { id: "bcj", name: "BCJ", nameEn: "BCJ", mediaId: "bcj" };
  assert.deepEqual(wireData("client-logo", { ...logo, src: "/v/k/bcj.svg", viewBox: "0 0 1 1" }), logo);
});

test("every motion of a hero slide the panel can set is one the site takes", async () => {
  const slides = records.filter(({ type }) => type === "hero-slide").map(({ data }) => data);
  for (const slide of slides) {
    const same = structuredClone(slide);
    setMotion(same, {});
    assert.deepEqual(same.phoneMove, slide.phoneMove);
  }
  for (const way of ["zoom-out", "right", "left", "down", "up"]) for (const x of [0, 50, 100]) for (const length of [5, 100]) {
    const slide = structuredClone(slides[0]);
    setMotion(slide, { way, length, point: { x, y: x } });
    assert.deepEqual(await told("hero-slide", slide), [], `${way} ${x} ${length}`);
    assert.equal(motionOf(slide).way, way);
  }
});

test("a logo without a name and a slide with half an alt are told at their field", async () => {
  assert.deepEqual((await told("client-logo", { ...dataOf("client-logo"), name: "", nameEn: "" })).map(({ field }) => field), ["vi", "en"]);
  assert.deepEqual((await told("hero-slide", { ...dataOf("hero-slide"), altVi: "Quầy lễ tân", altEn: "" })).map(({ field }) => field), ["en"]);
});
