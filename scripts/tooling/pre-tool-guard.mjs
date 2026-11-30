#!/usr/bin/env node
// Agent pre-tool guard (AGENTS.md SSoT, owner 2026-11-21): blocks reading secret files and history-destroying Git
// commands before the agent runs them. Best effort only: a script that opens a secret by itself is not seen here;
// the qa:docs secret checks are the gate. Reads the hook payload on stdin and answers in the caller's format:
// Claude Code (tool_name/tool_input: exit 2 with the reason on stderr) or Antigravity (toolCall.args: JSON decision).
import { pathToFileURL } from 'node:url';

// Secret file names; scripts/docs/agents-rules.mjs reuses this for the tracked-file check.
export const SECRET_FILE = /(^|[\\/])(\.env(?!\.example$)[^\\/]*|\.dev\.vars[^\\/]*|id_(rsa|ed25519|ecdsa)[^\\/]*|cf-token-admin|[^\\/]+\.(keytab|pem|key|p12|pfx|sqlite3?|db))$/i;
const SECRET_WORD = /(^|[\s"'=:\\/(])(\.env(?!\.example\b)(\.[\w-]+)*|\.dev\.vars(\.[\w-]+)*|[\w.-]*\.(keytab|pem|p12|pfx)|id_(rsa|ed25519|ecdsa)\w*|cf-token-admin)(?=$|[\s"';,|&)<>])/i;
const COMMAND_RULES = [
  [/\bgit\s+push\b[^\n]*\s(--force(-with-lease)?|-f)(\s|=|$)/, 'force-push rewrites pushed history'],
  [/\bgit\s+reset\s+--hard\b/, 'git reset --hard discards work'],
  [/\s--no-verify\b/, '--no-verify skips the Git hooks'],
  [SECRET_WORD, 'the command names a secret file (.env, .dev.vars, keytab, private key, bootstrap token)'],
];

export function verdict(payload) {
  const input = payload?.tool_input ?? payload?.toolCall?.args ?? {};
  // Codex exec_command sends `cmd` as an argv array or a string.
  const cmd = Array.isArray(input.cmd) ? input.cmd.join(' ') : input.cmd;
  const command = String(input.command || input.CommandLine || cmd || '');
  const paths = [input.file_path, input.path, input.notebook_path, input.relative_path].filter(Boolean).map(String);
  const hit = COMMAND_RULES.find(([re]) => re.test(command));
  if (hit) return `Blocked: ${hit[1]}. Ask the owner if this is really needed.`;
  if (paths.some((p) => SECRET_FILE.test(p))) return 'Blocked: secret files are never read by agents. Ask the owner if this is really needed.';
  return null;
}

// Session markers (docs/operations/TOOLING.md "Hook phiên", owner 2026-11-30 Mức 4): the guard notes when a session
// queried Graphify and Serena or asked an independent reviewer, in .tmp/hooks/<session>.json. An edit of site or CMS
// source before both lookups gets a reminder. Reminders only warn for now (owner 2026-11-30: nhắc trước, chặn sau 1
// tuần); every reminder is logged to .tmp/hooks/reminders.log so the switch to blocking can be judged on real counts.
const SOURCE = /^src\/.+\.(m?js|cjs|ts|tsx|css|html)$/i;
export const EDIT_TOOLS = /^(Edit|Write|MultiEdit|NotebookEdit|mcp__serena__(replace_symbol_body|insert_after_symbol|insert_before_symbol|rename_symbol|safe_delete_symbol|replace_content|replace_in_files))$/;
export const REVIEW_ROLES = /code-reviewer|test-engineer|security-auditor|web-performance-auditor|ponytail-review/;
// Tools that change the session record; every other tool (Read, Grep, Bash...) skips the file entirely.
export const RECORDED = (tool) => EDIT_TOOLS.test(tool) || tool === 'Agent' || /^mcp__(graphify|serena)__/.test(tool);

// Repository-relative path with forward slashes, or null when the file is outside the repository. A relative path is
// resolved against `cwd` (the hook payload's working directory) first.
export function repoPath(file, root, cwd = root) {
  if (!file) return null;
  const norm = (p) => String(p).replace(/\\/g, '/').replace(/\/$/, '');
  let f = norm(file);
  if (!/^([a-z]:)?\//i.test(f)) f = `${norm(cwd)}/${f.replace(/^\.\//, '')}`;
  const r = norm(root);
  return f.toLowerCase().startsWith(`${r.toLowerCase()}/`) ? f.slice(r.length + 1) : null;
}

// Updates the session record and returns a reminder for the agent, or null. `state` is the parsed record;
// `exists(dir)` tells whether a repository directory exists (Graphify and Serena are exempt where they are not set up).
export function sessionNote(payload, state, { root, cwd = root, exists, head }) {
  const tool = String(payload?.tool_name ?? '');
  const input = payload?.tool_input ?? {};
  if (tool.startsWith('mcp__graphify__')) state.graphify = true;
  else if (tool.startsWith('mcp__serena__') && !EDIT_TOOLS.test(tool)) state.serena = true;
  else if (tool === 'Agent' && REVIEW_ROLES.test(String(input.subagent_type ?? ''))) {
    state.reviews = [...new Set([...(state.reviews ?? []), head()])];
    // Edits up to this review are covered; the Stop gate reminds only about edits made after it.
    state.reviewedEdits = state.sourceEdits ?? 0;
  }
  if (!EDIT_TOOLS.test(tool)) return null;
  const file = repoPath(input.file_path ?? input.notebook_path ?? input.relative_path, root, cwd);
  if (!file || !SOURCE.test(file)) return null;
  state.sourceEdits = (state.sourceEdits ?? 0) + 1;
  const missing = [
    !state.graphify && exists('graphify-out') && 'Graphify (blast radius)',
    !state.serena && exists('.serena') && 'Serena (symbols, references)',
  ].filter(Boolean);
  return missing.length ? `Reminder: ${file} is site or CMS source; query ${missing.join(' and ')} before editing it (TOOLING.md "Hook phiên").` : null;
}

async function recordSession(payload) {
  if (!RECORDED(String(payload.tool_name))) return null;
  const { existsSync, mkdirSync, readFileSync, writeFileSync, renameSync, appendFileSync } = await import('node:fs');
  const { join } = await import('node:path');
  const root = process.env.CLAUDE_PROJECT_DIR || payload.cwd || process.cwd();
  const dir = join(root, '.tmp', 'hooks');
  const file = join(dir, `${String(payload.session_id || 'unknown').replace(/[^\w-]/g, '')}.json`);
  let state = {};
  try {
    const parsed = JSON.parse(readFileSync(file, 'utf8'));
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) state = parsed;
  } catch { /* first call of the session, or a record cut short */ }
  const before = JSON.stringify(state);
  const { execFileSync } = await import('node:child_process');
  const head = () => {
    try { return execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8', timeout: 3000 }).trim(); } catch { return 'unknown'; }
  };
  const note = sessionNote(payload, state, { root, cwd: payload.cwd || root, exists: (d) => existsSync(join(root, d)), head });
  if (JSON.stringify(state) !== before) {
    // Write a sibling file then rename it, so a parallel call never reads a half-written record.
    mkdirSync(dir, { recursive: true });
    const tmp = `${file}.${process.pid}`;
    writeFileSync(tmp, JSON.stringify(state));
    renameSync(tmp, file);
  }
  if (note) appendFileSync(join(dir, 'reminders.log'), `${new Date().toISOString()}\t${payload.session_id ?? ''}\tsource-lookup\t${note}\n`);
  return note;
}

// Advisor reminder (agent-rule-model-routing.md "Advisor", ops#22): a Sonnet thread editing site source or an e2e test
// before asking the Opus advisor. Reads the thread's transcript; reminds only, like the session markers above.
// Imported lazily: cloud-setup.sh copies this file alone, and a missing module must never break the secret guard.
async function advisorReminder(payload) {
  if (!EDIT_TOOLS.test(String(payload.tool_name))) return null;
  const { ADVISOR_ZONE, advisorAudit, advisorNotes, editedFile, transcriptOf } = await import('./advisor-audit.mjs');
  const root = process.env.CLAUDE_PROJECT_DIR || payload.cwd || process.cwd();
  // Repository-relative, so a src/site folder outside this repository is not the zone; Serena sends relative_path.
  const file = repoPath(editedFile(payload.tool_input ?? {}) || null, root, payload.cwd || root);
  if (!file || !ADVISOR_ZONE.test(file)) return null;
  const transcript = transcriptOf(payload);
  if (!transcript) return null;
  const { readFileSync, mkdirSync, appendFileSync } = await import('node:fs');
  const { join } = await import('node:path');
  const notes = advisorNotes(advisorAudit(readFileSync(transcript, 'utf8'), EDIT_TOOLS), { phase: 'edit', file });
  if (!notes.length) return null;
  const dir = join(root, '.tmp', 'hooks');
  mkdirSync(dir, { recursive: true });
  appendFileSync(join(dir, 'reminders.log'), notes.map((n) => `${new Date().toISOString()}\t${payload.session_id ?? ''}\tadvisor\t${n}\n`).join(''));
  return `Reminder: ${notes.join('; ')}.`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let raw = '';
  for await (const chunk of process.stdin) raw += chunk;
  let payload = null;
  try { payload = JSON.parse(raw || 'null'); } catch { /* unreadable payload: allow */ }
  const reason = verdict(payload);
  if (payload?.toolCall) {
    process.stdout.write(JSON.stringify(reason ? { decision: 'deny', reason } : { decision: 'allow' }));
  } else if (reason) {
    process.stderr.write(reason);
    process.exitCode = 2;
  } else if (payload?.tool_name && !process.argv.includes('--codex')) {
    // Codex (--codex, .codex/hooks.json) runs the guard on Bash only and marks a hook output with unsupported fields
    // as failed, so it gets the block above but no session record or reminder.
    // Never let the session record break a tool call: any failure here only drops the reminder.
    const notes = [await recordSession(payload).catch(() => null), await advisorReminder(payload).catch(() => null)].filter(Boolean);
    // No permissionDecision: "allow" would skip the owner's permission prompt; the reminder only adds context.
    if (notes.length) process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', additionalContext: notes.join(' ') } }));
  }
}
