// HK9 (J1; owner 2026-12-06 "Chặn cuối lượt"): a turn that loaded a skill names it in a `Skill: <name>` line of its
// answer. Three reminders when a skill enters the session (the Skill tool, a prompt opening with /<skill>, a read of a
// SKILL.md); Stop and SubagentStop block the end of a turn that loaded a skill without the line. Lessons from PrintWork
// (docs/operations/hooks.md#HK9): the isMeta user record after a Skill call is not a new turn; a command that only names a
// SKILL.md path (diff, grep) loads nothing, only a command printing an existing file does; a blocked subagent sends its
// whole report again.
import { existsSync } from 'node:fs';
import { basename, dirname, isAbsolute, resolve } from 'node:path';
import { SHELL_TOOLS } from '../pre-tool-guard.mjs';
import { message } from './rules.mjs';
import { textOf } from './transcript.mjs';

export const MESSAGES = {
  remind: 'Reminder HK9 skill: a skill entered the session',
  missing: 'Blocked HK9 skill: this turn loaded a skill and the answer has no Skill: line for it',
  subagent: 'Blocked HK9 skill: this report loaded a skill and has no Skill: line for it',
};

const SKILL_FILE = /(^|[\\/])SKILL\.md$/i;
const PRINT = new Set(['cat', 'type', 'get-content', 'gc', 'head', 'tail', 'less', 'more', 'bat']);
const nameOf = (skill) => String(skill ?? '').split(':').pop().trim();
const skillDirName = (file) => basename(dirname(String(file)));

// Skill files a shell command prints: a printing command whose argument is an existing SKILL.md.
export function printedSkills(command, cwd) {
  const found = [];
  for (const part of String(command ?? '').split(/[\n;|&]+/)) {
    const words = part.trim().split(/\s+/).map((w) => w.replace(/^['"]|['"]$/g, ''));
    if (!PRINT.has(basename(words[0] ?? '').toLowerCase())) continue;
    for (const word of words.slice(1)) {
      if (!SKILL_FILE.test(word)) continue;
      const file = isAbsolute(word) || !cwd ? word : resolve(cwd, word);
      if (existsSync(file)) found.push(skillDirName(file));
    }
  }
  return found;
}

// The skills one tool call loads.
export function skillsOfCall(tool, input, cwd) {
  if (tool === 'Skill') return [nameOf(input?.skill ?? input?.command)].filter(Boolean);
  if (tool === 'Read' && SKILL_FILE.test(String(input?.file_path ?? ''))) {
    const file = String(input.file_path);
    return existsSync(isAbsolute(file) || !cwd ? file : resolve(cwd, file)) ? [skillDirName(file)] : [];
  }
  if (SHELL_TOOLS.test(tool)) return printedSkills(input?.command, cwd);
  return [];
}

const remind = (names) => message('HK9', `${MESSAGES.remind}: ${names.join(', ')}`, `End the answer of this turn with a line "Skill: ${names.join(', ')}"`);

// PostToolUse: the reminder for one finished call, or null.
export function skillReminder({ tool, input, cwd = /** @type {string | undefined} */ (undefined) }) {
  const names = skillsOfCall(tool, input, cwd);
  return names.length ? remind(names) : null;
}

// UserPromptSubmit: a prompt opening with /<skill> (a built-in command such as /help is not a skill: the caller passes
// `isSkill`).
export function promptReminder(prompt, isSkill = /** @type {(name: string) => boolean} */ (() => true)) {
  const name = /^\s*\/([\w:.-]+)/.exec(String(prompt ?? ''))?.[1];
  return name && isSkill(nameOf(name)) ? remind([nameOf(name)]) : null;
}

const META_SKILL = /^Base directory for this skill:\s*(.+)$/m;
const isPrompt = (r) => r?.type === 'user' && !r.isMeta && !(Array.isArray(r.message?.content) && r.message.content.some((b) => b?.type === 'tool_result'));

// The records of the last turn: everything after the last prompt (an owner message or a notification). The isMeta
// records a Skill call adds are inside the turn.
export function lastTurn(records) {
  let start = records.length - 1;
  while (start >= 0 && !isPrompt(records[start])) start--;
  return records.slice(start + 1);
}

// Skills the turn loaded, and whether its answer names each in a Skill: line.
export function turnSkills(turn, cwd) {
  const loaded = new Set();
  let answer = '';
  for (const record of turn) {
    if (record?.type === 'assistant') {
      for (const block of Array.isArray(record.message?.content) ? record.message.content : []) {
        if (block?.type === 'text') answer += `${block.text}\n`;
        if (block?.type === 'tool_use') skillsOfCall(block.name, block.input, cwd).forEach((n) => loaded.add(n));
      }
    } else if (record?.type === 'user' && record.isMeta) {
      const dir = META_SKILL.exec(textOf(record))?.[1];
      if (dir) loaded.add(basename(dir.trim().replace(/[\\/]+$/, '')));
    }
  }
  // Each comma-separated item of a Skill: or Skills: line names one skill: its first word without backticks, asterisks or a
  // plugin prefix. Only spaces and tabs before the label, so the pattern cannot run across lines.
  const declared = new Set([...answer.matchAll(/^[ \t>*_-]*Skills?:[*_]*[ \t]*(.+)$/gim)]
    .flatMap((m) => m[1].split(',').map((item) => nameOf(item.replace(/[`*_]/g, '').trim().split(/\s/)[0]).toLowerCase())));
  const missing = [...loaded].filter((n) => !declared.has(n.toLowerCase()));
  return { loaded: [...loaded], missing };
}

// Stop and SubagentStop: the block reason, or null.
export function stopBlock(records, { subagent = false, cwd = /** @type {string | undefined} */ (undefined) } = {}) {
  const { missing } = turnSkills(lastTurn(records), cwd);
  if (!missing.length) return null;
  const line = `Skill: ${missing.join(', ')}`;
  return subagent
    ? message('HK9', `${MESSAGES.subagent}: ${missing.join(', ')}`, `Send your whole report again, unchanged, with the line "${line}"; the caller sees only the resent report`)
    : message('HK9', `${MESSAGES.missing}: ${missing.join(', ')}`, `Add the line "${line}" to the answer`);
}
