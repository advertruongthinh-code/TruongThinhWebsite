// Main guard without a ruleset (design #1351, "Bảo vệ main"): every commit on main's first-parent chain is a commit the
// merge gate merged, or the merge commit of a merged PR whose head had static-release and qa-docs green. merge-gate.mjs
// and the nightly audit in sweep-cards.mjs share these two functions.
import assert from "node:assert/strict";
import { test } from "node:test";
import { firstParentChain, mainChainErrors } from "../../scripts/ci/main-chain.mjs";

// A fake GitHub API under /repos/<owner>/<repo>: commits with their first parent, PRs by merge commit, checks by head.
function api({ commits = {}, pulls = {}, checks = {}, dispatched = new Set() }) {
  const seen = [];
  const lookup = async (path) => {
    seen.push(path);
    let m = /^\/commits\/([^/?]+)\/pulls$/.exec(path);
    if (m) return pulls[m[1]] ?? [];
    // Two workflow runs per head, ci.yml and docs.yml (ids <sha>.ci, <sha>.docs), whose jobs carry the check results:
    // { name: [conclusion, ...] }. A job runs in its own workflow (qa-docs in docs.yml, the rest in ci.yml); `name@ci` or
    // `name@docs` puts it in the other one.
    m = /^\/actions\/runs\?head_sha=([^&]+)&per_page=100$/.exec(path);
    if (m) return { workflow_runs: checks[m[1]] ? ["ci", "docs"].map((wf) => ({ id: `${m[1]}.${wf}`, path: `.github/workflows/${wf}.yml`, event: dispatched.has(m[1]) ? "workflow_dispatch" : "pull_request" })) : [] };
    m = /^\/actions\/runs\/([^/?]+)\.(ci|docs)\/jobs\?per_page=100$/.exec(path);
    if (m) {
      let id = 0;
      const where = (key) => key.split("@")[1] ?? (key === "qa-docs" ? "docs" : "ci");
      return { jobs: Object.entries(checks[m[1]] ?? {}).filter(([key]) => where(key) === m[2])
        .flatMap(([key, all]) => all.map((conclusion) => ({ id: ++id, name: key.split("@")[0], conclusion }))) };
    }
    m = /^\/commits\/([^/?]+)$/.exec(path);
    if (m && commits[m[1]]) return commits[m[1]];
    throw new Error(`GET ${path} HTTP 404`);
  };
  return { lookup, seen };
}
const merged = (sha, head, extra = {}) => [{ number: Number(sha.replace(/\D/g, "")) || 1, merged_at: "2026-12-07T00:00:00Z", base: { ref: "main" }, merge_commit_sha: sha, head: { sha: head }, ...extra }];
const green = { "static-release": ["success"], "qa-docs": ["failure", "success"] };

test("a chain of merges whose PR heads had both checks green passes", async () => {
  const { lookup } = api({ pulls: { m2: merged("m2", "h2"), m1: merged("m1", "h1") }, checks: { h2: green, h1: green } });
  assert.deepEqual(await mainChainErrors(["m2", "m1"], new Set(), lookup), []);
});

test("a static-release or qa-docs job from another workflow file does not count (#1668)", async () => {
  const forged = { "static-release@docs": ["success"], "qa-docs@ci": ["success"] };
  const { lookup } = api({ pulls: { m1: merged("m1", "h1") }, checks: { h1: forged } });
  const [error] = await mainChainErrors(["m1"], new Set(), lookup);
  assert.match(error.reason, /no green static-release, qa-docs/);
});

test("a green static-release from a workflow_dispatch run does not count: it runs the branch's code", async () => {
  const { lookup } = api({ pulls: { m1: merged("m1", "h1") }, checks: { h1: green }, dispatched: new Set(["h1"]) });
  assert.match((await mainChainErrors(["m1"], new Set(), lookup))[0].reason, /no green static-release, qa-docs/);
});

