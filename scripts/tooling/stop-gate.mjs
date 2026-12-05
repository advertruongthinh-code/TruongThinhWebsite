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

// Tools used in the current turn, from a Claude Code transcript (JSONL entries): every tool_use after the last real
// user message (string or text content; tool results and meta reminders are not a new turn). A skill counts by its
// name, a subagent by its type, an MCP tool by its server. ToolSearch and the desktop app's own mcp__ccd_* tools are
// plumbing, not work, and are left out (owner 2026-12-01, ops#33 D).
export function turnTools(entries) {
  const isPrompt = (e) => e?.type === 'user' && !e.isMeta
    && (typeof e.message?.content === 'string' || e.message?.content?.some?.((b) => b.type === 'text'));
  const start = entries.findLastIndex(isPrompt) + 1;
  const names = new Set();
  for (const e of entries.slice(start)) {
    if (e?.type !== 'assistant' || !Array.isArray(e.message?.content)) continue;
    for (const b of e.message.content) {
      if (b.type !== 'tool_use') continue;
      const name = String(b.name);
      if (name === 'ToolSearch' || name.startsWith('mcp__ccd_')) continue;
      if (name === 'Skill') names.add(String(b.input?.skill ?? 'Skill'));
      else if (name === 'Agent' || name === 'Task') names.add(String(b.input?.subagent_type || 'general-purpose'));
      else names.add(name.startsWith('mcp__') ? name.split('__')[1] : name);
    }
  }
  return [...names].sort();
}

const lastText = (entries) => {
  const e = entries.findLast((x) => x?.type === 'assistant' && x.message?.content?.some?.((b) => b.type === 'text'));
  return e ? e.message.content.filter((b) => b.type === 'text').map((b) => b.text).join('\n') : '';
};

// Reminder when the reply does not name every tool of the turn in a "Dùng:" line, or null.
export function toolsNote(names, message) {
  if (!names.length) return null;
  const line = String(message ?? '').split(/\r?\n/).find((l) => /^[\s*_>-]*Dùng\s*:/i.test(l));
  if (!line) return `the reply has no "Dùng:" line; name every skill, MCP, subagent and tool of this turn: ${names.join(', ')}`;
  const lower = line.toLowerCase();
  const missing = names.filter((n) => !lower.includes(n.toLowerCase()));
  return missing.length ? `the "Dùng:" line misses ${missing.join(', ')}` : null;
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
      // SubagentStop checks only the tool line: the subagent's reply goes to the main thread, not to the owner, and
      // the session record and Git rules belong to the main thread.
      const subagent = payload.hook_event_name === 'SubagentStop';
      let entries = [];
      try {
        entries = readFileSync(subagent ? payload.agent_transcript_path : payload.transcript_path, 'utf8')
          .split(/\r?\n/).flatMap((line) => { try { return [JSON.parse(line)]; } catch { return []; } });
      } catch { /* no transcript: the tool rule is skipped */ }
      const message = payload.last_assistant_message ?? lastText(entries);
      const notes = [];
      let filesKey = '';
      if (!subagent) {
        notes.push(...stopNotes(message, session, stop.warnedEdits ?? 0).map((n) => ['stop', n]));
        // A Git failure (not a repository, timeout) only drops the Git rule.
        const cwd = payload.cwd || root;
        const files = await changedSource(cwd).catch(() => []);
        filesKey = files.join('\n');
        if (filesKey && filesKey !== stop.warnedFiles) {
          const { existsSync } = await import('node:fs');
          notes.push(...lookupNotes(files, session, (d) => existsSync(join(cwd, d))).map((n) => ['stop-lookup', n]));
        }
      }
      const tools = toolsNote(turnTools(entries), message);
      if (tools) notes.push(['stop-tools', tools]);
      if (notes.length) {
        mkdirSync(dir, { recursive: true });
        if (!subagent) writeFileSync(join(dir, `${id}.stop.json`), JSON.stringify({ warnedEdits: session.sourceEdits ?? 0, warnedFiles: filesKey || stop.warnedFiles }));
        appendFileSync(join(dir, 'reminders.log'), notes.map(([kind, n]) => `${new Date().toISOString()}\t${id}\t${kind}\t${n}\n`).join(''));
        process.stdout.write(JSON.stringify({ systemMessage: `Stop gate (reminder only, not blocking yet): ${notes.map(([, n]) => n).join("; ")}.` }));
      }
    } catch { /* a gate failure never stops the turn from ending */ }
  }
}
