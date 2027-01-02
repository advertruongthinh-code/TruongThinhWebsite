import assert from "node:assert/strict";
import path from "node:path";
import test, { before } from "node:test";
import { build } from "esbuild";
import { parseHTML } from "linkedom";

// The Thuộc tính and Kiểm tra hiển thị panels without a server: what they draw from the open record and what an edit does to it.
let ui;
let session;
let counts;
let revealed;
const root = () => globalThis.document.body;
const field = (name) => root().querySelector(`[data-field="${name}"]`);
const settle = () => new Promise((resolve) => { setTimeout(resolve, 20); });
const type = async (input, value) => {
  input.value = value;
  input.dispatchEvent(new globalThis.window.Event("input", { bubbles: true }));
  await settle();
};

before(async () => {
  const { window, document } = parseHTML("<!doctype html><html><body><div id=app></div></body></html>");
  window.HTMLElement.prototype.scrollIntoView = () => {};
  window.ResizeObserver = class { observe() {} disconnect() {} };
  Object.assign(globalThis, { window, document, CSS: { escape: (text) => text }, localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, fetch: () => Promise.reject(new Error("offline")) });
  const { outputFiles: [bundle] } = await build({
    stdin: {
      contents: `import { createRoot } from "react-dom/client";
        import { createPortal, flushSync } from "react-dom";
        import { panelHost } from "../app/panel-hosts.ts";
        import { Checks } from "./Checks.tsx";
        import { PageProps } from "./props/PageProps.tsx";
        export { session, setView, startPageProps } from "./props/page.ts";
        export { select, state } from "../state.js";
        export { LAYOUTS } from "../../cms/layouts.ts";
        export { PROJECT_TYPES } from "../../../scripts/site/block-pages.mjs";
        export const draw = (go) => {
          document.getElementById("app").before(panelHost("props"));
          flushSync(() => createRoot(document.getElementById("app")).render(<>{createPortal(<PageProps />, panelHost("props"))}<Checks go={go} /></>));
        };`,
      loader: "tsx", resolveDir: path.resolve("src/admin/panels"),
    },
    bundle: true, write: false, format: "esm", platform: "browser", jsx: "automatic", define: { "process.env.NODE_ENV": '"production"' }, logLevel: "silent",
  });
  ui = await import(`data:text/javascript;base64,${Buffer.from(bundle.contents).toString("base64")}`);
  session = ui.session;
  counts = [];
  revealed = [];
  ui = { ...ui, api: ui.startPageProps({ onCount: (count) => counts.push(count), reveal: (id) => revealed.push(id) }) };
  // As app/record.ts:goTo does for the record in hand.
  ui.draw((place) => {
    revealed.push("props");
    ui.select(place, { focus: true });
  });
  const media = Array.from({ length: 4 }, (_, index) => ({ image: { mediaId: `anh-${index}` } }));
  Object.assign(session.state, {
    record: { type: "news", id: "bai", status: "published", version: 1 },
    data: { id: "bai", title: { vi: "Tên", en: "Name" }, description: { vi: "", en: "" }, slugVi: "bai", slugEn: "post", layout: "news-2-5", blocks: [{ id: "p-1", type: "paragraph", text: { vi: "Chữ", en: "Text" } }] },
    media, mediaById: new Map(), changes: 0,
  });
  session.events.dispatchEvent(new Event("open"));
  await settle();
});

const pick = async (place) => {
  ui.select(place);
  await settle();
};

test("with nothing selected the top says what to press; the words that lie on the page are not among those of the whole page", async () => {
  const [top, bottom] = root().querySelectorAll("section[aria-label]");
  assert.deepEqual([top, bottom].map((zone) => zone.getAttribute("aria-label")), ["Đối tượng đang chọn", "Chung của trang"]);
  assert.match(top.textContent, /^Bấm một chữ hoặc ảnh trên trang để sửa/);
  assert.deepEqual([field("title"), field("description")], [null, null]);
  assert.ok(["slugVi", "group", "cover"].every((name) => bottom.contains(field(name))));
});

