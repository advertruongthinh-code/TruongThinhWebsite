// HK16 (docs/operations/hooks.md): ponytail always at level ultra, through the SessionStart and SubagentStart hook,
// the Codex hook file and the Antigravity rule setup.mjs writes.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { FALLBACK, filterForMode, HEADER, output } from "../../scripts/tooling/hooks/ponytail-ultra.mjs";
import { writePonytailRule } from "../../scripts/tooling/setup/budget.mjs";

const SCRIPT = "scripts/tooling/hooks/ponytail-ultra.mjs";
const run = (input) => spawnSync(process.execPath, [SCRIPT], { input, encoding: "utf8", timeout: 5000 });
const temp = (t) => {
  const dir = mkdtempSync(join(tmpdir(), "tt-ponytail-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
};

// The parts of the upstream SKILL.md the filter acts on: frontmatter, the level table, worked examples, a rule bullet
// that starts with a level word but is not an example.
const SKILL = [
  "---", "name: ponytail", "description: >", "  Lazy senior dev mode. Levels: lite, full (default), ultra.", "---", "",
  "# Ponytail", "", "You are a lazy senior developer.", "",
  "- Full: a rule bullet, not an example, kept in every level.", "",
  "## Levels", "", "| Level | Behavior |", "|-------|----------|",
  "| **lite** | Build what was asked. |", "| **full** | The rules above. Default. |",
  "| **ultra** | Also question the request: before building, push back on any part the need does not justify. |", "",
  '- lite: "lite example"', '- full: "full example"', '- ultra: "ultra example"', "",
].join("\n");
const LITE_OR_FULL = /\*\*(lite|full)\*\*|^- (lite|full): "/m;

test("the filter keeps ultra, drops the lite and full rows and examples, the frontmatter, and keeps plain rules", () => {
  const body = filterForMode(SKILL);
  assert.doesNotMatch(body, LITE_OR_FULL);
  assert.doesNotMatch(body, /^name: ponytail/m);
  assert.match(body, /\| \*\*ultra\*\* \| Also question the request/);
  assert.match(body, /- ultra: "ultra example"/);
  assert.match(body, /- Full: a rule bullet/);
});

test("SessionStart and SubagentStart get the ultra ruleset as additionalContext", (t) => {
  const skill = join(temp(t), "SKILL.md");
  writeFileSync(skill, SKILL);
  for (const payload of [{ hook_event_name: "SessionStart", source: "startup" }, { hook_event_name: "SessionStart", source: "compact" },
    { hook_event_name: "SubagentStart", agent_id: "a1", agent_type: "general-purpose" }]) {
    const out = output(payload, [skill]);
    assert.deepEqual(Object.keys(out), ["hookSpecificOutput"]);
    assert.equal(out.hookSpecificOutput.hookEventName, payload.hook_event_name);
    const context = out.hookSpecificOutput.additionalContext;
    assert.ok(context.startsWith("PONYTAIL MODE ACTIVE — level: ultra\n"), context.slice(0, 60));
    assert.doesNotMatch(context, LITE_OR_FULL);
  }
  assert.equal(output({ hook_event_name: "PostToolUse" }, [skill]), null);
});

test("no readable SKILL.md: the short ultra fallback", (t) => {
  const context = output({ hook_event_name: "SessionStart" }, [join(temp(t), "missing.md")]).hookSpecificOutput.additionalContext;
  assert.equal(context, `${HEADER}\n\n${FALLBACK}`);
  assert.match(context, /level: ultra/);
});

test("the script run as a hook: ultra on both events; bad input exits 0 silently; never a decision", () => {
  for (const event of ["SessionStart", "SubagentStart"]) {
    const result = run(JSON.stringify({ hook_event_name: event }));
    assert.equal(result.status, 0, result.stderr);
    const out = JSON.parse(result.stdout);
    assert.match(out.hookSpecificOutput.additionalContext, /^PONYTAIL MODE ACTIVE — level: ultra/);
    assert.doesNotMatch(out.hookSpecificOutput.additionalContext, LITE_OR_FULL);
  }
  for (const input of ["", "not json", '{"hook_event_name":"Sess', JSON.stringify({ hook_event_name: "Stop" })]) {
    const result = run(input);
    assert.equal(result.status, 0, input);
    assert.equal(result.stdout, "", input);
  }
  assert.doesNotMatch(readFileSync(SCRIPT, "utf8"), /decision|"block"|'block'|process\.exit\((?!0\))|exitCode/);
});

test("Claude Code, the cloud setup and Codex wire the hook with a 10 s timeout", () => {
  const { hooks } = JSON.parse(readFileSync(".claude/settings.json", "utf8"));
  const wired = (all) => Object.entries(all).flatMap(([event, entries]) => entries
    .filter((e) => e.hooks.some((h) => h.command.includes("hooks/ponytail-ultra.mjs")))
    .map((e) => [event, e.matcher ?? null, Math.max(...e.hooks.map((h) => h.timeout))]));
  assert.deepEqual(wired(hooks), [["SessionStart", "startup|resume|clear|compact", 10], ["SubagentStart", null, 10]]);
  assert.deepEqual(wired(JSON.parse(readFileSync(".codex/hooks.json", "utf8")).hooks), [["SessionStart", "startup|resume|clear|compact", 10]]);
  const cloud = readFileSync("scripts/tooling/cloud-setup.sh", "utf8");
  assert.match(cloud, /\["SessionStart", "startup\|resume\|clear\|compact", "hooks\/ponytail-ultra\.mjs", 10\]/);
  assert.match(cloud, /\["SubagentStart", null, "hooks\/ponytail-ultra\.mjs", 10\]/);
});

test("setup.mjs writes the Antigravity rule from the staged skill and counts all its bytes in the budget", (t) => {
  const stage = temp(t);
  assert.equal(writePonytailRule(stage), null);
  mkdirSync(join(stage, "skills", "ponytail"), { recursive: true });
  writeFileSync(join(stage, "skills", "ponytail", "SKILL.md"), SKILL);
  const entry = writePonytailRule(stage);
  const rule = readFileSync(join(stage, "rules", "ponytail.md"), "utf8");
  assert.ok(rule.startsWith("PONYTAIL MODE ACTIVE — level: ultra\n"));
  assert.doesNotMatch(rule, LITE_OR_FULL);
  assert.deepEqual(entry, { name: "rules/ponytail.md", kind: "rule", tokens: Math.ceil(Buffer.byteLength(rule, "utf8") / 4) });
});
