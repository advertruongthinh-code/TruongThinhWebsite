// Issue and PR writing rules (AGENTS.md "Theo dõi việc", ops#67): the body checks shared by qa:docs and the
// HK13/HK14 hooks, the hook itself, and the checklist tick tool.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { PROGRESS_STEPS, closesErrors, issueBodyErrors, prBodyErrors, prTitleErrors } from "../../scripts/docs/agents-rules.mjs";
import { issuePrVerdict } from "../../scripts/tooling/issue-pr-guard.mjs";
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

const dir = mkdtempSync(join(tmpdir(), "ipr-"));
mkdirSync(join(dir, "w"));
writeFileSync(join(dir, "w", "good.md"), task2);
writeFileSync(join(dir, "w", "thin.md"), "Mục tiêu: x\n");
writeFileSync(join(dir, "w", "pr.md"), "## Đã làm\nA\n## Còn mở cần kiểm\nKhông có\n## Kiểm\nok\n");
const run = (cmd) => issuePrVerdict(cmd, join(dir, "w"));

test("HK13 blocks a thin issue body and passes a complete one", () => {
  assert.match(run("gh issue create -R o/r --title x --label type:task --label tier:2 --body-file good.md.missing"), /cannot read body file/);
  assert.match(run("gh issue create --title x --label type:task --label tier:2 --body-file thin.md"), /Tiến độ/);
  assert.equal(run("gh issue create --title x --label type:task,tier:2 --body-file good.md"), null);
  assert.equal(run("gh issue create --title x -l type:task -l tier:2 --body-file good.md"), null);
  assert.match(run("gh issue create --title x --label tier:2 --body-file good.md"), /type:/);
});

test("HK13 wants the body file written in a separate command and no inline body", () => {
  assert.match(run("gh issue create --title x --label type:task --label tier:2 --body hi"), /body-file/);
  assert.match(run("gh issue create --title x --label type:plan --body hi"), /body-file/);
  assert.equal(run("gh issue create --title x --label type:task --label tier:0 --body hi"), null, "a small card may carry an inline body");
  assert.match(run("gh issue create --title x --label tier:0 --body hi"), /type:/);
  assert.match(run("gh issue edit 5 --body hi"), /body-file/);
  assert.match(run("Set-Content good.md 'x'; gh issue create --title x --label type:task --body-file good.md"), /separate command/);
  assert.match(run("cat > good.md <<'EOF'\nx\nEOF\ngh issue create --title x --label type:task --body-file good.md"), /separate command/);
});

test("HK13 checks an edit only when it carries a body", () => {
  assert.equal(run("gh issue edit 5 --add-label status:blocked"), null);
  assert.equal(run("gh issue edit 5 --body-file good.md"), null);
  assert.equal(run("gh issue edit 5 --body-file thin.md"), null, "no Tiến độ heading to keep valid");
  writeFileSync(join(dir, "w", "broken.md"), "## Tiến độ\n- [ ] Đã rõ yêu cầu\n");
  assert.match(run("gh issue edit 5 --body-file broken.md"), /Tiến độ/);
});

test("HK14 checks PR title and body", () => {
  assert.equal(run("gh pr create --title \"feat(ci): x\" --body-file pr.md"), null);
  assert.match(run("gh pr create --title \"Đại tu\" --body-file pr.md"), /type\(scope\)/);
  assert.match(run("gh pr create --title \"feat(ci): x\" --body-file thin.md"), /Đã làm/);
  assert.match(run("gh pr create --title \"feat(ci): x\" --body hi"), /body-file/);
  assert.equal(run("gh pr edit 3 --add-label hold"), null);
  assert.equal(run("gh pr edit 3 --title \"fix(ci): y\""), null);
  assert.match(run("gh pr edit 3 --title \"y\""), /type\(scope\)/);
});

