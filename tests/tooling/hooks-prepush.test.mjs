// HK7 pre-push Git hook (docs/hooks.md#HK7) and its installer: qa:docs and ESLint on changed lines; a failing
// step blocks, a missing step warns and passes.
import { gitRepo } from "./git-fixture.mjs";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { prePush } from "../../scripts/tooling/hooks/pre-push.mjs";
import { installGitHooks, MARKER } from "../../scripts/tooling/hooks/install.mjs";

// A repository on a feature branch.
function fixture(t) {
  const { dir, run, put, commit } = gitRepo(t, "tt-prepush-");
  commit(".gitignore", ".tmp/\n.claude/\n");
  run("update-ref", "refs/remotes/origin/main", "main");
  run("switch", "-q", "-c", "feature");
  const push = (local, remote) => prePush({ cwd: dir, input: `refs/heads/feature ${local} refs/heads/feature ${remote}\n` });
  return { dir, run, put, commit, push };
}
const ZERO = "0".repeat(40);

test("steps missing in the branch warn and pass; a deletion runs nothing", (t) => {
  const f = fixture(t);
  const head = f.commit("src/site/a.js", "export const a = 1;\n");
  const result = f.push(head, ZERO);
  assert.equal(result.code, 0);
  assert.match(result.out.join("\n"), /Warning HK7 pre-push: a step could not run: qa:docs/);
  assert.match(result.out.join("\n"), /Warning HK7 pre-push: a step could not run: ESLint/);
  assert.deepEqual(prePush({ cwd: f.dir, input: `refs/heads/feature ${ZERO} refs/heads/feature ${head}\n` }), { code: 0, out: [] }, "a deletion");
});

test("a failing step blocks the push", (t) => {
  const f = fixture(t);
  f.put("package.json", JSON.stringify({ scripts: { "qa:docs": "node -e \"process.exit(3)\"" } }));
  mkdirSync(join(f.dir, "node_modules"));
  const head = f.commit("src/site/a.js", "a\n");
  const result = f.push(head, ZERO);
  assert.equal(result.code, 1);
  assert.match(result.out.join("\n"), /^Blocked HK7 pre-push: a pre-push step failed: qa:docs/m);
});

test("edited tests with no green run block the push", (t) => {
  const f = fixture(t);
  f.put("scripts/ci/suites.mjs", 'if (process.argv[2] === "--edited-check") { console.error("node tests/site/a.e2e.mjs"); process.exit(1); }');
  const head = f.commit("src/site/a.js", "a\n");
  const notInstalled = f.push(head, ZERO);
  assert.equal(notInstalled.code, 0, "a checkout without node_modules cannot run the tests");
  assert.match(notInstalled.out.join("\n"), /Warning HK7 pre-push: a step could not run: edited tests: node_modules is missing/);
  mkdirSync(join(f.dir, "node_modules"));
  const elsewhere = f.push(f.run("rev-parse", "main"), ZERO);
  assert.equal(elsewhere.code, 0, "the record is not about another branch");
  assert.match(elsewhere.out.join("\n"), /edited tests: the pushed commit is not checked out here/);
  const result = f.push(head, ZERO);
  assert.equal(result.code, 1);
  assert.match(result.out.join("\n"), /^Blocked HK7 pre-push: a pre-push step failed: edited tests[^]*a\.e2e\.mjs/m);
  // `git push origin HEAD` and HEAD@{1 day ago} name the local side otherwise; the same checks run.
  for (const local of ["HEAD", "HEAD@{1 day ago}"]) {
    assert.equal(prePush({ cwd: f.dir, input: `${local} ${head} refs/heads/feature ${ZERO}\n` }).code, 1, local);
  }
  assert.deepEqual(prePush({ cwd: f.dir, input: `refs/tags/v1 ${head} refs/tags/v1 ${ZERO}\n` }), { code: 0, out: [] }, "a tag");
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
// Without a ruleset (design #1351, "Bảo vệ main" 5): any push whose remote ref is main is refused before anything else,
// also a deletion, a local ref outside refs/heads/ and a folder git cannot read (the hook fails open on a throw).
test("a push to main is refused with the HK3 message, whatever the local side", (t) => {
  const f = fixture(t);
  const head = f.commit("src/site/a.js", "a\n");
  // A local ref with spaces (HEAD@{1 day ago}) shifts the fields from the left, never from the right (tier 3 review).
  for (const line of [`refs/heads/feature ${head} refs/heads/main ${ZERO}`, `(delete) ${ZERO} refs/heads/main ${head}`, `HEAD~1 ${head} refs/heads/main ${head}`,
    `HEAD@{1 day ago} ${head} refs/heads/main ${head}`]) {
    const result = prePush({ cwd: f.dir, input: `refs/heads/feature ${head} refs/heads/feature ${ZERO}\n${line}\n` });
    assert.equal(result.code, 1, line);
    assert.match(result.out.join("\n"), /^Blocked HK3 merge: pushing main skips the PR and merge-gate/m);
  }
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
  const push = (...refspec) => spawnSync("git", ["-c", `core.hooksPath=${hooks}`, "push", "origin", ...refspec], { cwd: f.dir, encoding: "utf8", env: Object.fromEntries(Object.entries(process["env"]).filter(([k]) => !k.startsWith("GIT_"))) });
  const refused = push("main");
  assert.notEqual(refused.status, 0);
  assert.match(refused.stderr, /Blocked HK3 merge: pushing main/);
  assert.equal(execFileSync("git", ["ls-remote", remote], { encoding: "utf8" }).trim(), "", "nothing reached the remote");
});
