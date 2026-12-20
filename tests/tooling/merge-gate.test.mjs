// merge-gate (scripts/tooling/pc-ci/README.md, static-release R10): the Windows process that gates and merges PRs once CI runs on the
// PC. Cases come from automerge.test.mjs and owner-gate.test.mjs. Each round runs against an in-memory GitHub and an
// in-memory state folder; the tests assert the API calls and the files written, not the source text.
import assert from "node:assert/strict";
import { test } from "node:test";
import { decide, gateKey, runRound } from "../../scripts/ci/merge-gate.mjs";

const HEAD = "0123456789abcdef0123456789abcdef01234567";
const OTHER = "fedcba9876543210fedcba9876543210fedcba98";
const MAIN = "1111111111111111111111111111111111111111";
const MERGED = "2222222222222222222222222222222222222222";
// 03:00 Vietnam time: before the daily budget round, so these cases make no billing call.
const T0 = Date.parse("2026-12-08T20:00:00Z");
const T1 = T0 + 60_000;

const check = (name, conclusion = "success", id = 1, app = "github-actions") => ({ id, name, status: conclusion ? "completed" : "in_progress", conclusion, app: { slug: app } });
const GREEN = [check("static-release"), check("qa-docs")];
const pull = (extra = {}) => ({
  number: 12, state: "open", draft: false, updated_at: "2026-12-08T19:00:00Z", labels: [{ name: "type:task" }],
  head: { sha: HEAD, ref: "claude/x", repo: { full_name: "o/r" } }, base: { ref: "main" }, changed_files: 1, ...extra,
});

