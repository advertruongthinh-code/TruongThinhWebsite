// Runs scripts/tooling/cloud-setup.sh against temporary directories (HOME, CLOUD_SETUP_ROOT, global git config)
// with CLOUD_SETUP_OFFLINE=1 and checks what it leaves behind: user-level agent hooks that call the clone's
// scripts through $CLAUDE_PROJECT_DIR, a global pre-push hook, and the setup.mjs --cloud call when a clone exists.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";

const script = resolve("scripts/tooling/cloud-setup.sh");
const slash = (p) => p.replace(/\\/g, "/");

// On Windows, plain "bash" may be WSL's; use the Git for Windows bash next to git.
const findBash = () => {
  if (process.platform !== "win32") return "bash";
  for (let dir = execFileSync("git", ["--exec-path"], { encoding: "utf8" }).trim(); dir !== dirname(dir); dir = dirname(dir)) {
    const candidate = join(dir, "bin", "bash.exe");
    if (existsSync(candidate)) return candidate;
  }
  throw new Error("Git Bash not found");
};
const bash = findBash();

const sandbox = (t) => {
  const base = mkdtempSync(join(tmpdir(), "cloud-setup-"));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  const home = join(base, "home");
  const root = join(base, "root");
  mkdirSync(home, { recursive: true });
  mkdirSync(join(root, "home", "user"), { recursive: true });
  const env = {
    ...process.env,
    HOME: slash(home),
    CLOUD_SETUP_ROOT: slash(root),
    CLOUD_SETUP_OFFLINE: "1",
    GIT_CONFIG_GLOBAL: slash(join(base, "gitconfig")),
    GIT_CONFIG_NOSYSTEM: "1",
  };
  delete env.CLAUDE_CONFIG_DIR;
  delete env.CLAUDE_PROJECT_DIR;
  return { base, home, root, env };
};

const runSetup = (box) => spawnSync(bash, [slash(script)], { env: box.env, encoding: "utf8" });
const settingsOf = (box) => JSON.parse(readFileSync(join(box.home, ".claude", "settings.json"), "utf8"));
const runHook = (command, env, input = "{}") => spawnSync(bash, ["-c", command], { env, input, encoding: "utf8" });

// A clone under <root>/home/user/<name> with an optional fake setup.mjs that records how it was called.
const fakeClone = (box, name, { setup = true } = {}) => {
  const clone = join(box.root, "home", "user", name);
  mkdirSync(join(clone, "scripts", "tooling"), { recursive: true });
  execFileSync("git", ["init", "-q", clone], { env: box.env });
  if (setup) {
    writeFileSync(join(clone, "scripts", "tooling", "setup.mjs"), [
      'import { writeFileSync } from "node:fs";',
      'writeFileSync(new URL("../../called.json", import.meta.url), JSON.stringify({ argv: process.argv.slice(2), cwd: process.cwd() }));',
    ].join("\n"));
  }
  return clone;
};

const repoGuardMatchers = () => JSON.parse(readFileSync(".claude/settings.json", "utf8")).hooks.PreToolUse
  .filter((h) => h.hooks.some((x) => x.command.includes("pre-tool-guard.mjs")))
  .map((h) => h.matcher);

test("writes user-level PreToolUse hooks with the repository's guard matchers, calling the clone's guard", (t) => {
  const box = sandbox(t);
  const result = runSetup(box);
  assert.equal(result.status, 0, result.stderr);
  const pre = settingsOf(box).hooks.PreToolUse;
  assert.deepEqual(pre.map((h) => h.matcher), repoGuardMatchers());
  for (const entry of pre) {
    for (const hook of entry.hooks) {
      assert.equal(hook.type, "command");
      assert.ok(hook.command.includes("$CLAUDE_PROJECT_DIR/scripts/tooling/pre-tool-guard.mjs"), hook.command);
    }
  }
});

