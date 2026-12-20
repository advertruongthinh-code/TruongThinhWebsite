// Runs scripts/tooling/cloud-setup.sh against temporary directories (HOME, CLOUD_SETUP_ROOT, global git config,
// APPDATA, XDG_*) with CLOUD_SETUP_OFFLINE=1 and checks what it leaves behind: user-level agent hooks that call the
// clone's scripts through $CLAUDE_PROJECT_DIR, a global pre-push hook, and the setup.mjs --cloud call when a clone
// exists. Recording stubs for npm, uv, curl, npx and claude sit first on PATH; every run asserts none was called.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join, resolve } from "node:path";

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

// Tools the script must never reach in a test: network installs and the Claude CLI.
const RECORDED = ["npm", "uv", "curl", "npx", "claude"];

const writeStub = (dir, name, body) => writeFileSync(join(dir, name), `#!/bin/sh\n${body}\n`, { mode: 0o755 });
const pathKey = (env) => Object.keys(env).find((k) => k.toUpperCase() === "PATH") ?? "PATH";
const prependPath = (env, dir) => ({ ...env, [pathKey(env)]: slash(dir) + delimiter + (env[pathKey(env)] ?? "") });

const sandbox = (t) => {
  const base = mkdtempSync(join(tmpdir(), "cloud-setup-"));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  const dir = (...parts) => {
    const path = join(base, ...parts);
    mkdirSync(path, { recursive: true });
    return slash(path);
  };
  const home = dir("home");
  const root = join(base, "root");
  dir("root", "home", "user");
  const calls = join(base, "stub-calls.log");
  const stubs = dir("stubs");
  for (const name of RECORDED) writeStub(stubs, name, `echo "${name} $*" >> "${slash(calls)}"\nexit 1`);
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith("XDG_")));
  // Inside a Git hook every inherited GIT_* variable points at the real repository: git init in a fixture would write there.
  for (const key of Object.keys(env)) if (key.startsWith("GIT_")) delete env[key];
  for (const key of ["CLAUDE_CONFIG_DIR", "CLAUDE_PROJECT_DIR"]) delete env[key];
  Object.assign(env, {
    HOME: home,
    USERPROFILE: home,
    APPDATA: dir("appdata", "roaming"),
    LOCALAPPDATA: dir("appdata", "local"),
    XDG_CONFIG_HOME: dir("xdg", "config"),
    XDG_DATA_HOME: dir("xdg", "data"),
    XDG_CACHE_HOME: dir("xdg", "cache"),
    XDG_STATE_HOME: dir("xdg", "state"),
    XDG_RUNTIME_DIR: dir("xdg", "runtime"),
    CLOUD_SETUP_ROOT: slash(root),
    CLOUD_SETUP_OFFLINE: "1",
    GIT_CONFIG_GLOBAL: slash(join(base, "gitconfig")),
    GIT_CONFIG_NOSYSTEM: "1",
  });
  return { base, home, root, calls, env: prependPath(env, stubs) };
};

const assertNoStubCalls = (box) => {
  assert.ok(!existsSync(box.calls), `stubbed tools were called:\n${existsSync(box.calls) ? readFileSync(box.calls, "utf8") : ""}`);
};
const spawnChecked = (box, args, options) => {
  const result = spawnSync(bash, args, { encoding: "utf8", ...options });
  assertNoStubCalls(box);
  return result;
};
const runSetup = (box, env = box.env) => spawnChecked(box, [slash(script)], { env });
const settingsOf = (box) => JSON.parse(readFileSync(join(box.home, ".claude", "settings.json"), "utf8"));
const commandOf = (box, event) => settingsOf(box).hooks[event][0].hooks[0].command;
const runHook = (box, command, env, input = "{}") => spawnChecked(box, ["-c", command], { env, input });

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

