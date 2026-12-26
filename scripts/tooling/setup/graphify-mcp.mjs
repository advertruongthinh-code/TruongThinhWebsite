#!/usr/bin/env node
// Graphify MCP launcher written into .mcp.json by setup.mjs (it replaces the graphify branch of global-mcp.ps1). Keeps
// graph.json current: one detached watcher per checkout (hooks/graphify_hook.py watch: graphify update, then graphify
// watch with Markdown rebuilt like code), reused across sessions and started only where Graphify is in use; then serves
// MCP on stdio.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gitRoot, mainCheckout } from './mcp.mjs';

const root = gitRoot(process.cwd());
// The main checkout's .tooling holds the runtime; a worktree, wherever it sits, has none of its own (as common.ps1).
const tooling = [root, mainCheckout(root)?.root].filter(Boolean).map((r) => join(r, '.tooling', 'current.json')).find(existsSync);
if (!tooling) {
  process.stderr.write('Graphify is not installed: run node scripts/tooling/setup.mjs in the main checkout.\n');
  process.exit(1);
}
const { graphifyPython } = JSON.parse(readFileSync(tooling, 'utf8'));
const graphDir = join(root, 'graphify-out');
// The watcher kind this launcher starts: hooks/graphify_hook.py watch of the installed version, so an upgrade replaces it.
const WATCHER = `hk17b-${/venv-graphify-([^\\/]+)/.exec(graphifyPython)?.[1] ?? ''}`;
const env = { ...process.env, PYTHONUTF8: '1' };

if (existsSync(graphDir) || existsSync(join(root, '.graphifyignore'))) {
  mkdirSync(graphDir, { recursive: true });
  // .watch.pid holds "<pid> <kind>". A live watcher of an older kind (upstream `graphify watch`, which only flags a
  // Markdown change) is stopped with its children and replaced.
  const pidFile = join(graphDir, '.watch.pid');
  const [pid, kind] = (existsSync(pidFile) ? readFileSync(pidFile, 'utf8') : '').trim().split(/\s+/);
  const alive = (() => {
    try {
      process.kill(Number(pid), 0);
      return true;
    } catch {
      return false;
    }
  })();
  // A recycled PID is never stopped: only a process whose command line names graphify.
  const commandLine = () => (process.platform === 'win32'
    ? spawnSync('powershell', ['-NoProfile', '-Command', `(Get-CimInstance Win32_Process -Filter "ProcessId=${Number(pid)}").CommandLine`],
      { encoding: 'utf8', windowsHide: true }).stdout ?? ''
    : (() => { try { return readFileSync(`/proc/${Number(pid)}/cmdline`, 'utf8'); } catch { return ''; } })());
  if (alive && kind !== WATCHER && /graphify/i.test(commandLine())) {
    if (process.platform === 'win32') spawnSync('taskkill', ['/T', '/F', '/PID', pid], { stdio: 'ignore', windowsHide: true });
    else try { process.kill(-Number(pid)); } catch { /* already gone */ }
  }
  if (!alive || kind !== WATCHER) {
    const hook = join(dirname(fileURLToPath(import.meta.url)), '..', 'hooks', 'graphify_hook.py');
    const script = `require('node:child_process').spawnSync(${JSON.stringify(graphifyPython)}, [${JSON.stringify(hook)}, 'watch'], { stdio: 'ignore', windowsHide: true });`;
    const watcher = spawn(process.execPath, ['-e', script], { cwd: root, env, detached: true, stdio: 'ignore', windowsHide: true });
    watcher.unref();
    writeFileSync(pidFile, `${watcher.pid} ${WATCHER}`);
  }
}
const served = spawnSync(graphifyPython, ['-m', 'graphify.serve'], { cwd: root, env, stdio: 'inherit' });
process.exit(served.status ?? 1);
