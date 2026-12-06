// ESLint gate on changed lines (scripts/tooling/hooks/lint-changed.mjs, ci-test-suites R14): an error on a changed line
// blocks, an old error on another line does not, files no config block matches (.ts, .tsx) are skipped, a file name with a
// space is linted, and ESM files get no CommonJS globals.
// Drops inherited GIT_* variables: inside a Git hook they point at the real repository (tests/tooling/git-fixture.mjs).
import "./git-fixture.mjs";
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { changedLines, lintChanged } from "../../scripts/tooling/hooks/lint-changed.mjs";

const root = fileURLToPath(new URL("../..", import.meta.url));
// Inside the repo so the real config resolves @eslint/js and globals from the repo's node_modules.
mkdirSync(path.join(root, ".tmp"), { recursive: true });
const dir = mkdtempSync(path.join(root, ".tmp", "lint-changed-"));
after(() => rmSync(dir, { recursive: true, force: true }));

const git = (...args) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "commit.gpgsign=false", "-c", "core.autocrlf=false", ...args],
  { cwd: dir, encoding: "utf8" });
const write = (file, text) => {
  mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
  writeFileSync(path.join(dir, file), text);
};

git("init", "-q", "-b", "main");
write("eslint.config.mjs", `export { default } from ${JSON.stringify(pathToFileURL(path.join(root, "eslint.config.mjs")).href)};\n`);
write("scripts/old.mjs", "oldUndefined();\nexport const value = 1;\n");
write("scripts/gone.mjs", "goneUndefined();\n");
git("add", ".");
git("commit", "-q", "-m", "base");
git("switch", "-q", "-c", "feature");
write("scripts/old.mjs", "oldUndefined();\nexport const value = newUndefined;\n");
write("scripts/clean.mjs", "export const clean = 1;\n");
// git ends the +++ line with a TAB when the file name has a space.
write("scripts/with space.mjs", "spaceUndefined();\n");
// require, module and __dirname exist only in CommonJS: undefined in an ES module, defined in .cjs.
write("scripts/esm.mjs", "export const dir = __dirname;\n");
write("scripts/common.cjs", "module.exports = require(\"node:path\");\n");
write("src/admin/view.tsx", "const typed: number = 1;\nundefinedInTsx();\n");
write("src/admin/model.ts", "const typed: number = 1;\nundefinedInTs();\n");
rmSync(path.join(dir, "scripts/gone.mjs"));
git("add", "-A");
git("commit", "-q", "-m", "feature");

test("an error on a changed line blocks and an old error on another line does not", async () => {
  const { errors } = await lintChanged({ cwd: dir, base: "main" });
  const old = errors.filter((error) => error.file === "scripts/old.mjs");
  assert.deepEqual(old.map(({ line, ruleId }) => ({ line, ruleId })), [{ line: 2, ruleId: "no-undef" }]);
  assert.match(old[0].message, /newUndefined/);
});

test("a file whose name has a space is linted", async () => {
  const { files, errors } = await lintChanged({ cwd: dir, base: "main" });
  assert.ok(files.includes("scripts/with space.mjs"));
  assert.deepEqual(errors.filter((error) => error.file === "scripts/with space.mjs").map(({ line, ruleId }) => ({ line, ruleId })),
    [{ line: 1, ruleId: "no-undef" }]);
});

test("CommonJS globals are undefined in an ES module and defined in .cjs", async () => {
  const { errors } = await lintChanged({ cwd: dir, base: "main" });
  const esm = errors.filter((error) => error.file === "scripts/esm.mjs");
  assert.deepEqual(esm.map(({ line, ruleId }) => ({ line, ruleId })), [{ line: 1, ruleId: "no-undef" }]);
  assert.match(esm[0].message, /__dirname/);
  assert.deepEqual(errors.filter((error) => error.file === "scripts/common.cjs"), []);
});

test("ESLint skips .ts and .tsx and never lints a deleted file", async () => {
  const { files, errors } = await lintChanged({ cwd: dir, base: "main" });
  assert.deepEqual(files.sort(), ["scripts/clean.mjs", "scripts/common.cjs", "scripts/esm.mjs", "scripts/old.mjs", "scripts/with space.mjs"]);
  assert.equal(errors.some((error) => /\.tsx?$/.test(error.file) || error.file === "scripts/gone.mjs"), false);
});

test("changed lines come from -U0 hunk headers; a pure deletion adds no line", () => {
  const diff = [
    "diff --git a/a.mjs b/a.mjs",
    "--- a/a.mjs",
    "+++ b/a.mjs",
    "@@ -1 +1 @@",
    "-x",
    "+y",
    "@@ -5,2 +4,0 @@",
    "-gone",
    "-gone",
    "@@ -9,0 +9,3 @@",
    "+a",
    "+b",
    "+c",
    "diff --git a/new file.mjs b/new file.mjs",
    "--- /dev/null",
    // git ends the +++ line with a TAB when the file name has a space.
    "+++ b/new file.mjs\t",
    "@@ -0,0 +1,2 @@",
    "+1",
    "+2",
  ].join("\n");
  const lines = changedLines(diff);
  assert.deepEqual([...lines.get("a.mjs")], [1, 9, 10, 11]);
  assert.deepEqual([...lines.get("new file.mjs")], [1, 2]);
});
