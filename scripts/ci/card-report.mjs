// Nightly card report (AGENTS.md "Card, label, board"): PRs merged in the last 24 hours without a card link, the daily
// report on the status issue (daily-report.mjs),
// and PRs unlocked with an `Owner đổi:` line (docs-system.md R11 owner lock) for the coordinator to match against the owner's words,
// and PRs with a `Test đổi:` line, each with whether it also changed a spec that lists the test.
// Writes a table to the job summary and exits 1 when one is missing, so the coordinator's morning nightly check sees it.
import { execFileSync } from 'node:child_process';
import { matchesGlob } from 'node:path';
import { CARD_LINE, isLightChange } from '../docs/agents-rules.mjs';
import { isSpec, testGlobs } from '../docs/design-docs.mjs';
import { artifactLine, budgetLine, budgetSearch, budgetTitle } from './budget.mjs';
import { dailyBody, MARK, nightlyStale, STALE, STATUS_ISSUE } from './daily-report.mjs';

const BOT = 'github-actions[bot]';

const { GITHUB_API_URL = 'https://api.github.com', GITHUB_REPOSITORY, GH_TOKEN, GITHUB_STEP_SUMMARY, HOURS = '24' } = process.env;
const since = new Date(Date.now() - Number(HOURS) * 3600e3).toISOString();
const q = encodeURIComponent(`repo:${GITHUB_REPOSITORY} is:pr is:merged merged:>=${since}`);
const res = await fetch(`${GITHUB_API_URL}/search/issues?q=${q}&per_page=100`, { headers: { authorization: `Bearer ${GH_TOKEN}` } });
if (!res.ok) throw new Error(`card-report: search HTTP ${res.status}`);
const card = (body) => body?.match(CARD_LINE)?.[1];
const rows = (await res.json()).items.map((pr) => ({ number: pr.number, title: pr.title, card: card(pr.body), owner: pr.body?.match(/^Owner đổi: (.+)/m)?.[1], test: pr.body?.match(/^Test đổi: (.+)/m)?.[1] }));
// A light PR (Markdown only, AGENTS.md) needs no card. A list at the API page size may be cut off, so it counts as not light.
const filesOf = async (number) => {
  const res = await fetch(`${GITHUB_API_URL}/repos/${GITHUB_REPOSITORY}/pulls/${number}/files?per_page=100`, { headers: { authorization: `Bearer ${GH_TOKEN}` } });
  return res.ok ? res.json() : null;
};
const lightPr = async (number) => {
  // An unreadable file list counts as not light: the PR stays listed and the rest of the report still runs.
  const files = await filesOf(number);
  return files !== null && files.length < 100 && isLightChange(files.flatMap((f) => [f.filename, ...(f.previous_filename ? [f.previous_filename] : [])]));
};
const missing = [];
for (const row of rows.filter((r) => !r.card || r.card === 'chờ tạo')) if (!(await lightPr(row.number))) missing.push(row);
const table = ['| PR | Card |', '| --- | --- |', ...rows.map((r) => `| #${r.number} ${r.title.replaceAll('|', '/')} | ${r.card ?? 'thiếu'} |`)].join('\n');
const unlocked = rows.filter((r) => r.owner).map((r) => `- #${r.number}: ${r.owner}`).join('\n') || 'không';
let report = `## Card của PR merge từ ${since}\n\n${rows.length ? table : 'Không có PR merge.'}\n\nCần backfill: ${missing.map((r) => `#${r.number}`).join(', ') || 'không'}\n\nPR mở khóa quyết định owner (Owner đổi):\n${unlocked}\n`;

// AGENTS.md "Hiến pháp test": what a test checks changes only after the owner approved the site change and the spec says it.
const specs = execFileSync('git', ['ls-files', 'docs/designs'], { encoding: 'utf8' }).split('\n').filter(isSpec);
const specState = async (number) => {
  const files = await filesOf(number);
  if (!files) return 'không đọc được file của PR';
  const changed = files.map((f) => f.filename);
  const tests = files.filter((f) => f.status !== 'removed' && f.filename.startsWith('tests/site/'))
    .map(({ filename }) => ({ filename, owners: specs.filter((spec) => testGlobs(spec).some((glob) => matchesGlob(filename, glob))) }));
  const behind = tests.filter(({ owners }) => owners.length && !owners.some((spec) => changed.includes(spec))).map(({ filename }) => filename);
  const state = behind.length ? `KHÔNG sửa spec của ${behind.join(', ')}` : tests.some(({ owners }) => owners.length) ? 'có sửa spec của test' : 'test không thuộc spec nào';
  return files.length < 100 ? state : `${state}; danh sách file có thể thiếu`;
};
// The gate also takes the line from a commit message, so a PR without it in the description is read there.
const reasonOf = async (row) => {
  if (row.test) return row.test;
  const res = await fetch(`${GITHUB_API_URL}/repos/${GITHUB_REPOSITORY}/pulls/${row.number}/commits?per_page=100`, { headers: { authorization: `Bearer ${GH_TOKEN}` } });
  return res.ok ? (await res.json()).map((c) => c.commit.message.match(/^Test đổi: (.+)/m)?.[1]).find(Boolean) : undefined;
};
const retested = [];
for (const row of await Promise.all(rows.map(async (r) => ({ ...r, test: await reasonOf(r) })))) if (row.test) retested.push(`- #${row.number} (${await specState(row.number)}): ${row.test}`);
report += `\nPR sửa điều test kiểm (Test đổi):\n${retested.join('\n') || 'không'}\n`;

