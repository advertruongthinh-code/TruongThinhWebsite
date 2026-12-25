// scripts/tooling/uses.mjs lists every line naming a symbol. The shapes below are the ones Graphify and Serena missed.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { findUses, report, spellings } from "../../scripts/tooling/uses.mjs";

for (const name of Object.keys(process.env)) if (name.startsWith("GIT_")) delete process.env[name];

function repo(t, files) {
  const cwd = mkdtempSync(join(tmpdir(), "tt-uses-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(dirname(join(cwd, file)), { recursive: true });
    writeFileSync(join(cwd, file), text);
  }
  execFileSync("git", ["init", "-q"], { cwd });
  return cwd;
}

test("finds HTML, window, computed import, require and new files; leaves ignored files and longer names out", (t) => {
  const cwd = repo(t, {
    ".gitignore": "ignored.txt\n",
    "ignored.txt": "loadHero\n",
    "src/a.mjs": "// loadHero runs first\nexport const loadHero = () => 1;\n",
    "src/index.html": "<script>loadHero()</script>\n",
    "src/w.js": "/** @type {any} */ (window).loadHero = start;\n",
    "src/b.js": "window.App.loadHero?.();\nloadHeroes();\n",
    "scripts/c.mjs": "const { loadHero } = await import(pathToFileURL(x));\n",
    "tests/d.cjs": "module.exports = { loadHero };\n",
    "docs/spec.md": "---\nsource:\n  - src/a.mjs\n---\n`loadHero` starts the page.\n",
    "docs/other.md": "See loadHero.\n",
  });
  const uses = findUses("loadHero", { cwd });
  assert.deepEqual(uses.code.map((h) => `${h.file}:${h.line}`).sort(), ["scripts/c.mjs:1", "src/a.mjs:2", "src/b.js:1", "src/index.html:1", "src/w.js:1", "tests/d.cjs:1"]);
  assert.deepEqual(uses.comments.map((h) => `${h.file}:${h.line}`), ["src/a.mjs:1"]);
  assert.deepEqual(uses.docs.map((d) => [d.file, d.owns]).sort(), [["docs/other.md", false], ["docs/spec.md", true]]);
  const text = report("loadHero", uses);
  assert.match(text, /^CODE 6 lines, 6 files/);
  assert.match(text, /\[def\] export const loadHero/);
  assert.match(text, /\[def\] \/\*\* @type/);
  assert.match(text, /DOCS 2 files\n {2}\[source\] docs\/spec\.md: 5/);
  assert.equal(findUses("loadHero", { cwd, paths: ["tests"] }).code.length, 1);
  assert.equal(findUses("loadHero", { cwd, paths: ["tests"] }).docs.length, 2, "a path narrows code, never docs");
  assert.throws(() => findUses("loadHero", { cwd, paths: ["test"] }), /no file matches the path test/, "a mistyped path must not answer 0 lines");
  assert.match(report("Page.loadHero", findUses("Page.loadHero", { cwd })), /^CODE 0 lines, 0 files\nNo line has "Page\.loadHero" as written: search the bare name loadHero/);
});

test("a data attribute is found under both spellings; a CSS id is no comment; no match is an empty answer", (t) => {
  const cwd = repo(t, { "a.js": "el.dataset.cardState = 1;\n", "a.css": "[data-card-state] { color: red }\n#card-state { color: red }\n" });
  assert.deepEqual(spellings("cardState"), ["cardState", "data-card-state"]);
  assert.deepEqual(spellings("data-card-state"), ["data-card-state", "dataset.cardState"]);
  for (const name of ["cardState", "data-card-state"]) assert.equal(findUses(name, { cwd }).code.length, 2, name);
  assert.equal(findUses("card-state", { cwd }).code.length, 2);
  assert.match(report("nothingHere", findUses("nothingHere", { cwd })), /^CODE 0 lines, 0 files/);
});

test("a line starting with * is code: it may be a product split over lines", (t) => {
  const cwd = repo(t, { "a.js": "x = a\n  * scale(y);\n" });
  assert.deepEqual(findUses("scale", { cwd }).code.map((h) => h.line), [2]);
});

test("over the limit the report gives counts per file and says how to narrow", (t) => {
  const cwd = repo(t, { "a.js": "save();\n".repeat(151) });
  assert.match(report("save", findUses("save", { cwd })), /^CODE 151 lines, 1 files\n {2}a\.js: 151\nOver 150 lines/);
});
