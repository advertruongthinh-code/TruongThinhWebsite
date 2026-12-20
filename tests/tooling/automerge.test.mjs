// static-release R10: the Automerge workflow merges a PR when static-release and qa-docs are green on its head and a
// pull_request_target run of owner-gate.yml for that PR, base and head finished success. The test runs the workflow's own
// github-script body against a fake GitHub client and asserts the API calls it makes, not the script text.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const HEAD = "0123456789abcdef0123456789abcdef01234567";
const OLD_HEAD = "fedcba9876543210fedcba9876543210fedcba98";
const REPO = "o/r";

function scriptBody() {
  const lines = readFileSync(new URL("../../.github/workflows/automerge.yml", import.meta.url), "utf8").split(/\r?\n/);
  const start = lines.findIndex((line) => /^\s*script:\s*\|\s*$/.test(line));
  assert.ok(start >= 0, "automerge.yml has a github-script block");
  const keyIndent = lines[start].search(/\S/);
  const block = [];
  for (const line of lines.slice(start + 1)) {
    if (line.trim() && line.search(/\S/) <= keyIndent) break;
    block.push(line);
  }
  const indent = Math.min(...block.filter((line) => line.trim()).map((line) => line.search(/\S/)));
  return block.map((line) => line.slice(indent)).join("\n");
}

const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor;
// setTimeout is a parameter so the 405 backoff resolves at once in the test; the workflow uses the global one.
const merge = new AsyncFunction("github", "context", "core", "setTimeout", scriptBody());
const noWait = (resolve) => resolve();

const check = (name, conclusion = "success") => ({ name, conclusion });
const gateTitle = (number = 12, base = "main", head = HEAD) => `Owner gate #${number} ${base} ${head}`;
const gateRun = (extra = {}) => ({
  path: ".github/workflows/owner-gate.yml", event: "pull_request_target", head_sha: HEAD,
  display_title: gateTitle(), status: "completed", conclusion: "success", ...extra,
});
const GREEN_CHECKS = [check("static-release"), check("qa-docs")];
const notRegistered = Object.assign(new Error("Required status check \"qa-docs\" is expected."), { status: 405 });

