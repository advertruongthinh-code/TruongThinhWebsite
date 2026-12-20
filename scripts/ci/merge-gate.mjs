// merge-gate (scripts/tooling/pc-ci/README.md "merge-gate", static-release R10): once CI runs on the PC (repository variable
// CI_RUNNER set) this Windows process replaces owner-gate.yml and automerge.yml; on a public repo it runs beside them. merge-gate.ps1 runs one round a minute from a
// pinned copy (E:\tt-ci\bin\<sha>\, install-tasks.ps1) with the token tt-pc-gate in GH_TOKEN. A round:
//   1. stops when the repo is private and CI_RUNNER is empty, or E:\tt-ci\gate\stopped exists. A public repo keeps it
//      running: Automerge merges with GITHUB_TOKEN, which can never merge a PR that changes .github/workflows/ (403,
//      no workflows permission), while tt-pc-gate can (it merged #1384, a ci.yml change);
//   2. checks the first-parent chain of main since the last verified commit; a foreign commit creates `stopped`;
//   3. once a day after 07:00 Vietnam time reads the account's billing usage and updates the issue "Ngân sách Actions";
//   4. reads open PRs with an ETag; gates a new <pr>:<base>:<head> (type:task, display status owner-gate; never hold) into
//      gated.json; merges a PR gated in an earlier round whose static-release (from ci.yml) and qa-docs (from docs.yml) are
//      green, after reading it again, then runs close-card.mjs for it; turns GitHub's own auto-merge off on any PR.
// --dry-run skips step 1, gates in memory and writes nothing: it prints "would gate" and "would merge".
// Only node: modules and relative files: the closure is pinned without node_modules (scripts/ci/import-closure.mjs).
//   node scripts/ci/merge-gate.mjs [--dry-run] | --self-test
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { actionsMinutes, budgetBody, budgetSearch, budgetTitle, forecast } from './budget.mjs';
import { importClosure } from './import-closure.mjs';
import { closeFor } from './close-card.mjs';
import { jobsOfRuns, mainChainErrors, REQUIRED_CHECKS, runsPath } from './main-chain.mjs';
import { gate } from './owner-gate.mjs';
import { fallbackRound } from './runner-fallback.mjs';

const ICT = 7 * 3600e3; // Vietnam time, no daylight saving.
const KEEP_MERGED = 500;
const DISABLE_AUTO_MERGE = 'mutation($id:ID!){disablePullRequestAutoMerge(input:{pullRequestId:$id}){clientMutationId}}';

export const gateKey = (pr) => `${pr.number}:${pr.base.ref}:${pr.head.sha}`;
const hasLabel = (pr, name) => pr.labels.some((l) => l.name === name);

// The main guard of design step 1 (scripts/ci/main-chain.mjs) on the commits merge-gate walked: every commit since
// lastVerified is one this process merged or the merge commit of a merged PR whose head had static-release and qa-docs green.
// `get(path)` is a GET under /repos/<owner>/<repo> resolving to the parsed JSON. Returns one line per offending commit.
/** @type {(commits: { sha: string }[], known: Set<string>, get: (path: string) => Promise<any>) => Promise<string[]>} */
export const mainChainCheck = async (commits, known, get) =>
  (await mainChainErrors(commits.map((c) => c.sha), known, get)).map(({ sha, reason }) => `${sha.slice(0, 12)}: ${reason}`);

// One PR: gate it, merge it, or wait. `checks` maps a check name to the conclusion of its latest run on the head.
export function decide({ pr, repo, gated, checks, roundStart }) {
  if (pr.head.repo?.full_name !== repo) return { action: 'wait', reason: 'from a fork, never merged here' };
  const entry = gated[gateKey(pr)];
  if (!entry) return { action: 'gate', reason: 'no gate for this base and head' };
  if (pr.draft) return { action: 'wait', reason: 'draft' };
  if (hasLabel(pr, 'hold')) return { action: 'wait', reason: 'hold' };
  if (entry.at >= roundStart) return { action: 'wait', reason: 'gated in this round' };
  const red = REQUIRED_CHECKS.filter((name) => checks[name] !== 'success');
  if (red.length) return { action: 'wait', reason: `${red.join(', ')} not green` };
  return { action: 'merge', reason: 'gated in an earlier round, checks green' };
}

