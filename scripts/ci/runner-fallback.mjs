// Runner fallback (card #1670, after PrintWork's runner-fallback.yml). While the repository variable CI_RUNNER is empty, CI
// runs on GitHub's runners. When GitHub refuses to start them (minutes or spending limit used up: a failed job with no runner,
// no step and a billing annotation), this sets CI_RUNNER_SINCE=<UTC month> and CI_RUNNER=pc and re-runs the failed jobs, which
// then go to the PC. In a new month a CI_RUNNER this module set (CI_RUNNER_SINCE present) is removed, so CI is back on GitHub;
// a CI_RUNNER the owner set by hand has no CI_RUNNER_SINCE and is never touched. A PC job whose runner died mid-job is re-run
// once. merge-gate runs it every round on the PC, so it needs no GitHub runner. Setting variables and re-running needs
// Variables and Actions write on GH_TOKEN; without them the round logs the refusal and the hint.
export const BILLING = /spending limit|billing|account payments|included minutes|budget|quota/i;
// Anchored to the start of GitHub's own message, so a job that prints the phrase does not match.
export const LOST = /^(The self-hosted runner: \S+ lost communication with the server|The runner has received a shutdown signal)/;
const WATCHED = new Set(['.github/workflows/ci.yml', '.github/workflows/docs.yml']);
const RED = new Set(['failure', 'startup_failure', 'cancelled']);
const KEEP_SEEN = 200;

export const utcMonth = (now) => new Date(now).toISOString().slice(0, 7);
const neverStarted = (job) => job.conclusion === 'failure' && !job.runner_name && !(job.steps ?? []).length;
const onPc = (job) => (job.labels ?? []).some((label) => label.startsWith('tt-pc'));

// The jobs of one run attempt and the annotation text per job id -> jobs GitHub refused for billing, jobs that lost a PC runner.
export function classify(jobs, notes) {
  const refused = [];
  const lost = [];
  for (const job of jobs) {
    const text = job.id in notes ? notes[job.id] : '';
    // No note (null: the token cannot read annotations) still counts a never-started job as refused; a lost runner needs the note.
    if (neverStarted(job) && (text === null || BILLING.test(text))) refused.push(job.id);
    else if (RED.has(job.conclusion) && onPc(job) && text !== null && LOST.test(text)) lost.push(job.id);
  }
  return { refused, lost };
}

