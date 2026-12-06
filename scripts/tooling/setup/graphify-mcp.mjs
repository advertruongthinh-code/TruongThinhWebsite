#!/usr/bin/env node
// Graphify MCP launcher written into .mcp.json by setup.mjs (it replaces the graphify branch of global-mcp.ps1). Keeps
// graph.json current without a lifecycle hook: one detached watcher per checkout (graphify update, then graphify watch),
// reused across sessions and started only where Graphify is in use; then serves MCP on stdio. No --strict (design 5.3).
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gitRoot, mainCheckout } from './mcp.mjs';

const root = gitRoot(process.cwd());
// The main checkout's .tooling holds the runtime; a worktree, wherever it sits, has none of its own (as common.ps1).
const tooling = [root, mainCheckout(root)?.root].filter(Boolean).map((r) => join(r, '.tooling', 'current.json')).find(existsSync);
if (!tooling) {
  process.stderr.write('Graphify is not installed: run node scripts/tooling/setup.mjs in the main checkout.\n');
  process.exit(1);
}
const { graphifyPython, graphifyExe } = JSON.parse(readFileSync(tooling, 'utf8'));
const graphDir = join(root, 'graphify-out');
const env = { ...process.env, PYTHONUTF8: '1' };

if (existsSync(graphDir) || existsSync(join(root, '.graphifyignore'))) {
  mkdirSync(graphDir, { recursive: true });
  const pidFile = join(graphDir, '.watch.pid');
  const alive = (() => {
    try {
      process.kill(Number(readFileSync(pidFile, 'utf8').trim()), 0);
      return true;
    } catch {
      return false;
    }
  })();
  if (!alive) {
    const script = `const { spawnSync } = require('node:child_process');
spawnSync(${JSON.stringify(graphifyExe)}, ['update', '.'], { stdio: 'ignore', windowsHide: true });
spawnSync(${JSON.stringify(graphifyExe)}, ['watch', '.'], { stdio: 'ignore', windowsHide: true });`;
    const watcher = spawn(process.execPath, ['-e', script], { cwd: root, env, detached: true, stdio: 'ignore', windowsHide: true });
    watcher.unref();
    writeFileSync(pidFile, String(watcher.pid));
  }
}
const served = spawnSync(graphifyPython, ['-m', 'graphify.serve'], { cwd: root, env, stdio: 'inherit' });
process.exit(served.status ?? 1);
