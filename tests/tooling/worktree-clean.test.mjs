// scripts/tooling/worktree-clean.mjs removes worktrees whose PR is merged. The cleanup must never delete work, so
// most cases here are "kept" cases. Each fixture is a throwaway repository with a local bare
// origin and a fake `gh` (injected, as in card.test.mjs).
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { cleanWorktrees, formatReport, main, pruneMergedBranches, runGit, sweepOrphans } from "../../scripts/tooling/worktree-clean.mjs";
import { createWorktree, folderName, parseArgs } from "../../scripts/tooling/worktree-new.mjs";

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
  const ignored = [".tmp/", "*.log", "*.pyc", "__pycache__/", "node_modules/", ".site-output/", ".admin-output/", "graphify-out/", ".tooling/",
    "playwright-report/", "test-results/", ".env.local", ".dev.vars", ".wrangler/"];
  writeFileSync(join(root, ".gitignore"), `${ignored.join("\n")}\n`);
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

// A fake `gh pr list --state all`: prs[branch] = { merged: [{ number, headRefOid, baseRefName }], open: [{ number }] }; every call
// is recorded, with the timeout the script passed.
function fakeGh(prs = {}) {
  const calls = [];
  const gh = (args, cwd, timeout) => {
    calls.push(args);
    gh.timeouts.push(timeout);
    assert.deepEqual(args.slice(0, 2), ["pr", "list"], "only `gh pr list` is allowed");
    assert.equal(args[args.indexOf("--state") + 1], "all");
    assert.match(args[args.indexOf("--json") + 1], /baseRefName/);
    const found = prs[args[args.indexOf("--head") + 1]] ?? {};
    return JSON.stringify([...(found.merged ?? []).map((pr) => ({ ...pr, state: "MERGED" })), ...(found.open ?? []).map((pr) => ({ headRefOid: "", ...pr, state: "OPEN" }))]);
  };
  gh.calls = calls;
  gh.timeouts = [];
  return gh;
}
const merged = (box, dir, number = 7, baseRefName = "main") => ({ merged: [{ number, headRefOid: box.head(dir), baseRefName }] });
const stamp = (path, atMs) => utimesSync(path, atMs / 1000, atMs / 1000);
const adminDir = (box, dir) => box.git(dir, "rev-parse", "--absolute-git-dir");
// Makes a fresh worktree look idle: its root folder and Git admin folder were last touched two hours ago.
function backdate(box, dir) {
  const admin = adminDir(box, dir);
  for (const path of [dir, admin, ...readdirSync(admin, { recursive: true }).map((name) => join(admin, name))]) stamp(path, Date.now() - 2 * HOUR);
}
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