// The repository's hooks per event: matcher and the scripts/tooling file each entry runs.
const repoHooks = () => {
  const { hooks } = JSON.parse(readFileSync(".claude/settings.json", "utf8"));
  return Object.fromEntries(Object.entries(hooks).map(([event, entries]) => [event, entries.map((h) => ({
    matcher: h.matcher,
    files: h.hooks.map((x) => x.command.match(/scripts\/tooling\/([\w./-]+\.mjs)/)[1]),
  }))]));
};

test("writes user-level hooks for the same events, matchers and scripts as .claude/settings.json", (t) => {
  const box = sandbox(t);
  const result = runSetup(box);
  assert.equal(result.status, 0, result.stderr);
  const user = settingsOf(box).hooks;
  const repo = repoHooks();
  assert.deepEqual(Object.keys(user).sort(), Object.keys(repo).sort());
  for (const [event, entries] of Object.entries(repo)) {
    assert.deepEqual(user[event].map((h) => h.matcher), entries.map((h) => h.matcher), event);
    user[event].forEach((entry, i) => {
      assert.equal(entry.hooks.length, entries[i].files.length, event);
      entry.hooks.forEach((hook, j) => {
        assert.equal(hook.type, "command");
        assert.ok(hook.command.includes(`/scripts/tooling/${entries[i].files[j]}`), hook.command);
        assert.ok(hook.command.includes("CLAUDE_PROJECT_DIR"), hook.command);
      });
    });
  }
});

test("each user hook runs the clone's script and passes its block through", (t) => {
  const box = sandbox(t);
  assert.equal(runSetup(box).status, 0);
  for (const [event, [{ files: [file] }]] of Object.entries(repoHooks())) {
    const project = join(box.base, `project-${event}`);
    mkdirSync(join(project, "scripts", "tooling", "hooks"), { recursive: true });
    writeFileSync(join(project, "scripts", "tooling", file),
      'let s = ""; process.stdin.on("data", (d) => (s += d)).on("end", () => { process.stderr.write("blocked " + s); process.exit(2); });');
    const blocked = runHook(box, commandOf(box, event), { ...box.env, CLAUDE_PROJECT_DIR: slash(project) }, '{"tool_name":"Read"}');
    assert.equal(blocked.status, 2, event);
    assert.match(blocked.stderr, /blocked \{"tool_name":"Read"\}/, event);
  }
});

// A Projects cloud thread runs user hooks with CLAUDE_PROJECT_DIR empty (trial 2026-12-06): the hook then finds the
// clone from the working directory, so the guard still runs.
test("a user hook finds the clone from the working directory when CLAUDE_PROJECT_DIR is empty", (t) => {
  const box = sandbox(t);
  assert.equal(runSetup(box).status, 0);
  const clone = fakeClone(box, "site", { setup: false });
  writeFileSync(join(clone, "scripts", "tooling", "pre-tool-guard.mjs"), 'process.stderr.write("blocked"); process.exit(2);');
  mkdirSync(join(clone, "src"));
  for (const env of [box.env, { ...box.env, CLAUDE_PROJECT_DIR: "" }]) {
    const blocked = spawnChecked(box, ["-c", commandOf(box, "PreToolUse")], { env, input: "{}", cwd: join(clone, "src") });
    assert.equal(blocked.status, 2, blocked.stdout);
    assert.match(blocked.stderr, /blocked/);
  }
});

// The retest on the real cloud thread (2026-12-07) showed the hook's working directory is /home/user, outside the
// clone, so neither CLAUDE_PROJECT_DIR nor git finds it: the hook then looks for the clone under <root>/home/user.
test("a user hook outside any repository finds the clone under /home/user", (t) => {
  const box = sandbox(t);
  const clone = fakeClone(box, "site", { setup: false });
  writeFileSync(join(clone, "scripts", "tooling", "pre-tool-guard.mjs"), 'process.stderr.write("blocked"); process.exit(2);');
  assert.equal(runSetup(box).status, 0);
  const outside = join(box.base, "outside");
  mkdirSync(outside);
  const blocked = spawnChecked(box, ["-c", commandOf(box, "PreToolUse")], { env: { ...box.env, CLAUDE_PROJECT_DIR: "" }, input: "{}", cwd: outside });
  assert.equal(blocked.status, 2, blocked.stdout);
  assert.match(blocked.stderr, /blocked/);
});

