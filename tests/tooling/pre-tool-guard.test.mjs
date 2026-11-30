// AGENTS.md SSoT: the agent pre-tool guard blocks secret reads and history-destroying Git commands.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { verdict } from "../../scripts/tooling/pre-tool-guard.mjs";

const bash = (command) => verdict({ tool_name: "Bash", tool_input: { command } });

test("blocks secret reads and destructive Git commands", () => {
  for (const c of ["cat .env", "head -5 src/.env.local", "type .dev.vars", "Get-Content ops\\ad.keytab", "cat ~/.ssh/id_ed25519", "git push --force origin x", "git push -f", "git push --force-with-lease", "git reset --hard HEAD~1", "git commit --no-verify -m x"]) {
    assert.ok(bash(c), c);
  }
  assert.ok(verdict({ tool_name: "Read", tool_input: { file_path: "/repo/.env" } }));
});

test("allows ordinary work", () => {
  for (const c of ["cat .env.example", "pnpm qa:docs", "git push -u origin claude/x", "grep -rn environment src", "ls -a", "git reset --soft HEAD~1"]) {
    assert.equal(bash(c), null, c);
  }
  assert.equal(verdict({ tool_name: "Read", tool_input: { file_path: "docs/key-terms.md" } }), null);
  assert.equal(verdict(null), null);
});

test("every command-running tool passes through the guard", async () => {
  const { readFileSync } = await import("node:fs");
  const settings = JSON.parse(readFileSync(".claude/settings.json", "utf8"));
  const guards = settings.hooks.PreToolUse.filter((h) => h.hooks.some((x) => x.command.includes("pre-tool-guard.mjs")));
  const matchers = guards.map((h) => new RegExp(`^(${h.matcher})$`));
  // Shell tools of Claude Code on Windows and the desktop app's terminal tool run commands too (PR #1199 review).
  for (const tool of ["Bash", "PowerShell", "mcp__terminal__run_in_terminal", "Read", "Edit", "Write", "Grep"]) {
    assert.ok(matchers.some((m) => m.test(tool)), tool);
  }
  // The cloud setup writes the same hook into ~/.claude/settings.json; both matchers stay identical.
  const cloud = readFileSync("scripts/tooling/cloud-setup.sh", "utf8").match(/PreToolUse\.push\(\{ matcher: "([^"]+)"/)?.[1];
  assert.equal(cloud, guards[0].matcher);
  assert.ok(verdict({ tool_name: "PowerShell", tool_input: { command: "Get-Content .env" } }));
  assert.ok(verdict({ tool_name: "mcp__terminal__run_in_terminal", tool_input: { command: "git push --force" } }));
});

test("reads the Codex command array", () => {
  assert.ok(verdict({ tool_name: "exec_command", tool_input: { cmd: ["bash", "-lc", "cat .env"] } }));
  assert.ok(verdict({ tool_name: "exec_command", tool_input: { cmd: "git reset --hard" } }));
  assert.ok(verdict({ tool_name: "exec_command", tool_input: { command: "", cmd: ["cat", ".env"] } }), "an empty command field does not hide cmd");
  assert.ok(verdict({ tool_name: "PowerShell", tool_input: { command: "Get-Content -Path .env,notes.txt" } }), "a comma-separated path list");
  assert.equal(verdict({ tool_name: "exec_command", tool_input: { cmd: ["ls", "-a"] } }), null);
});

test("answers each host in its own format", () => {
  const run = (payload) => spawnSync(process.execPath, ["scripts/tooling/pre-tool-guard.mjs"], { input: JSON.stringify(payload), encoding: "utf8" });
  const claude = run({ tool_name: "Bash", tool_input: { command: "cat .env" } });
  assert.equal(claude.status, 2);
  assert.match(claude.stderr, /Blocked/);
  assert.equal(run({ tool_name: "Bash", tool_input: { command: "ls" } }).status, 0);
  const agy = run({ toolCall: { args: { CommandLine: "git reset --hard" } } });
  assert.equal(JSON.parse(agy.stdout).decision, "deny");
});
