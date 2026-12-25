// Main guard without a ruleset (design #1351, "Bảo vệ main" 2): every commit on main's first-parent chain must be one the
// merge gate merged, or the merge commit of a merged PR into main whose head had static-release and qa-docs green (the
// Automerge rule). Shared by merge-gate.mjs (stop point: the last verified SHA) and the nightly audit in sweep-cards.mjs
// (stop point: 26 hours back). node: modules only, so it stays inside merge-gate's pinned import closure; the caller
// passes `lookup(path)`, a GET of the GitHub API under /repos/<owner>/<repo> resolving to the parsed JSON.

// Each required check counts only from its own workflow file (#1668): a job of the same name in another workflow is ignored.
export const REQUIRED_WORKFLOW = { "static-release": ".github/workflows/ci.yml", "qa-docs": ".github/workflows/docs.yml" };
export const REQUIRED_CHECKS = Object.keys(REQUIRED_WORKFLOW);
export const MAX_WALK = 200;

// Check results come from the Actions API, not /check-runs: a fine-grained token (merge-gate's tt-pc-gate) has no Checks
// permission, while Actions: read covers both lists. A job's name is the name of the check it reports, and these lists hold
// only GitHub Actions jobs, so another app cannot add a check of the same name.
export const runsPath = (sha) => `/actions/runs?head_sha=${sha}&per_page=100`;
export const jobsPath = (runId) => `/actions/runs/${runId}/jobs?per_page=100`;

// Every job of the latest attempt of each run in `runs` (a workflow_runs list), oldest first (job ids grow with each run),
// minus a required check's job from a workflow other than its own or from a run that is not a pull_request run (a
// workflow_dispatch of a branch runs that branch's code and could report a green static-release). Every caller reads PR heads.
export async function jobsOfRuns(runs, lookup) {
  const jobs = [];
  const trusted = (job, run) => !Object.hasOwn(REQUIRED_WORKFLOW, job.name) || (REQUIRED_WORKFLOW[job.name] === run.path && run.event === "pull_request");
  for (const run of runs) jobs.push(...(await lookup(jobsPath(run.id))).jobs.filter((job) => trusted(job, run)));
  return jobs.sort((a, b) => a.id - b.id);
}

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
    const jobs = await jobsOfRuns((await lookup(runsPath(pr.head.sha))).workflow_runs, lookup);
    const missing = REQUIRED_CHECKS.filter((name) => !jobs.some((job) => job.name === name && job.conclusion === "success"));
    if (missing.length) errors.push({ sha, reason: `PR #${pr.number} head ${pr.head.sha.slice(0, 12)} has no green ${missing.join(", ")}` });
  }
  return errors;
}
