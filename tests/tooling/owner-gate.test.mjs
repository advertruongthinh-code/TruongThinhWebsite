// static-release R10: the Owner gate workflow runs scripts/ci/owner-gate.mjs from main. It labels a PR that touches an
// OWNER_REVIEW path with hold, gives a PR without a type:* label type:task, and always writes the owner-gate status. The script runs as a child process against a local
// mock of the GitHub API; the tests assert the requests made.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const HEAD = "0123456789abcdef0123456789abcdef01234567";

// Mock PRs carry a type:* label unless a case says otherwise, so the other cases see only the hold label.
const TYPED = [{ name: "type:task" }];

async function runGate(t, { pr = {}, pages = [[]], filesStatus = 200, labelsStatus = 200 } = {}) {
  const seen = [];
  const server = createServer(async (req, res) => {
    let body = "";
    for await (const chunk of req) body += chunk;
    seen.push({ method: req.method, url: req.url, body: body ? JSON.parse(body) : null });
    const url = new URL(req.url, "http://x");
    let route = null;
    if (req.method === "GET" && url.pathname === "/repos/o/r/pulls/7") {
      const changed = pages.reduce((sum, page) => sum + page.length, 0);
      route = [200, { number: 7, user: { login: "someone" }, labels: TYPED, head: { sha: HEAD }, changed_files: changed, ...pr }];
    } else if (req.method === "GET" && url.pathname === "/repos/o/r/pulls/7/files") {
      route = filesStatus === 200 ? [200, pages[Number(url.searchParams.get("page")) - 1] ?? []] : [filesStatus, { message: "boom" }];
    } else if (req.method === "POST" && url.pathname === "/repos/o/r/issues/7/labels") {
      route = labelsStatus === 200 ? [200, [{ name: "hold" }]] : [labelsStatus, { message: "boom" }];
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

const file = (filename, extra = {}) => ({ filename, status: "modified", ...extra });

function assertSuccess(statuses) {
  assert.equal(statuses.length, 1, "one owner-gate status");
  assert.equal(statuses[0].body.state, "success");
  assert.equal(statuses[0].body.context, "owner-gate");
  assert.ok(statuses[0].body.description.length <= 140, "status description fits GitHub's 140 characters");
}

test("a PR that changes src/worker/ without hold gets hold and a success status", async (t) => {
  const { status, stdout, labels, statuses } = await runGate(t, { pages: [[file("src/worker/a.js")]] });
  assert.equal(status, 0);
  assert.equal(labels.length, 1);
  assert.deepEqual(labels[0].body, { labels: ["hold"] });
  assertSuccess(statuses);
  assert.doesNotMatch(stdout, /src\/site\/a\.js/, "the log carries counts, not file names");
});

test("a PR that only changes a spec gets no label and a success status", async (t) => {
  const { status, labels, statuses } = await runGate(t, { pages: [[file("docs/designs/site/x.md")]] });
  assert.equal(status, 0);
  assert.equal(labels.length, 0);
  assertSuccess(statuses);
});

test("a PR that already has hold gets no second label", async (t) => {
  const { status, labels, statuses } = await runGate(t, { pr: { labels: [...TYPED, { name: "hold" }] }, pages: [[file("src/worker/a.js")]] });
  assert.equal(status, 0);
  assert.equal(labels.length, 0);
  assertSuccess(statuses);
});

test("a Dependabot PR without hold is read like any PR and gets hold", async (t) => {
  // dependabot.yml labels new PRs; the gate still reads the files so a push after the owner removes hold re-holds it.
  const { status, seen, labels, statuses } = await runGate(t, { pr: { user: { login: "dependabot[bot]" } }, pages: [[file(".github/workflows/ci.yml")]] });
  assert.equal(status, 0);
  assert.ok(seen.some((r) => r.url.startsWith("/repos/o/r/pulls/7/files")), "/files requested");
  assert.equal(labels.length, 1);
  assert.deepEqual(labels[0].body, { labels: ["hold"] });
  assertSuccess(statuses);
});

test("a rename out of src/worker/ counts its previous path", async (t) => {
  const { status, labels, statuses } = await runGate(t, { pages: [[file("docs/old.js", { status: "renamed", previous_filename: "src/worker/old.js" })]] });
  assert.equal(status, 0);
  assert.equal(labels.length, 1);
  assertSuccess(statuses);
});

test("files on the second page count", async (t) => {
  const first = Array.from({ length: 100 }, (_, i) => file(`docs/designs/site/s${i}.md`));
  const { status, seen, labels, statuses } = await runGate(t, { pages: [first, [file(".github/workflows/x.yml")]] });
  assert.equal(status, 0);
  assert.ok(seen.some((r) => r.url.startsWith("/repos/o/r/pulls/7/files") && new URL(r.url, "http://x").searchParams.get("page") === "2"), "page 2 requested");
  assert.equal(labels.length, 1);
  assertSuccess(statuses);
});

test("a PR with more files than the API lists (3000 max) gets hold without asking past page 30", async (t) => {
  const pages = Array.from({ length: 30 }, (_, p) => Array.from({ length: 100 }, (_, i) => file(`docs/designs/site/p${p}-${i}.md`)));
  const { status, seen, labels, statuses } = await runGate(t, { pr: { changed_files: 3001 }, pages });
  assert.equal(status, 0);
  const pagesAsked = seen.filter((r) => r.url.startsWith("/repos/o/r/pulls/7/files")).map((r) => Number(new URL(r.url, "http://x").searchParams.get("page")));
  assert.equal(Math.max(...pagesAsked), 30, "stops at page 30");
  assert.equal(labels.length, 1);
  assertSuccess(statuses);
});

test("an API error fails the job and writes no status", async (t) => {
  const { status, statuses } = await runGate(t, { filesStatus: 500 });
  assert.notEqual(status, 0);
  assert.equal(statuses.length, 0);
});

// T33 (owner 2026-12-06): every PR carries an English label. Automerge needs a successful gate run, so every merged PR has one.
test("a PR without a type:* label gets hold and type:task in one request, before the status", async (t) => {
  const { status, seen, labels, statuses } = await runGate(t, { pr: { labels: [] }, pages: [[file("src/worker/a.js")]] });
  assert.equal(status, 0);
  assert.deepEqual(labels.map((r) => r.body), [{ labels: ["hold", "type:task"] }]);
  assertSuccess(statuses);
  assert.ok(seen.indexOf(labels[0]) < seen.indexOf(statuses[0]), "labels before the status");
});

test("a PR outside the owner-review paths still gets type:task, and keeps its other labels", async (t) => {
  const { status, labels, statuses } = await runGate(t, { pr: { labels: [{ name: "dependencies" }] }, pages: [[file("docs/designs/site/x.md")]] });
  assert.equal(status, 0);
  assert.deepEqual(labels.map((r) => r.body), [{ labels: ["type:task"] }]);
  assertSuccess(statuses);
});

test("a PR that already has a type:* label gets no second one", async (t) => {
  const { status, labels, statuses } = await runGate(t, { pr: { labels: [{ name: "type:bug" }] }, pages: [[file("src/worker/a.js")]] });
  assert.equal(status, 0);
  assert.deepEqual(labels.map((r) => r.body), [{ labels: ["hold"] }]);
  assertSuccess(statuses);
});

test("a Dependabot PR gets type:task with hold", async (t) => {
  const { labels } = await runGate(t, { pr: { user: { login: "dependabot[bot]" }, labels: [{ name: "dependencies" }] }, pages: [[file(".github/workflows/ci.yml")]] });
  assert.deepEqual(labels.map((r) => r.body), [{ labels: ["hold", "type:task"] }]);
});

test("a failed label request fails the job and writes no status", async (t) => {
  const { status, statuses } = await runGate(t, { pr: { labels: [] }, pages: [[file("docs/designs/site/x.md")]], labelsStatus: 500 });
  assert.notEqual(status, 0);
  assert.equal(statuses.length, 0);
});

// merge-gate calls the same rule in memory (docs/operations/pc-ci.md): gate(pr, files) decides labels and the reason.
test("gate(): hold for owner-review paths or a truncated file list, type:task when no type label", async () => {
  const { gate } = await import("../../scripts/ci/owner-gate.mjs");
  const pr = (labels, changed = 1) => ({ labels: labels.map((name) => ({ name })), changed_files: changed });
  assert.deepEqual(gate(pr(["type:task"]), [file(".github/workflows/ci.yml")]).add, ["hold"]);
  assert.equal(gate(pr(["type:task"]), [file(".github/workflows/ci.yml")]).needsHold, true);
  assert.deepEqual(gate(pr([]), [file("docs/designs/site/x.md")]).add, ["type:task"]);
  assert.deepEqual(gate(pr(["type:bug", "hold"]), [file("src/worker/a.js")]).add, []);
  assert.equal(gate(pr(["type:task"], 3001), [file("docs/designs/site/x.md")]).needsHold, true);
  assert.equal(gate(pr(["type:task"]), [file("docs/designs/site/x.md")]).reason, "no owner-review path");
});
