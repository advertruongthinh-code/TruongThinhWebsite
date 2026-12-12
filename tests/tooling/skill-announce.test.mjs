// HK15 (docs/operations/hooks.md): the skill-load line. Payloads are trimmed copies of what Claude Code 2.1.345 sent
// to the hook on 2026-12-12 (main session Skill call, subagent Skill call, Agent result, typed /skill).
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { announcement, frontmatterSkills, MESSAGES } from "../../scripts/tooling/hooks/skill-announce.mjs";

const SCRIPT = "scripts/tooling/hooks/skill-announce.mjs";
// The hook keeps its state and log under <project>/.tmp/hooks: a scratch project, not this checkout.
const PROJECT = mkdtempSync(join(tmpdir(), "tt-skill-project-"));
after(() => rmSync(PROJECT, { recursive: true, force: true }));
const run = (input, project = PROJECT) => spawnSync(process.execPath, [SCRIPT], { input, encoding: "utf8", timeout: 5000, env: { ...process.env, CLAUDE_PROJECT_DIR: project } });
const temp = (t) => {
  const dir = mkdtempSync(join(tmpdir(), "tt-skill-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
};

const skillCall = {
  session_id: "225ff519", transcript_path: "C:\\x\\225ff519.jsonl", cwd: "E:\\repo", permission_mode: "bypassPermissions",
  hook_event_name: "PostToolUse", tool_name: "Skill", tool_input: { skill: "ponytail-help" },
  tool_response: { success: true, commandName: "ponytail-help" }, tool_use_id: "toolu_01", duration_ms: 144,
};

test("a Skill call prints one systemMessage with the skill name and exits 0", () => {
  const result = run(JSON.stringify(skillCall));
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout), { systemMessage: `${MESSAGES.loaded} \`ponytail-help\`` });
});

test("a Skill call inside a subagent names the subagent", () => {
  const line = announcement({ ...skillCall, agent_id: "aec89a92a4bd915be", agent_type: "general-purpose" }, { dirs: [] });
  assert.equal(line, "Skill vừa nạp: `ponytail-help` (subagent `general-purpose`)");
});

test("a typed /skill (UserPromptExpansion) is announced; an MCP prompt is not", () => {
  const typed = { hook_event_name: "UserPromptExpansion", expansion_type: "slash_command", command_name: "ponytail-help", command_args: "" };
  assert.equal(announcement(typed, { dirs: [] }), "Skill vừa nạp: `ponytail-help`");
  assert.equal(announcement({ ...typed, expansion_type: "mcp_prompt" }, { dirs: [] }), null);
});

test("an Agent result announces the skills the subagent called and the ones its frontmatter preloads", (t) => {
  const dir = temp(t);
  const transcript = join(dir, "0abb994f.jsonl");
  mkdirSync(join(dir, "0abb994f", "subagents"), { recursive: true });
  const toolUse = (skill) => JSON.stringify({ type: "assistant", message: { content: [{ type: "tool_use", id: "t", name: "Skill", input: { skill } }] } });
  writeFileSync(join(dir, "0abb994f", "subagents", "agent-a82d4e37c4733770a.jsonl"),
    [toolUse("ponytail-help"), '{"torn', JSON.stringify({ type: "user", message: { content: "Skill" } }), toolUse("ponytail-help")].join("\n"));
  const agents = join(dir, "agents");
  mkdirSync(agents);
  writeFileSync(join(agents, "reviewer.md"), "---\nname: code-reviewer\ndescription: x\nskills:\n  - code-review-and-quality\n  - 'ponytail-help'\n---\n# body\n");
  const payload = {
    hook_event_name: "PostToolUse", tool_name: "Agent", transcript_path: transcript, tool_input: { subagent_type: "code-reviewer" },
    tool_response: { status: "completed", agentId: "a82d4e37c4733770a", agentType: "code-reviewer", toolsUsed: ["Skill"] },
  };
  assert.equal(announcement(payload, { dirs: [agents] }), "Skill vừa nạp: `code-review-and-quality`, `ponytail-help` (subagent `code-reviewer`)");
  const plain = { ...payload, tool_input: { subagent_type: "general-purpose" }, tool_response: { ...payload.tool_response, agentType: "general-purpose" } };
  assert.equal(announcement(plain, { dirs: [agents] }), "Skill vừa nạp: `ponytail-help` (subagent `general-purpose`)");
  // No skill called, none preloaded: silent. A path-like agent id is not followed.
  assert.equal(announcement({ ...plain, tool_response: { agentId: "zzz" } }, { dirs: [agents] }), null);
  assert.equal(announcement({ ...plain, tool_response: { agentId: "../../x" } }, { dirs: [agents] }), null);
});

