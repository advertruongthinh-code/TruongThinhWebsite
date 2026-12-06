#!/usr/bin/env node
// HK6 (design 9.2, plan_notes 6): SessionStart and SubagentStart reminders, as context for the agent. Every check is
// independent and silent when it cannot run. SessionStart adds the GitHub overview (overview.mjs). Reads only local
// files and refs: no git fetch, no network beyond the overview's two gh calls.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { message } from './rules.mjs';
import { projectRoot, workRoot } from '../pre-tool-guard.mjs';
import { git, mainCheckout } from './scope.mjs';
import { readTail } from './transcript.mjs';

export const MESSAGES = {
  start: 'Reminder HK6 start: work at ponytail ultra and follow i-have-adhd',
  web: 'Reminder HK6 web: this role touches web code',
  newSkills: 'Reminder HK6 tools: a newer adopted tool commit is not installed',
  updateFailed: 'Reminder HK6 tools: the last tool update failed',
  gitHook: 'Reminder HK6 git hook: the pre-push hook is not installed',
  ponytail: 'Reminder HK6 review: the last pre-push ponytail-review did not run',
  hookErrors: 'Reminder HK6 hooks: session hooks failed since the last session start',
  behind: 'Reminder HK6 checkout: the main checkout is behind origin/main',
};

const readJson = (file) => { try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return null; } };
const attempt = (fn) => { try { return fn(); } catch { return null; } };

// Newer adopted commits than the installed ones (origin/skills-state as last fetched), or a failed update.
export function toolNotes(root) {
  const notes = [];
  const status = readJson(join(root, '.tooling', 'update-status.json'));
  if (['failed', 'rolled-back', 'rollback-failed'].includes(status?.result)) {
    notes.push(message('HK6', `${MESSAGES.updateFailed} (${status.result}, ${status.ranAt ?? 'unknown time'})`, 'Read .tooling/update-status.json, then run node scripts/tooling/setup.mjs --update'));
  }
  const installed = readJson(join(root, '.tooling', 'installed.json'))?.sources;
  const state = attempt(() => JSON.parse(git(root, ['show', 'origin/skills-state:tooling-skills.json'], 3000)));
  if (installed && state) {
    const newer = Object.keys(installed).filter((repo) => state[repo]?.adopted && state[repo].adopted !== installed[repo]);
    if (newer.length) notes.push(message('HK6', `${MESSAGES.newSkills}: ${newer.join(', ')}`, 'Run node scripts/tooling/setup.mjs --update when the owner agrees'));
  }
  return notes;
}

// The pre-push hook Git runs for this checkout: core.hooksPath or the shared hooks folder, holding hooks/pre-push.mjs.
export function gitHookNote(cwd) {
  const dir = attempt(() => git(cwd, ['config', '--get', 'core.hooksPath'], 3000)) || attempt(() => git(cwd, ['rev-parse', '--path-format=absolute', '--git-path', 'hooks'], 3000));
  if (!dir) return null;
  const hook = join(resolve(cwd, dir), 'pre-push');
  const body = existsSync(hook) ? readFileSync(hook, 'utf8') : '';
  return /hooks[\\/]pre-push\.mjs/.test(body) ? null : message('HK6', MESSAGES.gitHook, 'Run node scripts/tooling/setup.mjs (it installs the Git hook)');
}

// The last pre-push review result: a line "<time>\t<result>\t<detail>" of .tmp/hooks/ponytail-prepush.log.
export function ponytailNote(root) {
  const file = join(root, '.tmp', 'hooks', 'ponytail-prepush.log');
  const last = existsSync(file) ? readFileSync(file, 'utf8').trim().split('\n').pop() : '';
  const [, result, detail] = last.split('\t');
  return ['missing', 'broken'].includes(result) ? message('HK6', `${MESSAGES.ponytail} (${result}: ${detail ?? ''})`, 'Run /ponytail-review on the branch diff before asking for review') : null;
}

