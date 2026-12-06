// Installs the HK7 pre-push Git hook for a clone (setup.mjs; design 9.3: pre-push only, no pre-commit). The hook lives
// in the shared hooks folder, so every worktree of the clone gets it; it runs the pushing worktree's own
// scripts/tooling/hooks/pre-push.mjs and passes with a warning when that branch has none yet. Other hooks (Graphify's
// post-commit, post-checkout) stay. The ponytail-git-hooks.ps1 pre-commit and pre-push it replaces are removed; a hook
// written by someone else is never overwritten. With core.hooksPath set (cloud-setup.sh sets it globally on a cloud
// thread) Git reads hooks from there, so nothing is written and the caller is told.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync, chmodSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { git } from './scope.mjs';

export const MARKER = 'scripts/tooling/hooks/install.mjs';
const OLD = 'ponytail-git-hooks.ps1';
export const PRE_PUSH = [
  '#!/bin/sh',
  `# Written by ${MARKER} (setup.mjs): run this branch's pre-push checks (docs/operations/hooks.md#HK7).`,
  'f="$(git rev-parse --show-toplevel)/scripts/tooling/hooks/pre-push.mjs"',
  '[ -f "$f" ] && exec node "$f" "$@"',
  'echo "pre-push: $f is not in this branch yet, checks skipped; merge main (CI still runs)" >&2',
  'exit 0',
  '',
].join('\n');

// Returns the lines to print; throws when an unmanaged hook is in the way.
export function installGitHooks(root) {
  const configured = (() => { try { return git(root, ['config', '--get', 'core.hooksPath']); } catch { return ''; } })();
  if (configured) return [`SKIP git hooks: core.hooksPath is ${configured}; that folder's pre-push runs instead`];
  const dir = resolve(root, git(root, ['rev-parse', '--path-format=absolute', '--git-common-dir']), 'hooks');
  mkdirSync(dir, { recursive: true });
  const lines = [];
  const prePush = join(dir, 'pre-push');
  const current = existsSync(prePush) ? readFileSync(prePush, 'utf8') : null;
  if (current !== null && !current.includes(MARKER) && !current.includes(OLD)) {
    throw new Error(`refusing to overwrite an unmanaged Git hook: ${prePush}`);
  }
  if (current !== PRE_PUSH) {
    writeFileSync(prePush, PRE_PUSH);
    chmodSync(prePush, 0o755);
    lines.push(`OK   git pre-push hook: ${prePush}`);
  }
  const preCommit = join(dir, 'pre-commit');
  if (existsSync(preCommit) && readFileSync(preCommit, 'utf8').includes(OLD)) {
    rmSync(preCommit);
    lines.push(`OK   removed the old ponytail pre-commit hook: ${preCommit}`);
  }
  return lines;
}
