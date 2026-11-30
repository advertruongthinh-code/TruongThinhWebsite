#!/usr/bin/env node
// Stop gate (docs/operations/TOOLING.md "Hook phiên", owner 2026-11-30 Mức 4): checks the agent's last message before a
// turn ends: no emoji, no raw log over 45 lines, no report over 3200 characters, and a reminder when the session edited
// site or CMS source without calling an independent reviewer. Reminders only warn for now (owner 2026-11-30: nhắc
// trước, chặn sau 1 tuần): the owner sees them, and each one is logged to .tmp/hooks/reminders.log so the switch to
// blocking (ops#9 PR3f) is judged on real counts. Never blocks while Claude Code is already continuing from a stop hook.
import { pathToFileURL } from 'node:url';
import { EMOJI } from '../docs/agents-rules.mjs';
import { SOURCE } from './pre-tool-guard.mjs';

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

// Reminders for site or CMS source that Git shows as changed (ops#33): an edit by Python, sed or PowerShell never
// passes the pre-tool guard, so the edit tools alone cannot tell whether the session skipped the lookups or the review.
// `files` are repository-relative paths; `exists(dir)` exempts Graphify and Serena where they are not set up.
export function lookupNotes(files, session = {}, exists = () => true) {
  const source = files.filter((f) => SOURCE.test(f));
  if (!source.length) return [];
  const notes = [];
  const missing = [!session.graphify && exists('graphify-out') && 'Graphify', !session.serena && exists('.serena') && 'Serena'].filter(Boolean);
  const list = source.slice(0, 5).join(', ') + (source.length > 5 ? ` and ${source.length - 5} more` : '');
  if (missing.length) notes.push(`${list} changed but the session never queried ${missing.join(' or ')} (TOOLING.md "Hook phiên")`);
  if (!session.reviews?.length) notes.push(`${list} changed and the session has no independent review (agent-rule-verification-roles.md)`);
  return notes;
}

// Source files changed against the branch base (origin/main, else HEAD), committed or not, plus untracked ones.
// Runs in the session cwd: a worktree session keeps its record under CLAUDE_PROJECT_DIR but its changes in the worktree.
async function changedSource(cwd) {
  const { execFileSync } = await import('node:child_process');
  const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8', timeout: 3000, stdio: ['ignore', 'pipe', 'ignore'] });
  let base = 'HEAD';
  try { base = git('merge-base', 'HEAD', 'origin/main').trim(); } catch { /* no remote: compare with HEAD */ }
  let tracked = '';
  try { tracked = git('diff', '--name-only', base, '--', 'src'); } catch { /* no commit yet: only untracked files */ }
  const untracked = git('ls-files', '--others', '--exclude-standard', '--', 'src');
  return [...new Set(`${tracked}\n${untracked}`.split(/\r?\n/).filter(Boolean))].sort();
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let raw = '';
  for await (const chunk of process.stdin) raw += chunk;
  let payload = null;
  try { payload = JSON.parse(raw || 'null'); } catch { /* unreadable payload: allow */ }
  if (payload && !payload.stop_hook_active) {
    try {
      const { readFileSync, writeFileSync, appendFileSync, mkdirSync } = await import('node:fs');
      const { join } = await import('node:path');
      const root = process.env.CLAUDE_PROJECT_DIR || payload.cwd || process.cwd();
      const dir = join(root, '.tmp', 'hooks');
      const id = String(payload.session_id || 'unknown').replace(/[^\w-]/g, '');
      const read = (name) => { try { return JSON.parse(readFileSync(join(dir, name), 'utf8')) ?? {}; } catch { return {}; } };
      const session = read(`${id}.json`);
      // The Stop gate keeps its own file so it never races the pre-tool guard writing the session record.
      const stop = read(`${id}.stop.json`);
      const notes = stopNotes(payload.last_assistant_message, session, stop.warnedEdits ?? 0).map((n) => ['stop', n]);
      // A Git failure (not a repository, timeout) only drops the Git rule.
      const cwd = payload.cwd || root;
      const files = await changedSource(cwd).catch(() => []);
      const filesKey = files.join('\n');
      if (filesKey && filesKey !== stop.warnedFiles) {
        const { existsSync } = await import('node:fs');
        notes.push(...lookupNotes(files, session, (d) => existsSync(join(cwd, d))).map((n) => ['stop-lookup', n]));
      }
      if (notes.length) {
        mkdirSync(dir, { recursive: true });
        writeFileSync(join(dir, `${id}.stop.json`), JSON.stringify({ warnedEdits: session.sourceEdits ?? 0, warnedFiles: filesKey || stop.warnedFiles }));
        appendFileSync(join(dir, 'reminders.log'), notes.map(([kind, n]) => `${new Date().toISOString()}\t${id}\t${kind}\t${n}\n`).join(''));
        process.stdout.write(JSON.stringify({ systemMessage: `Stop gate (reminder only, not blocking yet): ${notes.map(([, n]) => n).join("; ")}.` }));
      }
    } catch { /* a gate failure never stops the turn from ending */ }
  }
}
