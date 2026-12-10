// HK7 pre-push Git hook (docs/operations/hooks.md#HK7) and its installer: qa:docs, ESLint on changed lines and
// ponytail-review on the branch's own diff, blocking past 20 lines; missing or broken steps warn and pass.
import { gitRepo } from "./git-fixture.mjs";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { classify, prePush } from "../../scripts/tooling/hooks/pre-push.mjs";
import { installGitHooks, MARKER } from "../../scripts/tooling/hooks/install.mjs";

test("the verdict: over 20 lines blocks, 20 passes, Ship passes, anything else is broken", () => {
  assert.equal(classify("**net: -21 lines possible.**", 0).result, "block");
  assert.equal(classify("net: -20 lines possible.", 0).result, "pass");
  assert.equal(classify("Lean already. Ship.", 0).result, "pass");
  assert.equal(classify("Verdict: Ship.\nSkill: ponytail-review - review", 0).result, "pass", "a Skill: line may follow the verdict");
  assert.equal(classify("`Looks good. Ship.`", 0).result, "pass");
  assert.equal(classify("I could not decide.", 0).result, "broken");
  assert.equal(classify("Lean already. Ship.", 1).result, "broken");
});

// A repository on a feature branch, with the ponytail-review skill and a fake claude that records its prompt.
function fixture(t) {
  const { dir, run, put, commit } = gitRepo(t, "tt-prepush-");
  commit(".gitignore", ".tmp/\n.claude/\n");
  run("update-ref", "refs/remotes/origin/main", "main");
  put(".claude/skills/ponytail-review/SKILL.md", "---\nname: ponytail-review\n---\n");
  const tools = mkdtempSync(join(tmpdir(), "tt-prepush-tools-"));
  t.after(() => rmSync(tools, { recursive: true, force: true }));
  const fake = join(tools, "fake-claude.mjs");
  writeFileSync(fake, [
    'import { appendFileSync, readFileSync } from "node:fs";',
    // The prompt comes on stdin: a multi-line argument does not survive a Windows shell (pre-commit review).
    'const prompt = readFileSync(0, "utf8");',
    'const patch = /in the file (.+?);/.exec(prompt)[1];',
    'appendFileSync(process.env.FAKE_CALLS, process.argv.slice(2).join(" ") + "\\nPATCH " + patch + "\\n" + readFileSync(patch, "utf8") + "\\n=====\\n");',
    'process.stdout.write(process.env.FAKE_REVIEW ?? "Lean already. Ship.");',
    'process.exit(Number(process.env.FAKE_EXIT ?? 0));',
  ].join("\n"));
  run("switch", "-q", "-c", "feature");
  const calls = join(tools, "calls.log");
  const env = (extra = {}) => ({ ...process.env, FAKE_CALLS: calls, ...extra });
  // The stand-in reaches prePush only as a parameter, never through the environment (security round 2, N2).
  const push = (local, remote, extra) => prePush({ cwd: dir, input: `refs/heads/feature ${local} refs/heads/feature ${remote}\n`, env: env(extra), claude: fake });
  const called = () => (existsSync(calls) ? readFileSync(calls, "utf8") : "");
  return { dir, run, put, commit, push, called, env, fake };
}
const ZERO = "0".repeat(40);

test("a first push reviews the branch from the merge-base; over 20 lines blocks, 20 passes", (t) => {
  const f = fixture(t);
  const head = f.commit("src/site/a.js", "export const a = 1;\n");
  const blocked = f.push(head, ZERO, { FAKE_REVIEW: "net: -21 lines possible." });
  assert.equal(blocked.code, 1);
  assert.match(blocked.out.join("\n"), /^Blocked HK7 pre-push: ponytail-review can cut more than 20 lines/m);
  assert.match(f.called(), /src\/site\/a\.js/);
  // The nested review keeps its limits: read-only tools, no MCP, no .env, no permission prompts.
  assert.match(f.called(), /--tools Read,Grep,Glob,Skill --disallowedTools mcp__\* Read\(\*\*\/\.env\*\) --permission-mode dontAsk --strict-mcp-config/);
  assert.equal(f.push(head, ZERO, { FAKE_REVIEW: "net: -20 lines possible." }).code, 0);
  // Steps missing in this repository (no qa:docs script, no lint-changed.mjs) warn and pass.
  assert.match(blocked.out.join("\n"), /Warning HK7 pre-push: a step could not run: qa:docs/);
  assert.match(blocked.out.join("\n"), /Warning HK7 pre-push: a step could not run: ESLint/);
});

