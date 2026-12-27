// What the canvas says when a page does not build, and which failures it tries again (cms-editor R3).
import assert from "node:assert/strict";
import test from "node:test";
import { MESSAGES } from "../../src/admin/api.js";
import { failureOf } from "../../src/admin/canvas/failure.ts";
import { loadContext, loadRepoFiles } from "../../src/admin/site-context.js";

globalThis.window = new EventTarget();
const answer = (reply) => { globalThis.fetch = async () => (reply instanceof Error ? Promise.reject(reply) : reply()); };
const failed = async (load) => failureOf(await load().then(() => assert.fail("it loaded"), (error) => error));

test("data that does not load is tried again, and a later try that works is used", async () => {
  for (const load of [loadContext, loadRepoFiles]) for (const reply of [new TypeError("Failed to fetch"), () => new Response("", { status: 503 })]) {
    answer(reply);
    const { note, again } = await failed(load);
    assert.match(note, /^Chưa tải được dữ liệu cho xem trước\./);
    assert.equal(again, true);
  }
  answer(() => Response.json(["/a.webp"]));
  assert.deepEqual(await loadRepoFiles(), new Set(["/a.webp"]));
});

test("an expired session asks for a new page load, not for another try", async () => {
  answer(() => new Response("<html>", { status: 401, headers: { "Content-Type": "text/html" } }));
  assert.deepEqual(await failed(loadContext), { note: MESSAGES.session, again: false });
});

test("a page that does not build names the reason and does not blame the open record", () => {
  const { note, again } = failureOf(new Error("client logo bcj is missing nameEn"));
  assert.match(note, /client logo bcj is missing nameEn/);
  assert.match(note, /lỗi của CMS, không phải của mục đang mở/);
  assert.doesNotMatch(note, /Sửa các mục/);
  assert.equal(again, false);
});
