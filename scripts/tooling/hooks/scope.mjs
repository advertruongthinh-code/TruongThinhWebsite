// The shared diff scope of the commit and push hooks (plan_notes 6 "Phạm vi diff dùng chung", 7): a file counts when the
// commit or push carries it AND it is in the branch's own diff from merge-base(origin/main, local). Code that came in by
// merging main is never the branch's work. Every git call runs in the working folder of the payload or of the Git hook
// (a worktree), never in CLAUDE_PROJECT_DIR (R5-feas-1).
import { execFileSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';

export const ZERO = /^0+$/;
export const git = (cwd, args, timeout = 10000) => execFileSync('git', args, {
  cwd, encoding: 'utf8', timeout, stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024,
}).trim();
const lines = (text) => text.split('\n').map((l) => l.trim()).filter(Boolean);

// Files of a push of `local` over `remote` (a sha, or all zeros / empty for a new branch, which reads from the merge-base).
export function pushScope(cwd, { local = 'HEAD', remote = '', base = 'origin/main' } = {}) {
  const mergeBase = git(cwd, ['merge-base', base, local]);
  const own = new Set(lines(git(cwd, ['diff', '--name-only', mergeBase, local])));
  const from = remote && !ZERO.test(remote) ? remote : mergeBase;
  const carried = lines(git(cwd, ['log', '--no-merges', '--name-only', '--format=', `${from}..${local}`]));
  return { base: mergeBase, from, files: [...new Set(carried)].filter((f) => own.has(f)).sort() };
}

// Files of the commit about to be made: staged (and, with -a, every tracked change) that differ from origin/main, so a
// merge of main brings none of main's files in. With -a the comparison reads the working tree.
export function commitScope(cwd, { all = false, base = 'origin/main' } = {}) {
  const staged = lines(git(cwd, ['diff', '--cached', '--name-only']));
  const tracked = all ? lines(git(cwd, ['diff', '--name-only', 'HEAD'])) : [];
  const own = new Set(lines(git(cwd, ['diff', ...(all ? [] : ['--cached']), '--name-only', base])));
  return { files: [...new Set([...staged, ...tracked])].filter((f) => own.has(f)).sort() };
}

// The main checkout of a working folder: the parent of the shared Git directory.
export const mainCheckout = (cwd) => dirname(resolve(cwd, git(cwd, ['rev-parse', '--path-format=absolute', '--git-common-dir'])));

// The diff of `files` from the merge-base to local, Markdown left out: what ponytail-review reads.
export const scopeDiff = (cwd, { base, local = 'HEAD', files }) => (files.length
  ? git(cwd, ['diff', base, local, '--', ...files, ':(exclude)*.md'], 30000) : '');

// The id of a diff that survives a clean merge of main (git patch-id --stable): the owner's ponytail waiver names it.
export function patchId(cwd, diff) {
  if (!diff.trim()) return '';
  const out = execFileSync('git', ['patch-id', '--stable'], { cwd, input: `${diff}\n`, encoding: 'utf8', timeout: 10000 }).trim();
  return out.split(/\s+/)[0] ?? '';
}
