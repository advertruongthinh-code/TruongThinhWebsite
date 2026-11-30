// TOOLING.md "Hook phiên" (owner 2026-11-30, Mức 4): the Stop gate reminds about emoji, long raw logs, long reports and
// source edits without an independent reviewer; for now it only warns and never stops a turn from ending.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { test } from "node:test";
import { LIMITS, longestFence, stopNotes } from "../../scripts/tooling/stop-gate.mjs";

const fence = (n) => ["```", ...Array.from({ length: n }, (_, i) => `line ${i}`), "```"].join("\n");

test("a plain short reply passes", () => {
  assert.deepEqual(stopNotes("Đã xong. Bước tiếp theo: merge PR."), []);
  assert.deepEqual(stopNotes(undefined), []);
});

test("emoji, a long raw block and a long report each get a reminder", () => {
  assert.match(stopNotes("Xong \u{2705}")[0], /emoji/);
  assert.equal(stopNotes(fence(LIMITS.logLines)).length, 0, "exactly the limit passes");
  assert.match(stopNotes(fence(LIMITS.logLines + 1))[0], /46 lines/);
  assert.match(stopNotes("x".repeat(LIMITS.reportChars + 1))[0], /3201 characters/);
});

test("an unclosed fence counts to the end", () => {
  assert.equal(longestFence(`a\n\`\`\`\n${"x\n".repeat(50)}`), 51);
  assert.equal(longestFence("~~~\na\n~~~\n```\nb\nc\n```"), 2);
});

test("source edits without a reviewer get a reminder; with one they do not", () => {
  assert.match(stopNotes("ok", { sourceEdits: 2 })[0], /no independent reviewer/);
  assert.deepEqual(stopNotes("ok", { sourceEdits: 2, reviews: ["abc"] }), []);
  assert.deepEqual(stopNotes("ok", { graphify: true }), []);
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
  assert.match(out.systemMessage, /emoji.*reviewer/);
  assert.match(readFileSync(join(root, ".tmp", "hooks", "reminders.log"), "utf8"), /\ts1\tstop\t/);
  assert.equal(run({ session_id: "s1", stop_hook_active: true, last_assistant_message: "Xong \u{2705}" }).stdout, "");
  assert.equal(run({ session_id: "s2", last_assistant_message: "ok" }).stdout, "");
});
