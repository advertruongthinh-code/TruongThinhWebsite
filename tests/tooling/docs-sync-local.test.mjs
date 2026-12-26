import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

// Inside a Git hook GIT_DIR and GIT_INDEX_FILE point at the real repository: without this, `git init` in a fixture rewrites its config.
const clean = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith("GIT_") && name !== "DOCS_BASE"));

function fixture(t, extraEnv = {}) {
  const temporary = fileURLToPath(new URL("../../.tmp/", import.meta.url));
  mkdirSync(temporary, { recursive: true });
  const root = mkdtempSync(join(temporary, "tt-docs-sync-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const git = (...args) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...args], { cwd: root, env: clean });
  git("init", "-q");
  for (const directory of ["design-system", "src/site", "scripts/docs", "docs/designs/site"]) mkdirSync(join(root, directory), { recursive: true });
  writeFileSync(join(root, "design-system/tokens.json"), "{}");
  writeFileSync(join(root, "src/site/style.css"), ":root {\n\n}\n");
  writeFileSync(join(root, "src/site/detail.css"), "");
  writeFileSync(join(root, "docs/designs/site/shell.md"), "---\nsource:\n  - src/site/**\n---\n\n# Shell\n");
  for (const script of ["build-design-system.mjs", "build-design-md.mjs"]) writeFileSync(join(root, "scripts/docs", script), "");
  git("add", ".");
  git("commit", "-qm", "base");
  git("update-ref", "refs/remotes/origin/main", "HEAD");

  const env = { ...clean, CI: "", PR_BODY: "", ...extraEnv };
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
  assert.match(red.stderr, /sync: src\/site\/detail\.css changed but docs\/designs\/site\/shell\.md did not/);

  git("commit", "-q", "--allow-empty", "-m", "Waive\n\nSpec: không đổi - chỉ đổi màu, hành vi giữ nguyên");
  const green = run();
  assert.equal(green.status, 0, green.stderr);
});

// docs-system.md R4: docs/hooks.md and a scripts/ README with `source:` join the same sync gate, and a glob that matches nothing fails.
test("sync gate covers docs/hooks.md and rejects a source glob that matches no file", (t) => {
  const { root, git, run } = fixture(t);
  mkdirSync(join(root, "docs"), { recursive: true });
  mkdirSync(join(root, "scripts/tooling"), { recursive: true });
  writeFileSync(join(root, "scripts/tooling/guard.mjs"), "export {};\n");
  writeFileSync(join(root, "docs/hooks.md"), "---\nsource:\n  - scripts/tooling/guard.mjs\n---\n\n# Hooks\n");
  git("add", ".");
  git("commit", "-qm", "hooks doc");
  git("update-ref", "refs/remotes/origin/main", "HEAD");
  writeFileSync(join(root, "scripts/tooling/guard.mjs"), "export const a = 1;\n");
  git("commit", "-qam", "change the guard");
  const red = run();
  assert.equal(red.status, 1);
  assert.match(red.stderr, /sync: scripts\/tooling\/guard\.mjs changed but docs\/hooks\.md did not/);

  git("rm", "-q", "scripts/tooling/guard.mjs");
  writeFileSync(join(root, "docs/hooks.md"), "---\nsource:\n  - scripts/tooling/guard.mjs\n---\n\n# Hooks\n\nGuard removed.\n");
  git("commit", "-qam", "drop the guard, keep the glob");
  const dead = run();
  assert.equal(dead.status, 1);
  assert.match(dead.stderr, /source: docs\/hooks\.md lists scripts\/tooling\/guard\.mjs, which matches no tracked file/);
});

// docs-system.md R4 stale table: commits to a doc's source after the doc's own last commit, reset when the doc changes.
test("stale table counts source commits since the doc last changed", async (t) => {
  const { staleDocs } = await import("../../scripts/docs/stale-docs.mjs");
  const { root, git } = fixture(t);
  for (const text of ["a {}\n", "b {}\n"]) {
    writeFileSync(join(root, "src/site/detail.css"), text);
    git("commit", "-qam", "change detail.css");
  }
  assert.deepEqual(staleDocs({ cwd: root, env: clean }), [{ file: "docs/designs/site/shell.md", commits: 2 }]);
  assert.deepEqual(staleDocs({ cwd: root, env: clean, min: 3 }), []);
  writeFileSync(join(root, "docs/designs/site/shell.md"), "---\nsource:\n  - src/site/**\n---\n\n# Shell\n\nUpdated.\n");
  git("commit", "-qam", "update the spec");
  assert.deepEqual(staleDocs({ cwd: root, env: clean }), []);
});

// docs-system.md R11 owner lock: a spec moved to another area folder is diffed against its old path, so the move alone
// drops no owner sentence; rewriting that sentence in the moved file still fails.
test("owner lock follows a moved spec", (t) => {
  const { root, git, run } = fixture(t);
  writeFileSync(join(root, "docs/designs/site/shell.md"), "---\nsource:\n  - src/site/**\n---\n\n# Shell\n\nNút về đầu trang (owner 2026-11-13) chỉ có trên điện thoại.\n");
  git("commit", "-qam", "owner sentence");
  git("update-ref", "refs/remotes/origin/main", "HEAD");
  mkdirSync(join(root, "docs/designs/shared"), { recursive: true });
  git("mv", "docs/designs/site/shell.md", "docs/designs/shared/shell.md");
  git("commit", "-qm", "move");
  const moved = run();
  assert.equal(moved.status, 0, moved.stderr);
  writeFileSync(join(root, "docs/designs/shared/shell.md"), "---\nsource:\n  - src/site/**\n---\n\n# Shell\n\nNút về đầu trang (owner 2026-11-13) có trên mọi thiết bị.\n");
  git("commit", "-qam", "rewrite");
  const red = run();
  assert.equal(red.status, 1);
  assert.match(red.stderr, /owner lock: docs\/designs\/(site|shared)\/shell\.md drops or rewrites an owner decision/);
});

// docs-system.md R12: a source change under a folder with a directory README needs that README, or a waiver line.
test("README gate asks for the nearest directory README", (t) => {
  const { root, git, run } = fixture(t);
  mkdirSync(join(root, "src/site/masonry"), { recursive: true });
  writeFileSync(join(root, "src/site/README.md"), "# Site\n");
  writeFileSync(join(root, "src/site/masonry/README.md"), "# Masonry\n");
  writeFileSync(join(root, "src/site/masonry/layout.mjs"), "export const a = 1;\n");
  writeFileSync(join(root, "src/site/motion.js"), "export const b = 1;\n");
  git("add", ".");
  git("commit", "-qm", "readmes");
  git("update-ref", "refs/remotes/origin/main", "HEAD");
  writeFileSync(join(root, "src/site/masonry/layout.mjs"), "export const a = 2;\n");
  writeFileSync(join(root, "src/site/motion.js"), "export const b = 2;\n");
  git("commit", "-qam", "change code\n\nSpec: không đổi - fixture");
  const red = run();
  assert.equal(red.status, 1);
  assert.match(red.stderr, /readme drift: src\/site\/masonry\/layout\.mjs changed but src\/site\/masonry\/README\.md did not/);
  assert.match(red.stderr, /readme drift: src\/site\/motion\.js changed but src\/site\/README\.md did not/);
  writeFileSync(join(root, "src/site/masonry/README.md"), "# Masonry\n\nlayout a = 2\n");
  git("commit", "-qam", "readme");
  const half = run();
  assert.equal(half.status, 1);
  assert.doesNotMatch(half.stderr, /masonry\/README/);
  git("commit", "-q", "--allow-empty", "-m", "Waive\n\nREADME: không đổi - chỉ đổi hằng số nội bộ");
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
  git("commit", "-q", "--allow-empty", "-m", "Card\n\nCard: https://github.com/advertruongthinh-code/TruongThinhWebsite/issues/7");
  const green = run();
  assert.equal(green.status, 0, green.stderr);
});

// AGENTS.md "Card, label, board": when the issue cannot be created yet, `Card: chờ tạo` passes and the coordinator backfills.
test("PR docs gate accepts Card: chờ tạo", (t) => {
  const { run } = fixture(t, { PR_BODY: `Card: chờ tạo\nTên: x; Status: In progress\nRoute: sonnet high\n${SECTIONS}` });
  const result = run();
  assert.equal(result.status, 0, result.stderr);
});


// A PR body; the PR form itself is not checked (owner 2026-12-10, #1365).
const SECTIONS = "## Đã làm\nA\n";

// The pre-push hook has no PR body yet: it passes the placeholder "(pre-push)" and the Card line is read from the commit messages.
test("pre-push placeholder body still needs the Card line", (t) => {
  const { git, run } = fixture(t, { PR_BODY: "(pre-push)" });
  const red = run();
  assert.equal(red.status, 1);
  assert.match(red.stderr, /card: the PR description or a commit message/);
  git("commit", "-q", "--allow-empty", "-m", "Card\n\nCard: chờ tạo");
  const green = run();
  assert.equal(green.status, 0, green.stderr);
});

// Owner 2026-12-10 (#1365): no title format, body sections, Design, Ảnh QA, EGM, Ponytail or card plan checks.
test("PR docs gate does not check the PR form", (t) => {
  const { root, git, run } = fixture(t, { PR_BODY: "Card: chờ tạo\nfree text, no sections" });
  writeFileSync(join(root, "src/site/detail.css"), "a {}\n");
  git("commit", "-qam", "site change\n\nSpec: không đổi - test fixture");
  const result = run();
  assert.equal(result.status, 0, result.stderr);
});

test("PR docs gate refuses a closing keyword", (t) => {
  const { run } = fixture(t, { PR_BODY: "Card: chờ tạo\nCloses https://github.com/advertruongthinh-code/TruongThinhWebsite-ops/issues/7" });
  const result = run();
  assert.equal(result.status, 1);
  assert.match(result.stderr, /closing keyword: /);
});

// Runs the gate as on a real PR: the description (and the card) come through the GitHub API, mocked here.
async function prRun(t, pr, issue = {}) {
  const { createServer } = await import("node:http");
  const { spawn } = await import("node:child_process");
  const { root } = fixture(t);
  const replies = { "/repos/o/r/pulls/5": pr, "/repos/advertruongthinh-code/TruongThinhWebsite/issues/7": issue };
  const server = createServer((req, res) => {
    const found = replies[req.url];
    res.writeHead(found ? 200 : 404, { "content-type": "application/json" });
    res.end(JSON.stringify(found ?? { message: "not mocked" }));
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const env = { ...clean, CI: "", PR_BODY: "", PR_NUMBER: "5", GITHUB_REPOSITORY: "o/r", GH_TOKEN: "x",
    GITHUB_API_URL: `http://127.0.0.1:${server.address().port}` };
  const child = spawn(process.execPath, [fileURLToPath(new URL("../../scripts/docs/check-docs.mjs", import.meta.url))], { cwd: root, env });
  let stderr = "";
  child.stderr.on("data", (d) => { stderr += d; });
  child.stdout.on("data", () => {});
  const status = await new Promise((resolve) => child.on("close", resolve));
  return { status, stderr };
}

// A re-run after an edit reads the new description.
test("PR run reads the Card line from the PR description", async (t) => {
  const { status, stderr } = await prRun(t, { body: "Card: chờ tạo\n", title: "anything", user: { login: "claude" } });
  assert.equal(status, 0, stderr);
});

// The merge step ticks the boxes of the Done: line, so a run that starts after the merge finds none unticked (#1702, #1707).
test("the Done gate checks an open PR only", async (t) => {
  const body = "Card: https://github.com/advertruongthinh-code/TruongThinhWebsite/issues/7\nDone: Step one\n";
  const card = { body: "- [x] Step one\n" };
  const open = await prRun(t, { body, state: "open", user: { login: "claude" } }, card);
  assert.equal(open.status, 1);
  assert.match(open.stderr, /done: card #7/);
  const closed = await prRun(t, { body, state: "closed", user: { login: "claude" } }, card);
  assert.equal(closed.status, 0, closed.stderr);
});

// A cloud thread's GH_TOKEN is a placeholder, so its pre-push run cannot read the card; the PR run still must.
test("the Done gate only warns before the push when the card cannot be read", async (t) => {
  const body = "Card: https://github.com/advertruongthinh-code/TruongThinhWebsite/issues/7\nDone: Step one\n";
  const { run } = fixture(t, { PR_BODY: body, GH_TOKEN: "x", GITHUB_API_URL: "http://127.0.0.1:9" });
  const local = run();
  assert.equal(local.status, 0, local.stderr);
  assert.match(local.stderr, /WARN done: cannot read card #7/);
  const pr = await prRun(t, { body, state: "open", user: { login: "claude" } }, null);
  assert.equal(pr.status, 1);
  assert.match(pr.stderr, /done: cannot read card #7, HTTP 404/);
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
  // The skip ratchet (#1671) still counts the new marker until a commit says why.
  assert.match(run().stderr, /skip ratchet: this branch adds 1 more/);
  git("commit", "-q", "--allow-empty", "-m", "why\n\nSkip: no retry until the CDN fails");
  const green = run();
  assert.equal(green.status, 0, green.stderr);
  assert.match(green.stderr, /WARN debt marker: scripts\/x\.mjs/, "a PR touching a file with a marker is warned");
});

// AGENTS.md "Mức việc": a Markdown-only change needs no card; code, a spec or an agent rule file still does.
test("card gate skips light work only", (t) => {
  const { root, git, run } = fixture(t, { PR_BODY: "no card here" });
  writeFileSync(join(root, "notes.md"), "# Notes\n");
  git("add", ".");
  git("commit", "-qm", "notes");
  const light = run();
  assert.equal(light.status, 0, light.stderr);

  writeFileSync(join(root, "AGENTS.md"), "# Agents\n");
  git("add", ".");
  git("commit", "-qm", "agent rules");
  assert.match(run().stderr, /card: the PR description/);
});

test("light change: Markdown outside specs, design system, product truth and agent rules", async () => {
  const { isLightChange } = await import("../../scripts/docs/agents-rules.mjs");
  assert.equal(isLightChange(["docs/reference/partners.md", "src/site/README.md", ".github/ISSUE_TEMPLATE/task.md"]), true);
  for (const file of ["docs/designs/site/seo.md", "design-system/brand.md", "docs/hooks.md", "scripts/tooling/README.md", "tests/README.md", "docs/architecture.md", "src/site/about/post.md", ".Claude/agents/x.md", "PRODUCT.md", "AGENTS.md", ".claude/skills/a/SKILL.md", "src/site/style.css"]) {
    assert.equal(isLightChange(["notes.md", file]), false, file);
  }
  assert.equal(isLightChange([]), false);
});

// docs-system.md R4: a waiver stops covering a doc that is already 5 source commits behind at the merge base.
test("waiver cap: Spec: không đổi is refused for a doc 5 source commits behind", (t) => {
  const { root, git, run } = fixture(t);
  const touch = (n) => {
    writeFileSync(join(root, "src/site/detail.css"), `a { order: ${n} }\n`);
    git("commit", "-qam", `change ${n}\n\nSpec: không đổi - chỉ đổi thứ tự hiển thị`);
  };
  for (let n = 1; n <= 4; n += 1) touch(n);
  git("update-ref", "refs/remotes/origin/main", "HEAD");
  touch(5);
  const four = run();
  assert.equal(four.status, 0, four.stderr);

  git("update-ref", "refs/remotes/origin/main", "HEAD");
  touch(6);
  const five = run();
  assert.equal(five.status, 1);
  assert.match(five.stderr, /sync cap: docs\/designs\/site\/shell\.md is 5 source commits behind/);

  writeFileSync(join(root, "docs/designs/site/shell.md"), "---\nsource:\n  - src/site/**\n---\n\n# Shell\n\nOrder follows the list.\n");
  git("commit", "-qam", "update the spec");
  const updated = run();
  assert.equal(updated.status, 0, updated.stderr);
});

// docs-system.md R4: ownership reaches src/ and the site scripts, and a spec's tests: entries must exist.
test("gate rejects an unowned file outside src/site and a tests: entry that matches nothing", (t) => {
  const { root, git, run } = fixture(t);
  mkdirSync(join(root, "src/search"), { recursive: true });
  writeFileSync(join(root, "src/search/rank.mjs"), "export {};\n");
  writeFileSync(join(root, "docs/designs/site/search.md"), "---\ntests:\n  - tests/site/search.test.mjs\n---\n\n# Search\n");
  git("add", ".");
  git("commit", "-qm", "add search");
  const red = run();
  assert.equal(red.status, 1);
  assert.match(red.stderr, /ownership: 1 files .* not owned by any spec: src\/search\/rank\.mjs/);
  assert.match(red.stderr, /tests: docs\/designs\/site\/search\.md lists tests\/site\/search\.test\.mjs, which matches no tracked file/);
});

// docs-system.md R1, R4: docs/hooks.md, the architecture page and READMEs under scripts/ join the sync gate; other READMEs do not.
test("isSynced: hooks page, architecture page and scripts/ READMEs", async () => {
  const { isSynced } = await import("../../scripts/docs/design-docs.mjs");
  for (const file of ["docs/hooks.md", "docs/architecture.md", "scripts/tooling/README.md", "scripts/tooling/pc-ci/README.md", "scripts/cms/README.md"]) assert.equal(isSynced(file), true, file);
  for (const file of ["scripts/README.md", "tests/README.md", "src/site/README.md", "docs/index.md"]) assert.equal(isSynced(file), false, file);
});
