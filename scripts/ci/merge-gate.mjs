// merge-gate (docs/operations/pc-ci.md "merge-gate", static-release R10): once CI runs on the PC (repository variable
// CI_RUNNER set) this Windows process replaces owner-gate.yml and automerge.yml. merge-gate.ps1 runs one round a minute from a
// pinned copy (E:\tt-ci\bin\<sha>\, install-tasks.ps1) with the token tt-pc-gate in GH_TOKEN. A round:
//   1. stops when the repo is not private, CI_RUNNER is empty or E:\tt-ci\gate\stopped exists;
//   2. checks the first-parent chain of main since the last verified commit; a foreign commit creates `stopped`;
//   3. once a day after 07:00 Vietnam time reads the account's billing usage and updates the issue "Ngân sách Actions";
//   4. reads open PRs with an ETag; gates a new <pr>:<base>:<head> (hold, type:task, display status owner-gate) into
//      gated.json; merges a PR gated in an earlier round whose static-release and qa-docs are green, after reading it again.
// --dry-run skips step 1, gates in memory and writes nothing: it prints "would gate" and "would merge".
// Only node: modules and relative files: the closure is pinned without node_modules (scripts/ci/import-closure.mjs).
//   node scripts/ci/merge-gate.mjs [--dry-run] | --mark switchedAt|printworkMovedAt | --self-test
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { actionsMinutes, budgetBody, budgetTitle, forecast, hostedJobMinutes } from './budget.mjs';
import { importClosure } from './import-closure.mjs';
import { gate, listPrFiles } from './owner-gate.mjs';

export const REQUIRED = ['static-release', 'qa-docs'];
const ICT = 7 * 3600e3; // Vietnam time, no daylight saving.
const MARKS = ['switchedAt', 'printworkMovedAt'];
const KEEP_MERGED = 500;

export const gateKey = (pr) => `${pr.number}:${pr.base.ref}:${pr.head.sha}`;
const hasLabel = (pr, name) => pr.labels.some((l) => l.name === name);

// Placeholder until scripts/ci/main-chain.mjs (design step 1, mainChainErrors(commits, known, lookup)) is on main: it fails
// closed, so a real round never merges without the chain check. Wiring it is one import in place of this function.
export async function mainChainErrorsPendingStep1() {
  return ['main-chain.mjs (design step 1) is not on main yet: merge-gate cannot verify main and does not merge'];
}

// One PR: gate it, merge it, or wait. `checks` maps a check name to the conclusion of its latest run on the head.
export function decide({ pr, repo, gated, checks, roundStart }) {
  if (pr.head.repo?.full_name !== repo) return { action: 'wait', reason: 'from a fork, never merged here' };
  const entry = gated[gateKey(pr)];
  if (!entry) return { action: 'gate', reason: 'no gate for this base and head' };
  if (pr.draft) return { action: 'wait', reason: 'draft' };
  if (hasLabel(pr, 'hold')) return { action: 'wait', reason: 'hold' };
  if (entry.at >= roundStart) return { action: 'wait', reason: 'gated in this round' };
  const red = REQUIRED.filter((name) => checks[name] !== 'success');
  if (red.length) return { action: 'wait', reason: `${red.join(', ')} not green` };
  return { action: 'merge', reason: 'gated in an earlier round, checks green' };
}

// Latest run per check name (ids grow with each run).
const latestChecks = (runs) => {
  const latest = {};
  for (const run of [...runs].sort((a, b) => a.id - b.id)) latest[run.name] = run.conclusion;
  return latest;
};
const allGreen = (checks) => REQUIRED.every((name) => checks[name] === 'success');
const slim = (pr) => ({
  number: pr.number, draft: pr.draft, updated_at: pr.updated_at, labels: pr.labels.map(({ name }) => ({ name })),
  head: { sha: pr.head.sha, ref: pr.head.ref, repo: { full_name: pr.head.repo?.full_name } }, base: { ref: pr.base.ref },
});

