// scripts/tooling/worktree-clean.mjs removes worktrees whose PR is merged. The cleanup must never delete work, so
// most cases here are "kept" cases. Each fixture is a throwaway repository with a local bare
// origin and a fake `gh` (injected, as in card.test.mjs).
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { cleanWorktrees, formatReport, main } from "../../scripts/tooling/worktree-clean.mjs";

// Inside a Git hook GIT_DIR and GIT_INDEX_FILE point at the real repository: without this, `git init` in a fixture
// rewrites its config (once left the real repository with core.bare=true).
for (const name of Object.keys(process.env)) if (name.startsWith("GIT_")) delete process.env[name];

const script = fileURLToPath(new URL("../../scripts/tooling/worktree-clean.mjs", import.meta.url));
const HOUR = 3600e3;

function fixture(t) {
  const base = realpathSync(mkdtempSync(join(tmpdir(), "tt-wtclean-")));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  const git = (cwd, ...args) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false", "-c", "core.autocrlf=false", ...args],
    { cwd, encoding: "utf8" }).trim();
  const origin = join(base, "origin.git");
  mkdirSync(origin);
  git(origin, "init", "-q", "--bare", "-b", "main");
  const root = join(base, "main");
  mkdirSync(root);
  git(root, "init", "-q", "-b", "main");
  git(root, "remote", "add", "origin", origin);
  writeFileSync(join(root, ".gitignore"), ".tmp/\n*.log\n");
  writeFileSync(join(root, "README.md"), "x\n");
  git(root, "add", "-A");
  git(root, "commit", "-q", "-m", "base");
  git(root, "push", "-q", "origin", "main");

  const worktree = (branch, { dir = join(base, `wt-${branch.replace(/\W/g, "-")}`) } = {}) => {
    git(root, "worktree", "add", "-q", "-b", branch, dir);
    writeFileSync(join(dir, `${branch.replace(/\W/g, "-")}.txt`), "work\n");
    git(dir, "add", "-A");
    git(dir, "commit", "-q", "-m", `work ${branch}`);
    return dir;
  };
  const head = (dir) => git(dir, "rev-parse", "HEAD");
  const branches = () => git(root, "branch", "--list").split(/\r?\n/).map((line) => line.replace(/^[*+]?\s+/, ""));
  const mergeBranch = (branch) => git(root, "merge", "--no-ff", "-q", "-m", `merge ${branch}`, branch);
  return { base, root, git, worktree, head, branches, mergeBranch };
}

// A fake `gh pr list --state all`: prs[branch] = { merged: [{ number, headRefOid }], open: [{ number }] }; every call is recorded.
function fakeGh(prs = {}) {
  const calls = [];
  const gh = (args) => {
    calls.push(args);
    assert.deepEqual(args.slice(0, 2), ["pr", "list"], "only `gh pr list` is allowed");
    assert.equal(args[args.indexOf("--state") + 1], "all");
    const found = prs[args[args.indexOf("--head") + 1]] ?? {};
    return JSON.stringify([...(found.merged ?? []).map((pr) => ({ ...pr, state: "MERGED" })), ...(found.open ?? []).map((pr) => ({ headRefOid: "", ...pr, state: "OPEN" }))]);
  };
  gh.calls = calls;
  return gh;
}
const merged = (box, dir, number = 7) => ({ merged: [{ number, headRefOid: box.head(dir) }] });
const clean = (box, gh, options = {}) => cleanWorktrees({ cwd: box.root, gh, now: Date.now() + HOUR, ...options });
const entry = (report, branch) => report.results.find((result) => result.branch === branch);
const listed = (box) => box.git(box.root, "worktree", "list", "--porcelain");

