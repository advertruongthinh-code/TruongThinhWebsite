// ESLint gate on changed lines (docs/designs/shared/ci-test-suites.md R14): lint the files the branch adds or changes since the
// merge base and block only errors on the lines it changed, so old errors elsewhere wait for their cleanup card.
// Shared by the pre-push Git hook and the CI job lint-types.
// node scripts/tooling/hooks/lint-changed.mjs [--base <ref>]   (CI: --base HEAD^1; local default origin/main)
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ESLint } from "eslint";

// Line numbers each file gains, from `git diff -U0` output: hunk header `+start,count`, count 0 means a pure deletion.
// git ends the +++ line with a TAB when the file name has a space.
export function changedLines(diff) {
  const lines = new Map();
  let current = null;
  for (const row of diff.split("\n")) {
    const file = row.match(/^\+\+\+ (?:b\/(.*?)|\/dev\/null)\t?$/);
    if (file) {
      current = file[1] ?? null;
      if (current && !lines.has(current)) lines.set(current, new Set());
      continue;
    }
    const hunk = row.match(/^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/);
    if (!hunk || !current) continue;
    const start = Number(hunk[1]);
    const count = hunk[2] === undefined ? 1 : Number(hunk[2]);
    for (let line = start; line < start + count; line++) lines.get(current).add(line);
  }
  return lines;
}

// The config decides what gets linted: files no block matches (.ts, .tsx today) are skipped without a warning.
export async function lintChanged({ cwd = process.cwd(), base = "origin/main" } = {}) {
  const git = (...args) => execFileSync("git", ["-c", "core.quotePath=false", ...args], { cwd, encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
  const mergeBase = git("merge-base", base, "HEAD").trim();
  const changed = changedLines(git("diff", "-U0", "--no-color", "--no-ext-diff", "--diff-filter=AMR", mergeBase, "HEAD"));
  const eslint = new ESLint({ cwd, warnIgnored: false, errorOnUnmatchedPattern: false });
  const candidates = [...changed.keys()];
  const results = candidates.length ? await eslint.lintFiles(candidates.map((file) => path.join(cwd, file))) : [];
  const errors = [];
  const files = [];
  for (const result of results) {
    const file = path.relative(cwd, result.filePath).split(path.sep).join("/");
    files.push(file);
    const lines = changed.get(file) ?? new Set();
    for (const message of result.messages) {
      // A parse error stops every other rule in that file, so it blocks wherever it is.
      if (message.severity !== 2 || !(message.fatal || lines.has(message.line))) continue;
      errors.push({ file, line: message.line, column: message.column, ruleId: message.ruleId ?? "parse", message: message.message });
    }
  }
  return { files, errors };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const base = args.includes("--base") ? args[args.indexOf("--base") + 1] : "origin/main";
  const { files, errors } = await lintChanged({ base });
  for (const error of errors) console.error(`${error.file}:${error.line}:${error.column} ${error.ruleId} ${error.message}`);
  console.log(`lint-changed: ${files.length} file(s) linted, ${errors.length} error(s) on changed lines`);
  process.exit(errors.length ? 1 : 0);
}
