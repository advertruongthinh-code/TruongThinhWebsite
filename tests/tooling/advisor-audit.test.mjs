// agent-rule-model-routing.md "Advisor": the audit reads a Claude Code transcript and tells whether the thread called the
// advisor as the rule asks. Fixtures mirror the transcript entries seen on 2026-11-30 (ops#22).
import assert from "node:assert/strict";
import { test } from "node:test";
import { advisorAudit, advisorNotes, summaryLine } from "../../scripts/tooling/advisor-audit.mjs";

const at = (s) => `2026-11-30T10:00:${String(s).padStart(2, "0")}.000Z`;
const available = { type: "attachment", attachment: { type: "advisor_tool", available: true, model: "claude-opus-5-5" }, timestamp: at(0) };
const owner = (text, s = 1) => ({ type: "user", origin: { kind: "human" }, message: { role: "user", content: text }, timestamp: at(s) });
const queued = (prompt, s) => ({ type: "attachment", attachment: { type: "queued_command", prompt }, timestamp: at(s) });
const assistant = (model, block, s) => ({ type: "assistant", message: { role: "assistant", model, content: [block] }, timestamp: at(s) });
const advisorCall = (model, s, id = `srv${s}`) => assistant(model, { type: "server_tool_use", id, name: "advisor", input: {} }, s);
const edit = (model, file, s) => assistant(model, { type: "tool_use", id: `tu${s}`, name: "Edit", input: { file_path: file } }, s);
const jsonl = (...entries) => entries.map((e) => JSON.stringify(e)).join("\n") + "\nnot json\n";

const SITE = "E:/repo/src/site/assets/motion.js";
const E2E = "E:\\repo\\tests\\site\\menu.e2e.mjs";

test("reads model, advisor availability, calls, zone edits and the owner's request", () => {
  const audit = advisorAudit(jsonl(available, owner("sửa menu"), advisorCall("claude-sonnet-5-5", 2), edit("claude-sonnet-5-5", SITE, 3), edit("claude-sonnet-5-5", "E:/repo/docs/a.md", 4), edit("claude-sonnet-5-5", E2E, 5)));
  assert.equal(audit.model, "claude-sonnet-5-5");
  assert.equal(audit.available, true);
  assert.deepEqual(audit.calls.map((c) => c.id), ["srv2"]);
  assert.deepEqual(audit.zoneEdits.map((e) => e.at), [at(3), at(5)], "docs edits are outside the zone; Windows paths count");
  assert.equal(audit.ownerAsked, false);
  assert.equal(advisorAudit(jsonl(owner("gọi advisor fable giúp tôi"))).ownerAsked, true);
  assert.equal(advisorAudit(jsonl(queued("hỏi advisor đi", 1))).ownerAsked, true, "a message sent mid-turn counts");
  assert.equal(advisorAudit(jsonl(owner("<ci-monitor-event>gọi advisor</ci-monitor-event>"))).ownerAsked, false, "app events are not the owner");
  assert.equal(advisorAudit(jsonl(owner("Advisor có được gọi tự động ko?"))).ownerAsked, false, "a question about the advisor is not a request");
});

test("a Sonnet thread is reminded before its first zone edit without an advisor call", () => {
  const before = advisorAudit(jsonl(available, owner("sửa menu")).concat("\n" + JSON.stringify(assistant("claude-sonnet-5-5", { type: "text", text: "x" }, 2))));
  assert.match(advisorNotes(before, { phase: "edit", file: SITE }).join(), /ask the Opus advisor before editing/);
  assert.deepEqual(advisorNotes(before, { phase: "edit", file: "E:/repo/docs/a.md" }), [], "outside the zone");
  const called = advisorAudit(jsonl(available, advisorCall("claude-sonnet-5-5", 2)));
  assert.deepEqual(advisorNotes(called, { phase: "edit", file: SITE }), []);
  const noTool = advisorAudit(jsonl(assistant("claude-sonnet-5-5", { type: "text", text: "x" }, 2)));
  assert.deepEqual(advisorNotes(noTool, { phase: "edit", file: SITE }), [], "no advisor on this host: nothing to ask");
  const opus = advisorAudit(jsonl(available, assistant("claude-opus-5-5", { type: "text", text: "x" }, 2)));
  assert.deepEqual(advisorNotes(opus, { phase: "edit", file: SITE }), [], "the rule asks Sonnet threads only");
});

test("at stop, a Sonnet thread needs an advisor call after its last zone edit", () => {
  const late = advisorAudit(jsonl(available, advisorCall("claude-sonnet-5-5", 2), edit("claude-sonnet-5-5", SITE, 3)));
  assert.match(advisorNotes(late, { phase: "stop" }).join(), /after the last edit/);
  const done = advisorAudit(jsonl(available, advisorCall("claude-sonnet-5-5", 2), edit("claude-sonnet-5-5", SITE, 3), advisorCall("claude-sonnet-5-5", 4)));
  assert.deepEqual(advisorNotes(done, { phase: "stop" }), []);
});

test("an Opus or Fable thread calling the advisor on its own is reported once per call", () => {
  const opus = advisorAudit(jsonl(available, owner("review PR"), advisorCall("claude-opus-5-5", 2, "a"), advisorCall("claude-opus-5-5", 3, "b")));
  assert.match(advisorNotes(opus, { phase: "stop" }).join(), /claude-opus-5-5 called the advisor 2 times without the owner's request/);
  assert.deepEqual(advisorNotes(opus, { phase: "stop", warned: ["a", "b"] }), [], "calls already reported stay quiet");
  const asked = advisorAudit(jsonl(available, owner("dùng advisor opus nhé"), advisorCall("claude-opus-5-5", 2)));
  assert.deepEqual(advisorNotes(asked, { phase: "stop" }), []);
  const fable = advisorAudit(jsonl(available, owner("x"), advisorCall("claude-fable-5-2", 2)));
  assert.equal(advisorNotes(fable, { phase: "stop" }).length, 1);
});

test("the summary line is what the PR carries", () => {
  assert.equal(summaryLine(advisorAudit(jsonl(available, advisorCall("claude-sonnet-5-5", 2), advisorCall("claude-sonnet-5-5", 3)))), "Advisor: 2 lần, thread claude-sonnet-5-5");
  assert.equal(summaryLine(advisorAudit("")), "Advisor: 0 lần, thread unknown");
});
