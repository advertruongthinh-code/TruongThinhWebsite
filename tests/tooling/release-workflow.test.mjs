// The checks of a release from the CMS (docs/designs/cms/cms-data.md R6): the shell steps of release.yml, deploy-demo.yml and rollback.yml, run
// with a fake curl and gh. The admin Worker reads the step names as the reason of a stop.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import test from "node:test";
import { findBash } from "./find-bash.mjs";
import { gitRepo } from "./git-fixture.mjs";

const read = (file) => readFileSync(new URL(`../../.github/workflows/${file}`, import.meta.url), "utf8");
// The run block of the step that starts with `head`.
function script(file, head) {
  const step = read(file).split(/\n {6}- /).find((text) => text.startsWith(head));
  assert.ok(step, `${file}: ${head}`);
  return step.split("run: |\n")[1].split(/\n(?= {0,8}\S)/)[0];
}
const bash = (code, env, options = {}) => {
  const { status, stdout } = spawnSync(findBash(), ["-eo", "pipefail", "-c", code], { env: { PATH: process.env.PATH, ...env }, encoding: "utf8", ...options });
  return { ok: status === 0, stdout };
};
const [CODE, OLD_CODE, OTHER] = ["a", "b", "c"].map((letter) => letter.repeat(40));
const [CONTENT, NEW_CONTENT] = ["1", "2"].map((digit) => digit.repeat(64));

test("inputs: both or none, well formed, and none only while the live site is built from the repo", () => {
  const inputs = (COMMIT, SNAPSHOT_ID, CMS_SNAPSHOT_URL) => bash(script("release.yml", "name: inputs\n"), { COMMIT, SNAPSHOT_ID, CMS_SNAPSHOT_URL }).ok;
  assert.equal(inputs("", "", ""), true);
  assert.equal(inputs("", "", "https://cms/snapshot"), false, "a repo build would put old content over the CMS content");
  assert.equal(inputs(CODE, CONTENT, "https://cms/snapshot"), true);
  assert.equal(inputs(CODE, CONTENT, ""), false, "no snapshot to build from");
  for (const [commit, snapshot] of [[CODE, ""], ["", CONTENT], ["main", CONTENT], [`${CODE}; id`, CONTENT], [CODE, "x"], [`${CODE}\nx`, CONTENT]]) {
    assert.equal(inputs(commit, snapshot, "https://cms/snapshot"), false, `${commit} ${snapshot}`);
  }
});

test("approval: only a run without inputs waits for the owner, and not once the CMS is on", () => {
  const job = read("release.yml").match(/\n {2}check-main:\n((?: {4}.*\n)+)/)[1];
  // An Actions expression of ==, && and || reads the same in JS.
  const environment = new Function("inputs", "vars", `return ${job.match(/^ {4}environment: \$\{\{ (.+) \}\}$/m)[1]}`);
  const run = (commit, snapshot_id, CMS_SNAPSHOT_URL) => environment({ commit, snapshot_id }, { CMS_SNAPSHOT_URL });
  assert.equal(run("", "", ""), "production");
  assert.notEqual(run(CODE, CONTENT, "https://cms/snapshot"), "production", "staff release content without waiting");
  assert.notEqual(run("", "", "https://cms/snapshot"), "production", "it stops at inputs; waiting would hold back the releases of the CMS");
  // The deploy waits for this job, so nothing reaches the live site before the approval.
  assert.match(read("release.yml"), /\n {2}release:\n {4}needs: check-main\n/);
});

test("staging-changed: the snapshot of staging, on the code of staging or of the live site", () => {
  const check = (COMMIT, SNAPSHOT_ID, staging, live, text = JSON.stringify) => bash(`curl() { case "\${@: -1}" in https://staging/*) printf %s "$STAGING";; *) [ -n "$LIVE" ] && printf %s "$LIVE";; esac; }\n${script("release.yml", "name: staging-changed\n")}`,
    { COMMIT, SNAPSHOT_ID, STAGING_ORIGIN: "https://staging", CMS_ACCESS_CLIENT_ID: "id", CMS_ACCESS_CLIENT_SECRET: "secret", STAGING: text(staging), LIVE: live ? JSON.stringify(live) : "" }).ok;
  const staging = { commit: CODE, snapshotId: CONTENT };
  const live = { commit: OLD_CODE, snapshotId: null };
  assert.equal(check(CODE, CONTENT, staging, null), true, "content and code; the live site is not asked");
  assert.equal(check(OLD_CODE, CONTENT, staging, live), true, "content only");
  assert.equal(check(OTHER, CONTENT, staging, live), false, "code nobody runs");
  assert.equal(check(OLD_CODE, CONTENT, staging, null), false, "the live site does not answer");
  assert.equal(check(CODE, NEW_CONTENT, staging, live), false, "staging shows other content");
  assert.equal(check(CODE, CONTENT, { commit: CODE, snapshotId: null }, live), false, "staging is built from the repo");
  const login = check(CODE, CONTENT, "<html>", live, String);
  assert.equal(login, false, "an Access login page");
});

