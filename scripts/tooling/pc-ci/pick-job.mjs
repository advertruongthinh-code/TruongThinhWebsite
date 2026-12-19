// Which queued job the PC serve loop takes next (scripts/tooling/pc-ci/README.md "Runner trên PC"). With CI_RUNNER set, the workflows
// of POLICY ask for the label tt-pc-<run_id>-<run_attempt> only for a run of main's code or one the owner's account started
// (and, for a PR, opened), so a JIT runner registered with that one label can only take a job of that run. This module checks the same rule again on
// the PC before a runner is registered, because the workflow file at a PR head can say anything.
// runner-slot.ps1 -Serve pipes { repo, owner, claimed: [job id], runs: [run + { pr_author, jobs }] } as JSON on stdin (runs from
// GET /actions/runs, jobs from GET /actions/runs/{id}/jobs, pr_author from GET /pulls/{n}) and reads one JSON line:
// { job: { run_id, job_id, name, label } | null, refused: [{ run_id, reason }] }.
// Pinned with the PC scripts, so node: only.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

// Workflows the PC serves and the events each may come from. `main`: only runs of the default branch's code (a push to main,
// a schedule, a dispatch on main), because these hold deploy or ops secrets or need no PR code. ci.yml and docs.yml also take
// PRs and dispatches on any branch, under the owner rule below. automerge.yml, owner-gate.yml and card-close.yml are not
// served: their job skips while CI_RUNNER is set (merge-gate replaces them). cms-variants.yml is not served either: it needs
// apt-get, ffmpeg and the AWS CLI of an Ubuntu runner.
const wf = (name) => `.github/workflows/${name}.yml`;
const ALL = ['pull_request', 'push', 'schedule', 'workflow_dispatch'];
const OPS = ['schedule', 'workflow_dispatch'];
const DEPLOY = ['push', 'schedule', 'workflow_dispatch'];
const DISPATCH = ['workflow_dispatch'];
export const POLICY = {
  [wf('ci')]: { events: ALL },
  [wf('docs')]: { events: ALL },
  [wf('card-report')]: { events: OPS, main: true },
  [wf('card-sweep')]: { events: OPS, main: true },
  [wf('skill-bump')]: { events: OPS, main: true },
  [wf('nightly-report')]: { events: OPS, main: true },
  [wf('issue-label')]: { events: ['issues'], main: true },
  [wf('deploy-demo')]: { events: DEPLOY, main: true },
  [wf('deploy-admin')]: { events: DEPLOY, main: true },
  [wf('release')]: { events: DISPATCH, main: true },
  [wf('rollback')]: { events: DISPATCH, main: true },
  [wf('cms-check')]: { events: DISPATCH, main: true },
  [wf('cms-parity')]: { events: DISPATCH, main: true },
  [wf('cms-pull')]: { events: DISPATCH, main: true },
};
export const WORKFLOWS = Object.keys(POLICY);

export const runLabel = (run) => `tt-pc-${run.id}-${run.run_attempt}`;
const same = (a, b) => typeof a === 'string' && typeof b === 'string' && a.toLowerCase() === b.toLowerCase();
// A schedule or an issue event runs main's code whoever its actor is (a schedule's actor can be github-actions[bot]).
const MAIN_CODE = ['schedule', 'issues'];

// Why the PC must not run this run's jobs, or '' when it may.
export function refusal(run, { repo, owner }) {
  const policy = POLICY[run.path];
  if (!policy) return `workflow ${run.path} is not served on the PC`;
  if (!policy.events.includes(run.event)) return `event ${run.event} is not served on the PC`;
  if (!same(run.repository?.full_name, repo) || !same(run.head_repository?.full_name, repo)) return 'head is not this repository';
  if ((policy.main || MAIN_CODE.includes(run.event)) && run.head_branch !== 'main') return `${run.path} (${run.event}) runs on the PC only from main`;
  if (MAIN_CODE.includes(run.event)) return '';
  if (!same(run.actor?.login, owner) || !same(run.triggering_actor?.login, owner)) {
    return `started by ${run.triggering_actor?.login ?? run.actor?.login ?? 'unknown'}, not the owner`;
  }
  if (run.event === 'pull_request' && !same(run.pr_author, owner)) return `PR opened by ${run.pr_author ?? 'unknown'}, not the owner`;
  return '';
}

// Order of service: deploys and other main-only workflows first, then PR runs, then the rest (a nightly or a full dispatch,
// which can hold every slot for an hour); oldest first within a rank.
export const rank = (run) => (POLICY[run.path]?.main ? 0 : run.event === 'pull_request' ? 1 : 2);

// Only a queued job whose one label is its own run's PC label counts; among trusted runs the best rank wins, then the oldest.
// `claimed`: job ids another slot's serve loop is already starting a runner for (runner-slot.ps1 claims), never picked twice.
// Heavy jobs (the browser suites of ci.yml's matrix other than fast) ask for `<run label>-heavy`, so their runners take only
// heavy jobs; at most `maxHeavy` run at once (`heavyRunning` counts the heavy claims), because several browser suites at once
// on one PC make timing-bound e2e checks flip. Light jobs (select, fast, lint, docs, deploys) fill the other slots.
export const HEAVY = '-heavy';
export function pickJob({ repo, owner, runs, claimed = [], heavyRunning = 0, maxHeavy = 1 }) {
  const taken = new Set((claimed ?? []).filter((id) => id != null).map(String));
  const heavyFull = heavyRunning >= maxHeavy;
  const refused = [];
  let best = null;
  // PowerShell can serialise an empty list as [null]: skip empty entries.
  for (const run of (runs ?? []).filter(Boolean)) {
    const label = runLabel(run);
    const waiting = (run.jobs ?? []).filter((job) => job?.status === 'queued' && job.labels?.length === 1
      && (same(job.labels[0], label) || (!heavyFull && same(job.labels[0], label + HEAVY))) && !taken.has(String(job.id)));
    if (!waiting.length) continue;
    const reason = refusal(run, { repo, owner });
    if (reason) {
      refused.push({ run_id: run.id, reason });
      continue;
    }
    for (const job of waiting) {
      const candidate = { ...job, run_id: run.id, label: job.labels[0], rank: rank(run) };
      const better = !best || candidate.rank < best.rank || (candidate.rank === best.rank && Date.parse(job.created_at) < Date.parse(best.created_at));
      if (better) best = candidate;
    }
  }
  return { job: best && { run_id: best.run_id, job_id: best.id, name: best.name, label: best.label, heavy: best.label.endsWith(HEAVY) }, refused };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(JSON.stringify(pickJob(JSON.parse(readFileSync(0, 'utf8') || '{}'))));
}
