#!/usr/bin/env node
// Removes the worktrees of merged PRs so parallel local work does not pile up directories. Run it as
// `pnpm worktree:clean [--dry-run]`; a session-start hook can call it later (it prints at most 10 lines and exits 0).
// It must never delete work: a worktree goes only when its branch has a merged PR with the same head commit, no open
// PR, no uncommitted or untracked file (ignored files do not count) and it is not in use. Network or gh errors end the
// run with one line and exit 0.
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync, realpathSync, renameSync, statSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { mainCheckout } from './setup/mcp.mjs';

const RECENT_MS = 30 * 60e3;
const MAX_LINES = 10;
const BUDGET_MS = 17000; // a session-start hook gets 20 seconds; a dry run has no limit
const INHERITED_GIT = ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_COMMON_DIR', 'GIT_PREFIX'];

const gitEnv = () => Object.fromEntries(Object.entries(process.env).filter(([name]) => !INHERITED_GIT.includes(name)));
const git = (cwd, args, timeout = 15000) => execFileSync('git', args, { cwd, env: gitEnv(), encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout }).trim();
const realGh = (args, cwd) => execFileSync('gh', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 10000 });

const real = (path) => {
  try { return realpathSync.native(path); } catch { return resolve(path); }
};
const key = (path) => (process.platform === 'win32' ? real(path).toLowerCase() : real(path));
const inside = (child, parent) => key(child) === key(parent) || key(child).startsWith(key(parent) + sep);
const oneLine = (error) => String(error?.stderr || error?.message || error).trim().split(/\r?\n/)[0];

