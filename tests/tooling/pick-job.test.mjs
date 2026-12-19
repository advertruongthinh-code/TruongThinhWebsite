// runner-slot.ps1 -Serve asks pick-job.mjs which queued job the PC takes next (scripts/tooling/pc-ci/README.md "Runner trên PC"):
// only jobs labelled with their own run's tt-pc label, only runs of ci.yml or docs.yml in this repository that the owner's
// account started, and for a PR only one the owner opened.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { pickJob, refusal, runLabel } from "../../scripts/tooling/pc-ci/pick-job.mjs";

const REPO = "advertruongthinh-code/TruongThinhWebsite";
const OWNER = "advertruongthinh-code";
const ctx = { repo: REPO, owner: OWNER };
const run = (extra = {}) => ({
  id: 100, run_attempt: 1, path: ".github/workflows/ci.yml", event: "pull_request", head_branch: "claude/x", pr_author: OWNER,
  repository: { full_name: REPO }, head_repository: { full_name: REPO }, actor: { login: OWNER }, triggering_actor: { login: OWNER },
  jobs: [{ id: 1, name: "select", status: "queued", labels: ["tt-pc-100-1"], created_at: "2026-12-12T01:00:00Z" }],
  ...extra,
});

test("the label carries the run id and attempt", () => {
  assert.equal(runLabel({ id: 42, run_attempt: 3 }), "tt-pc-42-3");
});

test("a queued job of an owner's run with its own label is taken", () => {
  assert.deepEqual(pickJob({ ...ctx, runs: [run()] }), { job: { run_id: 100, job_id: 1, name: "select", label: "tt-pc-100-1", heavy: false }, refused: [] });
});

test("a job another slot claimed is skipped, so two slots never start runners for the same job", () => {
  const later = run({ id: 101, jobs: [{ id: 2, name: "fast", status: "queued", labels: ["tt-pc-101-1"], created_at: "2026-12-12T01:05:00Z" }] });
  assert.equal(pickJob({ ...ctx, runs: [run(), later], claimed: [1] }).job.job_id, 2);
  assert.equal(pickJob({ ...ctx, runs: [run(), later], claimed: ["1", "2"] }).job, null);
});

test("the oldest waiting job wins across runs", () => {
  const later = run({ id: 101, jobs: [{ id: 2, name: "fast", status: "queued", labels: ["tt-pc-101-1"], created_at: "2026-12-12T00:59:00Z" }] });
  assert.equal(pickJob({ ...ctx, runs: [run(), later] }).job.job_id, 2);
});

test("jobs that are not queued, carry other labels or another run's label are never taken", () => {
  for (const job of [
    { status: "in_progress", labels: ["tt-pc-100-1"] },
    { status: "queued", labels: ["ubuntu-latest"] },
    { status: "queued", labels: ["self-hosted", "tt-pc-100-1"] },
    { status: "queued", labels: ["tt-pc-100-2"] },
    { status: "queued", labels: ["tt-pc-999-1"] },
  ]) {
    const result = pickJob({ ...ctx, runs: [run({ jobs: [{ id: 1, name: "x", created_at: "2026-12-12T01:00:00Z", ...job }] })] });
    assert.deepEqual(result, { job: null, refused: [] }, JSON.stringify(job));
  }
});

test("untrusted runs are refused with a reason and never picked", () => {
  /** @type {[object, RegExp][]} */
  const cases = [
    [{ path: ".github/workflows/cms-variants.yml" }, /not served/],
    [{ path: ".github/workflows/automerge.yml", event: "workflow_run" }, /not served/],
    [{ path: ".github/workflows/deploy-demo.yml", event: "push" }, /only from main/],
    [{ path: ".github/workflows/release.yml", event: "workflow_dispatch", head_branch: "main", triggering_actor: { login: "someone" } }, /someone, not the owner/],
    [{ event: "schedule", head_branch: "claude/x" }, /only from main/],
    [{ event: "pull_request_target" }, /event pull_request_target/],
    [{ head_repository: { full_name: "someone/fork" } }, /not this repository/],
    [{ actor: { login: "dependabot[bot]" }, triggering_actor: { login: "dependabot[bot]" } }, /dependabot\[bot\], not the owner/],
    [{ triggering_actor: { login: "github-actions[bot]" } }, /github-actions\[bot\]/],
    [{ pr_author: "dependabot[bot]" }, /PR opened by dependabot/],
    [{ pr_author: undefined }, /PR opened by unknown/],
  ];
  for (const [extra, reason] of cases) {
    const result = pickJob({ ...ctx, runs: [run(extra)] });
    assert.equal(result.job, null, JSON.stringify(extra));
    assert.equal(result.refused.length, 1);
    assert.match(result.refused[0].reason, reason);
  }
});