test("the command exits 0 with one line when gh cannot answer, and never touches the repository config", (t) => {
  const box = fixture(t);
  const dir = box.worktree("feat/nonet");
  backdate(box, dir);
  // The real gh finds no GitHub remote in the fixture (origin is a local path), so it fails whatever the network is.
  const env = { ...process.env, GH_REPO: "", GH_PROMPT_DISABLED: "1" };
  const run = spawnSync(process.execPath, [script, "--dry-run"], { cwd: box.root, encoding: "utf8", env });
  assert.equal(run.status, 0, run.stderr);
  const lines = run.stdout.trim().split(/\r?\n/);
  assert.equal(lines.length, 1, run.stdout);
  assert.match(lines[0], /stopped \(gh/);
  assert.ok(existsSync(dir));
  assert.equal(box.git(box.root, "config", "--get", "core.bare"), "false");
});

test("ignored files: only regenerable ones let a worktree go", (t) => {
  const box = fixture(t);
  const cases = {
    "feat/env": [".env.local"],
    "feat/wrangler": [".wrangler/state/x"],
    "feat/vars": [".dev.vars"],
    "feat/results": ["test-results/shot.png"],
    "feat/mixed": ["node_modules/pkg/index.js", ".env.local"],
    "feat/regen": ["node_modules/pkg/index.js", "sub/node_modules/x.js", "debug.log", "__pycache__/m.pyc", "stray.pyc", ".site-output/index.html",
      ".admin-output/a.js", "graphify-out/g.json", ".tooling/t", "playwright-report/i.html", ".tmp/note.md"],
  };
  const dirs = {};
  const prs = {};
  for (const [branch, files] of Object.entries(cases)) {
    dirs[branch] = box.worktree(branch);
    box.mergeBranch(branch);
    for (const file of files) {
      mkdirSync(dirname(join(dirs[branch], file)), { recursive: true });
      writeFileSync(join(dirs[branch], file), "x\n");
    }
    prs[branch] = merged(box, dirs[branch]);
  }
  const report = clean(box, fakeGh(prs));
  const expectKept = { "feat/env": /has ignored files: .*\.env\.local/, "feat/wrangler": /has ignored files: .*\.wrangler\//, "feat/vars": /has ignored files: .*\.dev\.vars/,
    "feat/results": /has ignored files: .*test-results\// };
  for (const [branch, pattern] of Object.entries(expectKept)) {
    assert.equal(entry(report, branch).action, "kept", branch);
    assert.match(entry(report, branch).reason, pattern);
    assert.ok(existsSync(dirs[branch]), branch);
  }
  assert.match(entry(report, "feat/mixed").reason, /\.env\.local/);
  assert.doesNotMatch(entry(report, "feat/mixed").reason, /node_modules/, "regenerable entries are not listed");
  assert.ok(existsSync(join(dirs["feat/wrangler"], ".wrangler", "state", "x")));
  assert.equal(entry(report, "feat/regen").action, "removed", entry(report, "feat/regen").reason);
  assert.ok(!existsSync(dirs["feat/regen"]));
});

test("a PR merged into a branch other than main keeps the worktree", (t) => {
  const box = fixture(t);
  const dir = box.worktree("feat/stacked");
  box.mergeBranch("feat/stacked");
  const report = clean(box, fakeGh({ "feat/stacked": merged(box, dir, 7, "feat/base") }));
  assert.equal(entry(report, "feat/stacked").action, "kept");
  assert.match(entry(report, "feat/stacked").reason, /did not target main/);
  assert.ok(existsSync(dir));
});

test("recent activity in the root folder, in .tmp or in the Git admin folder keeps the worktree", (t) => {
  const box = fixture(t);
  const fresh = Date.now() + HOUR - 5 * 60e3; // five minutes before the `now` the cleanup is given
  const touch = {
    "feat/root": (dir) => stamp(dir, fresh),
    "feat/draft": (dir) => {
      mkdirSync(join(dir, ".tmp"));
      writeFileSync(join(dir, ".tmp", "plan.md"), "x");
      stamp(join(dir, ".tmp", "plan.md"), fresh);
    },
    "feat/admin": (dir) => {
      writeFileSync(join(adminDir(box, dir), "MERGE_MSG"), "x");
      stamp(join(adminDir(box, dir), "MERGE_MSG"), fresh);
    },
    "feat/idle": () => {},
  };
  const dirs = {};
  const prs = {};
  for (const branch of Object.keys(touch)) {
    dirs[branch] = box.worktree(branch);
    box.mergeBranch(branch);
    prs[branch] = merged(box, dirs[branch]);
    backdate(box, dirs[branch]);
    touch[branch](dirs[branch]);
  }
  const report = clean(box, fakeGh(prs));
  for (const branch of ["feat/root", "feat/draft", "feat/admin"]) {
    assert.equal(entry(report, branch).action, "kept", branch);
    assert.match(entry(report, branch).reason, /last 30 minutes/);
  }
  assert.equal(entry(report, "feat/idle").action, "removed");
});

test("the current session is recognised whatever the drive letter case or the slashes", { skip: process.platform !== "win32" }, (t) => {
  const box = fixture(t);
  const dir = box.worktree("feat/case");
  box.mergeBranch("feat/case");
  const gh = fakeGh({ "feat/case": merged(box, dir) });
  for (const spelled of [dir.toLowerCase(), dir.replace(/\\/g, "/")]) {
    const report = clean(box, gh, { cwd: spelled });
    assert.match(entry(report, "feat/case").reason, /current session/, spelled);
    assert.ok(existsSync(dir), spelled);
  }
});

test("CLAUDE_PROJECT_DIR marks the session's worktree even when the command runs elsewhere", (t) => {
  const box = fixture(t);
  const dir = box.worktree("feat/project");
  box.mergeBranch("feat/project");
  const saved = process.env.CLAUDE_PROJECT_DIR;
  t.after(() => { if (saved === undefined) delete process.env.CLAUDE_PROJECT_DIR; else process.env.CLAUDE_PROJECT_DIR = saved; });
  process.env.CLAUDE_PROJECT_DIR = dir;
  const report = clean(box, fakeGh({ "feat/project": merged(box, dir) }));
  assert.match(entry(report, "feat/project").reason, /current session/);
  assert.ok(existsSync(dir));
});

test("when git worktree remove fails the archived drafts move back and the worktree stays", (t) => {
  const box = fixture(t);
  const dir = box.worktree("feat/stuck");
  box.mergeBranch("feat/stuck");
  mkdirSync(join(dir, ".tmp", "egm"), { recursive: true });
  writeFileSync(join(dir, ".tmp", "egm", "plan.md"), "draft\n");
  const git = (cwd, args, timeout) => {
    if (args[0] === "worktree" && args[1] === "remove") throw new Error("fatal: simulated failure");
    return runGit(cwd, args, timeout);
  };
  const report = clean(box, fakeGh({ "feat/stuck": merged(box, dir) }), { git });
  assert.equal(entry(report, "feat/stuck").action, "kept");
  assert.match(entry(report, "feat/stuck").reason, /not removed: .*simulated failure/);
  assert.match(entry(report, "feat/stuck").notes.join(" "), /drafts moved back/);
  assert.equal(readFileSync(join(dir, ".tmp", "egm", "plan.md"), "utf8"), "draft\n");
  assert.ok(!existsSync(join(box.root, ".tmp", "worktree-archive", "feat", "stuck")));
});

test("a failing check on one worktree keeps it and the run goes on", (t) => {
  const box = fixture(t);
  const bad = box.worktree("feat/bad");
  const good = box.worktree("feat/good");
  box.mergeBranch("feat/bad");
  box.mergeBranch("feat/good");
  const git = (cwd, args, timeout) => {
    if (args.includes("status") && /wt-feat-bad$/.test(cwd)) throw new Error("fatal: index file corrupt");
    return runGit(cwd, args, timeout);
  };
  const report = clean(box, fakeGh({ "feat/bad": merged(box, bad), "feat/good": merged(box, good, 8) }), { git });
  assert.equal(entry(report, "feat/bad").action, "kept");
  assert.match(entry(report, "feat/bad").reason, /check failed: .*corrupt/);
  assert.ok(existsSync(bad));
  assert.equal(entry(report, "feat/good").action, "removed");
  assert.equal(report.error, "");
});

test("the remaining time budget is passed to git and gh as a timeout; a dry run uses the default", (t) => {
  const box = fixture(t);
  const dir = box.worktree("feat/timed");
  box.mergeBranch("feat/timed");
  const seen = [];
  const removeTimeouts = [];
  const git = (cwd, args, timeout) => {
    if (args.includes("status")) seen.push(timeout);
    if (args[1] === "remove") removeTimeouts.push(timeout);
    return runGit(cwd, args, timeout);
  };
  const gh = fakeGh({ "feat/timed": merged(box, dir) });
  clean(box, gh, { git, dryRun: true });
  assert.deepEqual([...gh.timeouts, ...seen], [15000, 15000]);
  gh.timeouts.length = 0;
  seen.length = 0;
  clean(box, gh, { git });
  for (const timeout of [...gh.timeouts, ...seen]) assert.ok(timeout > 0 && timeout <= 17000, String(timeout));
  assert.equal(gh.timeouts.length + seen.length, 2);
  assert.deepEqual(removeTimeouts, [0], "git worktree remove is never killed halfway");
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

test("merged local branches with no worktree are deleted; unmerged or checked-out ones stay", (t) => {
  const box = fixture(t);
  const done = box.worktree("feat/done");
  box.git(box.root, "worktree", "remove", done);
  box.mergeBranch("feat/done");
  box.git(box.root, "push", "-q", "origin", "main");
  box.worktree("feat/busy");
  box.mergeBranch("feat/busy");
  box.git(box.root, "push", "-q", "origin", "main");
  const wip = box.worktree("feat/wip");
  box.git(box.root, "worktree", "remove", wip);
  assert.deepEqual(pruneMergedBranches({ cwd: box.root, dryRun: true }), ["feat/done"]);
  assert.ok(box.branches().includes("feat/done"), "dry run deletes nothing");
  assert.deepEqual(pruneMergedBranches({ cwd: box.root }), ["feat/done"]);
  const left = box.branches();
  assert.ok(!left.includes("feat/done") && left.includes("feat/busy") && left.includes("feat/wip") && left.includes("main"));
});

test("leftover folders under .claude/worktrees go when only regenerable files remain and they are idle", (t) => {
  const box = fixture(t);
  const parent = join(box.root, ".claude", "worktrees");
  const leftover = join(parent, "old", "node_modules", "pkg");
  mkdirSync(leftover, { recursive: true });
  writeFileSync(join(leftover, "index.js"), "x\n");
  const notes = join(parent, "notes");
  mkdirSync(notes, { recursive: true });
  writeFileSync(join(notes, "draft.md"), "only copy\n");
  const fresh = join(parent, "fresh", "node_modules");
  mkdirSync(fresh, { recursive: true });
  const live = box.worktree("claude/live", { dir: join(parent, "live") });
  for (const dir of [join(parent, "old"), notes]) stamp(dir, Date.now() - 2 * HOUR);
  backdate(box, live);
  assert.deepEqual(sweepOrphans({ cwd: box.root, dryRun: true }), ["old"]);
  assert.deepEqual(sweepOrphans({ cwd: box.root }), ["old"]);
  assert.equal(existsSync(join(parent, "old")), false);
  for (const dir of [notes, fresh, live]) assert.ok(existsSync(dir), dir);
});

test("worktree:new makes the worktree under .claude/worktrees on a new branch and installs there", (t) => {
  const box = fixture(t);
  const installed = [];
  const path = createWorktree(["claude/new-thing", "--base", "main"], { cwd: box.root, install: (dir) => installed.push(dir) });
  assert.equal(path, join(box.root, ".claude", "worktrees", "new-thing"));
  assert.deepEqual(installed, [path]);
  assert.equal(box.git(path, "branch", "--show-current"), "claude/new-thing");
  assert.throws(() => createWorktree(["claude/new-thing", "--base", "main"], { cwd: box.root, install: () => {} }), /already exists/);
  assert.equal(folderName("claude/a b:c"), "a-b-c");
  assert.equal(parseArgs(["x", "--name", "y"]).name, "y");
  assert.throws(() => parseArgs([]), /usage/);
});
test("worktree-new starts from the current origin/main in a clone of another branch only", (t) => {
  const box = fixture(t);
  box.git(box.root, "push", "-q", "origin", "main:refs/heads/claude/other");
  const clone = join(box.base, "clone");
  box.git(box.base, "clone", "-q", "--single-branch", "-b", "claude/other", join(box.base, "origin.git"), clone);
  writeFileSync(join(box.root, "new.txt"), "x\n");
  box.git(box.root, "add", "-A");
  box.git(box.root, "commit", "-q", "-m", "later");
  box.git(box.root, "push", "-q", "origin", "main");
  const path = createWorktree(["claude/from-main"], { cwd: clone, install: () => {} });
  assert.equal(box.git(path, "rev-parse", "HEAD"), box.git(box.root, "rev-parse", "HEAD"));
});