test("only a gh command at a command position is read", () => {
  assert.equal(run("git commit -m \"docs: explain gh pr create --body hi\""), null);
  assert.equal(run("gh pr view 3"), null);
  assert.equal(run("echo ok && gh pr list"), null);
  assert.match(run("cd x; gh pr create --title y --body-file pr.md"), /type\(scope\)/, "a cd skips only the relative file read");
  assert.equal(run("git commit -m \"hook: check (gh pr create) title\""), null, "quoted text is no command");
  assert.equal(run("git commit -m \"x\ngh issue create y\""), null);
  assert.match(run("echo hi && gh pr create --title y --body-file pr.md"), /type\(scope\)/);
});

test("the pre-tool guard script runs HK13 and HK14 and still works without the module", async (t) => {
  const { copyFileSync, rmSync } = await import("node:fs");
  const guard = (script, command) => spawnSync(process.execPath, [script], { input: JSON.stringify({ tool_name: "Bash", cwd: join(dir, "w"), tool_input: { command } }), encoding: "utf8" });
  const script = "scripts/tooling/pre-tool-guard.mjs";
  const bad = guard(script, "gh pr create --title x --body-file pr.md");
  assert.equal(bad.status, 2);
  assert.match(bad.stderr, /type\(scope\)/);
  assert.equal(guard(script, "gh pr create --title \"fix(ci): x\" --body-file pr.md").status, 0);
  // cloud-setup.sh copies the guard alone: the issue and PR check is skipped, nothing breaks.
  const alone = join(dir, "alone");
  mkdirSync(alone);
  t.after(() => rmSync(alone, { recursive: true, force: true }));
  copyFileSync(script, join(alone, "pre-tool-guard.mjs"));
  assert.equal(guard(join(alone, "pre-tool-guard.mjs"), "gh pr create --title x --body-file pr.md").status, 0);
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

test("card.mjs create without --type leaves the type label out of the check", () => {
  assert.match(run("node scripts/tooling/card.mjs create --title x --label tier:2 --body-file good.md"), /type:/);
  assert.equal(run("node scripts/tooling/card.mjs create --type task --title x --label tier:2 --body-file good.md"), null);
});

test("a body file is read only when it is a plain local file", () => {
  assert.match(run("gh issue edit 1 --body-file //evil.host/s/x.md"), /cannot read body file/);
  assert.match(run(String.raw`gh issue edit 1 --body-file \\evil.host\s\x.md`), /cannot read body file/);
  assert.match(run("gh issue edit 1 --body-file ."), /cannot read body file/, "a directory is no file");
});

test("a command continued over lines is one command; a huge command is skipped fast", () => {
  assert.equal(run("gh pr create \\\n  --title \"fix(ci): x\" \\\n  --body-file pr.md"), null);
  assert.match(run("gh pr create \\\n  --title \"x\" \\\n  --body-file pr.md"), /type\(scope\)/);
  assert.match(run("gh issue edit 5 \\\n --body \"y\""), /body-file/);
  const started = Date.now();
  assert.equal(run(`gh ${";".repeat(100_000)}`), null);
  assert.ok(Date.now() - started < 1000, "no quadratic scan");
  const fenced = Date.now();
  assert.deepEqual(issueBodyErrors(`# ${"a ".repeat(30_000)}`, { labels: null }), []);
  assert.ok(Date.now() - fenced < 1000, "a long heading is read in linear time");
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

test("round 2: a cd before gh skips only the relative file read", () => {
  assert.match(run("cd /x && gh pr create --title \"bad\" --body-file pr.md"), /type\(scope\)/);
  assert.match(run("Set-Location x; gh pr create --title \"fix(ci): x\" --body hi"), /body-file/);
  assert.match(run("SL x; gh issue create --title x --label type:task --label tier:2 --body hi"), /body-file/);
  assert.equal(run("cd x && gh pr create --title \"fix(ci): x\" --body-file pr.md"), null);
});

test("round 2: gh inside $( ) and a file name before a closing parenthesis", () => {
  assert.equal(run("url=$(gh pr create --title \"fix(ci): x\" --body-file pr.md)"), null);
  assert.match(run("url=$(gh pr create --title \"bad\" --body-file pr.md)"), /type\(scope\)/);
});

test("round 2: an apostrophe in a heredoc does not hide the gh command", () => {
  assert.match(run("cat > pr.md <<'EOF'\ndon't\nEOF\ngh pr create --title \"bad\" --body-file pr.md"), /type\(scope\)|separate command/);
  assert.match(run("# don't\ngh pr create --title \"bad\" --body-file pr.md"), /type\(scope\)/);
});

test("round 2: a character outside the BMP in quotes keeps the file path intact", () => {
  const emoji = String.fromCodePoint(0x1F600);
  assert.equal(run(`echo "${emoji}" && gh pr create --title "fix(ci): x" --body-file pr.md`), null);
  assert.equal(run(`gh pr create --title "fix(ci): ${emoji}" --body-file pr.md`), null);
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

test("round 3: a heredoc line ending in a backtick and a PowerShell here-string keep gh visible", () => {
  const tick = String.fromCharCode(96);
  assert.match(run(`cat > pr.md <<'EOF'\nit's ${tick}x${tick}\nEOF\ngh pr create --title "bad" --body-file pr.md`), /type\(scope\)|separate command/);
  assert.match(run("@'\ndon't\n'@ | Set-Content pr.md\ngh pr create --title bad --body-file pr.md"), /type\(scope\)|separate command/);
});

test("round 3 security: heredoc and comment starts are read only outside quotes, a comment may follow ; & | (", () => {
  assert.match(run("echo \"<<A\"\ngh pr edit 5 --body bad\nA"), /body-file/);
  assert.match(run("echo '<<A'\ngh pr edit 5 --body bad\nA"), /body-file/);
  assert.match(run("# <<A\ngh pr edit 5 --body bad\nA"), /body-file/);
  assert.match(run("true;# don't\ngh pr edit 5 --body bad"), /body-file/);
  assert.match(run("cat > pr.md <<'EOF'\ndon't\nEOF\ngh pr edit 5 --body bad"), /body-file/);
});

test("round 3 security: a flag after a $( ) argument is still read", () => {
  assert.match(run("gh pr edit 5 --title \"fix: a\" --assignee $(echo x) --body bad"), /body-file/);
  assert.match(run("gh issue edit 5 --milestone $(echo x) --body bad"), /body-file/);
  assert.equal(run("url=$(gh pr create --title \"fix(ci): x\" --body-file pr.md)"), null);
});

test("round 4: empty heredocs keep positions, a second gh on the line is read, ; inside $( ) stays inside", () => {
  assert.match(run("cat > a <<A\nA\ncat > b <<A\nA\ngh pr create --title bad --body-file pr.md"), /type\(scope\)|separate command/);
  assert.match(run("gh pr edit 3 --add-label x; gh pr edit 5 --body bad"), /body-file/);
  assert.match(run("gh issue edit 3 --add-label x && gh issue edit 5 --body bad"), /body-file/);
  assert.match(run("gh pr edit 5 --assignee $(echo a; echo b) --body bad"), /body-file/);
  assert.equal(run("gh pr edit 3 --add-label x; gh pr edit 5 --add-label y"), null);
});

test("round 4: CRLF commands keep heredoc and here-string bodies hidden", () => {
  assert.match(run("cat > pr.md <<'EOF'\r\ndon't\r\nEOF\r\ngh pr create --title \"bad\" --body-file pr.md"), /type\(scope\)|separate command/);
  assert.match(run("@'\r\ndon't\r\n'@ | Set-Content pr.md\r\ngh pr create --title bad --body-file pr.md"), /type\(scope\)|separate command/);
});

test("round 4: a closing keyword is refused anywhere in the text", () => {
  assert.equal(closesErrors(["- Closes advertruongthinh-code/TruongThinhWebsite-ops#67"]).length, 1);
  assert.equal(closesErrors(["This PR closes #67 when merged"]).length, 1);
  assert.deepEqual(closesErrors(["Refs advertruongthinh-code/TruongThinhWebsite-ops#67; the word disclosed #3 is no keyword"]), []);
});
