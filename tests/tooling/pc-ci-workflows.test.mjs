// Phase A of the PC runner (scripts/tooling/pc-ci/README.md): the repository variable CI_RUNNER picks the path. Unset, every PR job
// runs on ubuntu-latest and Automerge, Owner gate, Card close and the deploy jobs of ci.yml work as before; set, PR jobs run
// on the PC and the deploy workflows trigger themselves. These checks read the workflow files' job blocks.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

// With CI_RUNNER set, the nightly schedule and a run the owner's account started (and for a PR, a PR the owner opened) ask
// for their own label, which only the PC serve loop answers (runner-slot.ps1 -Serve, pick-job.mjs); Dependabot and other
// actors stay on ubuntu-latest.
const PC = "${{ vars.CI_RUNNER != '' && (github.event_name == 'schedule' || github.actor == github.repository_owner"
  + " && github.triggering_actor == github.repository_owner"
  + " && (github.event_name != 'pull_request' || github.event.pull_request.user.login == github.repository_owner))"
  + " && format('tt-pc-{0}-{1}', github.run_id, github.run_attempt) || 'ubuntu-latest' }}";
// The workflows that run only main's code ask for the PC label for a schedule, an issue event, or an owner's run on main.
const PC_MAIN = "${{ vars.CI_RUNNER != '' && github.ref == 'refs/heads/main' && (github.event_name == 'schedule'"
  + " || github.event_name == 'issues' || github.actor == github.repository_owner && github.triggering_actor == github.repository_owner)"
  + " && format('tt-pc-{0}-{1}', github.run_id, github.run_attempt) || 'ubuntu-latest' }}";