// Fake client: records every call; list endpoints filter like the GitHub API does for the parameters they receive.
// `pr` is one override or a list of overrides, one per pulls.get call (the last one repeats). `mergeErrors` are thrown
// by pulls.merge in order, then it succeeds.
function fakeGithub({ pr = {}, checks = GREEN_CHECKS, gateRuns = [gateRun()], statuses = [], mergeErrors = [], ciRuns = null, graphqlError = null } = {}) {
  const calls = [];
  const record = (name, result) => async (params) => {
    calls.push({ name, params });
    return { data: typeof result === "function" ? result(params) : result };
  };
  const reads = Array.isArray(pr) ? pr : [pr];
  const pullAt = (index) => ({
    number: 12, state: "open", draft: false, labels: [],
    head: { sha: HEAD, ref: "claude/x", repo: { full_name: REPO } }, base: { ref: "main" },
    ...reads[Math.min(index, reads.length - 1)],
  });
  let getCount = 0;
  const pendingErrors = [...mergeErrors];
  const github = {
    rest: {
      pulls: {
        get: record("pulls.get", () => pullAt(getCount++)),
        merge: async (params) => {
          calls.push({ name: "pulls.merge", params });
          if (pendingErrors.length) throw pendingErrors.shift();
          return { data: { merged: true } };
        },
      },
      checks: { listForRef: record("checks.listForRef", (p) => ({ check_runs: p.ref === pullAt(0).head.sha ? checks : [] })) },
      repos: {
        getCombinedStatusForRef: record("repos.getCombinedStatusForRef", (p) => ({
          state: "success", statuses: p.ref === pullAt(0).head.sha ? statuses : [],
        })),
      },
      actions: {
        listWorkflowRuns: record("actions.listWorkflowRuns", (p) => ({
          workflow_runs: gateRuns.filter((run) =>
            (!p.workflow_id || p.workflow_id === "owner-gate.yml" || p.workflow_id === run.path)
            && (!p.head_sha || p.head_sha === run.head_sha)
            && (!p.event || p.event === run.event)
            && (!p.status || p.status === run.conclusion || p.status === run.status)),
        })),
        createWorkflowDispatch: record("actions.createWorkflowDispatch", {}),
        // Two workflow runs on the head, ci.yml and docs.yml; a check is a job of its `path` run, by default its own
        // workflow (qa-docs in docs.yml, the rest in ci.yml).
        listWorkflowRunsForRepo: record("actions.listWorkflowRunsForRepo", (p) => ({
          workflow_runs: p.head_sha === pullAt(0).head.sha
            ? (ciRuns ?? ["ci", "docs"].map((wf) => ({ id: wf, event: "pull_request", path: `.github/workflows/${wf}.yml` }))).map((r) => ({ head_sha: p.head_sha, ...r })) : [],
        })),
        listJobsForWorkflowRun: record("actions.listJobsForWorkflowRun", (p) => ({
          jobs: checks.filter((c) => (c.run ?? c.path ?? (c.name === "qa-docs" ? "docs" : "ci")) === p.run_id),
        })),
      },
      git: { deleteRef: record("git.deleteRef", {}) },
    },
    paginate: async (method, params) => {
      const { data } = await method(params);
      return Array.isArray(data) ? data : (data.check_runs ?? data.workflow_runs ?? data.jobs ?? data.statuses ?? []);
    },
    graphql: async (query, variables) => {
      calls.push({ name: "graphql", params: { query, ...variables } });
      if (graphqlError) throw graphqlError;
      return {};
    },
  };
  return { github, calls };
}

// head_sha is the PR head for both events: real runs of PR 1238 and 1239 (pull_request_target) carry the PR head sha.
function contextFor({ event = "pull_request", headSha = HEAD, title = "CI", pullRequests = [{ number: 12 }] } = {}) {
  return {
    repo: { owner: "o", repo: "r" },
    payload: {
      repository: { default_branch: "main" },
      workflow_run: { event, head_sha: headSha, display_title: title, pull_requests: pullRequests, conclusion: "success" },
    },
  };
}

async function run(clientOptions, contextOptions) {
  const { github, calls } = fakeGithub(clientOptions);
  const warnings = [];
  const failed = [];
  const core = { info() {}, warning(message) { warnings.push(message); }, setFailed(message) { failed.push(message); } };
  await merge(github, contextFor(contextOptions), core, noWait);
  const named = (name) => calls.filter((call) => call.name === name);
  return { calls, named, merges: named("pulls.merge"), warnings, failed };
}

test("1: pull_request run, static-release, qa-docs and a successful Owner gate run on the head merge with that sha", async () => {
  const { merges } = await run();
  assert.equal(merges.length, 1);
  assert.equal(merges[0].params.pull_number, 12);
  assert.equal(merges[0].params.sha, HEAD);
});

test("1b: hold added after the first read but before the merge: the re-read sees it and nothing merges", async () => {
  const { merges } = await run({ pr: [{}, { labels: [{ name: "hold" }] }] });
  assert.equal(merges.length, 0);
});

test("1c: the PR turned draft, moved head or changed base before the merge: nothing merges", async () => {
  for (const late of [{ draft: true }, { head: { sha: OLD_HEAD, ref: "claude/x", repo: { full_name: REPO } } },
    { base: { ref: "release" } }, { state: "closed" }]) {
    const { merges } = await run({ pr: [{}, late] });
    assert.equal(merges.length, 0, JSON.stringify(late));
  }
});

test("1d: a 405 retry re-reads the PR first: hold added meanwhile stops the retry", async () => {
  const { merges } = await run({ pr: [{}, {}, { labels: [{ name: "hold" }] }], mergeErrors: [notRegistered] });
  assert.equal(merges.length, 1);
});

