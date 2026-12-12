#!/usr/bin/env node
// HK17 (owner 2026-12-13): Graphify's own agent hook (`graphify hook-guard`, the one upstream `graphify install
// --project --strict` writes) on every session, in strict mode. One script for every event, so the hook table needs no
// arguments (cloud-setup.sh copies it):
// - PreToolUse Read|Glob: `hook-guard read`; Bash|Grep: `hook-guard search`. Once per session, the first Read of a file
//   the graph indexes or the first Grep in the project is denied until the agent queries the graph; later calls get at
//   most a few context nudges. Never while the graph is stale (graphify-out/needs_update) or a query ran in the last
//   30 minutes.
// - SessionStart source compact: `hook-guard compact` gives a compacted session its budget back.
// - PostToolUse mcp__graphify__*: the query stamp, so an MCP query counts as orientation like a CLI query (the MCP
//   server writes none).
// - Antigravity (toolCall payload): `hook-guard gemini`, a context line on allow.
// graphify_hook.py adds the JavaScript module extensions upstream leaves out. The graph is the working checkout's, else
// the main checkout's (a worktree has none until its own watcher builds one). Fails open.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { readPayload, roots, runUpstream } from './upstream-hook.mjs';

const here = dirname(fileURLToPath(import.meta.url));
export const MESSAGES = { deny: 'graphify strict mode:' };
export const NOTE = 'In this repo: MCP graphify (query_graph, get_node, shortest_path) or scripts/tooling/invoke-graphify.ps1 query "<question>" (invoke-graphify.sh on Linux). docs/operations/hooks.md#HK17';
const GRAPHIFY_MCP = /^mcp__(plugin_[^_]+_)?graphify__/;

// The hook-guard kind for one payload, or null when Graphify has nothing to do with the call.
export function kindOf(payload) {
  if (payload?.toolCall) return 'gemini';
  const event = payload?.hook_event_name;
  const tool = String(payload?.tool_name ?? '');
  if (event === 'SessionStart') return payload?.source === 'compact' ? 'compact' : null;
  if (event === 'PostToolUse') return GRAPHIFY_MCP.test(tool) ? 'stamp' : null;
  if (event === 'PreToolUse' || event === undefined) {
    if (tool === 'Read' || tool === 'Glob') return 'read';
    if (tool === 'Bash' || tool === 'Grep') return 'search';
  }
  return null;
}

// The graphify-out folder with a graph.json, the working checkout's first; and the installed Python of Graphify.
export function locate({ root, main }) {
  const graph = [root, main].map((r) => join(r, 'graphify-out')).find((d) => existsSync(join(d, 'graph.json')));
  const current = [root, main].map((r) => join(r, '.tooling', 'current.json')).find(existsSync);
  let python = null;
  try {
    python = current && JSON.parse(readFileSync(current, 'utf8')).graphifyPython;
  } catch { /* no install: fail open */ }
  return { graph, python: python && existsSync(python) ? python : null };
}

export function answer(payload, raw) {
  const kind = kindOf(payload);
  if (!kind) return '';
  const places = roots(payload);
  const { graph, python } = locate(places);
  if (!graph || !python) return '';
  return runUpstream({
    command: python,
    args: [join(here, 'graphify_hook.py'), kind === 'stamp' ? 'stamp' : 'guard', ...(kind === 'stamp' ? [] : [kind])],
    cwd: places.root,
    env: { ...process.env, GRAPHIFY_OUT: graph, CLAUDE_PROJECT_DIR: places.root, PYTHONUTF8: '1' },
    input: raw,
    note: NOTE,
  });
}

async function main() {
  const { raw, payload } = await readPayload();
  let out = '';
  try {
    out = answer(payload, raw);
  } catch { /* fail open */ }
  // Antigravity reads a decision from every hook; Claude Code needs nothing on a plain allow.
  if (!out && payload?.toolCall) out = JSON.stringify({ decision: 'allow' });
  if (out) process.stdout.write(out);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(() => {}).finally(() => process.exit(0));
}