// Anchored, so an added || true or a weaker condition fails.
const OLD_PATH = /^(\$\{\{ !cancelled\(\) && )?vars\.CI_RUNNER == '' && |^vars\.CI_RUNNER == ''$/;

// Top-level keys and the two-space job blocks of a workflow file: { on, jobs: { id: { text, runsOn, if, needs } } }.
function workflow(name) {
  const text = readFileSync(`.github/workflows/${name}`, "utf8");
  const on = text.match(/^on:\n((?: {2}.*\n|\s*\n)+)/m)?.[1] ?? "";
  const body = text.split(/^jobs:\n/m)[1] ?? "";
  const jobs = {};
  for (const block of body.split(/^(?= {2}[\w-]+:\s*$)/m)) {
    const id = block.match(/^ {2}([\w-]+):/)?.[1];
    if (!id) continue;
    jobs[id] = {
      text: block,
      runsOn: block.match(/^ {4}runs-on: (.+)$/m)?.[1],
      // A folded `if: >-` joins its indented lines.
      if: (block.match(/^ {4}if: >-?\n((?: {6}.*\n)+)/m)?.[1] ?? block.match(/^ {4}if: (.+)$/m)?.[1] ?? "").replace(/\s+/g, " ").trim(),
      needs: block.match(/^ {4}needs: (.+)$/m)?.[1] ?? "",
      uses: block.match(/^ {4}uses: (.+)$/m)?.[1],
    };
  }
  return { text, on, jobs };
}

test("every other workflow the PC serves asks for the PC label only for main's code, and runs its blocks in bash", async () => {
  const { POLICY } = await import("../../scripts/tooling/pc-ci/pick-job.mjs");
  for (const path of Object.keys(POLICY).filter((p) => POLICY[p].main)) {
    const name = path.split("/").pop();
    const { text, jobs } = workflow(name);
    assert.match(text, /^defaults:\n {2}run:\n {4}shell: bash$/m, `${name}: bash run blocks`);
    for (const [id, job] of Object.entries(jobs)) if (!job.uses) assert.equal(job.runsOn, PC_MAIN, `${name} ${id}`);
  }
  // Not served on the PC: an Ubuntu-only job, and the old merge path that skips while CI_RUNNER is set.
  for (const name of ["cms-variants.yml", "automerge.yml", "owner-gate.yml", "card-close.yml"]) {
    assert.equal(POLICY[`.github/workflows/${name}`], undefined, name);
  }
});

test("ci.yml: every job that runs PR code takes its runner from CI_RUNNER, ubuntu-latest when unset", () => {
  const { jobs } = workflow("ci.yml");
  // The matrix suite job adds -heavy for every suite but fast, so the PC can cap browser suites (pick-job.mjs maxHeavy).
  const HEAVY_PC = PC.replace("format('tt-pc-{0}-{1}', github.run_id, github.run_attempt)",
    "format('tt-pc-{0}-{1}{2}', github.run_id, github.run_attempt, matrix.suite != 'fast' && '-heavy' || '')");
  assert.equal(jobs.suite?.runsOn, HEAVY_PC, "suite");
  for (const id of ["select", "red-before", "evidence", "lint-types", "static-release"]) assert.equal(jobs[id]?.runsOn, PC, id);
  for (const job of Object.values(jobs)) assert.ok(job.runsOn === PC || job.runsOn === HEAVY_PC || job.uses, "no other runner in ci.yml");
});

test("docs.yml: qa-docs takes the same runner rule as the PR jobs of ci.yml", () => {
  assert.equal(workflow("docs.yml").jobs["qa-docs"].runsOn, PC);
});

test("ci.yml: a CMS content run skips the suites and deploys staging through content-deploy only", () => {
  const { jobs } = workflow("ci.yml");
  for (const id of ["select", "suite", "red-before", "evidence", "static-release", "soft", "soft-report"]) assert.match(jobs[id].if, /inputs\.content != true/, id);
  const content = jobs["content-deploy"];
  assert.match(content.if, /inputs\.content == true && github\.ref == 'refs\/heads\/main'/);
  assert.equal(content.needs, "");
  assert.equal(content.uses, "./.github/workflows/deploy-demo.yml");
  assert.match(content.text, /content: true/);
  assert.match(content.text, /target: staging/);
  assert.match(jobs["deploy-demo"].if, OLD_PATH);
  assert.doesNotMatch(jobs["deploy-demo"].if, /inputs\.content == true/);
  assert.match(jobs["deploy-admin"].if, OLD_PATH);
  assert.equal(jobs["cms-cron"], undefined);
  assert.equal(jobs["nightly-card"], undefined);
});

test("the old merge and card path runs only while CI_RUNNER is unset", () => {
  for (const name of ["automerge.yml", "owner-gate.yml", "card-close.yml"]) {
    const { jobs } = workflow(name);
    for (const [id, job] of Object.entries(jobs)) assert.match(job.if, OLD_PATH, `${name} ${id}`);
  }
});

test("artifacts: evidence and failure files kept 3 days, timings 7, and a full artifact store never fails a job", () => {
  const { text } = workflow("ci.yml");
  const uploads = text.split(/\n {6}- /).filter((step) => step.includes("actions/upload-artifact"));
  assert.equal(uploads.length, 4);
  for (const step of uploads) {
    assert.match(step, /continue-on-error: true/);
    const days = Number(step.match(/retention-days: (\d+)/)[1]);
    assert.equal(days, /(suite|soft)-timing/.test(step) ? 7 : 3, step);
  }
});

test("nightly-report.yml runs only on its schedule and holds the two nightly jobs", () => {
  const { on, jobs } = workflow("nightly-report.yml");
  assert.equal(on.trim(), 'schedule:\n    - cron: "0 23 * * *"');
  assert.deepEqual(Object.keys(jobs), ["cms-cron", "nightly-card"]);
  assert.equal(jobs["nightly-card"].needs, "cms-cron");
  assert.match(jobs["nightly-card"].if, /always\(\)/);
});

test("deploy-admin.yml: no push trigger; nightly, dispatch, or called by ci.yml with called: true", () => {
  const { on, jobs } = workflow("deploy-admin.yml");
  assert.doesNotMatch(on, /^ {2}push:/m);
  assert.match(on, /cron: "0 20 \* \* \*"/);
  assert.match(on, /^ {2}workflow_dispatch:/m);
  assert.match(on, /called:\n\s+type: boolean\n\s+default: true/);
  assert.match(jobs.deploy.if, /^inputs\.called \|\| \(vars\.CI_RUNNER != '' && github\.ref == 'refs\/heads\/main'\)$/);
});

test("deploy-demo.yml: push with paths, weekly and batched schedules; skipped runs never enter the deploy queue", () => {
  const { text, on, jobs } = workflow("deploy-demo.yml");
  assert.match(on, /^ {2}push:\n {4}branches: \[main\]\n {4}paths:/m);
  assert.match(on, /cron: "0 21 \* \* 0"/);
  assert.match(on, /cron: "0 \*\/6 \* \* \*"/);
  assert.doesNotMatch(text.split(/^jobs:/m)[0], /^concurrency:/m, "concurrency is per job, so a skipped run cancels nothing");
  assert.match(jobs.deploy.text, /^ {4}concurrency:/m);
  assert.match(jobs.deploy.if, /inputs\.target != ''/);
  assert.match(jobs.deploy.if, /vars\.CI_RUNNER != '' && github\.ref == 'refs\/heads\/main'/);
  assert.match(jobs.deploy.if, /vars\.STAGING_DEPLOY/);
});

test("deploy-demo.yml: test products are on for staging only", () => {
  const { jobs } = workflow("deploy-demo.yml");
  assert.deepEqual([...jobs.deploy.text.matchAll(/TT_TEST_CARDS: (.*)/g)].map(([, value]) => value),
    ["${{ (inputs.target || 'staging') == 'staging' && '1' || '' }}"]);
});

test("deploy-demo.yml: the HUD is on for staging only", () => {
  const { jobs } = workflow("deploy-demo.yml");
  assert.deepEqual([...jobs.deploy.text.matchAll(/TT_STAGING_HUD: (.*)/g)].map(([, value]) => value),
    ["${{ (inputs.target || 'staging') == 'staging' && '1' || '' }}"]);
});

test("release.yml: the release waits for check-main, which reads static-release on the commit", () => {
  const { jobs } = workflow("release.yml");
  assert.equal(jobs.release.needs, "check-main");
  assert.match(jobs["check-main"].text, /check-runs\?check_name=static-release/);
  assert.match(jobs["check-main"].text, /checks: read/);
});

test("release.yml: staging builds again after a checked release, red or green, and only that job may dispatch", () => {
  const { text, jobs } = workflow("release.yml");
  assert.equal(jobs["refresh-staging"].if, "${{ !cancelled() && needs.check-main.result == 'success' }}");
  assert.match(jobs["refresh-staging"].text, /^ {4}continue-on-error: true$/m);
  assert.equal(text.match(/actions: write/g).length, 1);
  assert.match(jobs["refresh-staging"].text, /actions: write/);
});
