#!/usr/bin/env node
// One command for the agent tool stack (scripts/tooling/README.md; design 5.1, plan_con_lai T20). It replaces
// bootstrap.ps1, local-setup.ps1, update-tools.ps1, doctor.ps1 and global-mcp.ps1.
//   node scripts/tooling/setup.mjs            install into this project: .claude/, .agents/, .mcp.json, .tooling/
//   node scripts/tooling/setup.mjs --check    check the result (scripts/tooling/setup/check.mjs); exit 1 on a failure
//   node scripts/tooling/setup.mjs --update   re-pin every source to its adopted commit (no per-source choice until the
//                                             CLI version PR), --check, roll back on a failure; .tooling/update-status.json
//   node scripts/tooling/setup.mjs --cloud    cloud thread: skills as a user-scope plugin, Serena and chrome-devtools in
//                                             its .mcp.json, pnpm install, Playwright browsers, then .tooling/host.json;
//                                             exit 0 when done (cloud-setup.sh)
// Options: --skip-browsers. Environment for tests and trials: SETUP_ROOT (project root), SETUP_OFFLINE=1 (no runtime
// download, no MCP start), SETUP_CLAUDE (a script standing in for the claude CLI), CLAUDE_CONFIG_DIR (user scope).
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CATALOGUE, checkout, firstLine, readState, resolvePins } from './setup/sources.mjs';
import { installTarget } from './setup/skills.mjs';
import { budgetEntries, LIMIT, trimToBudget, writePonytailRule } from './setup/budget.mjs';
import { antigravityServers, codexAgentToml, codexServers, codexToml, installTools, loadVersions, mcpConfig, toolingDir, writeJson } from './setup/mcp.mjs';
import { runCheck } from './setup/check.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const root = resolve(process.env.SETUP_ROOT || join(here, '..', '..'));
const offline = process.env.SETUP_OFFLINE === '1';
const user = process.env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude');
const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'));
const versions = loadVersions(root);
const installedFile = join(toolingDir(root), 'installed.json');

function targets(cloud, previous) {
  const stage = (name) => join(toolingDir(root), 'stage', name);
  if (cloud) {
    return [{ host: 'claude', name: 'cloud', base: join(user, 'skills', 'truongthinh-website'), baseLabel: join(user, 'skills', 'truongthinh-website'),
      plugin: true, commands: true, stage: stage('cloud'), previous: previous?.targets?.cloud?.files }];
  }
  return [
    { host: 'claude', name: 'claude', base: join(root, '.claude'), baseLabel: '.claude', prefix: '.claude/', commands: true, stage: stage('claude'),
      previous: previous?.targets?.claude?.files },
    { host: 'agents', name: 'agents', base: join(root, '.agents'), baseLabel: '.agents', prefix: '.agents/', commands: false, stage: stage('agents'),
      previous: previous?.targets?.agents?.files, budget: true },
  ];
}

// Install the skill sources at `pins`; returns the installed.json record. Throws before touching a target on failure.
function installSkills(pins, { cloud }) {
  const urls = versions.repository_urls;
  const sources = Object.entries(pins).filter(([repo]) => CATALOGUE[repo]).map(([repo, sha]) => ({ repo, dir: checkout(root, repo, urls[repo], sha) }));
  const previous = existsSync(installedFile) ? readJson(installedFile) : null;
  const record = { installedAt: new Date().toISOString(), sources: pins, targets: {} };
  for (const target of targets(cloud, previous)) {
    if (target.budget) {
      target.trim = (items, stage) => {
        const rule = writePonytailRule(stage);
        const result = trimToBudget([...budgetEntries(items, stage), ...(rule ? [rule] : [])], LIMIT);
        for (const name of result.dropped) rmSync(join(stage, 'skills', name), { recursive: true, force: true });
        record.budget = { ...result, limit: LIMIT };
      };
    }
    const done = installTarget(sources, target, { root });
    record.targets[target.name] = { base: target.baseLabel, ...done };
    console.log(`OK   ${target.baseLabel}: ${Object.keys(done.skills).length} skills, ${Object.keys(done.personas).length} personas, ${Object.keys(done.commands).length} commands`);
  }
  writeJson(installedFile, record);
  return record;
}

function pinsOrExit() {
  const { state, notes } = readState(root);
  notes.forEach((n) => console.log(`WARN ${n}`));
  const { pins, missing } = resolvePins(versions.repository_urls, state);
  const unknown = Object.keys(pins).filter((repo) => !CATALOGUE[repo]);
  if (missing.length || unknown.length) {
    for (const repo of missing) console.error(`FAIL ${repo}: no adopted commit in skills-state and no SEED commit (scripts/ci/skill-bump.mjs)`);
    for (const repo of unknown) console.error(`FAIL ${repo}: not in the setup catalogue (scripts/tooling/setup/sources.mjs)`);
    process.exit(1);
  }
  return pins;
}