test("1e: a 405 retry with the PR unchanged merges on the next attempt", async () => {
  const { named, merges } = await run({ mergeErrors: [notRegistered] });
  assert.equal(merges.length, 2);
  assert.equal(named("actions.createWorkflowDispatch").length, 2, "card close and CI dispatched once");
});

test("2: no Owner gate run on the head does not merge and warns", async () => {
  const { merges, warnings } = await run({ gateRuns: [] });
  assert.equal(merges.length, 0);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /#12/);
});

test("2b: a successful Owner gate run for another base (before a retarget) does not count", async () => {
  const { merges } = await run({ gateRuns: [gateRun({ display_title: gateTitle(12, "release") })] });
  assert.equal(merges.length, 0);
});

test("2c: a successful Owner gate run with the old run-name (no base and head) does not count", async () => {
  const { merges } = await run({ gateRuns: [gateRun({ display_title: "Owner gate #12" })] });
  assert.equal(merges.length, 0);
});

test("2d: a run-name naming an older head does not count even if the API lists it on this head", async () => {
  const { merges } = await run({ gateRuns: [gateRun({ display_title: gateTitle(12, "main", OLD_HEAD) })] });
  assert.equal(merges.length, 0);
});

test("3: an owner-gate check run or status without an Owner gate workflow run does not merge", async () => {
  const { merges } = await run({
    checks: [...GREEN_CHECKS, check("owner-gate")],
    statuses: [{ context: "owner-gate", state: "success" }],
    gateRuns: [],
  });
  assert.equal(merges.length, 0);
});

test("3b: the latest Owner gate run on the head is skipped but an earlier one succeeded: merge", async () => {
  const { merges } = await run({ gateRuns: [gateRun({ conclusion: "skipped" }), gateRun()] });
  assert.equal(merges.length, 1);
});

test("3c: an Owner gate run from a pull_request event or for another PR number does not count", async () => {
  const { merges } = await run({
    gateRuns: [gateRun({ event: "pull_request" }), gateRun({ display_title: gateTitle(13) })],
  });
  assert.equal(merges.length, 0);
});

test("3d: a failed Owner gate run does not count", async () => {
  const { merges } = await run({ gateRuns: [gateRun({ conclusion: "failure" })] });
  assert.equal(merges.length, 0);
});

test("4: a PR with hold is not merged", async () => {
  const { merges } = await run({ pr: { labels: [{ name: "hold" }] } });
  assert.equal(merges.length, 0);
});

test("5: a draft PR is not merged", async () => {
  const { merges } = await run({ pr: { draft: true } });
  assert.equal(merges.length, 0);
});

test("6: a pull_request_target Owner gate run finds its PR from the run-name and reads checks on the PR head", async () => {
  const { named, merges } = await run({}, { event: "pull_request_target", title: gateTitle(), pullRequests: [] });
  assert.deepEqual([...new Set(named("pulls.get").map((call) => call.params.pull_number))], [12]);
  assert.ok(named("checks.listForRef").every((call) => call.params.ref === HEAD), "checks read on the PR head");
  assert.ok(named("actions.listWorkflowRunsForRepo").every((call) => call.params.head_sha === HEAD), "checks read on the PR head");
  assert.ok(named("actions.listWorkflowRunsForRepo").length, "checks read");
  assert.equal(merges.length, 1);
  assert.equal(merges[0].params.sha, HEAD);
});

test("7: a PR from a fork is never merged and its branch is never deleted, even when everything is green", async () => {
  const { named, merges } = await run({ pr: { head: { sha: HEAD, ref: "main", repo: { full_name: "someone/fork" } } } });
  assert.equal(merges.length, 0);
  assert.equal(named("git.deleteRef").length, 0);
});