// Session hook failures logged since the last SessionStart (.tmp/hooks/hook-errors.log; the offset is kept beside it).
export function hookErrorNote(root) {
  const dir = join(root, '.tmp', 'hooks');
  const file = join(dir, 'hook-errors.log');
  if (!existsSync(file)) return null;
  const lines = readFileSync(file, 'utf8').trim().split('\n').filter(Boolean);
  const seen = readJson(join(dir, 'hook-errors.seen.json'))?.lines ?? 0;
  writeFileSync(join(dir, 'hook-errors.seen.json'), JSON.stringify({ lines: lines.length }));
  const fresh = lines.slice(Math.min(seen, lines.length));
  return fresh.length ? message('HK6', `${MESSAGES.hookErrors}: ${fresh.length}, last: ${fresh.at(-1).split('\t').slice(2).join(' ').slice(0, 200)}`, 'Read .tmp/hooks/hook-errors.log and report it on the card') : null;
}

// The main checkout's HEAD against its origin/main ref as last fetched.
export function behindNote(cwd) {
  const main = mainCheckout(cwd);
  const head = git(main, ['rev-parse', 'HEAD'], 3000);
  const origin = attempt(() => git(main, ['rev-parse', 'origin/main'], 3000));
  if (!origin || head === origin) return null;
  if (attempt(() => git(main, ['merge-base', '--is-ancestor', head, origin], 3000)) === null) return null;
  const dirty = git(main, ['status', '--porcelain'], 5000);
  return message('HK6', MESSAGES.behind, dirty ? `The main checkout has changes; it fast-forwards once they are committed or moved (git -C "${main}" merge --ff-only origin/main)`
    : `Fast-forward it: git -C "${main}" merge --ff-only origin/main`);
}

// The role a subagent was called with: the last Agent call of the parent transcript for this agent type.
export function calledRole(transcript, agentType) {
  const records = attempt(() => readTail(transcript, 2 * 1024 * 1024).records) ?? [];
  for (let i = records.length - 1; i >= 0; i--) {
    const blocks = records[i]?.type === 'assistant' && Array.isArray(records[i].message?.content) ? records[i].message.content : [];
    for (const block of [...blocks].reverse()) {
      if (block?.type === 'tool_use' && block.name === 'Agent' && String(block.input?.subagent_type ?? 'general-purpose') === agentType) {
        return /^\s*\[([\w-]+) K\d+\]/.exec(String(block.input.description ?? ''))?.[1] ?? null;
      }
    }
  }
  return null;
}

export function startLines(payload, { root = projectRoot(payload) } = {}) {
  const cwd = workRoot(payload);
  // Tool state and the pre-push log belong to the main checkout, also when the session runs in a worktree.
  const main = attempt(() => mainCheckout(cwd)) ?? root;
  const lines = [message('HK6', MESSAGES.start, 'Write a Skill: line for every skill a turn loads (HK9)')];
  if (payload?.hook_event_name === 'SubagentStart') {
    const routes = readJson(new URL('../routes.json', import.meta.url));
    const roles = routes?.roles ?? {};
    const type = String(payload.agent_type ?? '');
    const role = Object.entries(roles).find(([, r]) => r.persona === type)?.[0] ?? calledRole(payload.transcript_path, type);
    if (roles[role]?.web) lines.push(message('HK6', `${MESSAGES.web} (${role})`, 'Run modern-web-guidance search, then retrieve a guide, before changing or judging web code'));
    return lines;
  }
  for (const check of [() => toolNotes(main), () => gitHookNote(cwd), () => ponytailNote(main), () => hookErrorNote(root), () => behindNote(cwd)]) {
    const result = attempt(check);
    if (result) lines.push(...[result].flat());
  }
  return lines;
}

async function main() {
  let raw = '';
  for await (const chunk of process.stdin) raw += chunk;
  let payload;
  try { payload = JSON.parse(raw || 'null'); } catch { return; }
  const lines = startLines(payload);
  if (payload?.hook_event_name === 'SessionStart') {
    const { overviewLines, repoOf } = await import('./overview.mjs');
    const root = projectRoot(payload);
    try { lines.push(...overviewLines({ cwd: root, prRepo: repoOf(root) })); } catch { /* it prints its own line when GitHub fails */ }
  }
  process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: payload?.hook_event_name ?? 'SessionStart', additionalContext: lines.join('\n') } }));
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
