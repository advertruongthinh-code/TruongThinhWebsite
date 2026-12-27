// What the upload queue takes and what the Media panel says about a media (cms-editor-media R1, R2, R8).
import assert from "node:assert/strict";
import test from "node:test";
import { labelsOf, merged, refreshed } from "../../src/admin/media/library.ts";
import { refusalOf, send, slugBaseOf } from "../../src/admin/media/upload.ts";

test("the queue keeps back what the server would refuse, and says why", () => {
  const file = { name: "bep.jpg", type: "image/jpeg", size: 4e6 };
  assert.equal(refusalOf(file), "");
  assert.match(refusalOf({ name: "IMG_1.HEIC", type: "", size: 1 }), /HEIC/);
  assert.match(refusalOf({ ...file, type: "image/png", size: 30 * 1024 * 1024 }), /25 MB/);
  assert.equal(refusalOf({ ...file, type: "video/mp4", size: 60e6 }), "");
  assert.match(refusalOf({ ...file, type: "video/mp4", size: 96e6 }), /95 MB/);
  for (const type of ["video/quicktime", "image/svg+xml", "application/pdf", ""]) assert.notEqual(refusalOf({ ...file, type }), "", type);
});

test("the new id starts with the open record, else with the library", () => {
  assert.equal(slugBaseOf("can-ho-go-soi"), "can-ho-go-soi");
  assert.equal(slugBaseOf(undefined), "thu-vien");
  assert.equal(slugBaseOf(`${"a".repeat(59)}-bep`), "a".repeat(59));
});

test("a file waits while the server is busy, and stops at a refusal", async (t) => {
  t.mock.method(globalThis, "fetch");
  globalThis.createImageBitmap = async () => ({ width: 1500, height: 1000, close() {} });
  t.after(() => delete globalThis.createImageBitmap);
  const answers = (...list) => globalThis.fetch.mock.mockImplementation(async () => {
    const [status, body] = list.shift();
    return Response.json(body, { status });
  });
  const file = new File(["x"], "bep.jpg", { type: "image/jpeg" });
  const words = { slugBase: "thu-vien", altVi: "Bếp gỗ", altEn: "" };
  answers([429, { error: "429" }], [409, { error: "retry" }], [201, { id: "thu-vien-01" }]);
  assert.equal(await send(file, words, { wait: 0 }), "");
  assert.equal(globalThis.fetch.mock.callCount(), 3);
  const sent = new URL(globalThis.fetch.mock.calls[0].arguments[0], "http://cms").searchParams;
  assert.deepEqual([sent.get("width"), sent.get("height"), sent.get("altVi"), sent.get("slugBase")], ["1500", "1000", "Bếp gỗ", "thu-vien"]);
  answers([400, { error: "bytes" }]);
  assert.match(await send(file, words, { wait: 0 }), /không đúng loại/);
  globalThis.createImageBitmap = async () => { throw new Error("broken"); };
  assert.match(await send(file, words, { wait: 0 }), /Không đọc được/);
  assert.equal(globalThis.fetch.mock.callCount(), 4);
});

test("a media says that it is being processed, has failed, or lacks a description", () => {
  const data = { altVi: "Bếp", altEn: "Kitchen" };
  const says = (alts, status, error = null) => labelsOf({ data: { ...data, ...alts }, variant: status && { key: "k", status, error } }).map(({ text }) => text);
  assert.deepEqual([says({}, "ready"), says({}, null)], [[], []]);
  assert.deepEqual(says({ altEn: " " }, "pending"), ["Đang xử lý", "Thiếu alt"]);
  assert.deepEqual(says({}, "error", "size"), ["Lỗi"]);
  assert.match(labelsOf({ data, variant: { key: "k", status: "error", error: "size" } })[0].why, /không khớp/);
  assert.deepEqual(labelsOf({ data: { ...data, altEn: " " }, variant: null }).map(({ text }) => text), ["Thiếu alt"]);
});

test("a look at the first page again keeps the ones loaded further down, each once", () => {
  const item = (id, version) => ({ id, version });
  assert.deepEqual(merged([item("c", 1), item("a", 2)], [item("a", 1), item("b", 1)]), [item("c", 1), item("a", 2), item("b", 1)]);
});

test("the first page read again takes away what the server left out of it, and keeps what was scrolled in", () => {
  const item = (id, updatedAt) => ({ id, updatedAt });
  const old = [item("a", "5"), item("b", "4"), item("c", "3"), item("d", "2")];
  assert.deepEqual(refreshed([item("a", "6"), item("c", "3")], true, old), [item("a", "6"), item("c", "3"), item("d", "2")], "b is gone, d is on the next page");
  assert.deepEqual(refreshed([item("a", "6")], false, old), [item("a", "6")]);
});
