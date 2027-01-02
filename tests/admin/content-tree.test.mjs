// The tree of the Nội dung panel (cms-editor R2): record lists to rows.
import assert from "node:assert/strict";
import test from "node:test";
import { ADVERTISING_PRODUCTS } from "../../src/site/advertising-products/taxonomy.mjs";
import { arrange, branchesTo, contentTree, countOf, PAGES, rowsOf, search, TREE_TYPES, whereabouts } from "../../src/admin/panels/content-tree.ts";

const item = (id, more = {}) => ({ id, name: id, status: "published", pending: 0, variantError: false, ...more });
const list = (items, more = {}) => ({ items, next: null, loading: false, done: true, error: false, ...more });
const [first, second] = ADVERTISING_PRODUCTS;
const LISTS = {
  "page-copy": list(["home", "residential", "commercial", "about"].map((id) => item(id, { name: null }))),
  "home-projects": list([item("main", { name: null })]),
  "hero-slide": list([item("home-hero-xuong", { page: "home", name: null }), item("commercial-quay", { page: "commercial", name: null })]),
  "client-logo": list([item("logo-a"), item("logo-b")]),
  project: list([item("bep", { sector: "residential" }), item("shop", { sector: "commercial" }), item("nhap", { status: "draft", sector: null }), item("tu", { sector: "residential" })]),
  "advertising-card": list([item("card-a", { product: first.id }), item("card-b", { product: first.id }), item("card-c", { product: second.id })]),
  news: list([item("cu", { published: "2026-01-01" }), item("moi", { published: "2026-05-01" })]),
  menu: list([item("main", { name: null })]),
  contact: list([item("main", { name: null })]),
};
const all = () => true;
const shown = (lists, isOpen = all) => rowsOf(contentTree(lists), lists, isOpen).map((row) => `${"  ".repeat(row.level - 1)}${row.name}`);
const keys = (lists, ...open) => rowsOf(contentTree(lists), lists, (key) => open.includes(key)).map((row) => row.key);

test("closed, the tree is the pages and sections of the site in its order", () => {
  assert.deepEqual(shown(LISTS, () => false), ["Trang chủ", "Nhà ở", "Kinh doanh", "Công trình", "Sản phẩm quảng cáo", "News", "Giới thiệu", "Chung cả site"]);
});

test("open, every record has one place, under the page, sector or product it belongs to", () => {
  const lines = shown(LISTS);
  assert.deepEqual(lines.slice(0, 19), [
    "Trang chủ", "  Ảnh hero", "    xuong", "  Dải công trình", "  Logo khách hàng", "    logo-a", "    logo-b",
    "Nhà ở", "  Ảnh hero", "    Chưa có mục nào",
    "Kinh doanh", "  Ảnh hero", "    quay",
    "Công trình", "  Công trình nhà ở", "    bep", "    tu", "  Công trình kinh doanh", "    shop",
  ]);
  assert.deepEqual(lines.slice(19, 21), ["  Chưa chọn mảng", "    nhap"]);
  assert.deepEqual(lines.slice(-7), ["News", "  moi", "  cu", "Giới thiệu", "Chung cả site", "  Menu toàn màn hình", "  Thông tin liên hệ"]);
  assert.ok(lines.join("\n").includes(`    ${first.labelVi}\n      card-a\n      card-b\n    ${second.labelVi}\n      card-c`));
  const records = rowsOf(contentTree(LISTS), LISTS, all).flatMap((row) => (row.item ? [row.key] : []));
  assert.equal(new Set(records).size, records.length);
  assert.equal(records.length, Object.values(LISTS).flatMap(({ items }) => items).length);
});

test("a branch shows its own rows only when it and its parents are open", () => {
  assert.deepEqual(keys(LISTS, "projects:residential").length, 8, "its parent is closed");
  assert.deepEqual(keys(LISTS, "projects", "projects:residential").slice(3, 7), ["projects", "projects:residential", "project:bep", "project:tu"]);
});

test("projects without a sector have no branch while there are none; a record in the trash has no row", () => {
  const lists = { ...LISTS, project: list([item("bep", { sector: "residential" }), item("bo", { sector: null, status: "trashed" })]) };
  assert.equal(shown(lists).some((line) => line.includes("Chưa chọn mảng") || line.includes("bo")), false);
});

test("the pages are there before their list is; a branch says that its list is on its way, failed or has more", () => {
  assert.deepEqual(shown({}, () => false).length, 8);
  const note = (news, open = true) => rowsOf(contentTree({ ...LISTS, news }), { ...LISTS, news }, (key) => open && key === "news").slice(6).map((row) => row.note ?? row.key).slice(0, 2);
  assert.deepEqual(note(undefined), ["loading", "page-copy:about"]);
  assert.deepEqual(note(list([], { done: false, loading: true })), ["loading", "page-copy:about"]);
  assert.deepEqual(note(list([], { done: false, error: true })), ["error", "page-copy:about"]);
  assert.deepEqual(note(list([])), ["empty", "page-copy:about"]);
  assert.deepEqual(note(list([item("a")], { done: false, next: "1|a" })), ["news:a", "more"]);
  assert.deepEqual(note(list([], { done: false, error: true }), false), ["page-copy:about", "site"], "a closed branch says nothing");
});

