// Staging deploys on a push to main only when a file the site build reads changed (static-release R11): the `paths` filter of
// deploy-demo.yml must cover the static import closure of the build entry points. npm packages and the lockfile are left
// out on purpose; the weekly run covers them. The same closure rule pins merge-gate's code on the PC (docs/operations/pc-ci.md).
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { importClosure } from "../../scripts/ci/import-closure.mjs";
import { DEPLOY_WORKFLOW, deployPaths, siteChanged } from "../../scripts/ci/deploy-paths.mjs";

const ENTRIES = ["scripts/site/prepare-static-assets.mjs", "scripts/search/build-index.mjs", "scripts/ci/content-contract.mjs",
  "tests/site/site-static-contract.cjs", "src/search/worker.mjs"];
const globs = deployPaths(readFileSync(DEPLOY_WORKFLOW, "utf8"));

test("the push filter lists the site globs and leaves out package files", () => {
  for (const glob of ["src/site/**", "src/search/**", "scripts/site/**", "wrangler.static.toml", ".github/workflows/deploy-demo.yml"]) {
    assert.ok(globs.includes(glob), glob);
  }
  for (const file of ["package.json", "pnpm-lock.yaml", "pnpm-workspace.yaml", "patches/x.patch"]) {
    assert.equal(siteChanged([file], globs), false, file);
  }
});

test("every file in the import closure of the site build entry points matches a push filter glob", () => {
  const { files } = importClosure(ENTRIES);
  assert.ok(files.length > ENTRIES.length, "closure followed imports");
  const missing = files.filter((file) => !siteChanged([file], globs));
  assert.deepEqual(missing, [], "add these to on.push.paths of deploy-demo.yml");
});

test("siteChanged: a site file counts, a docs file does not", () => {
  assert.equal(siteChanged(["docs/specs/x.md", "src/site/a.js"], globs), true);
  assert.equal(siteChanged(["docs/specs/x.md"], globs), false);
});

test("importClosure follows relative imports, require and re-exports; builtins are dropped and packages reported", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "closure-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(join(dir, "lib"));
  writeFileSync(join(dir, "main.mjs"), "import fs from 'node:fs';\nimport { a } from './lib/a.mjs';\nexport * from './lib/b.mjs';\nimport x from 'left-pad';\n");
  writeFileSync(join(dir, "lib", "a.mjs"), "import path from 'path';\nconst c = require('./c.cjs');\nexport const a = 1;\n");
  writeFileSync(join(dir, "lib", "b.mjs"), "export const b = await import('./a.mjs');\n");
  writeFileSync(join(dir, "lib", "c.cjs"), "module.exports = require('@scope/pkg/sub');\n");
  const result = importClosure(["main.mjs"], { root: dir });
  assert.deepEqual(result.files, ["lib/a.mjs", "lib/b.mjs", "lib/c.cjs", "main.mjs"]);
  assert.deepEqual(result.packages, ["@scope/pkg", "left-pad"]);
});

test("merge-gate's closure has only node: modules and relative files, so it can be pinned without node_modules", () => {
  const { files, packages } = importClosure(["scripts/ci/merge-gate.mjs"]);
  assert.deepEqual(packages, []);
  assert.ok(files.includes("scripts/ci/owner-gate.mjs") && files.includes("scripts/ci/budget.mjs"), files.join(", "));
});
