// Nightly card sweep (issue-tracking.md rule 8, ops#32): keeps the ops backlog tidy without anyone remembering to.
// 1. A closed card loses its state labels (a card closed by hand keeps them; "issue closed is done").
// 2. A merged PR whose card is still open gets the Card close treatment again (a merge that predates the workflow or
//    a dispatch that failed); closeFor is idempotent, so a card already closed or already commented is left alone.
// 3. An open status:in-progress card untouched for STALE_DAYS gets one comment asking for blocked or done; the comment
//    itself refreshes the card, so it repeats at most once per STALE_DAYS. A card waiting for the owner is not nudged.
// 4. Lists open cards without a type:* label or with a label name that is not ASCII (report only, numbers only).
// Runs from .github/workflows/card-sweep.yml with the write token of the environment `ops`; logs only issue numbers.
// Before the cards, and without the ops token: the main audit (design ops#63, "Bảo vệ main" 6) checks main's first-parent
// commits of the last AUDIT_HOURS with mainChainErrors; a commit that breaks the rule makes the run red.
import { pathToFileURL } from "node:url";
import { OPS_REPO } from "../docs/agents-rules.mjs";
import { STATE_LABELS } from "./card-states.mjs";
import { closeFor } from "./close-card.mjs";
import { firstParentChain, mainChainErrors } from "./main-chain.mjs";
import { request } from "./nightly-card.mjs";

export const AUDIT_HOURS = 26;

// { checked, errors } for main's first-parent commits back to the first one older than AUDIT_HOURS (committer date) that
// passes the rule: a direct commit with a backdated date is checked, not taken as the stop point. known is empty here.
/** @param {{ GITHUB_REPOSITORY?: string, GH_TOKEN?: string }} env @param {number} [now] */
export async function mainAuditErrors({ GITHUB_REPOSITORY, GH_TOKEN }, now = Date.now()) {
  const lookup = (path) => request(`/repos/${GITHUB_REPOSITORY}${path}`, GH_TOKEN);
  const since = now - AUDIT_HOURS * 36e5;
  const stop = async (c) => Date.parse(c.commit.committer.date) < since && !(await mainChainErrors([c.sha], new Set(), lookup)).length;
  const commits = await firstParentChain(lookup, "main", stop);
  return { checked: commits.length, errors: await mainChainErrors(commits, new Set(), lookup) };
}

export const isStale = (issue, days, now = Date.now()) => now - Date.parse(issue.updated_at) > days * 864e5;

// Every page of an issue list; the issues API also returns pull requests, which are not cards.
async function cards(ops, query) {
  const all = [];
  for (let page = 1; ; page++) {
    const batch = await ops(`/issues?${query}&per_page=100&page=${page}`);
    all.push(...batch);
    if (batch.length < 100) return all.filter((i) => !i.pull_request);
  }
}

const positive = (name, value) => {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) throw new Error(`sweep-cards: ${name} "${value}" is not a positive number`);
  return n;
};

// Merged PRs of the window, every page (search caps at 1000 results: reaching it fails loudly instead of dropping PRs).
async function mergedPrs(repo, token, days) {
  const since = new Date(Date.now() - days * 864e5).toISOString().slice(0, 10);
  const q = encodeURIComponent(`repo:${repo} is:pr is:merged merged:>=${since}`);
  const all = [];
  for (let page = 1; ; page++) {
    const batch = (await request(`/search/issues?q=${q}&sort=updated&order=desc&per_page=100&page=${page}`, token)).items;
    all.push(...batch);
    if (batch.length < 100) return all;
    if (all.length >= 1000) throw new Error("sweep-cards: more than 1000 merged PRs in the window; lower PR_DAYS");
  }
}

// One unit of work never stops the others. Errors carry the ops repository path, and the site repository's logs are public,
// so a failure is logged as its number only.
export async function sweep(env) {
  const { GITHUB_REPOSITORY, GH_TOKEN, OPS_TOKEN, PR_DAYS = "14", STALE_DAYS = "7" } = env;
  const prDays = positive("PR_DAYS", PR_DAYS);
  const staleDays = positive("STALE_DAYS", STALE_DAYS);
  const ops = (path, options) => request(`/repos/${OPS_REPO}${path}`, OPS_TOKEN, options);
  const log = [];
  const failed = [];
  const attempt = async (what, work) => { try { await work(); } catch { failed.push(what); } };

  for (const label of STATE_LABELS) {
    for (const issue of await cards(ops, `state=closed&labels=${encodeURIComponent(label)}`)) {
      await attempt(`ops#${issue.number}`, async () => {
        await ops(`/issues/${issue.number}/labels/${encodeURIComponent(label)}`, { method: "DELETE" });
        log.push(`ops#${issue.number}: closed, removed ${label}`);
      });
    }
  }

  for (const pr of await mergedPrs(GITHUB_REPOSITORY, GH_TOKEN, prDays)) {
    await attempt(`PR #${pr.number}`, async () => {
      const result = await closeFor(pr.number, { GITHUB_REPOSITORY, GH_TOKEN, OPS_TOKEN });
      if (/closed|kept open/.test(result)) log.push(result);
    });
  }

  for (const issue of await cards(ops, "state=open&labels=status:in-progress")) {
    if (!isStale(issue, staleDays) || issue.labels?.some((l) => l.name === "needs:owner")) continue;
    await attempt(`ops#${issue.number}`, async () => {
      await ops(`/issues/${issue.number}/comments`, {
        method: "POST",
        body: { body: `Card đứng yên hơn ${staleDays} ngày (card-sweep.yml). Thread sở hữu: đổi sang \`status:blocked\` kèm Next action, hoặc đóng nếu đã xong.` },
      });
      log.push(`ops#${issue.number}: stale, commented`);
    });
  }
  await attempt("label list", async () => {
    for (const issue of await cards(ops, "state=open")) {
      const names = issue.labels.map((l) => l.name);
      if (!names.some((name) => name.startsWith("type:"))) log.push(`ops#${issue.number}: no type:* label`);
      if (names.some((name) => /[^\x20-\x7e]/.test(name))) log.push(`ops#${issue.number}: label name is not ASCII`);
    }
  });
  return { log, failed };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const lines = [];
  let red;
  try {
    const { checked, errors } = await mainAuditErrors(process.env);
    lines.push(`Main audit: ${checked} commit${checked === 1 ? "" : "s"} of the last ${AUDIT_HOURS} hours checked.`,
      ...errors.map((e) => `Main audit: ${e.sha.slice(0, 12)} ${e.reason}`));
    red = errors.length > 0;
  } catch (error) {
    // The site repository's API only, so the message may reach the public log.
    lines.push(`Main audit could not run (card-sweep.yml needs contents, pull-requests and actions: read): ${String(error?.message ?? error).split("\n")[0].slice(0, 200)}`);
    red = true;
  }
  if (!process.env.OPS_TOKEN) {
    console.warn("sweep-cards: secret OPS_TOKEN of the environment ops is not set; no card swept");
  } else {
    const { log, failed } = await sweep(process.env);
    lines.push(...(log.length ? log : ["Nothing to sweep."]), ...(failed.length ? [`Failed: ${failed.join(", ")}`] : []));
    red ||= failed.length > 0;
  }
  const text = lines.join("\n");
  process.exitCode = red ? 1 : 0;
  console.log(text);
  if (process.env.GITHUB_STEP_SUMMARY) (await import("node:fs")).appendFileSync(process.env.GITHUB_STEP_SUMMARY, `## Card sweep\n\n${text}\n`);
}
