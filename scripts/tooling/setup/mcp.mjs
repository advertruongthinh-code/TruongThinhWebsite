// MCP servers and the pinned runtimes behind them (design 5.3): Graphify, Serena (read only) and chrome-devtools
// (--headless) as stdio servers, the Cloudflare API as a remote server when tooling-versions.json enables it. Every
// runtime lives under .tooling/ with absolute paths in .mcp.json; Python packages install side by side in
// .tooling/venv-<name>-<version>, so a running session keeps the version it started with.
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { installGitHooks } from '../hooks/install.mjs';

const posix = (path) => path.replace(/\\/g, '/');
const WIN = process.platform === 'win32';
export const toolingDir = (root) => join(root, '.tooling');
// Releases at least 7 days old, or out by `until` when the owner asked for the newest (tooling-versions.json releases_until).
export const cutoff = (until, now = Date.now()) => new Date(Math.max(now - 7 * 86400e3, Math.min(Date.parse(until ?? '') || 0, now))).toISOString().replace(/\.\d{3}Z$/, 'Z');

// tooling-versions.json with `tools` completed from scripts/tooling/pins: package.json (npm) and requirements.txt (PyPI),
// the two formats Dependabot can raise. A project without them (the test fixtures) keeps what the JSON says.
export function loadVersions(root) {
  const read = (...path) => {
    const file = join(root, ...path);
    return existsSync(file) ? readFileSync(file, 'utf8') : '';
  };
  const versions = JSON.parse(readFileSync(join(root, 'tooling-versions.json'), 'utf8'));
  const pins = ['scripts', 'tooling', 'pins'];
  // Only name==x.y.z: a hash or marker would otherwise be dropped in silence and look as if it were checked.
  const pypi = Object.fromEntries(read(...pins, 'requirements.txt').split(/\r?\n/).filter((line) => line && !line.startsWith('#')).map((line) => {
    const [, name, version] = /^([\w.-]+)==(\d+\.\d+\.\d+)$/.exec(line) ?? [];
    if (!name) throw new Error(`requirements.txt: "${line}" is not name==x.y.z`);
    return [name, version];
  }));
  const npm = JSON.parse(read(...pins, 'package.json') || '{}').dependencies;
  return { ...versions, tools: { ...versions.tools, ...pypi, ...(npm && { npm }) } };
}

function uvEnv(root, versions) {
  const t = toolingDir(root);
  return {
    UV_CACHE_DIR: posix(join(t, 'uv-cache')),
    UV_TOOL_DIR: posix(join(t, 'uv-tools')),
    UV_PYTHON_INSTALL_DIR: posix(join(t, 'uv-python')),
    UV_EXCLUDE_NEWER: cutoff(versions.releases_until),
  };
}

const venvBin = (venv, name) => join(venv, WIN ? 'Scripts' : 'bin', WIN ? `${name}.exe` : name);
export const uvDir = (root, tools) => join(toolingDir(root), `uv-${tools.uv}`);
export const uvxPath = (root, tools) => venvBin(uvDir(root, tools), 'uvx');
export const graphifyVenv = (root, tools) => join(toolingDir(root), `venv-graphify-${tools.graphifyy}`);
export const nodeToolsDir = (root) => join(toolingDir(root), 'node');

// .mcp.json for the project. host: 'claude' (PC) or 'cloud' (plugin .mcp.json: no Graphify, Chromium of the VM).
export function mcpConfig(root, versions, { host = 'claude' } = {}) {
  const { tools = {}, mcp = {} } = versions;
  const on = (name) => mcp[name]?.enabled !== false;
  const servers = {};
  if (host === 'claude' && on('graphify')) {
    servers.graphify = { command: posix(process.execPath), args: [posix(join(root, 'scripts', 'tooling', 'setup', 'graphify-mcp.mjs'))] };
  }
  if (on('serena') && tools['serena-agent']) {
    servers.serena = {
      command: host === 'cloud' ? 'uvx' : posix(uvxPath(root, tools)),
      args: ['--python', tools.python, '--from', `serena-agent==${tools['serena-agent']}`, 'serena', 'start-mcp-server', '--transport', 'stdio',
        '--context', 'claude-code', ...(host === 'cloud' ? ['--project', posix(root)] : ['--project-from-cwd']), '--agent-interface', 'tools', '--enable-web-dashboard', 'false', '--open-web-dashboard', 'false'],
      env: { ...uvEnv(root, versions), SERENA_HOME: posix(join(toolingDir(root), 'serena', host)), PYTHONUTF8: '1' },
    };
  }
  if (on('chrome-devtools')) {
    const args = [posix(chromeDevtoolsEntry(root)), '--headless', '--isolated', '--no-usage-statistics', '--no-performance-crux', '--redact-network-headers'];
    // The cloud image names its browser by path; which one it has changed between images.
    const chrome = host === 'cloud' && ['/usr/bin/google-chrome', '/opt/pw-browsers/chromium'].find((path) => existsSync(path));
    if (chrome) args.push('--executablePath', chrome, '--chromeArg=--no-sandbox');
    servers['chrome-devtools'] = { command: posix(process.execPath), args, env: { CHROME_DEVTOOLS_MCP_NO_USAGE_STATISTICS: '1' } };
  }
  if (host === 'claude' && on('cloudflare') && mcp.cloudflare?.url) servers.cloudflare = { type: 'http', url: mcp.cloudflare.url };
  return { mcpServers: servers };
}