test("ci-red: one green run is enough for a CMS release, the latest must be green without inputs", () => {
  const check = (COMMIT, conclusions) => {
    // Ids 9, 10, 11 sort wrong as text.
    const runs = conclusions.map((conclusion, index) => ({ id: index + 9, app: { slug: "github-actions" }, conclusion }));
    const answer = (list) => JSON.stringify({ check_runs: list });
    // Two pages, newest run first, as GitHub answers --paginate.
    const pages = [answer(runs.slice(-1)), answer(runs.slice(0, -1).reverse())].join("\n");
    return bash(`gh() { [ "$2" = --paginate ] && printf %s "$ANSWER" | jq -r "\${@: -1}"; }\n${script("release.yml", "name: ci-red\n")}`, { COMMIT, ANSWER: pages, GITHUB_REPOSITORY: "o/r", GITHUB_SHA: OTHER });
  };
  for (const [conclusions, latest, once] of [[["success"], true, true], [["success", "failure"], false, true], [["failure", "success"], true, true],
    [["success", "skipped"], true, true], [["success", null], false, true], [["failure"], false, false], [["skipped"], false, false], [[], false, false]]) {
    assert.equal(check("", conclusions).ok, latest, `no input: ${conclusions}`);
    assert.equal(check(CODE, conclusions).ok, once, `input: ${conclusions}`);
  }
  assert.match(check(CODE, ["success"]).stdout, new RegExp(`static-release on ${CODE}`));
  assert.match(check("", ["success"]).stdout, new RegExp(`static-release on ${OTHER}`));
});

test("deploy-demo.yml: a release builds the named commit of main, stops on other content, and never goes to staging", (t) => {
  const repo = gitRepo(t, "tt-release-");
  const old = repo.run("rev-parse", "HEAD");
  repo.commit("a.txt", "a", "new code");
  repo.run("update-ref", "refs/remotes/origin/main", "HEAD");
  const side = repo.run("commit-tree", "HEAD^{tree}", "-m", "not on main");
  const head = repo.run("rev-parse", "HEAD");
  const ref = (RELEASE_COMMIT) => {
    repo.run("checkout", "-q", "--detach", head);
    const { ok } = bash(script("deploy-demo.yml", "id: ref\n"), { RELEASE_COMMIT, CONTENT: "false", GITHUB_SHA: head, GITHUB_OUTPUT: "/dev/null" }, { cwd: repo.dir });
    return ok && repo.run("rev-parse", "HEAD");
  };
  assert.equal(ref(""), head);
  assert.equal(ref(old), old);
  assert.equal(ref(side), false);
  assert.equal(ref("HEAD"), false);

  const same = (WANTED, FOUND) => bash(script("deploy-demo.yml", "name: snapshot-changed\n"), { WANTED, FOUND }).ok;
  assert.equal(same(CONTENT, CONTENT), true);
  assert.equal(same(CONTENT, NEW_CONTENT), false);
  assert.equal(same(CONTENT, ""), false, "no snapshot was read");

  const target = (TARGET, CONTENT_RUN, RELEASE, { half = "false", attempt = "1" } = {}) => bash(script("deploy-demo.yml", "env:\n          CONTENT: ${{ inputs.content }}\n          RELEASE:"), { TARGET, CONTENT: CONTENT_RUN, RELEASE, HALF: half, GITHUB_RUN_ATTEMPT: attempt }).ok;
  assert.equal(target("production", "false", CODE), true);
  assert.equal(target("staging", "false", CODE), false);
  assert.equal(target("staging", "true", ""), true);
  assert.equal(target("production", "false", CODE, { half: "true" }), false, "one of the two inputs is missing");
  assert.equal(target("production", "false", CODE, { attempt: "2" }), false, "a re-run skips the checks of release.yml");
  assert.equal(target("staging", "false", "", { attempt: "2" }), true);
});

