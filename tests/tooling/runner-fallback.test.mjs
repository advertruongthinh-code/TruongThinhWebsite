// Runner fallback (card #1670): when GitHub refuses CI jobs for billing, merge-gate's round moves CI to the PC and re-runs
// them; a new month moves it back; a lost PC runner is re-run once. Each case runs a round against an in-memory GitHub and
// asserts the API writes, not the source text.
import assert from "node:assert/strict";
import { test } from "node:test";
import { classify, fallbackRound } from "../../scripts/ci/runner-fallback.mjs";

const DEC = Date.parse("2026-12-20T15:00:00Z");
const JAN = Date.parse("2027-01-01T01:00:00Z");
const refusedJob = { id: 11, conclusion: "failure", runner_name: "", steps: [], labels: ["ubuntu-latest"] };
const realRed = { id: 12, conclusion: "failure", runner_name: "GitHub Actions 3", steps: [{ name: "test" }], labels: ["ubuntu-latest"] };
const lostJob = { id: 13, conclusion: "cancelled", runner_name: "tt-pc-1", steps: [{ name: "test" }], labels: ["tt-pc-50-1"] };
const BILL = "The job was not started because recent account payments have failed or your spending limit needs to be increased.";
const LOSS = "The self-hosted runner: tt-pc-1 lost communication with the server.";

function fakeGitHub(options = {}) {
  const s = {
    vars: /** @type {Record<string, string>} */ ({}), status: 201,
    runs: [{ id: 50, run_attempt: 1, path: ".github/workflows/ci.yml", conclusion: "failure", head_branch: "claude/x", workflow_id: 7 }],
    jobs: [refusedJob, realRed], notes: { 11: BILL, 12: "Process completed with exit code 1.", 13: LOSS }, newest: 50, checks: 200, badRun: 0, private: true, ...options,
  };
  const calls = [];
  /** @param {string} method @param {string} path @param {{ body?: any }} [options] */
  const api = async (method, path, { body } = {}) => {
    const p = new URL(path, "http://x").pathname;
    let m;
    if (method !== "GET") calls.push({ method, path: p, body });
    if (method === "GET" && (m = p.match(/^\/repos\/o\/r\/actions\/variables\/(\w+)$/))) return s.vars[m[1]] ? { status: 200, data: { value: s.vars[m[1]] } } : { status: 404, data: {} };
    if (method === "GET" && p === "/repos/o/r") return { status: 200, data: { private: s.private } };
    if (method === "GET" && p === "/repos/o/r/actions/runs") return { status: 200, data: { workflow_runs: s.runs.map((run) => ({ head_repository: { full_name: "o/r" }, actor: { login: "o" }, triggering_actor: { login: "o" }, ...run })) } };
    if (method === "GET" && (m = p.match(/\/actions\/runs\/(\d+)\/attempts\/\d+\/jobs$/))) return Number(m[1]) === s.badRun ? { status: 502, data: null } : { status: 200, data: { jobs: s.jobs } };
    if (method === "GET" && (m = p.match(/\/check-runs\/(\d+)\/annotations$/))) return s.checks === 200 ? { status: 200, data: [{ message: s.notes[m[1]] ?? "" }] } : { status: s.checks, data: {} };
    if (method === "GET" && /\/actions\/workflows\/\d+\/runs$/.test(p)) return { status: 200, data: { workflow_runs: [{ id: s.newest }] } };
    if (method === "POST" && p === "/repos/o/r/actions/variables") { if (s.status < 400) s.vars[body.name] = body.value; return { status: s.status, data: {} }; }
    if (method === "PATCH" && (m = p.match(/variables\/(\w+)$/))) { s.vars[m[1]] = body.value; return { status: 204, data: null }; }
    if (method === "DELETE" && (m = p.match(/variables\/(\w+)$/))) { const had = m[1] in s.vars; delete s.vars[m[1]]; return { status: had ? 204 : 404, data: null }; }
    if (method === "POST" && /\/rerun-failed-jobs$/.test(p)) return { status: s.status, data: {} };
    throw new Error(`unexpected ${method} ${p}`);
  };
  const files = {};
  const store = { read: (name, fallback) => files[name] ?? fallback, write: (name, data) => { files[name] = data; }, exists: (name) => name in files };
  const logs = [];
  return { s, calls, files, ctx: { api, store, now: DEC, repo: "o/r", log: (line) => logs.push(line) }, logs };
}

