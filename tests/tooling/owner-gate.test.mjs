// static-release R10: the Owner gate workflow runs scripts/ci/owner-gate.mjs from main. It gives a PR without a type:* label
// type:task, never adds hold (hold comes only from the owner, owner 2026-12-13), and always writes the owner-gate status. The
// script runs as a child process against a local mock of the GitHub API; the tests assert the requests made.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const HEAD = "0123456789abcdef0123456789abcdef01234567";

// Mock PRs carry a type:* label unless a case says otherwise.
const TYPED = [{ name: "type:task" }];

async function runGate(t, { pr = {}, prStatus = 200, labelsStatus = 200 } = {}) {
  const seen = [];
  const server = createServer(async (req, res) => {
    let body = "";
    for await (const chunk of req) body += chunk;
    seen.push({ method: req.method, url: req.url, body: body ? JSON.parse(body) : null });
    const url = new URL(req.url, "http://x");
    let route = null;
    if (req.method === "GET" && url.pathname === "/repos/o/r/pulls/7") {
      route = prStatus === 200 ? [200, { number: 7, user: { login: "someone" }, labels: TYPED, head: { sha: HEAD }, changed_files: 1, ...pr }] : [prStatus, { message: "boom" }];
    } else if (req.method === "POST" && url.pathname === "/repos/o/r/issues/7/labels") {
      route = labelsStatus === 200 ? [200, [{ name: "type:task" }]] : [labelsStatus, { message: "boom" }];
    } else if (req.method === "POST" && url.pathname === `/repos/o/r/statuses/${HEAD}`) {
      route = [201, {}];
    }
    res.writeHead(route ? route[0] : 404, { "content-type": "application/json" });
    res.end(JSON.stringify(route ? route[1] : { message: "not mocked" }));
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const child = spawn(process.execPath, [fileURLToPath(new URL("../../scripts/ci/owner-gate.mjs", import.meta.url))], {
    env: { ...process.env, GITHUB_API_URL: `http://127.0.0.1:${server.address().port}`, GITHUB_REPOSITORY: "o/r", GH_TOKEN: "x", PR_NUMBER: "7" },
    timeout: 10000,
  });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (d) => { stdout += d; });
  child.stderr.on("data", (d) => { stderr += d; });
  const status = await new Promise((resolve) => child.on("close", resolve));
  // A script that never reached the API (missing file, main-module check failing on Windows) must not pass silently.
  assert.ok(seen.length, `owner-gate.mjs made no request: ${stderr}`);
  const labels = seen.filter((r) => r.method === "POST" && r.url === "/repos/o/r/issues/7/labels");
  const statuses = seen.filter((r) => r.method === "POST" && r.url === `/repos/o/r/statuses/${HEAD}`);
  return { status, stdout, stderr, seen, labels, statuses };
}

function assertSuccess(statuses) {
  assert.equal(statuses.length, 1, "one owner-gate status");
  assert.equal(statuses[0].body.state, "success");
  assert.equal(statuses[0].body.context, "owner-gate");
  assert.ok(statuses[0].body.description.length <= 140, "status description fits GitHub's 140 characters");
}

test("a typed PR gets no label, never hold, and a success status; the files are not read", async (t) => {
  const { status, seen, labels, statuses } = await runGate(t);
  assert.equal(status, 0);
  assert.equal(labels.length, 0);
  assert.ok(!seen.some((r) => r.url.includes("/files")), "no /files request");
  assertSuccess(statuses);
});

test("a PR the owner put on hold keeps it, gets no label and a status that says it waits", async (t) => {
  const { status, labels, statuses } = await runGate(t, { pr: { labels: [...TYPED, { name: "hold" }] } });
  assert.equal(status, 0);
  assert.equal(labels.length, 0);
  assertSuccess(statuses);
  assert.match(statuses[0].body.description, /hold/);
});

test("a Dependabot PR is read like any PR and gets no hold", async (t) => {
  const { status, labels, statuses } = await runGate(t, { pr: { user: { login: "dependabot[bot]" }, labels: [{ name: "dependencies" }] } });
  assert.equal(status, 0);
  assert.deepEqual(labels.map((r) => r.body), [{ labels: ["type:task"] }]);
  assertSuccess(statuses);
});

test("an API error fails the job and writes no status", async (t) => {
  const { status, statuses } = await runGate(t, { prStatus: 500 });
  assert.notEqual(status, 0);
  assert.equal(statuses.length, 0);
});

// T33 (owner 2026-12-06): every PR carries an English label. Automerge needs a successful gate run, so every merged PR has one.
test("a PR without a type:* label gets type:task alone, before the status, and keeps its other labels", async (t) => {
  const { status, seen, labels, statuses } = await runGate(t, { pr: { labels: [{ name: "dependencies" }] } });
  assert.equal(status, 0);
  assert.deepEqual(labels.map((r) => r.body), [{ labels: ["type:task"] }]);
  assertSuccess(statuses);
  assert.ok(seen.indexOf(labels[0]) < seen.indexOf(statuses[0]), "labels before the status");
});

test("a PR that already has a type:* label gets no second one", async (t) => {
  const { status, labels, statuses } = await runGate(t, { pr: { labels: [{ name: "type:bug" }] } });
  assert.equal(status, 0);
  assert.equal(labels.length, 0);
  assertSuccess(statuses);
});

test("a failed label request fails the job and writes no status", async (t) => {
  const { status, statuses } = await runGate(t, { pr: { labels: [] }, labelsStatus: 500 });
  assert.notEqual(status, 0);
  assert.equal(statuses.length, 0);
});

// merge-gate calls the same rule in memory (scripts/tooling/pc-ci/README.md): gate(pr) decides labels and the reason.
test("gate(): type:task when no type label, never hold", async () => {
  const { gate } = await import("../../scripts/ci/owner-gate.mjs");
  const pr = (labels) => ({ labels: labels.map((name) => ({ name })) });
  assert.deepEqual(gate(pr([])).add, ["type:task"]);
  assert.deepEqual(gate(pr(["type:bug"])).add, []);
  assert.deepEqual(gate(pr(["type:bug", "hold"])).add, []);
  assert.equal(gate(pr(["type:task"])).reason, "gated");
  assert.match(gate(pr(["type:task", "hold"])).reason, /hold/);
});