// Latest job per check name (job ids grow with each run); the Actions API lists only GitHub Actions jobs (main-chain.mjs).
const latestChecks = (jobs) => Object.fromEntries(jobs.map((job) => [job.name, job.conclusion]));
const slim = (pr) => ({
  number: pr.number, node_id: pr.node_id, auto_merge: Boolean(pr.auto_merge), draft: pr.draft, updated_at: pr.updated_at, labels: pr.labels.map(({ name }) => ({ name })),
  head: { sha: pr.head.sha, ref: pr.head.ref, repo: { full_name: pr.head.repo?.full_name } }, base: { ref: pr.base.ref },
});

export async function runRound(ctx) {
  const { api, store, repo, dryRun = false, log = console.log } = ctx;
  const r = `/repos/${repo}`;
  const must = async (method, path, options) => {
    const res = await api(method, path, options);
    if (res.status >= 400) throw new Error(`${method} ${path}: HTTP ${res.status}`);
    return res;
  };
  if (!dryRun) {
    if (store.exists('stopped')) return log('stopped: the file gate\\stopped exists; investigate main, then delete it');
    // Public: Automerge cannot merge workflow changes, so this process gates and merges too; a PR both try to merge
    // is merged once, and the other attempt is refused and logged.
    if ((await must('GET', r)).data.private) {
      const runner = await api('GET', `${r}/actions/variables/CI_RUNNER`);
      if (runner.status !== 200 || !runner.data?.value) return log('CI_RUNNER is empty: Automerge merges');
    }
  }
  if (!(await checkMain({ ...ctx, must, r }))) return;
  if (!dryRun) await budgetRound({ ...ctx, must, r }).catch((error) => log(`budget: ${error.message}`));
  await driftRound({ ...ctx, must, r }).catch((error) => log(`drift: ${error.message}`));

  const cache = store.read('etag.json', { pulls: null, checks: {}, said: {} });
  const listed = await api('GET', `${r}/pulls?state=open&base=main&per_page=100`, { etag: cache.pulls?.etag });
  let pulls;
  if (listed.status === 304 && cache.pulls) pulls = cache.pulls.list;
  else {
    if (listed.status >= 300) throw new Error(`GET pulls: HTTP ${listed.status}`);
    pulls = listed.data.map(slim);
    cache.pulls = { etag: listed.etag, list: pulls };
  }
  // Only open PRs at their current base and head matter: older keys and heads drop out, so the files stay small.
  const keep = (map, keys) => Object.fromEntries(Object.entries(map ?? {}).filter(([key]) => keys.has(key)));
  const gated = keep(store.read('gated.json', {}), new Set(pulls.map(gateKey)));
  cache.checks = keep(cache.checks, new Set(pulls.map((pr) => pr.head.sha)));
  cache.red = keep(cache.red, new Set(pulls.map((pr) => String(pr.number))));
  const said = cache.said ?? {};
  cache.said = {};
  // One PR's failure (a merge conflict answered 405, a moved head 409) is logged; the other PRs and the state still go on.
  try {
    for (const pr of pulls) {
      await onePr({ ...ctx, must, r, pr, gated, cache, said }).catch((error) => log(`#${pr.number}: ${error.message}`));
    }
  } finally {
    if (!dryRun) {
      for (const [name, data] of [['gated.json', gated], ['etag.json', cache]]) {
        if (JSON.stringify(store.read(name, null)) !== JSON.stringify(data)) store.write(name, data);
      }
    }
  }
}

