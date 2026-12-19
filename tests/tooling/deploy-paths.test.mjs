// Staging deploys on a push to main only when a file the site build reads changed (static-release R11): the `paths` filter of
// deploy-demo.yml must cover the static import closure of the build entry points. npm packages and the lockfile are left
// out on purpose; the weekly run covers them. The same closure rule pins merge-gate's code on the PC (scripts/tooling/pc-ci/README.md).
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

// qa:static runs site.e2e.cjs and its harness in static mode: they check the build, they add no deployed byte, and they
// change in about 140 commits a month. Left out like the lockfile so the hosted budget holds; the next site merge or the
// weekly run picks their changes up (scripts/tooling/pc-ci/README.md "Deploy").
const CHECK_ONLY = ["tests/site/harness.mjs", "tests/site/site.e2e.cjs"];

test("every file in the import closure of the site build entry points matches a push filter glob", () => {
  const { files } = importClosure(ENTRIES);
  assert.ok(files.length > ENTRIES.length, "closure followed imports");
  assert.deepEqual(CHECK_ONLY.filter((file) => !files.includes(file)), [], "an exemption that left the closure is removed");
  const missing = files.filter((file) => !siteChanged([file], globs) && !CHECK_ONLY.includes(file));
  assert.deepEqual(missing, [], "add these to on.push.paths of deploy-demo.yml");
});

test("siteChanged: a site file counts, a docs file does not", () => {
  assert.equal(siteChanged(["docs/designs/site/x.md", "src/site/a.js"], globs), true);
  assert.equal(siteChanged(["docs/designs/site/x.md"], globs), false);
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
  const { files, packages, unresolved, data } = importClosure(["scripts/ci/merge-gate.mjs"]);
  assert.deepEqual(packages, []);
  assert.deepEqual(unresolved, []);
  assert.ok(files.includes("scripts/ci/owner-gate.mjs") && files.includes("scripts/ci/budget.mjs"), files.join(", "));
  // agents-rules.mjs reads the old card map at load: without it the pinned copy does not start (install of 2026-12-13).
  assert.ok(data.includes("scripts/docs/ops-card-map.json"), data.join(", "));
});

test("importClosure lists files read with new URL(<relative>, import.meta.url) as data, not as modules", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "closure-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(join(dir, "lib"));
  writeFileSync(join(dir, "map.json"), "{}");
  writeFileSync(join(dir, "lib", "a.mjs"), "export const map = readFileSync(new URL('../map.json', import.meta.url));\nconst out = new URL('../missing/', import.meta.url);\n");
  writeFileSync(join(dir, "main.mjs"), "import { map } from './lib/a.mjs';\nconst self = new URL('./lib/a.mjs', import.meta.url);\n");
  const result = importClosure(["main.mjs"], { root: dir });
  assert.deepEqual(result.files, ["lib/a.mjs", "main.mjs"]);
  assert.deepEqual(result.data, ["map.json"]);
});