test("a line break after a comma, or before one word alone, is said once the text is left", async () => {
  await pick({ block: 0 });
  const input = field("blocks.0.text").querySelector("textarea");
  const before = input.value;
  const notes = () => input.closest(".field").parentElement.querySelector('[role="status"]').textContent;
  await type(input, "Bàn ăn, ghế,\ngỗ\n\n• Tủ,\n• Kệ.");
  assert.equal(notes(), "", "not while typing");
  const leave = async () => { input.dispatchEvent(new globalThis.window.Event("focusout", { bubbles: true })); await settle(); };
  await leave();
  assert.match(notes(), /Dòng “Bàn ăn, ghế,” kết bằng dấu câu.*Chữ “gỗ” đứng một mình/);
  await type(input, before);
  await leave();
  assert.equal(notes(), "");
});

test("typing keeps the input, a value from elsewhere gets a new one", async () => {
  await pick({ block: "title" });
  const input = field("title").querySelector("input");
  await type(input, "Tên mới");
  assert.equal(session.state.data.title.vi, "Tên mới");
  assert.equal(field("title").querySelector("input"), input);
  session.undo();
  await settle();
  assert.equal(field("title").querySelector("input").value, "Tên");
  assert.notEqual(field("title").querySelector("input"), input, "the browser's own undo must not mix the two texts");
});

test("a missing English text is told at the English input and as a chip; every problem is counted", async () => {
  const missing = { level: "full", message: "news bai.title: missing EN text" };
  assert.equal(ui.api.showErrors([missing, missing]), undefined, "app/record.ts then opens the Kiểm tra hiển thị panel");
  await settle();
  assert.equal(counts.at(-1), 1, "the same problem twice is one");
  assert.equal(field("title").querySelector(".field__error"), null);
  const input = field("title.en").querySelector("input");
  assert.equal(input.getAttribute("aria-invalid"), "true");
  assert.equal(globalThis.document.getElementById(input.getAttribute("aria-describedby")).textContent, "Chưa có chữ tiếng Anh.");
  assert.equal(root().querySelector(".chip").textContent, "EN: Tên");
});

test("a News post is put on the home page by a tick, and a refusal is told at it", async () => {
  const tick = field("homeNews").querySelector("input");
  assert.equal(tick.checked, false);
  tick.checked = true;
  tick.dispatchEvent(new globalThis.window.Event("click", { bubbles: true }));
  await settle();
  assert.equal(session.state.data.homeNews, true);
  ui.api.showErrors([{ level: "missing", code: "home-news-max", message: "bai.homeNews: the home page already shows 9 posts" }]);
  await settle();
  assert.equal(field("homeNews").querySelector(".field__error").textContent, "Khối News trang chủ đã đủ 9 bài. Bỏ một bài khác ra trước.");
});

test("show brings a panel to the front; another photo is asked for in Thuộc tính, and a page that is pressed ends that", async () => {
  await threeMedia();
  ui.api.show("checks");
  const at = session.state.data.blocks.findIndex(({ images }) => images?.length > 1);
  ui.api.swap({ block: at, nth: 1 });
  await settle();
  assert.deepEqual(revealed, ["checks", "props"]);
  assert.ok(root().querySelector(".picker"));
  await pick({ block: "title" });
  assert.equal(root().querySelector(".picker"), null);
});

test("a link that another record has is told at its own input, until it changes", async () => {
  ui.api.linkTaken("Link này đã có bài khác dùng.", "slugEn");
  await settle();
  const says = (name) => field(name).textContent.includes("Link này đã có bài khác dùng.");
  assert.deepEqual([says("slugEn"), says("slugVi"), revealed.at(-1)], [true, false, "props"]);
  ui.api.showErrors([]);
  await settle();
  assert.equal(says("slugEn"), false);
});

