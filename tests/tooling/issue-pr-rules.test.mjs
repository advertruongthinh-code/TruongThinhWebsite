// Issue and PR writing rules (ops#67): the body checks of qa:docs and the checklist tick tool.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { PROGRESS_STEPS, closesErrors, issueBodyErrors, prBodyErrors, prTitleErrors } from "../../scripts/docs/agents-rules.mjs";
import { tickBody } from "../../scripts/tooling/card-tick.mjs";

const progress = "## Tiến độ\n" + PROGRESS_STEPS.map((s) => `- [ ] ${s}`).join("\n");
const heavy = "## Tệp sẽ sửa\nx\n## Rủi ro\nx\n## Cách hoàn tác\nx\n## Cách kiểm\nx";
const plan = "## Việc kỹ thuật\n- [ ] B1";
const task2 = `Mục tiêu: x\n\n${progress}\n\n${plan}\n\n${heavy}\n`;

test("an issue needs exactly one type label", () => {
  assert.deepEqual(issueBodyErrors("", { labels: ["type:task", "tier:0"] }), []);
  assert.equal(issueBodyErrors("", { labels: ["tier:0"] }).length, 1, "no type");
  assert.equal(issueBodyErrors("", { labels: ["type:task", "type:bug"] }).length, 1, "two types");
});

test("tier 2 and Plan issues carry Tiến độ in the standard order and a Việc kỹ thuật section", () => {
  assert.deepEqual(issueBodyErrors(task2, { labels: ["type:task", "tier:2"] }), []);
  assert.deepEqual(issueBodyErrors(task2, { labels: ["type:task", "tier:3"] }), []);
  assert.equal(issueBodyErrors(`${plan}\n${heavy}`, { labels: ["type:task", "tier:2"] }).length, 1, "no progress section");
  const swapped = task2.replace("- [ ] Đã rõ yêu cầu\n- [ ] Đã làm xong", "- [ ] Đã làm xong\n- [ ] Đã rõ yêu cầu");
  assert.equal(issueBodyErrors(swapped, { labels: ["type:task", "tier:2"] }).length, 1, "wrong order");
  assert.equal(issueBodyErrors(task2.replace(plan, ""), { labels: ["type:task", "tier:2"] }).length, 1, "no plan");
  // A Plan issue is checked even without a tier label; ticked boxes keep their text.
  assert.deepEqual(issueBodyErrors(task2.replace("- [ ] Đã rõ", "- [x] Đã rõ"), { labels: ["type:plan"] }), []);
});

test("the old Plan heading no longer counts as the technical-task section", () => {
  assert.equal(issueBodyErrors(task2.replace(plan, "## Plan\n- [ ] B1"), { labels: ["type:task", "tier:2"] }).length, 1);
});

test("tier 2-3 tasks name files, risk, rollback and verification", () => {
  const light = task2.replace(heavy, "");
  assert.equal(issueBodyErrors(light, { labels: ["type:task", "tier:2"] }).length, 1);
  assert.deepEqual(issueBodyErrors(light, { labels: ["type:bug", "tier:2"] }), [], "only tasks");
});

test("tier 0-1 cards are not asked for the sections", () => {
  assert.deepEqual(issueBodyErrors("Mục tiêu: sửa nhỏ", { labels: ["type:task", "tier:1"] }), []);
});

test("an edited body keeps Tiến độ valid when it has one", () => {
  assert.deepEqual(issueBodyErrors("Mục tiêu: x", { labels: null }), []);
  assert.equal(issueBodyErrors("## Tiến độ\n- [ ] Đã rõ yêu cầu", { labels: null }).length, 1);
  assert.deepEqual(issueBodyErrors(task2, { labels: null }), []);
});

test("PR titles use type(scope): description", () => {
  for (const t of ["Revert \"feat(site): add gallery\"", "feat(site): add gallery", "fix: close card", "docs(ci)!: drop rule", "chore(deps): bump swiper"]) assert.deepEqual(prTitleErrors(t), [], t);
  for (const t of ["Đại tu đợt 4", "Feat(site): x", "feat(Site): x", "feat: ", "update things"]) assert.equal(prTitleErrors(t).length, 1, t);
});

test("PR bodies have Đã làm, Còn mở cần kiểm and Kiểm with content", () => {
  const ok = "Card: x\n\n## Đã làm\nA\n\n## Còn mở cần kiểm\nKhông có\n\n## Kiểm\nnode --test: xanh\n\n## Review độc lập\nB\n";
  assert.deepEqual(prBodyErrors(ok), []);
  assert.equal(prBodyErrors(ok.replace("## Còn mở cần kiểm\nKhông có\n\n", "")).length, 1, "missing section");
  assert.equal(prBodyErrors(ok.replace("Không có", "")).length, 1, "empty section");
  assert.equal(prBodyErrors(ok.replace("A\n", "<!-- note -->\n")).length, 1, "comment only");
  assert.equal(prBodyErrors(ok.replace("## Kiểm", "### Kiểm")).length, 0, "heading level is free");
  assert.equal(prBodyErrors(ok.replace("A\n", "<Văn xuôi ngắn, mỗi hành vi một dòng.>\n")).length, 1, "a template hint line is no content");
  assert.equal(prBodyErrors(readFileSync(".github/pull_request_template.md", "utf8")).length, 3, "the untouched template fails all three sections");
});


