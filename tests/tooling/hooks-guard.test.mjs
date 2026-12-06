// Session hooks that block a tool call (docs/operations/hooks.md HK1-HK4, HK11, HK12): token printing, Git commands that
// skip hooks or rewrite history, merging without the owner, subagent routing, ultracode without the owner's words and
// memory written in Vietnamese. Every case is a violation or a valid call from plan_notes.md section 6.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { normalizeTool, verdict } from "../../scripts/tooling/pre-tool-guard.mjs";
import { subagentVerdict } from "../../scripts/tooling/hooks/subagent.mjs";
import { ultracodeVerdict } from "../../scripts/tooling/hooks/ultracode.mjs";
import { latestOwnerMessage } from "../../scripts/tooling/hooks/transcript.mjs";
import { memoryVerdict } from "../../scripts/tooling/hooks/memory.mjs";

const routes = JSON.parse(readFileSync("scripts/tooling/routes.json", "utf8"));
const shell = (command, ctx) => verdict({ tool_name: "Bash", tool_input: { command } }, ctx);
const onBranch = (name) => ({ branch: () => name });
const anchor = (code) => new RegExp(`docs/operations/hooks\\.md#${code}\\b`);

test("HK1 blocks printing the GitHub token and allows the plain status", () => {
  for (const c of ["gh auth token", "gh auth status -t", "gh auth status --show-token", "bash -c 'gh auth token'"]) {
    const v = shell(c);
    assert.match(v ?? "", /^Blocked HK1/, c);
    assert.match(v, anchor("HK1"), c);
  }
  for (const c of ["gh auth status", "gh auth login --help", "gh pr view 1"]) assert.equal(shell(c), null, c);
});

test("HK2 reads Git by subcommand: global options, flag order, clusters and abbreviations do not hide a violation", () => {
  const violations = [
    "git -C ../x reset --hard", "git reset -q --hard", "git reset HEAD~1 --hard", "git --no-pager reset --hard", "git.exe reset --hard",
    "git reset --har", "git push origin +feature", "git push -uf origin x", "git push -fu origin x", "git push --forc origin x",
    "git push --force-with-lease=x origin x", "git push --mirror", "git commit -n -m x", "git commit -nm x",
    "git -c core.hooksPath=/dev/null commit -m x", "git config core.hooksPath /tmp/x", "git config --global core.hooksPath x",
    "git config --unset core.hooksPath", "bash -c 'git -C x reset --hard'", "git commit --no-verify -m x",
    // A shell flag cluster ending in m is no commit message: the wrapped command is still read (pre-commit review).
    "bash -cm 'git push --force origin x'", "bash -cm 'git push --force origin x' git", "sudo -u git bash -cm 'git push --force origin x'",
    "git commit -nm x", "git push -qm 'git push --force origin x'",
  ];
  for (const c of violations) {
    const v = shell(c, onBranch("claude/x"));
    assert.match(v ?? "", /^Blocked HK2/, c);
    assert.match(v, anchor("HK2"), c);
  }
  const valid = [
    "git config --get core.hooksPath", "git push --dry-run origin x", "git commit -m \"explain the -n flag\"", "git commit -am x",
    "git reset --soft HEAD~1", "git push -u origin claude/x", "git push origin --delete old", "git log -n 5", "git clean -fdx",
    "git checkout -- .", "git branch -D x", "git -C ../x status", "git config user.name", "git commit -uno -m x", "git commit -am 'mention git push --force'",
  ];
  for (const c of valid) assert.equal(shell(c, onBranch("claude/x")), null, c);
});

