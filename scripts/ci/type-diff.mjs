// Type gate (docs/specs/ci-test-suites.md R14): run `tsc --noEmit -p` on jsconfig.json and every tracked tsconfig.json at
// the merge base and at HEAD, and block only errors HEAD adds. Errors compare by file, code and message, not line, so an
// old error that moved does not block. Both sides use HEAD's configs and HEAD's tsc, so only the code differs; a project
// the base lacks (this PR, a new TypeScript project) still runs there.
// node scripts/ci/type-diff.mjs [--base <ref>]   (CI: --base HEAD^1; local default origin/main)
import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const tscBin = path.join(path.dirname(createRequire(import.meta.url).resolve("typescript/package.json")), "bin", "tsc");
// "No inputs were found in config file": a project with no files at this commit has no errors.
const NO_INPUTS = "TS18003";

// `tsc --pretty false` output: `file(line,col): error TSxxxx: message`, indented continuation lines, or a line without a file.
export function parseTsc(output) {
  const errors = [];
  for (const row of output.split(/\r?\n/)) {
    const head = row.match(/^(?:(.+?)\(\d+,\d+\): )?error (TS\d+): (.*)$/);
    if (head) errors.push({ file: head[1] ?? "", code: head[2], message: head[3] });
    else if (/^\s+\S/.test(row) && errors.length) errors.at(-1).message += `\n${row.trim()}`;
  }
  return errors;
}

const key = (error) => `${error.file}\0${error.code}\0${error.message}`;

// Errors in head beyond what base already has, counted per key so one more copy of an old error is still new.
export function newErrors(base, head) {
  const left = new Map();
  for (const error of base) left.set(key(error), (left.get(key(error)) ?? 0) + 1);
  return head.filter((error) => {
    const count = left.get(key(error)) ?? 0;
    if (count) left.set(key(error), count - 1);
    return !count;
  });
}

// roots: folders whose absolute prefix is cut from messages, innermost first. tsc prints a path inside its own folder
// relative and one outside absolute, so the base checkout in .tmp/ names the main checkout's node_modules absolutely
// where HEAD names it relatively.
function runTsc(dir, project, roots = [dir]) {
  const run = spawnSync(process.execPath, [tscBin, "--noEmit", "--pretty", "false", "-p", project], { cwd: dir, encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
  const output = `${run.stdout ?? ""}${run.stderr ?? ""}`;
  const prefixes = roots.flatMap((root) => [`${root}${path.sep}`, `${root.split(path.sep).join("/")}/`]);
  const cut = (text) => prefixes.reduce((rest, prefix) => rest.split(prefix).join(""), text);
  const errors = parseTsc(output).filter((error) => error.code !== NO_INPUTS)
    .map((error) => ({ ...error, file: cut(error.file), message: cut(error.message) }));
  // A failed run that printed no diagnostic is a broken tool, never a pass.
  if (run.status !== 0 && !parseTsc(output).length) throw new Error(`tsc failed on ${project} in ${dir}: ${run.error?.message ?? output.trim()}`);
  return errors;
}

export function typeDiff({ cwd = process.cwd(), base = "origin/main" } = {}) {
  const git = (...args) => execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
  const mergeBase = git("merge-base", base, "HEAD");
  const projects = [
    ...(existsSync(path.join(cwd, "jsconfig.json")) ? ["jsconfig.json"] : []),
    ...git("ls-files", "-z").split("\0").filter((file) => /(^|\/)tsconfig\.json$/.test(file)),
  ];
  const head = new Map(projects.map((project) => [project, runTsc(cwd, project)]));
  // .tmp/ is outside every project (jsconfig.json excludes it), so the base checkout never feeds the HEAD run.
  const baseDir = path.join(cwd, ".tmp", `type-diff-base-${process.pid}`);
  git("worktree", "add", "--quiet", "--detach", "--force", baseDir, mergeBase);
  const added = [];
  try {
    for (const project of projects) {
      mkdirSync(path.dirname(path.join(baseDir, project)), { recursive: true });
      copyFileSync(path.join(cwd, project), path.join(baseDir, project));
      added.push(...newErrors(runTsc(baseDir, project, [baseDir, cwd]), head.get(project)));
    }
  } finally {
    git("worktree", "remove", "--force", baseDir);
  }
  return { projects, added };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const base = args.includes("--base") ? args[args.indexOf("--base") + 1] : "origin/main";
  const { projects, added } = typeDiff({ base });
  for (const error of added) console.error(`${error.file || "(no file)"} ${error.code} ${error.message}`);
  console.log(`type-diff: ${projects.join(", ") || "no project"}; ${added.length} new error(s)`);
  process.exit(added.length ? 1 : 0);
}
