// Shared runner for hooks that call a tool's own upstream hook command (HK17 Graphify, HK18 Serena). The upstream
// command reads the payload on stdin and prints its hook JSON; this runner passes both through, points a deny at the
// repo's tools and its hooks.md row, and fails open: a missing install, a timeout, a crash or output that is not JSON
// prints nothing.
import { spawnSync } from 'node:child_process';
import { mainCheckout } from '../setup/mcp.mjs';
import { workRoot } from '../pre-tool-guard.mjs';

// The hook payload on stdin, or null when it is not JSON.
export async function readPayload() {
  let raw = '';
  for await (const chunk of process.stdin) raw += chunk;
  try {
    return { raw, payload: JSON.parse(raw || 'null') };
  } catch {
    return { raw, payload: null };
  }
}

// The checkout the call works in (a worktree or the main checkout) and the main checkout, whose .tooling holds the runtimes.
export function roots(payload) {
  const root = workRoot(payload);
  return { root, main: mainCheckout(root)?.root ?? root };
}

// Runs one upstream hook command; returns the text to print (may be empty). `note` is appended to a deny reason.
/** @param {{ command: string, args: string[], cwd?: string, env?: NodeJS.ProcessEnv, input?: string, note?: string, timeout?: number }} run */
export function runUpstream({ command, args, cwd, env, input, note, timeout = 8000 }) {
  const run = spawnSync(command, args, { cwd, env, input, encoding: 'utf8', timeout, windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
  const out = (run.status === 0 && run.stdout ? run.stdout : '').trim();
  if (!out) return '';
  let answer;
  try {
    answer = JSON.parse(out);
  } catch {
    return '';
  }
  const specific = answer?.hookSpecificOutput;
  if (note && specific?.permissionDecision === 'deny') specific.permissionDecisionReason = `${specific.permissionDecisionReason}\n${note}`;
  return JSON.stringify(answer);
}
