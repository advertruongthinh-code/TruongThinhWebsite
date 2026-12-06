#!/usr/bin/env node
// One command for the agent tool stack (docs/operations/TOOLING.md; design 5.1, plan_con_lai T20). It replaces
// bootstrap.ps1, local-setup.ps1, update-tools.ps1, doctor.ps1 and global-mcp.ps1.
//   node scripts/tooling/setup.mjs            install into this project: .claude/, .agents/, .mcp.json, .tooling/
//   node scripts/tooling/setup.mjs --check    check the result (scripts/tooling/setup/check.mjs); exit 1 on a failure
//   node scripts/tooling/setup.mjs --update   install the newly adopted skill commits, --check, roll back on a failure
//   node scripts/tooling/setup.mjs --cloud    cloud thread: skills as a user-scope plugin, Serena and chrome-devtools in
//                                             its .mcp.json, then .tooling/host.json; exit 0 when done (cloud-setup.sh)
// Options: --skip-browsers. Environment for tests and trials: SETUP_ROOT (project root), SETUP_OFFLINE=1 (no runtime
// download, no MCP start), SETUP_CLAUDE (a script standing in for the claude CLI), CLAUDE_CONFIG_DIR (user scope).
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CATALOGUE, checkout, firstLine, readState, resolvePins } from './setup/sources.mjs';
import { installTarget } from './setup/skills.mjs';
import { budgetEntries, LIMIT, trimToBudget } from './setup/budget.mjs';
import { installTools, mcpConfig, toolingDir, writeJson } from './setup/mcp.mjs';
import { runCheck } from './setup/check.mjs';
import { rmSync } from 'node:fs';

const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const root = resolve(process.env.SETUP_ROOT || join(here, '..', '..'));
const offline = process.env.SETUP_OFFLINE === '1';
const user = process.env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude');
const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'));
const versions = readJson(join(root, 'tooling-versions.json'));
const routes = readJson(join(here, 'routes.json'));
const installedFile = join(toolingDir(root), 'installed.json');

// Persona name -> its route at K1 (routes.json), written into the persona frontmatter.
const personaRoutes = Object.fromEntries(Object.values(routes.roles).filter((r) => r.persona).map((r) => [r.persona, r.K1]));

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
        const result = trimToBudget(budgetEntries(items, stage), LIMIT);
        for (const name of result.dropped) rmSync(join(stage, 'skills', name), { recursive: true, force: true });
        record.budget = { ...result, limit: LIMIT };
      };
    }
    const done = installTarget(sources, target, { root, personaRoutes });
    record.targets[target.name] = { base: cloud ? target.baseLabel : target.baseLabel, ...done };
    console.log(`OK   ${target.baseLabel}: ${Object.keys(done.skills).length} skills, ${Object.keys(done.personas).length} personas, ${Object.keys(done.commands).length} commands`);
  }
  if (cloud) {
    writeJson(join(user, 'skills', 'truongthinh-website', '.claude-plugin', 'plugin.json'), { name: 'truongthinh-website', version: '1.0.0',
      description: 'TruongThinh Website agent stack installed by scripts/tooling/setup.mjs --cloud' });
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
    if (previous) installSkills(previous, { cloud: false });
    writeJson(join(toolingDir(root), 'update-status.json'), { ...status, result: previous ? 'rolled-back' : 'failed', failures });
    console.error(`Update failed, ${previous ? 'rolled back to the previous commits' : 'nothing to roll back to'}:\n  ${failures.join('\n  ')}`);
    process.exit(1);
  }
  const pins = pinsOrExit();
  try {
    installSkills(pins, { cloud });
  } catch (error) {
    console.error(`FAIL ${error.message}`);
    process.exit(1);
  }
  const failed = tools(cloud);
  if (cloud) {
    const mcp = Object.keys(mcpConfig(root, versions, { host: 'cloud' }).mcpServers);
    writeJson(join(toolingDir(root), 'host.json'), {
      host: 'cloud', mcp, modernWebGuidanceCli: existsSync(join(toolingDir(root), 'node', 'node_modules', 'modern-web-guidance')), failed,
    });
    console.log('Cloud setup done; .tooling/host.json written.');
    return;
  }
  if (failed.length) {
    console.error(`Tool steps failed: ${failed.join(', ')}`);
    process.exit(1);
  }
  console.log('Installed. Check with: node scripts/tooling/setup.mjs --check');
}

await main();