test("classify keeps only billing refusals and lost PC runners", () => {
  const notes = { 11: BILL, 12: BILL, 13: LOSS, 14: "Process completed with exit code 1." };
  const neverStartedOther = { ...refusedJob, id: 14 };
  const cancelledHosted = { ...lostJob, id: 15, labels: ["ubuntu-latest"] };
  assert.deepEqual(classify([refusedJob, realRed, lostJob, neverStartedOther, cancelledHosted], { ...notes, 15: LOSS }), { refused: [11], lost: [13] });
});

test("a billing refusal moves CI to the PC and re-runs the failed jobs once per round", async () => {
  const { s, calls, files, ctx } = fakeGitHub();
  await fallbackRound(ctx);
  assert.deepEqual(calls.map((c) => `${c.method} ${c.path} ${c.body?.name ?? ""}=${c.body?.value ?? ""}`), [
    "POST /repos/o/r/actions/variables CI_RUNNER_SINCE=2026-12",
    "POST /repos/o/r/actions/variables CI_RUNNER=pc",
    "POST /repos/o/r/actions/runs/50/rerun-failed-jobs =",
  ]);
  assert.deepEqual(s.vars, { CI_RUNNER_SINCE: "2026-12", CI_RUNNER: "pc" });
  assert.deepEqual(files["fallback.json"], { seen: ["50:1"] });
  calls.length = 0;
  await fallbackRound(ctx);
  assert.deepEqual(calls, [], "a run attempt already handled is skipped");
});

test("a third refused attempt keeps CI on the PC but is not re-run again", async () => {
  const { calls, ctx } = fakeGitHub({ vars: { CI_RUNNER: "pc", CI_RUNNER_SINCE: "2026-12" }, runs: [{ id: 50, run_attempt: 3, path: ".github/workflows/ci.yml", conclusion: "failure", head_branch: "main", workflow_id: 7 }] });
  await fallbackRound(ctx);
  assert.deepEqual(calls, []);
});

test("a real test failure, another workflow or a replaced run changes nothing", async () => {
  for (const options of [
    { jobs: [realRed] },
    { runs: [{ id: 50, run_attempt: 1, path: ".github/workflows/release.yml", conclusion: "failure", head_branch: "main", workflow_id: 9 }] },
  ]) {
    const { calls, ctx } = fakeGitHub(options);
    await fallbackRound(ctx);
    assert.deepEqual(calls, []);
  }
  const { calls, ctx } = fakeGitHub({ newest: 51 });
  await fallbackRound(ctx);
  assert.deepEqual(calls.map((c) => c.path), ["/repos/o/r/actions/variables", "/repos/o/r/actions/variables"], "variables move, the replaced run is not re-run");
});

test("a lost PC runner is re-run once and the runner mode stays", async () => {
  const run = { id: 60, path: ".github/workflows/ci.yml", conclusion: "cancelled", head_branch: "main", workflow_id: 7 };
  const first = fakeGitHub({ vars: { CI_RUNNER: "pc" }, jobs: [lostJob], runs: [{ ...run, run_attempt: 1 }] });
  await fallbackRound(first.ctx);
  assert.deepEqual(first.calls.map((c) => `${c.method} ${c.path}`), ["POST /repos/o/r/actions/runs/60/rerun-failed-jobs"]);
  const second = fakeGitHub({ vars: { CI_RUNNER: "pc" }, jobs: [lostJob], runs: [{ ...run, run_attempt: 2 }] });
  await fallbackRound(second.ctx);
  assert.deepEqual(second.calls, []);
});

test("a new month removes the fallback's CI_RUNNER but never one the owner set", async () => {
  const fallback = fakeGitHub({ vars: { CI_RUNNER: "pc", CI_RUNNER_SINCE: "2026-12" }, runs: [] });
  await fallbackRound({ ...fallback.ctx, now: JAN });
  assert.deepEqual(fallback.calls.map((c) => `${c.method} ${c.path}`), ["DELETE /repos/o/r/actions/variables/CI_RUNNER", "DELETE /repos/o/r/actions/variables/CI_RUNNER_SINCE"]);
  assert.deepEqual(fallback.s.vars, {});
  const owner = fakeGitHub({ vars: { CI_RUNNER: "pc" }, runs: [] });
  await fallbackRound({ ...owner.ctx, now: JAN });
  assert.deepEqual(owner.calls, []);
});

