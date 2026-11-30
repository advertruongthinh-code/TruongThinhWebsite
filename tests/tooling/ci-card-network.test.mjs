// issue-tracking.md rules 9 and 14: card-report and nightly-card read and write issues of the ops repository through the
// GitHub API. Each script runs as a child process against a local mock of the API; the tests assert the requests made.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const OPS = "/repos/advertruongthinh-code/TruongThinhWebsite-ops";

async function runScript(t, script, env, routes) {
  const seen = [];
  const server = createServer(async (req, res) => {
    let body = "";
    for await (const chunk of req) body += chunk;
    seen.push({ method: req.method, url: req.url, body: body ? JSON.parse(body) : null });
    const route = routes(req.method, req.url);
    res.writeHead(route ? route[0] : 404, { "content-type": "application/json" });
    res.end(JSON.stringify(route ? route[1] : { message: "not mocked" }));
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const child = spawn(process.execPath, [fileURLToPath(new URL(`../../scripts/ci/${script}`, import.meta.url))], {
    env: { ...process.env, GITHUB_STEP_SUMMARY: "", GITHUB_API_URL: `http://127.0.0.1:${server.address().port}`, GITHUB_REPOSITORY: "o/r", GH_TOKEN: "x", OPS_TOKEN: "x", HOURS: "24", ...env },
    timeout: 10000,
  });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (d) => { stdout += d; });
  child.stderr.on("data", (d) => { stderr += d; });
  const status = await new Promise((resolve) => child.on("close", resolve));
  // A script that never reached the API (e.g. a main-module check that fails on Windows) must not pass silently.
  assert.ok(seen.length, `${script} made no request: ${stderr}`);
  return { status, stdout, stderr, seen };
}

const now = () => new Date().toISOString();
const PLAN = "## Plan\n- [ ] B1\nPlan đã duyệt: https://claude.ai/x";

test("card-report pages through issues, skips pull requests and issues closed as not planned or duplicate", async (t) => {
  const pulls = Array.from({ length: 99 }, (_, i) => ({ number: 100 + i, pull_request: {}, body: "" }));
  const { status, stdout, seen } = await runScript(t, "card-report.mjs", {}, (method, url) => {
    if (url.startsWith("/search/issues")) return [200, { items: [{ number: 1, title: "x", body: `Card: https://github.com${OPS.replace("/repos", "")}/issues/5` }] }];
    if (url.includes("labels=status:in-progress,tier:2") && url.endsWith("page=1")) return [200, [...pulls, { number: 5, body: "no plan" }]];
    if (url.includes("labels=status:in-progress,tier:2")) return [200, []];
    if (url.includes("labels=status:in-progress,tier:3")) return [200, [{ number: 8, body: "child" }]];
    if (url === `${OPS}/issues/5/parent`) return [404, { message: "No parent issue found" }];
    if (url === `${OPS}/issues/8/parent`) return [200, { number: 1, body: PLAN }];
    if (url.includes("state=closed")) return [200, [
      { number: 6, closed_at: now(), state_reason: "not_planned", body: "- [ ] dropped" },
      { number: 9, closed_at: now(), state_reason: "duplicate", body: "- [ ] merged" },
      { number: 7, closed_at: now(), state_reason: "completed", body: "- [ ] left\n- [x] done" },
    ]];
    return null;
  });
  assert.ok(seen.some((r) => r.url.includes("tier:2") && r.url.endsWith("page=2")), "second page requested");
  assert.match(stdout, /Thiếu plan: ops#5/);
  assert.ok(seen.some((r) => r.url === `${OPS}/issues/8/parent`), "the tier 3 child was checked against its parent");
  assert.doesNotMatch(stdout, /ops#8|ops#1\d\d/, "a child with a planned parent and pull requests are not listed");
  assert.match(stdout, /Đóng còn 1 bước chưa tick: ops#7/);
  assert.doesNotMatch(stdout, /ops#6|ops#9/);
  assert.equal(status, 1);
});

const jobs = (conclusion) => [200, { jobs: [{ name: "header", conclusion }, { name: "static-release", conclusion }] }];

test("nightly-card comments on the open issue when red and opens none", async (t) => {
  const { seen, status } = await runScript(t, "nightly-card.mjs", { RESULT: "failure", GITHUB_RUN_ID: "9" }, (method, url) => {
    if (url.startsWith("/repos/o/r/actions/runs/9/jobs")) return jobs("failure");
    if (method === "GET" && url.startsWith(`${OPS}/issues?`)) return [200, [{ number: 3, title: "Nightly CI đỏ" }]];
    if (method === "POST" && url === `${OPS}/issues/3/comments`) return [201, {}];
    return null;
  });
  assert.ok(seen.some((r) => r.method === "POST" && r.url === `${OPS}/issues/3/comments` && /đỏ 1 suite \(header\)/.test(r.body.body)));
  assert.ok(!seen.some((r) => r.method === "POST" && r.url === `${OPS}/issues`));
  assert.equal(status, 0);
});

test("nightly-card opens one issue when red and none is open", async (t) => {
  const { seen, status } = await runScript(t, "nightly-card.mjs", { RESULT: "failure", GITHUB_RUN_ID: "9" }, (method, url) => {
    if (url.startsWith("/repos/o/r/actions/runs/9/jobs")) return jobs("failure");
    if (method === "GET" && url.startsWith(`${OPS}/issues?`)) return [200, []];
    if (method === "POST" && url === `${OPS}/issues`) return [201, { number: 4 }];
    return null;
  });
  const created = seen.find((r) => r.method === "POST" && r.url === `${OPS}/issues`);
  assert.equal(created.body.title, "Nightly CI đỏ");
  assert.deepEqual(created.body.labels, ["nightly-ci", "status:up-next", "priority:P1"]);
  assert.equal(status, 0);
});

test("nightly-card comments and closes the open issue when green", async (t) => {
  const { seen, status } = await runScript(t, "nightly-card.mjs", { RESULT: "success", GITHUB_RUN_ID: "9" }, (method, url) => {
    if (url.startsWith("/repos/o/r/actions/runs/9/jobs")) return jobs("success");
    if (method === "GET" && url.startsWith(`${OPS}/issues?`)) return [200, [{ number: 3, title: "Nightly CI đỏ" }]];
    if (url.startsWith(`${OPS}/issues/3`)) return [200, {}];
    return null;
  });
  assert.ok(seen.some((r) => r.method === "POST" && r.url === `${OPS}/issues/3/comments` && /xanh lại/.test(r.body.body)));
  assert.ok(seen.some((r) => r.method === "PATCH" && r.url === `${OPS}/issues/3` && r.body.state === "closed"));
  assert.equal(status, 0);
});

test("nightly-card without the token still fails a red run", async (t) => {
  const { status } = await runScript(t, "nightly-card.mjs", { RESULT: "failure", GITHUB_RUN_ID: "9", OPS_TOKEN: "" }, (method, url) =>
    url.startsWith("/repos/o/r/actions/runs/9/jobs") ? jobs("failure") : null);
  assert.equal(status, 1);
});