export async function runRound(ctx) {
  const { api, store, now, repo, dryRun = false, log = console.log } = ctx;
  const r = `/repos/${repo}`;
  const must = async (method, path, options) => {
    const res = await api(method, path, options);
    if (res.status >= 400) throw new Error(`${method} ${path}: HTTP ${res.status}`);
    return res;
  };
  if (!dryRun) {
    if (store.exists('stopped')) return log('stopped: the file gate\\stopped exists; investigate main, then delete it');
    if (!(await must('GET', r)).data.private) return log('repo is not private: Automerge merges');
    const runner = await api('GET', `${r}/actions/variables/CI_RUNNER`);
    if (runner.status !== 200 || !runner.data?.value) return log('CI_RUNNER is empty: Automerge merges');
  }
  if (!(await checkMain({ ...ctx, must, r }))) return;
  if (!dryRun) await budgetRound({ ...ctx, must, r }).catch((error) => log(`budget: ${error.message}`));
  await driftRound({ ...ctx, must, r }).catch((error) => log(`drift: ${error.message}`));

  const cache = store.read('etag.json', { pulls: null, checks: {} });
  const listed = await api('GET', `${r}/pulls?state=open&base=main&per_page=100`, { etag: cache.pulls?.etag });
  let pulls;
  if (listed.status === 304 && cache.pulls) pulls = cache.pulls.list;
  else {
    if (listed.status >= 300) throw new Error(`GET pulls: HTTP ${listed.status}`);
    pulls = listed.data.map(slim);
    cache.pulls = { etag: listed.etag, list: pulls };
  }
  const gated = store.read('gated.json', {});
  for (const pr of pulls) {
    const checks = await readChecks({ api, r, cache, sha: pr.head.sha });
    let decision = decide({ pr, repo, gated, checks, roundStart: now });
    if (decision.action === 'gate') {
      const details = (await must('GET', `${r}/pulls/${pr.number}`)).data;
      const files = await listPrFiles(async (query) => (await must('GET', `${r}/pulls/${pr.number}/files${query}`)).data);
      const result = gate(details, files);
      const key = gateKey(pr);
      if (dryRun) {
        log(`would gate #${pr.number} ${key}: ${result.reason}${result.needsHold ? ' (hold)' : ''}`);
        // Nothing persists between dry-run rounds: judge the merge now, as if the gate came from an earlier round.
        if (result.needsHold) continue;
        decision = decide({ pr, repo, gated: { [key]: { at: -Infinity } }, checks, roundStart: now });
      } else {
        if (result.add.length) await must('POST', `${r}/issues/${pr.number}/labels`, { body: { labels: result.add } });
        gated[key] = { at: now, hold: result.needsHold };
        store.write('gated.json', gated);
        // Display only: merge trusts gated.json, never this status.
        await must('POST', `${r}/statuses/${pr.head.sha}`, { body: { state: 'success', context: 'owner-gate', description: result.reason.slice(0, 140) } });
        log(`gated #${pr.number} ${key}: ${result.reason}`);
        continue;
      }
    }
    if (decision.action !== 'merge') {
      log(`#${pr.number}: ${decision.reason}`);
      continue;
    }
    await merge({ ...ctx, must, r, pr });
  }
  if (!dryRun) store.write('etag.json', cache);
}

// Check runs of a head with an ETag; a head already green on both required checks is not read again.
async function readChecks({ api, r, cache, sha }) {
  const cached = cache.checks[sha];
  if (cached && allGreen(cached.map)) return cached.map;
  const res = await api('GET', `${r}/commits/${sha}/check-runs?per_page=100`, { etag: cached?.etag });
  if (res.status === 304 && cached) return cached.map;
  if (res.status >= 300) throw new Error(`GET check-runs ${sha}: HTTP ${res.status}`);
  const map = latestChecks(res.data.check_runs);
  cache.checks[sha] = { etag: res.etag, map };
  return map;
}

async function merge({ store, dryRun, log, must, r, repo, pr }) {
  const { data: latest } = await must('GET', `${r}/pulls/${pr.number}`);
  const late = latest.state !== 'open' ? 'not open' : latest.draft ? 'draft' : hasLabel(latest, 'hold') ? 'hold'
    : latest.head.sha !== pr.head.sha ? `head moved to ${latest.head.sha}` : latest.base.ref !== pr.base.ref ? `base changed to ${latest.base.ref}`
      : latest.head.repo?.full_name !== repo ? 'from a fork' : '';
  if (late) return log(`#${pr.number}: ${late}, not merged`);
  if (dryRun) return log(`would merge #${pr.number} at ${pr.head.sha}`);
  const { data } = await must('PUT', `${r}/pulls/${pr.number}/merge`, { body: { sha: pr.head.sha, merge_method: 'merge' } });
  const merged = store.read('merged.json', { shas: [] });
  store.write('merged.json', { ...merged, shas: [...merged.shas, data.sha].slice(-KEEP_MERGED) });
  log(`merged #${pr.number} at ${pr.head.sha} as ${data.sha}`);
  const deleted = await must('DELETE', `${r}/git/refs/heads/${encodeURIComponent(pr.head.ref).replaceAll('%2F', '/')}`).catch((error) => error);
  if (deleted instanceof Error) log(`#${pr.number}: branch not deleted: ${deleted.message}`);
}

