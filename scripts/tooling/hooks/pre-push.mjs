#!/usr/bin/env node
// HK7 pre-push Git hook (installed by install.mjs through setup.mjs, and by cloud-setup.sh on a cloud thread). Git runs
// it in the pushing worktree: node scripts/tooling/hooks/pre-push.mjs <remote> <url>, one line
// "<local ref> <local sha> <remote ref> <remote sha>" per ref on stdin. Steps: qa:docs with PR_BODY="(pre-push)", then
// ESLint on changed lines (lint-changed.mjs), then a check that the browser tests this branch edits have a green run on this
// commit (suites.mjs --edited-check reads the record, it runs no test). A step missing in this branch (old branch, no node_modules) warns and lets
// the push through; CI runs them again.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { MESSAGES as GUARD } from '../pre-tool-guard.mjs';
import { ZERO, git } from './git.mjs';

export const BUDGET_MS = 8 * 60_000;
export const MESSAGES = {
  failed: 'Blocked HK7 pre-push: a pre-push step failed',
  missing: 'Warning HK7 pre-push: a step could not run',
  pushMain: GUARD.pushMain,
};
const anchor = ' (docs/hooks.md#HK7)';

// One pre-push run. Returns { code, out: [lines] }.
export function prePush({ cwd = process.cwd(), input = '', env = process.env, now = () => Date.now() } = {}) {
  const started = now();
  const left = () => BUDGET_MS - (now() - started);
  const out = [];
  // HK3 without a ruleset (design #1351, "Bảo vệ main" 5): no push writes main, a deletion included. Read from the raw
  // lines before git runs, since main() lets a throw through; the remote ref is second from the end, as a local ref may
  // hold spaces (HEAD@{1 day ago}). Every remote counts. The owner pushes main with --no-verify.
  if (String(input).split('\n').some((l) => l.trim().split(/\s+/).at(-2) === 'refs/heads/main')) {
    return { code: 1, out: [`${MESSAGES.pushMain}. Push a branch and open a PR`] };
  }
  const root = git(cwd, ['rev-parse', '--show-toplevel']);
  // By the remote ref, counted from the end as above: `git push origin HEAD` names the local side HEAD, not refs/heads/.
  const refs = String(input).split('\n').map((l) => l.trim().split(/\s+/)).filter((p) => p.length >= 4 && !ZERO.test(p.at(-3)) && p.at(-2).startsWith('refs/heads/'));
  if (!refs.length) return { code: 0, out };
  const missing = (step, why, fix) => out.push(`${MESSAGES.missing}: ${step}: ${why}. ${fix}${anchor}`);
  const run = (command, args, options) => spawnSync(command, args, { cwd: root, encoding: 'utf8', shell: process.platform === 'win32', timeout: Math.max(left(), 1000), ...options });

  // Step 1: qa:docs.
  const pkg = join(root, 'package.json');
  if (!existsSync(pkg) || !JSON.parse(readFileSync(pkg, 'utf8')).scripts?.['qa:docs']) missing('qa:docs', 'no qa:docs script in this branch', 'Merge main');
  else if (!existsSync(join(root, 'node_modules'))) missing('qa:docs', 'node_modules is missing', 'Run pnpm install --frozen-lockfile');
  else {
    const docs = run('pnpm', ['-s', 'qa:docs'], { env: { ...env, PR_BODY: '(pre-push)' } });
    if (docs.status !== 0) return { code: 1, out: [...out, `${MESSAGES.failed}: qa:docs${anchor}`, `${docs.stdout}${docs.stderr}`.trim()] };
  }
  // Step 2: ESLint on changed lines.
  const lint = join(root, 'scripts', 'tooling', 'hooks', 'lint-changed.mjs');
  if (!existsSync(lint)) missing('ESLint', 'lint-changed.mjs is not in this branch yet', 'Merge main');
  else if (!existsSync(join(root, 'node_modules', 'eslint'))) missing('ESLint', 'eslint is not installed', 'Run pnpm install --frozen-lockfile');
  else {
    const result = run(process.execPath, [lint], { shell: false });
    if (result.status !== 0) return { code: 1, out: [...out, `${MESSAGES.failed}: ESLint on changed lines${anchor}`, `${result.stdout}${result.stderr}`.trim()] };
  }
  // Step 3: the tests this branch edits ran green (ci-test-suites.md R21). The record is about the commit checked out here.
  const suites = join(root, 'scripts', 'ci', 'suites.mjs');
  if (!existsSync(suites)) missing('edited tests', 'suites.mjs is not in this branch yet', 'Merge main');
  else if (!existsSync(join(root, 'node_modules'))) missing('edited tests', 'node_modules is missing', 'Run pnpm install --frozen-lockfile');
  else if (!refs.some((p) => p.at(-3) === git(root, ['rev-parse', 'HEAD']))) missing('edited tests', 'the pushed commit is not checked out here', 'Push from the worktree of that branch');
  else {
    const result = run(process.execPath, [suites, '--edited-check'], { shell: false });
    if (result.status !== 0) return { code: 1, out: [...out, `${MESSAGES.failed}: edited tests${anchor}`, `${result.stdout}${result.stderr}`.trim()] };
  }
  return { code: 0, out };
}

async function main() {
  let input = '';
  for await (const chunk of process.stdin) input += chunk;
  let result;
  try {
    result = prePush({ cwd: process.cwd(), input });
  } catch (error) {
    result = { code: 0, out: [`${MESSAGES.missing}: the hook failed: ${String(error?.message ?? error).split('\n')[0]}. CI still runs${anchor}`] };
  }
  if (result.out.length) process.stderr.write(`${result.out.join('\n')}\n`);
  process.exitCode = result.code;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
