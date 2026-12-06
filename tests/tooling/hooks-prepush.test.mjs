// HK7 pre-push Git hook (docs/operations/hooks.md#HK7) and its installer: qa:docs, ESLint on changed lines and
// ponytail-review on the branch's own diff, blocking past 20 lines; missing or broken steps warn and pass.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { classify, prePush } from "../../scripts/tooling/hooks/pre-push.mjs";
import { installGitHooks, MARKER } from "../../scripts/tooling/hooks/install.mjs";

// Inside a Git hook GIT_DIR and GIT_INDEX_FILE point at the real repository: without this, git in a fixture writes there.
for (const name of Object.keys(process.env)) if (name.startsWith("GIT_")) delete process.env[name];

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
  const dir = mkdtempSync(join(tmpdir(), "tt-prepush-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const run = (...args) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", "-c", `core.hooksPath=${join(dir, "no-hooks")}`, ...args], { cwd: dir, encoding: "utf8" }).trim();
  const put = (file, text) => {
    mkdirSync(dirname(join(dir, file)), { recursive: true });
    writeFileSync(join(dir, file), text);
  };
  const commit = (file, text, msg = file) => {
    put(file, text);
    run("add", "-A");
    run("commit", "-q", "-m", msg);
    return run("rev-parse", "HEAD");
  };
  run("init", "-q", "-b", "main");
  writeFileSync(join(dir, ".gitignore"), ".tmp/\n.claude/\n");
  commit("README.md", "x\n");
  run("update-ref", "refs/remotes/origin/main", "main");
  put(".claude/skills/ponytail-review/SKILL.md", "---\nname: ponytail-review\n---\n");
  const tools = mkdtempSync(join(tmpdir(), "tt-prepush-tools-"));
  t.after(() => rmSync(tools, { recursive: true, force: true }));
  const fake = join(tools, "fake-claude.mjs");
  writeFileSync(fake, [
    'import { appendFileSync, readFileSync } from "node:fs";',
    'const prompt = process.argv[process.argv.indexOf("-p") + 1];',
    'const patch = /in the file (.+?);/.exec(prompt)[1];',
    'appendFileSync(process.env.FAKE_CALLS, readFileSync(patch, "utf8") + "\\n=====\\n");',
    'process.stdout.write(process.env.FAKE_REVIEW ?? "Lean already. Ship.");',
    'process.exit(Number(process.env.FAKE_EXIT ?? 0));',
  ].join("\n"));
  run("switch", "-q", "-c", "feature");
  const calls = join(tools, "calls.log");
  const env = (extra = {}) => ({ ...process.env, PREPUSH_CLAUDE: fake, FAKE_CALLS: calls, ...extra });
  const push = (local, remote, extra) => prePush({ cwd: dir, input: `refs/heads/feature ${local} refs/heads/feature ${remote}\n`, env: env(extra) });
  const called = () => (existsSync(calls) ? readFileSync(calls, "utf8") : "");
  return { dir, run, put, commit, push, called, env };
}
const ZERO = "0".repeat(40);

test("a first push reviews the branch from the merge-base; over 20 lines blocks, 20 passes", (t) => {
  const f = fixture(t);
  const head = f.commit("src/site/a.js", "export const a = 1;\n");
  const blocked = f.push(head, ZERO, { FAKE_REVIEW: "net: -21 lines possible." });
  assert.equal(blocked.code, 1);
  assert.match(blocked.out.join("\n"), /^Blocked HK7 pre-push: ponytail-review can cut more than 20 lines/m);
  assert.match(f.called(), /src\/site\/a\.js/);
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
  assert.deepEqual(prePush({ cwd: f.dir, input: `refs/heads/feature ${ZERO} refs/heads/feature ${head}\n`, env: f.env() }), { code: 0, out: [] }, "a deletion");
});

test("missing claude or skill, a failing or unreadable review warn and pass, and are logged for HK6", (t) => {
  const f = fixture(t);
  const head = f.commit("src/site/a.js", "a\n");
  const log = () => readFileSync(join(f.dir, ".tmp", "hooks", "ponytail-prepush.log"), "utf8").trim().split("\n").at(-1);
  const broken = f.push(head, ZERO, { FAKE_REVIEW: "no verdict here" });
  assert.equal(broken.code, 0);
  assert.match(broken.out.join("\n"), /Warning HK7 pre-push: ponytail-review did not finish/);
  assert.match(log(), /\tbroken\t/);
  assert.equal(f.push(head, ZERO, { FAKE_EXIT: "1" }).code, 0);
  const empty = join(f.dir, "empty-path");
  mkdirSync(empty);
  const noClaude = prePush({ cwd: f.dir, input: `refs/heads/feature ${head} refs/heads/feature ${ZERO}\n`, env: { ...process.env, PREPUSH_CLAUDE: "", PATH: empty, Path: empty } });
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