test("the line of a branch goes on beside a row while another row of that branch follows", () => {
  const rows = rowsOf(contentTree(LISTS), LISTS, all);
  const lines = (...names) => names.map((key) => rows.find((row) => row.key === key).lines);
  assert.deepEqual(lines("page-copy:home", "hero:home", "hero-slide:home-hero-xuong", "logos", "client-logo:logo-a", "client-logo:logo-b"), [[], [true], [true, false], [false], [false, true], [false, false]]);
  const waiting = { ...LISTS, news: list([item("a")], { done: false, error: true }) };
  assert.deepEqual(rowsOf(contentTree(waiting), waiting, (key) => key === "news").filter(({ level }) => level > 1).map((row) => row.lines), [[true], [false]], "a note is a row of the branch too");
});

test("a search keeps the records that match and their parents, a page that matches without its branch", () => {
  const found = (takes) => rowsOf(search(contentTree(LISTS), takes), LISTS, all).map((row) => row.key);
  assert.deepEqual(found((_type, { id }) => id === "tu"), ["projects", "projects:residential", "project:tu"]);
  assert.deepEqual(found((type, { id }) => type === "hero-slide" && id === "home-hero-xuong"), ["page-copy:home", "hero:home", "hero-slide:home-hero-xuong"]);
  const [home] = rowsOf(search(contentTree(LISTS), (_type, { id }) => id === "home"), LISTS, all);
  assert.deepEqual([home.key, home.children], ["page-copy:home", undefined]);
  assert.deepEqual(found(() => false), []);
});

test("rows know their parent and what stands beside them; a card's product is what its order is sent for", () => {
  const rows = rowsOf(contentTree(LISTS), LISTS, all);
  const card = rows.find(({ key }) => key === "advertising-card:card-b");
  assert.deepEqual([card.parent.scope, card.parent.children.map(({ item: { id } }) => id)], [first.id, ["card-a", "card-b"]]);
  assert.equal(rows.find(({ key }) => key === "news:cu").parent.key, "news");
  assert.equal(rows[0].parent, undefined);
});

test("an order for some rows moves only those: the others keep their places", () => {
  const { items } = LISTS.project;
  assert.deepEqual(arrange(items, ["tu", "bep"]).map(({ id }) => id), ["tu", "shop", "nhap", "bep"]);
});

test("every list that the tree needs is named, for a search to load", () => {
  assert.deepEqual(TREE_TYPES.toSorted(), Object.keys(LISTS).toSorted());
});

test("the branches to open for a new record are the ones above its row, and a branch counts the records in it", () => {
  const rows = rowsOf(contentTree(LISTS), LISTS, all);
  const above = (row) => (row.parent ? [...above(row.parent), row.parent.key] : []);
  for (const [key, scope] of [["hero-slide:commercial-quay", "commercial"], ["client-logo:logo-a"], ["project:bep", "residential"], ["project:nhap", null], ["advertising-card:card-c", second.id], ["news:cu"]]) {
    assert.deepEqual(branchesTo(key.split(":")[0], scope), above(rows.find((row) => row.key === key)), key);
  }
  assert.deepEqual(["projects", "cards", "site"].map((key) => countOf(rows.find((row) => row.key === key).children)), [4, 3, 2]);
});

test("the pages of the media filter are what media-list takes, and a record knows its branches and its turn", () => {
  const of = (name) => PAGES.find((page) => page.name === name).at;
  assert.deepEqual([of("Trang chủ"), of("Kinh doanh"), of("Công trình"), of("News")], ["page-copy/home,hero-slide@home,client-logo", "page-copy/commercial,hero-slide@commercial", "project", "news"]);
  assert.equal(PAGES.some(({ key }) => ["menu:main", "contact:main", "site", "home-projects:main"].includes(key)), false, "nothing there shows a photo");
  assert.ok(PAGES.every(({ at }) => at.split(",").length <= 40 && at.split(",").every((term) => /^[a-z-]{1,40}(?:[/@][a-z0-9/-]{0,80})?$/.test(term))));
  const uses = [["news", { id: "n" }], ["project", { id: "p", sector: "residential" }], ["hero-slide", { id: "commercial-hero-2", page: "commercial" }], ["page-copy", { id: "home" }], ["media", { id: "clip" }], ["advertising-card", { id: "k", product: first.id }]];
  assert.deepEqual(uses.toSorted((a, b) => whereabouts(...a).turn - whereabouts(...b).turn).map(([type]) => type), ["page-copy", "hero-slide", "project", "advertising-card", "news", "media"]);
  assert.deepEqual(whereabouts(...uses[2]).path, ["Kinh doanh", "Ảnh hero"]);
  assert.deepEqual([whereabouts(...uses[1]).path, whereabouts(...uses[3]).path, whereabouts(...uses[5]).path.length], [["Công trình", "Công trình nhà ở"], [], 3]);
});