test("a clean worktree whose PR merged at the same head is removed with its branch; ignored files do not count", (t) => {
  const box = fixture(t);
  const dir = box.worktree("feat/done");
  writeFileSync(join(dir, "debug.log"), "ignored\n");
  box.mergeBranch("feat/done");
  const report = clean(box, fakeGh({ "feat/done": merged(box, dir) }));
  assert.equal(entry(report, "feat/done").action, "removed");
  assert.match(entry(report, "feat/done").reason, /PR #7 merged/);
  assert.ok(!existsSync(dir));
  assert.ok(!box.branches().includes("feat/done"));
  assert.ok(!listed(box).includes("feat/done"));
});

test("uncommitted or untracked files keep the worktree", (t) => {
  const box = fixture(t);
  const modified = box.worktree("feat/modified");
  const untracked = box.worktree("feat/untracked");
  box.mergeBranch("feat/modified");
  box.mergeBranch("feat/untracked");
  writeFileSync(join(modified, "feat-modified.txt"), "edited\n");
  writeFileSync(join(untracked, "notes.txt"), "keep me\n");
  const report = clean(box, fakeGh({ "feat/modified": merged(box, modified), "feat/untracked": merged(box, untracked) }));
  for (const [branch, dir] of [["feat/modified", modified], ["feat/untracked", untracked]]) {
    assert.equal(entry(report, branch).action, "kept");
    assert.match(entry(report, branch).reason, /uncommitted or untracked/);
    assert.ok(existsSync(dir));
  }
});

test("a commit after the merged head keeps the worktree", (t) => {
  const box = fixture(t);
  const dir = box.worktree("feat/more");
  box.mergeBranch("feat/more");
  const prs = { "feat/more": merged(box, dir) };
  writeFileSync(join(dir, "later.txt"), "after the merge\n");
  box.git(dir, "add", "-A");
  box.git(dir, "commit", "-q", "-m", "later");
  const report = clean(box, fakeGh(prs));
  assert.equal(entry(report, "feat/more").action, "kept");
  assert.match(entry(report, "feat/more").reason, /commits after the merged head/);
  assert.ok(existsSync(dir));
});

test("an open PR, or no merged PR, keeps the worktree", (t) => {
  const box = fixture(t);
  const reopened = box.worktree("feat/reopened");
  const nothing = box.worktree("feat/nothing");
  const report = clean(box, fakeGh({ "feat/reopened": { ...merged(box, reopened), open: [{ number: 9 }] } }));
  assert.match(entry(report, "feat/reopened").reason, /open PR/);
  assert.match(entry(report, "feat/nothing").reason, /no merged PR/);
  assert.ok(existsSync(reopened) && existsSync(nothing));
});

test("the current session's worktree is kept, also from a subfolder", (t) => {
  const box = fixture(t);
  const dir = box.worktree("feat/here");
  box.mergeBranch("feat/here");
  mkdirSync(join(dir, "sub"));
  const report = clean(box, fakeGh({ "feat/here": merged(box, dir) }), { cwd: join(dir, "sub") });
  assert.equal(entry(report, "feat/here").action, "kept");
  assert.match(entry(report, "feat/here").reason, /current session/);
  assert.ok(existsSync(dir));
});

test("locked, detached, recently used and .tmp worktrees are kept without asking GitHub", (t) => {
  const box = fixture(t);
  const locked = box.worktree("feat/locked");
  box.git(box.root, "worktree", "lock", locked);
  const detached = join(box.base, "wt-detached");
  box.git(box.root, "worktree", "add", "-q", "--detach", detached);
  const recent = box.worktree("feat/recent");
  const inTmp = box.worktree("feat/tmp", { dir: join(box.root, ".tmp", "wt-tmp") });
  for (const branch of ["feat/locked", "feat/recent", "feat/tmp"]) box.mergeBranch(branch);
  const gh = fakeGh();
  const report = clean(box, gh, { now: Date.now() });
  assert.deepEqual(gh.calls, []);
  assert.match(entry(report, "feat/locked").reason, /locked/);
  assert.match(report.results.find((result) => result.path.endsWith("wt-detached")).reason, /detached/);
  assert.match(entry(report, "feat/recent").reason, /last 30 minutes/);
  assert.match(entry(report, "feat/tmp").reason, /under \.tmp/);
  for (const dir of [locked, detached, recent, inTmp]) assert.ok(existsSync(dir), dir);
  assert.ok(existsSync(box.root), "the main checkout is never a candidate");
});

test(".tmp drafts move to the main checkout archive before the worktree goes", (t) => {
  const box = fixture(t);
  const dir = box.worktree("feat/drafts");
  box.mergeBranch("feat/drafts");
  mkdirSync(join(dir, ".tmp", "egm"), { recursive: true });
  writeFileSync(join(dir, ".tmp", "egm", "plan.md"), "draft\n");
  const empty = box.worktree("feat/empty");
  box.mergeBranch("feat/empty");
  mkdirSync(join(empty, ".tmp", "nothing"), { recursive: true });
  const report = clean(box, fakeGh({ "feat/drafts": merged(box, dir), "feat/empty": merged(box, empty, 8) }));
  assert.equal(entry(report, "feat/drafts").action, "removed");
  assert.equal(readFileSync(join(box.root, ".tmp", "worktree-archive", "feat", "drafts", "egm", "plan.md"), "utf8"), "draft\n");
  assert.ok(!existsSync(dir));
  assert.equal(entry(report, "feat/empty").action, "removed");
  assert.ok(!existsSync(join(box.root, ".tmp", "worktree-archive", "feat", "empty")), "an empty .tmp is not archived");
});

test("--dry-run changes nothing and lists why each worktree stays or goes", (t) => {
  const box = fixture(t);
  const gone = box.worktree("feat/gone");
  box.mergeBranch("feat/gone");
  mkdirSync(join(gone, ".tmp"), { recursive: true });
  writeFileSync(join(gone, ".tmp", "plan.md"), "draft\n");
  const open = box.worktree("feat/open");
  const report = clean(box, fakeGh({ "feat/gone": merged(box, gone) }), { dryRun: true });
  assert.equal(entry(report, "feat/gone").action, "would-remove");
  assert.equal(entry(report, "feat/open").action, "kept");
  assert.ok(existsSync(gone) && existsSync(open) && box.branches().includes("feat/gone"));
  assert.ok(!existsSync(join(box.root, ".tmp", "worktree-archive")));
  const lines = formatReport(report, { dryRun: true });
  assert.ok(lines.some((line) => /would remove.*feat\/gone/.test(line)));
  assert.ok(lines.some((line) => /kept.*feat\/open.*no merged PR/.test(line)));
});

test("a branch git refuses to delete (squash merge) stays, and the worktree still goes", (t) => {
  const box = fixture(t);
  const dir = box.worktree("feat/squashed");
  box.git(box.root, "merge", "--squash", "-q", "feat/squashed");
  box.git(box.root, "commit", "-q", "-m", "squashed");
  const report = clean(box, fakeGh({ "feat/squashed": merged(box, dir) }));
  assert.equal(entry(report, "feat/squashed").action, "removed");
  assert.match(entry(report, "feat/squashed").notes.join(" "), /branch kept/);
  assert.ok(!existsSync(dir));
  assert.ok(box.branches().includes("feat/squashed"));
});

test("a gh failure removes nothing, reports one line and exits 0", (t) => {
  const box = fixture(t);
  const dir = box.worktree("feat/offline");
  box.mergeBranch("feat/offline");
  const gh = () => { throw new Error("gh: HTTP 502"); };
  const report = clean(box, gh);
  assert.match(report.error, /gh/);
  assert.ok(existsSync(dir));
  const out = [];
  assert.equal(main([], { cwd: box.root, gh, now: Date.now() + HOUR, log: (line) => out.push(line) }), 0);
  assert.equal(out.length, 1);
});

test("the command exits 0 with one line when origin is unreachable, and never touches the repository config", (t) => {
  const box = fixture(t);
  const dir = box.worktree("feat/nonet");
  box.git(box.root, "remote", "set-url", "origin", join(box.base, "missing.git"));
  const run = spawnSync(process.execPath, [script, "--dry-run"], { cwd: box.root, encoding: "utf8" });
  assert.equal(run.status, 0, run.stderr);
  assert.equal(run.stdout.trim().split(/\r?\n/).length, 1);
  assert.ok(existsSync(dir));
  assert.equal(box.git(box.root, "config", "--get", "core.bare"), "false");
});

test("a real run prints at most 10 lines, removals first", () => {
  const results = [
    ...Array.from({ length: 12 }, (_, i) => ({ path: `/w/k${i}`, branch: `k${i}`, action: "kept", reason: "no merged PR for this branch", notes: [] })),
    { path: "/w/done", branch: "done", action: "removed", reason: "PR #1 merged", notes: [] },
  ];
  const lines = formatReport({ results }, { dryRun: false });
  assert.equal(lines.length, 10);
  assert.match(lines[0], /removed.*done/);
  assert.match(lines.at(-1), /\+4 more/);
  assert.equal(formatReport({ results }, { dryRun: true }).length, 13, "dry run lists everything");
});

test("the repository config of this checkout is not bare after the fixtures ran", () => {
  const repo = dirname(dirname(dirname(script)));
  assert.equal(execFileSync("git", ["-C", repo, "config", "--get", "core.bare"], { encoding: "utf8" }).trim(), "false");
});