const serenaFor = (serena, context) => ({ ...serena, args: serena.args.map((arg, i, all) => (all[i - 1] === '--context' ? context : arg)) });

// Codex on the PC (.codex/config.toml, Git ignores it): every server of .mcp.json, Serena in its codex context. Codex 0.177
// loads the project file from a worktree and its subfolders (trial 2026-12-20).
export function codexServers(root, versions) {
  const { serena, ...rest } = mcpConfig(root, versions).mcpServers;
  return Object.fromEntries(Object.entries({ ...rest, ...(serena && { serena: serenaFor(serena, 'codex') }) }).sort(([a], [b]) => a.localeCompare(b)));
}

// Antigravity on the PC (.agents/mcp_config.json, Git ignores it; https://antigravity.google/docs/mcp): the same servers with
// an explicit folder, because the working folder it starts a server in is not documented. Cloudflare is left to the
// Antigravity plugin of that name, which the owner has at user scope.
export function antigravityServers(root, versions) {
  const { serena, ...rest } = mcpConfig(root, versions).mcpServers;
  delete rest.cloudflare;
  const project = serena && serenaFor(serena, 'antigravity');
  return { mcpServers: Object.fromEntries(Object.entries({ ...rest, ...(project && { serena: { ...project, args: project.args.flatMap((a) => (a === '--project-from-cwd' ? ['--project', posix(root)] : [a])) } }) })
    .map(([name, server]) => [name, { ...server, cwd: posix(root) }])) };
}

