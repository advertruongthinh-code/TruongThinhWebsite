// TOOLING.md "Hook phiên" (owner 2026-11-30, Mức 4): the Stop gate reminds about emoji, long raw logs, long reports and
// source edits without an independent reviewer; for now it only warns and never stops a turn from ending.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { test } from "node:test";
import { LIMITS, longestFence, stopNotes } from "../../scripts/tooling/stop-gate.mjs";

// A dingbat check mark, built from its code point so the file itself has no emoji.
const CHECK = String.fromCodePoint(0x2714);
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
  assert.equal(longestFence("````\n```\ninner\n```\nafter\n````"), 4);
  assert.equal(longestFence("```\n~~~\nx\n```"), 2);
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

// agent-rule-model-routing.md "Advisor" (ops#22): the gate reads the thread's transcript, including a subagent's own file.
test("a subagent on Opus calling the advisor on its own is reported once; its report skips the reply checks", (t) => {
  const root = mkdtempSync(join(tmpdir(), "tt-stop-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const transcript = join(root, "agent-a1.jsonl");
  const call = { type: "assistant", timestamp: "2026-11-30T10:00:01.000Z", message: { model: "claude-opus-5-5", content: [{ type: "server_tool_use", id: "srv1", name: "advisor" }] } };
  writeFileSync(transcript, [{ type: "attachment", attachment: { type: "advisor_tool", available: true } }, call].map((e) => JSON.stringify(e)).join("\n"));
  const run = (payload) => spawnSync(process.execPath, ["scripts/tooling/stop-gate.mjs"], { input: JSON.stringify(payload), encoding: "utf8", env: { ...process.env, CLAUDE_PROJECT_DIR: root } });
  const payload = { session_id: "s3", hook_event_name: "SubagentStop", agent_id: "a1", agent_transcript_path: transcript, last_assistant_message: "x".repeat(LIMITS.reportChars + 1) };
  const first = run(payload);
  assert.equal(first.status, 0);
  const out = JSON.parse(first.stdout);
  assert.equal(out.decision, undefined, "warn mode never blocks");
  assert.match(out.systemMessage, /claude-opus-5-5 called the advisor 1 times/);
  assert.doesNotMatch(out.systemMessage, /characters/, "a subagent report is not held to the reply length");
  assert.equal(run(payload).stdout, "", "the same call is not reported twice");
  assert.equal(run({ ...payload, agent_transcript_path: join(root, "missing.jsonl") }).stdout, "", "an unreadable transcript stays silent");
});

test("a SubagentStop never swallows the main thread's review reminder", (t) => {
  const root = mkdtempSync(join(tmpdir(), "tt-stop-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, ".tmp", "hooks"), { recursive: true });
  writeFileSync(join(root, ".tmp", "hooks", "s4.json"), JSON.stringify({ sourceEdits: 2, reviewedEdits: 0 }));
  const transcript = join(root, "agent-a2.jsonl");
  const call = { type: "assistant", timestamp: "2026-11-30T10:00:01.000Z", message: { model: "claude-opus-5-5", content: [{ type: "server_tool_use", id: "srv9", name: "advisor" }] } };
  writeFileSync(transcript, JSON.stringify(call));
  const run = (payload) => spawnSync(process.execPath, ["scripts/tooling/stop-gate.mjs"], { input: JSON.stringify(payload), encoding: "utf8", env: { ...process.env, CLAUDE_PROJECT_DIR: root } });
  assert.match(run({ session_id: "s4", hook_event_name: "SubagentStop", agent_id: "a2", agent_transcript_path: transcript, last_assistant_message: "ok" }).stdout, /advisor/);
  assert.match(JSON.parse(run({ session_id: "s4", hook_event_name: "Stop", last_assistant_message: "ok" }).stdout).systemMessage, /review/);
});

test("Stop and SubagentStop both run the gate", () => {
  const settings = JSON.parse(readFileSync(".claude/settings.json", "utf8"));
  for (const event of ["Stop", "SubagentStop"]) assert.ok(settings.hooks[event].some((h) => h.hooks.some((x) => x.command.includes("stop-gate.mjs"))), event);
});
