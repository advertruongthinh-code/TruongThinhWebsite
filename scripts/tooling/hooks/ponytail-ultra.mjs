#!/usr/bin/env node
// HK16 (owner 2026-12-13, "trong project này luôn bật ponytail ultra"): every session and every subagent starts with the
// ponytail ruleset at level ultra, put in context by this hook, not by the model choosing the skill. Upstream turns the
// mode on through its own lifecycle hooks, which this repository does not run (scripts/tooling/README.md "Không cài"), so this is the
// project's copy of that step: the pinned SKILL.md that setup.mjs installs, cut to ultra the way upstream does
// (filterSkillBodyForMode in dietrichgebert/ponytail hooks/ponytail-instructions.js). No mode tracker: always ultra.
// Events: SessionStart (startup|resume|clear|compact) and SubagentStart in Claude Code; SessionStart in Codex, which
// reads the same output. The hook never blocks: a missing SKILL.md gives the short fallback, any error prints nothing.
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const MODE = 'ultra';
export const MESSAGES = { active: 'PONYTAIL MODE ACTIVE — level:' };
export const HEADER = `${MESSAGES.active} ${MODE}`;
const MODES = ['lite', 'full', 'ultra'];
// The skill as setup.mjs installs it in the clone this script sits in (Claude Code, then Antigravity and Codex), then in
// the user-scope plugin of a cloud thread (setup.mjs --cloud).
const SKILL_FILES = [
  ...['.claude/skills/ponytail/SKILL.md', '.agents/skills/ponytail/SKILL.md'].map((path) => fileURLToPath(new URL(`../../../${path}`, import.meta.url))),
  join(process.env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude'), 'skills', 'truongthinh-website', 'skills', 'ponytail', 'SKILL.md'),
];

// The skill body for one level: frontmatter dropped, and of the lines keyed by a level name (a `| **lite** |` table row,
// a `- lite: "..."` worked example) only the ones of that level kept. Every other line stays verbatim.
export function filterForMode(text, mode = MODE) {
  const keyed = (label) => {
    const name = label.trim().toLowerCase();
    return MODES.includes(name) ? name : null;
  };
  return String(text ?? '').replace(/^\uFEFF?---[\s\S]*?---\s*/, '').split(/\r?\n/).filter((line) => {
    const row = line.match(/^\|\s*\*\*(.+?)\*\*\s*\|/);
    if (row && keyed(row[1])) return keyed(row[1]) === mode;
    const example = line.match(/^-\s*([^:]+):\s*"/);
    if (example && keyed(example[1])) return keyed(example[1]) === mode;
    return true;
  }).join('\n').trim();
}

// Used only when no SKILL.md can be read: the core of the ruleset, so a fresh clone before setup.mjs still gets ultra.
export const FALLBACK = [
  'You are a lazy senior developer. The best code is the code never written. You solve the whole problem with the least new code.',
  'Before building, question the request: push back on any part the need does not justify.',
  'Take the first option that fully works: skip what nobody asked for, reuse what the codebase has, then the standard library, then an installed dependency, then the minimum new code.',
  'Never cut: validation at trust boundaries, error handling that prevents data loss, security, accessibility, anything the user asked for.',
  'End your reply with one or two lines: what you skipped or did not check, and any risk the user must know.',
].join('\n');

export function instructions(files = SKILL_FILES) {
  for (const file of files) {
    try {
      const body = filterForMode(readFileSync(file, 'utf8'));
      if (body) return `${HEADER}\n\n${body}`;
    } catch { /* the next copy, then the fallback */ }
  }
  return `${HEADER}\n\n${FALLBACK}`;
}

// The hook output for one payload, or null for an event this hook does not serve.
export function output(payload, files) {
  const event = payload?.hook_event_name;
  if (event !== 'SessionStart' && event !== 'SubagentStart') return null;
  return { hookSpecificOutput: { hookEventName: event, additionalContext: instructions(files) } };
}

async function main() {
  let raw = '';
  for await (const chunk of process.stdin) raw += chunk;
  const out = output(JSON.parse(raw || 'null'));
  if (out) process.stdout.write(JSON.stringify(out));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(() => {}).finally(() => process.exit(0));
}