test("after merging main, main's code is not reviewed; a Markdown-only push calls no model", (t) => {
  const f = fixture(t);
  const pushed = f.commit("src/site/a.js", "a\n");
  f.run("switch", "-q", "main");
  f.commit("src/site/from-main.js", "m\n");
  f.run("update-ref", "refs/remotes/origin/main", "main");
  f.run("switch", "-q", "feature");
  f.run("merge", "-q", "--no-edit", "main");
  const head = f.commit("src/site/b.js", "b\n");
  assert.equal(f.push(head, pushed).code, 0);
  assert.match(f.called(), /src\/site\/b\.js/);
  assert.doesNotMatch(f.called(), /from-main/);
  const before = f.called();
  const docs = f.commit("docs/x.md", "text\n");
  assert.equal(f.push(docs, head).code, 0);
  assert.equal(f.called(), before, "no model call for Markdown");
  assert.deepEqual(prePush({ cwd: f.dir, input: `refs/heads/feature ${ZERO} refs/heads/feature ${head}\n`, env: f.env(), claude: f.fake }), { code: 0, out: [] }, "a deletion");
});

test("missing claude or skill and a failing or unreadable review warn and pass; all are logged for HK6", (t) => {
  const f = fixture(t);
  const head = f.commit("src/site/a.js", "a\n");
  const log = () => readFileSync(join(f.dir, ".tmp", "hooks", "ponytail-prepush.log"), "utf8").trim().split("\n").at(-1);
  const broken = f.push(head, ZERO, { FAKE_REVIEW: "no verdict here" });
  // A review that did not finish (quota, login, network) warns and lets the push through (plan_notes 7, code review round 2).
  assert.equal(broken.code, 0);
  assert.match(broken.out.join("\n"), /Warning HK7 pre-push: ponytail-review did not finish/);
  assert.match(log(), /\tbroken\t/);
  assert.equal(f.push(head, ZERO, { FAKE_EXIT: "1" }).code, 0);
  const empty = join(f.dir, "empty-path");
  mkdirSync(empty);
  const noClaude = prePush({ cwd: f.dir, input: `refs/heads/feature ${head} refs/heads/feature ${ZERO}\n`, env: { ...process.env, PATH: empty, Path: empty } });
  assert.equal(noClaude.code, 0);
  assert.match(noClaude.out.join("\n"), /claude command is not on PATH/);
  assert.match(log(), /\tmissing\t/);
  rmSync(join(f.dir, ".claude"), { recursive: true });
  assert.match(f.push(head, ZERO).out.join("\n"), /ponytail-review skill is not installed/);
});

test("the owner's waiver passes exactly the diff it names, also after a clean merge of main", (t) => {
  const f = fixture(t);
  const head = f.commit("src/site/a.js", "a\n");
  const blocked = f.push(head, ZERO, { FAKE_REVIEW: "net: -40 lines possible." });
  const id = /patch id (\w+)/.exec(blocked.out.join("\n"))[1];
  mkdirSync(join(f.dir, ".tmp", "hooks"), { recursive: true });
  writeFileSync(join(f.dir, ".tmp", "hooks", "ponytail-waiver"), `Ponytail: owner bỏ qua - https://github.com/o/r/issues/1#issuecomment-2 - ${id}\n`);
  const calls = f.called();
  const waived = f.push(head, ZERO, { FAKE_REVIEW: "net: -40 lines possible." });
  assert.equal(waived.code, 0);
  assert.match(waived.out.join("\n"), /owner waived/);
  assert.equal(f.called(), calls, "no review for a waived diff");
  f.run("switch", "-q", "main");
  f.commit("docs/main.md", "m\n");
  f.run("update-ref", "refs/remotes/origin/main", "main");
  f.run("switch", "-q", "feature");
  f.run("merge", "-q", "--no-edit", "main");
  assert.equal(f.push(f.run("rev-parse", "HEAD"), ZERO, { FAKE_REVIEW: "net: -40 lines possible." }).code, 0, "same diff after the merge");
  const changed = f.commit("src/site/a.js", "a changed\n");
  assert.equal(f.push(changed, ZERO, { FAKE_REVIEW: "net: -40 lines possible." }).code, 1, "a changed diff needs a new waiver");
});

