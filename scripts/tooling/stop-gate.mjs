#!/usr/bin/env node
// Stop gate (docs/operations/TOOLING.md "Hook phiên", owner 2026-11-30 Mức 4): checks the agent's last message before a
// turn ends: no emoji, no raw log over 45 lines, no report over 3200 characters, and a reminder when the session edited
// site or CMS source without calling an independent reviewer. Reminders only warn for now (owner 2026-11-30: nhắc
// trước, chặn sau 1 tuần): the owner sees them, and each one is logged to .tmp/hooks/reminders.log so the switch to
// blocking (ops#9 PR3f) is judged on real counts. Never blocks while Claude Code is already continuing from a stop hook.
import { pathToFileURL } from 'node:url';
import { EMOJI } from '../docs/agents-rules.mjs';

export const LIMITS = { logLines: 45, reportChars: 3200 };

// Longest fenced block in lines; an unclosed fence counts to the end of the message.
export function longestFence(text) {
  let longest = 0;
  let open = -1;
  const lines = text.split(/\r?\n/);
  lines.forEach((line, i) => {
    if (!/^\s*(```|~~~)/.test(line)) return;
    if (open < 0) open = i;
    else { longest = Math.max(longest, i - open - 1); open = -1; }
  });
  if (open >= 0) longest = Math.max(longest, lines.length - open - 1);
  return longest;
}

// Reminders for the last assistant message and the session record written by pre-tool-guard.mjs.
export function stopNotes(message, session = {}) {
  const notes = [];
  const text = String(message ?? '');
  if (EMOJI.test(text)) notes.push('the reply has emoji; AGENTS.md bans emoji everywhere, chat included');
  const fence = longestFence(text);
  if (fence > LIMITS.logLines) notes.push(`a raw block of ${fence} lines; quote at most ${LIMITS.logLines} lines unless the owner asked for the raw log`);
  if (text.length > LIMITS.reportChars) notes.push(`the reply is ${text.length} characters; keep a report under ${LIMITS.reportChars} (AGENTS.md "Viết và phản hồi")`);
  if ((session.sourceEdits ?? 0) > 0 && !(session.reviews ?? []).length) {
    notes.push('the session edited site or CMS source and called no independent reviewer (agent-rule-verification-roles.md)');
  }
  return notes;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let raw = '';
  for await (const chunk of process.stdin) raw += chunk;
  let payload = null;
  try { payload = JSON.parse(raw || 'null'); } catch { /* unreadable payload: allow */ }
  if (payload && !payload.stop_hook_active) {
    try {
      const { readFileSync, appendFileSync, mkdirSync } = await import('node:fs');
      const { join } = await import('node:path');
      const root = process.env.CLAUDE_PROJECT_DIR || payload.cwd || process.cwd();
      const dir = join(root, '.tmp', 'hooks');
      const id = String(payload.session_id || 'unknown').replace(/[^\w-]/g, '');
      let session = {};
      try { session = JSON.parse(readFileSync(join(dir, `${id}.json`), 'utf8')) ?? {}; } catch { /* no record yet */ }
      const notes = stopNotes(payload.last_assistant_message, session);
      if (notes.length) {
        mkdirSync(dir, { recursive: true });
        appendFileSync(join(dir, 'reminders.log'), notes.map((n) => `${new Date().toISOString()}\t${id}\tstop\t${n}\n`).join(''));
        process.stdout.write(JSON.stringify({ systemMessage: `Stop gate (reminder only, not blocking yet): ${notes.join("; ")}.` }));
      }
    } catch { /* a gate failure never stops the turn from ending */ }
  }
}
