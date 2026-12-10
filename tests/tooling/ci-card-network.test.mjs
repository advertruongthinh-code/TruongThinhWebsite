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
const PLAN = "## Việc kỹ thuật\n- [ ] B1\nPlan đã duyệt: https://claude.ai/x";

test("card-report pages through issues, skips pull requests and issues closed as not planned or duplicate", async (t) => {
  const pulls = Array.from({ length: 99 }, (_, i) => ({ number: 100 + i, pull_request: {}, body: "" }));
  const { status, stdout, seen } = await runScript(t, "card-report.mjs", {}, (method, url) => {
    if (url.startsWith("/search/issues")) return [200, { items: [{ number: 1, title: "x", body: `Card: https://github.com${OPS.replace("/repos", "")}/issues/5` }] }];
    if (url.includes("labels=status:in-progress,tier:2") && url.endsWith("page=1")) return [200, [...pulls, { number: 5, body: "no plan" }]];
    if (url.includes("labels=status:in-progress,tier:2")) return [200, []];
    if (url.includes("labels=status:in-progress,tier:3")) return [200, [{ number: 8, body: "child" }]];
    if (url === `${OPS}/issues/5/parent`) return [404, { message: "No parent issue found" }];
    if (url === `${OPS}/issues/8/parent`) return [200, { number: 1, body: PLAN }];
    if (url.includes("state=open&labels=type:plan")) return [200, []];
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
// nightly-report.yml reads the scheduled ci.yml run of the night (docs/operations/pc-ci.md); its jobs carry the suites.
const scheduled = (conclusion) => [200, { workflow_runs: [{ id: 9, created_at: now(), status: "completed", conclusion, html_url: "https://github.com/o/r/actions/runs/9" }] }];

test("nightly-card comments on the open issue when red and opens none", async (t) => {
  const { seen, status } = await runScript(t, "nightly-card.mjs", { CMS_CRON: "success", GITHUB_RUN_ID: "8" }, (method, url) => {
    if (url.startsWith("/repos/o/r/actions/workflows/ci.yml/runs")) return scheduled("failure");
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
  const { seen, status } = await runScript(t, "nightly-card.mjs", { CMS_CRON: "success", GITHUB_RUN_ID: "8" }, (method, url) => {
    if (url.startsWith("/repos/o/r/actions/workflows/ci.yml/runs")) return scheduled("failure");
    if (url.startsWith("/repos/o/r/actions/runs/9/jobs")) return jobs("failure");
    if (method === "GET" && url.startsWith(`${OPS}/issues?`)) return [200, []];
    if (method === "POST" && url === `${OPS}/issues`) return [201, { number: 4 }];
    return null;
  });
  const created = seen.find((r) => r.method === "POST" && r.url === `${OPS}/issues`);
  assert.equal(created.body.title, "Nightly CI đỏ");
  assert.deepEqual(created.body.labels, ["nightly-ci", "status:up-next", "priority:P1", "type:bug"]);
  assert.equal(status, 0);
});

test("nightly-card comments and closes the open issue when green", async (t) => {
  const { seen, status } = await runScript(t, "nightly-card.mjs", { CMS_CRON: "success", GITHUB_RUN_ID: "8" }, (method, url) => {
    if (url.startsWith("/repos/o/r/actions/workflows/ci.yml/runs")) return scheduled("success");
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
  const { status } = await runScript(t, "nightly-card.mjs", { CMS_CRON: "success", GITHUB_RUN_ID: "8", OPS_TOKEN: "" }, (method, url) =>
    url.startsWith("/repos/o/r/actions/workflows/ci.yml/runs") ? scheduled("failure") : url.startsWith("/repos/o/r/actions/runs/9/jobs") ? jobs("failure") : null);
  assert.equal(status, 1);
});

// issue-tracking.md rule 5 (owner 2026-12-01, ops#28): a merged PR closes its card, unless the card still has unticked steps.
const PR_URL = "https://github.com/o/r/pull/7";
const merged = (body, commits = []) => (method, url) => {
  if (url === "/repos/o/r/pulls/7") return [200, { number: 7, merged: true, merged_at: "2026-12-01T00:00:00Z", merge_commit_sha: "abc1234", html_url: PR_URL, body }];
  if (url.startsWith("/repos/o/r/pulls/7/commits")) return [200, commits.map((message) => ({ commit: { message } }))];
  return null;
};
const CARD = `Card: https://github.com${OPS.replace("/repos", "")}/issues/5`;
const card = (fields, comments = []) => (method, url) => {
  if (method === "GET" && url === `${OPS}/issues/5`) return [200, { number: 5, state: "open", body: "", labels: [], ...fields }];
  if (method === "GET" && url.startsWith(`${OPS}/issues/5/comments`)) return [200, comments];
  if (method !== "GET" && url.startsWith(`${OPS}/issues/5`)) return [200, {}];
  return null;
};
const both = (...routes) => (method, url) => routes.reduce((hit, r) => hit ?? r(method, url), null);

test("close-card closes the card of a PR merged by a push to main, then drops its status labels", async (t) => {
  const { status, seen } = await runScript(t, "close-card.mjs", { PR_NUMBER: "", MERGE_SHA: "abc1234" }, both(
    (method, url) => url === "/repos/o/r/commits/abc1234/pulls" ? [200, [{ number: 7, merged_at: "2026-12-01T00:00:00Z" }, { number: 8, merged_at: null }]] : null,
    card({ body: "- [x] done", labels: [{ name: "status:in-progress" }, { name: "tier:0" }] }), merged(`x\n${CARD}`)));
  assert.equal(status, 0);
  const writes = seen.filter((r) => r.method !== "GET").map((r) => `${r.method} ${r.url.replace(OPS, "")}`);
  assert.deepEqual(writes, ["PATCH /issues/5", "DELETE /issues/5/labels/status%3Ain-progress", "POST /issues/5/comments"], "close first, only status labels, then the comment");
  assert.deepEqual(seen.find((r) => r.method === "PATCH").body, { state: "closed", state_reason: "completed" });
  assert.ok(seen.some((r) => r.method === "POST" && r.body.body.includes(PR_URL) && /abc1234/.test(r.body.body)));
  assert.ok(!seen.some((r) => r.url.includes("/pulls/8")), "an unmerged PR of the commit is skipped");
});

test("close-card keeps a card with unticked steps open, and a re-run adds no second comment", async (t) => {
  const first = await runScript(t, "close-card.mjs", { PR_NUMBER: "7" }, both(card({ body: "- [x] a\n- [ ] b\n- [ ] c" }), merged(`x\n${CARD}`)));
  assert.equal(first.status, 0);
  assert.ok(first.seen.some((r) => r.method === "POST" && /còn 2 bước chưa tick/.test(r.body.body)));
  assert.ok(!first.seen.some((r) => r.method === "PATCH"), "the card stays open");
  const again = await runScript(t, "close-card.mjs", { PR_NUMBER: "7" }, both(card({ body: "- [ ] b" }, [{ body: `${PR_URL} đã merge` }]), merged(`x\n${CARD}`)));
  assert.equal(again.status, 0);
  assert.ok(!again.seen.some((r) => r.method !== "GET"), "the PR is already on the card");
});

test("close-card finds its earlier comment past the first 100 comments of a long card", async (t) => {
  const older = Array.from({ length: 100 }, (_, i) => ({ body: `note ${i}` }));
  const longCard = (method, url) => {
    // Comments since the merge hold the earlier close-card comment; the first page of all comments does not.
    if (method === "GET" && url.startsWith(`${OPS}/issues/5/comments`)) {
      return [200, url.includes("since=2026-12-01T00%3A00%3A00Z") ? [{ body: `${PR_URL} đã merge` }] : older];
    }
    return card({ body: "- [ ] b" })(method, url);
  };
  const run = await runScript(t, "close-card.mjs", { PR_NUMBER: "7" }, both(longCard, merged(`x\n${CARD}`)));
  assert.equal(run.status, 0);
  assert.ok(!run.seen.some((r) => r.method !== "GET"), "the PR is already on the card");
});

test("close-card finds the card in a commit message and leaves closed cards, chờ tạo, missing cards and unmerged PRs alone", async (t) => {
  const closedCard = await runScript(t, "close-card.mjs", { PR_NUMBER: "7" }, both(card({ state: "closed" }), merged("Card: chờ tạo", [`fix\n\n${CARD}`])));
  assert.equal(closedCard.status, 0);
  assert.ok(closedCard.seen.some((r) => r.url === `${OPS}/issues/5`), "the commit message card was read");
  assert.ok(!closedCard.seen.some((r) => r.method !== "GET"), "an already closed card is left as it is");
  const missing = await runScript(t, "close-card.mjs", { PR_NUMBER: "7" }, merged(`x\n${CARD}`));
  assert.equal(missing.status, 0, "a Card: link to a missing issue does not turn main red");
  assert.match(missing.stderr, /card #5 unreadable/);
  const pending = await runScript(t, "close-card.mjs", { PR_NUMBER: "7" }, merged("Card: chờ tạo"));
  assert.equal(pending.status, 0);
  assert.ok(!pending.seen.some((r) => r.url.startsWith(OPS)), "no card, no ops request");
  const open = await runScript(t, "close-card.mjs", { PR_NUMBER: "7" }, (method, url) => url === "/repos/o/r/pulls/7" ? [200, { number: 7, merged: false, body: CARD }] : null);
  assert.equal(open.status, 0);
  assert.ok(!open.seen.some((r) => r.url.startsWith(OPS)), "an unmerged PR closes nothing");
});

test("close-card leaves an ops pull request alone, and a missing write token keeps the run green", async (t) => {
  const pr = await runScript(t, "close-card.mjs", { PR_NUMBER: "7" }, both(card({ pull_request: {} }), merged(`x\n${CARD}`)));
  assert.equal(pr.status, 0);
  assert.ok(!pr.seen.some((r) => r.method !== "GET"), "a Card: link to an ops PR closes nothing");
  const { spawnSync } = await import("node:child_process");
  const run = spawnSync(process.execPath, [fileURLToPath(new URL("../../scripts/ci/close-card.mjs", import.meta.url))], { env: { ...process.env, OPS_TOKEN: "", PR_NUMBER: "7" }, encoding: "utf8" });
  assert.equal(run.status, 0);
  assert.match(run.stderr, /OPS_TOKEN .* not set/);
});

// The nightly main audit (design ops#63, "Bảo vệ main" 6) runs first in sweep-cards; a main whose newest commit is an
// old valid merge gives it nothing to check.
const quietMain = (routes) => (method, url) => mainRoutes({ main: at("m0", OLD) }, ...valid("m0"))(method, url) ?? routes(method, url);

test("sweep-cards strips status labels from closed cards, closes merged PR cards and comments on stale ones", async (t) => {
  const old = new Date(Date.now() - 9 * 864e5).toISOString();
  const { seen, status, stdout, stderr } = await runScript(t, "sweep-cards.mjs", {}, quietMain((method, url) => {
    if (method === "GET" && url.startsWith(`${OPS}/issues?state=closed&labels=status%3Ain-progress`)) return [200, [{ number: 4 }]];
    if (method === "GET" && url.startsWith(`${OPS}/issues?state=closed`)) return [200, []];
    if (method === "DELETE" && url === `${OPS}/issues/4/labels/status%3Ain-progress`) return [200, []];
    if (url.startsWith("/search/issues")) return [200, { items: [{ number: 50 }, { number: 51 }] }];
    if (method === "GET" && url.startsWith(`${OPS}/issues?state=open&per_page=100`)) return [200, []];
    if (url === "/repos/o/r/pulls/51") return [500, { message: "boom" }];
    if (url === "/repos/o/r/pulls/50") return [200, { merged: true, body: `Card: https://github.com/advertruongthinh-code/TruongThinhWebsite-ops/issues/7`, html_url: "https://x/pull/50", merge_commit_sha: "abcdef123456" }];
    if (url.startsWith("/repos/o/r/pulls/50/commits")) return [200, []];
    if (url === `${OPS}/issues/7`) return [200, { number: 7, state: "open", body: "done", labels: [{ name: "status:in-progress" }] }];
    if (url.startsWith(`${OPS}/issues/7/comments`)) return method === "POST" ? [201, {}] : [200, []];
    if (method === "PATCH" && url === `${OPS}/issues/7`) return [200, {}];
    if (method === "DELETE" && url === `${OPS}/issues/7/labels/status%3Ain-progress`) return [200, []];
    if (method === "GET" && url.startsWith(`${OPS}/issues?state=open&labels=status:in-progress`)) return [200, [{ number: 9, updated_at: old }, { number: 10, updated_at: now() }, { number: 11, updated_at: old, pull_request: {} }]];
    if (method === "POST" && url === `${OPS}/issues/9/comments`) return [201, {}];
    return null;
  }));
  assert.equal(status, 1, "a failing PR makes the run red but never stops the rest");
  assert.match(stdout, /Failed: PR #51/);
  assert.doesNotMatch(stdout + stderr, /TruongThinhWebsite-ops\/issues\/\d+ HTTP|boom/, "no ops path or API body in public logs");
  assert.ok(seen.some((r) => r.url.includes("merged%3A%3E%3D") ), "search carries the merged window");
  assert.ok(seen.some((r) => r.method === "DELETE" && r.url === `${OPS}/issues/4/labels/status%3Ain-progress`), "closed card loses its label");
  assert.ok(seen.some((r) => r.method === "PATCH" && r.url === `${OPS}/issues/7` && r.body.state === "closed"), "merged PR card closed");
  assert.ok(seen.some((r) => r.method === "POST" && r.url === `${OPS}/issues/9/comments`), "stale card commented");
  assert.ok(!seen.some((r) => /\/issues\/1[01]/.test(r.url)), "fresh card and pull request left alone");
});

// Owner 2026-12-06: card checkboxes reflect progress; the two reports below are the machine check.
test("card-report lists plan cards with every step ticked that are still open", async (t) => {
  const { status, stdout } = await runScript(t, "card-report.mjs", {}, (method, url) => {
    if (url.startsWith("/search/issues")) return [200, { items: [] }];
    if (url.includes("state=open&labels=type:plan")) return [200, [
      { number: 20, body: "- [x] a\n- [X] b" },
      { number: 21, body: "- [x] a\n- [ ] b" },
      { number: 22, body: "no steps" },
      { number: 23, body: null },
    ]];
    if (url.startsWith(`${OPS}/issues?`)) return [200, []];
    return null;
  });
  assert.match(stdout, /Đã tick hết mà còn mở: ops#20/);
  assert.doesNotMatch(stdout, /ops#2[123]/);
  assert.equal(status, 1);
});

test("close-card reports a card that was closed with unticked steps, once, and not a dropped one", async (t) => {
  const closed = { state: "closed", state_reason: "completed", body: "- [x] a\n- [ ] b\n- [ ] c" };
  const first = await runScript(t, "close-card.mjs", { PR_NUMBER: "7" }, both(card(closed), merged(`x\n${CARD}`)));
  assert.equal(first.status, 0);
  const writes = first.seen.filter((r) => r.method !== "GET");
  assert.deepEqual(writes.map((r) => `${r.method} ${r.url.replace(OPS, "")}`), ["POST /issues/5/comments"]);
  assert.match(writes[0].body.body, /đã đóng nhưng còn 2 bước chưa tick/);
  const again = await runScript(t, "close-card.mjs", { PR_NUMBER: "7" }, both(card(closed, [{ body: `${PR_URL} đã merge` }]), merged(`x\n${CARD}`)));
  assert.ok(!again.seen.some((r) => r.method !== "GET"), "the PR is already on the card");
  const dropped = await runScript(t, "close-card.mjs", { PR_NUMBER: "7" }, both(card({ ...closed, state_reason: "not_planned" }), merged(`x\n${CARD}`)));
  assert.ok(!dropped.seen.some((r) => r.method !== "GET"), "a card closed as not planned keeps its steps on purpose");
});

test("close-card also drops needs:owner from the card it closes", async (t) => {
  const { seen } = await runScript(t, "close-card.mjs", { PR_NUMBER: "7" }, both(
    card({ body: "- [x] done", labels: [{ name: "status:in-progress" }, { name: "needs:owner" }, { name: "type:task" }] }), merged(`x\n${CARD}`)));
  assert.deepEqual(seen.filter((r) => r.method === "DELETE").map((r) => r.url.replace(OPS, "")), ["/issues/5/labels/status%3Ain-progress", "/issues/5/labels/needs%3Aowner"]);
});

test("sweep-cards clears needs:owner on closed cards, never nudges a card waiting for the owner, and lists bad labels by number", async (t) => {
  const old = new Date(Date.now() - 9 * 864e5).toISOString();
  const named = (...names) => names.map((name) => ({ name }));
  const { seen, status, stdout } = await runScript(t, "sweep-cards.mjs", {}, quietMain((method, url) => {
    if (url.startsWith(`${OPS}/issues?state=closed&labels=needs%3Aowner`)) return [200, [{ number: 4 }]];
    if (url.startsWith(`${OPS}/issues?state=closed`)) return [200, []];
    if (method === "DELETE" && url === `${OPS}/issues/4/labels/needs%3Aowner`) return [200, []];
    if (url.startsWith("/search/issues")) return [200, { items: [] }];
    if (url.startsWith(`${OPS}/issues?state=open&labels=status:in-progress`)) return [200, [{ number: 9, updated_at: old, labels: named("status:in-progress", "needs:owner", "type:task") }]];
    if (url.startsWith(`${OPS}/issues?state=open&per_page=100`)) return [200, [
      { number: 12, labels: named("documentation") },
      { number: 13, labels: named("type:task", "chờ duyệt") },
      { number: 14, labels: named("type:plan", "status:blocked") },
      { number: 15, labels: [], pull_request: {} },
    ]];
    return null;
  }));
  assert.equal(status, 0, "the label list reports, it does not fail the run");
  assert.ok(seen.some((r) => r.method === "DELETE" && r.url === `${OPS}/issues/4/labels/needs%3Aowner`));
  assert.ok(!seen.some((r) => r.method === "POST"), "no nudge on a card waiting for the owner");
  assert.match(stdout, /ops#12: no type:\* label/);
  assert.match(stdout, /ops#13: label name is not ASCII/);
  assert.doesNotMatch(stdout, /ops#1[45]|documentation|chờ duyệt/, "numbers only in a public log");
});

// Commits of a fake main: each with its committer date and first parent; PRs by merge commit; check runs by head.
const recent = new Date(Date.now() - 3600e3).toISOString();
const mainRoutes = (commits, pulls = {}, checks = {}) => (method, url) => {
  let m = /^\/repos\/o\/r\/commits\/([^/?]+)$/.exec(url);
  if (m && commits[m[1]]) return [200, commits[m[1]]];
  m = /^\/repos\/o\/r\/commits\/([^/?]+)\/pulls$/.exec(url);
  if (m) return [200, pulls[m[1]] ?? []];
  m = /^\/repos\/o\/r\/commits\/([^/?]+)\/check-runs\?check_name=([^&]+)/.exec(url);
  if (m) return [200, { check_runs: (checks[m[1]] ?? []).includes(m[2]) ? [{ name: m[2], conclusion: "success" }] : [] }];
  return null;
};
const at = (sha, date, parent) => ({ sha, commit: { committer: { date } }, parents: parent ? [{ sha: parent }] : [] });
const OLD = "2026-01-01T00:00:00Z";
// The pulls and checks of a merge commit whose PR head had both checks green, as mainRoutes takes them.
const valid = (sha) => [{ [sha]: [{ number: 1, merged_at: OLD, base: { ref: "main" }, merge_commit_sha: sha, head: { sha: `h-${sha}` } }] }, { [`h-${sha}`]: ["static-release", "qa-docs"] }];

test("sweep-cards audits main before the cards, even without OPS_TOKEN: a direct commit makes the run red", async (t) => {
  const { status, stdout, seen } = await runScript(t, "sweep-cards.mjs", { OPS_TOKEN: "" },
    mainRoutes({ main: at("d1aaaaaaaaaaaaaa", recent, "m0"), m0: at("m0", OLD) }, ...valid("m0")));
  assert.equal(status, 1);
  assert.match(stdout, /Main audit: 1 commit/);
  assert.match(stdout, /d1aaaaaaaaaa.*not the merge commit of a merged PR/);
  assert.ok(!seen.some((r) => r.url.startsWith(OPS)), "the audit needs no ops token");
});

test("sweep-cards catches a direct commit under a valid merge at HEAD and still sweeps the cards", async (t) => {
  const routes = mainRoutes(
    { main: at("m2", recent, "d1"), d1: at("d1", recent, "m1"), m1: at("m1", OLD) },
    { m2: [{ number: 2, merged_at: recent, base: { ref: "main" }, merge_commit_sha: "m2", head: { sha: "h2" } }], ...valid("m1")[0] },
    { h2: ["static-release", "qa-docs"], ...valid("m1")[1] });
  const { status, stdout, seen } = await runScript(t, "sweep-cards.mjs", {}, (method, url) =>
    routes(method, url) ?? (url.startsWith("/search/issues") ? [200, { items: [] }] : url.startsWith(`${OPS}/issues?`) ? [200, []] : null));
  assert.equal(status, 1);
  assert.match(stdout, /Main audit: 2 commits/);
  assert.match(stdout, /Main audit: d1 /);
  assert.doesNotMatch(stdout, /Main audit: m2 /);
  assert.ok(seen.some((r) => r.url.startsWith(`${OPS}/issues?`)), "the card sweep still ran");
});

// Tier 3 review: a direct commit with an old committer date must not end the walk; only an old commit that passes does.
test("sweep-cards catches a backdated direct commit at main's tip", async (t) => {
  const { status, stdout } = await runScript(t, "sweep-cards.mjs", { OPS_TOKEN: "" }, mainRoutes({ main: at("d1", OLD, "m0"), m0: at("m0", OLD) }, ...valid("m0")));
  assert.equal(status, 1);
  assert.match(stdout, /Main audit: 1 commit/);
  assert.match(stdout, /Main audit: d1 /);
});

test("sweep-cards goes red when the audit cannot read main, naming the permission card-sweep.yml needs", async (t) => {
  const { status, stdout } = await runScript(t, "sweep-cards.mjs", { OPS_TOKEN: "" }, (method, url) =>
    url === "/repos/o/r/commits/main" ? [403, { message: "Resource not accessible by integration" }] : null);
  assert.equal(status, 1);
  assert.match(stdout, /Main audit could not run.*checks: read/);
});
