#!/usr/bin/env node
// PostToolUse and PostToolUseFailure (.claude/settings.json): appends lookup evidence for HK5 and HK10 (evidence.mjs)
// and reminds about the `Skill:` line when a skill enters the session through the Skill tool or a read of a SKILL.md
// (HK9). Never blocks; a failure only drops the record or the reminder.
import { appendFileSync, mkdirSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { evidenceFile, normalizeTool, stateDir } from '../pre-tool-guard.mjs';
import { evidenceLine } from './evidence.mjs';
import { skillReminder } from './skill-line.mjs';

export function postToolOutput(payload) {
  try {
    const line = evidenceLine(payload);
    if (line) {
      mkdirSync(stateDir(payload), { recursive: true });
      appendFileSync(evidenceFile(payload), `${JSON.stringify(line)}\n`);
    }
  } catch { /* the record is best effort; HK5 then asks for the lookup again */ }
  if (payload?.hook_event_name === 'PostToolUseFailure') return null;
  const note = skillReminder({ tool: normalizeTool(payload?.tool_name), input: payload?.tool_input ?? {}, cwd: payload?.cwd });
  return note ? { hookSpecificOutput: { hookEventName: 'PostToolUse', additionalContext: note } } : null;
}

async function main() {
  let raw = '';
  for await (const chunk of process.stdin) raw += chunk;
  try {
    const out = postToolOutput(JSON.parse(raw || 'null'));
    if (out) process.stdout.write(JSON.stringify(out));
  } catch { /* never in the way of a finished call */ }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
