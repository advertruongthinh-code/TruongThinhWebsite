// HK5 and HK10 (design 9.2, plan_notes 6): a commit or push of site or CMS source needs a Graphify and a Serena lookup in
// the session, and of web files a modern-web-guidance lookup. PostToolUse and PostToolUseFailure record what ran, in
// .tmp/hooks/<session>.evidence.jsonl (subagents share the session id); the guard reads it before `git commit` and
// `git push`. Exempt, with a reminder: a server the session does not declare (.mcp.json of the main checkout, or
// .tooling/host.json on a cloud thread), Graphify on a cloud thread (its connector names cannot be matched), a declared
// server whose calls failed, and a hook failure. CI cannot see these lookups, so every exemption is logged.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { COMMIT_VALUE, gitInvocations, isEditTool, normalizeTool, projectRoot, SHELL_TOOLS, workRoot } from '../pre-tool-guard.mjs';
import { EVIDENCE, message } from './rules.mjs';
import { commitScope, git, mainCheckout, pushScope } from './scope.mjs';

export const MESSAGES = {
  lookup: 'Blocked HK5 lookup: the commit or push carries site or CMS source without',
  web: 'Blocked HK10 web: the commit or push carries web files without a modern-web-guidance lookup',
  exempt: 'Reminder HK5 lookup: a lookup was not required',
};

const LABEL = { graphify: 'Graphify', serena: 'Serena', web: 'modern-web-guidance' };
const SERVER = { graphify: 'graphify', serena: 'serena' };
// Shell commands that are evidence: the Graphify CLI wrapper, and the modern-web-guidance CLI (pinned or npx).
const GRAPHIFY_CLI = /invoke-graphify\.(ps1|sh)\b[^\n]*\bquery\b|\bgraphify\s+query\b/i;
const WEB_CLI = /modern-web(-guidance|\.mjs)?\b[^\n]*\bretrieve\b/i;

// What a finished tool call proves: { side: 'graphify'|'serena'|'web', ok } or null.
export function evidenceOf(payload) {
  const tool = normalizeTool(payload?.tool_name);
  const ok = payload?.hook_event_name !== 'PostToolUseFailure';
  if (tool.startsWith('mcp__graphify__')) return { side: 'graphify', ok };
  if (tool.startsWith('mcp__serena__') && !isEditTool(tool)) return { side: 'serena', ok };
  if (SHELL_TOOLS.test(tool)) {
    const command = String(payload?.tool_input?.command ?? '');
    if (GRAPHIFY_CLI.test(command)) return { side: 'graphify', ok };
    if (WEB_CLI.test(command)) return { side: 'web', ok };
  }
  return null;
}

// The line post-tool.mjs appends for one finished call (pre-tool-guard.mjs foldEvidence reads them), or null.
export function evidenceLine(payload) {
  const found = evidenceOf(payload);
  return found && (found.ok ? found : { ...found, error: String(payload?.error ?? 'call failed').split('\n')[0].slice(0, 200) });
}

// The decision for files of a commit or push. `declared(side)` tells whether the session has that server; `cloud` is a
// cloud thread. Returns { block, notes }.
export function gateVerdict(files, state, { declared = /** @type {(side: string) => boolean} */ (() => true), cloud = false } = {}) {
  const needs = new Set();
  for (const { path, needs: wanted } of EVIDENCE) if (files.some((f) => path.test(f))) wanted.forEach((n) => needs.add(n));
  const notes = [];
  const missing = [];
  for (const side of needs) {
    if (state[side]) continue;
    const reason = side === 'graphify' && cloud ? 'Graphify on a cloud thread'
      : SERVER[side] && !declared(side) ? `${LABEL[side]} is not set up in this session`
        : state.broken?.[side] ? `${LABEL[side]} failed (${state.broken[side]}); Grep, Read or rg on the changed files stand in` : null;
    if (reason) notes.push(message('HK5', `${MESSAGES.exempt}: ${reason}`, `Query ${LABEL[side]} when it works again`));
    else missing.push(side);
  }
  const listed = (pred) => files.filter(pred).slice(0, 5).join(', ');
  if (missing.includes('web')) {
    return { block: message('HK10', `${MESSAGES.web}: ${listed((f) => EVIDENCE[1].path.test(f))}`,
      'Run modern-web-guidance search, then retrieve one guide, before the commit or push'), notes };
  }
  if (missing.length) {
    return { block: message('HK5', `${MESSAGES.lookup} ${missing.map((s) => LABEL[s]).join(' and ')}: ${listed((f) => EVIDENCE[0].path.test(f))}`,
      'Query Graphify (blast radius) and Serena (symbols) for these files, then commit or push again'), notes };
  }
  return { block: null, notes };
}

// Which MCP servers the session has: .tooling/host.json on a cloud thread, else .mcp.json of the main checkout (a CLI
// session in a worktree without .mcp.json counts as declared, plan_notes 6).
export function declaredServers(cwd, { projectDir = /** @type {string | undefined} */ (undefined), cloud = false } = {}) {
  const read = (file) => (existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null);
  if (cloud) {
    const host = read(join(projectDir || cwd, '.tooling', 'host.json'));
    return new Set(host?.mcp ?? []);
  }
  const mcp = read(join(mainCheckout(cwd), '.mcp.json'));
  return new Set(Object.keys(mcp?.mcpServers ?? {}));
}

// The guard's entry: null when the command is not a commit or push.
export function commandGate(payload, { readState, log }) {
  const command = String(payload?.tool_input?.command ?? '');
  const calls = gitInvocations(command).filter((c) => c.sub === 'commit' || c.sub === 'push');
  if (!calls.length || process.env.TT_NESTED_REVIEW === '1') return null;
  const cwd = workRoot(payload);
  const files = new Set();
  for (const { sub, rest } of calls) {
    if (rest.includes('--dry-run') || (sub === 'push' && rest.includes('-n'))) continue;
    // A commit with -a, or naming files (it commits their unstaged change), reads the working tree; the value of an option
    // such as --author is no file.
    const all = rest.some((w, i) => w === '--all' || w === '--' || /^-[A-Za-z]*a/.test(w) || (!w.startsWith('-') && !COMMIT_VALUE.has(rest[i - 1])));
    const scope = sub === 'commit' ? commitScope(cwd, { all }) : pushScope(cwd, { remote: upstream(cwd) });
    scope.files.forEach((f) => files.add(f));
  }
  if (!files.size) return null;
  const cloud = process.env.CLAUDE_CODE_REMOTE === 'true';
  const servers = declaredServers(cwd, { projectDir: projectRoot(payload), cloud });
  const result = gateVerdict([...files], readState(), { declared: (side) => servers.has(SERVER[side]), cloud });
  for (const note of result.notes) log(note);
  return result;
}

// The remote tip the push starts from: the upstream of the branch, or none (a new branch reads from the merge-base).
function upstream(cwd) {
  try { return git(cwd, ['rev-parse', '@{upstream}']); } catch { return ''; }
}
