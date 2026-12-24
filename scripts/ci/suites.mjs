// CI test suites per website part (docs/designs/shared/ci-test-suites.md).
// node scripts/ci/suites.mjs --select [--event <event name>] [--base <ref>]  -> JSON of suite ids for the matrix
// node scripts/ci/suites.mjs <id>        -> build, open preview on a free port, run the suite's commands
// node scripts/ci/suites.mjs --changed   -> run the suites a PR against origin/main would run (Suite: line from commit messages)
// node scripts/ci/suites.mjs --all       -> JSON of every hard suite for the nightly run
// node scripts/ci/suites.mjs --soft      -> JSON of the soft suites (owner baselines, the nightly run reports them: card #1672)
// node scripts/ci/suites.mjs --pr --stable '<json>' [--draft] [--base <ref>]  -> JSON of the suites a PR runs (R4)
// node scripts/ci/suites.mjs --soft-changed [--base <ref>]  -> JSON of the soft commands a PR runs (R20)
// node scripts/ci/suites.mjs --edited    -> run the tests this branch edits, the way CI does, and record the green ones (R21)
// node scripts/ci/suites.mjs --edited-check  -> exit 1 and list the edited tests with no green record (pre-push)
// node scripts/ci/suites.mjs smoke       -> the smoke command of each suite in SMOKE_SUITES (JSON; every suite when unset)
import { execFileSync, execSync, spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, openSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { dirname, join, matchesGlob } from "node:path";
import { fileURLToPath } from "node:url";
import { sourceGlobs, specPath } from "../docs/design-docs.mjs";

export const manifest = JSON.parse(readFileSync(new URL("../../tests/ci-suites.json", import.meta.url), "utf8"));
// A suite with `"soft": true` holds owner-approved baselines (px, type, colour, motion timing): the nightly soft job runs it
// with TT_SOFT=1 and reports it. No PR selects it; a PR that edits a baseline runs that file only (softChanged).
const ids = Object.keys(manifest.suites).filter((id) => manifest.suites[id].tests.length && !manifest.suites[id].soft);
export const softIds = Object.keys(manifest.suites).filter((id) => manifest.suites[id].tests.length && manifest.suites[id].soft);

// `source:` globs in spec frontmatter, read through the same module as scripts/docs/check-docs.mjs.
const specSources = (spec) => {
  const path = specPath(spec);
  if (!path) throw new Error(`tests/ci-suites.json names spec ${spec}, not found under docs/designs/`);
  return sourceGlobs(path);
};
export const suiteSources = (id) => manifest.suites[id].specs.flatMap(specSources);
const testFiles = (cmd) => cmd.match(/tests\/site\/[\w./*-]+/g) ?? [];
const any = (file, globs) => globs.some((glob) => matchesGlob(file, glob));

export function select(files, event = "pull_request") {
  const code = files.filter((file) => !any(file, manifest.ignore) || any(file, manifest.fastOnly));
  if (!code.length) return [];
  if (event !== "pull_request") return ids;
  const picked = new Set(["fast"]);
  for (const file of code) {
    if (any(file, manifest.fastOnly)) continue;
    // A soft baseline file (R20) gates nothing: it needs only the fast suite, never every hard suite as an unowned file.
    if (file.startsWith("tests/site/soft/")) continue;
    if (any(file, manifest.shared)) return ids;
    const hits = ids.filter((id) => {
      const suite = manifest.suites[id];
      return any(file, suiteSources(id)) || suite.tests.some((cmd) => testFiles(cmd).some((glob) => matchesGlob(file, glob)));
    });
    // Code file belonging to no suite: run everything to be safe (R3 item 5).
    if (!hits.length) return ids;
    hits.forEach((id) => picked.add(id));
  }
  return ids.filter((id) => picked.has(id));
}

// A changed file that picks every suite (R3): smoke alone cannot tell which suites it breaks.
export const sharedFiles = (files) =>
  files.filter((file) => !any(file, manifest.ignore) && !any(file, manifest.fastOnly) && any(file, manifest.shared));

// `Suite:` line (R4): a PR changing a shared file names the suites it affects, comma-separated ids run in full, or waives
// with `Suite: không - <lý do>`. `valid` is false when the line is missing, empty or names an unknown suite.
export function declaredSuites(text = "") {
  const value = text.match(/^Suite: (.+)$/m)?.[1].trim();
  if (!value) return { valid: false, ids: [], unknown: [] };
  if (/^không - (?!<)\S/.test(value)) return { valid: true, ids: [], unknown: [] };
  const list = value.split(",").map((id) => id.trim()).filter(Boolean);
  const unknown = list.filter((id) => id === "fast" || !ids.includes(id));
  return { valid: list.length > 0 && !unknown.length, ids: unknown.length ? [] : list, unknown };
}

// Suites a pull request runs (R4, owner 2026-12-12): a draft runs fast only; a ready PR adds the suites R3 picks that are
// stable (green each of the last nights, stable-suites.mjs). A change to a shared file picks every suite, so it runs one
// smoke job instead: the quick `smoke` command of each stable suite on one preview. Suites the `Suite:` line names run in
// full on a ready PR, stable or not.
export function prSuites(selected, stable, { draft = false, declared = [], soft = [] } = {}) {
  if (!selected.length) return [];
  if (draft) return ["fast"];
  const browser = stable.filter((id) => id !== "fast" && ids.includes(id));
  const base = selected.length === ids.length
    ? (browser.length ? ["fast", "smoke"] : ["fast"])
    : ["fast", ...selected.filter((id) => id !== "fast" && browser.includes(id))];
  return [...new Set([...base, ...declared.filter((id) => id !== "fast" && ids.includes(id)), ...(soft.length ? ["soft-changed"] : [])])];
}

// A PR edits the owner baselines of a test file when it changes a soft file or a line within SOFT_CONTEXT lines of the word
// SOFT: the diff does not say which block a line is in, so the distance covers the longest `if (SOFT)` block (its test measures them).
export const SOFT_CONTEXT = 75;
export const touchesSoft = (base, file) => file.startsWith("tests/site/soft/")
  || execFileSync("git", ["diff", `-U${SOFT_CONTEXT}`, `${base}...HEAD`, "--", file], { encoding: "utf8", maxBuffer: 2 ** 28 }).includes("SOFT");

// Soft commands of the baselines a PR edits (R20, owner 2026-12-22): they run on the PR's own site as the suite `soft-changed`
// and block, so a test rewritten in the PR cannot be out of date from the start (#1740). site.e2e.cjs has a dozen soft modes:
// only its static one, a few seconds, runs here.
export function softChanged(files, touches) {
  const edited = files.filter((file) => file.startsWith("tests/site/") && touches(file));
  return softIds.flatMap((id) => manifest.suites[id].tests).filter((cmd) =>
    testFiles(cmd).some((glob) => edited.some((file) => matchesGlob(file, glob)))
    && (!cmd.includes("site.e2e.cjs") || cmd.includes("TT_E2E_STATIC_ONLY")));
}

// Tests a branch must have run green before it is pushed (R21, owner 2026-12-24): every hard or soft command holding a tests/site/
// file the branch edits. One command in both gates runs once with TT_SOFT=1, which adds the baselines to the hard assertions.
// shortcut: an edit to site.e2e.cjs counts only its static mode, map the edited check to its TT_E2E_* mode when one slips to CI.
export function editedTests(files, touches) {
  const soft = softChanged(files, touches);
  const edited = files.filter((file) => file.startsWith("tests/site/"));
  const hard = ids.flatMap((id) => manifest.suites[id].tests).filter((cmd) =>
    testFiles(cmd).some((glob) => edited.some((file) => matchesGlob(file, glob)))
    && (!cmd.includes("site.e2e.cjs") || cmd.includes("TT_E2E_STATIC_ONLY")));
  return [...new Set([...hard, ...soft])].map((cmd) => ({ cmd, soft: soft.includes(cmd) }));
}

// What an edited test ran against: the committed site, build scripts and browser tests. Markdown does not change a result.
const TESTED = ["src", "scripts/site", "scripts/search", "scripts/cms", "scripts/ci/content-contract.mjs", "wrangler.toml", "playwright.config.cjs", "scripts/tooling/serve-static-parity.mjs", "tests/site", "tests/ci-suites.json", "package.json", "pnpm-lock.yaml"];
const NOT_MARKDOWN = ":(exclude,glob)**/*.md";
const RECORD = ".tmp/edited-tests.json";
const gitOut = (args) => execFileSync("git", args, { encoding: "utf8", maxBuffer: 2 ** 28 });
export const testedVersion = () => createHash("sha256")
  .update(gitOut(["ls-tree", "-r", "HEAD", "--", ...TESTED]).split("\n").filter((line) => !line.endsWith(".md")).join("\n")).digest("hex");
const uncommitted = () => gitOut(["status", "--porcelain", "--untracked-files=all", "--", ...TESTED, NOT_MARKDOWN]).trim();
const readRecord = () => {
  try { return JSON.parse(readFileSync(RECORD, "utf8")) ?? {}; } catch { return {}; }
};
export const missingTests = (tests, version, record) => tests.filter(({ cmd, soft }) => record[`${soft ? "soft" : "hard"} ${cmd}`] !== version);
// `Test chưa chạy: <lý do>` in the message of the last commit lets that one push through; CI still runs the tests.
export const testWaiver = (message) => /^Test chưa chạy: (?!<)\S/m.test(message);

// Commands of a run: a suite's own list, or for smoke the `smoke` command of each listed suite (its quickest check; the first
// command when it has none), each distinct command once: the six detail-view shards share one quick run. A suite with
// `"smoke": false` stays out of the smoke job.
export const commandsOf = (id, smokeSuites = ids.filter((suite) => suite !== "fast")) => {
  if (id !== "smoke") return manifest.suites[id].tests.map((cmd) => ({ suite: id, cmd }));
  const picked = smokeSuites.filter((suite) => ids.includes(suite) && manifest.suites[suite].smoke !== false)
    .map((suite) => ({ suite, cmd: manifest.suites[suite].smoke ?? manifest.suites[suite].tests[0] }));
  return picked.filter((entry, index) => picked.findIndex((other) => other.cmd === entry.cmd) === index);
};

const freePort = () => new Promise((resolve) => {
  const server = createServer().listen(0, "127.0.0.1", () => {
    const { port } = server.address();
    server.close(() => resolve(port));
  });
});

// Per-command timing table for the job summary (spec R10).
export const timingTable = (timings) => [
  "| Suite | Seconds | Result | Command |",
  "| --- | --- | --- | --- |",
  ...timings.map((t) => `| ${t.suite} | ${t.seconds} | ${resultOf(t)} | \`${t.cmd}\` |`),
].join("\n");

// PASS, FAIL, or FLAKY: red, then green when run again (R9: the nightly run reruns a red command once to tell the two apart;
// a flaky command still counts as red).
export const resultOf = (t) => (t.status === 0 ? "PASS" : t.rerunStatus === 0 ? "FLAKY" : "FAIL");

// GitHub annotation of a command that was red, then green on its rerun; nightly-card.mjs reads it back from the job.
export const flakyAnnotation = (suite, cmd) => `::warning title=flaky::flaky: ${suite}: ${cmd}`;

// Builds the site, serves it on a free port and runs `work(baseUrl)`; the preview log goes to a file so CI can attach it.
export async function withPreview(work) {
  // Command string runs through the shell: Windows only has pnpm.cmd, execFileSync("pnpm") fails with ENOENT.
  execSync("pnpm prepare:site", { stdio: "inherit" });
  const port = await freePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const log = openSync("static-server.log", "w");
  const server = spawn("node", ["scripts/tooling/serve-static-parity.mjs", "--port", String(port)], { stdio: ["ignore", log, log] });
  try {
    for (let i = 0; !(await fetch(`${baseUrl}/`).then((r) => r.ok, () => false)); i++) {
      if (i > 30) throw new Error(`preview did not start on ${baseUrl}`);
      await new Promise((r) => setTimeout(r, 1000));
    }
    return await work(baseUrl);
  } finally {
    server.kill();
  }
}

// The manifest commands use the POSIX `NAME=value command` form, which cmd.exe cannot run: on Windows (the PC runner,
// scripts/tooling/pc-ci/README.md) they run in Git Bash, named by path: a bare `bash` can resolve to the WSL launcher.
const SHELL = process.platform === "win32" ? process.env.TT_BASH || `${process.env.ProgramFiles || "C:\\Program Files"}\\Git\\bin\\bash.exe` : true;

const changed = (base) => execFileSync("git", ["-c", "core.quotePath=false", "diff", "--name-only", `${base}...HEAD`], { encoding: "utf8" }).split("\n").filter(Boolean);
const prSoft = (base) => softChanged(changed(base), (file) => touchesSoft(base, file));
const editedMissing = () => missingTests(editedTests(changed("origin/main"), (file) => touchesSoft("origin/main", file)), testedVersion(), readRecord());

// A worktree has no .tooling/ of its own: its tests use the browsers of the main checkout.
function sharedBrowsers() {
  if (process.env.PLAYWRIGHT_BROWSERS_PATH || existsSync(".tooling/browsers")) return;
  const main = join(dirname(gitOut(["rev-parse", "--path-format=absolute", "--git-common-dir"]).trim()), ".tooling", "browsers");
  if (existsSync(main)) process.env.PLAYWRIGHT_BROWSERS_PATH = main;
}

async function run(suiteIds) {
  sharedBrowsers();
  const timings = [];
  const version = suiteIds.includes("edited") ? testedVersion() : "";
  try {
    await withPreview(async (baseUrl) => {
      const failed = [];
      const smoke = process.env.SMOKE_SUITES ? JSON.parse(process.env.SMOKE_SUITES) : undefined;
      for (const id of suiteIds) {
        const edited = id === "edited" ? editedMissing() : [];
        const commands = id === "edited" ? edited.map(({ cmd }) => cmd) : id === "soft-changed" ? JSON.parse(process.env.SOFT_COMMANDS || "null") ?? prSoft("origin/main") : commandsOf(id, smoke).map(({ cmd }) => cmd);
        if (!commands.length) console.log(`[${id}] nothing to run: no committed change to a soft baseline`);
        for (const cmd of commands) {
          console.log(`\n[${id}] ${cmd}`);
          const t0 = Date.now();
          const softRun = id === "edited" ? edited.find((entry) => entry.cmd === cmd).soft : id === "soft-changed" || softIds.includes(id);
          const soft = { TT_SOFT: softRun ? "1" : "0" }; // a TT_SOFT=1 left in the shell must not reach a hard suite
          const exec = () => spawnSync(cmd, { shell: SHELL, stdio: "inherit", env: { ...process.env, BASE_URL: baseUrl, ...soft } }).status;
          const timing = { suite: id, cmd, status: exec() };
          // The nightly run reruns a red command once (TT_RERUN_RED=1): green the second time marks it flaky, still red.
          if (timing.status !== 0 && process.env.TT_RERUN_RED === "1") {
            console.log(`[${id}] rerun once to tell flaky from broken: ${cmd}`);
            timing.rerunStatus = exec();
            if (timing.rerunStatus === 0) console.log(flakyAnnotation(id, cmd));
          }
          timing.seconds = Math.round((Date.now() - t0) / 1000);
          timings.push(timing);
          console.log(`[${id}] ${resultOf(timing)} ${timing.seconds}s ${cmd}`);
          if (timing.status !== 0) failed.push(`${id}: ${cmd}`);
          else if (id === "edited" && (testedVersion() !== version || uncommitted())) {
            console.log(`[edited] not recorded: the code changed while ${cmd} ran; commit and run --edited again`);
          } else if (id === "edited") {
            mkdirSync(".tmp", { recursive: true });
            writeFileSync(RECORD, JSON.stringify({ ...readRecord(), [`${softRun ? "soft" : "hard"} ${cmd}`]: version }, null, 2));
          }
        }
      }
      if (failed.length) throw new Error(`failed:\n${failed.join("\n")}`);
    });
  } finally {
    // CI uploads this file as an artifact; GitHub reads the job summary from GITHUB_STEP_SUMMARY.
    mkdirSync(".tmp", { recursive: true });
    writeFileSync(".tmp/suite-timing.json", JSON.stringify(timings, null, 2));
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${timingTable(timings)}\n`);
  }
}

// --changed mirrors the PR: with a valid `Suite:` line, a shared file runs fast, smoke and the named suites instead of
// every suite. Without the line it runs what R3 picks, as before.
export function localSuites(selected, text) {
  const line = declaredSuites(text);
  return line.valid ? prSuites(selected, ids, { declared: line.ids }) : selected;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const flag = (name, fallback) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback);
  if (args[0] === "--all") {
    console.log(JSON.stringify(ids));
  } else if (args[0] === "--soft") {
    console.log(JSON.stringify(softIds));
  } else if (args[0] === "--pr") {
    const stable = JSON.parse(flag("--stable", "[]"));
    // PR_TEXT: the PR description and its commit messages (ci.yml select job).
    const declared = declaredSuites(process.env.PR_TEXT).ids;
    const base = flag("--base", "origin/main");
    console.log(JSON.stringify(prSuites(select(changed(base), "pull_request"), stable, { draft: args.includes("--draft"), declared, soft: prSoft(base) })));
  } else if (args[0] === "--soft-changed") {
    console.log(JSON.stringify(prSoft(flag("--base", "origin/main"))));
  } else if (args[0] === "--edited-check") {
    const missing = editedMissing();
    if (missing.length && !testWaiver(gitOut(["log", "-1", "--format=%B"]))) {
      console.error(`${missing.length} test(s) this branch edits have no green run on this commit:\n${missing.map(({ cmd, soft }) => `  ${soft ? "TT_SOFT=1 " : ""}${cmd}`).join("\n")}\n`
        + "Run: pnpm qa:suite --edited (run in the background, it keeps the green ones). A test that cannot run here: add the line \"Test chưa chạy: <lý do>\" to the last commit message.");
      process.exit(1);
    }
  } else if (args[0] === "--edited") {
    // The record names a commit, so what runs must be what is committed.
    const dirty = uncommitted();
    if (dirty) {
      console.error(`commit first, the green run is recorded for the committed version:\n${dirty}`);
      process.exit(1);
    }
    if (!editedMissing().length) console.log("every test this branch edits is green on this commit");
    else await run(["edited"]).catch((error) => {
      console.error(error.message);
      process.exit(1);
    });
  } else if (args[0] === "--select") {
    console.log(JSON.stringify(select(changed(flag("--base", "origin/main")), flag("--event", "pull_request"))));
  } else {
    // Docs gate first (docs-system.md R4): the local run checks spec sync against origin/main, so a missing Spec line shows before the push.
    if (args[0] === "--changed" && spawnSync(process.execPath, ["scripts/docs/check-docs.mjs"], { stdio: "inherit" }).status !== 0) process.exit(1);
    const suiteIds = args[0] === "--changed"
      ? [...localSuites(select(changed("origin/main")), execFileSync("git", ["log", "--format=%B", "origin/main..HEAD"], { encoding: "utf8" })),
        ...(prSoft("origin/main").length ? ["soft-changed"] : [])]
      : args;
    const unknown = suiteIds.filter((id) => !["smoke", "soft-changed"].includes(id) && !ids.includes(id) && !softIds.includes(id));
    if (!suiteIds.length) {
      console.log(args[0] === "--changed" ? "no suite selected for these changes" : `usage: suites.mjs <${ids.join("|")}> | --changed | --select`);
      process.exit(0);
    }
    if (unknown.length) {
      console.error(`unknown suite: ${unknown.join(", ")}`);
      process.exit(1);
    }
    await run(suiteIds).catch((error) => {
      console.error(error.message);
      process.exit(1);
    });
  }
}
