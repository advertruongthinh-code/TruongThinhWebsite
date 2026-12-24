// CI test suite manifest (docs/designs/shared/ci-test-suites.md R1, R3).
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { gitRepo } from "./git-fixture.mjs";
import { commandsOf, editedTests, manifest, missingTests, prSuites, select, SOFT_CONTEXT, softChanged, testWaiver, timingTable } from "../../scripts/ci/suites.mjs";
import { cannotBuildMain, outcome, plan } from "../../scripts/ci/red-before.mjs";

const all = Object.keys(manifest.suites).filter((id) => manifest.suites[id].tests.length && !manifest.suites[id].soft);
const commandsIn = (soft) => Object.values(manifest.suites).filter((suite) => Boolean(suite.soft) === soft).flatMap((suite) => suite.tests);
const commands = commandsIn(false);
const softCommands = commandsIn(true);
// site.e2e.cjs modes that run only in the soft gate: they assert colour or type/motion baselines only, and every page they
// open is checked for runtime errors by hard commands elsewhere.
const SOFT_ONLY_MODES = ["TT_E2E_BRAND_COLOR_ONLY"];
// Hard modes that keep owner baselines under `if (SOFT)`: each needs its soft command too, or those baselines never run.
const HARD_AND_SOFT_MODES = [
  "TT_E2E_ADVERTISING_HERO_ONLY", "TT_E2E_ADVERTISING_PROOF_ONLY", "TT_E2E_BRAND_HEADER_BBOX_ONLY", "TT_E2E_ESPACIO_TYPE_MOTION_ONLY",
  "TT_E2E_FAILOPEN_ONLY", "TT_E2E_FOOTER_ONLY", "TT_E2E_FULL_FAILURES_ONLY", "TT_E2E_HEADER_GEOMETRY_ONLY",
  "TT_E2E_HERO_INTRO_ONLY", "TT_E2E_MEDIA_FALLBACK_ONLY", "TT_E2E_STATIC_ONLY",
];

test("every e2e file belongs in exactly one place: suite, manual or pending; a soft suite may run a hard file again with TT_SOFT=1", () => {
  const files = readdirSync("tests/site").filter((f) => /\.(e2e|spec)\.c?m?js$/.test(f)).map((f) => `tests/site/${f}`);
  const site = "tests/site/site.e2e.cjs";
  // Shards of the same file (`*_SHARD=k/n`) count as one command.
  const placesIn = (list, file) => new Set(list.filter((cmd) => cmd.includes(file)).map((cmd) => cmd.replace(/\w+_SHARD=\S+ /, ""))).size;
  for (const file of files.filter((f) => f !== site)) {
    const inSuites = placesIn(commands, file);
    const places = (inSuites ? 1 : 0) + (file in manifest.manual) + manifest.pending.includes(file);
    assert.equal(places, 1, `${file}: ${places} places`);
    assert.ok(inSuites <= 1 && placesIn(softCommands, file) <= 1, `${file} is in more than one command of one gate`);
  }
  // tests/site/soft/ holds files that are all baseline (owner-approved px, type, colour, motion): soft suites only.
  const softFiles = readdirSync("tests/site/soft").filter((f) => /\.(e2e|spec)\.c?m?js$/.test(f)).map((f) => `tests/site/soft/${f}`);
  for (const file of softFiles) {
    assert.equal(placesIn(commands, file), 0, `${file} is soft only, yet a hard suite runs it`);
    assert.equal(placesIn(softCommands, file), 1, `${file}: not in exactly one soft command`);
  }
  assert.ok(!commands.some((cmd) => cmd.includes("tests/site/soft/")), "a hard suite runs a file under tests/site/soft/");
  // A hard file that keeps owner baselines under `if (SOFT)` also runs in a soft suite, or those baselines never run. A manual
  // file runs by hand only (TT_SOFT=1 there).
  for (const file of files.filter((f) => f !== site && placesIn(commands, f) && /\bSOFT\b/.test(readFileSync(f, "utf8")))) {
    assert.equal(placesIn(softCommands, file), 1, `${file} reads SOFT but no soft suite runs it`);
  }
  for (const file of readdirSync("tests/site").filter((f) => f.endsWith(".test.mjs")).map((f) => `tests/site/${f}`)) {
    if (/\bSOFT\b/.test(readFileSync(file, "utf8"))) assert.equal(placesIn(softCommands, file), 1, `${file} reads SOFT but is not in exactly one soft command`);
  }
  // site.e2e.cjs splits by mode: each mode in the source appears exactly once in a suite, manual or pending command.
  // A mode runs in one hard command, or (owner baseline) only in one soft command; a hard mode that keeps baselines under
  // `if (SOFT)` may also run in one soft command.
  const hardEntries = [...commands, ...Object.keys(manifest.manual), ...manifest.pending];
  const countOf = (list, mode) => list.filter((entry) => entry.match(/TT_E2E_\w+_ONLY/)?.[0] === mode).length;
  const softOnly = [];
  const hardAndSoft = [];
  for (const mode of new Set(readFileSync(site, "utf8").match(/TT_E2E_\w+_ONLY/g))) {
    const [hard, soft] = [countOf(hardEntries, mode), countOf(softCommands, mode)];
    assert.ok(soft <= 1 && (hard === 1 || (hard === 0 && soft === 1)), `${mode}: ${hard} hard and ${soft} soft places`);
    if (hard === 0) softOnly.push(mode);
    else if (soft) hardAndSoft.push(mode);
  }
  assert.deepEqual(softOnly.sort(), SOFT_ONLY_MODES, "a site.e2e.cjs mode with no hard command must be in SOFT_ONLY_MODES (and only those)");
  assert.deepEqual(hardAndSoft.sort(), HARD_AND_SOFT_MODES, "a mode with owner baselines under if (SOFT) keeps its soft command");
});