async function onePr(ctx) {
  const { api, store, now, repo, dryRun = false, log = console.log, must, r, pr, gated, cache, said } = ctx;
  // GitHub's own auto-merge ignores hold and merges after the thread stopped (static-release R10): turn it off first.
  if (pr.auto_merge) {
    if (dryRun) log(`would disable auto-merge on #${pr.number}`);
    else {
      const { data } = await must('POST', '/graphql', { body: { query: DISABLE_AUTO_MERGE, variables: { id: pr.node_id } } });
      if (data?.errors) throw new Error(`auto-merge not disabled: ${data.errors[0]?.message}`);
      pr.auto_merge = false;
      log(`#${pr.number}: disabled GitHub auto-merge`);
    }
  }
  const checks = await readChecks({ api, r, cache, sha: pr.head.sha });
  // A draft PR's summary check is static-release-draft (ci.yml).
  const ciRun = cache.checks[pr.head.sha]?.ci ?? pr.head.sha;
  if ([checks['static-release'], checks['static-release-draft']].includes('failure') && cache.red?.[pr.number] !== ciRun) await redStreak({ ...ctx, ciRun });
  let decision = decide({ pr, repo, gated, checks, roundStart: now });
  if (decision.action === 'gate') {
    const details = (await must('GET', `${r}/pulls/${pr.number}`)).data;
    const result = gate(details);
    const key = gateKey(pr);
    if (dryRun) {
      log(`would gate #${pr.number} ${key}: ${result.reason}`);
      // Nothing persists between dry-run rounds: judge the merge now, as if the gate came from an earlier round.
      decision = decide({ pr, repo, gated: { [key]: { at: -Infinity } }, checks, roundStart: now });
    } else {
      if (result.add.length) await must('POST', `${r}/issues/${pr.number}/labels`, { body: { labels: result.add } });
      gated[key] = { at: now };
      store.write('gated.json', gated);
      // Display only: merge trusts gated.json, never this status.
      await must('POST', `${r}/statuses/${pr.head.sha}`, { body: { state: 'success', context: 'owner-gate', description: result.reason.slice(0, 140) } });
      return log(`gated #${pr.number} ${key}: ${result.reason}`);
    }
  }
  if (decision.action !== 'merge') {
    // A waiting PR is logged once per reason, not every minute.
    cache.said[pr.number] = decision.reason;
    if (said[pr.number] !== decision.reason) log(`#${pr.number}: ${decision.reason}`);
    return;
  }
  await merge(ctx);
}
// CI red three times in a row on one PR means stop and ask the owner (AGENTS.md "Nguyên tắc làm việc"): comment once and add
// needs:owner. Cancelled and skipped runs (a newer push) neither count nor break the streak.
// Read again only when the latest ci.yml run of the head (id and attempt) changed since the last look.
async function redStreak({ dryRun, log, must, r, pr, cache, ciRun }) {
  cache.red = { ...cache.red, [pr.number]: ciRun };
  if (hasLabel(pr, 'needs:owner') || pr.head.repo?.full_name !== r.slice('/repos/'.length)) return;
  const listed = (await must('GET', `${r}/actions/workflows/ci.yml/runs?branch=${encodeURIComponent(pr.head.ref)}&event=pull_request&status=completed&per_page=20`)).data.workflow_runs;
  const last = listed.filter((run) => !['cancelled', 'skipped'].includes(run.conclusion)).slice(0, 3);
  if (last.length < 3 || last.some((run) => run.conclusion !== 'failure')) return;
  if (dryRun) return log(`would ask the owner on #${pr.number}: CI red 3 times in a row`);
  const body = `CI đỏ 3 lần liên tiếp trên PR này (${last.map((run) => run.html_url).join(', ')}): dừng sửa, hỏi owner (AGENTS.md "Nguyên tắc làm việc"). merge-gate đã gắn \`needs:owner\`.`;
  await must('POST', `${r}/issues/${pr.number}/comments`, { body: { body } });
  await must('POST', `${r}/issues/${pr.number}/labels`, { body: { labels: ['needs:owner'] } });
  log(`#${pr.number}: CI red 3 times in a row, asked the owner`);
}

// Check results of a head: its workflow runs, read every round with an ETag (a 304 is free, and a re-run changes the list),
// then the jobs of each run when the list changed.
async function readChecks({ api, r, cache, sha }) {
  const cached = cache.checks[sha];
  const res = await api('GET', `${r}${runsPath(sha)}`, { etag: cached?.etag });
  if (res.status === 304 && cached) return cached.map;
  if (res.status >= 300) throw new Error(`GET actions runs ${sha}: HTTP ${res.status}`);
  const get = async (path) => {
    const jobs = await api('GET', `${r}${path}`);
    if (jobs.status >= 300) throw new Error(`GET ${path}: HTTP ${jobs.status}`);
    return jobs.data;
  };
  const map = latestChecks(await jobsOfRuns(res.data.workflow_runs, get));
  const ci = res.data.workflow_runs.filter((run) => run.path === '.github/workflows/ci.yml').sort((a, b) => b.id - a.id)[0];
  cache.checks[sha] = { etag: res.etag, map, ci: ci && `${ci.id}:${ci.run_attempt ?? 1}` };
  return map;
}

