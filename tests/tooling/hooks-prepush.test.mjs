// HK7 pre-push Git hook (docs/operations/hooks.md#HK7) and its installer: qa:docs and ESLint on changed lines; a failing
// step blocks, a missing step warns and passes.
import { gitRepo } from "./git-fixture.mjs";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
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