test("R20: a soft command runs only files under tests/site/, and fast is never soft", () => {
  for (const cmd of softCommands) {
    assert.ok(/^(\w+=[\w.,:/-]+ )*node (--test )?tests\/site\/[\w./*-]+( tests\/site\/[\w./*-]+)*$/.test(cmd) && !cmd.includes(".."), `soft command runs something outside tests/site/: ${cmd}`);
  }
  assert.ok(!manifest.suites.fast.soft, "the fast suite is never soft");
});

test("select suites by the files a PR changes", () => {
  assert.deepEqual(select(["docs/index.md", "README.md"]), []);
  assert.deepEqual(select(["AGENTS.md"]), ["fast"]);
  assert.deepEqual(select(["src/site/style.css"]), all);
  // The shared footer, the media frame and the page invariants also guard the home and detail pages.
  assert.deepEqual(select(["src/site/index.html"]), ["fast", "pages", "footer", "home", "media", "motion"]);
  assert.deepEqual(select(["src/site/residential/index.html"]), ["fast", "pages", "footer", "detail-pages", "entry", "media", "motion"]);
  assert.deepEqual(select(["src/site/masonry/skeleton-flow.mjs"]), ["fast", "adv-load", "masonry-hosts"]);
  assert.deepEqual(select(["tests/site/not-found-routes.e2e.mjs"]), ["fast", "route"]);
  assert.deepEqual(select(["tests/site/soft/glass-surface.e2e.mjs"]), ["fast"], "a soft baseline file gates nothing beyond fast (R20)");
  assert.deepEqual(select(["src/site/new-page/index.html"]), all);
  // Main: a merge with only docs runs no suite; a merge with code runs them all.
  assert.deepEqual(select(["docs/index.md"], "push"), []);
  // A directory README next to the code is documentation (docs-system R12): it runs no suite.
  assert.deepEqual(select(["src/site/masonry/README.md", "src/search/README.md"]), []);
  assert.deepEqual(select(["docs/index.md", "AGENTS.md"], "workflow_dispatch"), all);
});

test("the job summary timing table has one row per command", () => {
  const table = timingTable([{ suite: "home", cmd: "node a.mjs", seconds: 12, status: 0 }, { suite: "home", cmd: "node b.mjs", seconds: 3, status: 1 }]);
  assert.deepEqual(table.split("\n").slice(2), ["| home | 12 | PASS | `node a.mjs` |", "| home | 3 | FAIL | `node b.mjs` |"]);
});

test("red-before (R13) applies to a PR with src/site/ and test changes, unless the PR says why not", () => {
  const tests = ["tests/site/advertising-search.e2e.mjs", "tests/site/harness-input.test.mjs"];
  assert.deepEqual(plan(["src/site/search/index.mjs", ...tests, "tests/site/harness.mjs", "docs/designs/site/search-bar.md"]), { tests });
  assert.ok(plan(["src/site/search/index.mjs"]).skip);
  assert.ok(plan(["src/site/a.mjs", "tests/site/advertising-continuation.e2e.mjs"]).skip, "a manual test is run by hand");
  assert.ok(plan(["tests/site/advertising-search.e2e.mjs", "scripts/ci/suites.mjs"]).skip);
  assert.ok(plan(["src/site/a.mjs", tests[0]], "Before:\nTest đỏ trước: không áp dụng - chỉ dời code\n").skip);
  // The unfilled template line does not exempt.
  assert.deepEqual(plan(["src/site/a.mjs", tests[0]], "Test đỏ trước: không áp dụng - <lý do>"), { tests: [tests[0]] });
});

test("red-before skips only a build of main broken by the PR's own scripts/site/", () => {
  const build = new Error("Command failed: pnpm prepare:site");
  assert.ok(cannotBuildMain(build, ["scripts/site/blocks.mjs", "src/site/index.html"]));
  assert.ok(!cannotBuildMain(build, ["src/site/index.html"]), "the PR did not touch the build, so the broken build stays red");
  assert.ok(!cannotBuildMain(build, ["scripts/site/README.md"]), "a README breaks no build");
  assert.ok(!cannotBuildMain(new Error("preview did not start on http://127.0.0.1:1"), ["scripts/site/blocks.mjs"]));
});

test("red-before: a file past its cap counts as red only when one of its cases had failed", () => {
  const error = { code: "ETIMEDOUT" };
  assert.equal(outcome({ status: 0, stdout: "" }), "green");
  assert.equal(outcome({ status: 1, stdout: "" }), "red");
  assert.equal(outcome({ status: null, error, stdout: "ok 1 - a\nnot ok 2 - b\n" }), "red");
  assert.equal(outcome({ status: null, error, stdout: "ok 1 - a\n" }), "timeout");
});

// GitHub skips a job when any job it needs, directly or further up, was skipped, unless its own `if` opts out. #1068 added
// red-before (always skipped off a PR) above static-release and silently stopped every staging deploy.
test("ci.yml: a job downstream of a job that can skip runs its `if` through !cancelled() or always()", () => {
  const jobs = {};
  let name;
  for (const line of readFileSync(".github/workflows/ci.yml", "utf8").split("\n")) {
    const job = line.match(/^ {2}([\w-]+):\s*$/);
    if (job) jobs[(name = job[1])] = { needs: [], cond: null };
    const needs = name && line.match(/^ {4}needs:\s*(.+)$/);
    if (needs) jobs[name].needs = needs[1].replace(/[[\]]/g, "").split(",").map((n) => n.trim());
    const cond = name && line.match(/^ {4}if:\s*(.+)$/);
    if (cond) jobs[name].cond = cond[1];
  }
  const skippable = (id, seen = new Set()) => !seen.has(id) && (seen.add(id), jobs[id].cond !== null || jobs[id].needs.some((n) => skippable(n, seen)));
  for (const [id, job] of Object.entries(jobs)) {
    if (!job.needs.some((n) => skippable(n))) continue;
    assert.match(job.cond ?? "", /!cancelled\(\)|always\(\)/, `${id} needs a job that can skip`);
  }
  assert.ok(jobs["deploy-demo"] && jobs["static-release"], "parsed the jobs");
});

test("R4: a draft runs fast; a ready PR adds only the stable suites R3 picks; a shared file runs one smoke job", () => {
  const stable = ["footer", "detail-pages", "shell"];
  const residential = select(["src/site/residential/index.html"]);
  assert.deepEqual(prSuites(residential, stable, { draft: true }), ["fast"]);
  // entry and media are picked too but not stable: they wait for the nightly run.
  assert.deepEqual(prSuites(residential, stable), ["fast", "footer", "detail-pages"]);
  assert.deepEqual(prSuites(select(["src/site/style.css"]), stable), ["fast", "smoke"]);
  assert.deepEqual(prSuites(select(["src/site/style.css"]), []), ["fast"]);
  assert.deepEqual(prSuites(select(["docs/index.md"]), stable), []);
  assert.deepEqual(prSuites(select(["AGENTS.md"]), stable), ["fast"]);
});

test("R4: the Suite: line names suites run in full beside smoke, stable or not; a draft still runs fast only", () => {
  const shared = select(["src/site/style.css"]);
  assert.deepEqual(prSuites(shared, ["shell"], { declared: ["header", "brand", "fast", "nope"] }), ["fast", "smoke", "header", "brand"]);
  assert.deepEqual(prSuites(shared, [], { declared: ["header"] }), ["fast", "header"]);
  assert.deepEqual(prSuites(shared, ["shell"], { draft: true, declared: ["header"] }), ["fast"]);
});

test("R4: Suite: line parsing and the shared files that require it", async () => {
  const { declaredSuites, sharedFiles } = await import("../../scripts/ci/suites.mjs");
  assert.deepEqual(declaredSuites("x\nSuite: header, brand\n"), { valid: true, ids: ["header", "brand"], unknown: [] });
  assert.deepEqual(declaredSuites("Suite: không - chỉ đổi comment"), { valid: true, ids: [], unknown: [] });
  assert.equal(declaredSuites("Suite: không - <lý do>").valid, false);
  assert.deepEqual(declaredSuites("Suite: header, nope"), { valid: false, ids: [], unknown: ["nope"] });
  assert.equal(declaredSuites("Suite: fast").valid, false);
  assert.equal(declaredSuites("no line").valid, false);
  assert.deepEqual(sharedFiles(["src/site/style.css", "src/site/residential/index.html", "docs/index.md"]), ["src/site/style.css"]);
});

test("R20: a ready PR runs the soft commands of the baselines it edits, and only those", () => {
  const edits = (...soft) => (file) => soft.includes(file);
  const journey = "tests/site/about-journey.e2e.mjs"; // the file #1740 edited
  assert.deepEqual(softChanged([journey, "src/site/detail.js"], edits(journey)), [`node ${journey}`]);
  assert.deepEqual(softChanged([journey], edits()), [], "an edit away from every SOFT block runs nothing");
  assert.deepEqual(softChanged(["tests/site/soft/zalo-hover.test.mjs"], () => true), ["node --test tests/site/soft/*.test.mjs"]);
  assert.equal(softChanged(["tests/site/detail-view.e2e.mjs"], () => true).length, 3, "every shard");
  assert.deepEqual(softChanged(["tests/site/site.e2e.cjs"], () => true), ["TT_E2E_STATIC_ONLY=1 node tests/site/site.e2e.cjs"]);
  assert.deepEqual(softChanged(["src/site/style.css", "tests/site/harness.mjs"], () => true), []);
  assert.deepEqual(prSuites(["fast"], [], { soft: ["node a.mjs"] }), ["fast", "soft-changed"]);
  assert.deepEqual(prSuites(["fast"], [], { soft: ["node a.mjs"], draft: true }), ["fast"]);
});

test("R21: the tests a branch edits, hard and soft, one run each", () => {
  const detail = editedTests(["tests/site/detail-view.e2e.mjs"], () => true);
  assert.deepEqual([detail.length, detail.every(({ soft }) => soft)], [3, true], "both gates share one run with the baselines on");
  assert.deepEqual(editedTests(["tests/site/detail-view.e2e.mjs"], () => false).map(({ soft }) => soft), [false, false, false], "an edit away from SOFT stays a hard run");
  assert.deepEqual(editedTests(["tests/site/header-reel.e2e.mjs"], () => false), [{ cmd: "node --test tests/site/header-reel.e2e.mjs", soft: false }]);
  assert.deepEqual(editedTests(["tests/site/site.e2e.cjs"], () => true).map(({ cmd }) => cmd), ["TT_E2E_STATIC_ONLY=1 node tests/site/site.e2e.cjs"]);
  assert.deepEqual(editedTests(["src/site/style.css", "tests/tooling/uses.test.mjs", "docs/hooks.md"], () => true), [], "no browser test edited, nothing to prove");
});

test("R21: a green run counts only for the version and mode it ran in", () => {
  const tests = [{ cmd: "node a", soft: false }, { cmd: "node b", soft: true }];
  assert.deepEqual(missingTests(tests, "v2", { "hard node a": "v2", "hard node b": "v2" }), [tests[1]], "a hard run does not cover the baselines");
  assert.deepEqual(missingTests(tests, "v2", { "hard node a": "v1", "soft node b": "v2" }), [tests[0]], "an older version does not count");
  assert.deepEqual([testWaiver("fix: x\n\nTest chưa chạy: máy này không có WebKit"), testWaiver("Test chưa chạy: <lý do>"), testWaiver("fix: x")], [true, false, false]);
});

test("R21: the tested version follows committed code, not Markdown", (t) => {
  const { dir, commit } = gitRepo(t, "tt-tested-version-");
  const script = fileURLToPath(new URL("../../scripts/ci/suites.mjs", import.meta.url));
  const version = () => execFileSync(process.execPath, ["--input-type=module", "-e",
    `import { testedVersion } from ${JSON.stringify(pathToFileURL(script).href)}; console.log(testedVersion());`], { cwd: dir, encoding: "utf8" });
  commit("src/site/a.js", "1\n");
  const first = version();
  commit("src/site/README.md", "x\n");
  assert.equal(version(), first, "Markdown does not change a result");
  for (const file of ["src/site/a.js", "tests/site/a.e2e.mjs", "scripts/cms/assign-slots.mjs", "wrangler.toml"]) {
    const before = version();
    commit(file, `${file}\n`);
    assert.notEqual(version(), before, file);
  }
});

test("R20: every line of an if (SOFT) block is close enough to the word SOFT for a PR's diff to show it", () => {
  for (const file of readdirSync("tests/site").filter((f) => /\.(e2e|test)\.mjs$/.test(f))) {
    const lines = readFileSync(`tests/site/${file}`, "utf8").split("\n");
    const marks = lines.flatMap((line, index) => (line.includes("SOFT") ? [index] : []));
    for (const start of marks) {
      const indent = lines[start].match(/^(\s*)if \(SOFT\b.*\{\s*$/)?.[1];
      if (indent === undefined) continue;
      // A block closes with `}`, `if (SOFT) test(...` and `if (SOFT) assert(...` with `})`, both at its own indent.
      const block = /if \(SOFT[^{]*\) \{\s*$/.test(lines[start]) && !/\) \w+[.(]/.test(lines[start]);
      const end = lines.findIndex((line, index) => index > start && line.startsWith(`${indent}}`) && line.startsWith(`${indent}})`) !== block);
      for (let at = start; at <= end; at += 1) {
        assert.ok(marks.some((mark) => Math.abs(mark - at) <= SOFT_CONTEXT), `${file}:${at + 1} is over ${SOFT_CONTEXT} lines from SOFT: split the block or raise SOFT_CONTEXT`);
      }
    }
  }
});

test("R4: smoke runs each listed suite's smoke command once, unknown ids dropped", () => {
  assert.deepEqual(commandsOf("smoke", ["footer", "nope", "shell"]).map(({ suite }) => suite), ["footer", "shell"]);
  assert.equal(commandsOf("smoke", ["footer"])[0].cmd, manifest.suites.footer.smoke);
  // The detail-view shards share one quick command.
  assert.equal(commandsOf("smoke", ["adv-view-1", "adv-view-2", "adv-view-3"]).length, 1);
  // A suite without a smoke command uses its first one.
  assert.equal(commandsOf("smoke", ["masonry-hosts"])[0].cmd, manifest.suites["masonry-hosts"].tests[0]);
  // `"smoke": false` keeps a suite out of the smoke job; the nightly run still has it.
  assert.deepEqual(commandsOf("smoke", ["cms-editor"]), []);
  assert.equal(commandsOf("cms-editor").length, 1);
  assert.deepEqual(commandsOf("route").map(({ cmd }) => cmd), manifest.suites.route.tests);
});

test("R1: a smoke command runs a test file of its own suite", () => {
  for (const [id, suite] of Object.entries(manifest.suites).filter(([, entry]) => entry.smoke)) {
    const file = suite.smoke.match(/tests\/site\/[\w.-]+/)?.[0];
    assert.ok(file && suite.tests.some((cmd) => cmd.includes(file)), `${id}: smoke ${suite.smoke}`);
    const name = suite.smoke.match(/^CASE=(\S+)/)?.[1];
    if (name) assert.ok(readFileSync(file, "utf8").includes(`caseRun("${name}"`), `${id}: ${file} has no case ${name}`);
  }
});

test("R4: the smoke job installs Chromium only, so no smoke command asks for another engine", () => {
  // shortcut: reads the command text only, so a script defaulting to WebKit (detail-view, random-browse) passes unpinned, scan file defaults if one turns the smoke job red.
  const other = commandsOf("smoke").filter(({ cmd }) => /webkit|firefox|--project=(?!chromium)/i.test(cmd));
  assert.deepEqual(other.map(({ suite, cmd }) => `${suite}: ${cmd}`), [], "give the suite a Chromium `smoke` command in tests/ci-suites.json");
});

test("R9: a red command green on its rerun reads FLAKY and still counts as red", async () => {
  const { resultOf, flakyAnnotation } = await import("../../scripts/ci/suites.mjs");
  assert.equal(resultOf({ status: 0 }), "PASS");
  assert.equal(resultOf({ status: 1 }), "FAIL");
  assert.equal(resultOf({ status: 1, rerunStatus: 1 }), "FAIL");
  assert.equal(resultOf({ status: 1, rerunStatus: 0 }), "FLAKY");
  assert.match(timingTable([{ suite: "adv-grid", cmd: "node x", seconds: 3, status: 1, rerunStatus: 0 }]), /\| adv-grid \| 3 \| FLAKY \| `node x` \|/);
  assert.equal(flakyAnnotation("adv-grid", "node x"), "::warning title=flaky::flaky: adv-grid: node x");
});

test("R4: qa:suite --changed runs the PR's set when a Suite: line names suites", async () => {
  const { localSuites, select } = await import("../../scripts/ci/suites.mjs");
  const all = select(["src/site/style.css"]);
  assert.deepEqual(localSuites(all, "Suite: header"), ["fast", "smoke", "header"]);
  assert.deepEqual(localSuites(all, "Suite: không - chỉ đổi comment"), ["fast", "smoke"]);
  assert.deepEqual(localSuites(all, ""), all);
});

test("R20: the soft report names a newly drifted command and the PRs that may have caused it", async () => {
  const { driftLines, softReport } = await import("../../scripts/ci/soft-report.mjs");
  const cmd = "node tests/site/about-journey.e2e.mjs"; // soft-pages: its specs own src/site/detail.js
  const row = (status) => [{ suite: "soft-pages", cmd, status, rerunStatus: status }];
  const green = softReport(row(0), "", ["soft-pages"], { sha: "a".repeat(40) });
  assert.match(green, /^Commit: a{40}$/m);
  const prs = [{ number: 1740, files: ["src/site/detail.js"] }, { number: 1713, files: ["src/site/motion.js"] }, { number: 1744, files: ["AGENTS.md"] }];
  const drift = driftLines(row(1), green, prs);
  assert.deepEqual(drift, [`- \`${cmd}\`: chạm file của bộ #1740; qua file dùng chung #1713`]);
  const red = softReport(row(1), "", ["soft-pages"], { drift });
  assert.ok(red.includes(drift[0]));
  assert.deepEqual(driftLines(row(1), red, []), drift, "the suspects stay while the command is red");
  assert.deepEqual(driftLines(row(0), red, []), [], "a command that matches again drops out");
  // A night without results neither drops a known drift nor hides a new one.
  assert.deepEqual(driftLines([], red, []), drift);
  assert.equal(driftLines(row(1), softReport([], "", ["soft-pages"]), prs)[0], drift[0]);
  assert.deepEqual(driftLines(row(1), green, null), [`- \`${cmd}\`: chưa rõ PR`], "git failed or no commit to compare with");
  assert.deepEqual(driftLines(row(1), softReport(row(1), "", ["soft-pages"]), prs), [], "red before this report existed");
  assert.match(driftLines(row(1), green, [{ number: 9, files: ["tests/site/about-journey.e2e.mjs"] }])[0], /#9$/, "the test itself changed");
});

test("R20: soft suites run nightly only, report, and never count as red", async () => {
  const { softIds } = await import("../../scripts/ci/suites.mjs");
  const { softReport, MARKER } = await import("../../scripts/ci/soft-report.mjs");
  const { redSuites } = await import("../../scripts/ci/nightly-card.mjs");
  assert.ok(softIds.length > 0 && softIds.every((id) => !all.includes(id)), "soft suites are not hard suites");
  assert.ok(!select(["src/site/style.css"]).some((id) => softIds.includes(id)), "no PR selects a soft suite");
  assert.ok(!all.some((id) => id.startsWith("soft")), "a hard suite named soft* would be hidden from nightly reds");
  const [shell, detail] = ["soft-shell", "soft-detail"].map((id) => manifest.suites[id].tests[0]);
  const report = softReport([{ suite: "soft-shell", cmd: shell, status: 0 }, { suite: "soft-detail", cmd: detail, status: 1, rerunStatus: 1 },
    { suite: "soft-shell", cmd: "node x | @someone", status: 1 }], "", ["soft-shell", "soft-detail", "soft-advertising"]);
  assert.ok(report.startsWith(MARKER) && /1 lệnh lệch baseline, 1 bộ không chạy/.test(report), report);
  assert.match(report, /\| soft-detail \| FAIL \|/);
  assert.match(report, /\| soft-advertising \| KHÔNG CHẠY \|/, "a suite with no timings is reported, never counted as a match");
  assert.ok(!report.includes("@someone"), "a command outside the manifest is not printed");
  assert.match(softReport([], "", ["soft-shell"]), /1 bộ không chạy/, "no artifact at all is not a match");
  assert.deepEqual(redSuites([{ name: "soft soft-detail", conclusion: "failure" }, { name: "soft-report", conclusion: "failure" }, { name: "home", conclusion: "failure" }]), ["home"]);
  const ci = readFileSync(".github/workflows/ci.yml", "utf8");
  const release = ci.slice(ci.indexOf("\n  static-release:"));
  assert.ok(!/needs: \[[^\]]*\bsoft\b/.test(release.split("\n").find((line) => line.includes("needs:"))), "static-release does not wait for the soft gate");
});