test("HK3 blocks merging a PR, turning on auto-merge and pushing main", () => {
  const violations = [
    "gh pr merge 1 --auto", "gh pr merge 12 --squash", "gh api -X PUT repos/o/r/pulls/1/merge",
    "gh api graphql -f query='mutation { mergePullRequest(input: {}) { clientMutationId } }'",
    "gh api graphql -f query='mutation { enablePullRequestAutoMerge(input: {}) { clientMutationId } }'",
    "gh api -X PATCH repos/o/r -f allow_auto_merge=true", "gh repo edit --enable-auto-merge",
    "git push origin main", "git push origin HEAD:main", "git push origin x:refs/heads/main",
  ];
  for (const c of violations) {
    const v = shell(c, onBranch("claude/x"));
    assert.match(v ?? "", /^Blocked HK3/, c);
    assert.match(v, anchor("HK3"), c);
  }
  // A push without a refspec pushes the current branch.
  assert.match(shell("git push", onBranch("main")) ?? "", /^Blocked HK3/);
  assert.match(shell("git push -u origin", onBranch("main")) ?? "", /^Blocked HK3/);
  const valid = ["gh pr merge --help", "gh pr view 1", "gh api repos/o/r/pulls/1/merge", "gh api -X PATCH repos/o/r -f allow_auto_merge=false",
    "git push origin claude/main-fix", "git push origin maintenance", "git push"];
  for (const c of valid) assert.equal(shell(c, onBranch("claude/x")), null, c);
  const autoMerge = (enabled) => verdict({ tool_name: "mcp__ccd_pr__set_auto_merge", tool_input: { enabled, url: "https://github.com/o/r/pull/1" } });
  assert.match(autoMerge(true) ?? "", /^Blocked HK3/);
  assert.equal(autoMerge(false), null);
});

test("tool names of MCP servers loaded through a plugin read as the plain server name", () => {
  assert.equal(normalizeTool("mcp__serena__find_symbol"), "mcp__serena__find_symbol");
  assert.equal(normalizeTool("mcp__plugin_probe-mcp_serena__find_symbol"), "mcp__serena__find_symbol");
  assert.equal(normalizeTool("mcp__plugin_graphify_graphify__query_graph"), "mcp__graphify__query_graph");
  for (const odd of ["mcp__pluginx_serena__a", "mcp__plugin__serena__a", "Read", ""]) assert.equal(normalizeTool(odd), odd, odd);
});

test("the session record reads plugin MCP names, counts serena_repl as an edit and a worktree file as source", async () => {
  const { sessionNote } = await import("../../scripts/tooling/pre-tool-guard.mjs");
  const ctx = { root: "E:/repo", exists: () => true, head: () => "abc" };
  const state = {};
  sessionNote({ tool_name: "mcp__plugin_probe-mcp_serena__find_symbol", tool_input: {} }, state, ctx);
  sessionNote({ tool_name: "mcp__plugin_graphify_graphify__query_graph", tool_input: {} }, state, ctx);
  assert.equal(state.serena, true);
  assert.equal(state.graphify, true);
  const fresh = {};
  assert.ok(sessionNote({ tool_name: "mcp__plugin_x_serena__replace_content", tool_input: { relative_path: "src/site/a.js" } }, fresh, ctx));
  assert.ok(sessionNote({ tool_name: "mcp__serena__serena_repl", tool_input: { relative_path: "src/site/a.js" } }, {}, ctx));
  assert.equal(fresh.serena, undefined);
  // ops#34: an edit inside a worktree of the main checkout is source of that worktree.
  const wt = {};
  assert.ok(sessionNote({ tool_name: "Edit", tool_input: { file_path: "E:/repo/.claude/worktrees/w/src/site/a.js" } }, wt, ctx));
  assert.equal(wt.sourceEdits, 1);
});

const call = (input, extra = {}) => ({ subagent_type: "general-purpose", prompt: "x", ...input, ...extra });
const hk4 = (input, owner = "") => subagentVerdict(input, { routes, owner });

