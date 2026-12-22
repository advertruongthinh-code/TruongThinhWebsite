// Stable suites (ci-test-suites R4, owner 2026-12-12 B1, B3): a suite blocks a ready PR only once it was green in each of the
// last STABLE_NIGHTS scheduled runs of ci.yml. A suite still red or flaky at night keeps running every night and is reported
// there, but does not hold PRs back.
// node scripts/ci/stable-suites.mjs   -> JSON list of stable suite ids (GH_TOKEN, GITHUB_REPOSITORY)
import { pathToFileURL } from "node:url";

export const STABLE_NIGHTS = 7;

// runs: the latest scheduled runs, newest first, each { status, conclusion, jobs: [{ name, conclusion }] }. A run still
// going, cancelled as a whole, or whose select job did not pass (runner down, billing) is no evidence: it is skipped, and a
// suite needs STABLE_NIGHTS such runs to qualify.
export function stableSuites(runs, ids, nights = STABLE_NIGHTS) {
  const ran = (run) => run.status === "completed" && run.conclusion !== "cancelled"
    && run.jobs.some((job) => job.name === "select" && job.conclusion === "success");
  const finished = runs.filter(ran).slice(0, nights);
  if (finished.length < nights) return [];
  return ids.filter((id) => finished.every((run) => run.jobs.some((job) => job.name === id && job.conclusion === "success")));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { GITHUB_API_URL = "https://api.github.com", GITHUB_REPOSITORY, GH_TOKEN } = process.env;
  const { manifest } = await import("./suites.mjs");
  const get = async (path) => {
    const res = await fetch(`${GITHUB_API_URL}/repos/${GITHUB_REPOSITORY}${path}`,
      { headers: { authorization: `Bearer ${GH_TOKEN}`, accept: "application/vnd.github+json" } });
    if (!res.ok) throw new Error(`GET ${path} HTTP ${res.status}`);
    return res.json();
  };
  let stable = [];
  try {
    const { workflow_runs: runs } = await get(`/actions/workflows/ci.yml/runs?event=schedule&per_page=${STABLE_NIGHTS + 3}`);
    for (const run of runs) run.jobs = (await get(`/actions/runs/${run.id}/jobs?per_page=100`)).jobs;
    stable = stableSuites(runs, Object.keys(manifest.suites).filter((id) => id !== "fast" && manifest.suites[id].smoke !== false));
    if (!stable.length) console.error(`::warning title=stable-suites::no browser suite was green in each of the last ${STABLE_NIGHTS} nights; this PR runs only fast and the suites its Suite: line names`);
  } catch (error) {
    // No history (API down, no token): no browser suite blocks; the nightly run still runs them all.
    console.error(`::warning title=stable-suites::${error.message}; no suite counts as stable, so this PR runs only fast and the suites its Suite: line names`);
  }
  console.log(JSON.stringify(stable));
}
