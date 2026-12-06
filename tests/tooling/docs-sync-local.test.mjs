import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

// Inside a Git hook GIT_DIR and GIT_INDEX_FILE point at the real repository: without this, `git init` in a fixture rewrites its config.
const clean = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith("GIT_")));

function fixture(t, extraEnv = {}) {
  const temporary = fileURLToPath(new URL("../../.tmp/", import.meta.url));
  mkdirSync(temporary, { recursive: true });
  const root = mkdtempSync(join(temporary, "tt-docs-sync-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const git = (...args) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...args], { cwd: root, env: clean });
  git("init", "-q");
  for (const directory of ["design-system", "src/site", "scripts/docs", "docs/specs"]) mkdirSync(join(root, directory), { recursive: true });
  writeFileSync(join(root, "design-system/tokens.json"), "{}");
  writeFileSync(join(root, "src/site/style.css"), ":root {\n\n}\n");
  writeFileSync(join(root, "src/site/detail.css"), "");
  writeFileSync(join(root, "docs/specs/shell.md"), "---\nsource:\n  - src/site/**\n---\n\n# Shell\n");
  for (const script of ["build-design-system.mjs", "build-design-md.mjs"]) writeFileSync(join(root, "scripts/docs", script), "");
  git("add", ".");
  git("commit", "-qm", "base");
  git("update-ref", "refs/remotes/origin/main", "HEAD");

  const env = { ...clean, CI: "", PR_BODY: "", ...extraEnv };
  delete env.DOCS_BASE;
  delete env.PR_NUMBER;
  const run = () => spawnSync(process.execPath, [fileURLToPath(new URL("../../scripts/docs/check-docs.mjs", import.meta.url))], { cwd: root, encoding: "utf8", env });

  return { root, git, run };
}

// docs-system.md R4: a local run checks sync against origin/main, and a waiver line in a commit message counts.
test("local docs gate checks spec sync against origin/main and reads the waiver from commit messages", (t) => {
  const { root, git, run } = fixture(t);
  writeFileSync(join(root, "src/site/detail.css"), "a {}\n");
  git("commit", "-qam", "change detail.css");
  const red = run();
  assert.equal(red.status, 1);
  assert.match(red.stderr, /sync: src\/site\/detail\.css changed but docs\/specs\/shell\.md did not/);

  git("commit", "-q", "--allow-empty", "-m", "Waive\n\nSpec: không đổi - chỉ đổi màu, hành vi giữ nguyên");
  const green = run();
  assert.equal(green.status, 0, green.stderr);
});

// docs-system.md R4 card check: a PR run needs a `Card: <ops issue link>` line in the PR body or a commit message.
test("PR docs gate requires a Card line linking the ops issue", (t) => {
  const { git, run } = fixture(t, { PR_BODY: `no card here\nRoute: opus medium\n${SECTIONS}` });
  const red = run();
  assert.equal(red.status, 1);
  assert.match(red.stderr, /card: the PR description or a commit message/);
  git("commit", "-q", "--allow-empty", "-m", "Other repo\n\nCard: https://github.com/someone/else/issues/7");
  assert.equal(run().status, 1, "an issue outside the ops repository is not a card");
  git("commit", "-q", "--allow-empty", "-m", "Card\n\nCard: https://github.com/advertruongthinh-code/TruongThinhWebsite-ops/issues/7");
  const green = run();
  assert.equal(green.status, 0, green.stderr);
});

// issue-tracking.md rule 8: when the issue cannot be created yet, `Card: chờ tạo` passes and the coordinator backfills.
test("PR docs gate accepts Card: chờ tạo", (t) => {
  const { run } = fixture(t, { PR_BODY: `Card: chờ tạo\nTên: x; Status: In progress\nRoute: sonnet high\n${SECTIONS}` });
  const result = run();
  assert.equal(result.status, 0, result.stderr);
});

// The three sections every PR body carries (issue-tracking.md "Mẫu PR").
const SECTIONS = "## Đã làm\nA\n\n## Còn mở cần kiểm\nKhông có\n\n## Kiểm\nok\n";

// The pre-push hook has no PR body yet: it passes the placeholder "(pre-push)", so the layout check waits for the PR run
// and the Card and Route lines are read from the commit messages.
test("pre-push placeholder body skips the body sections and still needs the Card line", (t) => {
  const { git, run } = fixture(t, { PR_BODY: "(pre-push)" });
  git("commit", "-q", "--allow-empty", "-m", "Lines\n\nRoute: sonnet high");
  const red = run();
  assert.equal(red.status, 1);
  assert.match(red.stderr, /card: the PR description or a commit message/);
  assert.doesNotMatch(red.stderr, /pr body: no heading/);
  git("commit", "-q", "--allow-empty", "-m", "Card\n\nCard: chờ tạo");
  const green = run();
  assert.equal(green.status, 0, green.stderr);
});

// A PR run reads the title and body layout; a bot PR is exempt.
test("PR docs gate requires the body sections", (t) => {
  const { run } = fixture(t, { PR_BODY: "Card: chờ tạo\nRoute: sonnet high\n## Đã làm\nA\n" });
  const red = run();
  assert.equal(red.status, 1);
  assert.match(red.stderr, /pr body: no heading "Còn mở cần kiểm"/);
  assert.match(red.stderr, /pr body: no heading "Kiểm"/);
});

test("PR run checks the title and skips a bot PR", async (t) => {
  const bad = await prRun(t, { issue: card("tier:2"), parent: { status: 404 }, prBody: body(2), title: "Update stuff" });
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /pr title: "Update stuff"/);
  const bot = await prRun(t, { issue: card("tier:0"), parent: { status: 404 }, prBody: "Card: https://github.com/advertruongthinh-code/TruongThinhWebsite-ops/issues/7\nRoute: opus medium\nBumps x.", title: "Bump x from 1 to 2", login: "dependabot[bot]" });
  assert.equal(bot.status, 0, bot.stderr);
});

// Plan T26: the Route line is gone; a PR body without it passes.
test("PR docs gate no longer asks for a Route line", (t) => {
  const { run } = fixture(t, { PR_BODY: `Card: chờ tạo\n${SECTIONS}` });
  const result = run();
  assert.equal(result.status, 0, result.stderr);
});

// Plan T26 (plan_notes 4 F1): a new debt marker without its come-back condition fails on every run, local too.
test("docs gate fails a new debt marker without its come-back condition", (t) => {
  const { root, git, run } = fixture(t);
  const marker = ["short", "cut: no retry"].join("");
  writeFileSync(join(root, "scripts/x.mjs"), `// ${marker}\nexport const x = 1;\n`);
  git("add", ".");
  git("commit", "-qm", "add marker");
  const red = run();
  assert.equal(red.status, 1);
  assert.match(red.stderr, /debt marker: scripts\/x\.mjs:1/);
  writeFileSync(join(root, "scripts/x.mjs"), `// ${marker}, add one when the CDN starts failing\nexport const x = 1;\n`);
  git("commit", "-qam", "condition");
  const green = run();
  assert.equal(green.status, 0, green.stderr);
  assert.match(green.stderr, /WARN debt marker: scripts\/x\.mjs/, "a PR touching a file with a marker is warned");
});

// Plan T26: the new PR-line checks (Review, EGM, Phát hiện còn lại, Ponytail) run only on a real PR (PR_NUMBER); the
// pre-push hook passes PR_BODY="(pre-push)" before any review exists.
test("pre-push run does not ask for the Review line", (t) => {
  const { root, git, run } = fixture(t, { PR_BODY: "(pre-push)" });
  writeFileSync(join(root, "scripts/x.mjs"), "export const x = 1;\n");
  git("add", ".");
  git("commit", "-qm", "code\n\nCard: chờ tạo");
  const result = run();
  assert.equal(result.status, 0, result.stderr);
});

// docs-system.md R11 card claim and card plan on a real PR run: check-docs reads the PR and the ops issue through the
// GitHub API (mocked here). A tier 3 card needs a parent plan issue; 404 means no parent, any other error must not pass.
// `setup` commits on the fixture branch before the run; `prBody` may be a function of what setup returned.
async function prRun(t, { issue, parent, prBody, title = "feat(docs): x", login = "claude", setup = undefined }) {
  const { createServer } = await import("node:http");
  const { spawn } = await import("node:child_process");
  const ops = "/repos/advertruongthinh-code/TruongThinhWebsite-ops/issues/7";
  const { root, git } = fixture(t);
  const made = setup?.({ root, git });
  const text = typeof prBody === "function" ? prBody(made) : prBody;
  const seen = [];
  const server = createServer((req, res) => {
    seen.push(req.url);
    const send = (status, json) => { res.writeHead(status, { "content-type": "application/json" }); res.end(JSON.stringify(json)); };
    if (req.url === "/repos/o/r/pulls/5") return send(200, { body: text, title, user: { login } });
    if (req.url.startsWith("/repos/o/r/pulls?")) return send(200, []);
    if (req.url === ops) return send(200, issue);
    if (req.url === `${ops}/parent`) return send(parent.status, parent.json ?? { message: "x" });
    send(404, { message: "not mocked" });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const env = { ...clean, CI: "", PR_BODY: "", PR_NUMBER: "5", GITHUB_REPOSITORY: "o/r", GH_TOKEN: "x", OPS_TOKEN: "x",
    GITHUB_API_URL: `http://127.0.0.1:${server.address().port}` };
  delete env.DOCS_BASE;
  const child = spawn(process.execPath, [fileURLToPath(new URL("../../scripts/docs/check-docs.mjs", import.meta.url))], { cwd: root, env });
  let stderr = "";
  child.stderr.on("data", (d) => { stderr += d; });
  child.stdout.on("data", () => {});
  const status = await new Promise((resolve) => child.on("close", resolve));
  assert.ok(seen.includes(ops), "the card was read from the mock");
  return { status, stderr };
}

const PLAN = "Mục tiêu: x\n\n## Việc kỹ thuật\n\n- [ ] B1\n\nPlan đã duyệt: https://claude.ai/x\n";
const card = (tier) => ({ number: 7, state: "open", labels: [{ name: "status:in-progress" }, { name: tier }, { name: "type:task" }], body: `Agent: Claude thread X\n\n${PLAN}` });
const body = (tier) => `Card: https://github.com/advertruongthinh-code/TruongThinhWebsite-ops/issues/7\nKiểm độc lập: tầng ${tier}, vai 1\n${SECTIONS}`;

// A tier 2 body with the review line at `sha` and the link to the review comment.
const reviewed = (sha) => `${body(2)}\nReview: pass ${sha} https://github.com/o/r/pull/5#pullrequestreview-1\n`;

// One code commit on the branch; returns its SHA.
const codeCommit = ({ root, git }, file = "scripts/x.mjs", text = "export const x = 1;\n") => {
  mkdirSync(join(root, file, ".."), { recursive: true });
  writeFileSync(join(root, file), text);
  git("add", ".");
  git("commit", "-qm", `change ${file}`);
  return git("rev-parse", "HEAD").toString().trim();
};

// Plan T26 (plan_notes 4 R1-feas-4): a PR with code needs `Review: pass <SHA>`, and the branch's own diff at that SHA and at
// HEAD may differ only in Markdown.
test("PR run: code without a Review line fails", async (t) => {
  const { status, stderr } = await prRun(t, { issue: card("tier:2"), parent: { status: 404 }, prBody: body(2), setup: codeCommit });
  assert.equal(status, 1);
  assert.match(stderr, /review line: /);
});

test("PR run: Review pass at the head passes, then Markdown after it still passes", async (t) => {
  const setup = (ctx) => {
    const sha = codeCommit(ctx);
    writeFileSync(join(ctx.root, "docs/note.md"), "# Note\n");
    ctx.git("add", ".");
    ctx.git("commit", "-qm", "docs only");
    return sha;
  };
  const { status, stderr } = await prRun(t, { issue: card("tier:2"), parent: { status: 404 }, prBody: reviewed, setup });
  assert.equal(status, 0, stderr);
});

test("PR run: code changed after the reviewed commit fails", async (t) => {
  const setup = (ctx) => {
    const sha = codeCommit(ctx);
    codeCommit(ctx, "scripts/x.mjs", "export const x = 2;\n");
    return sha;
  };
  const { status, stderr } = await prRun(t, { issue: card("tier:2"), parent: { status: 404 }, prBody: reviewed, setup });
  assert.equal(status, 1);
  assert.match(stderr, /review line: .*after the reviewed commit/);
});

// Security review M3: a whitespace-only code edit after the review changes the patch id (git patch-id --verbatim).
test("PR run: a whitespace-only code edit after the review fails", async (t) => {
  const setup = (ctx) => {
    const sha = codeCommit(ctx, "scripts/x.mjs", "export const x = 1;\n");
    codeCommit(ctx, "scripts/x.mjs", "export const x =  1;\n");
    return sha;
  };
  const { status, stderr } = await prRun(t, { issue: card("tier:2"), parent: { status: 404 }, prBody: reviewed, setup });
  assert.equal(status, 1);
  assert.match(stderr, /review line: .*after the reviewed commit/);
});

// Code review M2, M5: main merged into the branch after the review, changing a line near the branch's change and another
// file, is not a change of the branch's own code.
test("PR run: main merged after the review does not count", async (t) => {
  const setup = (ctx) => {
    const { root, git } = ctx;
    const lines = (first) => `${first}\nconst b = 2;\nconst c = 3;\nconst d = 4;\nconst e = 5;\n`;
    writeFileSync(join(root, "scripts/x.mjs"), lines("const a = 1;"));
    git("add", ".");
    git("commit", "-qm", "base file");
    git("update-ref", "refs/remotes/origin/main", "HEAD");
    const sha = codeCommit(ctx, "scripts/x.mjs", lines("const a = 1;").replace("const d = 4;", "const d = 40;"));
    git("checkout", "-q", "--detach", "refs/remotes/origin/main");
    writeFileSync(join(root, "scripts/x.mjs"), lines("const a = 10;"));
    writeFileSync(join(root, "scripts/other.mjs"), "export const o = 1;\n");
    git("add", ".");
    git("commit", "-qm", "main moves on");
    git("update-ref", "refs/remotes/origin/main", "HEAD");
    git("checkout", "-q", "-");
    git("merge", "-q", "--no-edit", "refs/remotes/origin/main");
    return sha;
  };
  const { status, stderr } = await prRun(t, { issue: card("tier:2"), parent: { status: 404 }, prBody: reviewed, setup });
  assert.equal(status, 0, stderr);
});

test("PR run: a reviewed SHA not in the repository fails when the PR has code", async (t) => {
  const { status, stderr } = await prRun(t, { issue: card("tier:2"), parent: { status: 404 }, prBody: () => reviewed("1234567"), setup: codeCommit });
  assert.equal(status, 1);
  assert.match(stderr, /review line: commit 1234567/);
});

// Code review L9: a docs-only PR needs no review, so an unknown SHA on its line is not an error.
test("PR run: a docs-only PR with an unknown reviewed SHA passes", async (t) => {
  const setup = (ctx) => codeCommit(ctx, "docs/note.md", "# Note\n");
  const { status, stderr } = await prRun(t, { issue: card("tier:2"), parent: { status: 404 }, prBody: () => reviewed("1234567"), setup });
  assert.equal(status, 0, stderr);
});

// Code review M3: a code diff over 1 MB (execFileSync's default buffer) still gets its patch id.
test("PR run: a large code diff is compared without a buffer error", async (t) => {
  const setup = (ctx) => codeCommit(ctx, "scripts/big.mjs", `${"export const s = 'x';\n".repeat(80000)}`);
  // Over 400 LOC is a long task: tier 3 under a parent plan, with the EGM line.
  const parent = { status: 200, json: { number: 1, body: PLAN } };
  const prBody = (sha) => `${body(3)}\nReview: pass ${sha} https://github.com/o/r/pull/5#pullrequestreview-1\nEGM: https://github.com/advertruongthinh-code/TruongThinhWebsite-ops/issues/38\n`;
  const { status, stderr } = await prRun(t, { issue: card("tier:3"), parent, prBody, setup });
  assert.equal(status, 0, stderr);
});

// Code review M4: a pushed commit message cannot be rewritten, so its findings or Ponytail line does not fail the PR.
test("PR run: findings and Ponytail lines count only in the PR description", async (t) => {
  const setup = (ctx) => {
    const sha = codeCommit(ctx);
    ctx.git("commit", "-q", "--allow-empty", "-m", "Old\n\nReview: findings 2\nPonytail: bỏ qua");
    return sha;
  };
  const { status, stderr } = await prRun(t, { issue: card("tier:2"), parent: { status: 404 }, prBody: reviewed, setup });
  assert.equal(status, 0, stderr);
  const bad = await prRun(t, { issue: card("tier:2"), parent: { status: 404 }, prBody: `${body(2)}\nPonytail: bỏ qua\n` });
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /ponytail line: /);
});

// Security review L5: only the known bots skip the PR layout checks, not any login ending in [bot].
test("PR run: an unknown bot is checked like any PR", async (t) => {
  const { status, stderr } = await prRun(t, { issue: card("tier:0"), parent: { status: 404 }, prBody: "Card: https://github.com/advertruongthinh-code/TruongThinhWebsite-ops/issues/7\nBumps x.", title: "Bump x from 1 to 2", login: "someone-app[bot]" });
  assert.equal(status, 1);
  assert.match(stderr, /pr title: /);
});

test("PR run: Review findings fails", async (t) => {
  const { status, stderr } = await prRun(t, { issue: card("tier:2"), parent: { status: 404 }, prBody: `${body(2)}\nReview: findings 2\n` });
  assert.equal(status, 1);
  assert.match(stderr, /review line: /);
});

// Plan T26 (plan_notes 4 R4-feas-1): a long task (two zones here) names its EGM card.
test("PR run: a long task needs an EGM line", async (t) => {
  const setup = (ctx) => {
    codeCommit(ctx, "design-system/note.md", "# Note\n");
    return codeCommit(ctx);
  };
  const parent = { status: 200, json: { number: 1, body: PLAN } };
  const red = await prRun(t, { issue: card("tier:3"), parent, prBody: (sha) => `${body(3)}\nReview: pass ${sha} https://github.com/o/r/pull/5#pullrequestreview-1\n`, setup });
  assert.equal(red.status, 1);
  assert.match(red.stderr, /egm line: /);
  const green = await prRun(t, { issue: card("tier:3"), parent, prBody: (sha) => `${body(3)}\nReview: pass ${sha} https://github.com/o/r/pull/5#pullrequestreview-1\nEGM: https://github.com/advertruongthinh-code/TruongThinhWebsite-ops/issues/38\n`, setup });
  assert.equal(green.status, 0, green.stderr);
});

test("PR run: a card without a type label fails the claim", async (t) => {
  const issue = { ...card("tier:2"), labels: [{ name: "status:in-progress" }, { name: "tier:2" }] };
  const { status, stderr } = await prRun(t, { issue, parent: { status: 404 }, prBody: body(2) });
  assert.equal(status, 1);
  assert.match(stderr, /card claim: .*type:/);
});

test("PR run: a tier 2 card with its plan passes", async (t) => {
  const { status, stderr } = await prRun(t, { issue: card("tier:2"), parent: { status: 404 }, prBody: body(2) });
  assert.equal(status, 0, stderr);
});

test("PR run: a tier 3 card without a parent plan issue fails", async (t) => {
  const { status, stderr } = await prRun(t, { issue: card("tier:3"), parent: { status: 404 }, prBody: body(3) });
  assert.equal(status, 1);
  assert.match(stderr, /sub-issue of a Plan tổng/);
});

test("PR run: a tier 3 card under a parent with its plan passes", async (t) => {
  const { status, stderr } = await prRun(t, { issue: card("tier:3"), parent: { status: 200, json: { number: 1, body: PLAN } }, prBody: body(3) });
  assert.equal(status, 0, stderr);
});

test("PR run: an unreadable parent never passes", async (t) => {
  const { status } = await prRun(t, { issue: card("tier:3"), parent: { status: 500 }, prBody: body(3) });
  assert.notEqual(status, 0);
});

test("PR run: a card not in progress fails the claim", async (t) => {
  const issue = { ...card("tier:2"), labels: [{ name: "status:up-next" }, { name: "tier:2" }] };
  const { status, stderr } = await prRun(t, { issue, parent: { status: 404 }, prBody: body(2) });
  assert.equal(status, 1);
  assert.match(stderr, /card claim: ops issue #7/);
});