test("a push, schedule or dispatch by the owner needs no PR author; names compare without case", () => {
  for (const event of ["push", "schedule", "workflow_dispatch"]) assert.equal(refusal(run({ event, head_branch: "main", pr_author: undefined }), ctx), "");
  assert.equal(refusal(run({ actor: { login: "AdverTruongThinh-Code" } }), { repo: REPO.toLowerCase(), owner: OWNER }), "");
  assert.equal(refusal(run({ path: ".github/workflows/docs.yml" }), ctx), "");
});

test("main-only workflows run from main for the owner, and a schedule or issue run of main needs no owner actor", () => {
  const bot = { actor: { login: "github-actions[bot]" }, triggering_actor: { login: "github-actions[bot]" } };
  assert.equal(refusal(run({ path: ".github/workflows/deploy-demo.yml", event: "push", head_branch: "main" }), ctx), "");
  assert.equal(refusal(run({ path: ".github/workflows/deploy-demo.yml", event: "schedule", head_branch: "main", ...bot }), ctx), "");
  assert.equal(refusal(run({ path: ".github/workflows/ci.yml", event: "schedule", head_branch: "main", ...bot }), ctx), "");
  assert.equal(refusal(run({ path: ".github/workflows/issue-label.yml", event: "issues", head_branch: "main", ...bot }), ctx), "");
  assert.match(refusal(run({ path: ".github/workflows/deploy-admin.yml", event: "push", head_branch: "main", ...bot }), ctx), /not the owner/);
});

test("deploys go before PR jobs, and PR jobs before a nightly or full dispatch", () => {
  const job = (id, created_at) => [{ id, name: `j${id}`, status: "queued", labels: [`tt-pc-${id}-1`], created_at }];
  const nightly = run({ id: 1, event: "schedule", head_branch: "main", jobs: job(1, "2026-12-12T00:00:00Z") });
  const pr = run({ id: 2, jobs: job(2, "2026-12-12T00:10:00Z") });
  const deploy = run({ id: 3, path: ".github/workflows/deploy-demo.yml", event: "push", head_branch: "main", jobs: job(3, "2026-12-12T00:20:00Z") });
  assert.equal(pickJob({ ...ctx, runs: [nightly, pr, deploy] }).job.job_id, 3);
  assert.equal(pickJob({ ...ctx, runs: [nightly, pr] }).job.job_id, 2);
  assert.equal(pickJob({ ...ctx, runs: [nightly] }).job.job_id, 1);
});

test("heavy browser suites take their own -heavy label and at most maxHeavy run at once; light jobs still fill slots", () => {
  const jobs = [
    { id: 1, name: "adv-grid", status: "queued", labels: ["tt-pc-100-1-heavy"], created_at: "2026-12-12T01:00:00Z" },
    { id: 2, name: "fast", status: "queued", labels: ["tt-pc-100-1"], created_at: "2026-12-12T01:01:00Z" },
  ];
  const first = pickJob({ ...ctx, runs: [run({ jobs })] });
  assert.deepEqual(first.job, { run_id: 100, job_id: 1, name: "adv-grid", label: "tt-pc-100-1-heavy", heavy: true });
  const capped = pickJob({ ...ctx, runs: [run({ jobs })], heavyRunning: 1, maxHeavy: 1 });
  assert.equal(capped.job.job_id, 2);
  assert.equal(capped.job.heavy, false);
  assert.equal(pickJob({ ...ctx, runs: [run({ jobs: [jobs[0]] })], heavyRunning: 2, maxHeavy: 2 }).job, null);
  assert.equal(pickJob({ ...ctx, runs: [run({ jobs: [jobs[0]] })], heavyRunning: 1, maxHeavy: 2 }).job.job_id, 1);
});

test("the CLI reads the queue on stdin and prints one JSON line", () => {
  const cli = (input) => spawnSync(process.execPath, ["scripts/tooling/pc-ci/pick-job.mjs"], { input, encoding: "utf8" });
  assert.deepEqual(JSON.parse(cli(JSON.stringify({ ...ctx, runs: [run()] })).stdout).job.label, "tt-pc-100-1");
  assert.deepEqual(JSON.parse(cli("").stdout), { job: null, refused: [] });
  assert.deepEqual(JSON.parse(cli(JSON.stringify({ ...ctx, runs: [null] })).stdout), { job: null, refused: [] });
});
