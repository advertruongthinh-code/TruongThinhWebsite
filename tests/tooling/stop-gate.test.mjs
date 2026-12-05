// TOOLING.md "Hook phiên" (owner 2026-11-30, Mức 4): the Stop gate reminds about emoji, long reports and
// source edits without an independent reviewer; for now it only warns and never stops a turn from ending.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { test } from "node:test";
import { fences, LIMITS, stopNotes } from "../../scripts/tooling/stop-gate.mjs";

// A dingbat check mark, built from its code point so the file itself has no emoji.
const CHECK = String.fromCodePoint(0x2714);

test("a plain short reply passes", () => {
  assert.deepEqual(stopNotes("Đã xong. Bước tiếp theo: merge PR."), []);
  assert.deepEqual(stopNotes(undefined), []);
});

test("emoji and a long report each get a reminder", () => {
  assert.match(stopNotes("Xong \u{2705}")[0], /emoji/);
  assert.match(stopNotes("x".repeat(LIMITS.reportChars + 1))[0], /3201 characters/);
});

test("a raw block has no line limit (owner 2026-12-06)", () => {
  assert.deepEqual(stopNotes(["```", ...Array(200).fill("x"), "```"].join("\n")), []);
});

test("an unclosed fence runs to the end", () => {
  assert.deepEqual(fences("a\n```\nx\ny"), [{ start: 1, end: 4 }]);
  assert.deepEqual(fences("~~~\na\n~~~\n```\nb\nc\n```"), [{ start: 0, end: 2 }, { start: 3, end: 6 }]);
});

test("unreviewed source edits get one reminder; edits after a review get a new one", () => {
  assert.match(stopNotes("ok", { sourceEdits: 2 })[0], /after its last independent review/);
  assert.deepEqual(stopNotes("ok", { sourceEdits: 2 }, 2), [], "the same batch is reminded once");
  assert.deepEqual(stopNotes("ok", { sourceEdits: 2, reviewedEdits: 2 }), []);
  assert.equal(stopNotes("ok", { sourceEdits: 3, reviewedEdits: 2 }, 2).length, 1, "an edit after the review is new");
  assert.deepEqual(stopNotes("ok", { graphify: true }), []);
});

test("check marks inside quoted output are not emoji; nested fences close on their own marker", () => {
  assert.deepEqual(stopNotes(`Kết quả:\n\`\`\`\n${CHECK} test a\n\`\`\``), []);
  assert.match(stopNotes(`Xong ${CHECK}`)[0], /emoji/, "the same mark in prose still counts");
  assert.deepEqual(fences("````\n```\ninner\n```\nafter\n````"), [{ start: 0, end: 5 }]);
  assert.deepEqual(fences("```\n~~~\nx\n```"), [{ start: 0, end: 3 }]);
});

test("the hook warns through systemMessage, logs, and stays silent while a stop hook is continuing", (t) => {
  const root = mkdtempSync(join(tmpdir(), "tt-stop-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, ".tmp", "hooks"), { recursive: true });
  writeFileSync(join(root, ".tmp", "hooks", "s1.json"), JSON.stringify({ sourceEdits: 1 }));
  const run = (payload) => spawnSync(process.execPath, ["scripts/tooling/stop-gate.mjs"], { input: JSON.stringify(payload), encoding: "utf8", env: { ...process.env, CLAUDE_PROJECT_DIR: root } });
  const warned = run({ session_id: "s1", last_assistant_message: "Xong \u{2705}" });
  assert.equal(warned.status, 0);
  const out = JSON.parse(warned.stdout);
  assert.equal(out.decision, undefined, "warn mode never blocks");
  assert.match(out.systemMessage, /emoji.*review/);
  assert.match(readFileSync(join(root, ".tmp", "hooks", "reminders.log"), "utf8"), /\ts1\tstop\t/);
  assert.equal(run({ session_id: "s1", stop_hook_active: true, last_assistant_message: "Xong \u{2705}" }).stdout, "");
  assert.equal(run({ session_id: "s1", last_assistant_message: "ok" }).stdout, "", "the unreviewed batch is not reminded twice");
  assert.equal(run({ session_id: "s2", last_assistant_message: "ok" }).stdout, "");
});