test("the Layout tab names what each layout takes and closes those that do not fit", async () => {
  await settle();
  const rows = [...root().querySelectorAll(".layout")].map((row) => [row.querySelector("strong").textContent, ...[...row.querySelectorAll(".layout__key")].map((key) => key.textContent), row.disabled]);
  assert.deepEqual(rows.slice(0, 2), [["2 tới 5 media", "2–5 ảnh", false], ["6 tới 11 media", "4–6 ảnh", "2–5 ảnh slider", true]]);
});

test("the chosen block shows its texts in both languages; a problem in a block chooses that block", async () => {
  await pick({ block: "title" });
  session.setMedia([{ image: { mediaId: "anh-0" } }, { image: { mediaId: "anh-1" } }], "news-2-5");
  const at = session.state.data.blocks.findIndex(({ type }) => type === "paragraph");
  ui.setView({ problems: [{ text: "Chưa có chữ tiếng Anh.", block: at, field: null, chip: "EN: Khối 1, chữ", level: "full" }] });
  await settle();
  root().querySelector(".chip").click();
  await settle();
  const block = field(`blocks.${at}`);
  assert.equal(block.querySelector("h3").textContent, "Đoạn chữ");
  assert.deepEqual([...block.querySelectorAll("label")].map(({ textContent }) => textContent), ["Chữ (VI)", "Chữ (EN)"]);
  const [vi, en] = block.querySelectorAll("textarea");
  assert.deepEqual([vi, en].map((area) => area.closest(".field").dataset.field), [`blocks.${at}.text`, `blocks.${at}.text.en`]);
  await type(en, "New text");
  assert.equal(session.state.data.blocks[at].text.en, "New text");
});

test("a chip of a block text goes to that input, and the input says what it misses", async () => {
  const at = session.state.data.blocks.findIndex(({ type }) => type === "paragraph");
  ui.api.showErrors([{ level: "missing", message: `bai.blocks[${at}].text: missing EN text` }]);
  await settle();
  let focused;
  const { focus } = globalThis.window.HTMLElement.prototype;
  globalThis.window.HTMLElement.prototype.focus = function () { focused = this; };
  root().querySelector(".chip").click();
  await settle();
  globalThis.window.HTMLElement.prototype.focus = focus;
  assert.equal(focused?.closest(".field").dataset.field, `blocks.${at}.text.en`);
  assert.equal(field(`blocks.${at}.text.en`).querySelector(".field__error").textContent, "Chưa có chữ tiếng Anh.");
});

test("a place of the page is marked at its input, whose focus leads back to that place", async () => {
  await threeMedia();
  const here = () => root().querySelector("[data-here]")?.dataset.field;
  const at = session.state.data.blocks.findIndex(({ images }) => images?.length > 1);
  const press = async (place) => {
    ui.select(place, { by: globalThis.window });
    await settle();
    return here();
  };
  const second = session.state.data.blocks.slice(0, at).filter(({ image, video }) => image ?? video).length + 1;
  assert.equal(await press({ block: at, nth: 1 }), `media.${second}`, "a photo, by its turn among those of the page");
  const text = session.state.data.blocks.findIndex(({ type }) => type === "paragraph");
  assert.equal(await press({ block: text }), `blocks.${text}`, "a block at its texts");
  const focus = (name) => field(name).dispatchEvent(new globalThis.window.Event("focusin", { bubbles: true })); // not on the input: React takes linkedom for an old IE there
  focus(`blocks.${text}.text.en`);
  assert.deepEqual(ui.state.place, { block: text, field: `blocks.${text}.text.en` });
  await press({ block: at, nth: 1 });
  focus(`media.${second}`);
  assert.deepEqual([ui.state.place.block, ui.state.place.nth], [at, 1]);
  await settle();
  assert.ok(field(`media.${second}`), "it stays the one on show");
  await press(null);
  assert.equal(here(), undefined);
});

