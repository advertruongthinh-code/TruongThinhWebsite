// docs-system.md R4, R9: no document has a line limit, per file or per section (owner 2026-12-06); the files an agent
// loads on trigger keep their byte budgets.
// Drops inherited GIT_* variables: inside a Git hook they point at the real repository (tests/tooling/git-fixture.mjs).
import "./git-fixture.mjs";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

test("docs gate has no line limit on documents and still fails byte budgets", (t) => {
  const temporary = fileURLToPath(new URL("../../.tmp/", import.meta.url));
  mkdirSync(temporary, { recursive: true });
  const root = mkdtempSync(join(temporary, "tt-docs-budget-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  execFileSync("git", ["init", "-q", root]);
  for (const directory of ["design-system", "src/site", "scripts/docs", "docs/designs/site"]) mkdirSync(join(root, directory), { recursive: true });
  writeFileSync(join(root, "docs/designs/site/long.md"), `---\ntitle: Long\n---\n\n# Long\n\n${"line\n".repeat(400)}`);
  writeFileSync(join(root, "docs/index.md"), "line\n".repeat(400));
  writeFileSync(join(root, "design-system/README.md"), "line\n".repeat(400));
  // AGENTS.md is the only file every task loads; it stays under 20000 bytes (owner 2026-12-19).
  writeFileSync(join(root, "AGENTS.md"), `${"a".repeat(20000)}\n`);
  execFileSync("git", ["add", "docs", "design-system/README.md", "AGENTS.md"], { cwd: root });
  writeFileSync(join(root, "design-system/tokens.json"), "{}");
  writeFileSync(join(root, "src/site/style.css"), ":root {\n\n}\n");
  writeFileSync(join(root, "src/site/detail.css"), "");
  for (const script of ["build-design-system.mjs", "build-design-md.mjs"]) writeFileSync(join(root, "scripts/docs", script), "");
  const result = spawnSync(process.execPath, [fileURLToPath(new URL("../../scripts/docs/check-docs.mjs", import.meta.url))], {
    cwd: root, encoding: "utf8", env: { ...process.env, DOCS_BASE: "" },
  });
  assert.doesNotMatch(result.stderr, /\.md: \d+ lines/, "no document has a line limit");
  assert.match(result.stderr, /AGENTS\.md: 20001 bytes, over the 20000 limit/);
  assert.equal(result.status, 1);
});
