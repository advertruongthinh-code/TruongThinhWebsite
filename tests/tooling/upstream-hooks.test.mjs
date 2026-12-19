// HK17 (Graphify hook-guard, strict) and HK18 (Serena remind), docs/operations/hooks.md. The first part needs no
// install: event routing, the shared runner, fail-open paths and the hook tables. The second part runs the pinned
// upstream packages of this PC (skipped where .tooling has none, as on CI) against a throwaway repository, so a version
// bump that changes the deny text or the patched names fails here.
import assert from "node:assert/strict";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { test } from "node:test";
import { gitRepo } from "./git-fixture.mjs";
import { MESSAGES as GRAPHIFY, NOTE as GRAPHIFY_NOTE, kindOf, locate } from "../../scripts/tooling/hooks/graphify-guard.mjs";
import { MESSAGES as SERENA, NOTE as SERENA_NOTE, commandOf, serenaLauncher } from "../../scripts/tooling/hooks/serena-remind.mjs";
import { runUpstream } from "../../scripts/tooling/hooks/upstream-hook.mjs";
import { mainCheckout } from "../../scripts/tooling/setup/mcp.mjs";

const GUARD = "scripts/tooling/hooks/graphify-guard.mjs";
const REMIND = "scripts/tooling/hooks/serena-remind.mjs";
const HOOK_PY = join("scripts", "tooling", "hooks", "graphify_hook.py");
const hook = (script, payload, env = {}) => spawnSync(process.execPath, [script], {
  input: typeof payload === "string" ? payload : JSON.stringify(payload), encoding: "utf8", timeout: 60000, env: { ...process.env, ...env },
});
const pre = (tool, tool_input, extra = {}) => ({ hook_event_name: "PreToolUse", session_id: "s1", tool_name: tool, tool_input, ...extra });

test("graphify-guard routes each event to its hook-guard kind", () => {
  assert.equal(kindOf(pre("Read", {})), "read");
  assert.equal(kindOf(pre("Glob", {})), "read");
  assert.equal(kindOf(pre("Grep", {})), "search");
  assert.equal(kindOf(pre("Bash", {})), "search");
  assert.equal(kindOf(pre("Edit", {})), null);
  assert.equal(kindOf({ hook_event_name: "SessionStart", source: "compact" }), "compact");
  assert.equal(kindOf({ hook_event_name: "SessionStart", source: "startup" }), null);
  assert.equal(kindOf({ hook_event_name: "PostToolUse", tool_name: "mcp__graphify__query_graph" }), "stamp");
  assert.equal(kindOf({ hook_event_name: "PostToolUse", tool_name: "mcp__plugin_graphify_graphify__get_node" }), "stamp");
  assert.equal(kindOf({ hook_event_name: "PostToolUse", tool_name: "mcp__serena__find_symbol" }), null);
  // A query that failed is no orientation (trial 2026-12-13: a worktree's MCP had no graph yet).
  assert.equal(kindOf({ hook_event_name: "PostToolUse", tool_name: "mcp__graphify__query_graph",
    tool_response: [{ type: "text", text: "Error executing query_graph: graph.json not found: E:\\w\\graphify-out\\graph.json" }] }), null);
  assert.equal(kindOf({ hook_event_name: "PostToolUse", tool_name: "mcp__graphify__query_graph", tool_response: { isError: true, content: [] } }), null);
  assert.equal(kindOf({ toolCall: { name: "read_file", args: {} } }), "gemini");
  assert.equal(kindOf(null), null);
});

test("the guard is strict only on the working checkout's own graph", (t) => {
  const work = gitRepo(t, "tt-hk17-work-");
  const main = gitRepo(t, "tt-hk17-main-");
  main.put("graphify-out/graph.json", "{}");
  assert.deepEqual(locate({ root: work.dir, main: main.dir }), { graph: join(main.dir, "graphify-out"), own: false, python: null });
  work.put("graphify-out/graph.json", "{}");
  assert.equal(locate({ root: work.dir, main: main.dir }).own, true);
  assert.equal(locate({ root: join(work.dir, "none"), main: join(main.dir, "none") }).graph, undefined);
});

test("serena-remind runs remind before a tool and cleanup at session end only", () => {
  assert.equal(commandOf(pre("Grep", {})), "remind");
  assert.equal(commandOf({ hook_event_name: "SessionEnd" }), "cleanup");
  assert.equal(commandOf({ hook_event_name: "PostToolUse" }), null);
  assert.equal(commandOf(null), null);
});