test("the installer writes the pre-push hook, removes the old ponytail pre-commit, keeps other hooks, refuses an unmanaged one", (t) => {
  const f = fixture(t);
  const hooks = join(f.dir, ".git", "hooks");
  mkdirSync(hooks, { recursive: true });
  writeFileSync(join(hooks, "pre-commit"), "#!/bin/sh\nexec pwsh -File x/ponytail-git-hooks.ps1 -Action run -Hook pre-commit\n");
  writeFileSync(join(hooks, "pre-push"), "#!/bin/sh\nexec pwsh -File x/ponytail-git-hooks.ps1 -Action run -Hook pre-push\n");
  writeFileSync(join(hooks, "post-commit"), "#!/bin/sh\n# graphify\n");
  const lines = installGitHooks(f.dir);
  assert.ok(lines.some((l) => /pre-push hook/.test(l)));
  assert.match(readFileSync(join(hooks, "pre-push"), "utf8"), new RegExp(MARKER.replace(/[./]/g, "\\$&")));
  assert.equal(existsSync(join(hooks, "pre-commit")), false);
  assert.equal(readFileSync(join(hooks, "post-commit"), "utf8"), "#!/bin/sh\n# graphify\n");
  assert.deepEqual(installGitHooks(f.dir), [], "a second run changes nothing");
  writeFileSync(join(hooks, "pre-push"), "#!/bin/sh\necho mine\n");
  assert.throws(() => installGitHooks(f.dir), /unmanaged/);
  f.run("config", "core.hooksPath", join(f.dir, "elsewhere"));
  assert.match(installGitHooks(f.dir)[0], /^SKIP/);
});

test("the installed hook runs the branch's pre-push.mjs and passes with a warning on a branch without it", (t) => {
  if (process.platform === "win32" && spawnSync("sh", ["-c", "exit 0"]).status !== 0) return t.skip("no sh");
  const f = fixture(t);
  installGitHooks(f.dir);
  const hook = join(f.dir, ".git", "hooks", "pre-push");
  const missing = spawnSync("sh", [hook, "origin", "url"], { cwd: f.dir, input: "", encoding: "utf8" });
  assert.equal(missing.status, 0);
  assert.match(missing.stderr, /not in this branch yet/);
  f.put("scripts/tooling/hooks/pre-push.mjs", 'process.stderr.write("ran " + process.argv.slice(2).join(" ")); process.exit(1);');
  const ran = spawnSync("sh", [hook, "origin", "url"], { cwd: f.dir, input: "", encoding: "utf8" });
  assert.equal(ran.status, 1);
  assert.match(ran.stderr, /ran origin url/);
});

// Review of PR #1253 (2026-12-07): the stand-in claude only under node --test, the patch inside the pushing worktree
// (code review M4), the base from the remote's main (security M2).
test("a stand-in named in the environment is ignored, also under node --test", (t) => {
  const f = fixture(t);
  const head = f.commit("src/site/a.js", "a\n");
  const empty = join(f.dir, "empty-path");
  mkdirSync(empty);
  const result = prePush({ cwd: f.dir, input: `refs/heads/feature ${head} refs/heads/feature ${ZERO}\n`,
    env: { ...f.env({ FAKE_REVIEW: "net: -40 lines possible." }), PREPUSH_CLAUDE: f.fake, PATH: empty, Path: empty } });
  assert.equal(result.code, 0);
  assert.match(result.out.join("\n"), /claude command is not on PATH/);
  assert.equal(f.called(), "", "the stand-in did not run");
});

test("a push from a worktree writes the diff inside that worktree, where the nested review can read it", (t) => {
  const f = fixture(t);
  const wt = join(mkdtempSync(join(tmpdir(), "tt-prepush-wt-")), "wt");
  t.after(() => rmSync(dirname(wt), { recursive: true, force: true }));
  f.run("worktree", "add", "-q", "-b", "feature2", wt);
  mkdirSync(join(wt, "src", "site"), { recursive: true });
  writeFileSync(join(wt, "src", "site", "w.js"), "w\n");
  const git = (/** @type {string[]} */ ...args) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", "-c", `core.hooksPath=${join(wt, "no-hooks")}`, ...args], { cwd: wt, encoding: "utf8" }).trim();
  git("add", "-A");
  git("commit", "-q", "-m", "w");
  const head = git("rev-parse", "HEAD");
  assert.equal(prePush({ cwd: wt, input: `refs/heads/feature2 ${head} refs/heads/feature2 ${ZERO}\n`, env: f.env(), claude: f.fake }).code, 0);
  const patch = /^PATCH (.+)$/m.exec(f.called())?.[1] ?? "";
  assert.ok(patch.replace(/\\/g, "/").toLowerCase().startsWith(wt.replace(/\\/g, "/").toLowerCase()), patch);
});

