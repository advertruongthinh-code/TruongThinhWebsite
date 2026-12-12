// Main guard without a ruleset (design ops#63, "Bảo vệ main" 2): every commit on main's first-parent chain must be one the
// merge gate merged, or the merge commit of a merged PR into main whose head had static-release and qa-docs green (the
// Automerge rule). Shared by merge-gate.mjs (stop point: the last verified SHA) and the nightly audit in sweep-cards.mjs
// (stop point: 26 hours back). node: modules only, so it stays inside merge-gate's pinned import closure; the caller
// passes `lookup(path)`, a GET of the GitHub API under /repos/<owner>/<repo> resolving to the parsed JSON.

export const REQUIRED_CHECKS = ["static-release", "qa-docs"];
export const MAX_WALK = 200;

// SHAs of the first-parent chain from `head` (a SHA or branch), newest first, up to the first commit `stop(commit)`
// accepts (sync or async), which is left out. `commit` is the JSON of GET /commits/{sha}.
export async function firstParentChain(lookup, head, stop) {
  const chain = [];
  for (let ref = head; ref; ) {
    const commit = await lookup(`/commits/${ref}`);
    if (await stop(commit)) return chain;
    if (chain.length === MAX_WALK) throw new Error(`main-chain: no stop point within ${MAX_WALK} first-parent commits of ${head}`);
    chain.push(commit.sha);
    ref = commit.parents?.[0]?.sha;
  }
  return chain;
}

// The commits of `commits` (SHAs) that break the rule, as [{ sha, reason }]. `known` is a Set of SHAs the merge gate merged.
export async function mainChainErrors(commits, known, lookup) {
  const errors = [];
  for (const sha of commits) {
    if (known.has(sha)) continue;
    // /commits/{sha}/pulls also lists PRs that only contain the commit; only the PR this commit merged vouches for it. A PR
    // whose merge commit is its own head was "merged" by a fast-forward push to main, not by a merge.
    const pr = (await lookup(`/commits/${sha}/pulls`))
      .find((p) => p.merged_at && p.base?.ref === "main" && p.merge_commit_sha === sha && p.head?.sha !== sha);
    if (!pr) {
      errors.push({ sha, reason: "not the merge commit of a merged PR into main" });
      continue;
    }
    const missing = [];
    for (const name of REQUIRED_CHECKS) {
      const { check_runs: runs } = await lookup(`/commits/${pr.head.sha}/check-runs?check_name=${name}&per_page=100`);
      if (!runs.some((run) => run.name === name && run.conclusion === "success")) missing.push(name);
    }
    if (missing.length) errors.push({ sha, reason: `PR #${pr.number} head ${pr.head.sha.slice(0, 12)} has no green ${missing.join(", ")}` });
  }
  return errors;
}
