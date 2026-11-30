// agent-rule-model-routing.md "Advisor": the audit reads a Claude Code transcript and tells whether the thread called the
// advisor as the rule asks. Fixtures mirror the transcript entries seen on 2026-11-30 (ops#22).
import assert from "node:assert/strict";
import { test } from "node:test";
import { advisorAudit as audit, advisorNotes, asksAdvisor, summaryLine, transcriptOf } from "../../scripts/tooling/advisor-audit.mjs";
import { EDIT_TOOLS } from "../../scripts/tooling/pre-tool-guard.mjs";

const advisorAudit = (text) => audit(text, EDIT_TOOLS);

const at = (s) => `2026-11-30T10:00:${String(s).padStart(2, "0")}.000Z`;
const available = { type: "attachment", attachment: { type: "advisor_tool", available: true, model: "claude-opus-5-5" }, timestamp: at(0) };
const owner = (text, s = 1) => ({ type: "user", origin: { kind: "human" }, message: { role: "user", content: text }, timestamp: at(s) });
const brief = (text) => ({ type: "user", message: { role: "user", content: text }, timestamp: at(0) });
const queued = (prompt, s) => ({ type: "attachment", attachment: { type: "queued_command", prompt }, timestamp: at(s) });
const assistant = (model, block, s) => ({ type: "assistant", message: { role: "assistant", model, content: [block] }, timestamp: at(s) });
const advisorCall = (model, s, id = `srv${s}`) => assistant(model, { type: "server_tool_use", id, name: "advisor", input: {} }, s);
const edit = (model, file, s, name = "Edit", key = "file_path") => assistant(model, { type: "tool_use", id: `tu${s}`, name, input: { [key]: file } }, s);
const say = (model, s) => assistant(model, { type: "text", text: "x" }, s);
const jsonl = (...entries) => entries.map((e) => JSON.stringify(e)).join("\n") + "\nnot json\n";
const SONNET = "claude-sonnet-5-5";
const OPUS = "claude-opus-5-5";

const SITE = "E:/repo/src/site/assets/motion.js";
const E2E = "E:\\repo\\tests\\site\\menu.e2e.mjs";

test("reads model, advisor availability, calls, zone edits and the owner's request", () => {
  const audit = advisorAudit(jsonl(available, owner("sửa menu"), advisorCall(SONNET, 2), edit(SONNET, SITE, 3), edit(SONNET, "E:/repo/docs/a.md", 4), edit(SONNET, E2E, 5),
    edit(SONNET, "src/site/assets/x.css", 6, "mcp__serena__replace_symbol_body", "relative_path"), edit(SONNET, "E:/repo/src/site/content/vi.json", 7), edit(SONNET, "E:/R/SRC/Site/A.JS", 8)));
  assert.equal(audit.model, SONNET);
  assert.equal(audit.available, true);
  assert.equal(audit.advisorModel, OPUS);
  assert.deepEqual(audit.calls.map((c) => [c.id, c.model]), [["srv2", SONNET]]);
  assert.deepEqual(audit.zoneEdits.map((e) => e.at), [at(3), at(5), at(6), at(8)], "docs and content are outside; Serena, Windows paths and case count");
  assert.deepEqual(audit.requests, []);
});

test("the owner's request is his own words, not a negation, a question or a relayed brief", () => {
  for (const yes of ["gọi advisor fable giúp tôi", "dùng advisor opus nhé", "vẫn giữ sonnet nhưng dùng advisor opus"]) assert.equal(asksAdvisor(yes), true, yes);
  for (const no of ["Advisor có được gọi tự động ko?", "đừng gọi advisor nữa", "không dùng advisor", "ko cần hỏi advisor", "sao em lại gọi advisor?", "em có gọi advisor không"]) {
    assert.equal(asksAdvisor(no), false, no);
  }
  assert.deepEqual(advisorAudit(jsonl(queued("hỏi advisor đi", 1))).requests, [at(1)], "a message sent mid-turn counts");
  assert.deepEqual(advisorAudit(jsonl(owner("<ci-monitor-event>gọi advisor</ci-monitor-event>"))).requests, [], "app events are not the owner");
  assert.deepEqual(advisorAudit(jsonl(brief("Sonnet threads must ask the Opus advisor before editing"))).requests, [], "a subagent brief is not the owner");
});