test("the user hook runs the clone's guard and passes its block through", (t) => {
  const box = sandbox(t);
  assert.equal(runSetup(box).status, 0);
  const command = settingsOf(box).hooks.PreToolUse[0].hooks[0].command;
  const project = join(box.base, "project");
  mkdirSync(join(project, "scripts", "tooling"), { recursive: true });
  writeFileSync(join(project, "scripts", "tooling", "pre-tool-guard.mjs"),
    'let s = ""; process.stdin.on("data", (d) => (s += d)).on("end", () => { process.stderr.write("blocked " + s); process.exit(2); });');
  const blocked = runHook(command, { ...box.env, CLAUDE_PROJECT_DIR: slash(project) }, '{"tool_name":"Read"}');
  assert.equal(blocked.status, 2);
  assert.match(blocked.stderr, /blocked \{"tool_name":"Read"\}/);
});

test("the user hook lets the call through with a warning when the clone has no guard", (t) => {
  const box = sandbox(t);
  assert.equal(runSetup(box).status, 0);
  const command = settingsOf(box).hooks.PreToolUse[0].hooks[0].command;
  const empty = join(box.base, "empty");
  mkdirSync(empty);
  const passed = runHook(command, { ...box.env, CLAUDE_PROJECT_DIR: slash(empty) });
  assert.equal(passed.status, 0);
  assert.match(passed.stderr, /pre-tool-guard\.mjs/);
});

test("sets the global core.hooksPath to a pre-push hook that runs the repository's pre-push.mjs", (t) => {
  const box = sandbox(t);
  assert.equal(runSetup(box).status, 0);
  const hooksPath = execFileSync("git", ["config", "--global", "core.hooksPath"], { env: box.env, encoding: "utf8" }).trim();
  const prePush = join(hooksPath, "pre-push");
  assert.ok(existsSync(prePush), prePush);

  const repo = fakeClone(box, "site", { setup: false });
  const noHook = spawnSync(bash, [slash(prePush), "origin", "url"], { cwd: repo, env: box.env, input: "", encoding: "utf8" });
  assert.equal(noHook.status, 0, "a repository without pre-push.mjs is not blocked");

  mkdirSync(join(repo, "scripts", "tooling", "hooks"), { recursive: true });
  writeFileSync(join(repo, "scripts", "tooling", "hooks", "pre-push.mjs"),
    'let s = ""; process.stdin.on("data", (d) => (s += d)).on("end", () => { process.stderr.write(process.argv.slice(2).join(" ") + "|" + s); process.exit(1); });');
  const blocked = spawnSync(bash, [slash(prePush), "origin", "url"], { cwd: repo, env: box.env, input: "refs/heads/a 1 refs/heads/a 0\n", encoding: "utf8" });
  assert.notEqual(blocked.status, 0, "a failing pre-push.mjs blocks the push");
  assert.match(blocked.stderr, /origin url\|refs\/heads\/a 1 refs\/heads\/a 0/);
});

test("runs setup.mjs --cloud inside each clone found under home/user", (t) => {
  const box = sandbox(t);
  const clone = fakeClone(box, "TruongThinhWebsite");
  assert.equal(runSetup(box).status, 0);
  const called = JSON.parse(readFileSync(join(clone, "called.json"), "utf8"));
  assert.deepEqual(called.argv, ["--cloud"]);
  assert.equal(slash(called.cwd).toLowerCase(), slash(clone).toLowerCase());
});

test("exits 0 without a clone, and with a clone that has no setup.mjs", (t) => {
  const box = sandbox(t);
  assert.equal(runSetup(box).status, 0);
  fakeClone(box, "old-branch", { setup: false });
  assert.equal(runSetup(box).status, 0);
});

test("a second run keeps other settings and does not duplicate its hooks", (t) => {
  const box = sandbox(t);
  mkdirSync(join(box.home, ".claude"), { recursive: true });
  const other = { matcher: "Write", hooks: [{ type: "command", command: "echo other" }] };
  writeFileSync(join(box.home, ".claude", "settings.json"), JSON.stringify({ model: "opus", hooks: { PreToolUse: [other] } }));
  assert.equal(runSetup(box).status, 0);
  assert.equal(runSetup(box).status, 0);
  const settings = settingsOf(box);
  assert.equal(settings.model, "opus");
  assert.deepEqual(settings.hooks.PreToolUse.map((h) => h.matcher), ["Write", ...repoGuardMatchers()]);
});
