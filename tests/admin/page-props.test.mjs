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
const root = () => globalThis.document.getElementById("app");
const field = (name) => root().querySelector(`[data-field="${name}"]`);
const settle = () => new Promise((resolve) => { setTimeout(resolve, 20); });
const type = async (input, value) => {
  input.value = value;
  input.dispatchEvent(new globalThis.window.Event("input", { bubbles: true }));
  await settle();
};

before(async () => {
  const { window, document } = parseHTML("<!doctype html><html><body><div id=app></div></body></html>");
  Object.assign(globalThis, { window, document, localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, fetch: () => Promise.reject(new Error("offline")) });
  const { outputFiles: [bundle] } = await build({
    stdin: {
      contents: `import { createRoot } from "react-dom/client";
        import { flushSync } from "react-dom";
        import { Checks } from "./Checks.tsx";
        import { PageProps } from "./props/PageProps.tsx";
        export { session, setView, startPageProps } from "./props/page.ts";
        export { selectBlock } from "../state.js";
        export { LAYOUTS } from "../../cms/layouts.ts";
        export const draw = (reveal) => flushSync(() => createRoot(document.getElementById("app")).render(<><PageProps /><Checks reveal={reveal} /></>));`,
      loader: "tsx", resolveDir: path.resolve("src/admin/panels"),
    },
    bundle: true, write: false, format: "esm", platform: "browser", jsx: "automatic", define: { "process.env.NODE_ENV": '"production"' }, logLevel: "silent",
  });
  ui = await import(`data:text/javascript;base64,${Buffer.from(bundle.contents).toString("base64")}`);
  session = ui.session;
  counts = [];
  revealed = [];
  ui = { ...ui, api: ui.startPageProps({ onCount: (count) => counts.push(count), reveal: (id) => revealed.push(id) }) };
  ui.draw((id) => revealed.push(id));
  const media = Array.from({ length: 4 }, (_, index) => ({ image: { mediaId: `anh-${index}` } }));
  Object.assign(session.state, {
    record: { type: "news", id: "bai", status: "published", version: 1 },
    data: { id: "bai", title: { vi: "Tên", en: "Name" }, description: { vi: "", en: "" }, slugVi: "bai", slugEn: "post", layout: "news-2-5", blocks: [{ id: "p-1", type: "paragraph", text: { vi: "Chữ", en: "Text" } }] },
    media, mediaById: new Map(), changes: 0,
  });
  session.events.dispatchEvent(new Event("open"));
  await settle();
});

test("typing keeps the input, a value from elsewhere gets a new one", async () => {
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

test("show opens a tab and its panel", async () => {
  ui.api.show("checks");
  ui.api.show("media");
  await settle();
  assert.deepEqual(revealed, ["checks", "props"]);
  assert.equal(root().querySelectorAll(".media-row").length, 4);
});

test("the Layout tab names what each layout takes and closes those that do not fit", async () => {
  ui.setView({ tab: "layout" });
  await settle();
  const rows = [...root().querySelectorAll(".layout")].map((row) => [row.querySelector("strong").textContent, ...[...row.querySelectorAll(".layout__key")].map((key) => key.textContent), row.disabled]);
  assert.deepEqual(rows.slice(0, 2), [["2 tới 5 media", "2–5 ảnh", false], ["6 tới 11 media", "4–6 ảnh", "2–5 ảnh slider", true]]);
});

test("the chosen block shows its texts in both languages; a problem in a block chooses that block", async () => {
  assert.equal(root().querySelector(".block-fields"), null);
  ui.setView({ tab: "media", problems: [{ text: "Chưa có chữ tiếng Anh.", block: 0, field: null, chip: "EN: Khối 1, chữ", level: "full" }] });
  await settle();
  root().querySelector(".chip").click();
  await settle();
  assert.match(root().querySelector(".block-fields h3").textContent, /^Khối 1: Đoạn chữ/);
  const [vi, en] = root().querySelectorAll(".block-fields textarea");
  assert.deepEqual([vi, en].map((area) => area.closest(".field").dataset.field), ["blocks.0.text", "blocks.0.text.en"]);
  await type(en, "New text");
  assert.equal(session.state.data.blocks[0].text.en, "New text");
});

test("the quote switch is there only for a layout that takes a quote", async () => {
  ui.setView({ tab: "layout" });
  await settle();
  assert.equal(root().querySelector(".switch"), null);
  const [id, { min }] = Object.entries(ui.LAYOUTS).find(([name, { chain }]) => name.startsWith("news-") && chain.some(({ optional }) => optional));
  session.setMedia(Array.from({ length: min }, (_, index) => ({ image: { mediaId: `anh-${index}` } })), id);
  await settle();
  assert.equal(root().querySelector(".switch").textContent, "Có trích dẫn");
});
