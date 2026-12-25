// Type gate (scripts/ci/type-diff.mjs, ci-test-suites R14): tsc runs at the merge base and at HEAD with HEAD's configs;
// only errors HEAD adds (by file, code and message, not line) block. A config the base lacks still runs there, an old error
// in a renamed file is not new, and ignored files on disk are not part of HEAD.
// Drops inherited GIT_* variables: inside a Git hook they point at the real repository (tests/tooling/git-fixture.mjs).
import "./git-fixture.mjs";
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { newErrors, parseTsc, typeDiff } from "../../scripts/ci/type-diff.mjs";

test("tsc output parses into file, code and message, keeping continuation lines and dropping line numbers", () => {
  const output = [
    "a.js(3,7): error TS2322: Type 'string' is not assignable to type 'number'.",
    "b.mjs(1,1): error TS2345: Argument of type 'X' is not assignable to parameter of type 'Y'.",
    "  Property 'z' is missing in type 'X'.",
    "error TS5083: Cannot read file 'missing.json'.",
  ].join("\n");
  assert.deepEqual(parseTsc(output), [
    { file: "a.js", code: "TS2322", message: "Type 'string' is not assignable to type 'number'." },
    { file: "b.mjs", code: "TS2345", message: "Argument of type 'X' is not assignable to parameter of type 'Y'.\nProperty 'z' is missing in type 'X'." },
    { file: "", code: "TS5083", message: "Cannot read file 'missing.json'." },
  ]);
});

test("an old error that only moved lines is not new; one more copy of the same error is", () => {
  const old = parseTsc("a.js(3,7): error TS2322: Type 'string' is not assignable to type 'number'.");
  const moved = parseTsc("a.js(9,7): error TS2322: Type 'string' is not assignable to type 'number'.");
  assert.deepEqual(newErrors(old, moved), []);
  assert.deepEqual(newErrors(old, [...moved, ...moved]), moved);
});

test("an old error printed with its union members in another order is not new; a new code or file is", () => {
  const base = parseTsc([
    "a.js(3,7): error TS2345: Argument of type 'X' is not assignable to parameter of type '{ a?: undefined; b: string; } | { a: string; }'.",
    "a.js(5,1): error TS2322: Type 'string' is not assignable to type 'number'.",
  ].join("\n"));
  const reordered = parseTsc([
    "a.js(3,7): error TS2345: Argument of type 'X' is not assignable to parameter of type '{ a: string; } | { a?: undefined; b: string; }'.",
    "a.js(5,1): error TS2322: Type 'string' is not assignable to type 'number'.",
  ].join("\n"));
  assert.deepEqual(newErrors(base, reordered), []);
  const added = parseTsc("a.js(8,1): error TS2339: Property 'port' does not exist on type 'string'.\nb.js(3,7): error TS2345: Argument of type 'X' is not assignable.");
  assert.deepEqual(newErrors(base, [...reordered, ...added]), added);
  assert.deepEqual(newErrors(base, [...reordered, reordered[0]]), [reordered[0]], "one more copy is still new");
  // Accepted trade-off: fixing one error and adding another with the same file and code keeps the count, so it does not block.
  const swapped = parseTsc("a.js(3,7): error TS2345: Argument of type 'Y' is not assignable.\na.js(5,1): error TS2322: Type 'string' is not assignable to type 'number'.");
  assert.deepEqual(newErrors(base, swapped), []);
});

const root = fileURLToPath(new URL("../..", import.meta.url));
// Inside the repo so tsc in the temporary repository resolves from the repo's node_modules.
mkdirSync(path.join(root, ".tmp"), { recursive: true });
const dir = mkdtempSync(path.join(root, ".tmp", "type-diff-"));
after(() => rmSync(dir, { recursive: true, force: true }));

const git = (...args) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "commit.gpgsign=false", "-c", "core.autocrlf=false", ...args],
  { cwd: dir, encoding: "utf8" });
const write = (file, text) => {
  mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
  writeFileSync(path.join(dir, file), text);
};
const config = (include) => JSON.stringify({
  compilerOptions: { allowJs: true, checkJs: true, noEmit: true, strict: false, target: "esnext", module: "esnext", moduleResolution: "bundler", types: [] },
  include,
  exclude: [".tmp"],
});

// The base has code with one old error and no tsc config at all (as main before this PR).
git("init", "-q", "-b", "main");
write("a.js", "/** @type {number} */\nexport const n = \"old\";\n");
// An old error whose message names a path in the untracked node_modules: HEAD prints it relative, the base checkout
// in .tmp/ reaches it outside its own folder.
write(".gitignore", "node_modules/\n.tmp/\ntest-results/\n");
write("node_modules/fakepkg/package.json", JSON.stringify({ name: "fakepkg", types: "index.d.ts" }));
write("node_modules/fakepkg/index.d.ts", "export declare const real: number;\n");
write("dep.js", "import * as fake from \"fakepkg\";\nexport const missing = fake.noSuchExport;\n");
// An old error in a file the branch renames.
write("old-name.js", "/** @type {number} */\nexport const r = \"renamed\";\n");
git("add", ".");
git("commit", "-q", "-m", "base");
git("switch", "-q", "-c", "feature");
write("tsconfig.json", config(["**/*.js"]));
// Editors read jsconfig.json; the gate does not (owner 2026-12-22, card #1718).
write("jsconfig.json", config(["**/*.js"]));
// The old error moves down two lines.
write("a.js", "// moved\n// down\n/** @type {number} */\nexport const n = \"old\";\n");
write("b.js", "/** @type {string} */\nexport const s = 1;\n");
// A tracked tsconfig.json the base has no inputs for (a new TypeScript project).
write("cms/tsconfig.json", config(["*.ts"]));
write("cms/view.ts", "export const count: number = \"many\";\n");
git("mv", "old-name.js", "new-name.js");
git("add", ".");
git("commit", "-q", "-m", "feature");
// Output on disk only (gitignored, like test-results/ or _temp/ in the main checkout): not part of HEAD. tsc already skips
// folders whose name starts with a dot, such as .admin-output/.
write("test-results/bundle.js", "/** @type {number} */\nexport const built = \"output\";\n");

test("new errors block; a moved old error, a renamed file and ignored files on disk do not; a project missing at the base still runs there", () => {
  const { projects, added } = typeDiff({ cwd: dir, base: "main" });
  assert.deepEqual(projects, ["cms/tsconfig.json", "tsconfig.json"]);
  assert.deepEqual(added.map(({ file, code }) => ({ file, code })), [
    { file: "cms/view.ts", code: "TS2322" },
    { file: "b.js", code: "TS2322" },
  ]);
});

test("the temporary checkouts of the base and HEAD are removed after the run", () => {
  typeDiff({ cwd: dir, base: "main" });
  assert.deepEqual(git("worktree", "list", "--porcelain").match(/^worktree /gm).length, 1);
});
