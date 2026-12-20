// Card and commit rules (#1355): the closing-keyword check of qa:docs and the checklist tick of card.mjs.
import assert from "node:assert/strict";
import { test } from "node:test";
import { closesErrors, doneItems } from "../../scripts/docs/agents-rules.mjs";
import { tickBody, tickDone } from "../../scripts/tooling/card.mjs";

// Owner 2026-12-10 (#1369): a card has one checklist, `## Tiến độ`, with the technical steps.
const progress = "## Tiến độ\n- [ ] Dời spec\n- [ ] Sửa link\n";

test("tickBody ticks one box and refuses ambiguous or missing ones", () => {
  const body = "## Tiến độ\n- [ ] Đã rõ yêu cầu\n- [x] Đã làm xong\n- [ ] Đã kiểm và review\n- [ ] B1 code\n- [ ] B1 docs\n";
  assert.match(tickBody(body, "Đã rõ yêu cầu").body, /- \[x\] Đã rõ yêu cầu/);
  assert.match(tickBody(body, "Đã làm xong", true).body, /- \[ \] Đã làm xong/);
  assert.throws(() => tickBody(body, "B1"), /found 2/);
  assert.throws(() => tickBody(body, "không có"), /found 0/);
  assert.throws(() => tickBody(body, "Đã làm xong"), /found 0/, "already ticked");
  assert.equal(tickBody(body, "B1 code").body.split("\n").filter((l) => l.startsWith("- [x]")).length, 2);
});

test("a box ticks without a quote; a quote, when given, becomes a dated comment", async () => {
  const { tickPlan } = await import("../../scripts/tooling/card.mjs");
  assert.equal(tickPlan(progress, "Dời spec", {}).comment, null);
  const r = tickPlan(progress, "Sửa link", { quote: "ok phát hành", date: "2026-12-06" });
  assert.match(r.body, /- \[x\] Sửa link/);
  assert.match(r.comment, /ok phát hành/);
  assert.match(r.comment, /2026-12-06/);
});

test("boxes compare equal in NFC and NFD", () => {
  const nfd = (s) => s.normalize("NFD");
  assert.match(tickBody(nfd("- [ ] Đã rõ yêu cầu\n"),"Đã rõ yêu cầu").body, /\[x\]/);
});

test("the owner's quote is quoted line by line", async () => {
  const { tickPlan } = await import("../../scripts/tooling/card.mjs");
  const r = tickPlan(progress, "Dời spec", { quote: "dòng một\ndòng hai", date: "2026-12-06" });
  assert.match(r.comment, /> dòng một\n> dòng hai/);
});

test("round 2: commits say Refs, not Closes", () => {
  assert.deepEqual(closesErrors(["feat(x): y\n\nRefs advertruongthinh-code/TruongThinhWebsite-ops#67"]), []);
  assert.equal(closesErrors(["feat(x): y\n\nCloses #67"]).length, 1);
  assert.equal(closesErrors(["fix: z\n\nfixes advertruongthinh-code/TruongThinhWebsite-ops#9"]).length, 1);
  assert.deepEqual(closesErrors(["docs: the word closes in a sentence"]), []);
});

test("round 3: Closes is refused in the PR body and in link form too", () => {
  assert.equal(closesErrors(["Closes https://github.com/o/r-ops/issues/67"]).length, 1);
  assert.equal(closesErrors(["Closes advertruongthinh-code/TruongThinhWebsite-ops#67"]).length, 1);
  assert.deepEqual(closesErrors(["Refs https://github.com/o/r-ops/issues/67"]), []);
});

test("round 4: a closing keyword is refused anywhere in the text", () => {
  assert.equal(closesErrors(["- Closes advertruongthinh-code/TruongThinhWebsite-ops#67"]).length, 1);
  assert.equal(closesErrors(["This PR closes #67 when merged"]).length, 1);
  assert.deepEqual(closesErrors(["Refs advertruongthinh-code/TruongThinhWebsite-ops#67; the word disclosed #3 is no keyword"]), []);
});

test("Done: lines name boxes loosely; tickDone ticks them in turn and reports zero or several matches (#1668)", () => {
  assert.equal(doneItems("Card: x\nno done line"), null);
  assert.deepEqual(doneItems("Done: none"), []);
  assert.deepEqual(doneItems("Done: Sửa `a.mjs`; viết test \r\nbody\nDone: viết test"), ["Sửa `a.mjs`", "viết test"]);
  const body = "- [ ] Sửa `merge-gate.mjs`: chỉ tin ci.yml\n- [ ] Viết test\n- [ ] Viết test lại\n- [x] Xong";
  assert.match(tickBody(body, "sửa merge-gate.mjs chỉ tin ci yml").body, /- \[x\] Sửa `merge-gate\.mjs`/, "punctuation, backticks, case ignored");
  assert.deepEqual(tickDone(body, ["Viết test", "zzz", "Xong"]).failed.map((f) => f.reason.match(/matches \d/)[0]), ["matches 2", "matches 0", "matches 0"]);
  assert.deepEqual(tickDone(body, ["Xong"], { again: true }).errors, [], "the merge step accepts a box it ticked already");
  assert.deepEqual(tickDone(body, ["Viết test lại", "Viết test"]).errors, [], "in turn: the second item finds one box left");
  assert.deepEqual(tickDone(body, ["..."]).errors.length, 1, "an item of punctuation only names no box");
  assert.match(tickBody("- [ ] Sticky header\n- [ ] tick bằng card.mjs", "tick").body, /- \[ \] Sticky header\n- \[x\] tick/, "whole words: tick is not Sticky");
  const owner = tickDone("- [ ] Owner duyệt ảnh\n- [ ] Viết code", ["owner duyệt ảnh", "Viết code"]);
  assert.match(owner.failed[0].reason, /names the owner.*--quote/);
  assert.equal(owner.body, "- [ ] Owner duyệt ảnh\n- [x] Viết code", "the owner box stays unticked");
});
