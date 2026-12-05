// static-release R10: the Automerge workflow merges a PR when static-release and qa-docs are green on its head and a
// pull_request_target run of owner-gate.yml finished success on that head. The test runs the workflow's own
// github-script body against a fake GitHub client and asserts the API calls it makes, not the script text.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const HEAD = "0123456789abcdef0123456789abcdef01234567";
const BASE = "fedcba9876543210fedcba9876543210fedcba98";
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
const merge = new AsyncFunction("github", "context", "core", scriptBody());

const check = (name, conclusion = "success") => ({ name, conclusion });
const gateRun = (extra = {}) => ({
  path: ".github/workflows/owner-gate.yml", event: "pull_request_target", head_sha: HEAD,
  display_title: "Owner gate #12", status: "completed", conclusion: "success", ...extra,
});
const GREEN_CHECKS = [check("static-release"), check("qa-docs")];

// Fake client: records every call; list endpoints filter like the GitHub API does for the parameters they receive.
function fakeGithub({ pr = {}, checks = GREEN_CHECKS, gateRuns = [gateRun()], statuses = [] } = {}) {
  const calls = [];
  const record = (name, result) => async (params) => {
    calls.push({ name, params });
    return { data: typeof result === "function" ? result(params) : result };
  };
  const pull = {
    number: 12, state: "open", draft: false, labels: [],
    head: { sha: HEAD, ref: "claude/x", repo: { full_name: REPO } }, base: { ref: "main" }, ...pr,
  };
  const github = {
    rest: {
      pulls: { get: record("pulls.get", pull), merge: record("pulls.merge", { merged: true }) },
      checks: { listForRef: record("checks.listForRef", (p) => ({ check_runs: p.ref === pull.head.sha ? checks : [] })) },
      repos: {
        getCombinedStatusForRef: record("repos.getCombinedStatusForRef", (p) => ({
          state: "success", statuses: p.ref === pull.head.sha ? statuses : [],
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
      },
      git: { deleteRef: record("git.deleteRef", {}) },
    },
    paginate: async (method, params) => {
      const { data } = await method(params);
      return Array.isArray(data) ? data : (data.check_runs ?? data.workflow_runs ?? data.statuses ?? []);
    },
  };
  return { github, calls };
}

function contextFor({ event = "pull_request", headSha = HEAD, title = "CI", pullRequests = [{ number: 12 }] } = {}) {
  return {
    repo: { owner: "o", repo: "r" },
    payload: {
      repository: { default_branch: "main" },
      workflow_run: { event, head_sha: headSha, display_title: title, pull_requests: pullRequests, conclusion: "success" },
    },
  };
}

const core = { info() {}, warning() {} };

async function run(clientOptions, contextOptions) {
  const { github, calls } = fakeGithub(clientOptions);
  await merge(github, contextFor(contextOptions), core);
  const named = (name) => calls.filter((call) => call.name === name);
  return { calls, named, merges: named("pulls.merge") };
}

test("1: pull_request run, static-release, qa-docs and a successful Owner gate run on the head merge with that sha", async () => {
  const { merges } = await run();
  assert.equal(merges.length, 1);
  assert.equal(merges[0].params.pull_number, 12);
  assert.equal(merges[0].params.sha, HEAD);
});

test("2: no Owner gate run on the head does not merge", async () => {
  const { merges } = await run({ gateRuns: [] });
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
    gateRuns: [gateRun({ event: "pull_request" }), gateRun({ display_title: "Owner gate #13" })],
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

test("6: a pull_request_target run titled 'Owner gate #12' finds PR 12 and reads checks on the PR head", async () => {
  const { named, merges } = await run({}, { event: "pull_request_target", headSha: BASE, title: "Owner gate #12", pullRequests: [] });
  assert.deepEqual(named("pulls.get").map((call) => call.params.pull_number), [12]);
  assert.ok(named("checks.listForRef").every((call) => call.params.ref === HEAD), "checks read on the PR head");
  assert.equal(merges.length, 1);
  assert.equal(merges[0].params.sha, HEAD);
});

test("7: a PR from a fork is never merged and its branch is never deleted, even when everything is green", async () => {
  const { named, merges } = await run({ pr: { head: { sha: HEAD, ref: "main", repo: { full_name: "someone/fork" } } } });
  assert.equal(merges.length, 0);
  assert.equal(named("git.deleteRef").length, 0);
});

test("8: a pull_request_target run with an unexpected title does not look up any PR", async () => {
  const { named, merges } = await run({}, {
    event: "pull_request_target", title: "Owner gate", pullRequests: [{ number: 12 }],
  });
  assert.equal(named("pulls.get").length, 0);
  assert.equal(merges.length, 0);
});

test("9: a pull_request run for an older head than the PR's current head does not merge", async () => {
  const { merges } = await run({}, { headSha: BASE });
  assert.equal(merges.length, 0);
});