test("the quote switch is there only for a layout that takes a quote", async () => {
  await settle();
  const quote = () => [...root().querySelectorAll(".switch")].some(({ textContent }) => textContent === "Có trích dẫn");
  assert.equal(quote(), false);
  const [id, { min }] = Object.entries(ui.LAYOUTS).find(([name, { chain }]) => name.startsWith("news-") && chain.some(({ optional }) => optional));
  session.setMedia(Array.from({ length: min }, (_, index) => ({ image: { mediaId: `anh-${index}` } })), id);
  await settle();
  assert.equal(quote(), true);
});

const threeMedia = async () => {
  session.setMedia(["a", "b", "c"].map((mediaId) => ({ image: { mediaId } })), "news-2-5");
  await settle();
};

// linkedom has no layout: every line of a list is 32px high, and an entry is as high as the lines in it.
const LINE = 32;
const lines = () => [...root().querySelectorAll(".media-row")];
/** Drags the row by its handle to where `to` lies, `from` where it is pressed. */
async function dragTo(from, to, handle = from.querySelector(".drag-handle")) {
  let proto = root();
  while (!Object.hasOwn(proto, "closest")) proto = Object.getPrototypeOf(proto);
  const view = { matchMedia: () => ({ matches: true }), requestAnimationFrame: () => 0 };
  const layout = {
    getBoundingClientRect() {
      const own = this.classList.contains("media-row") ? [this] : [...this.querySelectorAll(".media-row")];
      const top = lines().indexOf(own[0]) * LINE;
      return { top, height: own.length * LINE, bottom: top + own.length * LINE };
    },
    setPointerCapture() {},
    animate: () => ({ finished: Promise.resolve(), cancel() {} }),
  };
  const [before, viewBefore] = [Object.getOwnPropertyDescriptors(proto), Object.getOwnPropertyDescriptors(globalThis)];
  Object.assign(globalThis, view);
  for (const [name, value] of Object.entries(layout)) Object.defineProperty(proto, name, { configurable: true, writable: true, value });
  Object.defineProperty(globalThis.document, "scrollingElement", { configurable: true, value: { scrollTop: 0, getBoundingClientRect: () => ({ top: 0, bottom: 9999 }) } });
  const fire = (node, type, clientY) => node.dispatchEvent(Object.assign(new globalThis.window.Event(type, { bubbles: true, cancelable: true }), { pointerId: 1, button: 0, clientY }));
  const start = lines().indexOf(from) * LINE + 9;
  fire(handle, "pointerdown", start);
  fire(globalThis.window, "pointermove", start + (lines().indexOf(to) - lines().indexOf(from)) * LINE);
  fire(globalThis.window, "pointerup", start);
  await settle();
  for (const name of Object.keys(layout)) (before[name] ? Object.defineProperty(proto, name, before[name]) : delete proto[name]);
  for (const name of Object.keys(view)) (viewBefore[name] ? Object.defineProperty(globalThis, name, viewBefore[name]) : delete globalThis[name]);
}

test("a row of a list moves by button and by its handle, goes away, and ignores a drop from another panel", async () => {
  await threeMedia();
  Object.assign(session.state.record, { type: "project" });
  session.state.data.card = { width: 3, height: 2, media: ["a", "b", "c"].map((mediaId) => ({ mediaId })) };
  ui.setView();
  await settle();
  const mediaIds = () => session.state.data.card.media.map(({ mediaId }) => mediaId).join(" ");
  const row = (index) => root().querySelectorAll(".media-row")[index];
  const drop = async (index, text) => {
    row(index).dispatchEvent(Object.assign(new globalThis.window.Event("drop", { bubbles: true, cancelable: true }), { dataTransfer: { getData: () => text } }));
    await settle();
  };
  row(0).querySelector(".media-row__down").click();
  await settle();
  assert.equal(mediaIds(), "b a c");
  await dragTo(row(2), row(0), row(2).querySelector(".media-row__name"));
  assert.equal(mediaIds(), "b a c", "only the handle drags");
  await dragTo(row(2), row(0));
  assert.equal(mediaIds(), "c b a");
  for (const foreign of ["2-mau-bang-hieu", "", "7"]) await drop(0, foreign);
  assert.equal(mediaIds(), "c b a");
  row(1).querySelector(".media-row__remove").click();
  await settle();
  assert.equal(mediaIds(), "c a");
  Object.assign(session.state.record, { type: "news" });
  delete session.state.data.card;
  ui.setView();
  await settle();
});