test("frontmatter skills: inline list, comma list, block list, none", () => {
  assert.deepEqual(frontmatterSkills("---\nname: a\nskills: [x, \"y\"]\n---\n"), ["x", "y"]);
  assert.deepEqual(frontmatterSkills("---\nskills: x, y\n---\n"), ["x", "y"]);
  assert.deepEqual(frontmatterSkills("---\r\nskills:\r\n  - x\r\n  - y\r\ntools: Read\r\n---\r\n"), ["x", "y"]);
  assert.deepEqual(frontmatterSkills("---\nname: a\n---\nskills: [x]\n"), []);
  assert.deepEqual(frontmatterSkills("no frontmatter"), []);
});

test("never blocks: bad input, other events and other tools print nothing and exit 0", () => {
  for (const input of ["", "not json", "null", "[]", JSON.stringify({ hook_event_name: "PostToolUse", tool_name: "Bash", tool_input: { command: "ls" } }),
    JSON.stringify({ hook_event_name: "PostToolUse", tool_name: "Skill", tool_input: {} }), JSON.stringify({ hook_event_name: "Stop" })]) {
    const result = run(input);
    assert.equal(result.status, 0, input);
    assert.equal(result.stdout, "", input);
  }
});

test("fail-open: a read error, no stdin or torn JSON exits 0 with nothing on stdout", (t) => {
  const dir = temp(t);
  // The subagent transcript path is a folder: readFileSync throws inside the hook.
  mkdirSync(join(dir, "s", "subagents", "agent-a1.jsonl"), { recursive: true });
  const broken = { hook_event_name: "PostToolUse", tool_name: "Agent", transcript_path: join(dir, "s.jsonl"), tool_response: { agentId: "a1", agentType: "nobody" } };
  for (const input of [JSON.stringify(broken), "", '{"hook_event_name":"PostToolUse","tool_name":"Sk']) {
    const result = run(input);
    assert.equal(result.status, 0, input);
    assert.equal(result.stdout, "", input);
  }
  // stdin closed with no data at all (no input option).
  const closed = spawnSync(process.execPath, [SCRIPT], { stdio: ["ignore", "pipe", "pipe"], encoding: "utf8", timeout: 5000 });
  assert.equal(closed.status, 0);
  assert.equal(closed.stdout, "");
});

test("never blocks: no output carries a decision, and the script has no block path", () => {
  const outputs = [skillCall, { hook_event_name: "UserPromptExpansion", expansion_type: "slash_command", command_name: "x" }]
    .map((p) => JSON.parse(run(JSON.stringify(p)).stdout));
  for (const out of outputs) assert.deepEqual(Object.keys(out), ["systemMessage"]);
  const source = readFileSync(SCRIPT, "utf8");
  assert.doesNotMatch(source, /decision|"block"|'block'|process\.exit\((?!0\))|exitCode/);
});

test("Claude Code and the cloud setup wire the hook on PostToolUse Skill|Agent|Task, UserPromptExpansion and MessageDisplay, timeout 5 s", () => {
  const { hooks } = JSON.parse(readFileSync(".claude/settings.json", "utf8"));
  const wired = Object.entries(hooks).flatMap(([event, entries]) => entries
    .filter((e) => e.hooks.some((h) => h.command.includes("hooks/skill-announce.mjs")))
    .map((e) => [event, e.matcher ?? null, Math.max(...e.hooks.map((h) => h.timeout))]));
  assert.deepEqual(wired, [["PostToolUse", "Skill|Agent|Task", 5], ["UserPromptExpansion", null, 5], ["MessageDisplay", null, 5]]);
  const cloud = readFileSync("scripts/tooling/cloud-setup.sh", "utf8");
  assert.match(cloud, /\["PostToolUse", "Skill\|Agent\|Task", "hooks\/skill-announce\.mjs", 5\]/);
  assert.match(cloud, /\["UserPromptExpansion", null, "hooks\/skill-announce\.mjs", 5\]/);
  assert.match(cloud, /\["MessageDisplay", null, "hooks\/skill-announce\.mjs", 5\]/);
});

