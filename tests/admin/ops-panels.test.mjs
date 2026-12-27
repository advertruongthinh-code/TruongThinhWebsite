// The words of the panels Nhật ký and Thùng rác (cms-editor-ops R4, R5).
import assert from "node:assert/strict";
import test from "node:test";
import { COMMANDS as WORDS, refusalOf, targetOf } from "../../src/admin/panels/log-words.ts";
import { daysLeft } from "../../src/admin/panels/trash-list.ts";
import { COMMANDS } from "../../src/worker/router.ts";

test("every command that leaves a row in the log has a Vietnamese name", () => {
  const written = Object.keys(COMMANDS).filter((name) => COMMANDS[name].method !== "GET");
  assert.deepEqual(written.filter((name) => !WORDS[name]), []);
});

test("a row says what it was about, and why it was refused", () => {
  const row = { type: "news", id: "mau-go", name: "Màu gỗ", page: null, command: "save", result: "ok" };
  assert.deepEqual([targetOf(row), refusalOf(row)], ["Màu gỗ", ""]);
  assert.equal(targetOf({ ...row, name: null }), "mau-go");
  assert.equal(targetOf({ ...row, type: "hero-slide", id: "home-hero-bep", page: "home" }), "Trang chủ · bep");
  assert.equal(targetOf({ ...row, type: "advertising-card", id: "signage/light-boxes", command: "reorder" }), "Card Advertising");
  assert.equal(targetOf({ ...row, type: null, id: "content", command: "release" }), "");
  assert.equal(refusalOf({ result: "409 slug" }), "link đã có bài khác dùng");
  assert.equal(refusalOf({ result: "429" }), "thao tác quá nhanh");
  assert.equal(refusalOf({ result: "409 something" }), "lỗi 409 something");
});

test("a record has 30 days in the trash, and no day less than none", () => {
  const at = "2026-12-01T08:00:00.000Z";
  const after = (days) => daysLeft(at, Date.parse(at) + days * 86_400_000);
  assert.deepEqual([after(0), after(0.5), after(1), after(29.5), after(31)], [30, 30, 29, 1, 0]);
});