const actions = await actionsReport();
report += actions.text;
if (GITHUB_STEP_SUMMARY) (await import('node:fs')).appendFileSync(GITHUB_STEP_SUMMARY, report);
console.log(report);
process.exitCode = missing.length || actions.bad ? 1 : 0;

// Hosted Actions on GitHub Free (scripts/tooling/pc-ci/README.md "Ngân sách"): artifact storage against 500 MB, red runs on main
// (a red staging deploy stays red until a rerun), and the forecast line of the budget issue merge-gate writes.
async function actionsReport() {
  const api = async (path) => {
    const res = await fetch(`${GITHUB_API_URL}${path}`, { headers: { authorization: `Bearer ${GH_TOKEN}`, accept: 'application/vnd.github+json' } });
    if (!res.ok) throw new Error(`card-report: ${path.split('?')[0]} HTTP ${res.status}`);
    return res.json();
  };
  const repo = `/repos/${GITHUB_REPOSITORY}`;
  // Each part reports its own read error and counts red, so one failing API call never hides the others.
  const part = (fn) => fn().catch((error) => ({ bad: 1, text: `không đọc được: ${error.message}` }));
  // GitHub bills neither artifacts nor minutes of a public repository; an unreadable visibility counts as private.
  const free = (await api(repo).catch(() => null))?.private === false;
  const skipped = { bad: 0, text: 'Repo public: không tính dung lượng artifact và phút Actions' };
  const storage = free ? skipped : await part(async () => {
    const artifacts = [];
    for (let page = 1; page <= 20; page++) {
      const batch = (await api(`${repo}/actions/artifacts?per_page=100&page=${page}`)).artifacts;
      artifacts.push(...batch);
      if (batch.length < 100) break;
    }
    const line = artifactLine(artifacts);
    return { bad: Number(line.red), text: line.text };
  });
  const red = await part(async () => {
    const runs = (await api(`${repo}/actions/runs?branch=main&status=failure&created=${encodeURIComponent(`>=${since}`)}&per_page=100`)).workflow_runs
      // A fork's own main is a branch named main too.
      .filter((run) => run.head_repository?.full_name === GITHUB_REPOSITORY);
    return { bad: runs.length, text: `Run đỏ trên main:\n${runs.map((run) => `- ${run.name} (${run.event}): ${run.html_url}`).join('\n') || 'không'}` };
  });
  const budget = free ? { bad: 0, text: '' } : await part(async () => {
    const now = new Date();
    const title = budgetTitle(now);
    const found = (await api(budgetSearch(GITHUB_REPOSITORY, title))).items;
    const line = budgetLine(found.find((issue) => issue.title === title) ?? null, now);
    return { bad: Number(/\(đỏ/.test(line)), text: line };
  });
  const daily = await part(() => dailyReport(api, repo));
  return { bad: storage.bad + red.bad + budget.bad + daily.bad, text: `\n${storage.text}\n\n${red.text}${budget.text && `\n\n${budget.text}`}\n\n${daily.text}\n` };
}

// The marked comment on the status issue (daily-report.mjs), edited in place, and its `stale` label. Only the comment this
// workflow's own token (BOT) wrote counts: anyone can paste the marker.
async function dailyReport(api, repo) {
  const send = async (method, path, body) => {
    const res = await fetch(`${GITHUB_API_URL}${path}`, { method, headers: { authorization: `Bearer ${GH_TOKEN}`, accept: 'application/vnd.github+json', 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
    if (!res.ok) throw new Error(`card-report: ${method} ${path} HTTP ${res.status}`);
  };
  const runs = (await api(`${repo}/actions/workflows/ci.yml/runs?status=completed&created=${encodeURIComponent(`>=${since}`)}&per_page=100`)).workflow_runs;
  const queue = (await api(`/search/issues?q=${encodeURIComponent(`repo:${GITHUB_REPOSITORY} is:open label:"needs:owner"`)}&per_page=50`)).items;
  const nightlyAt = (await api(`${repo}/actions/workflows/ci.yml/runs?event=schedule&per_page=1`)).workflow_runs[0]?.created_at;
  const body = dailyBody({ date: new Date().toISOString().slice(0, 10), merged: rows, runs, queue, nightlyAt });
  const issue = `${repo}/issues/${STATUS_ISSUE}`;
  let comment;
  for (let page = 1; page <= 10 && !comment; page++) {
    const batch = await api(`${issue}/comments?per_page=100&page=${page}`);
    comment = batch.find((c) => c.body?.startsWith(MARK) && c.user?.login === BOT);
    if (batch.length < 100) break;
  }
  await (comment ? send('PATCH', `${repo}/issues/comments/${comment.id}`, { body }) : send('POST', `${issue}/comments`, { body }));
  const stale = nightlyStale(nightlyAt);
  const labelled = (await api(issue)).labels.some((l) => l.name === STALE);
  if (stale && !labelled) await send('POST', `${issue}/labels`, { labels: [STALE] });
  if (!stale && labelled) await send('DELETE', `${issue}/labels/${STALE}`);
  return { bad: Number(stale), text: `Issue trạng thái #${STATUS_ISSUE}: báo cáo ngày ${comment ? 'đã sửa' : 'đã thêm'}${stale ? '; không có nightly trong 48 giờ (stale)' : ''}` };
}
