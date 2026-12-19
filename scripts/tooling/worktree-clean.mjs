#!/usr/bin/env node
// Removes the worktrees of merged PRs and the local branches merged into origin/main, so parallel local work does not
// pile up. Run it as `pnpm worktree:clean [--dry-run]`; the SessionStart hook HK19 runs it (at most 11 lines, exit 0).
// It must never delete work: a worktree goes only when its branch has a PR merged into main at the same head commit,
// no open PR, no uncommitted or untracked file, no ignored file except regenerable ones (allowlist below), and it is not
// in use. Network or gh errors end the run with one line and exit 0.
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync, realpathSync, renameSync, rmSync, statSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { mainCheckout } from './setup/mcp.mjs';

const RECENT_MS = 30 * 60e3;
const MAX_LINES = 10;
const BUDGET_MS = 17000; // a session-start hook gets 20 seconds; a dry run has no limit
const DEFAULT_MS = 15000;
const INHERITED_GIT = ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_COMMON_DIR', 'GIT_PREFIX'];
// Ignored entries that `git worktree remove` may delete: they are rebuilt by install, build or tests. Anything else that
// Git ignores (local env files, .wrangler/ local D1 state, test-results/) may be the only copy, so it keeps the worktree.
const REGENERABLE_DIRS = new Set(['node_modules', '.site-output', '.admin-output', 'graphify-out', '.tooling', 'playwright-report', '__pycache__']);
const REGENERABLE_FILE = /\.(log|pyc)$/;

// Stops the whole run (gh or the time budget), unlike a failure of one worktree, which only keeps that worktree.
class Stop extends Error {}

const gitEnv = () => Object.fromEntries(Object.entries(process.env).filter(([name]) => !INHERITED_GIT.includes(name)));
export const runGit = (cwd, args, timeout = DEFAULT_MS) => execFileSync('git', args, { cwd, env: gitEnv(), encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout }).trim();
const realGh = (args, cwd, timeout = DEFAULT_MS) => execFileSync('gh', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout });

const real = (path) => {
  try { return realpathSync.native(path); } catch { return resolve(path); }
};
const key = (path) => (process.platform === 'win32' ? real(path).toLowerCase() : real(path));
const inside = (child, parent) => key(child) === key(parent) || key(child).startsWith(key(parent) + sep);
const oneLine = (error) => String(error?.stderr || error?.message || error).trim().split(/\r?\n/)[0];

