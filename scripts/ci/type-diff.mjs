// Type gate (docs/designs/shared/ci-test-suites.md R14): run `tsc --noEmit -p` on every tsconfig.json of HEAD, in
// clean checkouts of the merge base and of HEAD, and block only errors HEAD adds. Errors compare by file, code and message
// (then by file and code, see newErrors), not line, so an old error that moved does not block, and a base error in a file the branch renamed counts under the new
// name. Both sides use HEAD's configs and HEAD's tsc, so only the code differs; a project the base lacks (this PR, a new
// TypeScript project) still runs there. Clean checkouts keep untracked and ignored files on disk (test-results/, _temp/)
// out of the HEAD side, so a local run compares commits as CI does. jsconfig.json only serves editors: checked JavaScript blocked
// 35 pull request runs in ten days, every fix was a type comment and none was a bug (card #1718).
// node scripts/ci/type-diff.mjs [--base <ref>]   (CI: --base HEAD^1; local default origin/main)
import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync } from "node:fs";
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

const loose = (error) => `${error.file}\0${error.code}`;

// Errors in head beyond what base already has, counted per key so one more copy of an old error is still new. Exact matches
// go first; a head error left over then matches a base error left over in the same file with the same code, because tsc
// prints the members of a union in type-creation order, which a new file elsewhere in the project can change.
export function newErrors(base, head) {
  const left = new Map();
  for (const error of base) left.set(key(error), [...(left.get(key(error)) ?? []), error]);
  // Each pass keeps the head errors it cannot pair and removes the paired base error from `left`.
  const unpaired = head.filter((error) => !left.get(key(error))?.pop());
  const loosely = new Map();
  for (const error of [...left.values()].flat()) loosely.set(loose(error), (loosely.get(loose(error)) ?? 0) + 1);
  return unpaired.filter((error) => {
    const count = loosely.get(loose(error)) ?? 0;
    if (count) loosely.set(loose(error), count - 1);
    return !count;
  });
}

// Old path to new path from `git diff -M --name-status -z --diff-filter=R`: records `R<score>\0old\0new`.
export function parseRenames(output) {
  const fields = output.split("\0");
  const renames = new Map();
  for (let i = 0; i + 2 < fields.length; i += 3) if (fields[i].startsWith("R")) renames.set(fields[i + 1], fields[i + 2]);
  return renames;
}

// roots: folders whose absolute prefix is cut from messages, innermost first. tsc prints a path inside its own folder
// relative and one outside absolute, so a checkout in .tmp/ names the main checkout's node_modules absolutely.
function runTsc(dir, project, roots) {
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
  const git = (...args) => execFileSync("git", ["-c", "core.quotePath=false", ...args], { cwd, encoding: "utf8", maxBuffer: 256 * 1024 * 1024 }).trim();
  const head = git("rev-parse", "HEAD");
  const mergeBase = git("merge-base", base, head);
  const tracked = git("ls-tree", "-r", "-z", "--name-only", head).split("\0");
  const projects = tracked.filter((file) => /(^|\/)tsconfig\.json$/.test(file));
  if (!projects.length) return { projects, added: [] };
  const renames = parseRenames(git("diff", "-M", "--name-status", "-z", "--diff-filter=R", mergeBase, head));
  const checkouts = [];
  // .tmp/ is outside every project, and node_modules resolves from the main checkout above it.
  const checkout = (commit, label) => {
    const dir = path.join(cwd, ".tmp", `type-diff-${label}-${process.pid}`);
    git("worktree", "add", "--quiet", "--detach", "--force", dir, commit);
    checkouts.push(dir);
    return dir;
  };
  const added = [];
  try {
    const headDir = checkout(head, "head");
    const baseDir = checkout(mergeBase, "base");
    for (const project of projects) {
      mkdirSync(path.dirname(path.join(baseDir, project)), { recursive: true });
      copyFileSync(path.join(headDir, project), path.join(baseDir, project));
      const baseErrors = runTsc(baseDir, project, [baseDir, cwd]).map((error) => ({ ...error, file: renames.get(error.file) ?? error.file }));
      added.push(...newErrors(baseErrors, runTsc(headDir, project, [headDir, cwd])));
    }
  } finally {
    for (const dir of checkouts) git("worktree", "remove", "--force", dir);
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