// The hooks under scripts/tooling/hooks/ are found the same way (PR #1253 review).
test("a user hook outside any repository finds a hooks/ script of the clone under /home/user", (t) => {
  const box = sandbox(t);
  const clone = fakeClone(box, "site", { setup: false });
  mkdirSync(join(clone, "scripts", "tooling", "hooks"));
  writeFileSync(join(clone, "scripts", "tooling", "hooks", "skill-announce.mjs"), 'process.stderr.write("started"); process.exit(2);');
  assert.equal(runSetup(box).status, 0);
  const outside = join(box.base, "outside");
  mkdirSync(outside);
  const ran = spawnChecked(box, ["-c", commandOf(box, "UserPromptExpansion")], { env: { ...box.env, CLAUDE_PROJECT_DIR: "" }, input: "{}", cwd: outside });
  assert.equal(ran.status, 2, ran.stdout);
  assert.match(ran.stderr, /started/);
});

// A cloud session whose project is the clone also runs .claude/settings.json hooks: the user copy then skips, except
// pre-tool-guard, so each hook runs once and the guard never depends on the project copy.
test("a user hook skips when the project's .claude/settings.json runs the same script", (t) => {
  const box = sandbox(t);
  assert.equal(runSetup(box).status, 0);
  const project = join(box.base, "project");
  mkdirSync(join(project, "scripts", "tooling", "hooks"), { recursive: true });
  mkdirSync(join(project, ".claude"));
  writeFileSync(join(project, ".claude", "settings.json"), readFileSync(".claude/settings.json"));
  const ran = 'process.stderr.write("ran"); process.exit(2);';
  writeFileSync(join(project, "scripts", "tooling", "hooks", "skill-announce.mjs"), ran);
  writeFileSync(join(project, "scripts", "tooling", "pre-tool-guard.mjs"), ran);
  const env = { ...box.env, CLAUDE_PROJECT_DIR: slash(project) };
  const start = runHook(box, commandOf(box, "UserPromptExpansion"), env);
  assert.equal(start.status, 0, start.stderr);
  assert.equal(start.stdout + start.stderr, "");
  const guard = runHook(box, commandOf(box, "PreToolUse"), env);
  assert.equal(guard.status, 2);
  assert.match(guard.stderr, /ran/);
});

test("a user hook whose script is missing lets the call through and tells the session on stdout", (t) => {
  const box = sandbox(t);
  assert.equal(runSetup(box).status, 0);
  const empty = join(box.base, "empty");
  mkdirSync(empty);
  const env = { ...box.env, CLAUDE_PROJECT_DIR: slash(empty) };

  const pre = runHook(box, commandOf(box, "PreToolUse"), env);
  assert.equal(pre.status, 0);
  const preOut = JSON.parse(pre.stdout);
  assert.match(preOut.systemMessage, /pre-tool-guard\.mjs/);
  assert.equal(preOut.hookSpecificOutput.hookEventName, "PreToolUse");
  assert.match(preOut.hookSpecificOutput.additionalContext, /pre-tool-guard\.mjs/);
});

// The owner pastes the whole file into the environment Setup script field, which refuses more than 100 lines,
// lines over 200 bytes, carriage returns and other control characters except tab.
test("fits the Setup script field: at most 100 lines of 200 bytes, no control characters", () => {
  const lines = readFileSync(script, "utf8").replace(/\n$/, "").split("\n");
  assert.ok(lines.length <= 100, `${lines.length} lines`);
  lines.forEach((line, i) => {
    assert.ok(Buffer.byteLength(line) <= 200, `line ${i + 1}: ${Buffer.byteLength(line)} bytes`);
    const control = [...line].find((c) => c !== "\t" && (c < " " || c === "\x7f"));
    assert.equal(control, undefined, `line ${i + 1}`);
  });
});

