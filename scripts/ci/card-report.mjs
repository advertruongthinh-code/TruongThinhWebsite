// Nightly card report (docs/operations/issue-tracking.md rule 9): PRs merged in the last 24 hours without a card link,
// and PRs unlocked with an `Owner đổi:` line (docs-system.md R11 owner lock) for the coordinator to match against the owner's words,
// plus plan cards missing their plan (agent-rule-verification-roles.md trust tiers) and ticks that disagree with the card's
// state: closed with unticked steps, or a plan card still open with every step ticked.
// Writes a table to the job summary and exits 1 when one is missing, so the coordinator's morning nightly check sees it.
import { CARD_LINE, OPS_REPO, openSteps, planErrors } from '../docs/agents-rules.mjs';
import { artifactLine, budgetLine, budgetTitle } from './budget.mjs';

const { GITHUB_API_URL = 'https://api.github.com', GITHUB_REPOSITORY, GH_TOKEN, GITHUB_STEP_SUMMARY, HOURS = '24' } = process.env;
const since = new Date(Date.now() - Number(HOURS) * 3600e3).toISOString();
const q = encodeURIComponent(`repo:${GITHUB_REPOSITORY} is:pr is:merged merged:>=${since}`);
const res = await fetch(`${GITHUB_API_URL}/search/issues?q=${q}&per_page=100`, { headers: { authorization: `Bearer ${GH_TOKEN}` } });
if (!res.ok) throw new Error(`card-report: search HTTP ${res.status}`);
const card = (body) => body?.match(CARD_LINE)?.[1];
const rows = (await res.json()).items.map((pr) => ({ number: pr.number, title: pr.title, card: card(pr.body), owner: pr.body?.match(/^Owner đổi: (\S+)/m)?.[1] }));
const missing = rows.filter((r) => !r.card || r.card === 'chờ tạo');
const table = ['| PR | Card |', '| --- | --- |', ...rows.map((r) => `| #${r.number} ${r.title.replaceAll('|', '/')} | ${r.card ?? 'thiếu'} |`)].join('\n');
const unlocked = rows.filter((r) => r.owner).map((r) => `- #${r.number}: ${r.owner}`).join('\n') || 'không';
let report = `## Card của PR merge từ ${since}\n\n${rows.length ? table : 'Không có PR merge.'}\n\nCần backfill: ${missing.map((r) => `#${r.number}`).join(', ') || 'không'}\n\nPR mở khóa quyết định owner (Owner đổi):\n${unlocked}\n`;

// Trust tiers (agent-rule-verification-roles.md, owner 2026-11-23): a plan approved before any PR exists has no PR check to
// catch a missing plan, so the night lists in-progress cards at tier 2-3 without a plan (on the card or its parent),
// and cards closed in the last day with unticked steps.
const plans = await planReport();
report += plans.text;
const actions = await actionsReport();
report += actions.text;
if (GITHUB_STEP_SUMMARY) (await import('node:fs')).appendFileSync(GITHUB_STEP_SUMMARY, report);
console.log(report);
process.exitCode = missing.length || plans.bad || actions.bad ? 1 : 0;

// Hosted Actions on GitHub Free (docs/operations/pc-ci.md "Ngân sách"): artifact storage against 500 MB, red runs on main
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
  const storage = await part(async () => {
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
    const runs = (await api(`${repo}/actions/runs?branch=main&status=failure&created=${encodeURIComponent(`>=${since}`)}&per_page=100`)).workflow_runs;
    return { bad: runs.length, text: `Run đỏ trên main:\n${runs.map((run) => `- ${run.name} (${run.event}): ${run.html_url}`).join('\n') || 'không'}` };
  });
  const budget = await part(async () => {
    const now = new Date();
    const title = budgetTitle(now);
    const found = (await api(`/search/issues?q=${encodeURIComponent(`repo:${GITHUB_REPOSITORY} is:issue in:title "${title}"`)}&per_page=5`)).items;
    const line = budgetLine(found.find((issue) => issue.title === title) ?? null, now);
    return { bad: Number(/\(đỏ/.test(line)), text: line };
  });
  return { bad: storage.bad + red.bad + budget.bad, text: `\n${storage.text}\n\n${red.text}\n\n${budget.text}\n` };
}

async function planReport() {
  const { OPS_TOKEN } = process.env;
  if (!OPS_TOKEN) return { bad: 0, text: '\nPlan trên card: không kiểm (thiếu secret OPS_TOKEN_READ)\n' };
  const ops = async (path, { allow404 = false } = {}) => {
    const res = await fetch(`${GITHUB_API_URL}/repos/${OPS_REPO}${path}`, { headers: { authorization: `Bearer ${OPS_TOKEN}`, accept: 'application/vnd.github+json' } });
    if (allow404 && res.status === 404) return null;
    if (!res.ok) throw new Error(`card-report: ops ${path} HTTP ${res.status}`);
    return res.json();
  };
  // Every page of an issue list; the issues API also returns pull requests, which are not cards.
  const issues = async (query) => {
    const all = [];
    for (let page = 1; ; page++) {
      const batch = await ops(`/issues?${query}&per_page=100&page=${page}`);
      all.push(...batch);
      if (batch.length < 100) return all.filter((i) => !i.pull_request);
    }
  };
  const lines = [];
  for (const tier of ['tier:2', 'tier:3']) {
    for (const issue of await issues(`state=open&labels=status:in-progress,${tier}`)) {
      if (!planErrors(issue.body).length) continue;
      const parent = await ops(`/issues/${issue.number}/parent`, { allow404: true });
      if (!parent || planErrors(parent.body).length) lines.push(`- Thiếu plan: ops#${issue.number}`);
    }
  }
  for (const issue of await issues(`state=closed&since=${since}`)) {
    // Closed as not planned or duplicate keeps its unticked steps on purpose.
    if (issue.closed_at < since || ['not_planned', 'duplicate'].includes(issue.state_reason)) continue;
    const left = openSteps(issue.body);
    if (left) lines.push(`- Đóng còn ${left} bước chưa tick: ops#${issue.number}`);
  }
  for (const issue of await issues('state=open&labels=type:plan')) {
    if (/^\s*[-*] \[[xX]\] /m.test(issue.body ?? '') && !openSteps(issue.body)) lines.push(`- Đã tick hết mà còn mở: ops#${issue.number}`);
  }
  return { bad: lines.length, text: `\nPlan trên card (tầng 2-3 đang làm; đóng còn bước chưa tick; plan tick hết còn mở):\n${lines.join('\n') || 'không'}\n` };
}