test("the review base is the remote's main, even when the local origin/main is stale", (t) => {
  const f = fixture(t);
  const remote = join(mkdtempSync(join(tmpdir(), "tt-prepush-remote-")), "remote.git");
  t.after(() => rmSync(dirname(remote), { recursive: true, force: true }));
  execFileSync("git", ["init", "-q", "--bare", remote]);
  f.run("remote", "add", "origin", remote);
  f.run("push", "-q", "origin", "main");
  const stale = f.run("rev-parse", "main");
  f.run("switch", "-q", "main");
  f.commit("src/site/from-main.js", "m\n");
  f.run("push", "-q", "origin", "main");
  f.run("update-ref", "refs/remotes/origin/main", stale);
  f.run("switch", "-q", "feature");
  f.run("merge", "-q", "--no-edit", "main");
  const head = f.commit("src/site/b.js", "b\n");
  assert.equal(f.push(head, ZERO).code, 0);
  assert.match(f.called(), /src\/site\/b\.js/);
  assert.doesNotMatch(f.called(), /from-main/);
});

// Without a ruleset (design ops#63, "Bảo vệ main" 5): any push whose remote ref is main is refused before anything else,
// also a deletion, a local ref outside refs/heads/ and a folder git cannot read (the hook fails open on a throw).
test("a push to main is refused with the HK3 message, whatever the local side", (t) => {
  const f = fixture(t);
  const head = f.commit("src/site/a.js", "a\n");
  // A local ref with spaces (HEAD@{1 day ago}) shifts the fields from the left, never from the right (tier 3 review).
  for (const line of [`refs/heads/feature ${head} refs/heads/main ${ZERO}`, `(delete) ${ZERO} refs/heads/main ${head}`, `HEAD~1 ${head} refs/heads/main ${head}`,
    `HEAD@{1 day ago} ${head} refs/heads/main ${head}`]) {
    const result = prePush({ cwd: f.dir, input: `refs/heads/feature ${head} refs/heads/feature ${ZERO}\n${line}\n`, env: f.env(), claude: f.fake });
    assert.equal(result.code, 1, line);
    assert.match(result.out.join("\n"), /^Blocked HK3 merge: pushing main skips the PR and the owner gate/m);
  }
  assert.equal(f.called(), "", "no review runs for a refused push");
  const outside = mkdtempSync(join(tmpdir(), "tt-prepush-nogit-"));
  t.after(() => rmSync(outside, { recursive: true, force: true }));
  assert.equal(prePush({ cwd: outside, input: `refs/heads/x ${head} refs/heads/main ${ZERO}\n` }).code, 1, "refused before git is read");
  assert.equal(f.push(head, ZERO).code, 0, "a feature branch still pushes");
});

test("git push of main into a scratch remote is refused by the hook", (t) => {
  if (process.platform === "win32" && spawnSync("sh", ["-c", "exit 0"]).status !== 0) return t.skip("no sh");
  const f = fixture(t);
  const scratch = mkdtempSync(join(tmpdir(), "tt-prepush-main-"));
  t.after(() => rmSync(scratch, { recursive: true, force: true }));
  const remote = join(scratch, "remote.git");
  execFileSync("git", ["init", "-q", "--bare", remote], { cwd: scratch });
  const hooks = join(scratch, "hooks");
  mkdirSync(hooks);
  const script = fileURLToPath(new URL("../../scripts/tooling/hooks/pre-push.mjs", import.meta.url)).replace(/\\/g, "/");
  // Executable, or git on Linux skips the hook and the push goes through.
  writeFileSync(join(hooks, "pre-push"), `#!/bin/sh\nexec node "${script}" "$@"\n`, { mode: 0o755 });
  f.run("remote", "add", "origin", remote);
  const push = (...refspec) => spawnSync("git", ["-c", `core.hooksPath=${hooks}`, "push", "origin", ...refspec], { cwd: f.dir, encoding: "utf8", env: f.env() });
  const refused = push("main");
  assert.notEqual(refused.status, 0);
  assert.match(refused.stderr, /Blocked HK3 merge: pushing main/);
  assert.equal(execFileSync("git", ["ls-remote", remote], { encoding: "utf8" }).trim(), "", "nothing reached the remote");
});