test("refuses outside a cloud VM: without CLOUD_SETUP_ROOT it acts only on Linux as root", (t) => {
  for (const [uname, uid] of [["Darwin", "0"], ["Linux", "1000"]]) {
    const box = sandbox(t);
    const fakes = join(box.base, "fakes");
    mkdirSync(fakes);
    writeStub(fakes, "uname", `echo ${uname}`);
    writeStub(fakes, "id", `echo ${uid}`);
    const env = prependPath(box.env, fakes);
    delete env.CLOUD_SETUP_ROOT;
    const result = runSetup(box, env);
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /outside a cloud VM/, `${uname} ${uid}`);
    assert.ok(!existsSync(join(box.home, ".claude")), `${uname} ${uid}: ~/.claude was created`);
    assert.ok(!existsSync(box.env.GIT_CONFIG_GLOBAL), `${uname} ${uid}: the global git config was written`);
  }
});

test("sets the global core.hooksPath to a pre-push hook that runs the repository's pre-push.mjs", (t) => {
  const box = sandbox(t);
  assert.equal(runSetup(box).status, 0);
  const hooksPath = execFileSync("git", ["config", "--global", "core.hooksPath"], { env: box.env, encoding: "utf8" }).trim();
  const prePush = join(hooksPath, "pre-push");
  assert.ok(existsSync(prePush), prePush);

  const repo = fakeClone(box, "site", { setup: false });
  const noHook = spawnChecked(box, [slash(prePush), "origin", "url"], { cwd: repo, env: box.env, input: "" });
  assert.equal(noHook.status, 0, "a repository without pre-push.mjs is not blocked");

  mkdirSync(join(repo, "scripts", "tooling", "hooks"), { recursive: true });
  writeFileSync(join(repo, "scripts", "tooling", "hooks", "pre-push.mjs"),
    'let s = ""; process.stdin.on("data", (d) => (s += d)).on("end", () => { process.stderr.write(process.argv.slice(2).join(" ") + "|" + s); process.exit(1); });');
  const blocked = spawnChecked(box, [slash(prePush), "origin", "url"], { cwd: repo, env: box.env, input: "refs/heads/a 1 refs/heads/a 0\n" });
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
  const otherStop = { hooks: [{ type: "command", command: "echo other-stop" }] };
  // An older cloud-setup wrote a Stop hook of the clone; a rerun drops it and keeps the user's own.
  const oldStop = { hooks: [{ type: "command", command: "node scripts/tooling/stop-gate.mjs" }] };
  const oldPrompt = { hooks: [{ type: "command", command: "node scripts/tooling/hooks/prompt.mjs" }] };
  writeFileSync(join(box.home, ".claude", "settings.json"), JSON.stringify({ model: "opus",
    hooks: { PreToolUse: [other], Stop: [otherStop, oldStop], UserPromptSubmit: [oldPrompt] } }));
  assert.equal(runSetup(box).status, 0);
  assert.equal(runSetup(box).status, 0);
  const settings = settingsOf(box);
  const repo = repoHooks();
  assert.equal(settings.model, "opus");
  assert.deepEqual(settings.hooks.PreToolUse.map((h) => h.matcher), ["Write", ...repo.PreToolUse.map((h) => h.matcher)]);
  // The repository's own Stop hook (hooks/handoff.mjs, #1668) follows the user's.
  assert.deepEqual(settings.hooks.Stop.slice(0, 1), [otherStop]);
  assert.equal(settings.hooks.Stop.length, 1 + repo.Stop.length);
  assert.ok(!JSON.stringify(settings.hooks.Stop).includes("stop-gate"), "the old clone Stop hook is dropped");
  assert.equal(settings.hooks.UserPromptSubmit, undefined);
});
