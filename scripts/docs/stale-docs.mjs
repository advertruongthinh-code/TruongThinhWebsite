// Stale table (docs-system.md R4): for every doc with `source:` globs, the commits that changed its source after the
// doc's own last commit. Pure git, no gate: `node scripts/docs/stale-docs.mjs [--min <n>]` prints the docs at or over
// <n> commits (default 1), most stale first. A doc over the threshold is a target for the egm-drift-report skill.
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { isSynced, sourceGlobs } from './design-docs.mjs';

// Source commits up to `head` since the doc's own last commit there. `git` returns stdout text.
export function commitsBehind(git, file, globs, head = 'HEAD') {
  const last = git('log', '-1', '--format=%H', head, '--', file).trim();
  return last ? Number(git('rev-list', '--count', '--no-merges', `${last}..${head}`, '--', ...globs.map((g) => `:(glob)${g}`))) : 0;
}

export function staleDocs({ cwd = process.cwd(), min = 1, env = process.env } = {}) {
  const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8', env }).trim();
  return git('ls-files', '*.md').split('\n').filter(isSynced)
    .map((file) => ({ file, globs: sourceGlobs(`${cwd}/${file}`) }))
    .filter(({ globs }) => globs.length)
    .map(({ file, globs }) => ({ file, commits: commitsBehind(git, file, globs) }))
    .filter(({ commits }) => commits >= min)
    .sort((a, b) => b.commits - a.commits || a.file.localeCompare(b.file));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const at = process.argv.indexOf('--min');
  const rows = staleDocs({ min: at > 0 ? Number(process.argv[at + 1]) : 1 });
  console.log(['| Doc | Source commits since the doc changed |', '| --- | --- |', ...rows.map((r) => `| ${r.file} | ${r.commits} |`)].join('\n'));
}