async function check() {
  const result = await runCheck({ root, user, versions, offline, claudeScript: process.env.SETUP_CLAUDE });
  if (result.passes.length) console.log(['PASS', ...result.passes.map((p) => `  + ${p}`)].join('\n'));
  if (result.warns.length) console.log(['WARN', ...result.warns.map((w) => `  ! ${w}`)].join('\n'));
  if (result.fails.length) console.log(['FAIL', ...result.fails.map((f) => `  - ${f}`)].join('\n'));
  return result;
}

// Runtimes, then .mcp.json, whose paths come from what the runtimes installed (the chrome-devtools entry point).
function tools(cloud) {
  const failed = offline ? [] : installTools(root, versions, { host: cloud ? 'cloud' : 'claude', skipBrowsers: args.includes('--skip-browsers') });
  const file = cloud ? join(user, 'skills', 'truongthinh-website', '.mcp.json') : join(root, '.mcp.json');
  writeJson(file, mcpConfig(root, versions, { host: cloud ? 'cloud' : 'claude' }));
  if (cloud) {
    writeJson(join(user, 'skills', 'truongthinh-website', '.claude-plugin', 'plugin.json'), { name: 'truongthinh-website', version: '1.0.0',
      description: 'TruongThinh Website agent stack installed by scripts/tooling/setup.mjs --cloud' });
  } else {
    mkdirSync(join(root, '.codex'), { recursive: true });
    writeFileSync(join(root, '.codex', 'config.toml'), codexToml(codexServers(root, versions)));
    writeJson(join(root, '.agents', 'mcp_config.json'), antigravityServers(root, versions));
    const [from, to] = [join(root, '.agents', 'agents'), join(root, '.codex', 'agents')];
    rmSync(to, { recursive: true, force: true });
    mkdirSync(to, { recursive: true });
    for (const file of existsSync(from) ? readdirSync(from).filter((f) => f.endsWith('.md')) : []) {
      writeFileSync(join(to, file.replace(/\.md$/, '.toml')), codexAgentToml(file.slice(0, -3), readFileSync(join(from, file), 'utf8')));
    }
  }
  return failed;
}

async function main() {
  if (args.includes('--check')) {
    process.exit((await check()).fails.length ? 1 : 0);
  }
  const cloud = args.includes('--cloud');
  if (args.includes('--update')) {
    const previous = existsSync(installedFile) ? readJson(installedFile).sources : null;
    const pins = pinsOrExit();
    const status = { ranAt: new Date().toISOString(), from: previous, to: pins };
    if (previous && JSON.stringify(previous) === JSON.stringify(pins)) {
      writeJson(join(toolingDir(root), 'update-status.json'), { ...status, result: 'current' });
      console.log('Skills are at the adopted commits.');
      return;
    }
    let failures = [];
    try {
      installSkills(pins, { cloud: false });
      failures = [...tools(false).map((s) => `tool ${s}`), ...(await check()).fails];
    } catch (error) {
      failures = [firstLine(error)];
    }
    if (!failures.length) {
      writeJson(join(toolingDir(root), 'update-status.json'), { ...status, result: 'updated' });
      return;
    }
    // The reinstall of the previous commits can fail too (a checkout with local changes, no network): record it, never
    // leave the last status file in place.
    let rollbackError = null;
    if (previous) {
      try {
        installSkills(previous, { cloud: false });
      } catch (error) {
        rollbackError = firstLine(error);
      }
    }
    const result = !previous ? 'failed' : rollbackError ? 'rollback-failed' : 'rolled-back';
    writeJson(join(toolingDir(root), 'update-status.json'), { ...status, result, failures, ...(rollbackError && { rollbackError }) });
    const outcome = { failed: 'nothing to roll back to', 'rollback-failed': `the rollback failed too: ${rollbackError}`, 'rolled-back': 'rolled back to the previous commits' };
    console.error(`Update failed, ${outcome[result]}:\n  ${failures.join('\n  ')}`);
    process.exit(1);
  }
  const pins = pinsOrExit();
  const failed = [];
  try {
    installSkills(pins, { cloud });
  } catch (error) {
    console.error(`FAIL skills: ${error.message}`);
    // A cloud thread still needs its MCP servers, dependencies and host.json.
    if (!cloud) process.exit(1);
    failed.push('skills');
  }
  failed.push(...tools(cloud));
  if (cloud) {
    const mcp = Object.keys(mcpConfig(root, versions, { host: 'cloud' }).mcpServers);
    writeJson(join(toolingDir(root), 'host.json'), {
      host: 'cloud', mcp, modernWebGuidanceCli: existsSync(join(toolingDir(root), 'node', 'node_modules', 'modern-web-guidance')), failed,
    });
    console.log('Cloud setup done; .tooling/host.json written.');
    return;
  }
  if (failed.length) {
    console.error(`Tool steps failed: ${failed.join(', ')}${failed.some((s) => s.startsWith('pnpm')) ? ' (pnpm comes from corepack: run corepack enable)' : ''}`);
    process.exit(1);
  }
  console.log('Installed. Check with: node scripts/tooling/setup.mjs --check');
  if (mcpConfig(root, versions).mcpServers.cloudflare) console.log('Cloudflare MCP: the owner signs in with OAuth at first use and grants read-only access only.');
}

await main();