test("HK4 blocks a subagent call off its route and passes one on it", () => {
  const blocked = [
    [call({ description: "[explorer K1] find x", model: "sonnet", effort: "high" }), "higher model without leo:"],
    [call({ description: "find x", model: "haiku", effort: "high" }), "no role"],
    [call({ description: "[nobody K1] find x", model: "haiku", effort: "high" }), "unknown role"],
    [call({ description: "[explorer K4] find x", model: "haiku", effort: "high" }), "level out of range"],
    [call({ description: "[explorer K1] find x" }), "bare call without model and effort"],
    [call({ description: "[explorer K1] find x", model: "haiku" }), "no effort"],
    [call({ description: "[explorer K1] find x", model: "haiku", effort: "low" }), "lower effort"],
    [call({ description: "[code-reviewer K3] review", model: "sonnet", effort: "high" }), "lower model"],
    [call({ description: "[plan K1] plan", model: "fable", effort: "high" }), "fable without a link"],
    [call({ description: "[plan K1] leo: big plan", model: "fable", effort: "high" }), "fable is outside the scale"],
    [{ subagent_type: "code-reviewer", description: "[code-reviewer K3] review", model: "sonnet", effort: "high", prompt: "x" }, "persona with a lower model"],
    [{ subagent_type: "code-reviewer", description: "review", prompt: "x" }, "persona without a role"],
    [call({ description: "[deep-research K1] research", model: "opus", effort: "medium" }), "skill name is not a role"],
  ];
  for (const [input, why] of blocked) {
    const v = hk4(input);
    assert.match(v ?? "", /^Blocked HK4/, why);
    assert.match(v, anchor("HK4"), why);
  }
  const passed = [
    [call({ description: "[explorer K1] find x", model: "haiku", effort: "high" }), "same model, higher effort"],
    [call({ description: "[explorer K1] find x", model: "haiku", effort: "medium" }), "exact route"],
    [call({ description: "[explorer K1] leo: context dài", model: "sonnet", effort: "high" }), "higher model with leo:"],
    [call({ description: "[plan K1] owner asked https://github.com/o/r/issues/1#issuecomment-2", model: "fable", effort: "high" }), "fable with a link"],
    [{ subagent_type: "code-reviewer", description: "[code-reviewer K3] review", prompt: "x" }, "persona keeps its frontmatter"],
    [{ subagent_type: "fork", description: "continue", prompt: "x" }, "fork runs on the session model"],
    [call({ description: "[security-auditor K3] audit", model: "opus", effort: "xhigh", subagent_type: "security-auditor" }), "persona with its route"],
  ];
  for (const [input, why] of passed) assert.equal(hk4(input), null, why);
});

test("HK4: the owner's 'miễn routing' lets a bare call through until his next message; a nested call follows the same rules", () => {
  const bare = call({ description: "research" });
  assert.match(hk4(bare) ?? "", /^Blocked HK4/);
  assert.equal(hk4(bare, "Chạy deep-research, miễn routing lần này"), null);
  assert.equal(hk4(bare, "MIỄN ROUTING"), null);
  assert.match(hk4(bare, "routing") ?? "", /^Blocked HK4/);
  assert.match(subagentVerdict({ ...bare }, { routes, owner: "", nested: true }) ?? "", /^Blocked HK4/);
});

