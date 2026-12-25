// setup.mjs --check (plan_notes 1): checks the result of the install, not only that it ran. Fails: a missing or extra
// invocation flag, a hook definition or persona permissionMode left, a source not pinned or not at its pinned commit, an
// MCP server that does not start, an owner-only skill without its Claude override or Codex policy (OWNER_ONLY), a
// .codex/hooks.json or .agents/hooks.json that does not run pre-tool-guard.mjs, an upstream name the Graphify watcher patches gone, Claude Code not listing its
// skills (online), a broken relative path in an installed skill or persona, the pinned modern-web-guidance CLI not
// matching the skill's --skill-version, a slash command named in
// a rule with no skill behind it, a name clash. Reports only: files in the managed folders this setup did not install,
// skills that declare allowed-tools, user-scope duplicates and plugins or marketplaces of setup.retired_marketplaces
// (until the tool cleanup flips setup.user_duplicates to "fail"), autoCompactWindow other than 1,000,000, effort or model
// override variables.
// Nothing outside this project's tooling is judged (no Codex, no global pip).
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CATALOGUE, checkoutDir, headOf, readState, resolvePins } from './sources.mjs';
import { BUILTIN, deniedKeyOf, implicitDenied, keyValue, OWNER_ONLY, ownerOnly } from './skills.mjs';
import { antigravityServers, codexServers, codexToml, graphifyVenv, probeMcp } from './mcp.mjs';

const SKILL_VERSION = /--skill-version (\S+)/;

// Path-like tokens in a skill or persona (trial TH-01): markdown link targets, and tokens that start like a relative path
// or with the plugin-root variable. A bare `scripts/x.ts` in prose is often an example, so it is not checked.
const LOOKS_LIKE_PATH = /^(\.{1,2}\/|\.claude\/|\.agents\/|\$\{CLAUDE_PLUGIN_ROOT\})/;
// EGM names its plugin files bare (resources/x.md, agents/x.md; trial TH-01), so in EGM files those count too.
const BARE_PLUGIN_PATH = /^(agents|resources|references|docs)\//;
// Paths that belong to the user's project, that a skill writes at run time, or that a skill shows as an example.
const OUTPUT = [
  /(^|\/)docs\/designs(\/|$)/, /^\.\/(concepts_brief|discussion_summary|design_draft)\.md$/, /^\.\/(subdir|sub|child|sibling)(\/|$)/,
  /^\.\.\/sibling\//, /^\/absolute\//, /^\.\/\.\.\.$/, /^\$\{target_filename\}$/, /^\.(claude|agents)\/product-marketing\.md$/, /^\.\/config\.yaml$/,
];