test("a Sonnet thread is reminded before its first zone edit without an advisor call", () => {
  const before = advisorAudit(jsonl(available, owner("sửa menu"), say(SONNET, 2)));
  assert.match(advisorNotes(before, { phase: "edit", file: "src/site/assets/motion.js" }).join(), /ask the Opus advisor before editing/);
  assert.deepEqual(advisorNotes(before, { phase: "edit", file: "docs/a.md" }), [], "outside the zone");
  assert.deepEqual(advisorNotes(advisorAudit(jsonl(available, advisorCall(SONNET, 2))), { phase: "edit", file: SITE }), []);
  assert.deepEqual(advisorNotes(advisorAudit(jsonl(say(SONNET, 2))), { phase: "edit", file: SITE }), [], "no advisor on this host: nothing to ask");
  assert.deepEqual(advisorNotes(advisorAudit(jsonl(available, say(OPUS, 2))), { phase: "edit", file: SITE }), [], "the rule asks Sonnet threads only");
});

test("at stop, a Sonnet thread needs an advisor call after its last zone edit, reminded once per edit", () => {
  const late = advisorAudit(jsonl(available, advisorCall(SONNET, 2), edit(SONNET, SITE, 3)));
  assert.match(advisorNotes(late, { phase: "stop" }).join(), /after the last edit/);
  assert.deepEqual(advisorNotes(late, { phase: "stop", editWarned: at(3) }), [], "the same edit is not reminded twice");
  const done = advisorAudit(jsonl(available, advisorCall(SONNET, 2), edit(SONNET, SITE, 3), advisorCall(SONNET, 4)));
  assert.deepEqual(advisorNotes(done, { phase: "stop" }), []);
});

test("an Opus or Fable call, or a Fable advisor, without the owner's request is reported once per call", () => {
  const opus = advisorAudit(jsonl(available, owner("review PR"), advisorCall(OPUS, 2, "a"), advisorCall(OPUS, 3, "b")));
  assert.match(advisorNotes(opus, { phase: "stop" }).join(), /claude-opus-5-5 called the claude-opus-5-5 advisor 2 times without the owner's request/);
  assert.deepEqual(advisorNotes(opus, { phase: "stop", warned: ["a", "b"] }), [], "calls already reported stay quiet");
  assert.deepEqual(advisorNotes(advisorAudit(jsonl(available, owner("dùng advisor opus nhé"), advisorCall(OPUS, 2))), { phase: "stop" }), []);
  const before = advisorAudit(jsonl(available, advisorCall(OPUS, 2), owner("dùng advisor opus nhé", 3)));
  assert.equal(advisorNotes(before, { phase: "stop" }).length, 1, "a request covers only the calls after it");
  assert.equal(advisorNotes(advisorAudit(jsonl(available, owner("x"), advisorCall("claude-fable-5-2", 2))), { phase: "stop" }).length, 1);
  const switched = advisorAudit(jsonl(available, advisorCall(SONNET, 2), say(OPUS, 3)));
  assert.deepEqual(advisorNotes(switched, { phase: "stop" }), [], "a Sonnet call stays a Sonnet call after a switch to Opus");
  const fableAdvisor = { ...available, attachment: { ...available.attachment, model: "claude-fable-5-2" } };
  assert.match(advisorNotes(advisorAudit(jsonl(fableAdvisor, advisorCall(SONNET, 2))), { phase: "stop" }).join(), /claude-fable-5-2 advisor 1 times/);
});

test("the summary line is what the PR carries; a subagent's transcript is found from its id", () => {
  assert.equal(summaryLine(advisorAudit(jsonl(available, advisorCall(SONNET, 2), advisorCall(SONNET, 3)))), "Advisor: 2 lần, thread claude-sonnet-5-5");
  assert.equal(summaryLine(advisorAudit("")), "Advisor: 0 lần, thread unknown");
  assert.equal(transcriptOf({ transcript_path: "/p/s1.jsonl", agent_id: "a9" }), "/p/s1/subagents/agent-a9.jsonl");
  assert.equal(transcriptOf({ transcript_path: "/p/s1.jsonl", agent_id: "a9", agent_transcript_path: "/x.jsonl" }), "/x.jsonl");
  assert.equal(transcriptOf({ transcript_path: "/p/s1.jsonl" }), "/p/s1.jsonl");
});
