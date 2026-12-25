// HK16 (docs/hooks.md): ponytail ultra only for code. The guard gates the first code edit on a read of the skill; the
// Antigravity rule setup.mjs writes stays always on.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { FALLBACK, filterForMode, HEADER, instructions, ponytailVerdict } from "../../scripts/tooling/hooks/ponytail-ultra.mjs";
import { writePonytailRule } from "../../scripts/tooling/setup/budget.mjs";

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

test("no readable SKILL.md: the short ultra fallback", (t) => {
  assert.equal(instructions([join(temp(t), "missing.md")]), `${HEADER}\n\n${FALLBACK}`);
});

test("no session hook puts ponytail in context any more (#1666): the guard gates code edits instead", () => {
  for (const file of [".claude/settings.json", ".codex/hooks.json", ".agents/hooks.json", "scripts/tooling/cloud-setup.sh"]) {
    assert.doesNotMatch(readFileSync(file, "utf8"), /ponytail-ultra|SubagentStart/, file);
  }
});

// Transcript records as Claude Code and Codex write them (shapes read from real files, 2026-12-20).
const owner = (text) => ({ type: "user", origin: { kind: "human" }, message: { role: "user", content: text } });
const call = (name, input) => ({ type: "assistant", message: { role: "assistant", content: [{ type: "tool_use", name, input }] } });
const codexCall = (input) => ({ type: "response_item", payload: { type: "custom_tool_call", name: "exec", input } });
const boundary = { type: "system", subtype: "compact_boundary" };

test("HK16: a code edit waits for a read of ponytail/SKILL.md since the last compaction; owner switch; fails open", (t) => {
  const dir = temp(t);
  const skill = join(dir, "SKILL.md");
  writeFileSync(skill, SKILL);
  const session = join(dir, "s.jsonl");
  const write = (file, records) => writeFileSync(file, records.map((r) => JSON.stringify(r)).join("\n") + "\n");
  const gate = (records, payload = {}) => {
    write(session, records);
    return ponytailVerdict({ transcript_path: session, ...payload }, [skill]);
  };
  const blocked = gate([owner("sửa code")]);
  assert.match(blocked ?? "", /^Blocked HK16 ponytail: .*docs\/hooks\.md#HK16\)\.$/);
  assert.ok(blocked.includes(skill), "the message names the file to read");
  assert.equal(gate([owner("x"), call("Read", { file_path: "E:\\repo\\.claude\\skills\\ponytail\\SKILL.md" })]), null);
  assert.equal(gate([owner("x"), call("Skill", { skill: "ponytail" })]), null);
  assert.equal(gate([owner("<command-name>/ponytail</command-name><command-args>ultra</command-args>")]), null, "the owner typed /ponytail");
  assert.ok(gate([owner("<command-name>/ponytail-review</command-name>")]), "another ponytail command is no read");
  assert.equal(gate([owner("x"), codexCall("Get-Content .agents/skills/ponytail/SKILL.md")]), null, "Codex reads it through the shell");
  assert.ok(gate([owner("x"), call("Grep", { pattern: "ponytail/SKILL.md" })]), "naming the file in another tool is no read");
  assert.ok(gate([call("Skill", { skill: "ponytail" }), boundary, owner("x")]), "a compaction resets the read");
  assert.ok(gate([{ type: "compacted" }, codexCall("x")]), "a Codex compaction too");
  // Owner switch: the latest of "tắt ponytail" / "bật ponytail" typed as a line wins.
  assert.equal(gate([owner("Tắt ponytail")]), null);
  assert.ok(gate([owner("tắt ponytail"), owner("bật ponytail")]));
  assert.ok(gate([owner("đừng tắt ponytail nhé")]), "only a whole line counts");
  // A subagent: its own transcript holds the read; owner lines still come from the session's.
  const own = join(dir, "s", "subagents", "agent-a1.jsonl");
  mkdirSync(join(dir, "s", "subagents"), { recursive: true });
  write(own, [call("Read", { file_path: "/x/ponytail/SKILL.md" })]);
  assert.equal(gate([owner("x")], { agent_id: "a1" }), null);
  write(own, [call("Bash", { command: "ls" })]);
  assert.ok(gate([owner("x"), call("Skill", { skill: "ponytail" })], { agent_id: "a1" }), "the parent's read does not count");
  // Fails open: no installed skill, no transcript, a transcript of no known shape.
  write(session, [owner("x")]);
  assert.equal(ponytailVerdict({ transcript_path: session }, [join(dir, "missing.md")]), null);
  assert.equal(ponytailVerdict({}, [skill]), null);
  assert.equal(gate([{ kind: "other" }]), null);
  assert.equal(gate([owner("x")], { agent_id: "missing" }), null, "a subagent with no file of its own");
});

test("setup.mjs writes the Antigravity rule from the staged skill and counts all its bytes in the budget", (t) => {
  const stage = temp(t);
  assert.equal(writePonytailRule(stage), null);
  mkdirSync(join(stage, "skills", "ponytail"), { recursive: true });
  writeFileSync(join(stage, "skills", "ponytail", "SKILL.md"), SKILL);
  const entry = writePonytailRule(stage);
  const rule = readFileSync(join(stage, "rules", "ponytail.md"), "utf8");
  assert.ok(rule.startsWith("---\ntrigger: always_on\n---\n\nPONYTAIL MODE ACTIVE — level: ultra\n"), "Antigravity drops a rule with no trigger");
  assert.doesNotMatch(rule, LITE_OR_FULL);
  assert.deepEqual(entry, { name: "rules/ponytail.md", kind: "rule", tokens: Math.ceil(Buffer.byteLength(rule, "utf8") / 4) });
});
