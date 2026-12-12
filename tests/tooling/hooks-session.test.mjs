// Guard helpers: the project root and git -C.
import { gitRepo as repo } from "./git-fixture.mjs";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { verdict } from "../../scripts/tooling/pre-tool-guard.mjs";

const temp = (t, prefix) => {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
};

test("the project root: CLAUDE_PROJECT_DIR, then the repository of the working folder, then the clone the hook sits in", async (t) => {
  const { projectRoot } = await import("../../scripts/tooling/pre-tool-guard.mjs");
  const { dir } = repo(t);
  const outside = temp(t, "tt-hooks-outside-");
  mkdirSync(join(dir, "src"));
  const before = process.env.CLAUDE_PROJECT_DIR;
  t.after(() => { if (before === undefined) delete process.env.CLAUDE_PROJECT_DIR; else process.env.CLAUDE_PROJECT_DIR = before; });
  process.env.CLAUDE_PROJECT_DIR = "";
  const same = (/** @type {string} */ a, /** @type {string} */ b) => assert.equal(a.replace(/\\/g, "/").toLowerCase(), b.replace(/\\/g, "/").toLowerCase());
  same(projectRoot({ cwd: join(dir, "src") }), dir);
  same(projectRoot({ cwd: outside }), process.cwd());
  process.env.CLAUDE_PROJECT_DIR = outside;
  same(projectRoot({ cwd: join(dir, "src") }), outside);
});

test("git -C reads the folder from the shell's working folder, not the repository root (pre-push review)", (t) => {
  const { dir } = repo(t);
  mkdirSync(join(dir, "x", "y"), { recursive: true });
  // From <repo>/x/y, `..` is <repo>/x, inside the repository on main; from the repository root it would be outside.
  const v = verdict({ tool_name: "Bash", cwd: join(dir, "x", "y"), tool_input: { command: "git -C .. push" } });
  assert.match(v ?? "", /^Blocked HK3/);
});
