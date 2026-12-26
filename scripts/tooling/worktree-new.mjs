#!/usr/bin/env node
// Makes a worktree the one way HK20 allows: under <main checkout>/.claude/worktrees/<name>, on a new branch from origin/main
// (or --base), with dependencies installed so tests and Playwright run there. Prints the path as its last line.
// pnpm worktree:new <branch> [--base <ref>] [--name <folder>]
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { mainCheckout } from './setup/mcp.mjs';
import { runGit } from './worktree-clean.mjs';

// Folder name from the branch: claude/foo-bar -> foo-bar; only letters, digits, dot, dash, underscore.
export const folderName = (branch) => branch.split('/').pop().replace(/[^\w.-]+/g, '-').replace(/^[-.]+|-+$/g, '');

export function parseArgs(argv) {
  const options = { branch: '', base: 'origin/main', name: '' };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--base') options.base = argv[++i] ?? '';
    else if (argv[i] === '--name') options.name = argv[++i] ?? '';
    else if (!options.branch) options.branch = argv[i];
    else throw new Error(`unexpected argument ${argv[i]}`);
  }
  if (!options.branch || !options.base) throw new Error('usage: pnpm worktree:new <branch> [--base <ref>] [--name <folder>]');
  options.name = folderName(options.name || options.branch);
  if (!options.name) throw new Error(`no folder name can be made from ${options.branch}`);
  return options;
}

/**
 * @param {string[]} argv
 * @param {{ cwd?: string, git?: typeof runGit, install?: (dir: string) => void }} [deps]
 */
export function createWorktree(argv, { cwd = process.cwd(), git = runGit, install } = {}) {
  const { branch, base, name } = parseArgs(argv);
  const found = mainCheckout(cwd);
  if (!found) throw new Error('not inside a Git repository');
  const path = join(found.root, '.claude', 'worktrees', name);
  if (existsSync(path)) throw new Error(`${path} already exists: pass --name <folder>`);
  // The refspec is spelled out: a clone of one branch (a cloud thread) would only write FETCH_HEAD.
  const remote = base.startsWith('origin/') && base.slice('origin/'.length);
  if (remote) git(found.root, ['fetch', '--quiet', 'origin', `+refs/heads/${remote}:refs/remotes/origin/${remote}`], 60000);
  git(found.root, ['worktree', 'add', '-b', branch, path, base], 60000);
  (install ?? ((dir) => execFileSync('pnpm', ['install', '--frozen-lockfile', '--prefer-offline'], { cwd: dir, stdio: 'inherit', shell: process.platform === 'win32' })))(path);
  return path;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    console.log(createWorktree(process.argv.slice(2)));
  } catch (error) {
    console.error(`worktree-new: ${String(error?.stderr || error?.message || error).trim()}`);
    process.exitCode = 1;
  }
}