// `git worktree list --porcelain` as { path, head, branch, locked, detached, prunable }; the first entry is the main checkout.
export function parseWorktrees(text) {
  return text.split(/\r?\n\r?\n/).filter((block) => block.trim()).map((block) => {
    const entry = { path: '', head: '', branch: '', locked: false, detached: false, prunable: false };
    for (const line of block.split(/\r?\n/)) {
      const [name, ...rest] = line.split(' ');
      const value = rest.join(' ');
      if (name === 'worktree') entry.path = value;
      else if (name === 'HEAD') entry.head = value;
      else if (name === 'branch') entry.branch = value.replace(/^refs\/heads\//, '');
      else if (name === 'locked') entry.locked = true;
      else if (name === 'detached') entry.detached = true;
      else if (name === 'prunable') entry.prunable = true;
    }
    return entry;
  });
}

// True when a folder holds a file that is not regenerable. Git lists a folder that holds only ignored files as one entry
// (`sub/`), so the entry name alone says nothing: look inside, skipping regenerable folders. Symlinks count as files.
const holdsIrreplaceable = (dir) => readdirSync(dir, { withFileTypes: true }).some((item) => (item.isDirectory()
  ? !REGENERABLE_DIRS.has(item.name) && holdsIrreplaceable(join(dir, item.name))
  : !REGENERABLE_FILE.test(item.name)));

// Ignored entries of `git ls-files --others --ignored --exclude-standard --directory` that are not regenerable, as listed.
// The root .tmp/ counts as regenerable because its files are archived before the worktree goes.
export function irreplaceableIgnored(entries, wt) {
  return entries.filter((entry) => {
    if (entry === '.tmp/') return false;
    const name = entry.replace(/\/$/, '').split('/').pop();
    if (!entry.endsWith('/')) return !REGENERABLE_FILE.test(name);
    return !REGENERABLE_DIRS.has(name) && holdsIrreplaceable(join(wt, entry));
  });
}

// True when the worktree root folder, its .tmp (any depth) or its Git admin folder changed within the last 30 minutes:
// someone is working in it.
function usedRecently(wt, admin, now) {
  const cutoff = now - RECENT_MS;
  const fresh = (path) => {
    try { return statSync(path).mtimeMs > cutoff; } catch { return false; }
  };
  if (fresh(wt)) return true;
  return [admin, join(wt, '.tmp')].some((dir) => existsSync(dir) && (fresh(dir) || readdirSync(dir, { recursive: true }).some((name) => fresh(join(dir, name)))));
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
  return { target, name: relative(root, target).split(sep).join('/') };
}

// Best effort after a failed removal: put the drafts back; if that fails they stay in the archive.
function restoreDrafts(wt, archived) {
  try {
    renameSync(archived.target, join(wt, '.tmp'));
    return 'drafts moved back';
  } catch {
    return `drafts remain in ${archived.name}`;
  }
}

const listShort = (entries) => (entries.length > 5 ? `${entries.slice(0, 5).join(', ')} (+${entries.length - 5} more)` : entries.join(', '));

/** @typedef {{ cwd?: string, dryRun?: boolean, gh?: (args: string[], cwd: string, timeout?: number) => string, git?: (cwd: string, args: string[], timeout?: number) => string, now?: number, sessionDirs?: string[] }} CleanOptions */

/**
 * Decides and (unless dryRun) removes. Returns { results, error }; each result is
 * { path, branch, action: 'removed' | 'would-remove' | 'kept', reason, notes }. `git` and `gh` are injectable for tests.
 * @param {CleanOptions} [options]
 */
export function cleanWorktrees(options = {}) {
  const { cwd = process.cwd(), dryRun = false, gh = realGh, git: run = runGit, now = Date.now(), sessionDirs } = options;
  const started = Date.now();
  const found = mainCheckout(cwd);
  if (!found) return { results: [], error: 'not inside a Git repository' };
  const { root } = found;
  const results = [];
  const sessions = (sessionDirs ?? [cwd, process.env.CLAUDE_PROJECT_DIR]).filter(Boolean);
  // Read calls get what is left of the budget (a dry run has no budget); removal runs without a timeout so a kill never
  // lands in the middle of `git worktree remove`.
  const left = () => (dryRun ? DEFAULT_MS : Math.max(1000, BUDGET_MS - (Date.now() - started)));
  // One call per branch for merged and open PRs together keeps a run inside a hook's 20 seconds. --limit 10 is plenty for
  // one branch name; if more PRs ever used it, a merged one could be cut off, and the worktree is kept (the safe side).
  const prs = (branch) => {
    let out;
    try {
      out = gh(['pr', 'list', '--state', 'all', '--head', branch, '--json', 'number,state,headRefOid,baseRefName', '--limit', '10'], root, left());
    } catch (error) {
      throw new Stop(`gh failed: ${oneLine(error)}`);
    }
    return JSON.parse(out || '[]');
  };
  let removed = false;

  const inspect = (wt, result, keep) => {
    if (sessions.some((dir) => inside(dir, wt.path))) return keep('current session');
    if (inside(wt.path, join(root, '.tmp'))) return keep('under .tmp');
    if (wt.locked) return keep('locked');
    if (wt.detached || !wt.branch) return keep('detached HEAD, never removed automatically');
    if (wt.prunable || !existsSync(wt.path)) return keep('directory missing, git worktree prune handles it');
    if (wt.branch === 'main') return keep('branch main');
    if (usedRecently(wt.path, run(wt.path, ['rev-parse', '--absolute-git-dir'], left()), now)) return keep('used in the last 30 minutes');
    const branchPrs = prs(wt.branch);
    const mergedPrs = branchPrs.filter((pr) => pr.state === 'MERGED');
    const sameHead = mergedPrs.filter((pr) => pr.headRefOid === wt.head);
    if (!sameHead.length) return keep(mergedPrs.length ? 'has commits after the merged head' : 'no merged PR for this branch');
    const mergedPr = sameHead.find((pr) => pr.baseRefName === 'main');
    if (!mergedPr) return keep('merged PR did not target main');
    if (branchPrs.some((pr) => pr.state === 'OPEN')) return keep('has an open PR');
    if (run(wt.path, ['--no-optional-locks', 'status', '--porcelain', '--untracked-files=all'], left())) return keep('has uncommitted or untracked changes');
    const unsafe = irreplaceableIgnored(run(wt.path, ['ls-files', '--others', '--ignored', '--exclude-standard', '--directory', '-z'], left()).split('\0').filter(Boolean), wt.path);
    if (unsafe.length) return keep(`has ignored files: ${listShort(unsafe)}`);
    result.reason = `PR #${mergedPr.number} merged`;
    const drafts = hasFiles(join(wt.path, '.tmp'));
    if (dryRun) {
      result.action = 'would-remove';
      if (drafts) result.notes.push('.tmp drafts would move to .tmp/worktree-archive');
      results.push(result);
      return undefined;
    }
    let archived = null;
    try {
      if (drafts) {
        archived = archiveDrafts(root, wt.path, wt.branch, now);
        result.notes.push(`.tmp drafts moved to ${archived.name}`);
      }
      run(root, ['worktree', 'remove', wt.path], 0); // 0 = no timeout: never kill git halfway through deleting
    } catch (error) {
      if (archived) result.notes.splice(result.notes.length - 1, 1, restoreDrafts(wt.path, archived));
      return keep(`not removed: ${oneLine(error)}`);
    }
    result.action = 'removed';
    removed = true;
    try { run(root, ['branch', '-d', wt.branch]); } catch (error) { result.notes.push(`branch kept: ${oneLine(error)}`); }
    results.push(result);
    return undefined;
  };

  try {
    for (const wt of parseWorktrees(run(root, ['worktree', 'list', '--porcelain'])).slice(1)) {
      if (!dryRun && Date.now() - started > BUDGET_MS) throw new Stop('time budget used up');
      const result = { path: resolve(wt.path), branch: wt.branch, action: 'kept', reason: '', notes: [] };
      const keep = (reason) => { result.reason = reason; results.push(result); };
      try {
        inspect(wt, result, keep);
      } catch (error) {
        if (error instanceof Stop) throw error;
        if (!results.includes(result)) keep(`check failed: ${oneLine(error)}`);
      }
    }
    if (removed) run(root, ['worktree', 'prune']);
  } catch (error) {
    return { results, error: `stopped (${oneLine(error)})` };
  }
  return { results, error: '' };
}

// Deletes local branches already merged into origin/main that no worktree has checked out (every commit is in main, so
// nothing is lost; -D because -d compares with HEAD, which may be another branch). Returns the names deleted or to delete.
export function pruneMergedBranches({ cwd = process.cwd(), dryRun = false, git: run = runGit } = {}) {
  const found = mainCheckout(cwd);
  if (!found) return [];
  const used = new Set(parseWorktrees(run(found.root, ['worktree', 'list', '--porcelain'])).map((wt) => wt.branch));
  const names = run(found.root, ['for-each-ref', '--merged', 'origin/main', '--format=%(refname:short)', 'refs/heads'])
    .split(/\r?\n/).filter((name) => name && name !== 'main' && !used.has(name));
  if (names.length && !dryRun) run(found.root, ['branch', '-D', ...names]);
  return names;
}

// Folders left under .claude/worktrees that are no longer worktrees (git worktree remove keeps ignored node_modules, a removal
// that failed halfway): deleted when they hold only regenerable files and none changed in the last 30 minutes. HK20 makes
// every worktree there, so nothing else lives in that folder. Returns the folder names deleted or to delete.
export function sweepOrphans({ cwd = process.cwd(), dryRun = false, git: run = runGit, now = Date.now() } = {}) {
  const found = mainCheckout(cwd);
  if (!found) return [];
  const parent = join(found.root, '.claude', 'worktrees');
  if (!existsSync(parent)) return [];
  // slice(1): the main checkout holds .claude/worktrees itself.
  const registered = parseWorktrees(run(found.root, ['worktree', 'list', '--porcelain'])).slice(1).map((wt) => wt.path);
  const fresh = (path) => {
    try { return statSync(path).mtimeMs > now - RECENT_MS; } catch { return true; }
  };
  const names = readdirSync(parent, { withFileTypes: true }).filter((item) => item.isDirectory()).map((item) => item.name)
    .filter((name) => {
      const dir = join(parent, name);
      return !registered.some((path) => inside(path, dir) || inside(dir, path)) && !fresh(dir) && !holdsIrreplaceable(dir);
    });
  if (!dryRun) for (const name of names) rmSync(join(parent, name), { recursive: true, force: true });
  return names;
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

/**
 * @param {string[]} [argv]
 * @param {CleanOptions & { log?: (line: string) => void }} [mainOptions]
 */
export function main(argv = process.argv.slice(2), mainOptions = {}) {
  const { log = console.log, ...options } = mainOptions;
  const dryRun = argv.includes('--dry-run');
  for (const line of formatReport(cleanWorktrees({ ...options, dryRun }), { dryRun })) log(line);
  try {
    const names = pruneMergedBranches({ ...options, dryRun });
    if (names.length) log(`worktree-clean: ${dryRun ? 'would delete' : 'deleted'} ${names.length} merged branches: ${listShort(names)}`);
  } catch (error) {
    log(`worktree-clean: branches kept (${oneLine(error)})`);
  }
  try {
    const orphans = sweepOrphans({ ...options, dryRun });
    if (orphans.length) log(`worktree-clean: ${dryRun ? 'would delete' : 'deleted'} ${orphans.length} leftover folders in .claude/worktrees: ${listShort(orphans)}`);
  } catch (error) {
    log(`worktree-clean: leftover folders kept (${oneLine(error)})`);
  }  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = main();
