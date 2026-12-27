// The words of the status, trash and log panels (cms-editor-ops R1, R4, R5).
import assert from "node:assert/strict";
import test from "node:test";
import { COMMANDS as WORDS, refusalOf, targetOf } from "../../src/admin/panels/log-words.ts";
import { liveText, runText, stagingText } from "../../src/admin/panels/status-words.ts";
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

const OLD = { commit: "a", snapshotId: "1", at: "2026-12-26T02:00:00.000Z" };
const NEW = { commit: "a", snapshotId: "2", at: "2026-12-27T02:00:00.000Z" };
const status = { paused: false, dispatchError: null, contentBuild: "idle", buildRun: null, stagingBehind: false, staging: NEW, live: OLD, deployments: [NEW, OLD], releases: [OLD], liveJob: null };

test("staging says where the last save is on its way", () => {
  const says = (change) => stagingText({ ...status, ...change });
  assert.match(says({}), /^Đã lên lúc 27.12.2026/);
  assert.equal(says({ contentBuild: "pending" }), "Đang chờ");
  assert.equal(says({ contentBuild: "pending", buildRun: { status: "completed" } }), "Đang chờ");
  assert.equal(says({ contentBuild: "pending", buildRun: { status: "in_progress" } }), "Đang dựng");
  assert.match(says({ contentBuild: "pending", stagingBehind: true }), /lâu hơn thường lệ/);
  assert.match(says({ contentBuild: "failed" }), /^Lỗi/);
  assert.match(says({ dispatchError: "502" }), /^Lỗi/);
  assert.match(says({ paused: true, contentBuild: "failed" }), /^Tạm dừng/);
  assert.match(says({ staging: null }), /^Chưa đọc được/);
});

test("the live site says which release it runs, and whether staging is ahead", () => {
  const says = (change) => liveText({ ...status, ...change });
  assert.match(says({}), /^Bản phát hành lúc 26.12.2026.*staging có thay đổi chưa phát hành$/);
  assert.doesNotMatch(says({ live: NEW, releases: [NEW, OLD] }), /chưa phát hành/);
  // A rollback writes no marker, so the time is that of the build which runs, not of the newest marker.
  assert.match(says({ releases: [NEW, OLD], liveJob: { kind: "rollback", phase: "done" } }), /^Đã quay về bản lúc 26.12.2026/);
  assert.equal(says({ liveJob: { kind: "release", phase: "running" } }), "Đang phát hành");
  assert.match(says({ live: null }), /^Chưa đọc được/);
});

test("a build run says how it ended", () => {
  const says = (state, conclusion = null) => runText({ status: state, conclusion });
  assert.deepEqual([says("completed", "success"), says("completed", "timed_out"), says("completed", "cancelled"), says("in_progress"), says("queued")], ["Xong", "Lỗi", "Bị hủy", "Đang chạy", "Đang chờ"]);
});