test("a token that cannot read annotations still sees a never-started job as refused, never a lost runner", async () => {
  const { s, ctx } = fakeGitHub({ checks: 403 });
  await fallbackRound(ctx);
  assert.deepEqual(s.vars, { CI_RUNNER_SINCE: "2026-12", CI_RUNNER: "pc" });
  const lost = fakeGitHub({ checks: 403, vars: { CI_RUNNER: "pc" }, jobs: [lostJob], runs: [{ id: 60, run_attempt: 1, path: ".github/workflows/ci.yml", conclusion: "cancelled", head_branch: "main", workflow_id: 7 }] });
  await fallbackRound(lost.ctx);
  assert.deepEqual(lost.calls, []);
});

test("a run that fails to read is logged and the runs after it still go on", async () => {
  const run = (id) => ({ id, run_attempt: 1, path: ".github/workflows/ci.yml", conclusion: "failure", head_branch: "main", workflow_id: 7 });
  const { calls, files, logs, ctx } = fakeGitHub({ runs: [run(49), run(50)], badRun: 49 });
  await fallbackRound(ctx);
  assert.ok(calls.some((c) => c.path === "/repos/o/r/actions/runs/50/rerun-failed-jobs"));
  assert.ok(logs.some((line) => line.startsWith("fallback: run 49: GET")));
  assert.deepEqual(files["fallback.json"], { seen: ["50:1"] }, "run 49 is tried again next round");
});

test("CI_RUNNER the owner set stays as it is and a refused run is still re-run", async () => {
  const { s, calls, ctx } = fakeGitHub({ vars: { CI_RUNNER: "pc" } });
  await fallbackRound(ctx);
  assert.deepEqual(s.vars, { CI_RUNNER: "pc" });
  assert.deepEqual(calls.map((c) => c.path), ["/repos/o/r/actions/runs/50/rerun-failed-jobs"]);
});

test("a public repo, a fork run or another actor's run changes nothing", async () => {
  const fork = { id: 50, run_attempt: 1, path: ".github/workflows/ci.yml", conclusion: "failure", head_branch: "x", workflow_id: 7 };
  for (const options of [
    { private: false },
    { runs: [{ ...fork, head_repository: { full_name: "evil/r" } }] },
    { runs: [{ ...fork, actor: { login: "evil" } }] },
    { runs: [{ ...fork, triggering_actor: { login: "evil" } }] },
  ]) {
    const { calls, ctx } = fakeGitHub(options);
    await fallbackRound(ctx);
    assert.deepEqual(calls, []);
  }
});

test("a job that only prints the lost-runner phrase is not re-run", async () => {
  const { calls, ctx } = fakeGitHub({ vars: { CI_RUNNER: "pc" }, jobs: [lostJob], notes: { 13: "build log: lost communication with the server" }, runs: [{ id: 60, run_attempt: 1, path: ".github/workflows/ci.yml", conclusion: "cancelled", head_branch: "main", workflow_id: 7 }] });
  await fallbackRound(ctx);
  assert.deepEqual(calls, []);
});

test("the gate's stopped file stops the fallback too", async () => {
  const { calls, files, ctx } = fakeGitHub();
  files.stopped = "";
  await fallbackRound(ctx);
  assert.deepEqual(calls, []);
});

test("--dry-run writes nothing and a token without rights logs the hint", async () => {
  const dry = fakeGitHub();
  await fallbackRound({ ...dry.ctx, dryRun: true });
  assert.deepEqual(dry.calls, []);
  assert.deepEqual(dry.files, {});
  assert.ok(dry.logs.some((line) => line.includes("would POST /repos/o/r/actions/runs/50/rerun-failed-jobs")));
  const denied = fakeGitHub({ status: 403 });
  await fallbackRound(denied.ctx);
  assert.ok(denied.logs.some((line) => /HTTP 403 \(GH_TOKEN needs Variables and Actions write, card #1670\)/.test(line)));
  assert.deepEqual(denied.files, { "fallback.json": { seen: [] } }, "an unhandled run is tried again next round");
});
