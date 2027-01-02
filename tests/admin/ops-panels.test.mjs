// The words of the status, trash and log panels (cms-editor-ops R1, R4, R5).
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { COMMANDS as WORDS, refusalOf, targetOf } from "../../src/admin/panels/log-words.ts";
import { blockText, liveText, runText, stagingText, stopText, versionOf, warningsOf } from "../../src/admin/panels/status-words.ts";
import { daysLeft } from "../../src/admin/panels/trash-list.ts";
import { COMMANDS } from "../../src/worker/router.ts";

test("every command that leaves a row in the log has a Vietnamese name", () => {
  const written = Object.keys(COMMANDS).filter((name) => COMMANDS[name].method !== "GET");
  assert.deepEqual(written.filter((name) => !WORDS[name]), []);
});

test("every refusal the server writes to the log has Vietnamese words", () => {
  const root = new URL("../../src/worker/", import.meta.url);
  const text = readdirSync(root, { recursive: true }).filter((name) => name.endsWith(".ts")).map((name) => readFileSync(new URL(name, root), "utf8")).join("\n");
  const codes = [...text.matchAll(/new HttpError\((\d{3}), \{ error: "([a-z-]+)"/g)].map(([, status, code]) => `${status} ${code}`);
  assert.ok(codes.length > 40);
  assert.deepEqual([...new Set(codes)].filter((result) => refusalOf({ result }).startsWith("lỗi")), []);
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

test("a site says its version, or why there is none", () => {
  assert.deepEqual([{ version: "0.01+1937" }, { version: null }, null].map(versionOf), ["0.01+1937", "chưa đánh số", "chưa đọc được"]);
});

test("a build run says how it ended", () => {
  const says = (state, conclusion = null) => runText({ status: state, conclusion });
  assert.deepEqual([says("completed", "success"), says("completed", "timed_out"), says("completed", "cancelled"), says("in_progress"), says("queued")], ["Xong", "Lỗi", "Bị hủy", "Đang chạy", "Đang chờ"]);
});

test("every reason that stops a release has its own words", () => {
  const other = blockText("something", "content");
  const codes = ["cms-not-live", "paused", "staging-unreadable", "staging-changed", "staging-behind", "staging-failed", "live-unreadable", "already-released", "needs-code", "release-running"];
  const words = codes.map((code) => blockText(code, "content"));
  assert.equal(new Set([...words, other]).size, codes.length + 1);
  assert.notEqual(blockText("already-released", "all"), blockText("already-released", "content"));
  assert.equal(new Set(["staging-changed", "snapshot-changed", "ci-red", "cancelled", "unknown", "build"].map(stopText)).size, 6);
});

test("the owner is warned of what needs a hand, staff only of a failed build", () => {
  const now = Date.parse("2026-12-27T08:00:00.000Z");
  const fine = { ...status, cronAt: "2026-12-27T07:59:00.000Z", cronStale: false, tokenExpiresAt: "2027-06-01T00:00:00.000Z", backupAt: "2026-12-26T18:00:00.000Z", accessDrift: null };
  const says = (change, owner = true) => warningsOf({ ...fine, ...change }, owner, now).map(({ text }) => text).join(" ");
  assert.equal(says({}), "");
  assert.equal(says({ cronAt: null, cronStale: true, tokenExpiresAt: null, backupAt: null }), "", "what is not known is no warning");
  const wrong = { contentBuild: "failed", dispatchError: "502", cronStale: true, tokenExpiresAt: "2027-01-05T00:00:00.000Z", backupAt: "2026-12-24T06:00:00.000Z", accessDrift: { onlyAccess: ["a"], onlyAccounts: ["b"] } };
  assert.equal(warningsOf({ ...fine, ...wrong }, true, now).length, 6);
  assert.match(says(wrong), /05.01.2027.*đã 3 ngày.*2 email/);
  assert.match(says(wrong, false), /^Lần đưa lên staging gần nhất bị lỗi\.$/);
});
