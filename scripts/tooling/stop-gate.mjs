#!/usr/bin/env node
// Stop and SubagentStop gate (docs/operations/hooks.md HK8, HK9).
// HK8 (design 9.2, N15, C8): at the end of a main-thread turn, the reply is checked for emoji, a report over 3200
// characters, and site or CMS source edited after the last independent review. The owner sees the reminder
// (systemMessage); the agent gets it at its next turn (hooks/prompt.mjs reads .tmp/hooks/<session>.flag.json). Never
// blocks.
// HK9 (owner 2026-12-06 "Chặn cuối lượt"): a turn, or a subagent report, that loaded a skill without a `Skill: <name>`
// line is blocked once; a second stop in a row (stop_hook_active) passes. A failure of HK9 passes with a warning.
// Every reminder is logged to .tmp/hooks/reminders.log.
import { pathToFileURL } from 'node:url';
import { EMOJI } from '../docs/agents-rules.mjs';
import { hookMessage, logLine, sessionId, stateDir } from './pre-tool-guard.mjs';

export const LIMITS = { reportChars: 3200 };
export const MESSAGES = {
  emoji: 'Reminder HK8 reply: the reply has emoji',
  long: 'Reminder HK8 reply: the reply is longer than a report should be',
  review: 'Reminder HK8 review: the session edited site or CMS source after its last independent review, or has none',
  hk9Error: 'Reminder HK9 skill: the Skill: line check failed and let the turn end',
};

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
  if (EMOJI.test(prose(text))) notes.push(hookMessage('HK8', MESSAGES.emoji, 'AGENTS.md bans emoji everywhere, chat included'));
  if (text.length > LIMITS.reportChars) {
    notes.push(hookMessage('HK8', `${MESSAGES.long} (${text.length} characters, limit ${LIMITS.reportChars})`, 'Keep a report short (AGENTS.md "Viết và phản hồi")'));
  }
  const edits = session.sourceEdits ?? 0;
  if (edits > (session.reviewedEdits ?? 0) && edits > warnedEdits) {
    notes.push(hookMessage('HK8', MESSAGES.review, 'Call a reviewer role (agent-rule-verification-roles.md) before the PR'));
  }
  return notes;
}

async function main() {
  let raw = '';
  for await (const chunk of process.stdin) raw += chunk;
  let payload = null;
  try { payload = JSON.parse(raw || 'null'); } catch { return; }
  if (!payload || payload.stop_hook_active) return;
  const subagent = payload.hook_event_name === 'SubagentStop';
  const out = {};
  const messages = [];
  try {
    const { readFileSync, writeFileSync, mkdirSync } = await import('node:fs');
    const { join } = await import('node:path');
    const dir = stateDir(payload);
    const id = sessionId(payload);
    const log = (kind, lines) => lines.forEach((n) => logLine(payload, 'reminders.log', `${kind}\t${n}`));
    if (!subagent) {
      const read = (name) => { try { return JSON.parse(readFileSync(join(dir, name), 'utf8')) ?? {}; } catch { return {}; } };
      const session = read(`${id}.json`);
      // The Stop gate keeps its own file so it never races the pre-tool guard writing the session record.
      const stop = read(`${id}.stop.json`);
      const notes = stopNotes(payload.last_assistant_message, session, stop.warnedEdits ?? 0);
      if (notes.length) {
        mkdirSync(dir, { recursive: true });
        writeFileSync(join(dir, `${id}.stop.json`), JSON.stringify({ warnedEdits: session.sourceEdits ?? 0 }));
        // HK8: the agent reads these at its next turn (hooks/prompt.mjs).
        writeFileSync(join(dir, `${id}.flag.json`), JSON.stringify({ notes }));
        log('stop', notes);
        messages.push(...notes);
      }
    }
    try {
      const [{ readTail }, { stopBlock }] = await Promise.all([import('./hooks/transcript.mjs'), import('./hooks/skill-line.mjs')]);
      const transcript = subagent ? payload.agent_transcript_path : payload.transcript_path;
      // The nested pre-push review must keep its verdict as the last answer (HK7), so HK9 leaves it alone.
      if (transcript && process.env.TT_NESTED_REVIEW !== '1') {
        const reason = stopBlock(readTail(transcript, 2 * 1024 * 1024).records, { subagent, cwd: payload.cwd });
        if (reason) {
          out.decision = 'block';
          out.reason = reason;
          log('skill-line', [reason]);
        }
      }
    } catch (error) {
      const warning = hookMessage('HK9', MESSAGES.hk9Error, String(error?.message ?? error).split('\n')[0]);
      log('hook-error', [warning]);
      messages.push(warning);
    }
  } catch { /* a gate failure never stops the turn from ending */ }
  if (messages.length) out.systemMessage = `Stop gate (reminder only): ${messages.join(' ')}`;
  if (Object.keys(out).length) process.stdout.write(JSON.stringify(out));
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