// `git worktree list --porcelain` as { path, head, branch, locked, detached, prunable }; the first entry is the main checkout.
export function parseWorktrees(text) {
  return text.split(/\r?\n\r?\n/).filter((block) => block.trim()).map((block) => {
    const entry = { path: '', head: '', branch: '', locked: false, detached: false, prunable: false, bare: false };
    for (const line of block.split(/\r?\n/)) {
      const [name, ...rest] = line.split(' ');
      const value = rest.join(' ');
      if (name === 'worktree') entry.path = value;
      else if (name === 'HEAD') entry.head = value;
      else if (name === 'branch') entry.branch = value.replace(/^refs\/heads\//, '');
      else if (name === 'locked') entry.locked = true;
      else if (name === 'detached') entry.detached = true;
      else if (name === 'prunable') entry.prunable = true;
      else if (name === 'bare') entry.bare = true;
    }
    return entry;
  });
}

// True when HEAD or the index of the worktree changed within the last 30 minutes: someone is working in it.
function usedRecently(wt, now) {
  const dir = git(wt, ['rev-parse', '--absolute-git-dir']);
  return ['HEAD', 'index'].some((name) => {
    try { return now - statSync(join(dir, name)).mtimeMs < RECENT_MS; } catch { return false; }
  });
}

const hasFiles = (dir) => existsSync(dir) && readdirSync(dir, { recursive: true, withFileTypes: true }).some((item) => !item.isDirectory());

// Moves <wt>/.tmp (EGM drafts) to <main>/.tmp/worktree-archive/<branch>, never into an existing folder.
function archiveDrafts(root, wt, branch, now) {
  let target = join(root, '.tmp', 'worktree-archive', ...branch.split('/'));
  if (existsSync(target)) target += `-${new Date(now).toISOString().replace(/\D/g, '').slice(0, 14)}`;
  mkdirSync(join(target, '..'), { recursive: true });
  try {
    renameSync(join(wt, '.tmp'), target);
  } catch {
    cpSync(join(wt, '.tmp'), target, { recursive: true, errorOnExist: true, force: false });
  }
  return relative(root, target).split(sep).join('/');
}

// Decides and (unless dryRun) removes. Returns { results, error }; each result is
// { path, branch, action: 'removed' | 'would-remove' | 'kept', reason, notes }.
export function cleanWorktrees({ cwd = process.cwd(), dryRun = false, gh = realGh, now = Date.now(), sessionDirs } = {}) {
  const started = Date.now();
  const found = mainCheckout(cwd);
  if (!found) return { results: [], error: 'not inside a Git repository' };
  const { root } = found;
  const results = [];
  try {
    git(root, ['fetch', '-q', 'origin', 'main'], 10000);
  } catch (error) {
    return { results, error: `cannot reach origin (${oneLine(error)})` };
  }
  const sessions = (sessionDirs ?? [cwd, process.env.CLAUDE_PROJECT_DIR]).filter(Boolean);
  // One call per branch (merged and open together) keeps a run inside a hook's 20 seconds.
  const prs = (branch) => JSON.parse(gh(['pr', 'list', '--state', 'all', '--head', branch, '--json', 'number,state,headRefOid', '--limit', '10'], root) || '[]');
  let removed = false;
  try {
    for (const wt of parseWorktrees(git(root, ['worktree', 'list', '--porcelain'])).slice(1)) {
      if (!dryRun && Date.now() - started > BUDGET_MS) throw new Error('time budget used up');
      const result = { path: resolve(wt.path), branch: wt.branch, action: 'kept', reason: '', notes: [] };
      const keep = (reason) => { result.reason = reason; results.push(result); };
      if (wt.bare || key(wt.path) === key(root)) continue;
      if (sessions.some((dir) => inside(dir, wt.path))) { keep('current session'); continue; }
      if (inside(wt.path, join(root, '.tmp'))) { keep('under .tmp'); continue; }
      if (wt.locked) { keep('locked'); continue; }
      if (wt.detached || !wt.branch) { keep('detached HEAD, never removed automatically'); continue; }
      if (wt.prunable || !existsSync(wt.path)) { keep('directory missing, git worktree prune handles it'); continue; }
      if (wt.branch === 'main') { keep('branch main'); continue; }
      if (usedRecently(wt.path, now)) { keep('used in the last 30 minutes'); continue; }
      const branchPrs = prs(wt.branch);
      const mergedPrs = branchPrs.filter((pr) => pr.state === 'MERGED');
      const mergedPr = mergedPrs.find((pr) => pr.headRefOid === wt.head);
      if (!mergedPr) { keep(mergedPrs.length ? 'has commits after the merged head' : 'no merged PR for this branch'); continue; }
      if (branchPrs.some((pr) => pr.state === 'OPEN')) { keep('has an open PR'); continue; }
      if (git(wt.path, ['--no-optional-locks', 'status', '--porcelain', '--untracked-files=all'])) { keep('has uncommitted or untracked changes'); continue; }
      result.reason = `PR #${mergedPr.number} merged`;
      const drafts = hasFiles(join(wt.path, '.tmp'));
      if (dryRun) {
        result.action = 'would-remove';
        if (drafts) result.notes.push('.tmp drafts would move to .tmp/worktree-archive');
        results.push(result);
        continue;
      }
      try {
        if (drafts) result.notes.push(`.tmp drafts moved to ${archiveDrafts(root, wt.path, wt.branch, now)}`);
        git(root, ['worktree', 'remove', wt.path]);
      } catch (error) {
        keep(`not removed: ${oneLine(error)}`);
        continue;
      }
      result.action = 'removed';
      removed = true;
      try { git(root, ['branch', '-d', wt.branch]); } catch (error) { result.notes.push(`branch kept: ${oneLine(error)}`); }
      results.push(result);
    }
    if (removed) git(root, ['worktree', 'prune']);
  } catch (error) {
    return { results, error: `stopped (${oneLine(error)})` };
  }
  return { results, error: '' };
}

// Output lines: removals first. A real run prints at most 10 lines (it goes into the session context); a dry run lists all.
export function formatReport({ results, error = '' }, { dryRun = false } = {}) {
  const order = { removed: 0, 'would-remove': 0, kept: 1 };
  // After an error the kept entries are partial, so only what was done or planned is shown, plus the error line.
  const shown = error ? results.filter((r) => r.action !== 'kept') : results;
  const lines = [...shown].sort((a, b) => order[a.action] - order[b.action]).map((r) => {
    const verb = { removed: 'removed', 'would-remove': 'would remove', kept: 'kept' }[r.action];
    return `worktree-clean: ${verb} ${r.path} (${r.branch || 'detached'}): ${[r.reason, ...r.notes].join('; ')}`;
  });
  if (error) lines.push(`worktree-clean: ${error}`);
  if (dryRun || lines.length <= MAX_LINES) return lines;
  return [...lines.slice(0, MAX_LINES - 1), `worktree-clean: +${lines.length - MAX_LINES + 1} more kept`];
}

export function main(argv = process.argv.slice(2), { log = console.log, ...options } = {}) {
  const dryRun = argv.includes('--dry-run');
  for (const line of formatReport(cleanWorktrees({ ...options, dryRun }), { dryRun })) log(line);
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = main();