const choose = async (name, value) => {
  const select = field(name).querySelector("select");
  select.querySelector(`option[value="${value}"]`).selected = true;
  select.dispatchEvent(new globalThis.window.Event("input", { bubbles: true }));
  await settle();
};

test("the cover is one of the page's media; a chip without a block goes to its own input", async () => {
  await threeMedia();
  ui.setView({ problems: [{ text: "Chưa có chữ tiếng Anh.", block: null, field: "title", chip: "EN: Tên", level: "full" }] });
  await settle();
  await choose("cover", "1");
  assert.equal(session.state.data.cover.mediaId, "b");
  const focused = [];
  let owner = root(); // the prototype that has focus()
  while (!Object.hasOwn(owner, "focus")) owner = Object.getPrototypeOf(owner);
  const { focus } = owner;
  owner.focus = function note() { focused.push(this.closest(".field")?.dataset.field); };
  root().querySelector(".chip").click();
  await settle();
  owner.focus = focus;
  assert.deepEqual(focused, ["title.en"]);
  assert.equal(revealed.at(-1), "props");
});

test("another sector takes a type of that sector", async () => {
  const [first, second] = [...new Set(Object.values(ui.PROJECT_TYPES).map(({ sector }) => sector))];
  const typeIn = (sector) => Object.keys(ui.PROJECT_TYPES).find((id) => ui.PROJECT_TYPES[id].sector === sector);
  Object.assign(session.state.record, { type: "project" });
  Object.assign(session.state.data, { sector: first, type: typeIn(first) });
  ui.setView();
  await settle();
  await choose("sector", second);
  assert.deepEqual([session.state.data.sector, session.state.data.type], [second, typeIn(second)]);
});

test("a menu entry and an item inside it move only within their own list", async () => {
  const entry = (name) => ({ title: { vi: name, en: name }, link: "page:about", items: [1, 2, 3].map((n) => ({ label: { vi: `${name}${n}`, en: `${name}${n}` }, link: "page:about" })) });
  Object.assign(session.state, { record: { type: "menu", id: "main", status: "published", version: 1 }, data: { groups: ["A", "B", "C"].map(entry) }, media: null });
  ui.setView();
  await settle();
  root().querySelectorAll(".media-row__name")[0].click();
  await settle();
  const order = () => session.state.data.groups.map(({ title, items }) => title.vi + items.map(({ label }) => label.vi.slice(1)).join("")).join(" ");
  const row = (name) => [...root().querySelectorAll(".media-row")].find((node) => node.textContent.includes(name));
  assert.equal(order(), "A123 B123 C123");
  await dragTo(row("A1"), row("A3"));
  assert.equal(order(), "A231 B123 C123", "the entries around it stay");
  await dragTo(row("A2"), row("C ·"));
  assert.equal(order(), "A312 B123 C123", "an item goes no further than the end of its list");
  await dragTo(row("C ·"), row("A ·"));
  assert.equal(order(), "C123 A312 B123", "an entry goes past an open one as a whole");
  // Pressed again where the focus is, the button takes the same entry further.
  let focused = row("C ·").querySelector(".media-row__down");
  const { focus } = globalThis.window.HTMLElement.prototype;
  globalThis.window.HTMLElement.prototype.focus = function () { focused = this; };
  for (let turn = 0; turn < 2; turn += 1) {
    focused.click();
    await settle();
  }
  globalThis.window.HTMLElement.prototype.focus = focus;
  assert.equal(order(), "A312 B123 C123");
});