// MessageDisplay payloads as Claude Code 2.1.345 sent them on 2026-12-13 (stream-json and terminal).
test("the lines of the current prompt go under the last batch of each main-session message, and the log says so", (t) => {
  const project = mkdtempSync(join(tmpdir(), "tt-skill-display-"));
  t.after(() => rmSync(project, { recursive: true, force: true }));
  const ids = { session_id: "0467c174-ed21", prompt_id: "96ca80cc-4444" };
  const shown = (extra) => {
    const result = run(JSON.stringify({ ...ids, hook_event_name: "MessageDisplay", turn_id: "t1", message_id: "m1", index: 0, final: true, delta: "done", ...extra }), project);
    assert.equal(result.status, 0, result.stderr);
    return result.stdout ? JSON.parse(result.stdout).hookSpecificOutput : null;
  };
  assert.equal(shown(), null);
  assert.equal(JSON.parse(run(JSON.stringify({ ...skillCall, ...ids }), project).stdout).systemMessage, "Skill vừa nạp: `ponytail-help`");
  run(JSON.stringify({ ...ids, hook_event_name: "UserPromptExpansion", expansion_type: "slash_command", command_name: "ponytail-help" }), project);
  run(JSON.stringify({ ...ids, hook_event_name: "UserPromptExpansion", expansion_type: "slash_command", command_name: "idea-refine" }), project);
  assert.deepEqual(shown(), { hookEventName: "MessageDisplay", displayContent: "done\n\nSkill vừa nạp: `ponytail-help`\nSkill vừa nạp: `idea-refine`\n" });
  assert.equal(shown({ delta: "two\n" }).displayContent, "two\n\nSkill vừa nạp: `ponytail-help`\nSkill vừa nạp: `idea-refine`\n");
  // Not the last batch, a subagent's message, another prompt: the text stays as it is.
  assert.equal(shown({ final: false }), null);
  assert.equal(shown({ agent_id: "a1" }), null);
  assert.equal(shown({ prompt_id: "next-prompt" }), null);
  const log = readFileSync(join(project, ".tmp", "hooks", "skill-announce.log"), "utf8").trim().split("\n");
  assert.match(log[0], /^\d{4}-\d\d-\d\dT[^\t]+\t0467c174-ed21\tPostToolUse\tsystemMessage Skill vừa nạp: `ponytail-help`$/);
  assert.match(log.at(-1), /\tMessageDisplay\tdisplayContent 2 line\(s\)$/);
  // A new prompt starts the kept lines over.
  run(JSON.stringify({ ...skillCall, session_id: ids.session_id, prompt_id: "next-prompt", tool_input: { skill: "seo" } }), project);
  assert.equal(shown({ prompt_id: "next-prompt" }).displayContent, "done\n\nSkill vừa nạp: `seo`\n");
  assert.equal(shown(), null);
});

test("a session id that is not a plain id names no file", () => {
  const result = run(JSON.stringify({ ...skillCall, session_id: "../../x", prompt_id: "p" }));
  assert.equal(result.status, 0);
  assert.equal(JSON.parse(result.stdout).systemMessage, "Skill vừa nạp: `ponytail-help`");
  const display = run(JSON.stringify({ hook_event_name: "MessageDisplay", session_id: "../../x", prompt_id: "p", final: true, delta: "d" }));
  assert.equal(display.stdout, "");
});

// MessageDisplay fails open: Claude Code shows the original reply when the hook prints nothing, and a reply the hook
// does change keeps every character of the original batch in front of the added lines.
test("MessageDisplay fails open: broken state prints nothing, and a changed reply starts with the whole original batch", (t) => {
  const project = mkdtempSync(join(tmpdir(), "tt-skill-failopen-"));
  t.after(() => rmSync(project, { recursive: true, force: true }));
  const state = join(project, ".tmp", "hooks");
  mkdirSync(state, { recursive: true });
  const ids = { session_id: "s1", prompt_id: "p1" };
  const shown = (delta) => run(JSON.stringify({ ...ids, hook_event_name: "MessageDisplay", index: 0, final: true, delta }), project);
  for (const broken of ["{not json", JSON.stringify({ prompt: "p1", lines: "x" }), JSON.stringify(null)]) {
    writeFileSync(join(state, "skills-s1.json"), broken);
    const result = shown("reply");
    assert.equal(result.status, 0, broken);
    assert.equal(result.stdout, "", broken);
  }
  rmSync(join(state, "skills-s1.json"));
  mkdirSync(join(state, "skills-s1.json"));
  assert.equal(shown("reply").stdout, "");
  rmSync(join(state, "skills-s1.json"), { recursive: true });
  run(JSON.stringify({ ...skillCall, ...ids }), project);
  for (const delta of ["", "a", "line\n", "two\nlines\n", "Tiếng Việt có dấu, **markdown**, `code`\n\n", "x".repeat(20000)]) {
    const result = shown(delta);
    assert.equal(result.status, 0);
    const content = JSON.parse(result.stdout).hookSpecificOutput.displayContent;
    assert.ok(content.startsWith(delta), JSON.stringify(delta.slice(0, 40)));
    assert.match(content.slice(delta.length), /^\n{1,2}Skill vừa nạp: `ponytail-help`\n$/);
  }
});
