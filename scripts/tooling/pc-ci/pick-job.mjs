// Which queued job the PC serve loop takes next (docs/operations/pc-ci.md "Runner trên PC"). With CI_RUNNER set, ci.yml and
// docs.yml ask for the label tt-pc-<run_id>-<run_attempt> only when the owner's account started the run (and opened the PR),
// so a JIT runner registered with that one label can only take a job of that run. This module checks the same rule again on
// the PC before a runner is registered, because the workflow file at a PR head can say anything.
// runner-slot.ps1 -Serve pipes { repo, owner, claimed: [job id], runs: [run + { pr_author, jobs }] } as JSON on stdin (runs from
// GET /actions/runs, jobs from GET /actions/runs/{id}/jobs, pr_author from GET /pulls/{n}) and reads one JSON line:
// { job: { run_id, job_id, name, label } | null, refused: [{ run_id, reason }] }.
// Pinned with the PC scripts, so node: only.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const WORKFLOWS = ['.github/workflows/ci.yml', '.github/workflows/docs.yml'];
export const EVENTS = ['pull_request', 'push', 'schedule', 'workflow_dispatch'];

export const runLabel = (run) => `tt-pc-${run.id}-${run.run_attempt}`;
const same = (a, b) => typeof a === 'string' && typeof b === 'string' && a.toLowerCase() === b.toLowerCase();

// Why the PC must not run this run's jobs, or '' when it may.
export function refusal(run, { repo, owner }) {
  if (!WORKFLOWS.includes(run.path)) return `workflow ${run.path} is not served on the PC`;
  if (!EVENTS.includes(run.event)) return `event ${run.event} is not served on the PC`;
  if (!same(run.repository?.full_name, repo) || !same(run.head_repository?.full_name, repo)) return 'head is not this repository';
  if (!same(run.actor?.login, owner) || !same(run.triggering_actor?.login, owner)) {
    return `started by ${run.triggering_actor?.login ?? run.actor?.login ?? 'unknown'}, not the owner`;
  }
  if (run.event === 'pull_request' && !same(run.pr_author, owner)) return `PR opened by ${run.pr_author ?? 'unknown'}, not the owner`;
  return '';
}

// Only a queued job whose one label is its own run's PC label counts; the oldest such job of a trusted run wins.
// `claimed`: job ids another slot's serve loop is already starting a runner for (runner-slot.ps1 claims), never picked twice.
export function pickJob({ repo, owner, runs, claimed = [] }) {
  const taken = new Set((claimed ?? []).filter((id) => id != null).map(String));
  const refused = [];
  let best = null;
  // PowerShell can serialise an empty list as [null]: skip empty entries.
  for (const run of (runs ?? []).filter(Boolean)) {
    const label = runLabel(run);
    const waiting = (run.jobs ?? []).filter((job) => job?.status === 'queued' && job.labels?.length === 1 && same(job.labels[0], label)
      && !taken.has(String(job.id)));
    if (!waiting.length) continue;
    const reason = refusal(run, { repo, owner });
    if (reason) {
      refused.push({ run_id: run.id, reason });
      continue;
    }
    for (const job of waiting) {
      if (!best || Date.parse(job.created_at) < Date.parse(best.created_at)) best = { ...job, run_id: run.id, label };
    }
  }
  return { job: best && { run_id: best.run_id, job_id: best.id, name: best.name, label: best.label }, refused };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(JSON.stringify(pickJob(JSON.parse(readFileSync(0, 'utf8') || '{}'))));
}