// .codex/agents/<name>.toml from the installed personas (.agents/agents/*.md), the format Codex reads subagents in.
export const codexAgentToml = (name, markdown) => {
  const [, head = '', body = markdown] = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/.exec(markdown) ?? [];
  const description = /^description:[ \t]*(.+)$/m.exec(head)?.[1].trim().replace(/^(["'])(.*)\1$/, '$2') ?? name;
  return `name = ${JSON.stringify(name)}\ndescription = ${JSON.stringify(description)}\ndeveloper_instructions = ${JSON.stringify(body.replaceAll('\r\n', '\n').trim())}\n`;
};

// JSON.stringify of a path or version is a valid TOML basic string (a lone surrogate would not be; none occurs here).
export const CODEX_HEADER = '# Written by scripts/tooling/setup.mjs from tooling-versions.json; every run overwrites it. Own settings: ~/.codex/config.toml.\n';
export const codexToml = (servers) => CODEX_HEADER + Object.entries(servers).map(([name, s]) => [
  `[mcp_servers.${name}]`, ...(s.url ? [`url = ${JSON.stringify(s.url)}`] : [`command = ${JSON.stringify(s.command)}`, `args = ${JSON.stringify(s.args ?? [])}`]),
  ...(s.env ? [`[mcp_servers.${name}.env]`, ...Object.entries(s.env).map(([k, v]) => `${k} = ${JSON.stringify(v)}`)] : []),
].join('\n')).join('\n\n') + '\n';

function chromeDevtoolsEntry(root) {
  const pkg = join(nodeToolsDir(root), 'node_modules', 'chrome-devtools-mcp');
  try {
    const { bin } = JSON.parse(readFileSync(join(pkg, 'package.json'), 'utf8'));
    return join(pkg, typeof bin === 'string' ? bin : Object.values(bin)[0]);
  } catch {
    return join(pkg, 'build', 'src', 'bin', 'chrome-devtools-mcp.js');
  }
}

// ---- runtimes --------------------------------------------------------------------------------------------------------

// The cloud Setup script has about 5 minutes in all: cloud-setup.sh exports when its time is up (epoch seconds), and a step
// still running then is cut off and logged as FAIL. A run by hand has no limit.
const timeLeft = () => (process.env.CLOUD_SETUP_DEADLINE ? { timeout: Math.max(1, Number(process.env.CLOUD_SETUP_DEADLINE) * 1000 - Date.now()) } : {});
const run = (command, args, options = {}) => {
  const result = spawnSync(command, args, { ...timeLeft(), encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true, ...options });
  if (result.error || result.status !== 0) {
    throw new Error(`${command} ${args.join(' ')}: ${result.error?.message ?? String(result.stderr || result.stdout).trim().split('\n').slice(-3).join(' ')}`);
  }
  return result.stdout;
};
const npmCli = () => {
  const bundled = join(dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js');
  return existsSync(bundled) ? [process.execPath, [bundled]] : ['npm', []];
};
const hasCommand = (name) => spawnSync(WIN ? 'where' : 'which', [name], { stdio: 'ignore' }).status === 0;

// Each step logs and continues; returns the failed step names. host: 'claude' (PC) or 'cloud'.
export function installTools(root, versions, { host = 'claude', skipBrowsers = false, log = console.log } = {}) {
  const { tools } = versions;
  const failed = [];
  const step = (name, body) => {
    try {
      body();
      log(`OK   ${name}`);
    } catch (error) {
      failed.push(name);
      log(`FAIL ${name}: ${error.message}`);
    }
  };
  const env = { ...process.env, ...uvEnv(root, versions) };
  let uvx = 'uvx';
  let uv = 'uv';
  if (host === 'claude') {
    // uv itself: a private venv per version, from the system Python (pip only bootstraps uv; uv applies the age cutoff).
    // pip checks no hash here: uv==<version> is trusted on the version pin alone (scripts/tooling/README.md).
    step(`uv ${tools.uv}`, () => {
      const dir = uvDir(root, tools);
      if (!existsSync(venvBin(dir, 'uv'))) {
        run(WIN ? 'python' : 'python3', ['-m', 'venv', dir]);
        run(venvBin(dir, 'python'), ['-m', 'pip', 'install', '--disable-pip-version-check', '-q', `uv==${tools.uv}`]);
      }
    });
    uv = venvBin(uvDir(root, tools), 'uv');
    uvx = uvxPath(root, tools);
    step(`graphifyy ${tools.graphifyy}`, () => {
      const venv = graphifyVenv(root, tools);
      if (!existsSync(venvBin(venv, 'graphify'))) {
        run(uv, ['venv', '-q', '--python', tools.python, venv], { env });
        run(uv, ['pip', 'install', '-q', '--python', venvBin(venv, 'python'), `graphifyy[all]==${tools.graphifyy}`], { env });
      }
      writeJson(join(toolingDir(root), 'current.json'), { graphifyPython: venvBin(venv, 'python'), graphifyExe: venvBin(venv, 'graphify') });
    });
  }
  step(`serena-agent ${tools['serena-agent']}`, () => {
    run(uvx, ['--python', tools.python, '--from', `serena-agent==${tools['serena-agent']}`, 'serena', '--version'], { env: { ...env, SERENA_HOME: join(toolingDir(root), 'serena', host) } });
  });
  // --ignore-scripts: none of the pinned packages needs an install script (chrome-devtools-mcp has only `prepare`, which
  // npm skips for a registry install; trial 2026-12-06), so no dependency runs code at install time.
  step(`npm ${Object.entries(tools.npm).map(([n, v]) => `${n}@${v}`).join(' ')}`, () => {
    const [command, prefix] = npmCli();
    mkdirSync(nodeToolsDir(root), { recursive: true });
    run(command, [...prefix, 'install', '--prefix', nodeToolsDir(root), '--no-audit', '--no-fund', '--no-save', '--ignore-scripts', `--before=${cutoff(versions.releases_until)}`,
      ...Object.entries(tools.npm).map(([n, v]) => `${n}@${v}`)], { shell: command === 'npm' && WIN });
  });
  if (host === 'cloud') {
    // qa:docs and the pre-push hook compare with origin/main and need the merge base, which a clone of one branch or a
    // shallow clone lacks; the history comes without old file contents, which Git fetches when one is asked for.
    step('git fetch origin/main', () => {
      const shallow = run('git', ['rev-parse', '--is-shallow-repository'], { cwd: root }).trim() === 'true';
      run('git', ['fetch', '-q', ...(shallow ? ['--unshallow', '--filter=blob:none'] : []), 'origin', '+refs/heads/main:refs/remotes/origin/main'], { cwd: root });
    });
  }
  step('pnpm install --frozen-lockfile', () => run('pnpm', ['install', '--frozen-lockfile'], { cwd: root, shell: WIN }));
  const playwright = join(root, 'node_modules', 'playwright', 'cli.js');
  if (host === 'cloud' && !skipBrowsers) {
    // Into PLAYWRIGHT_BROWSERS_PATH (cloud-setup.sh), outside the clone, so the environment snapshot keeps them.
    step('Playwright browsers', () => run(process.execPath, [playwright, 'install', 'chromium', 'firefox', 'webkit'], { cwd: root }));
    // An apt run cut off earlier leaves dpkg half configured, and every later one refuses to start.
    step('Playwright system libraries', () => { if (hasCommand('dpkg')) run('dpkg', ['--configure', '-a']); run(process.execPath, [playwright, 'install-deps', 'chromium', 'firefox', 'webkit'], { cwd: root }); });
  }
  if (host === 'claude') {
    if (!skipBrowsers) {
      step('Playwright browsers in .tooling/browsers', () => run(process.execPath, [playwright, 'install', 'chromium', 'firefox', 'webkit'],
        { cwd: root, env: { ...process.env, PLAYWRIGHT_BROWSERS_PATH: join(toolingDir(root), 'browsers') } }));
    }
    // Git hooks: Graphify refresh (Windows), and the HK7 pre-push hook (hooks/install.mjs) everywhere.
    if (WIN && hasCommand('pwsh')) {
      step('graphify-git-hooks.ps1 install', () => run('pwsh', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', join(root, 'scripts', 'tooling', 'graphify-git-hooks.ps1'), '-Action', 'install'], { cwd: root }));
    }
    step('git pre-push hook', () => installGitHooks(root).forEach((line) => log(line)));
  }
  return failed;
}

export function writeJson(file, value) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(value, null, 2) + '\n');
}

// ---- start check -----------------------------------------------------------------------------------------------------

// Start one stdio server and wait for its answer to `initialize`. Resolves { ok, detail }.
/**
 * @param {{ command: string, args?: string[], env?: Record<string, string> }} server
 * @param {{ timeoutMs?: number, cwd?: string }} [options]
 */
export function probeMcp(server, { timeoutMs = 120000, cwd } = {}) {
  return new Promise((resolve) => {
    let child;
    let out = '';
    let done = false;
    const finish = (ok, detail) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      try { child?.kill(); } catch { /* already gone */ }
      resolve({ ok, detail });
    };
    const timer = setTimeout(() => finish(false, `no answer to initialize within ${timeoutMs} ms`), timeoutMs);
    try {
      child = spawn(server.command, server.args ?? [], { cwd, env: { ...process.env, ...(server.env ?? {}) }, stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true });
    } catch (error) {
      finish(false, error.message);
      return;
    }
    child.on('error', (error) => finish(false, error.message));
    child.on('exit', (code) => finish(false, `exited with ${code} before answering initialize`));
    child.stdout.on('data', (chunk) => {
      out += chunk;
      for (const line of out.split('\n').slice(0, -1)) {
        try {
          const message = JSON.parse(line);
          if (message.id === 1 && message.result) finish(true, message.result.serverInfo?.name ?? 'answered');
        } catch { /* not a JSON-RPC line */ }
      }
      out = out.slice(out.lastIndexOf('\n') + 1);
    });
    child.stdin.on('error', () => {});
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize',
      params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'setup-check', version: '1' } } }) + '\n');
  });
}

export const gitRoot = (cwd) => {
  try {
    return execFileSync('git', ['rev-parse', '--show-toplevel'], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return cwd;
  }
};

// The main checkout of the repository at cwd, from the Git directory every worktree shares, and whether cwd is in a
// linked worktree rather than the main checkout; null outside Git.
export function mainCheckout(cwd) {
  try {
    const [common, own] = execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir', '--absolute-git-dir'],
      { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim().split(/\r?\n/);
    return { root: dirname(common), linked: common !== own };
  } catch {
    return null;
  }
}
