#!/usr/bin/env node
// HK6 (SessionStart): the GitHub backlog overview (overview.mjs) as context for the agent. Never blocks.
import { pathToFileURL } from 'node:url';
import { projectRoot } from '../pre-tool-guard.mjs';
import { overviewLines, repoOf } from './overview.mjs';

async function main() {
  let raw = '';
  for await (const chunk of process.stdin) raw += chunk;
  let payload;
  try { payload = JSON.parse(raw || 'null'); } catch { return; }
  const root = projectRoot(payload);
  let lines = [];
  try { lines = overviewLines({ cwd: root, prRepo: repoOf(root) }); } catch { /* it prints its own line when GitHub fails */ }
  try {
    const { context } = await import('../handoff.mjs');
    lines.unshift(context(root, payload?.session_id));
  } catch { lines.push('Local handoff unavailable. Check digest.'); }
  process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: lines.join('\n') } }));
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
