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

// ops#33: source changed by any tool (Python, sed, PowerShell) shows up in Git; the Stop gate reads Git, not tool names.
test("source changed outside the edit tools gets a lookup and a review reminder", async () => {
  const { lookupNotes } = await import("../../scripts/tooling/stop-gate.mjs");
  const files = ["src/site/a.js"];
  const all = () => true;
  assert.deepEqual(lookupNotes([], {}, all), []);
  const notes = lookupNotes(files, {}, all);
  assert.match(notes.join(" "), /src\/site\/a\.js.*Graphify.*Serena/);
  assert.match(notes.join(" "), /review/);
  assert.deepEqual(lookupNotes(files, { graphify: true, serena: true, reviews: ["abc"] }, all), []);
  assert.doesNotMatch(lookupNotes(files, { reviews: ["abc"] }, (d) => d === ".serena").join(" "), /Graphify/);
  assert.deepEqual(lookupNotes(["src/site/assets/a.webp", "docs/x.md"], {}, all), [], "only code files count");
});

test("the hook reads Git in the session cwd and reminds once per set of changed files", (t) => {
  const root = mkdtempSync(join(tmpdir(), "tt-stop-git-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const git = (...a) => spawnSync("git", a, { cwd: root, encoding: "utf8" });
  git("init", "-q");
  for (const d of ["graphify-out", ".serena", "src/site"]) mkdirSync(join(root, d), { recursive: true });
  writeFileSync(join(root, "src/site/a.js"), "export const a = 1;\n");
  const run = () => spawnSync(process.execPath, ["scripts/tooling/stop-gate.mjs"], { input: JSON.stringify({ session_id: "g1", cwd: root, last_assistant_message: "ok" }), encoding: "utf8", env: { ...process.env, CLAUDE_PROJECT_DIR: root } });
  const first = run();
  assert.match(JSON.parse(first.stdout).systemMessage, /src\/site\/a\.js.*Graphify/);
  assert.match(readFileSync(join(root, ".tmp", "hooks", "reminders.log"), "utf8"), /\tg1\tstop-lookup\t/);
  assert.equal(run().stdout, "", "the same files are reminded once");
  writeFileSync(join(root, "src/site/b.js"), "export const b = 1;\n");
  assert.match(JSON.parse(run().stdout).systemMessage, /b\.js/, "a new file is a new set");
});
