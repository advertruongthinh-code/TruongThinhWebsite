#!/usr/bin/env node
// HK12 (owner 2026-12-12): every skill load shows a line to the owner, written by this hook and not by the model.
// The line is hook `systemMessage`, which Claude Code shows to the user and does not send to the model.
// Events (docs/operations/hooks.md HK12):
// - PostToolUse matcher Skill: the session called the Skill tool. Inside a subagent the line lands in the subagent's
//   own transcript only (trial 2026-12-12), so the parent gets its own line from the Agent case below.
// - PostToolUse matcher Agent|Task: a subagent finished; one line in the parent for the skills it preloaded through
//   its frontmatter `skills:` (no tool call) and the skills it called, read from its transcript.
// - UserPromptExpansion: the owner typed /skill.
// The hook never blocks: bad input, an unknown event or any error prints nothing and exits 0. Node built-ins only.
import { readdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';

export const MESSAGES = { loaded: 'Skill vừa nạp:' };

const clean = (v) => (typeof v === 'string' ? v.trim().replace(/^\//, '') : '');
const unique = (list) => [...new Set(list.map(clean).filter(Boolean))];

// The names listed by a `skills:` frontmatter field: inline `[a, b]`, a comma list, or a YAML block list.
export function frontmatterSkills(text) {
  const head = String(text ?? '').replace(/^﻿/, '').match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!head) return [];
  const lines = head[1].split(/\r?\n/);
  const i = lines.findIndex((l) => /^skills\s*:/.test(l));
  if (i < 0) return [];
  const inline = lines[i].replace(/^skills\s*:\s*/, '').trim();
  let items = inline.replace(/^\[|\]$/g, '').split(',');
  if (!inline) {
    items = [];
    for (const line of lines.slice(i + 1)) {
      const item = line.match(/^\s*-\s+(.+)$/);
      if (!item) break;
      items.push(item[1]);
    }
  }
  return items.map((s) => s.trim().replace(/^['"]|['"]$/g, '')).filter(Boolean);
}

// The skills preloaded by the agent definition whose frontmatter `name` is agentType, project agents first.
export function preloadedSkills(agentType, dirs) {
  for (const dir of dirs) {
    let files = [];
    try { files = readdirSync(dir).filter((f) => f.endsWith('.md')); } catch { continue; }
    for (const file of files) {
      let text = '';
      try { text = readFileSync(join(dir, file), 'utf8'); } catch { continue; }
      const name = text.match(/^---\r?\n[\s\S]*?^name\s*:\s*['"]?([^'"\r\n]+?)['"]?\s*$/m)?.[1];
      if (name === agentType) return frontmatterSkills(text);
    }
  }
  return [];
}

// The Skill tool calls in a subagent transcript: <session transcript without .jsonl>/subagents/agent-<id>.jsonl.
export function calledSkills(transcriptPath, agentId) {
  if (!transcriptPath || !/^[\w-]+$/.test(String(agentId ?? ''))) return [];
  const file = join(dirname(transcriptPath), basename(transcriptPath, '.jsonl'), 'subagents', `agent-${agentId}.jsonl`);
  let text = '';
  try { text = readFileSync(file, 'utf8'); } catch { return []; }
  const names = [];
  for (const line of text.split('\n')) {
    if (!line.includes('"Skill"')) continue;
    try {
      for (const part of JSON.parse(line)?.message?.content ?? []) {
        if (part?.type === 'tool_use' && part.name === 'Skill') names.push(part.input?.skill);
      }
    } catch { /* a torn line is skipped */ }
  }
  return names;
}

const agentDirs = (payload) => {
  const root = process.env.CLAUDE_PROJECT_DIR || payload?.cwd;
  return [root && join(root, '.claude', 'agents'), join(homedir(), '.claude', 'agents')].filter(Boolean);
};

// The line for one hook payload, or null when nothing loaded a skill.
export function announcement(payload, { dirs = agentDirs(payload) } = {}) {
  const event = payload?.hook_event_name;
  const tool = payload?.tool_name;
  let names = [];
  let who = clean(payload?.agent_type);
  if (event === 'PostToolUse' && tool === 'Skill') names = [payload?.tool_input?.skill];
  else if (event === 'PostToolUse' && (tool === 'Agent' || tool === 'Task')) {
    const result = payload?.tool_response ?? {};
    who = clean(result.agentType) || clean(payload?.tool_input?.subagent_type) || 'general-purpose';
    names = [...preloadedSkills(who, dirs), ...calledSkills(payload?.transcript_path, result.agentId)];
  } else if (event === 'UserPromptExpansion' && (payload?.expansion_type ?? 'slash_command') === 'slash_command') {
    names = [payload?.command_name];
  }
  names = unique(names);
  if (!names.length) return null;
  return `${MESSAGES.loaded} ${names.join(', ')}${who ? ` (subagent ${who})` : ''}`;
}

async function main() {
  let raw = '';
  for await (const chunk of process.stdin) raw += chunk;
  const line = announcement(JSON.parse(raw || 'null'));
  if (line) process.stdout.write(JSON.stringify({ systemMessage: line }));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(() => {}).finally(() => process.exit(0));
}
