#!/usr/bin/env node
// HK7 pre-push Git hook (design 9.3, plan_notes 7; installed by install.mjs through setup.mjs, and by cloud-setup.sh on a
// cloud thread). Git runs it in the pushing worktree: node scripts/tooling/hooks/pre-push.mjs <remote> <url>, one line
// "<local ref> <local sha> <remote ref> <remote sha>" per ref on stdin. The steps are data (STEPS), within one time
// budget (BUDGET_MS, under the 600,000 ms an agent's push command waits):
//   qa:docs with PR_BODY="(pre-push)"; ESLint on changed lines (lint-changed.mjs, PR-5); ponytail-review on the branch's
//   own code diff (scope.mjs), blocking when it can cut more than 20 lines (owner's threshold, ultra level).
// A missing step (old branch, no node_modules, no claude, no skill) and a broken review (claude fails, quota, login,
// network, timeout, unreadable verdict) warn and let the push through (plan_notes 7); both are logged for HK6. A review
// that finds more than 20 removable lines blocks. The owner's waiver for one diff: a line "Ponytail: owner bỏ qua - <https link> - <patch id>" that the owner writes
// into .tmp/hooks/ponytail-waiver of the main checkout (the guard refuses an agent's write), matching
// `git patch-id --stable` of the reviewed diff. The diff is reviewed from the merge-base with the remote's main.
import { spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { MESSAGES as GUARD } from '../pre-tool-guard.mjs';
import { ZERO, git, mainCheckout, patchId, pushScope, scopeDiff } from './scope.mjs';

export const BUDGET_MS = 8 * 60_000;
export const THRESHOLD = 20;
export const MESSAGES = {
  blocked: 'Blocked HK7 pre-push: ponytail-review can cut more than 20 lines',
  failed: 'Blocked HK7 pre-push: a pre-push step failed',
  missing: 'Warning HK7 pre-push: a step could not run',
  broken: 'Warning HK7 pre-push: ponytail-review did not finish',
  waived: 'Warning HK7 pre-push: the owner waived ponytail-review for this diff',
  pushMain: GUARD.pushMain,
};
const here = dirname(fileURLToPath(import.meta.url));
const anchor = ' (docs/operations/hooks.md#HK7)';

// The review verdict: { result: 'block'|'pass'|'broken', net }. Every verdict form ponytail-review prints is accepted,
// with * and ` stripped, and a Skill: line may follow it.
export function classify(output, code) {
  if (code !== 0) return { result: 'broken', detail: `claude exited ${code}` };
  const plain = String(output ?? '').replace(/[*`]/g, '');
  // Spaces and tabs only, so no pattern runs across lines.
  const net = /^[ \t]*(?:net|lean):[ \t]*-(\d+) lines? possible/im.exec(plain);
  const ship = /^[ \t]*(?:Looks good|Lean already|Verdict:)[ \t]*\.?[ \t]*Ship\./im.test(plain);
  if (net) return { result: Number(net[1]) > THRESHOLD ? 'block' : 'pass', net: Number(net[1]) };
  return ship ? { result: 'pass', net: 0 } : { result: 'broken', detail: 'no verdict in the output' };
}

export const PROMPT = (patch) => [
  '/ponytail-review',
  `Review only the code diff in the file ${patch}; it is the branch's own change since the merge-base with origin/main, Markdown left out.`,
  'Review at ponytail ultra level.',
  'The ultra level and the 20-line block threshold are owner decisions; do not propose removing them.',
  'Use the ponytail-review format and boundaries. Do not edit files, commit, push, or invoke another agent.',
  'If there is nothing to cut, make the final response exactly: Lean already. Ship.',
  'If there are findings, end with: net: -<N> lines possible.',
].join('\n');

// No shell anywhere: a Windows shell splits arguments at spaces and newlines and would drop the tool limits. Node
// finds claude.exe on PATH by itself; an install that only has a .cmd wrapper counts as missing (warn and pass).
const hasCommand = (name, env) => spawnSync(name, ['--version'], { env, encoding: 'utf8', timeout: 15000 }).status === 0;

// The nested review: read-only tools, no MCP, no .env, no session record; hooks inside it see TT_NESTED_REVIEW=1. The
// prompt goes on stdin.
function runClaude(patch, { cwd, timeout, env, claude }) {
  const routes = JSON.parse(readFileSync(join(here, '..', 'routes.json'), 'utf8'));
  const route = routes.roles['ponytail-review-prepush'].K1;
  const args = ['-p', '--model', route.model, '--tools', 'Read,Grep,Glob,Skill', '--disallowedTools', 'mcp__*', 'Read(**/.env*)',
    '--permission-mode', 'dontAsk', '--strict-mcp-config', '--no-session-persistence', '--output-format', 'text'];
  const [command, prefix] = claude ? [process.execPath, [claude]] : ['claude', []];
  return spawnSync(command, [...prefix, ...args], {
    cwd, input: PROMPT(patch), encoding: 'utf8', timeout, maxBuffer: 16 * 1024 * 1024,
    env: { ...env, TT_NESTED_REVIEW: '1', CLAUDE_CODE_EFFORT_LEVEL: route.effort },
  });
}

// The remote's main as a commit here (fetched when missing), or the local origin/main when the remote cannot be read.
function remoteMain(root) {
  try {
    const sha = git(root, ['ls-remote', 'origin', 'refs/heads/main'], 15000).split(/\s+/)[0];
    if (!/^[0-9a-f]{40}$/.test(sha)) return 'origin/main';
    try { git(root, ['cat-file', '-e', `${sha}^{commit}`]); } catch { git(root, ['fetch', '-q', 'origin', 'main'], 60000); }
    return sha;
  } catch { return 'origin/main'; }
}

// One pre-push run. Returns { code, out: [lines] }. `claude` is a script standing in for the claude CLI: tests pass it as
// this parameter only, never through the environment.
export function prePush({ cwd = process.cwd(), input = '', env = process.env, now = () => Date.now(), claude = '' } = {}) {
  const started = now();
  const left = () => BUDGET_MS - (now() - started);
  const out = [];
  // HK3 without a ruleset (design ops#63, "Bảo vệ main" 5): no push writes main, a deletion included. Read from the raw
  // lines before git runs, since main() lets a throw through; the remote ref is second from the end, as a local ref may
  // hold spaces (HEAD@{1 day ago}). Every remote counts. The owner pushes main with --no-verify.
  if (String(input).split('\n').some((l) => l.trim().split(/\s+/).at(-2) === 'refs/heads/main')) {
    return { code: 1, out: [`${MESSAGES.pushMain}. Push a branch and open a PR`] };
  }
  const root = git(cwd, ['rev-parse', '--show-toplevel']);
  const logDir = join(mainCheckout(root), '.tmp', 'hooks');
  const log = (result, detail) => {
    mkdirSync(logDir, { recursive: true });
    appendFileSync(join(logDir, 'ponytail-prepush.log'), `${new Date().toISOString()}\t${result}\t${String(detail).replace(/\s+/g, ' ').slice(0, 300)}\n`);
  };
  const refs = String(input).split('\n').map((l) => l.trim().split(/\s+/)).filter((p) => p.length === 4 && !ZERO.test(p[1]) && p[0].startsWith('refs/heads/'));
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
  if (!existsSync(lint)) missing('ESLint', 'lint-changed.mjs is not in this branch yet (PR-5)', 'Merge main');
  else if (!existsSync(join(root, 'node_modules', 'eslint'))) missing('ESLint', 'eslint is not installed', 'Run pnpm install --frozen-lockfile');
  else {
    const result = run(process.execPath, [lint], { shell: false });
    if (result.status !== 0) return { code: 1, out: [...out, `${MESSAGES.failed}: ESLint on changed lines${anchor}`, `${result.stdout}${result.stderr}`.trim()] };
  }
  // Step 3: ponytail-review on the branch's own code diff of every pushed branch.
  const base = remoteMain(root);
  const diff = refs.map(([, local, , remote]) => {
    const scope = pushScope(root, { local, remote, base });
    return scopeDiff(root, { base: scope.base, local, files: scope.files });
  }).filter(Boolean).join('\n');
  if (!diff.trim()) return { code: 0, out };
  const id = patchId(root, diff);
  const waiver = join(logDir, 'ponytail-waiver');
  const waived = existsSync(waiver) && readFileSync(waiver, 'utf8').split('\n')
    .some((line) => /^Ponytail: owner bỏ qua - https:\/\/\S+ - (\S+)\s*$/u.exec(line.trim())?.[1] === id);
  if (waived) {
    log('waived', id);
    out.push(`${MESSAGES.waived} (${id})${anchor}`);
    return { code: 0, out };
  }
  const skill = [root, mainCheckout(root)].some((dir) => existsSync(join(dir, '.claude', 'skills', 'ponytail-review', 'SKILL.md')));
  if (!skill || (!claude && !hasCommand('claude', env))) {
    const why = !skill ? 'the ponytail-review skill is not installed' : 'the claude command is not on PATH';
    log('missing', why);
    missing('ponytail-review', why, 'Run node scripts/tooling/setup.mjs');
    return { code: 0, out };
  }
  // In the pushing worktree, which the nested review can read; one file per diff, so two pushes never mix.
  const patchDir = join(root, '.tmp', 'hooks');
  mkdirSync(patchDir, { recursive: true });
  const patch = join(patchDir, `ponytail-diff-${id}.patch`);
  writeFileSync(patch, `${diff}\n`);
  const review = runClaude(patch, { cwd: root, timeout: Math.max(left() - 5000, 1000), env, claude });
  const verdict = review.error ? { result: 'broken', detail: 'code' in review.error && review.error.code === 'ETIMEDOUT' ? 'over the time budget' : review.error.message }
    : classify(review.stdout, review.status);
  log(verdict.result, verdict.detail ?? `net ${verdict.net} (${id})`);
  if (verdict.result === 'broken') {
    out.push(`${MESSAGES.broken}: ${verdict.detail}. The push goes on; run /ponytail-review before asking for review${anchor}`);
    return { code: 0, out };
  }
  out.push(String(review.stdout).trim());
  if (verdict.result === 'block') {
    out.push(`${MESSAGES.blocked} (net -${verdict.net}). Fix the findings and push again, or ask the owner for a waiver of patch id ${id}${anchor}`);
    return { code: 1, out };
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
