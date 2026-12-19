#!/usr/bin/env node
// HK18 (owner 2026-12-13): Serena's own hooks (`serena-hooks`, oraios/serena docs/02-usage/030_clients.md "Optional
// Hooks") on every session:
// - PreToolUse Read|Grep|Bash|mcp__serena__*: `remind`. Three Greps, three reads of code files or four of both in a row
//   without a Serena symbol tool get upstream's deny, which upstream-hook.mjs turns into a nudge; at most one per two
//   minutes, and a Serena symbol tool resets the count.
// - SessionEnd: `cleanup` drops the session's counter.
// Not used: `activate` (asks for activate_project, which --project-from-cwd does not expose) and `auto-approve` (it
// would skip the owner's permission prompt). serena_hook.py adds the JavaScript module extensions to Serena's code
// files. Runs with the uvx command and environment of the Serena MCP entry in the main checkout's .mcp.json, so the
// counter lives in the project's SERENA_HOME, never ~/.serena. Fails open.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { readPayload, roots, runUpstream } from './upstream-hook.mjs';

const here = dirname(fileURLToPath(import.meta.url));
export const MESSAGES = {
  grep: 'Too many consecutive grep calls without using symbolic tools.',
  read: 'Too many consecutive read calls of files without using symbolic tools.',
  mixed: 'Too many consecutive non-symbolic tool calls (mixed grep and read).',
};
export const NOTE = 'Serena here: MCP serena find_symbol, get_symbols_overview, find_referencing_symbols. docs/operations/hooks.md#HK18';

export function commandOf(payload) {
  const event = payload?.hook_event_name;
  if (event === 'PreToolUse') return 'remind';
  if (event === 'SessionEnd') return 'cleanup';
  return null;
}

// The uvx command, its --python and --from values and environment from the Serena entry of .mcp.json; null when absent.
export function serenaLauncher(mcpFile) {
  let server;
  try {
    server = JSON.parse(readFileSync(mcpFile, 'utf8'))?.mcpServers?.serena;
  } catch {
    return null;
  }
  const args = server?.args ?? [];
  const value = (flag) => (args.indexOf(flag) >= 0 ? args[args.indexOf(flag) + 1] : undefined);
  const from = value('--from');
  if (!server?.command || !existsSync(server.command) || !from) return null;
  return { command: server.command, prefix: [...(value('--python') ? ['--python', value('--python')] : []), '--from', from], env: server.env ?? {} };
}

export function answer(payload, raw) {
  const sub = commandOf(payload);
  if (!sub) return '';
  const places = roots(payload);
  const launcher = serenaLauncher(join(places.main, '.mcp.json'));
  if (!launcher) return '';
  return runUpstream({
    command: launcher.command,
    args: [...launcher.prefix, 'python', join(here, 'serena_hook.py'), sub],
    cwd: places.root,
    env: { ...process.env, ...launcher.env, PYTHONUTF8: '1' },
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
  if (out) process.stdout.write(out);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(() => {}).finally(() => process.exit(0));
}