// Design "Bảo vệ main" 2-3: every commit on main's first-parent chain since lastVerified is a merge this process made or the
// merge commit of a green PR; otherwise create `stopped` and merge nothing until an agent has looked.
async function checkMain({ store, dryRun, log, must, r, api, chainErrors = mainChainErrorsPendingStep1 }) {
  const merged = store.read('merged.json', { shas: [] });
  const head = (await must('GET', `${r}/commits/main`)).data.sha;
  if (!merged.lastVerified) {
    if (!dryRun) store.write('merged.json', { ...merged, lastVerified: head });
    return true;
  }
  if (head === merged.lastVerified) return true;
  const chain = await firstParentChain({ must, r, head, stop: merged.lastVerified });
  const lookup = async (sha) => {
    const pulls = (await must('GET', `${r}/commits/${sha}/pulls`)).data;
    return Promise.all(pulls.map(async (pull) => ({
      number: pull.number, merged_at: pull.merged_at, merge_commit_sha: pull.merge_commit_sha, head: pull.head.sha,
      checks: latestChecks((await api('GET', `${r}/commits/${pull.head.sha}/check-runs?per_page=100`)).data?.check_runs ?? []),
    })));
  };
  const errors = chain ? await chainErrors(chain, new Set(merged.shas), lookup)
    : [`${merged.lastVerified} is not on the first-parent chain of main (history rewritten?)`];
  if (errors.length) {
    for (const error of errors) log(`main: ${error}`);
    if (dryRun) {
      log('would stop: main has commits merge-gate cannot trust');
      return true;
    }
    store.touch('stopped');
    log('stopped: created gate\\stopped');
    return false;
  }
  if (!dryRun) store.write('merged.json', { ...merged, lastVerified: head });
  return true;
}

// Commits from head back along first parents, stopping before `stop`; null when `stop` is not met in 500 commits.
async function firstParentChain({ must, r, head, stop }) {
  const bySha = new Map();
  for (let page = 1; page <= 5; page += 1) {
    const commits = (await must('GET', `${r}/commits?sha=${head}&per_page=100&page=${page}`)).data;
    for (const commit of commits) bySha.set(commit.sha, commit);
    const chain = [];
    for (let sha = head; bySha.has(sha); sha = bySha.get(sha).parents[0]?.sha) {
      if (sha === stop) return chain;
      chain.push(bySha.get(sha));
    }
    if (commits.length < 100) break;
  }
  return null;
}

async function usage({ must, repo, now }) {
  const date = new Date(now);
  const owner = repo.split('/')[0];
  const query = `year=${date.getUTCFullYear()}&month=${date.getUTCMonth() + 1}`;
  return actionsMinutes((await must('GET', `/users/${owner}/settings/billing/usage?${query}`)).data.usageItems);
}

// Hosted minutes of the transition month that do not repeat: Docs on GitHub until the cards move to this repo, and
// Dependabot PR runs if the variable does not reach them. Jobs on the PC carry no ubuntu-latest label and count zero.
async function oneTimeMinutes({ must, r, now }, mark) {
  const date = new Date(now);
  if (!mark || Date.parse(mark.at) < Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1)) return 0;
  const since = encodeURIComponent(`>=${mark.at.slice(0, 10)}`);
  let minutes = 0;
  for (const path of [`${r}/actions/workflows/docs.yml/runs?created=${since}`, `${r}/actions/runs?event=pull_request&actor=${encodeURIComponent('dependabot[bot]')}&created=${since}`]) {
    for (let page = 1; page <= 10; page += 1) {
      const runs = (await must('GET', `${path}&per_page=100&page=${page}`)).data.workflow_runs;
      for (const run of runs) minutes += hostedJobMinutes((await must('GET', `${r}/actions/runs/${run.id}/jobs?per_page=100`)).data.jobs);
      if (runs.length < 100) break;
    }
  }
  return minutes;
}