test("the shared runner turns a deny into a nudge with the repo note and fails open on anything else", () => {
  const print = (value, code = 0) => ({ command: process.execPath, args: ["-e", `process.stdout.write(${JSON.stringify(value)}); process.exit(${code})`] });
  const deny = JSON.stringify({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: "graphify strict mode: x" } });
  const nudged = JSON.parse(runUpstream({ ...print(deny), note: "NOTE #HK17" }));
  assert.deepEqual(nudged.hookSpecificOutput, { hookEventName: "PreToolUse", additionalContext: "graphify strict mode: x\nNOTE #HK17" });
  const nudge = JSON.stringify({ hookSpecificOutput: { hookEventName: "PreToolUse", additionalContext: "ctx" } });
  assert.deepEqual(JSON.parse(runUpstream({ ...print(nudge), note: "NOTE" })), JSON.parse(nudge));
  assert.equal(runUpstream({ ...print("Traceback: boom") }), "");
  assert.equal(runUpstream({ ...print(deny, 1) }), "");
  assert.equal(runUpstream({ command: process.execPath, args: ["-e", "setTimeout(() => {}, 5000)"], timeout: 300 }), "");
  assert.equal(runUpstream({ command: join("no", "such", "exe"), args: [] }), "");
});

test("both hooks print nothing and exit 0 where Graphify and Serena are not installed", (t) => {
  const repo = gitRepo(t);
  for (const [script, payload] of [[GUARD, pre("Read", { file_path: join(repo.dir, "a.md") }, { cwd: repo.dir })],
    [REMIND, pre("Grep", { pattern: "x" }, { cwd: repo.dir })], [GUARD, "not json"], [REMIND, "not json"]]) {
    const run = hook(script, payload);
    assert.equal(run.status, 0, run.stderr);
    assert.equal(run.stdout, "", `${script} ${JSON.stringify(payload)}`);
  }
});

test("Antigravity always gets a decision from the Graphify hook", () => {
  const run = hook(GUARD, { toolCall: { name: "read_file", args: { Path: "x" } } });
  assert.equal(run.status, 0, run.stderr);
  assert.equal(JSON.parse(run.stdout).decision, "allow");
});

test("serenaLauncher reads the uvx command, pins and environment of the Serena MCP entry", (t) => {
  const repo = gitRepo(t);
  const file = join(repo.dir, ".mcp.json");
  writeFileSync(file, JSON.stringify({ mcpServers: { serena: { command: process.execPath,
    args: ["--python", "3.13", "--from", "serena-agent==2.1.0", "serena", "start-mcp-server"], env: { SERENA_HOME: "/x" } } } }));
  assert.deepEqual(serenaLauncher(file), { command: process.execPath, prefix: ["--python", "3.13", "--from", "serena-agent==2.1.0"], env: { SERENA_HOME: "/x" } });
  writeFileSync(file, JSON.stringify({ mcpServers: { serena: { command: join(repo.dir, "missing.exe"), args: ["--from", "x"] } } }));
  assert.equal(serenaLauncher(file), null);
  assert.equal(serenaLauncher(join(repo.dir, "none.json")), null);
});

test("Claude Code, the cloud table and Antigravity send the right calls to each hook", () => {
  const { hooks } = JSON.parse(readFileSync(".claude/settings.json", "utf8"));
  const scripts = (event, value) => (hooks[event] ?? []).filter((h) => !h.matcher || new RegExp(`^(${h.matcher})$`).test(value))
    .flatMap((h) => h.hooks.map((x) => x.command.match(/hooks\/([\w-]+\.mjs)/)?.[1])).filter(Boolean);
  for (const tool of ["Read", "Glob", "Bash", "Grep"]) assert.ok(scripts("PreToolUse", tool).includes("graphify-guard.mjs"), tool);
  for (const tool of ["Read", "Grep", "Bash", "mcp__serena__find_symbol", "mcp__plugin_x_serena__find_symbol"]) assert.ok(scripts("PreToolUse", tool).includes("serena-remind.mjs"), tool);
  for (const tool of ["Edit", "Write"]) assert.deepEqual(scripts("PreToolUse", tool).filter((s) => s !== "pre-tool-guard.mjs"), [], tool);
  assert.ok(scripts("PostToolUse", "mcp__graphify__query_graph").includes("graphify-guard.mjs"));
  assert.ok(scripts("SessionStart", "compact").includes("graphify-guard.mjs"));
  assert.ok(!scripts("SessionStart", "startup").includes("graphify-guard.mjs"));
  assert.ok(scripts("SessionEnd", "other").includes("serena-remind.mjs"));
  const agents = JSON.parse(readFileSync(".agents/hooks.json", "utf8"));
  const agy = Object.values(agents).flatMap((g) => g.PreToolUse ?? []).filter((h) => new RegExp(`^(${h.matcher})$`).test("read_file"));
  assert.ok(agy.some((h) => h.hooks.some((x) => x.command === "node ../scripts/tooling/hooks/graphify-guard.mjs")));
});