function fakeGitHub(options = {}) {
  const s = {
    private: true, runner: '["self-hosted","tt-pc"]', head: MAIN, etag: '"e1"', pulls: [pull()],
    checks: { [HEAD]: GREEN }, files: [{ filename: "docs/designs/site/x.md" }], reread: (pr) => pr,
    commits: /** @type {object[] | null} */ (null), pullsOf: /** @type {Record<string, object[]> | undefined} */ (undefined), conflict: /** @type {number[]} */ ([]), ciRuns: /** @type {object[] | undefined} */ (undefined), event: /** @type {string | undefined} */ (undefined), attempt: /** @type {number | undefined} */ (undefined), ...options,
  };
  const calls = [];
  /** @param {string} method @param {string} path @param {{ body?: any, etag?: string }} [options] */
  const api = async (method, path, { body, etag } = {}) => {
    calls.push({ method, path, body, etag });
    const p = new URL(path, "http://x").pathname;
    let m;
    if (method === "GET" && p === "/repos/o/r") return { status: 200, data: { private: s.private } };
    if (method === "GET" && p === "/repos/o/r/actions/variables/CI_RUNNER") return s.runner ? { status: 200, data: { value: s.runner } } : { status: 404, data: {} };
    if (method === "GET" && p === "/repos/o/r/commits/main") return { status: 200, data: { sha: s.head } };
    if (method === "GET" && p === "/repos/o/r/commits") return { status: 200, data: s.commits ?? [] };
    if (method === "GET" && (m = p.match(/^\/repos\/o\/r\/commits\/(\w+)\/pulls$/))) return { status: 200, data: s.pullsOf?.[m[1]] ?? [] };
    if (method === "GET" && p === "/repos/o/r/pulls") {
      return etag === s.etag ? { status: 304, data: null, etag } : { status: 200, data: s.pulls, etag: s.etag };
    }
    // Two workflow runs per head, ci.yml and docs.yml (ids <sha>_ci, <sha>_docs); a check is a job of its `path`, by default
    // its own workflow (qa-docs in docs.yml, the rest in ci.yml). The Actions API lists only GitHub Actions jobs, so a
    // check of another app never appears there.
    if (method === "GET" && p === "/repos/o/r/actions/runs") {
      const sha = new URL(path, "http://x").searchParams.get("head_sha") ?? "";
      const tag = `"c${sha}-${JSON.stringify(s.checks[sha] ?? []).length}-${s.attempt ?? 1}"`;
      const runs = ["ci", "docs"].map((wf) => ({ id: `${sha}_${wf}`, run_attempt: s.attempt ?? 1, path: `.github/workflows/${wf}.yml`, event: s.event ?? "pull_request" }));
      return etag === tag ? { status: 304, data: null, etag } : { status: 200, data: { workflow_runs: s.checks[sha] ? runs : [] }, etag: tag };
    }
    if (method === "GET" && (m = p.match(/^\/repos\/o\/r\/actions\/runs\/(\w+)_(ci|docs)\/jobs$/))) {
      const where = (c) => c.path ?? (c.name === "qa-docs" ? "docs" : "ci");
      return { status: 200, data: { jobs: (s.checks[m[1]] ?? []).filter((c) => c.app.slug === "github-actions" && where(c) === m[2]) } };
    }
    if (method === "POST" && p === "/graphql") return { status: 200, data: { data: {} } };
    if (method === "GET" && p === "/repos/o/r/actions/workflows/ci.yml/runs") return { status: 200, data: { workflow_runs: s.ciRuns ?? [] } };
    if (method === "POST" && /^\/repos\/o\/r\/issues\/\d+\/comments$/.test(p)) return { status: 201, data: {} };
    if (method === "GET" && /^\/repos\/o\/r\/pulls\/\d+\/files$/.test(p)) {
      const page = Number(new URL(path, "http://x").searchParams.get("page") ?? 1);
      return { status: 200, data: page === 1 ? s.files : [] };
    }
    if (method === "GET" && (m = p.match(/^\/repos\/o\/r\/pulls\/(\d+)$/))) return { status: 200, data: s.reread(s.pulls.find((pr) => pr.number === Number(m[1]))) };
    if (method === "PUT" && (m = p.match(/^\/repos\/o\/r\/pulls\/(\d+)\/merge$/))) {
      return s.conflict?.includes(Number(m[1])) ? { status: 405, data: { message: "not mergeable" } } : { status: 200, data: { merged: true, sha: MERGED } };
    }
    // Adding labels updates the PR like GitHub does: new labels, new updated_at, so the list ETag changes.
    if (method === "POST" && (m = p.match(/^\/repos\/o\/r\/issues\/(\d+)\/labels$/))) {
      s.pulls = s.pulls.map((pr) => (pr.number === Number(m[1]) ? { ...pr, labels: [...pr.labels, ...body.labels.map((name) => ({ name }))] } : pr));
      s.etag = `"e${calls.length}"`;
      return { status: 200, data: [] };
    }
    if (method === "POST" && /^\/repos\/o\/r\/statuses\//.test(p)) return { status: 201, data: {} };
    if (method === "DELETE" && /^\/repos\/o\/r\/git\/refs\/heads\//.test(p)) return { status: 204, data: null };
    return { status: 404, data: { message: `not mocked ${method} ${path}` } };
  };
  const named = (method, pattern) => calls.filter((c) => c.method === method && pattern.test(c.path));
  return { api, calls, named, s };
}

function memStore(initial = {}) {
  const files = structuredClone(initial);
  return {
    files,
    read: (name, fallback) => (name in files ? structuredClone(files[name]) : fallback),
    write: (name, data) => { files[name] = structuredClone(data); },
    exists: (name) => name in files,
    touch: (name) => { files[name] = ""; },
  };
}

const VERIFIED = { "merged.json": { lastVerified: MAIN, shas: [] } };
const noChainErrors = async () => [];

async function round(gh, store, now, extra = {}) {
  const log = [];
  await runRound({ api: gh.api, store, now, repo: "o/r", log: (line) => log.push(line), chainErrors: noChainErrors, ...extra });
  return log;
}

// Two rounds: the first gates, the second may merge.
async function twoRounds(options, extra) {
  const gh = fakeGitHub(options);
  const store = memStore(VERIFIED);
  await round(gh, store, T0, extra);
  await round(gh, store, T1, extra);
  return { gh, store, merges: gh.named("PUT", /\/merge$/) };
}

test("green and gated in an earlier round: merges with the head sha and records the merge", async () => {
  const { gh, store, merges } = await twoRounds();
  assert.equal(merges.length, 1);
  assert.deepEqual(merges[0].body, { sha: HEAD, merge_method: "merge" });
  assert.ok(store.files["merged.json"].shas.includes(MERGED));
  assert.equal(gh.named("DELETE", /\/git\/refs\/heads\/claude\/x$/).length, 1, "branch deleted");
});

test("gated in the same round: not merged yet", async () => {
  const gh = fakeGitHub();
  const store = memStore(VERIFIED);
  await round(gh, store, T0);
  assert.equal(gh.named("PUT", /\/merge$/).length, 0);
  assert.ok(store.files["gated.json"][gateKey(pull())], "gate recorded");
});

test("hold, draft and a PR from a fork are never merged", async () => {
  for (const extra of [{ labels: [{ name: "type:task" }, { name: "hold" }] }, { draft: true },
    { head: { sha: HEAD, ref: "main", repo: { full_name: "someone/fork" } } }]) {
    const { merges } = await twoRounds({ pulls: [pull(extra)] });
    assert.equal(merges.length, 0, JSON.stringify(extra));
  }
});

test("head moved between the read and the merge: not merged", async () => {
  const { merges } = await twoRounds({ reread: (pr) => ({ ...pr, head: { ...pr.head, sha: OTHER } }) });
  assert.equal(merges.length, 0);
});

test("hold added between the read and the merge: not merged", async () => {
  const { merges } = await twoRounds({ reread: (pr) => ({ ...pr, labels: [...pr.labels, { name: "hold" }] }) });
  assert.equal(merges.length, 0);
});

test("base changed: the old gate key does not count, the PR is gated again and not merged", async () => {
  const gh = fakeGitHub();
  const store = memStore(VERIFIED);
  await round(gh, store, T0);
  gh.s.pulls = [pull({ base: { ref: "release" }, updated_at: "2026-12-08T20:00:30Z" })];
  gh.s.etag = '"e2"';
  await round(gh, store, T1);
  assert.equal(gh.named("PUT", /\/merge$/).length, 0);
  assert.ok(store.files["gated.json"][gateKey(gh.s.pulls[0])], "new key gated");
});

test("qa-docs not green, or only static-release-draft: not merged", async () => {
  for (const runs of [[check("static-release"), check("qa-docs", "failure")], [check("static-release-draft"), check("qa-docs")],
    [check("static-release")]]) {
    const { merges } = await twoRounds({ checks: { [HEAD]: runs } });
    assert.equal(merges.length, 0, JSON.stringify(runs));
  }
});

test("the latest run of a check decides: a re-run that turned green merges", async () => {
  const { merges } = await twoRounds({ checks: { [HEAD]: [check("static-release", "failure", 1), check("static-release", "success", 2), check("qa-docs")] } });
  assert.equal(merges.length, 1);
});

test("a PR touching .github/ gets no hold and merges once green (hold comes only from the owner)", async () => {
  const { gh, merges } = await twoRounds({ files: [{ filename: ".github/workflows/ci.yml" }] });
  assert.equal(gh.named("POST", /\/issues\/12\/labels$/).length, 0);
  assert.equal(merges.length, 1);
});

test("a PR without a type:* label gets type:task", async () => {
  const { gh } = await twoRounds({ pulls: [pull({ labels: [] })] });
  assert.deepEqual(gh.named("POST", /\/issues\/12\/labels$/)[0].body, { labels: ["type:task"] });
});

test("the owner-gate status is written for display only", async () => {
  const { gh } = await twoRounds();
  const status = gh.named("POST", /\/statuses\//);
  assert.equal(status.length, 1);
  assert.equal(status[0].body.context, "owner-gate");
});

test("private repo with empty CI_RUNNER, or the stopped file: nothing is gated or merged", async () => {
  for (const [options, files] of [[{ runner: "" }, VERIFIED], [{}, { ...VERIFIED, stopped: "" }]]) {
    const gh = fakeGitHub(options);
    const store = memStore(files);
    await round(gh, store, T0);
    await round(gh, store, T1);
    assert.equal(gh.calls.filter((c) => c.method !== "GET").length, 0, JSON.stringify(options));
    assert.equal(store.files["gated.json"], undefined);
  }
});

// Automerge merges with GITHUB_TOKEN, which GitHub refuses for a PR that changes .github/workflows/ (403, no workflows
// permission): on a public repo merge-gate still gates and merges, CI_RUNNER set or not.
test("public repo: a green PR touching a workflow is gated, then merged, with or without CI_RUNNER", async () => {
  for (const runner of ['["self-hosted","tt-pc"]', ""]) {
    const { merges } = await twoRounds({ private: false, runner, files: [{ filename: ".github/workflows/ci.yml" }] });
    assert.equal(merges.length, 1, `runner ${JSON.stringify(runner)}`);
  }
});

test("main has a foreign commit, even under a valid merge at HEAD: stopped is created and nothing merges", async () => {
  const gh = fakeGitHub({ head: MERGED, commits: [
    { sha: MERGED, parents: [{ sha: OTHER }] }, { sha: OTHER, parents: [{ sha: MAIN }] }, { sha: MAIN, parents: [] }] });
  const store = memStore(VERIFIED);
  const seen = [];
  const chainErrors = async (commits) => { seen.push(commits.map((c) => c.sha)); return [`${OTHER} is not a merge of a green PR`]; };
  await round(gh, store, T0, { chainErrors });
  await round(gh, store, T1, { chainErrors });
  assert.deepEqual(seen[0], [MERGED, OTHER], "first-parent chain from HEAD back to lastVerified");
  assert.ok("stopped" in store.files);
  assert.equal(gh.named("PUT", /\/merge$/).length, 0);
});

test("a clean main chain moves lastVerified to HEAD", async () => {
  const gh = fakeGitHub({ head: MERGED, commits: [{ sha: MERGED, parents: [{ sha: MAIN }] }, { sha: MAIN, parents: [] }] });
  const store = memStore(VERIFIED);
  await round(gh, store, T0);
  assert.equal(store.files["merged.json"].lastVerified, MERGED);
  assert.ok(!("stopped" in store.files));
});

// The default chain check is main-chain.mjs (design step 1) over the same API: the merge commit of a merged PR into main whose
// head had static-release and qa-docs green passes; a commit no PR merged stops the gate.
test("default chain check: a merge of a green PR moves lastVerified", async () => {
  const PR_HEAD = "3333333333333333333333333333333333333333";
  const gh = fakeGitHub({
    head: MERGED, commits: [{ sha: MERGED, parents: [{ sha: MAIN }] }, { sha: MAIN, parents: [] }],
    pullsOf: { [MERGED]: [{ number: 7, merged_at: "2026-12-12T00:00:00Z", base: { ref: "main" }, merge_commit_sha: MERGED, head: { sha: PR_HEAD } }] },
    checks: { [HEAD]: GREEN, [PR_HEAD]: GREEN },
  });
  const store = memStore(VERIFIED);
  await round(gh, store, T0, { chainErrors: undefined });
  assert.equal(store.files["merged.json"].lastVerified, MERGED);
  assert.ok(!("stopped" in store.files));
});

test("default chain check: a commit no PR merged creates stopped and nothing merges", async () => {
  const gh = fakeGitHub({ head: MERGED, commits: [{ sha: MERGED, parents: [{ sha: MAIN }] }, { sha: MAIN, parents: [] }] });
  const store = memStore(VERIFIED);
  const first = await round(gh, store, T0, { chainErrors: undefined });
  await round(gh, store, T1, { chainErrors: undefined });
  assert.ok("stopped" in store.files);
  assert.ok(first.some((line) => line.includes(`${MERGED.slice(0, 12)}: not the merge commit of a merged PR into main`)), first.join("\n"));
  assert.equal(gh.named("PUT", /\/merge$/).length, 0);
});

test("a 304 on the PR list reads no PR details, and a PR gated in round 1 still merges in round 2", async () => {
  const { gh, merges } = await twoRounds();
  const second = gh.calls.slice(gh.calls.findLastIndex((c) => c.path.startsWith("/repos/o/r/pulls?")));
  assert.equal(second[0].etag, '"e1"');
  assert.equal(second.filter((c) => /\/pulls\/12\/files/.test(c.path)).length, 0, "no file list on 304");
  assert.equal(merges.length, 1);
});

test("checks are read every round with the ETag of the last answer, so a re-run turning red is seen", async () => {
  const { gh } = await twoRounds();
  const reads = gh.named("GET", /\/actions\/runs\?head_sha=/);
  assert.equal(reads.length, 2);
  assert.ok(reads[1].etag, "second read sends If-None-Match");
});

test("--dry-run on a public repo with empty CI_RUNNER still decides and writes nothing", async () => {
  const gh = fakeGitHub({ private: false, runner: "" });
  const store = memStore(VERIFIED);
  const before = structuredClone(store.files);
  const log = await round(gh, store, T0, { dryRun: true });
  assert.ok(log.some((line) => /would merge #12/.test(line)), log.join("\n"));
  assert.equal(gh.calls.filter((c) => c.method !== "GET").length, 0);
  assert.deepEqual(store.files, before);
});

test("--dry-run gates a CMS PR without hold and reports would merge", async () => {
  const gh = fakeGitHub({ files: [{ filename: "src/worker/a.js" }] });
  const log = await round(gh, memStore(VERIFIED), T0, { dryRun: true });
  assert.ok(log.some((line) => /would gate #12 /.test(line) && !/hold/.test(line)), log.join("\n"));
  assert.ok(log.some((line) => /would merge #12/.test(line)), log.join("\n"));
});

test("decide: the pure rule for one PR", () => {
  const key = gateKey(pull());
  const green = { "static-release": "success", "qa-docs": "success" };
  assert.equal(decide({ pr: pull(), repo: "o/r", gated: {}, checks: green, roundStart: T1 }).action, "gate");
  assert.equal(decide({ pr: pull(), repo: "o/r", gated: { [key]: { at: T0 } }, checks: green, roundStart: T1 }).action, "merge");
  assert.equal(decide({ pr: pull(), repo: "o/r", gated: { [key]: { at: T1 } }, checks: green, roundStart: T1 }).action, "wait");
  // The live label decides: a PR the owner put on hold waits, and merges once the owner removes it.
  assert.equal(decide({ pr: pull({ labels: [{ name: "hold" }] }), repo: "o/r", gated: { [key]: { at: T0 } }, checks: green, roundStart: T1 }).action, "wait");
  assert.equal(decide({ pr: pull(), repo: "o/r", gated: { [key]: { at: T0 } }, checks: green, roundStart: T1 }).action, "merge");
  assert.equal(gateKey(pull()), `12:main:${HEAD}`);
});

test("a merge refused by GitHub (405) for one PR does not stop the next PR, and is not recorded", async () => {
  const second = pull({ number: 13, head: { sha: OTHER, ref: "claude/y", repo: { full_name: "o/r" } } });
  const { gh, store, merges } = await twoRounds({ pulls: [pull(), second], conflict: [12], checks: { [HEAD]: GREEN, [OTHER]: GREEN } });
  assert.deepEqual(merges.map((c) => c.path), ["/repos/o/r/pulls/12/merge", "/repos/o/r/pulls/13/merge"]);
  assert.deepEqual(store.files["merged.json"].shas, [MERGED], "only #13 recorded");
  assert.ok(store.files["etag.json"], "state still saved");
  assert.ok(gh.calls.length);
});

test("main turns foreign after a PR was gated: no merge; the same PR merges when main stays clean", async () => {
  for (const foreign of [true, false]) {
    const gh = fakeGitHub();
    const store = memStore(VERIFIED);
    const chainErrors = async () => (foreign ? [`${OTHER} is not a merge of a green PR`] : []);
    await round(gh, store, T0, { chainErrors });
    gh.s.head = MERGED;
    gh.s.commits = [{ sha: MERGED, parents: [{ sha: OTHER }] }, { sha: OTHER, parents: [{ sha: MAIN }] }, { sha: MAIN, parents: [] }];
    await round(gh, store, T1, { chainErrors });
    assert.equal(gh.named("PUT", /\/merge$/).length, foreign ? 0 : 1, `foreign ${foreign}`);
    assert.equal("stopped" in store.files, foreign);
  }
});

test("lastVerified missing from main's first-parent chain (history rewritten): stopped", async () => {
  const gh = fakeGitHub({ head: MERGED, commits: [{ sha: MERGED, parents: [{ sha: OTHER }] }, { sha: OTHER, parents: [] }] });
  const store = memStore(VERIFIED);
  await round(gh, store, T0);
  assert.ok("stopped" in store.files);
});

test("the re-read before the merge stops a draft, a new base or a closed PR", async () => {
  for (const late of [{ draft: true }, { base: { ref: "release" } }, { state: "closed" }]) {
    const { merges } = await twoRounds({ reread: (pr) => ({ ...pr, ...late }) });
    assert.equal(merges.length, 0, JSON.stringify(late));
  }
});

test("check history: the newest run wins, an unfinished re-run is not green, other apps do not count", async () => {
  const cases = [
    [[check("static-release", "success", 1), check("static-release", "failure", 2), check("qa-docs")], 0],
    [[check("static-release", "success", 1), check("static-release", null, 2), check("qa-docs")], 0],
    [[check("static-release", "failure", 1), check("static-release", "success", 2, "spoof"), check("qa-docs")], 0],
  ];
  for (const [runs, expected] of cases) {
    const { merges } = await twoRounds({ checks: { [HEAD]: runs } });
    assert.equal(merges.length, expected, JSON.stringify(runs));
  }
});

test("decide: a draft or a fork waits even when gated and green", () => {
  const green = { "static-release": "success", "qa-docs": "success" };
  const gated = { [gateKey(pull())]: { at: T0 } };
  assert.equal(decide({ pr: pull({ draft: true }), repo: "o/r", gated, checks: green, roundStart: T1 }).action, "wait");
  assert.equal(decide({ pr: pull({ head: { sha: HEAD, ref: "x", repo: { full_name: "f/r" } } }), repo: "o/r", gated, checks: green, roundStart: T1 }).action, "wait");
});

test("static-release counts only from ci.yml and qa-docs only from docs.yml (#1668)", async () => {
  const forged = [{ ...check("static-release"), path: "docs" }, { ...check("qa-docs"), path: "ci" }];
  const { merges } = await twoRounds({ checks: { [HEAD]: forged } });
  assert.equal(merges.length, 0);
});

test("GitHub auto-merge on a PR is turned off, even on a held PR; --dry-run only says so", async () => {
  const held = pull({ auto_merge: { merge_method: "merge" }, node_id: "PR_x", labels: [{ name: "type:task" }, { name: "hold" }] });
  const { gh, merges } = await twoRounds({ pulls: [held] });
  const off = gh.named("POST", /^\/graphql$/);
  assert.equal(off.length, 1, "disabled once: the cached PR remembers it");
  assert.match(off[0].body.query, /disablePullRequestAutoMerge/);
  assert.equal(off[0].body.variables.id, "PR_x");
  assert.equal(merges.length, 0);
  const dry = fakeGitHub({ pulls: [held] });
  const log = await round(dry, memStore(VERIFIED), T0, { dryRun: true });
  assert.equal(dry.named("POST", /^\/graphql$/).length, 0);
  assert.ok(log.some((line) => /would disable auto-merge on #12/.test(line)), log.join("\n"));
});

test("after its own merge merge-gate runs close-card for the PR; a close-card error is logged, not thrown", async () => {
  const closed = [];
  const { merges } = await twoRounds({}, { closeCard: async (number) => { closed.push(number); return `PR #${number}: card #5 closed`; } });
  assert.equal(merges.length, 1);
  assert.deepEqual(closed, [12]);
  const gh = fakeGitHub();
  const store = memStore(VERIFIED);
  const extra = { closeCard: async () => { throw new Error("HTTP 502"); } };
  await round(gh, store, T0, extra);
  const log = await round(gh, store, T1, extra);
  assert.ok(log.some((line) => /close-card: #12: HTTP 502/.test(line)), log.join("\n"));
});

test("CI red 3 times in a row on a PR: one comment and needs:owner; a cancelled run neither counts nor breaks the streak", async () => {
  const runOf = (conclusion, i) => ({ conclusion, html_url: `https://x/runs/${i}` });
  const red = [check("static-release", "failure"), check("qa-docs")];
  const streak = ["failure", "cancelled", "failure", "failure"].map(runOf);
  const { gh, merges } = await twoRounds({ checks: { [HEAD]: red }, ciRuns: streak });
  assert.equal(merges.length, 0);
  const comments = gh.named("POST", /\/issues\/12\/comments$/);
  assert.equal(comments.length, 1, "asked once, not every round");
  assert.match(comments[0].body.body, /đỏ 3 lần liên tiếp.*runs\/0.*runs\/2.*runs\/3/);
  assert.ok(gh.named("POST", /\/issues\/12\/labels$/).some((c) => c.body.labels.includes("needs:owner")));
  assert.match(gh.named("GET", /\/workflows\/ci\.yml\/runs/)[0].path, /branch=claude%2Fx&event=pull_request&status=completed/);
  for (const ciRuns of [["failure", "success", "failure", "failure"].map(runOf), ["failure", "failure"].map(runOf)]) {
    const other = await twoRounds({ checks: { [HEAD]: red }, ciRuns });
    assert.equal(other.gh.named("POST", /\/comments$/).length, 0, JSON.stringify(ciRuns));
  }
  const asked = await twoRounds({ checks: { [HEAD]: red }, ciRuns: streak, pulls: [pull({ labels: [{ name: "type:task" }, { name: "needs:owner" }] })] });
  assert.equal(asked.gh.named("GET", /\/workflows\/ci\.yml\/runs/).length, 0, "already waiting on the owner");
});

test("CI red streak also counts a draft PR, whose summary check is static-release-draft", async () => {
  const red = [check("static-release-draft", "failure"), check("qa-docs")];
  const ciRuns = ["failure", "failure", "failure"].map((conclusion, i) => ({ conclusion, html_url: `https://x/runs/${i}` }));
  const { gh } = await twoRounds({ checks: { [HEAD]: red }, ciRuns, pulls: [pull({ draft: true })] });
  assert.equal(gh.named("POST", /\/issues\/12\/comments$/).length, 1);
});

test("checks of a workflow_dispatch run do not count: a dispatch on the branch runs the branch's code", async () => {
  const { merges } = await twoRounds({ event: "workflow_dispatch" });
  assert.equal(merges.length, 0);
});

test("close-card runs only for a merge into main", async () => {
  const closed = [];
  const { merges } = await twoRounds({ pulls: [pull({ base: { ref: "release" } })] }, { closeCard: async (n) => { closed.push(n); return ""; } });
  assert.equal(merges.length, 1);
  assert.deepEqual(closed, []);
});

test("CI red streak is read again when the head's latest ci.yml run changes (a re-run), not every round", async () => {
  const runOf = (conclusion, i) => ({ conclusion, html_url: `https://x/runs/${i}` });
  const gh = fakeGitHub({ checks: { [HEAD]: [check("static-release", "failure"), check("qa-docs")] }, ciRuns: ["failure", "failure"].map(runOf) });
  const store = memStore(VERIFIED);
  await round(gh, store, T0);
  await round(gh, store, T1);
  await round(gh, store, T1 + 60_000);
  assert.equal(gh.named("GET", /\/workflows\/ci\.yml\/runs/).length, 1, "same run: read once");
  gh.s.ciRuns = ["failure", "failure", "failure"].map(runOf);
  gh.s.attempt = 2;
  await round(gh, store, T1 + 120_000);
  assert.equal(gh.named("POST", /\/issues\/12\/comments$/).length, 1, "the re-run made it three");
});