async function budgetRound(ctx) {
  const { store, now, log, must, r } = ctx;
  const ict = new Date(now + ICT);
  const today = ict.toISOString().slice(0, 10);
  const billing = store.read('billing.json', { marks: {} });
  if (ict.getUTCHours() < 7 || billing.lastDay === today) return;
  const date = new Date(now);
  const used = await usage(ctx);
  const oneTime = await oneTimeMinutes(ctx, billing.marks.switchedAt);
  const result = forecast({ now: date, used, marks: billing.marks, oneTime });
  store.write('billing.json', { ...billing, lastDay: today, used, oneTime, total: Math.round(result.total), red: result.red });
  const title = budgetTitle(date);
  const body = budgetBody({ now: date, used, result, oneTime });
  const open = (await must('GET', `${r}/issues?state=open&labels=type:task&per_page=100`)).data.find((issue) => issue.title === title && !issue.pull_request);
  const issue = open ? (await must('PATCH', `${r}/issues/${open.number}`, { body: { body } })).data
    : (await must('POST', `${r}/issues`, { body: { title, body, labels: ['type:task'] } })).data;
  if (result.red) await must('POST', `${r}/issues/${issue.number}/labels`, { body: { labels: ['priority:P1', 'needs:owner'] } });
  log(`budget: forecast ${Math.round(result.total)} minutes${result.red ? ' (red)' : ''}, issue #${issue.number}`);
}

// Hourly: warn when main changed a pinned file since the pinned commit, so the thread re-runs install-tasks.ps1.
async function driftRound({ store, now, dryRun, log, must, r, pin, closureRoot }) {
  if (!pin) return;
  const drift = store.read('drift.json', {});
  if (now - (drift.at ?? 0) < 3600e3) return;
  if (!dryRun) store.write('drift.json', { at: now });
  const pinned = new Set(importClosure(['scripts/ci/merge-gate.mjs'], { root: closureRoot }).files);
  const files = (await must('GET', `${r}/compare/${pin}...main`)).data.files ?? [];
  const changed = files.map((f) => f.filename).filter((f) => pinned.has(f) || f.startsWith('scripts/tooling/pc-ci/'));
  if (changed.length) log(`warning: ${changed.length} pinned file(s) changed on main since ${pin}; run install-tasks.ps1 -Commit <merge sha>`);
}

async function mark(ctx, name) {
  if (!MARKS.includes(name)) throw new Error(`merge-gate: --mark takes ${MARKS.join(' or ')}`);
  const billing = ctx.store.read('billing.json', { marks: {} });
  const used = await usage(ctx).catch(() => billing.used ?? {});
  ctx.store.write('billing.json', { ...billing, marks: { ...billing.marks, [name]: { at: new Date(ctx.now).toISOString(), used } } });
  ctx.log(`mark ${name} at ${new Date(ctx.now).toISOString()}`);
}

export function fileStore(dir) {
  mkdirSync(dir, { recursive: true });
  const path = (name) => join(dir, name);
  return {
    read: (name, fallback) => (existsSync(path(name)) ? JSON.parse(readFileSync(path(name), 'utf8')) : fallback),
    write: (name, data) => writeFileSync(path(name), `${JSON.stringify(data, null, 2)}\n`),
    exists: (name) => existsSync(path(name)),
    touch: (name) => writeFileSync(path(name), ''),
  };
}

export function githubApi(token, base = process.env.GITHUB_API_URL ?? 'https://api.github.com') {
  return async (method, path, { body, etag } = {}) => {
    const res = await fetch(base + path, {
      method,
      headers: {
        authorization: `Bearer ${token}`, accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28',
        'user-agent': 'tt-merge-gate', ...(etag ? { 'if-none-match': etag } : {}), ...(body ? { 'content-type': 'application/json' } : {}),
      },
      body: body && JSON.stringify(body),
    });
    const data = res.status === 204 || res.status === 304 ? null : await res.json().catch(() => null);
    return { status: res.status, data, etag: res.headers.get('etag') };
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  if (args.includes('--self-test')) {
    console.log('merge-gate: self-test ok');
  } else {
    if (!process.env.GH_TOKEN) throw new Error('merge-gate: GH_TOKEN is not set');
    const gateDir = join(process.env.TT_CI_DIR ?? 'E:\\tt-ci', 'gate');
    const store = fileStore(gateDir);
    const log = (line) => {
      const text = `${new Date().toISOString()} ${line}`;
      console.log(text);
      appendFileSync(join(gateDir, 'gate.log'), `${text}\n`);
    };
    const ctx = {
      api: githubApi(process.env.GH_TOKEN), store, now: Date.now(), log, dryRun: args.includes('--dry-run'),
      repo: process.env.GITHUB_REPOSITORY ?? 'advertruongthinh-code/TruongThinhWebsite',
      pin: process.env.TT_CI_PIN, closureRoot: resolve(dirname(fileURLToPath(import.meta.url)), '../..'),
    };
    const at = args.indexOf('--mark');
    await (at >= 0 ? mark({ ...ctx, must: async (m, p, o) => {
      const res = await ctx.api(m, p, o);
      if (res.status >= 400) throw new Error(`${m} ${p}: HTTP ${res.status}`);
      return res;
    } }, args[at + 1]) : runRound(ctx));
  }
}