test("each nudge names its hooks.md section", () => {
  const doc = readFileSync("docs/operations/hooks.md", "utf8");
  assert.match(GRAPHIFY_NOTE, /docs\/operations\/hooks\.md#HK17$/);
  assert.match(SERENA_NOTE, /docs\/operations\/hooks\.md#HK18$/);
  assert.match(doc, /^## HK17:/m);
  assert.match(doc, /^## HK18:/m);
});

// ---- the pinned upstream packages of this PC ----------------------------------------------------------------------

const main = mainCheckout(process.cwd())?.root ?? process.cwd();
const readJson = (file) => {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return null;
  }
};
const current = readJson(join(main, ".tooling", "current.json"));
const graphify = current?.graphifyPython && existsSync(current.graphifyPython) ? current : null;
const serena = serenaLauncher(join(main, ".mcp.json"));
const noGraphify = graphify ? false : "no pinned Graphify in .tooling (CI)";

// A repository with one module, one Markdown page and a graph built by the pinned Graphify.
function graphRepo(t) {
  const repo = gitRepo(t, "tt-hk17-");
  repo.put(".gitignore", "graphify-out/\n.tooling/\n");
  repo.put(".tooling/current.json", JSON.stringify(graphify));
  repo.put("src/app.mjs", "export function render(items) {\n  return items.map((item) => item.name);\n}\n");
  repo.put("docs/guide.md", "# Guide\n\n## Setup\n\nCall `render` first.\n");
  repo.put("config.json", "{\"a\": 1}\n");
  repo.commit("README.md", "# Repo\n");
  execFileSync(graphify.graphifyExe, ["update", "."], { cwd: repo.dir, env: { ...process.env, PYTHONUTF8: "1" }, stdio: "ignore" });
  return repo;
}
const decision = (run) => (run.stdout ? JSON.parse(run.stdout).hookSpecificOutput?.permissionDecision ?? "context" : "none");
// The nudge text that replaced upstream's deny, or "" when the call got none.
const nudge = (run) => (run.stdout ? JSON.parse(run.stdout).hookSpecificOutput?.additionalContext ?? "" : "");

test("strict hook-guard nudges, never denies, on the first Read or Grep per session", { skip: noGraphify, timeout: 180000 }, (t) => {
  const repo = graphRepo(t);
  const at = (payload) => hook(GUARD, { cwd: repo.dir, ...payload });
  const read = (session, file) => at(pre("Read", { file_path: join(repo.dir, file) }, { session_id: session }));
  const first = read("a", "src/app.mjs");
  assert.equal(decision(first), "context", first.stdout);
  const reason = nudge(first);
  assert.ok(reason.startsWith(GRAPHIFY.deny), reason);
  assert.ok(reason.endsWith(GRAPHIFY_NOTE), reason);
  assert.ok(!nudge(read("a", "src/app.mjs")).startsWith(GRAPHIFY.deny));
  assert.ok(nudge(read("b", "docs/guide.md")).startsWith(GRAPHIFY.deny), "Markdown is indexed");
  assert.equal(decision(read("c", "config.json")), "none", "a file type the guard does not watch");
  assert.ok(nudge(at(pre("Grep", { pattern: "render" }, { session_id: "d" }))).startsWith(GRAPHIFY.deny));
  const compact = at({ hook_event_name: "SessionStart", source: "compact", session_id: "a" });
  assert.match(JSON.parse(compact.stdout).hookSpecificOutput.additionalContext, /knowledge graph/);
  assert.ok(nudge(read("a", "src/app.mjs")).startsWith(GRAPHIFY.deny), "compaction gives the session its strict nudge back");
  writeFileSync(join(repo.dir, "graphify-out", "needs_update"), "1");
  assert.ok(!nudge(read("e", "src/app.mjs")).startsWith(GRAPHIFY.deny), "a stale graph gets no strict nudge");
  rmSync(join(repo.dir, "graphify-out", "needs_update"));
  assert.equal(at({ hook_event_name: "PostToolUse", session_id: "f", tool_name: "mcp__graphify__query_graph", tool_input: {}, tool_response: {} }).stdout, "");
  assert.ok(existsSync(join(repo.dir, "graphify-out", "cache", "last_query_stamp")), "an MCP query writes the query stamp");
  assert.ok(!nudge(read("g", "src/app.mjs")).startsWith(GRAPHIFY.deny), "a recent query counts as orientation");
  const agy = hook(GUARD, { toolCall: { name: "read_file", args: {} } }, { CLAUDE_PROJECT_DIR: repo.dir });
  assert.equal(JSON.parse(agy.stdout).decision, "allow");
});

test("the watcher rebuilds the graph when only Markdown changes and never leaves needs_update", { skip: noGraphify, timeout: 180000 }, async (t) => {
  const repo = graphRepo(t);
  const flag = join(repo.dir, "graphify-out", "needs_update");
  writeFileSync(flag, "1");
  const watcher = spawn(graphify.graphifyPython, [join(process.cwd(), HOOK_PY), "watch"], { cwd: repo.dir, env: { ...process.env, PYTHONUTF8: "1" }, stdio: "ignore", windowsHide: true });
  // A venv python.exe on Windows starts the real interpreter as a child: stop the whole tree before the folder goes.
  const stop = () => (process.platform === "win32" ? spawnSync("taskkill", ["/T", "/F", "/PID", String(watcher.pid)], { stdio: "ignore" }) : watcher.kill());
  try {
    const labels = () => (readJson(join(repo.dir, "graphify-out", "graph.json"))?.nodes ?? []).filter((n) => String(n.source_file).endsWith("guide.md")).map((n) => n.label);
    for (let i = 0; i < 60 && existsSync(flag); i++) await sleep(500);
    assert.ok(!existsSync(flag), "the start clears needs_update");
    await sleep(4000);
    repo.put("docs/guide.md", "# Guide\n\n## Setup\n\n## Rollback Plan\n");
    for (let i = 0; i < 120 && !labels().includes("Rollback Plan"); i++) await sleep(500);
    assert.ok(labels().includes("Rollback Plan"), labels().join(", "));
    assert.ok(!existsSync(flag));
  } finally {
    stop();
    await sleep(1000);
  }
  const selftest = spawnSync(graphify.graphifyPython, [HOOK_PY, "selftest"], { encoding: "utf8" });
  assert.equal(selftest.status, 0, selftest.stdout);
});

test("Serena remind nudges on the third Grep or code read in a row and cleans up at session end", { skip: serena ? false : "no Serena MCP entry in .mcp.json (CI)", timeout: 300000 }, (t) => {
  const repo = gitRepo(t, "tt-hk18-");
  const home = join(repo.dir, ".serena-home");
  const entry = readJson(join(main, ".mcp.json")).mcpServers.serena;
  repo.put(".mcp.json", JSON.stringify({ mcpServers: { serena: { ...entry, env: { ...entry.env, SERENA_HOME: home } } } }));
  const at = (payload) => hook(REMIND, { cwd: repo.dir, ...payload });
  const greps = [1, 2, 3].map(() => at(pre("Grep", { pattern: "x" }, { session_id: "g" })));
  assert.deepEqual(greps.map(decision), ["none", "none", "context"]);
  const reason = nudge(greps[2]);
  assert.ok(reason.startsWith(SERENA.grep), reason);
  assert.ok(reason.endsWith(SERENA_NOTE), reason);
  const reads = [1, 2, 3].map(() => at(pre("Read", { file_path: join(repo.dir, "src", "a.mjs") }, { session_id: "r" })));
  assert.equal(decision(reads[2]), "context", "a .mjs read counts as a code read");
  assert.ok(nudge(reads[2]).startsWith(SERENA.read));
  assert.ok(existsSync(join(home, "hook_data", "g")));
  assert.equal(at({ hook_event_name: "SessionEnd", session_id: "g" }).status, 0);
  assert.ok(!existsSync(join(home, "hook_data", "g")), "cleanup drops the session counter");
});