export async function fallbackRound({ api, store, now, repo, dryRun = false, log = console.log }) {
  if (!dryRun && store.exists('stopped')) return;
  const r = `/repos/${repo}`;
  const get = async (path) => {
    const res = await api('GET', path);
    if (res.status >= 400) throw new Error(`GET ${path}: HTTP ${res.status}`);
    return res.data;
  };
  const write = async (method, path, body) => {
    if (dryRun) return log(`fallback: would ${method} ${path}${body ? ` ${JSON.stringify(body)}` : ''}`);
    const res = await api(method, path, { body });
    if (res.status === 404 && method === 'DELETE') return;
    if (res.status >= 400) throw new Error(`${method} ${path}: HTTP ${res.status}${res.status === 403 ? ' (GH_TOKEN needs Variables and Actions write, card #1670)' : ''}`);
  };
  const variable = async (name) => {
    const res = await api('GET', `${r}/actions/variables/${name}`);
    return res.status === 200 ? res.data?.value ?? '' : '';
  };
  const setVariable = (name, value, exists) =>
    exists ? write('PATCH', `${r}/actions/variables/${name}`, { name, value }) : write('POST', `${r}/actions/variables`, { name, value });

  // GitHub never refuses a public repo's jobs for billing, and the PC serves no job then (runner-slot.ps1): nothing to do.
  if (!(await get(r)).private) return;
  const month = utcMonth(now);
  let runner = await variable('CI_RUNNER');
  let since = await variable('CI_RUNNER_SINCE');
  if (since && since !== month) {
    await write('DELETE', `${r}/actions/variables/CI_RUNNER`);
    await write('DELETE', `${r}/actions/variables/CI_RUNNER_SINCE`);
    log(`fallback: ${month} began, CI_RUNNER set in ${since} removed; CI is back on GitHub's runners`);
    runner = '';
    since = '';
  }

  const state = store.read('fallback.json', { seen: [] });
  const seen = new Set(state.seen);
  const { workflow_runs: runs } = await get(`${r}/actions/runs?status=completed&per_page=50`);
  // Annotations need Checks read, which a fine-grained token may lack: a 403 there is "no note", never fatal.
  const note = async (id) => {
    const res = await api('GET', `${r}/check-runs/${id}/annotations`);
    if (res.status === 403) return null;
    if (res.status >= 400) throw new Error(`GET annotations ${id}: HTTP ${res.status}`);
    return res.data.map((a) => a.message).join(' ');
  };
  // One run's failure is logged and retried next round; it never blocks the runs after it.
  // Only the owner's own runs of this repo, the runs the PC would serve (pick-job.mjs refusal()): a fork or another actor
  // cannot move CI or spend re-runs with a crafted failure.
  const owner = repo.split('/')[0];
  const ours = (run) => run.head_repository?.full_name === repo && run.actor?.login === owner && run.triggering_actor?.login === owner;
  for (const run of runs.filter((run) => WATCHED.has(run.path) && RED.has(run.conclusion) && ours(run))) {
    const key = `${run.id}:${run.run_attempt}`;
    if (seen.has(key)) continue;
    try {
      ({ runner, since } = await oneRun({ get, note, write, setVariable, log, r, run, runner, since, month }));
      if (!dryRun) seen.add(key);
    } catch (error) {
      log(`fallback: run ${run.id}: ${error.message}`);
    }
  }
  if (!dryRun) store.write('fallback.json', { seen: [...seen].slice(-KEEP_SEEN) });
}

async function oneRun({ get, note, write, setVariable, log, r, run, runner, since, month }) {
  const { jobs } = await get(`${r}/actions/runs/${run.id}/attempts/${run.run_attempt}/jobs?per_page=100`);
  const notes = {};
  for (const job of jobs.filter((job) => neverStarted(job) || (RED.has(job.conclusion) && onPc(job)))) {
    notes[job.id] = await note(job.id);
  }
  const { refused, lost } = classify(jobs, notes);
  if (refused.length && !runner) {
    // CI_RUNNER_SINCE first: if CI_RUNNER then fails, next month's reset still finds the marker and cleans up.
    await setVariable('CI_RUNNER_SINCE', month, Boolean(since));
    await setVariable('CI_RUNNER', 'pc', false);
    [runner, since] = ['pc', month];
    log(`fallback: GitHub refused ${refused.length} job(s) of run ${run.id} for billing; CI_RUNNER=pc since ${month}`);
  }
  // Two re-runs at most for a refusal (a refusal that is not about minutes cannot loop), one for a lost PC runner.
  const limit = refused.length ? 3 : lost.length ? 2 : 0;
  if (limit && run.run_attempt < limit && (await isLatest(get, r, run))) {
    await write('POST', `${r}/actions/runs/${run.id}/rerun-failed-jobs`);
    log(`fallback: re-ran the failed jobs of run ${run.id} (${refused.length ? 'refused by GitHub' : 'PC runner lost'})`);
  }
  return { runner, since };
}

// A branch run that a newer run of the same workflow replaced is not re-run: it would rejoin the concurrency group and cancel
// the newer one. main keeps every run (nightly and pushes).
async function isLatest(get, r, run) {
  if (!run.head_branch || run.head_branch === 'main') return true;
  const { workflow_runs: newest } = await get(`${r}/actions/workflows/${run.workflow_id}/runs?branch=${encodeURIComponent(run.head_branch)}&per_page=1`);
  return newest[0]?.id === run.id;
}