// Transcript records as Claude Code writes them (shapes read from real transcripts, 2026-12-06).
const human = (text) => ({ type: "user", origin: { kind: "human" }, promptSource: "sdk", turnOrigin: "human", message: { role: "user", content: text } });
const cliHuman = (text) => ({ type: "user", message: { role: "user", content: text } });
const notification = (text) => ({ type: "user", origin: { kind: "task-notification" }, promptSource: "system", turnOrigin: "task_notification", message: { role: "user", content: `<task-notification>${text}</task-notification>` } });
const peer = (text) => ({ type: "user", origin: { kind: "peer", from: "local_x" }, message: { role: "user", content: text } });
const compacted = (text) => ({ type: "user", turnOrigin: "human", message: { role: "user", content: `This session is being continued from a previous conversation. ${text}` } });
const ciEvent = (text) => ({ type: "user", promptSource: "sdk", turnOrigin: "auto_continuation", textNotTyped: true, message: { role: "user", content: `<ci-monitor-event>${text}</ci-monitor-event>` } });
const synthetic = (text) => ({ type: "user", promptSource: "sdk", turnOrigin: "host_synthetic", message: { role: "user", content: `<system-reminder>${text}</system-reminder>` } });
const meta = (text) => ({ type: "user", isMeta: true, message: { role: "user", content: text } });
const toolResult = (text) => ({ type: "user", message: { role: "user", content: [{ type: "tool_result", tool_use_id: "t", content: text }] } });
const assistant = (text) => ({ type: "assistant", message: { role: "assistant", content: [{ type: "text", text }] } });
const command = (text) => ({ type: "user", turnOrigin: "human", message: { role: "user", content: `<command-name>/x</command-name><command-args>${text}</command-args>` } });

test("the owner's latest message skips notifications, peers, compaction summaries, harness text and tool results", () => {
  const phrase = "dùng ultracode";
  assert.equal(latestOwnerMessage([human("a"), human(`b ${phrase}`)]), `b ${phrase}`);
  assert.equal(latestOwnerMessage([human(`b ${phrase}`), notification(phrase.toUpperCase()), assistant("x"), toolResult("y"), meta("Base directory for this skill: x")]), `b ${phrase}`);
  for (const other of [notification, peer, compacted, ciEvent, synthetic, meta, toolResult, assistant, command]) {
    assert.equal(latestOwnerMessage([human("first"), other(phrase)]), "first", other.name);
  }
  // A CLI session writes no origin: a plain typed prompt still counts.
  assert.equal(latestOwnerMessage([cliHuman("typed in the CLI")]), "typed in the CLI");
  assert.equal(latestOwnerMessage([notification("x")]), null);
});

test("HK11 passes Workflow only when the owner's latest message says 'dùng ultracode'", () => {
  assert.equal(ultracodeVerdict(latestOwnerMessage([human("Làm việc này, Dùng Ultracode nhé")])), null);
  assert.equal(ultracodeVerdict("chỉ nhắc cụm dùng ultracode trong câu"), null);
  for (const [records, why] of [
    [[human("ultracode được không")], "the word alone"],
    [[human("dùng ultracode"), human("tiếp tục")], "the next owner message has no phrase"],
    [[human("tiếp tục"), peer("dùng ultracode")], "a peer message"],
    [[human("tiếp tục"), compacted("dùng ultracode")], "a compaction summary"],
    [[notification("dùng ultracode")], "no owner message"],
  ]) {
    const v = ultracodeVerdict(latestOwnerMessage(records));
    assert.match(v ?? "", /^Blocked HK11/, why);
    assert.match(v, anchor("HK11"), why);
  }
  // A background task notification between the owner's message and the call keeps the permission.
  assert.equal(ultracodeVerdict(latestOwnerMessage([human("dùng ultracode"), assistant("x"), notification("done")])), null);
});

test("HK12 blocks memory written in Vietnamese outside quotes and passes English", () => {
  const home = "C:/Users/u";
  const file = `${home}/.claude/projects/e--repo/memory/note.md`;
  const write = (content, file_path = file) => ({ tool_name: "Write", tool_input: { file_path, content } });
  for (const [payload, why] of [
    [write("Owner muốn đo trên máy yếu."), "Vietnamese prose"],
    [{ tool_name: "Edit", tool_input: { file_path: file.replaceAll("/", "\\"), old_string: "x", new_string: "thêm dòng" } }, "Edit, Windows path"],
    [{ tool_name: "MultiEdit", tool_input: { file_path: file, edits: [{ old_string: "a", new_string: "ok" }, { old_string: "b", new_string: "sửa" }] } }, "MultiEdit"],
  ]) {
    const v = memoryVerdict(payload);
    assert.match(v ?? "", /^Blocked HK12/, why);
    assert.match(v, anchor("HK12"), why);
  }
  for (const [payload, why] of [
    [write('Owner wants device numbers: "chỉ đo máy yếu".'), "double quotes"],
    [write("UI label `Liên hệ` stays as is."), "backticks"],
    [write("Owner said:\n> Đừng hỏi lại.\nSo do not ask again."), "quote line"],
    [write("Plain English only."), "English"],
    [write("Ghi chú tiếng Việt", `${home}/repo/docs/x.md`), "not a memory file"],
    [{ tool_name: "Read", tool_input: { file_path: file } }, "a read"],
  ]) assert.equal(memoryVerdict(payload), null, why);
});