test("tickBody ticks one box and refuses ambiguous or missing ones", () => {
  const body = "## Tiến độ\n- [ ] Đã rõ yêu cầu\n- [x] Đã làm xong\n- [ ] Đã kiểm và review\n\n## Việc kỹ thuật\n- [ ] B1 code\n- [ ] B1 docs\n";
  assert.match(tickBody(body, "Đã rõ yêu cầu").body, /- \[x\] Đã rõ yêu cầu/);
  assert.match(tickBody(body, "Đã làm xong", true).body, /- \[ \] Đã làm xong/);
  assert.throws(() => tickBody(body, "B1"), /found 2/);
  assert.throws(() => tickBody(body, "không có"), /found 0/);
  assert.throws(() => tickBody(body, "Đã làm xong"), /found 0/, "already ticked");
  assert.equal(tickBody(body, "B1 code").body.split("\n").filter((l) => l.startsWith("- [x]")).length, 2);
});

test("the owner acceptance box needs a quote", async () => {
  const { tickPlan } = await import("../../scripts/tooling/card-tick.mjs");
  const body = `${progress}\n`;
  assert.throws(() => tickPlan(body, "Owner nghiệm thu", { quote: "" }), /--quote/);
  const r = tickPlan(body, "Owner nghiệm thu", { quote: "ok phát hành", date: "2026-12-06" });
  assert.match(r.body, /- \[x\] Owner nghiệm thu/);
  assert.match(r.comment, /ok phát hành/);
  assert.match(r.comment, /2026-12-06/);
  assert.equal(tickPlan(body, "Đã làm xong", {}).comment, null);
  assert.equal(tickPlan(r.body, "Owner nghiệm thu", { undo: true }).comment, null, "unticking needs no quote");
});

test("the acceptance box is judged by the box that matched, not by the typed words", async () => {
  const { tickPlan } = await import("../../scripts/tooling/card-tick.mjs");
  assert.throws(() => tickPlan(`${progress}\n`, "nghiệm thu", {}), /--quote/);
});

test("headings and boxes compare equal in NFC and NFD", () => {
  const nfd = (s) => s.normalize("NFD");
  assert.deepEqual(issueBodyErrors(nfd(task2), { labels: ["type:task", "tier:2"] }), []);
  assert.match(tickBody(nfd("- [ ] Đã rõ yêu cầu\n"), "Đã rõ yêu cầu").body, /\[x\]/);
});

test("an edit checks Tiến độ by the same parser: fenced or deeper headings", () => {
  assert.deepEqual(issueBodyErrors("```\n## Tiến độ\n- [ ] x\n```\n", { labels: null }), [], "inside a code fence");
  assert.equal(issueBodyErrors("#### Tiến độ\n- [ ] Đã rõ yêu cầu\n", { labels: null }).length, 1, "a deeper heading counts");
});

test("the owner's quote is quoted line by line", async () => {
  const { tickPlan } = await import("../../scripts/tooling/card-tick.mjs");
  const r = tickPlan(`${progress}\n`, "Owner nghiệm thu", { quote: "dòng một\ndòng hai", date: "2026-12-06" });
  assert.match(r.comment, /> dòng một\n> dòng hai/);
});

test("round 2: sub-headings belong to their section", () => {
  const body = "## Đã làm\n### Site\n- x\n\n## Còn mở cần kiểm\n#### Một\nKhông có\n\n## Kiểm\n### Lệnh\nok\n";
  assert.deepEqual(prBodyErrors(body), []);
  const issue = `${progress}\n\n## Việc kỹ thuật\n### Giai đoạn 1\n- [ ] B1\n`;
  assert.deepEqual(issueBodyErrors(issue, { labels: ["type:plan"] }), []);
  assert.equal(prBodyErrors("## Đã làm\n### Site\n\n## Còn mở cần kiểm\nx\n## Kiểm\ny\n").length, 1, "an empty parent with an empty child is still empty");
});

test("round 2: an autolink or an HTML tag is content, a template hint is not", () => {
  const body = (kiem) => `## Đã làm\nA\n## Còn mở cần kiểm\nKhông có\n## Kiểm\n${kiem}\n`;
  assert.deepEqual(prBodyErrors(body("<https://github.com/o/r/actions/runs/1>")), []);
  assert.deepEqual(prBodyErrors(body("<details>")), []);
  assert.equal(prBodyErrors(body("<Lệnh và kết quả; test đỏ ở commit test.>")).length, 1);
});

test("round 2: commits say Refs, not Closes", () => {
  assert.deepEqual(closesErrors(["feat(x): y\n\nRefs advertruongthinh-code/TruongThinhWebsite-ops#67"]), []);
  assert.equal(closesErrors(["feat(x): y\n\nCloses #67"]).length, 1);
  assert.equal(closesErrors(["fix: z\n\nfixes advertruongthinh-code/TruongThinhWebsite-ops#9"]).length, 1);
  assert.deepEqual(closesErrors(["docs: the word closes in a sentence"]), []);
});

test("round 3: sub-sections do not add boxes to Tiến độ", () => {
  const body = `${progress}\n### Ghi chú\n- [ ] x\n\n## Việc kỹ thuật\n- [ ] B1\n`;
  assert.deepEqual(issueBodyErrors(body, { labels: ["type:plan"] }), []);
  assert.deepEqual(issueBodyErrors(body, { labels: null }), []);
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