// base: { file (folder of the file), target (.claude/ or .agents/, the copied plugin root), project }. A reference
// counts as found when it resolves from any of the three. Returns { broken, siblings } where siblings are references to
// a skill of the same source that this setup does not install (reported, not failed).
export function brokenPaths(file, text, base) {
  const broken = [];
  const siblings = [];
  text.split('\n').forEach((line) => {
    if (/^\s*(\$|>)\s/.test(line)) return;
    const clean = line.replace(/https?:\/\/[^\s)`]+/g, ' ');
    const found = new Set();
    for (const m of clean.matchAll(/\]\(([^)\s#]+)[^)]*\)/g)) if (!/^(mailto:|#|\/)/.test(m[1]) && !/^[a-z]+:/i.test(m[1])) found.add(m[1]);
    for (const m of clean.matchAll(/[A-Za-z0-9_.${}<>*/-]+/g)) {
      const token = m[0].replace(/[.,;:]+$/, '');
      if ((LOOKS_LIKE_PATH.test(token) || (base.bare && BARE_PLUGIN_PATH.test(token))) && /\.[a-z]{1,5}$|\/$/i.test(token)) found.add(token);
    }
    for (const ref of found) {
      if (OUTPUT.some((rule) => rule.test(ref)) || ref.startsWith('[') || ref.includes('*')) continue;
      if (ref.startsWith('${')) {
        broken.push(ref);
        continue;
      }
      const target = /[<{]/.test(ref) ? ref.slice(0, ref.search(/[<{]/)) : ref;
      if ([base.file, base.target, base.project].some((from) => existsSync(resolve(from, target)))) continue;
      const sibling = ref.match(/^\.\.\/([\w-]+)\/SKILL\.md$/)?.[1];
      if (sibling && base.sourceSkills && existsSync(join(base.sourceSkills, sibling, 'SKILL.md'))) siblings.push(ref);
      else broken.push(ref);
    }
  });
  return { broken: [...new Set(broken)].map((ref) => `${file}: ${ref}`), siblings: [...new Set(siblings)].map((ref) => `${file}: ${ref}`) };
}

const readJson = (file) => {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
};

function userScopeNames(user) {
  const names = { skill: new Map(), agent: new Map() };
  const skillsDir = join(user, 'skills');
  for (const entry of existsSync(skillsDir) ? readdirSync(skillsDir, { withFileTypes: true }) : []) {
    // Account-synced skills run under their full name (cloudflare:wrangler); the trash is not loaded.
    if (entry.name === 'synced' || entry.name.startsWith('.')) continue;
    const dir = join(skillsDir, entry.name);
    if (existsSync(join(dir, 'SKILL.md'))) names.skill.set(entry.name, dir);
    for (const sub of existsSync(join(dir, 'skills')) ? readdirSync(join(dir, 'skills')) : []) {
      if (existsSync(join(dir, 'skills', sub, 'SKILL.md'))) names.skill.set(sub, join(dir, 'skills', sub));
    }
  }
  const agentsDir = join(user, 'agents');
  for (const file of existsSync(agentsDir) ? readdirSync(agentsDir).filter((f) => f.endsWith('.md')) : []) names.agent.set(file.replace(/\.md$/, ''), join(agentsDir, file));
  const agentsSkills = join(homedir(), '.agents', 'skills');
  for (const entry of existsSync(agentsSkills) ? readdirSync(agentsSkills) : []) names.skill.set(entry, join(agentsSkills, entry));
  return names;
}

function trackedFiles(root) {
  try {
    return new Set(execFileSync('git', ['ls-files', '.claude', '.agents'], { cwd: root, encoding: 'utf8' }).split('\n').filter(Boolean));
  } catch {
    return new Set();
  }
}

const walk = (dir, base = dir) => (existsSync(dir) ? readdirSync(dir, { withFileTypes: true }) : []).flatMap((entry) =>
  entry.isDirectory() ? walk(join(dir, entry.name), base) : [join(dir, entry.name).slice(base.length + 1).replace(/\\/g, '/')]);

// Skills and plugins the host loads, from `claude -p "/context"` with no tools and no MCP (trial TH-03: no model turn, no
// cost). A plugin reads { name, source: "<name>@<marketplace>" }.
function listedSkills(root, claudeScript) {
  const [command, prefix] = claudeScript ? [process.execPath, [claudeScript]] : ['claude', []];
  const result = spawnSync(command, [...prefix, '-p', '/context', '--model', 'haiku', '--tools', '', '--strict-mcp-config',
    '--no-session-persistence', '--output-format', 'stream-json', '--verbose'], { cwd: root, encoding: 'utf8', input: '', timeout: 120000, windowsHide: true });
  if (result.error || result.status !== 0) return { error: result.error?.message ?? `exit ${result.status}` };
  for (const line of result.stdout.split('\n')) {
    try {
      const event = JSON.parse(line);
      if (event.type === 'system' && event.subtype === 'init') return { skills: event.skills ?? [], plugins: event.plugins ?? [] };
    } catch { /* not JSON */ }
  }
  return { error: 'no system/init event' };
}

// The selftest of the Graphify watcher glue when Graphify is installed here: { name, command, args }.
export function upstreamHooks(root) {
  const hooks = join(dirname(fileURLToPath(import.meta.url)), '..', 'hooks');
  const python = readJson(join(root, '.tooling', 'current.json'))?.graphifyPython;
  return python && existsSync(python) ? [{ name: 'graphify_hook.py', command: python, args: [join(hooks, 'graphify_hook.py'), 'selftest'] }] : [];
}

export async function runCheck({ root, user, versions, offline, claudeScript, env = process.env }) {
  const fails = [];
  const warns = [];
  const passes = [];
  const installed = readJson(join(root, '.tooling', 'installed.json'));
  const urls = versions.repository_urls ?? {};

  // Sources: pinned, and checked out at the pinned commit.
  const { state, notes } = readState(root);
  warns.push(...notes);
  const { pins, missing } = resolvePins(urls, state);
  for (const repo of missing) fails.push(`${repo}: no adopted commit in skills-state and no SEED commit`);
  for (const repo of Object.keys(urls).filter((r) => !CATALOGUE[r])) fails.push(`${repo}: not in the setup catalogue (scripts/tooling/setup/sources.mjs)`);
  if (!installed) {
    fails.push('nothing installed: run node scripts/tooling/setup.mjs');
    return { fails, warns, passes };
  }
  for (const [repo, sha] of Object.entries(pins)) {
    const head = headOf(checkoutDir(root, repo));
    if (installed.sources?.[repo] !== sha) fails.push(`${repo}: installed ${installed.sources?.[repo] ?? 'nothing'}, pinned ${sha}; run setup.mjs`);
    else if (head !== sha) fails.push(`${repo}: checkout ${checkoutDir(root, repo)} is at ${head ?? 'nothing'}, pinned ${sha}`);
  }
  if (!fails.length) passes.push(`${Object.keys(pins).length} sources at their pinned commits`);

  const tracked = trackedFiles(root);
  for (const [host, target] of Object.entries(installed.targets ?? {})) {
    const base = resolve(root, target.base);
    const files = new Set(target.files);
    const paths = (label, text, folder, repo) => {
      const sourceSkills = CATALOGUE[repo] && join(checkoutDir(root, repo), CATALOGUE[repo].skills);
      const found = brokenPaths(label, text, { file: folder, target: base, project: root, sourceSkills, bare: Boolean(CATALOGUE[repo]?.egm) });
      fails.push(...found.broken);
      warns.push(...found.siblings.map((s) => `${s} (a skill of the same source that is not installed)`));
    };
    // A key the install refuses fails; allowed-tools (in any form: inline, a list, a quoted key) is reported, not removed:
    // the skill, persona or command runs those tools without a permission prompt.
    const frontmatter = (label, text) => {
      const denied = deniedKeyOf(text);
      if (denied) fails.push(`${host}: ${label} defines ${denied}`);
      const allowed = keyValue(text, 'allowed-tools');
      if (allowed !== null) warns.push(`${host}: ${label} declares allowed-tools: ${allowed || '(a list)'}`);
    };
    // Flags.
    for (const [name, repo] of Object.entries(target.skills)) {
      const file = join(base, 'skills', name, 'SKILL.md');
      if (!existsSync(file)) {
        fails.push(`${host}: skill ${name} is missing (${file})`);
        continue;
      }
      const text = readFileSync(file, 'utf8');
      const flag = keyValue(text, 'disable-model-invocation');
      const spec = CATALOGUE[repo] ?? {};
      if ((spec.egm || (host === 'agents' && ownerOnly(name, repo))) && flag !== 'true') fails.push(`${host}: ${name} lost disable-model-invocation: true (${repo} runs only when the owner invokes it)`);
      if (spec.selfInvoked && flag !== null) fails.push(`${host}: ${name} must self-invoke but has disable-model-invocation`);
      frontmatter(`skill ${name}`, text);
      const policy = join(base, 'skills', name, 'agents', 'openai.yaml');
      if (host === 'agents' && ownerOnly(name, repo) && !(existsSync(policy) && implicitDenied(readFileSync(policy, 'utf8')))) {
        fails.push(`${host}: ${name} is owner-only but ${target.base}/skills/${name}/agents/openai.yaml lacks policy: allow_implicit_invocation: false; run setup.mjs`);
      }
      paths(`${target.base}/skills/${name}/SKILL.md`, text, dirname(file), repo);
    }
    for (const [name, repo] of Object.entries(target.personas)) {
      const file = join(base, 'agents', `${name}.md`);
      if (!existsSync(file)) {
        fails.push(`${host}: persona ${name} is missing`);
        continue;
      }
      const text = readFileSync(file, 'utf8');
      frontmatter(`persona ${name}`, text);
      paths(`${target.base}/agents/${name}.md`, text, dirname(file), repo);
    }
    for (const name of Object.keys(target.commands ?? {})) {
      const file = join(base, 'commands', `${name}.md`);
      if (existsSync(file)) frontmatter(`command ${name}`, readFileSync(file, 'utf8'));
    }
    for (const name of [...Object.keys(target.skills), ...Object.keys(target.commands ?? {})].filter((n) => BUILTIN.includes(n))) {
      fails.push(`${host}: ${name} has the name of a built-in Claude Code skill or command`);
    }
    // Files in the managed folders that this setup did not install and Git does not track (for example a hand copy).
    const stray = ['skills', 'agents', 'commands', 'docs', 'resources'].flatMap((dir) => walk(join(base, dir)).map((f) => `${dir}/${f}`))
      .filter((f) => !files.has(f) && !tracked.has(`${target.base}/${f}`));
    if (stray.length) warns.push(`${host}: ${stray.length} file(s) in ${target.base}/ that setup.mjs did not install: ${stray.slice(0, 20).join(', ')}${stray.length > 20 ? ', ...' : ''}`);
  }

  // modern-web-guidance: the pinned CLI ships the skill version it serves.
  const claudeTarget = installed.targets?.claude;
  const mwgSkill = claudeTarget && join(root, claudeTarget.base, 'skills', 'modern-web-guidance', 'SKILL.md');
  if (mwgSkill && existsSync(mwgSkill)) {
    const wanted = readFileSync(mwgSkill, 'utf8').match(SKILL_VERSION)?.[1];
    const cliFile = join(root, '.tooling', 'node', 'node_modules', 'modern-web-guidance', 'skills', 'modern-web-guidance', 'skill-version.txt');
    const have = existsSync(cliFile) ? readFileSync(cliFile, 'utf8').trim() : null;
    if (!have) (offline ? warns : fails).push('modern-web-guidance CLI is not installed in .tooling/node');
    else if (have !== wanted) fails.push(`modern-web-guidance: pinned CLI serves --skill-version ${have}, the installed skill asks for ${wanted}; pin the CLI that matches the adopted skill`);
    else passes.push(`modern-web-guidance CLI matches --skill-version ${have}`);
  }

  // Dependabot raises scripts/tooling/pins and the PR merges on its own, so say when this machine still runs the old release.
  const stale = Object.entries(versions.tools?.npm ?? {}).flatMap(([name, pin]) => {
    const have = readJson(join(root, '.tooling', 'node', 'node_modules', name, 'package.json'))?.version;
    return have === pin ? [] : [`${name} ${have ?? 'missing'}, pinned ${pin}`];
  });
  const graphify = versions.tools?.graphifyy;
  if (graphify && !existsSync(graphifyVenv(root, versions.tools))) stale.push(`graphifyy is not ${graphify}`);
  if (stale.length) (offline ? warns : fails).push(`tools behind scripts/tooling/pins: ${stale.join('; ')}: run node scripts/tooling/setup.mjs in the main checkout`);

  // Slash commands named in the rules.
  if (claudeTarget) {
    const known = new Set([...Object.keys(claudeTarget.skills), ...Object.keys(claudeTarget.commands ?? {}), ...BUILTIN]);
    const ruleFiles = ['AGENTS.md', 'docs/hooks.md', 'scripts/tooling/README.md'];
    for (const file of ruleFiles.filter((f) => existsSync(join(root, f)))) {
      // Code spans are the odd parts of a line split on backticks; a command span starts with /name (arguments may follow).
      const spans = readFileSync(join(root, file), 'utf8').split('\n').flatMap((line) => line.split('`').filter((_, i) => i % 2));
      for (const m of spans.map((span) => span.match(/^\/([a-z][\w-]*)(?::([\w-]+))?(?: .*)?$/)).filter(Boolean)) {
        const name = m[2] ?? m[1];
        if (!known.has(name)) fails.push(`${file}: names /${m[2] ? `${m[1]}:${m[2]}` : m[1]}, which no installed skill or command provides`);
      }
    }
  }

  // Owner-only skills in Claude Code, and the guard wired for Codex and Antigravity.
  const overrides = readJson(join(root, '.claude', 'settings.json'))?.skillOverrides ?? {};
  const unset = OWNER_ONLY.filter((name) => overrides[name] !== 'user-invocable-only');
  if (unset.length) fails.push(`.claude/settings.json skillOverrides lacks "user-invocable-only" for: ${unset.join(', ')}`);
  for (const file of ['.codex/hooks.json', '.agents/hooks.json']) {
    // Codex nests PreToolUse under hooks, Antigravity under a named group; an entry elsewhere (PostToolUse) does not count.
    const groups = Object.values(readJson(join(root, file)) ?? {});
    const runs = groups.some((group) => Array.isArray(group?.PreToolUse) && group.PreToolUse.some((entry) =>
      (Array.isArray(entry?.hooks) ? entry.hooks : []).some((hook) => String(hook?.command ?? '').includes('scripts/tooling/pre-tool-guard.mjs'))));
    if (!runs) fails.push(`${file} has no PreToolUse hook that runs scripts/tooling/pre-tool-guard.mjs`);
  }

  // Skills the host actually loads.
  // Offline the claude CLI is never started; a stand-in script (SETUP_CLAUDE, tests) still runs. Online a failed listing
  // fails: it is the proof the install loads.
  const listed = offline && !claudeScript ? { offline: true } : listedSkills(root, claudeScript);
  if (listed.offline) warns.push('skills Claude Code loads: not listed (offline)');
  else if (listed.error) (offline ? warns : fails).push(`could not list the skills Claude Code loads: ${listed.error}`);
  else if (claudeTarget) {
    // The claude.exe settings schema: user-invocable-only "hides it from the model but keeps /name"; no listing was run (HK22).
    // shortcut: owner-only skills skip the listing check, require them once a listing shows they are still listed.
    const absent = Object.keys(claudeTarget.skills).filter((name) => !listed.skills.includes(name) && !OWNER_ONLY.includes(name));
    if (absent.length) fails.push(`Claude Code does not load: ${absent.join(', ')}`);
    else passes.push(`Claude Code loads all ${Object.keys(claudeTarget.skills).length} project skills`);
  }

  // MCP servers start.
  const mcp = readJson(join(root, '.mcp.json'))?.mcpServers ?? {};
  for (const [name, server] of Object.entries(mcp)) {
    if (!server.command) continue;
    if (offline) {
      warns.push(`MCP ${name}: start not checked (offline)`);
      continue;
    }
    const probe = await probeMcp(server, { cwd: root });
    (probe.ok ? passes : fails).push(`MCP ${name}: ${probe.ok ? 'started' : probe.detail}`);
  }

  // Codex MCP (.codex/config.toml): written by this setup from the same servers; Graphify starts as in .mcp.json above.
  const codex = codexServers(root, versions);
  const codexFile = join(root, '.codex', 'config.toml');
  if (Object.keys(codex).length) {
    // UV_EXCLUDE_NEWER is the 7-day cutoff at write time, so it differs on every run.
    const stable = (toml) => toml?.replace(/^UV_EXCLUDE_NEWER = .*$/gm, '');
    const have = existsSync(codexFile) ? readFileSync(codexFile, 'utf8') : null;
    if (stable(have) !== stable(codexToml(codex))) fails.push(`.codex/config.toml is ${have === null ? 'missing' : 'out of date'}: run node scripts/tooling/setup.mjs in the main checkout (a worktree gets its copy through .worktreeinclude)`);
    else if (codex.serena && offline) warns.push('Codex MCP serena: start not checked (offline)');
    else if (codex.serena) {
      const probe = await probeMcp(codex.serena, { cwd: root });
      (probe.ok ? passes : fails).push(`Codex MCP serena (--context codex): ${probe.ok ? 'started' : probe.detail}`);
    }
  }

  // Antigravity MCP (.agents/mcp_config.json) and Codex subagents: same source, own file per app.
  const own = (servers) => JSON.stringify(servers, (key, value) => (key === 'UV_EXCLUDE_NEWER' ? undefined : value));
  const antigravity = antigravityServers(root, versions);
  if (Object.keys(antigravity.mcpServers).length) {
    if (own(readJson(join(root, '.agents', 'mcp_config.json'))) !== own(antigravity)) fails.push('.agents/mcp_config.json is missing or out of date: run node scripts/tooling/setup.mjs in the main checkout');
    else passes.push(`Antigravity MCP: ${Object.keys(antigravity.mcpServers).join(', ')}`);
  }
  const names = (dir, ext) => (existsSync(join(root, dir)) ? readdirSync(join(root, dir)).filter((f) => f.endsWith(ext)).map((f) => f.slice(0, -ext.length)).sort().join() : '');
  if (names('.codex/agents', '.toml') !== names('.agents/agents', '.md')) fails.push('.codex/agents does not match .agents/agents: run node scripts/tooling/setup.mjs in the main checkout');

  // The watcher patches names inside the pinned graphifyy (hooks/graphify_hook.py); a version bump that drops one fails
  // here instead of turning the Markdown rebuild silently off.
  for (const hook of upstreamHooks(root)) {
    const run = spawnSync(hook.command, hook.args, { cwd: root, env: { ...env, PYTHONUTF8: '1' }, encoding: 'utf8', timeout: 120000, windowsHide: true });
    (run.status === 0 ? passes : fails).push(`${hook.name}: ${run.status === 0 ? 'upstream names present' : (run.stdout || run.stderr || `exit ${run.status}`).trim()}`);
  }

  // User scope.
  const userNames = userScopeNames(user);
  const level = versions.setup?.user_duplicates === 'fail' ? fails : warns;
  for (const target of Object.values(installed.targets ?? {})) {
    for (const name of Object.keys(target.skills)) if (userNames.skill.has(name)) level.push(`user scope also has skill ${name}: ${userNames.skill.get(name)}`);
    for (const name of Object.keys(target.personas)) if (userNames.agent.has(name)) level.push(`user scope also has persona ${name}: ${userNames.agent.get(name)}`);
  }
  // Marketplaces the project install replaces: a plugin Claude Code loads from one, or one still registered without a
  // loaded plugin (known_marketplaces.json). Account-synced plugins (<name>@synced) are not marketplaces of the user.
  const retired = versions.setup?.retired_marketplaces ?? [];
  for (const plugin of listed.plugins ?? []) {
    const market = String(plugin.source ?? '').split('@')[1];
    if (retired.includes(market)) level.push(`Claude Code loads plugin ${plugin.source}: claude plugin uninstall ${plugin.source}`);
  }
  for (const market of Object.keys(readJson(join(user, 'plugins', 'known_marketplaces.json')) ?? {}).filter((m) => retired.includes(m))) {
    level.push(`user scope still registers marketplace ${market}: claude plugin marketplace remove ${market}`);
  }
  const settings = readJson(join(user, 'settings.json'));
  if (settings?.autoCompactWindow !== 1000000) warns.push(`autoCompactWindow in ${join(user, 'settings.json')} is ${settings?.autoCompactWindow ?? 'not set'}, expected 1000000`);
  for (const name of ['CLAUDE_CODE_EFFORT_LEVEL', 'CLAUDE_CODE_SUBAGENT_MODEL_FORCE']) {
    if (env[name]) warns.push(`${name} is set: it overrides the model or effort of every subagent call`);
  }
  if (installed.budget) (installed.budget.over ? warns : passes).push(`Antigravity preload estimate ${installed.budget.total} tokens (limit ${installed.budget.limit})${installed.budget.dropped.length ? `, dropped ${installed.budget.dropped.join(', ')}` : ''}`);
  return { fails, warns, passes };
}