test("rollback.yml: staging or the live site, only one of its latest deployments, and no re-run on the live site", () => {
  const VERSION = "00000001-aaaa-4bbb-8ccc-000000000001";
  const rollback = (TARGET, GITHUB_RUN_ATTEMPT = "1", VERSION_ID = VERSION) => {
    const fake = `mkdir() { :; }; pnpm() { shift; if [ "$1" != deployments ]; then echo "ran $*"; elif [[ "$*" == *" --env=$WORKER --json" ]]; then echo "{\\"id\\":\\"${VERSION}\\"}"; fi; }; cd "$(mktemp -d)"; command mkdir .tmp\n`;
    return bash(fake + script("rollback.yml", "shell: bash\n"), { TARGET, GITHUB_RUN_ATTEMPT, VERSION_ID, WORKER: TARGET === "production" ? "production" : "" });
  };
  assert.equal(rollback("staging").stdout, `ran rollback ${VERSION} --config wrangler.static.toml --env= --message CMS rollback\n`);
  assert.equal(rollback("production").stdout, `ran rollback ${VERSION} --config wrangler.static.toml --env=production --message CMS rollback\n`);
  assert.equal(rollback("staging", "2").ok, true);
  for (const refused of [rollback("production", "2"), rollback("live"), rollback("production", "1", VERSION.replace("1", "2")), rollback("production", "1", "x")]) assert.deepEqual([refused.ok, refused.stdout.includes("ran")], [false, false]);
  const file = read("rollback.yml");
  assert.ok(file.includes("          TARGET: ${{ inputs.target || 'staging' }}\n"));
  assert.ok(file.includes("\nrun-name: Rollback ${{ inputs.target || 'staging' }}\n"), "build-status tells the two sites apart by it");
  // The live site shares the queue of release.yml and waits; staging takes the place of a running deploy.
  assert.ok(file.includes("  group: ${{ inputs.target == 'production' && 'release-site' || 'deploy-staging' }}\n  cancel-in-progress: ${{ inputs.target != 'production' }}\n"));
  assert.match(file, /\n {2}refresh-staging:\n {4}needs: rollback\n {4}if: inputs\.target == 'production'\n/);
});

test("both inputs reach the deploy, the stops run for every CMS release, and releases queue before they check", () => {
  const release = read("release.yml");
  const deploy = read("deploy-demo.yml");
  assert.match(release, /\n {4}with:\n {6}target: production\n {6}commit: \$\{\{ inputs\.commit \}\}\n {6}snapshot_id: \$\{\{ inputs\.snapshot_id \}\}\n/);
  assert.match(release, /name: staging-changed\n {8}if: inputs\.commit != ''\n/);
  assert.match(deploy, /name: snapshot-changed\n {8}if: inputs\.snapshot_id != ''\n/);
  assert.ok(deploy.includes("HALF: ${{ (inputs.commit == '') != (inputs.snapshot_id == '') }}\n"));
  assert.match(release, /\nconcurrency:\n {2}group: release-site\n {2}cancel-in-progress: false\n/);
});

test("a build that fails leaves the site as it is: no check may be skipped, the upload comes after them all, and no marker follows a failed upload", () => {
  const steps = read("deploy-demo.yml").split(/\n {4}steps:\n/).at(-1).split(/^ {6}- /m).slice(1);
  const at = (text) => { const found = steps.flatMap((step, index) => (step.includes(text) ? [index] : [])); assert.equal(found.length, 1, text); return found[0]; };
  const upload = at("demo:wrangler deploy ");
  for (const text of ["scripts/cms/fetch-snapshot.mjs", "pnpm qa:content", "pnpm prepare:site", "pnpm search:index", "pnpm qa:static"]) {
    assert.ok(at(text) < upload, text);
    assert.ok(!steps[at(text)].includes("continue-on-error"), text);
  }
  // GitHub skips every step after a failed one, unless its condition asks for the failure.
  for (const step of steps) assert.doesNotMatch(step.match(/^ *if: .*$/m)?.[0] ?? "", /always\(|failure\(|cancelled\(/, step);
  assert.ok(at("scripts/cms/write-deploy-marker.mjs") > upload, "the CMS lists a deployment that is up");

  const run = (index, fails, env = {}) => bash(`cd "$(mktemp -d)"; mkdir -p .site-output .tmp; pnpm() { echo "ran $*"; [[ "$*" != *"${fails}"* ]]; }\n${steps[index].split("run: |\n")[1]}`, { TARGET: "staging", ...env });
  const build = at("pnpm prepare:site");
  assert.deepEqual(run(build, "nothing"), { ok: true, stdout: "ran qa:content\nran prepare:site\n" });
  assert.deepEqual(run(build, "qa:content"), { ok: false, stdout: "ran qa:content\n" });
  assert.equal(run(build, "prepare:site").ok, false);
  assert.equal(run(upload, "nothing").ok, true);
  assert.equal(run(upload, "demo:wrangler").ok, false, "tee must not hide the failure");
});