// The guard process: transcript, routes and modules load on demand; a failure of HK11 blocks, of the others passes.
test("the guard process runs HK4, HK11 and HK12 and takes the right exit when its input breaks", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "tt-hooks-guard-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const transcript = (records) => {
    const file = join(dir, `t${Math.random().toString(36).slice(2)}.jsonl`);
    writeFileSync(file, records.map((r) => JSON.stringify(r)).join("\n") + "\n");
    return file;
  };
  const run = (payload) => spawnSync(process.execPath, ["scripts/tooling/pre-tool-guard.mjs"], {
    input: JSON.stringify({ session_id: "g", cwd: dir, ...payload }), encoding: "utf8", env: { ...process.env, CLAUDE_PROJECT_DIR: dir },
  });
  const workflow = (records) => run({ tool_name: "Workflow", tool_input: { script: "x" }, transcript_path: records ? transcript(records) : join(dir, "missing.jsonl") });
  assert.equal(workflow([human("dùng ultracode")]).status, 0);
  const denied = workflow([human("tiếp")]);
  assert.equal(denied.status, 2);
  assert.match(denied.stderr, /^Blocked HK11/);
  const broken = workflow(null);
  assert.equal(broken.status, 2, "HK11 blocks when the transcript cannot be read");
  assert.match(broken.stderr, /HK11/);

  const agent = (input, records = [human("x")]) => run({ tool_name: "Agent", tool_input: input, transcript_path: transcript(records) });
  const bare = agent({ subagent_type: "general-purpose", description: "x", prompt: "x" });
  assert.equal(bare.status, 2);
  assert.match(bare.stderr, /^Blocked HK4/);
  assert.equal(agent({ subagent_type: "general-purpose", description: "x", prompt: "x" }, [human("miễn routing")]).status, 0);
  assert.equal(agent({ subagent_type: "Explore", description: "[explorer K1] x", model: "haiku", effort: "medium", prompt: "x" }).status, 0);
  // HK4 cannot read its transcript: the call passes with a warning the session sees.
  const noTranscript = run({ tool_name: "Agent", tool_input: { subagent_type: "general-purpose", description: "x", prompt: "x" }, transcript_path: join(dir, "missing.jsonl") });
  assert.equal(noTranscript.status, 2, "a missing transcript only means no 'miễn routing'; the bare call is still blocked");

  const memory = run({ tool_name: "Write", tool_input: { file_path: join(dir, ".claude", "projects", "p", "memory", "a.md"), content: "Ghi chú" } });
  assert.equal(memory.status, 2);
  assert.match(memory.stderr, /^Blocked HK12/);
});

test("Antigravity's guard covers its MCP, resource, subagent and image tools (K4)", () => {
  const [entry] = JSON.parse(readFileSync(".agents/hooks.json", "utf8"))["truongthinh-secret-guard"].PreToolUse;
  const matcher = new RegExp(`^(${entry.matcher})$`);
  for (const name of ["run_command", "read_file", "write_file", "edit_file", "call_mcp_tool", "mcp_serena_find_symbol", "list_resources",
    "read_resource", "invoke_subagent", "define_subagent", "generate_image"]) {
    assert.match(name, matcher, name);
  }
});
