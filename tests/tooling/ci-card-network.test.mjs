// AGENTS.md "Card, label, board": card-report and nightly-card read and write the cards (issues of this repository) through
// the GitHub API. Each script runs as a child process against a local mock of the API; the tests assert the requests made.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { cardAction } from "../../scripts/ci/close-card.mjs";
import { OPS_CARD_MAP } from "../../scripts/docs/agents-rules.mjs";

// Cards are issues of the site repository since the move from the ops repository (owner 2026-12-12).
const OPS = "/repos/advertruongthinh-code/TruongThinhWebsite";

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
    env: { ...process.env, GITHUB_STEP_SUMMARY: "", GITHUB_API_URL: `http://127.0.0.1:${server.address().port}`, GITHUB_REPOSITORY: "o/r", GH_TOKEN: "x", HOURS: "24", ...env },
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
test("card-report lists merged PRs without a card link and reads no card", async (t) => {
  const { status, stdout, seen } = await runScript(t, "card-report.mjs", {}, (method, url) => {
    if (url.startsWith("/search/issues")) return [200, { items: [
      { number: 1, title: "x", body: `Card: https://github.com${OPS.replace("/repos", "")}/issues/5` },
      { number: 2, title: "y", body: "no card" },
    ] }];
    return null;
  });
  assert.match(stdout, /Cần backfill: #2\n/);
  assert.ok(!seen.some((r) => r.url.startsWith(OPS)), "plans and ticks on cards are not checked (owner 2026-12-10, #1365)");
  assert.equal(status, 1);
});

test("card-report says whether a PR with a Test đổi line also changed a spec of that test", async (t) => {
  const test = "tests/site/about-journey.e2e.mjs";
  const files = { 7: [test, "docs/designs/site/detail-pages.md"], 8: [test], 9: ["tests/site/harness.mjs"] };
  const { stdout } = await runScript(t, "card-report.mjs", {}, (method, url) => {
    if (url.startsWith("/search/issues")) return [200, { items: Object.keys(files).map((number) => ({ number, title: "t", body: `Card: chờ tạo${number === "9" ? "" : `\nTest đổi: lý do ${number}`}` })) }];
    if (url.startsWith("/repos/o/r/pulls/9/commits")) return [200, [{ commit: { message: "x\n\nTest đổi: trong commit" } }]];
    const number = url.match(/^\/repos\/o\/r\/pulls\/(\d+)\/files/)?.[1];
    return number ? [200, files[number].map((filename) => ({ filename }))] : null;
  });
  assert.match(stdout, /- #7 \(có sửa spec của test\): lý do 7\n/);
  assert.match(stdout, /- #8 \(KHÔNG sửa spec của tests\/site\/about-journey\.e2e\.mjs\): lý do 8\n/);
  assert.match(stdout, /- #9 \(test không thuộc spec nào\): trong commit\n/, "the line may be in a commit message only");
});

test("card-report does not list a Markdown-only PR as missing its card", async (t) => {
  const { status, stdout } = await runScript(t, "card-report.mjs", {}, (method, url) => {
    if (url.startsWith("/search/issues")) return [200, { items: [{ number: 6, title: "notes", body: "no card" }] }];
    if (url.startsWith("/repos/o/r/pulls/6/files")) return [200, [{ filename: "docs/reference/partners.md" }]];
    return null;
  });
  assert.match(stdout, /Cần backfill: không\n/);
  assert.equal(typeof status, "number");
});

test("card-report checks artifact storage and the minutes budget only while the repository is private (#1714)", async (t) => {
  const report = (repo, red = ["stranger/r"]) => runScript(t, "card-report.mjs", {}, (method, url) => {
    if (url === "/repos/o/r") return repo;
    if (url.startsWith("/search/issues")) return [200, { items: [] }];
    if (url.startsWith("/repos/o/r/actions/artifacts")) return [200, { artifacts: [{ size_in_bytes: 600e6, expired: false }] }];
    if (url.startsWith("/repos/o/r/actions/workflows/ci.yml/runs")) return [200, { workflow_runs: [{ conclusion: "success", created_at: now() }] }];
    if (url.startsWith("/repos/o/r/actions/runs")) return [200, { workflow_runs: red.map((full_name) => ({ name: "CI", event: "push", html_url: "u", head_repository: { full_name } })) }];
    if (url === "/repos/o/r/issues/1325") return [200, { labels: [] }];
    if (url.startsWith("/repos/o/r/issues/1325/comments")) return [200, []];
    return null;
  });
  const open = await report([200, { private: false }]);
  assert.equal(open.status, 0, open.stdout);
  assert.match(open.stdout, /Repo public: không tính/);
  assert.equal((await report([200, { private: false }], ["o/r"])).status, 1, "a red run on this repository's main still counts, a fork's does not");
  for (const repo of [[200, { private: true }], [500, {}]]) {
    const closed = await report(repo);
    assert.equal(closed.status, 1);
    assert.match(closed.stdout, /Dung lượng artifact: \d+ MB \/ 500 MB \(đỏ/);
  }
});

const jobs = (conclusion) => [200, { jobs: [{ name: "header", conclusion }, { name: "static-release", conclusion }] }];
// nightly-report.yml reads the scheduled ci.yml run of the night (scripts/tooling/pc-ci/README.md); its jobs carry the suites.
const scheduled = (conclusion) => [200, { workflow_runs: [{ id: 9, created_at: now(), status: "completed", conclusion, html_url: "https://github.com/o/r/actions/runs/9" }] }];

test("card-report edits its one marked comment on the status issue and labels it stale without a nightly in 48 hours (#1668)", async (t) => {
  const old = new Date(Date.now() - 50 * 3600e3).toISOString();
  const { stdout, seen } = await runScript(t, "card-report.mjs", {}, (method, url) => {
    if (url.startsWith("/search/issues") && url.includes("needs%3Aowner")) return [200, { items: [{ number: 40, title: "Duyệt ảnh" }] }];
    if (url.startsWith("/search/issues")) return [200, { items: [{ number: 1, title: "x", body: `Card: https://github.com${OPS.replace("/repos", "")}/issues/5` }] }];
    if (url.startsWith("/repos/o/r/actions/workflows/ci.yml/runs?event=schedule")) return [200, { workflow_runs: [{ created_at: old }] }];
    if (url.startsWith("/repos/o/r/actions/workflows/ci.yml/runs")) return [200, { workflow_runs: [{ conclusion: "success" }, { conclusion: "failure" }, { conclusion: "success" }, { conclusion: "cancelled" }] }];
    if (url.startsWith("/repos/o/r/issues/1325/comments") && method === "GET") return [200, [{ id: 3, body: "<!-- daily-report -->\nfake", user: { login: "someone" } }, { id: 4, body: "<!-- daily-report -->\nold", user: { login: "github-actions[bot]" } }]];
    if (url === "/repos/o/r/issues/1325") return [200, { labels: [] }];
    if (method !== "GET") return [200, {}];
    return null;
  });
  const patch = seen.find((r) => r.method === "PATCH");
  assert.equal(patch?.url, "/repos/o/r/issues/comments/4", "the marked comment is edited, not a new one");
  assert.match(patch.body.body, /^<!-- daily-report -->\n[\s\S]*#1 x[\s\S]*2\/3 lượt \(67%\)[\s\S]*#40 Duyệt ảnh[\s\S]*stale/);
  assert.ok(!seen.some((r) => r.method === "POST" && r.url.endsWith("/1325/comments")));
  assert.deepEqual(seen.find((r) => r.method === "POST" && r.url.endsWith("/1325/labels"))?.body, { labels: ["stale"] });
  assert.match(stdout, /không có nightly trong 48 giờ/);
});

test("daily report: green rate over finished runs, stale after 48 hours", async () => {
  const { dailyBody, nightlyStale } = await import("../../scripts/ci/daily-report.mjs");
  const now = Date.parse("2026-12-20T00:00:00Z");
  assert.equal(nightlyStale("2026-12-18T01:00:00Z", now), false);
  assert.equal(nightlyStale("2026-12-17T23:00:00Z", now), true);
  assert.equal(nightlyStale(undefined, now), true);
  const body = dailyBody({ date: "2026-12-20", merged: [], runs: [], queue: [], nightlyAt: "2026-12-19T19:00:00Z", now });
  assert.match(body, /PR đã merge trong 24 giờ: không\n- CI xanh: không có lượt nào xong\n- Chờ owner \(needs:owner\): không/);
  assert.doesNotMatch(body, /stale/);
});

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

test("nightly-card writes the card with the workflow's own token, no second secret", async (t) => {
  const { seen } = await runScript(t, "nightly-card.mjs", { CMS_CRON: "success", GITHUB_RUN_ID: "8", OPS_TOKEN: "" }, (method, url) =>
    url.startsWith("/repos/o/r/actions/workflows/ci.yml/runs") ? scheduled("failure") : url.startsWith("/repos/o/r/actions/runs/9/jobs") ? jobs("failure")
      : url.startsWith(`${OPS}/issues?`) ? [200, []] : url === `${OPS}/issues` ? [201, { number: 4 }] : null);
  assert.ok(seen.some((r) => r.method === "POST" && r.url === `${OPS}/issues`), "an empty OPS_TOKEN no longer skips the card");
});

// AGENTS.md "Card, label, board" (owner 2026-12-01, #1316): a merged PR closes its card, unless the card still has unticked steps.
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

test("close-card ticks the boxes of the Done: line in the PR or a commit, then closes the card with no box left (#1668)", async (t) => {
  const body = "## Tiến độ\r\n- [x] a\r\n- [ ] Sửa `merge-gate.mjs`\r\n- [ ] Viết test";
  const { status, seen } = await runScript(t, "close-card.mjs", { PR_NUMBER: "7" }, both(card({ body }), merged(`x\n${CARD}\nDone: sửa merge-gate.mjs`, ["y\n\nDone: VIẾT TEST."])));
  assert.equal(status, 0);
  const writes = seen.filter((r) => r.method !== "GET");
  assert.deepEqual(writes.map((r) => `${r.method} ${r.url.replace(OPS, "")}`), ["PATCH /issues/5", "PATCH /issues/5", "POST /issues/5/comments"], "tick, close, then say so");
  assert.equal(writes[0].body.body, "## Tiến độ\n- [x] a\n- [x] Sửa `merge-gate.mjs`\n- [x] Viết test");
  assert.deepEqual(writes[1].body, { state: "closed", state_reason: "completed" });
});

test("close-card: Done: ticks and reports x/y, a mismatch ticks nothing and asks for an update, a second run accepts its own ticks", () => {
  const pr = { html_url: PR_URL, merge_commit_sha: "abc1234" };
  const open = (body) => ({ number: 5, state: "open", body, labels: [] });
  const partial = cardAction(open("- [ ] a\n- [ ] b\n- [ ] c"), pr, [], ["a"]);
  assert.equal(partial.body, "- [x] a\n- [ ] b\n- [ ] c");
  assert.match(partial.comment, /còn 2 bước chưa tick \(1\/3\)/);
  assert.equal(partial.close, false);
  const mismatch = cardAction(open("- [ ] a x\n- [ ] a y"), pr, [], ["a", "zzz"]);
  assert.equal(mismatch.label, "status:needs-update");
  assert.equal(mismatch.body, undefined, "nothing ticked");
  assert.match(mismatch.comment, /`a` matches 2 unticked boxes; `zzz` matches 0/);
  const quoted = cardAction(open("- [ ] a"), pr, [], ["`z` [x](http://evil)"]);
  assert.match(quoted.comment, /`z \[x\]\(http:\/\/evil\)` matches 0/, "PR text reaches the card only inside a code span");
  const rerun = cardAction(open("- [x] a\n- [ ] b"), pr, [], ["a"]);
  assert.equal(rerun.label, undefined);
  assert.equal(rerun.body, null, "nothing new to write");
  assert.equal(cardAction(open("- [x] a"), pr, [], []).close, true, "Done: none closes as before");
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

test("close-card leaves a pull request alone: issues and PRs share their numbers in this repository", async (t) => {
  const pr = await runScript(t, "close-card.mjs", { PR_NUMBER: "7" }, both(card({ pull_request: {} }), merged(`x\n${CARD}`)));
  assert.equal(pr.status, 0);
  assert.ok(!pr.seen.some((r) => r.method !== "GET"), "a Card: link to a PR closes nothing");
});

test("close-card closes the moved card of an old ops Card: link, never the issue with the old number", async (t) => {
  const [[old, moved]] = Object.entries(OPS_CARD_MAP);
  const opsLink = `Card: https://github.com/advertruongthinh-code/TruongThinhWebsite-ops/issues/${old}`;
  const movedCard = (method, url) => {
    if (method === "GET" && url === `${OPS}/issues/${moved}`) return [200, { number: moved, state: "open", body: "- [x] done", labels: [] }];
    if (method === "GET" && url.startsWith(`${OPS}/issues/${moved}/comments`)) return [200, []];
    if (method !== "GET" && url.startsWith(`${OPS}/issues/${moved}`)) return [200, {}];
    return null;
  };
  const { status, seen } = await runScript(t, "close-card.mjs", { PR_NUMBER: "7" }, both(movedCard, merged(`x\n${opsLink}`)));
  assert.equal(status, 0);
  assert.ok(seen.some((r) => r.method === "PATCH" && r.url === `${OPS}/issues/${moved}`), "the moved card is closed");
  assert.ok(!seen.some((r) => r.url.startsWith(`${OPS}/issues/${old}/`) || r.url === `${OPS}/issues/${old}`), "the old number is never read");
});

// The nightly main audit (design #1351, "Bảo vệ main" 6) runs first in sweep-cards; a main whose newest commit is an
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
    if (url === "/repos/o/r/pulls/50") return [200, { merged: true, body: `Card: https://github.com/advertruongthinh-code/TruongThinhWebsite/issues/7`, html_url: "https://x/pull/50", merge_commit_sha: "abcdef123456" }];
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
  assert.doesNotMatch(stdout + stderr, /TruongThinhWebsite\/issues\/\d+ HTTP|boom/, "no card path or API body in the log");
  assert.ok(seen.some((r) => r.url.includes("merged%3A%3E%3D") ), "search carries the merged window");
  assert.ok(seen.some((r) => r.method === "DELETE" && r.url === `${OPS}/issues/4/labels/status%3Ain-progress`), "closed card loses its label");
  assert.ok(seen.some((r) => r.method === "PATCH" && r.url === `${OPS}/issues/7` && r.body.state === "closed"), "merged PR card closed");
  assert.ok(seen.some((r) => r.method === "POST" && r.url === `${OPS}/issues/9/comments`), "stale card commented");
  assert.ok(!seen.some((r) => /\/issues\/1[01]\b/.test(r.url)), "fresh card and pull request left alone");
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
  assert.match(stdout, /#12: no type:\* label/);
  assert.match(stdout, /#13: label name is not ASCII/);
  assert.doesNotMatch(stdout, /#1[45]|ops#|documentation|chờ duyệt/, "numbers only in the log");
});

// Commits of a fake main: each with its committer date and first parent; PRs by merge commit; green jobs by head (a ci.yml and a docs.yml run per head, ids <sha>.ci and <sha>.docs; qa-docs runs in docs.yml).
const recent = new Date(Date.now() - 3600e3).toISOString();
const mainRoutes = (commits, pulls = {}, checks = {}) => (method, url) => {
  let m = /^\/repos\/o\/r\/commits\/([^/?]+)$/.exec(url);
  if (m && commits[m[1]]) return [200, commits[m[1]]];
  m = /^\/repos\/o\/r\/commits\/([^/?]+)\/pulls$/.exec(url);
  if (m) return [200, pulls[m[1]] ?? []];
  m = /^\/repos\/o\/r\/actions\/runs\?head_sha=([^&]+)/.exec(url);
  if (m) return [200, { workflow_runs: ["ci", "docs"].map((wf) => ({ id: `${m[1]}.${wf}`, path: `.github/workflows/${wf}.yml`, event: "pull_request" })) }];
  m = /^\/repos\/o\/r\/actions\/runs\/([^/?]+)\.(ci|docs)\/jobs/.exec(url);
  if (m) return [200, { jobs: (checks[m[1]] ?? []).filter((name) => (name === "qa-docs" ? "docs" : "ci") === m[2]).map((name, i) => ({ id: i + 1, name, conclusion: "success" })) }];
  return null;
};
const at = (sha, date, parent) => ({ sha, commit: { committer: { date } }, parents: parent ? [{ sha: parent }] : [] });
const OLD = "2026-01-01T00:00:00Z";
// The pulls and checks of a merge commit whose PR head had both checks green, as mainRoutes takes them.
const valid = (sha) => [{ [sha]: [{ number: 1, merged_at: OLD, base: { ref: "main" }, merge_commit_sha: sha, head: { sha: `h-${sha}` } }] }, { [`h-${sha}`]: ["static-release", "qa-docs"] }];

// No card to sweep: every card list is empty and no PR merged in the window.
const noCards = (method, url) => (url.startsWith("/search/issues") ? [200, { items: [] }] : url.startsWith(`${OPS}/issues?`) ? [200, []] : null);

test("sweep-cards audits main before the cards: a direct commit makes the run red", async (t) => {
  const { status, stdout, seen } = await runScript(t, "sweep-cards.mjs", {},
    both(mainRoutes({ main: at("d1aaaaaaaaaaaaaa", recent, "m0"), m0: at("m0", OLD) }, ...valid("m0")), noCards));
  assert.equal(status, 1);
  assert.match(stdout, /Main audit: 1 commit/);
  assert.match(stdout, /d1aaaaaaaaaa.*not the merge commit of a merged PR/);
  assert.ok(seen.findIndex((r) => r.url.startsWith(`${OPS}/issues`)) > seen.findIndex((r) => r.url === "/repos/o/r/commits/main"), "the audit comes first");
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
  const { status, stdout } = await runScript(t, "sweep-cards.mjs", {}, both(mainRoutes({ main: at("d1", OLD, "m0"), m0: at("m0", OLD) }, ...valid("m0")), noCards));
  assert.equal(status, 1);
  assert.match(stdout, /Main audit: 1 commit/);
  assert.match(stdout, /Main audit: d1 /);
});

test("sweep-cards goes red when the audit cannot read main, naming the permission card-sweep.yml needs", async (t) => {
  const { status, stdout } = await runScript(t, "sweep-cards.mjs", {}, both((method, url) =>
    url === "/repos/o/r/commits/main" ? [403, { message: "Resource not accessible by integration" }] : null, noCards));
  assert.equal(status, 1);
  assert.match(stdout, /Main audit could not run.*actions: read/);
});

test("close-card reads the card again right before ticking, so an edit made meanwhile is kept (#1668)", async (t) => {
  let reads = 0;
  const route = (method, url) => {
    if (method === "GET" && url === `${OPS}/issues/5`) {
      reads += 1;
      return [200, { number: 5, state: "open", labels: [], body: reads === 1 ? "- [ ] a\n- [ ] b" : "- [ ] a\n- [ ] b\n- [ ] c mới" }];
    }
    if (method === "GET" && url.startsWith(`${OPS}/issues/5/comments`)) return [200, []];
    if (method !== "GET" && url.startsWith(`${OPS}/issues/5`)) return [200, {}];
    return null;
  };
  const { seen } = await runScript(t, "close-card.mjs", { PR_NUMBER: "7" }, both(route, merged(`x\n${CARD}\nDone: a`)));
  assert.equal(seen.find((r) => r.method === "PATCH").body.body, "- [x] a\n- [ ] b\n- [ ] c mới");
  assert.ok(seen.some((r) => r.method === "POST" && /\(1\/3\)/.test(r.body?.body ?? "")));
});
