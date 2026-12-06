#!/usr/bin/env node
// UserPromptSubmit (.claude/settings.json): HK8 hands the agent the reminders the Stop gate wrote at the end of the last
// turn (.tmp/hooks/<session>.flag.json, then deletes it); HK9 reminds about the `Skill:` line when the prompt opens with
// /<skill>. A background task notification also fires this event (TH-09): it gets the same treatment. Never blocks.
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { projectRoot, sessionId, stateDir } from '../pre-tool-guard.mjs';
import { promptReminder } from './skill-line.mjs';

// A /<name> that is an installed skill: the project's or the user's skills folder, or a plugin skill (plugin:skill).
export const installedSkill = (projectDir, home = homedir()) => (name) => name.includes(':')
  || [join(projectDir, '.claude', 'skills', name), join(home, '.claude', 'skills', name)].some((dir) => existsSync(join(dir, 'SKILL.md')));

export function promptContext(payload, { projectDir = projectRoot(payload), home = /** @type {string | undefined} */ (undefined) } = {}) {
  const parts = [];
  const flag = join(stateDir(payload, projectDir), `${sessionId(payload)}.flag.json`);
  try {
    const { notes } = JSON.parse(readFileSync(flag, 'utf8'));
    if (Array.isArray(notes) && notes.length) parts.push(`Last turn: ${notes.join(' ')}`);
  } catch { /* no reminder waiting */ }
  rmSync(flag, { force: true });
  const skill = promptReminder(payload?.prompt, installedSkill(projectDir, home));
  if (skill) parts.push(skill);
  return parts.length ? { hookSpecificOutput: { hookEventName: 'UserPromptSubmit', additionalContext: parts.join('\n') } } : null;
}

async function main() {
  let raw = '';
  for await (const chunk of process.stdin) raw += chunk;
  try {
    const out = promptContext(JSON.parse(raw || 'null'));
    if (out) process.stdout.write(JSON.stringify(out));
  } catch { /* a reminder never stops a prompt */ }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