test("8: a pull_request_target run with an unexpected or old-format title does not look up any PR", async () => {
  for (const title of ["Owner gate", "Owner gate #12"]) {
    const { named, merges } = await run({}, { event: "pull_request_target", title, pullRequests: [{ number: 12 }] });
    assert.equal(named("pulls.get").length, 0, title);
    assert.equal(merges.length, 0, title);
  }
});

test("9: a pull_request run for an older head than the PR's current head does not merge", async () => {
  const { merges } = await run({}, { headSha: OLD_HEAD });
  assert.equal(merges.length, 0);
});

// A PR green before hold is removed or the draft ends has no CI or Docs run left to finish. Owner gate runs again on
// unlabeled and ready_for_review, and its completion is a workflow_run Automerge listens to (case 6 merges from such a run).
test("9: removing a label or leaving draft reruns Owner gate, whose completion wakes Automerge", () => {
  const read = (name) => readFileSync(new URL(`../../.github/workflows/${name}`, import.meta.url), "utf8");
  const types = /pull_request_target:\s*\n\s*types: \[([^\]]*)\]/.exec(read("owner-gate.yml"))?.[1].split(/,\s*/) ?? [];
  for (const type of ["unlabeled", "ready_for_review"]) assert.ok(types.includes(type), `owner-gate.yml runs on ${type}`);
  assert.match(read("automerge.yml"), /workflow_run:\s*\n\s*workflows: \[[^\]]*Owner gate[^\]]*\]\s*\n\s*types: \[completed\]/);
});

test("10: static-release counts only from ci.yml and qa-docs only from docs.yml; check runs of other apps do not count (#1668)", async () => {
  const forged = [{ ...check("static-release"), path: "docs" }, { ...check("qa-docs"), path: "ci" }];
  assert.equal((await run({ checks: forged })).merges.length, 0);
  assert.equal((await run({ checks: [check("static-release"), { ...check("qa-docs"), path: "other" }] })).merges.length, 0);
});

test("11: GitHub auto-merge on the PR is turned off, also when the PR is held", async () => {
  const { named, merges } = await run({ pr: { auto_merge: { merge_method: "merge" }, node_id: "PR_x", labels: [{ name: "hold" }] } });
  const off = named("graphql");
  assert.equal(off.length, 1);
  assert.match(off[0].params.query, /disablePullRequestAutoMerge/);
  assert.equal(off[0].params.id, "PR_x");
  assert.equal(merges.length, 0);
  assert.equal((await run()).named("graphql").length, 0, "nothing to turn off");
});

test("12: a static-release from a workflow_dispatch run does not count, and the latest pull_request run of each workflow decides", async () => {
  const dispatch = [{ id: "ci", event: "workflow_dispatch", path: ".github/workflows/ci.yml" }, { id: "docs", event: "pull_request", path: ".github/workflows/docs.yml" }];
  assert.equal((await run({ ciRuns: dispatch })).merges.length, 0);
  const rerun = [
    { id: 1, event: "pull_request", path: ".github/workflows/ci.yml" }, { id: 2, event: "pull_request", path: ".github/workflows/ci.yml" },
    { id: 3, event: "pull_request", path: ".github/workflows/docs.yml" },
  ];
  const checks = [{ ...check("static-release"), run: 1 }, { ...check("static-release", "failure"), run: 2 }, { ...check("qa-docs"), run: 3 }];
  assert.equal((await run({ ciRuns: rerun, checks })).merges.length, 0, "an older green run does not outvote the newer red one");
});

test("13: GitHub auto-merge that cannot be turned off fails the run and skips the PR", async () => {
  const { merges, failed } = await run({ pr: { auto_merge: { merge_method: "merge" }, node_id: "PR_x" }, graphqlError: new Error("FORBIDDEN") });
  assert.equal(merges.length, 0);
  assert.match(failed[0], /#12: could not turn GitHub auto-merge off, not merged: FORBIDDEN/);
});