test("a direct commit under a valid merge at HEAD is caught, and the walk does not stop at the valid HEAD", async () => {
  const { lookup } = api({ pulls: { m2: merged("m2", "h2") }, checks: { h2: green } });
  const errors = await mainChainErrors(["m2", "d1"], new Set(), lookup);
  assert.deepEqual(errors.map((e) => e.sha), ["d1"]);
  assert.match(errors[0].reason, /not the merge commit of a merged PR/);
});

test("a PR that only contains the commit, an unmerged PR or a PR into another base does not vouch for it", async () => {
  const { lookup } = api({
    pulls: {
      a: merged("other", "h"),
      b: merged("b", "h", { merged_at: null }),
      c: merged("c", "h", { base: { ref: "release" } }),
    },
    checks: { h: green },
  });
  assert.deepEqual((await mainChainErrors(["a", "b", "c"], new Set(), lookup)).map((e) => e.sha), ["a", "b", "c"]);
});

// Tier 3 review: a fast-forward push of a PR head to main marks the PR merged with its head as merge commit.
test("a PR whose merge commit is its own head (a fast-forward push to main) does not vouch for it", async () => {
  const { lookup } = api({ pulls: { h1: merged("h1", "h1") }, checks: { h1: green } });
  assert.deepEqual((await mainChainErrors(["h1"], new Set(), lookup)).map((e) => e.sha), ["h1"]);
});

test("a merge whose PR head lacks a green static-release or qa-docs is caught, naming the missing check", async () => {
  const { lookup } = api({
    pulls: { m1: merged("m1", "h1"), m2: merged("m2", "h2") },
    checks: { h1: { "static-release": ["success"], "qa-docs": ["failure"] }, h2: { "static-release-draft": ["success"], "qa-docs": ["success"] } },
  });
  const errors = await mainChainErrors(["m1", "m2"], new Set(), lookup);
  assert.deepEqual(errors.map((e) => e.sha), ["m1", "m2"]);
  assert.match(errors[0].reason, /qa-docs/);
  assert.doesNotMatch(errors[0].reason, /static-release/);
  assert.match(errors[1].reason, /static-release/);
});

test("a commit the merge gate merged (known) passes without an API call", async () => {
  const { lookup, seen } = api({});
  assert.deepEqual(await mainChainErrors(["k1"], new Set(["k1"]), lookup), []);
  assert.deepEqual(seen, []);
});

test("the first-parent walk stops at the stop point, which is not part of the chain", async () => {
  const commit = (sha, parent, date = "2026-12-07T00:00:00Z") => ({ sha, commit: { committer: { date } }, parents: parent ? [{ sha: parent }, { sha: `side-${sha}` }] : [] });
  const { lookup, seen } = api({ commits: { main: commit("c3", "c2"), c2: commit("c2", "c1"), c1: commit("c1", "c0"), c0: commit("c0", null) } });
  assert.deepEqual(await firstParentChain(lookup, "main", (c) => c.sha === "c1"), ["c3", "c2"]);
  assert.ok(!seen.some((p) => p.includes("side-")), "second parents are not walked");
  assert.ok(!seen.includes("/commits/c0"), "nothing below the stop point is read");
  assert.deepEqual(await firstParentChain(lookup, "main", () => false), ["c3", "c2", "c1", "c0"], "the root ends the walk");
  assert.deepEqual(await firstParentChain(lookup, "main", async (c) => c.sha === "c2"), ["c3"], "the stop test may be async");
});

test("a walk that never meets its stop point fails instead of reading main's whole history", async () => {
  const commits = Object.fromEntries(Array.from({ length: 300 }, (_, i) => [i ? `c${i}` : "main", { sha: `c${i}`, commit: { committer: { date: "2026-12-07T00:00:00Z" } }, parents: [{ sha: `c${i + 1}` }] }]));
  await assert.rejects(firstParentChain(api({ commits }).lookup, "main", () => false), /stop point/);
});