async function merge({ store, dryRun, log, must, r, repo, pr, closeCard }) {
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
  await must('DELETE', `${r}/git/refs/heads/${encodeURIComponent(pr.head.ref).replaceAll('%2F', '/')}`)
    .catch((error) => log(`#${pr.number}: branch not deleted: ${error.message}`));
  // A merge by this process is the merge step that ticks the PR's Done: boxes and closes its card (close-card.mjs).
  if (closeCard && pr.base.ref === 'main') log(`close-card: ${await closeCard(pr.number).catch((error) => `#${pr.number}: ${error.message}`)}`);
}

// Design "Bảo vệ main" 2-3: every commit on main's first-parent chain since lastVerified is a merge this process made or the
// merge commit of a green PR; otherwise create `stopped` and merge nothing until an agent has looked.
async function checkMain({ store, dryRun, log, must, r, chainErrors = mainChainCheck }) {
  const merged = store.read('merged.json', { shas: [] });
  const head = (await must('GET', `${r}/commits/main`)).data.sha;
  if (!merged.lastVerified) {
    if (!dryRun) store.write('merged.json', { ...merged, lastVerified: head });
    return true;
  }
  if (head === merged.lastVerified) return true;
  const chain = await firstParentChain({ must, r, head, stop: merged.lastVerified });
  const get = async (path) => (await must('GET', `${r}${path}`)).data;
  const errors = chain ? await chainErrors(chain, new Set(merged.shas), get)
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

async function budgetRound(ctx) {
  const { store, now, log, must, r, repo } = ctx;
  const ict = new Date(now + ICT);
  const today = ict.toISOString().slice(0, 10);
  const billing = store.read('billing.json', {});
  if (ict.getUTCHours() < 7 || billing.lastDay === today) return;
  const date = new Date(now);
  const used = await usage(ctx);
  const result = forecast({ now: date, used });
  const title = budgetTitle(date);
  const body = budgetBody({ now: date, used, result });
  const open = (await must('GET', budgetSearch(repo, title))).data.items.find((issue) => issue.title === title);
  const issue = open ? (await must('PATCH', `${r}/issues/${open.number}`, { body: { body } })).data
    : (await must('POST', `${r}/issues`, { body: { title, body, labels: ['type:task'] } })).data;
  if (result.red) await must('POST', `${r}/issues/${issue.number}/labels`, { body: { labels: ['priority:P1', 'needs:owner'] } });
  // Written last: a failed issue write retries on the next round.
  store.write('billing.json', { lastDay: today });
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

// readOnly (--dry-run) reads the state if it exists and writes nothing, not even the folder.
export function fileStore(dir, { readOnly = false } = {}) {
  if (!readOnly) mkdirSync(dir, { recursive: true });
  const path = (name) => join(dir, name);
  return {
    read: (name, fallback) => (existsSync(path(name)) ? JSON.parse(readFileSync(path(name), 'utf8')) : fallback),
    write: (name, data) => readOnly || writeFileSync(path(name), `${JSON.stringify(data, null, 2)}\n`),
    exists: (name) => existsSync(path(name)),
    touch: (name) => readOnly || writeFileSync(path(name), ''),
  };
}

export function githubApi(token, base = process.env.GITHUB_API_URL ?? 'https://api.github.com') {
  /** @param {string} method @param {string} path @param {{ body?: unknown, etag?: string | null }} [options] */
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
    const dryRun = args.includes('--dry-run');
    const gateDir = join(process.env.TT_CI_DIR ?? 'E:\\tt-ci', 'gate');
    const store = fileStore(gateDir, { readOnly: dryRun });
    const log = (line) => {
      const text = `${new Date().toISOString()} ${line}`;
      console.log(text);
      if (!dryRun) appendFileSync(join(gateDir, 'gate.log'), `${text}\n`);
    };
    const repo = process.env.GITHUB_REPOSITORY ?? 'advertruongthinh-code/TruongThinhWebsite';
    const ctx = {
      api: githubApi(process.env.GH_TOKEN), store, now: Date.now(), log, dryRun, repo,
      closeCard: (number) => closeFor(number, { GITHUB_REPOSITORY: repo, GH_TOKEN: process.env.GH_TOKEN }),
      pin: process.env.TT_CI_PIN, closureRoot: resolve(dirname(fileURLToPath(import.meta.url)), '../..'),
    };
    // Before runRound: a private repo with CI_RUNNER empty ends runRound early, and that is exactly when GitHub refuses jobs.
    await fallbackRound(ctx).catch((error) => log(`fallback: ${error.message}`));
    await runRound(ctx);
  }
}
