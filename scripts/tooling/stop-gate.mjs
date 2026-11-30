#!/usr/bin/env node
// Stop gate (docs/operations/TOOLING.md "Hook phiên", owner 2026-11-30 Mức 4): checks the agent's last message before a
// turn ends: no emoji, no raw log over 45 lines, no report over 3200 characters, and a reminder when the session edited
// site or CMS source without calling an independent reviewer. Reminders only warn for now (owner 2026-11-30: nhắc
// trước, chặn sau 1 tuần): the owner sees them, and each one is logged to .tmp/hooks/reminders.log so the switch to
// blocking (ops#9 PR3f) is judged on real counts. Never blocks while Claude Code is already continuing from a stop hook.
import { pathToFileURL } from 'node:url';
import { EMOJI } from '../docs/agents-rules.mjs';

export const LIMITS = { logLines: 45, reportChars: 3200 };

// Fenced blocks as { start, end } line ranges (CommonMark: a fence closes only on the same character, at least as long);
// an unclosed fence runs to the end of the message.
export function fences(text) {
  const blocks = [];
  let open = null;
  const lines = text.split(/\r?\n/);
  lines.forEach((line, i) => {
    const m = line.match(/^\s{0,3}(`{3,}|~{3,})/);
    if (!m) return;
    if (!open) open = { start: i, char: m[1][0], size: m[1].length };
    else if (m[1][0] === open.char && m[1].length >= open.size && !line.slice(line.indexOf(m[1]) + m[1].length).trim()) {
      blocks.push({ start: open.start, end: i });
      open = null;
    }
  });
  if (open) blocks.push({ start: open.start, end: lines.length });
  return blocks;
}

export const longestFence = (text) => Math.max(0, ...fences(text).map((b) => b.end - b.start - 1));

// The message without its fenced blocks: quoted tool output (test runners print check marks) is not the agent's prose.
const prose = (text) => {
  const lines = text.split(/\r?\n/);
  for (const { start, end } of fences(text)) lines.fill('', start, end + 1);
  return lines.join('\n');
};

// Reminders for the last assistant message and the session record written by pre-tool-guard.mjs. `warnedEdits` is the
// edit count already reminded about, so one batch of unreviewed edits is reminded once, not on every later turn.
export function stopNotes(message, session = {}, warnedEdits = 0) {
  const notes = [];
  const text = String(message ?? '');
  if (EMOJI.test(prose(text))) notes.push('the reply has emoji; AGENTS.md bans emoji everywhere, chat included');
  const fence = longestFence(text);
  if (fence > LIMITS.logLines) notes.push(`a raw block of ${fence} lines; quote at most ${LIMITS.logLines} lines unless the owner asked for the raw log`);
  if (text.length > LIMITS.reportChars) notes.push(`the reply is ${text.length} characters; keep a report under ${LIMITS.reportChars} (AGENTS.md "Viết và phản hồi")`);
  const edits = session.sourceEdits ?? 0;
  if (edits > (session.reviewedEdits ?? 0) && edits > warnedEdits) {
    notes.push('the session edited site or CMS source after its last independent review, or has none (agent-rule-verification-roles.md)');
  }
  return notes;
}

// Advisor check at the end of a turn (agent-rule-model-routing.md "Advisor", ops#22). `stop` is the gate's own record:
// advisor calls already reported, and per thread (main or a subagent id) the last zone edit already reminded about.
export async function advisorStop(payload, stop, readFile) {
  const { advisorAudit, advisorNotes, transcriptOf } = await import('./advisor-audit.mjs');
  const { EDIT_TOOLS } = await import('./pre-tool-guard.mjs');
  const transcript = transcriptOf(payload);
  if (!transcript) return { notes: [], state: {} };
  const audit = advisorAudit(readFile(transcript, 'utf8'), EDIT_TOOLS);
  const thread = payload.agent_id ?? 'main';
  const edits = stop.advisorEditWarned && typeof stop.advisorEditWarned === 'object' ? stop.advisorEditWarned : {};
  const notes = advisorNotes(audit, { phase: 'stop', warned: stop.advisorWarned ?? [], editWarned: edits[thread] ?? null });
  const warned = [...new Set([...(stop.advisorWarned ?? []), ...audit.calls.map((c) => c.id)])];
  return { notes, state: { advisorWarned: warned, advisorEditWarned: { ...edits, [thread]: audit.zoneEdits.at(-1)?.at ?? null } } };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let raw = '';
  for await (const chunk of process.stdin) raw += chunk;
  let payload = null;
  try { payload = JSON.parse(raw || 'null'); } catch { /* unreadable payload: allow */ }
  if (payload && !payload.stop_hook_active) {
    try {
      const { readFileSync, writeFileSync, appendFileSync, mkdirSync, renameSync } = await import('node:fs');
      const { join } = await import('node:path');
      const root = process.env.CLAUDE_PROJECT_DIR || payload.cwd || process.cwd();
      const dir = join(root, '.tmp', 'hooks');
      const id = String(payload.session_id || 'unknown').replace(/[^\w-]/g, '');
      const read = (name) => { try { return JSON.parse(readFileSync(join(dir, name), 'utf8')) ?? {}; } catch { return {}; } };
      const session = read(`${id}.json`);
      // The Stop gate keeps its own file so it never races the pre-tool guard writing the session record.
      const stop = read(`${id}.stop.json`);
      // A subagent's last message is a report for its parent, not a reply to the owner: it only gets the advisor check.
      const subagent = payload.hook_event_name === 'SubagentStop';
      const notes = subagent ? [] : stopNotes(payload.last_assistant_message, session, stop.warnedEdits ?? 0);
      // An unreadable transcript only drops the advisor check, never the other reminders.
      const advisor = await advisorStop(payload, stop, readFileSync).catch(() => ({ notes: [], state: {} }));
      notes.push(...advisor.notes);
      if (notes.length) {
        mkdirSync(dir, { recursive: true });
        // Only the main thread's Stop shows the review reminder, so only it moves that counter on.
        const warnedEdits = subagent ? stop.warnedEdits ?? 0 : Math.max(stop.warnedEdits ?? 0, session.sourceEdits ?? 0);
        // Sibling file then rename: parallel subagents ending at once never read a half-written record.
        const file = join(dir, `${id}.stop.json`);
        writeFileSync(`${file}.${process.pid}`, JSON.stringify({ ...stop, ...advisor.state, warnedEdits }));
        renameSync(`${file}.${process.pid}`, file);
        appendFileSync(join(dir, 'reminders.log'), notes.map((n) => `${new Date().toISOString()}\t${id}\tstop\t${n}\n`).join(''));
        process.stdout.write(JSON.stringify({ systemMessage: `Stop gate (reminder only, not blocking yet): ${notes.join("; ")}.` }));
      }
    } catch { /* a gate failure never stops the turn from ending */ }
  }
}
