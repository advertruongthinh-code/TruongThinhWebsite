// Skill sources for setup.mjs: what each pinned repository contributes, which commit is adopted, and the checkout under
// .tooling/upstream/<id>. The adopted commits come from tooling-skills.json on the skills-state branch, read through an
// authenticated `git fetch` so it works when the repository is private; a source that branch does not list yet uses
// the SEED commit of scripts/ci/skill-bump.mjs.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { SEED } from '../../ci/skill-bump.mjs';

// Paths are relative to the source checkout. `exclude` drops skills, personas or commands by name; `include` keeps only
// the named skills; `extra` copies more paths of the plugin root to the same place in the target. Every source installs
// into both targets: claude (.claude/, Claude Code) and agents (.agents/, Antigravity and Codex); only claude takes commands.
export const CATALOGUE = {
  'addyosmani/agent-skills': {
    id: 'agent-skills', skills: 'skills', agents: 'agents', commands: '.claude/commands',
    // Files the skills and personas reference from the plugin root (../../references/..., ../docs/agents.md).
    extra: ['references', 'docs/agents.md'],
    // /ship duplicates the repository's own release gate and Claude Code's built-in ship skill.
    exclude: ['ship'],
  },
  'google/elephant-goldfish-model': {
    id: 'egm', skills: 'skills', agents: 'agents', docs: 'docs', resources: 'resources', egm: true,
    // Codex only.
    exclude: ['egm-in-chat'],
  },
  'dietrichgebert/ponytail': { id: 'ponytail', skills: 'skills' },
  // The marketplace manifest of impeccable points at .claude/skills; plugin/ carries the upstream hooks.
  'pbakaus/impeccable': { id: 'impeccable', skills: '.claude/skills', agents: '.claude/agents' },
  'ayghri/i-have-adhd': { id: 'i-have-adhd', skills: 'skills', selfInvoked: true },
  // The Cloudflare products this repository uses; add a skill when the repository starts using its product.
  'cloudflare/skills': {
    id: 'cloudflare', skills: 'skills',
    include: ['cloudflare', 'wrangler', 'workers-best-practices', 'workers-development', 'workers-profiling', 'cloudflare-one', 'web-perf'],
  },
  'GoogleChrome/modern-web-guidance': { id: 'modern-web-guidance', skills: 'skills', pinnedCli: true },
  'addyosmani/web-quality-skills': { id: 'web-quality-skills', skills: 'skills', include: ['seo'] },
  'coreyhaines31/marketingskills': { id: 'marketingskills', skills: 'skills', include: ['schema', 'ai-seo'] },
};

const SHA = /^[0-9a-f]{40}$/;
// The cloud Setup script has about 5 minutes in all: cloud-setup.sh exports when its time is up (epoch seconds), and a step
// still running then is cut off and logged as FAIL. A run by hand has no limit.
export const timeLeft = () => (process.env.CLOUD_SETUP_DEADLINE ? { timeout: Math.max(1, Number(process.env.CLOUD_SETUP_DEADLINE) * 1000 - Date.now()) } : {});
const git = (cwd, args, options = {}) =>
  execFileSync('git', ['-c', 'core.autocrlf=false', '-c', 'advice.detachedHead=false', ...args], {
    cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], ...timeLeft(), ...options,
  }).trim();

// tooling-skills.json of origin/skills-state after a fetch. A failed fetch falls back to the last fetched copy.
export function readState(root) {
  const notes = [];
  try {
    // The refspec is spelled out: a clone of one branch (a cloud thread) would only write FETCH_HEAD.
    git(root, ['fetch', '-q', 'origin', '+refs/heads/skills-state:refs/remotes/origin/skills-state']);
  } catch (error) {
    notes.push(`could not fetch origin skills-state, using the last fetched copy: ${firstLine(error)}`);
  }
  try {
    return { state: JSON.parse(git(root, ['show', 'origin/skills-state:tooling-skills.json'])), notes };
  } catch (error) {
    notes.push(`no tooling-skills.json on origin/skills-state: ${firstLine(error)}`);
    return { state: {}, notes };
  }
}

// The commit to install for every repository in repository_urls, and the repositories that have none.
export function resolvePins(urls, state) {
  const pins = {};
  const missing = [];
  for (const repo of Object.keys(urls)) {
    const sha = state[repo]?.adopted ?? SEED[repo];
    if (SHA.test(sha ?? '')) pins[repo] = sha;
    else missing.push(repo);
  }
  return { pins, missing };
}

export const checkoutDir = (root, repo) => join(root, '.tooling', 'upstream', CATALOGUE[repo]?.id ?? repo.replace('/', '__'));

export function headOf(dir) {
  try {
    return git(dir, ['rev-parse', 'HEAD']);
  } catch {
    return null;
  }
}

// Put the source at the pinned commit. A checkout with local changes stops the run: it is never overwritten.
export function checkout(root, repo, url, sha) {
  const dir = checkoutDir(root, repo);
  if (!existsSync(join(dir, '.git'))) {
    mkdirSync(dir, { recursive: true });
    git(dir, ['init', '-q']);
  } else if (git(dir, ['status', '--porcelain'])) {
    throw new Error(`${repo}: ${dir} has local changes; commit nothing there, remove the changes, then run again`);
  }
  if (headOf(dir) === sha) return dir;
  git(dir, ['fetch', '-q', '--depth', '1', url, sha], { env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } });
  // No deadline: a checkout cut halfway leaves local changes, which stop every later run.
  git(dir, ['checkout', '-q', '--detach', sha], { timeout: 0 });
  return dir;
}

export const firstLine = (error) => String(error?.stderr || error?.message || error).trim().split('\n')[0];
