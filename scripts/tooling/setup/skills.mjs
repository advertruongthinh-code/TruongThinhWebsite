// Copies skills, personas, commands and the EGM references from the source checkouts into an install target, then makes
// only mechanical edits (plan_notes 1 R3-feas-6): EGM paths for the project layout (trial TH-01), invocation flags,
// the pinned modern-web-guidance CLI, no hook, MCP or LSP definition and no
// permissionMode. A link inside a source stops the install: nothing is copied through one.
// Behaviour guidance inside a skill is never edited; the repository rules override it.
import { cpSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { inside, realPath } from './paths.mjs';
import { CATALOGUE } from './sources.mjs';

const posix = (path) => path.split(sep).join('/');

// ---- frontmatter -------------------------------------------------------------------------------------------------

// The frontmatter as Claude Code reads it (its parser: /^---\s*\n([\s\S]*?)---\s*\n?/, so the closing --- may sit
// mid-line or before text), and also after a byte order mark or blank lines, so no spelling of the fences hides one.
// check.mjs reads frontmatter only through this module.
const FRONT = /^(﻿?(?:[ \t]*\r?\n)*---\s*\n)([\s\S]*?)(---\s*\n?)/;
export const frontmatterOf = (text) => text.match(FRONT)?.[2] ?? null;

export const setKey = (text, key, value) => removeKey(text, key).replace(/^---(\r?\n)/, `---$1${key}: ${value}$1`);

// Removes the key with its value, a list on the next lines included.
export function removeKey(text, key) {
  const head = text.match(FRONT);
  if (!head) return text;
  const body = head[2].replace(new RegExp(`^${key}:.*(?:\\r?\\n(?:[ \\t]+|- ).*)*(\\r?\\n|$)`, 'm'), '');
  return head[1] + body + head[3] + text.slice(head[0].length);
}

// The value of a top-level key, plain or quoted; '' for a block value (a list on the next lines), null when absent.
export const keyValue = (text, key) => frontmatterOf(text)?.match(new RegExp(`^["']?${key}["']?[ \\t]*:[ \\t]*(.*)$`, 'm'))?.[1].trim().replace(/^['"]|['"]$/g, '') ?? null;

// ---- hook, MCP and LSP definitions, permission modes ----------------------------------------------------------------

// A persona's permissionMode would override the owner's permission settings for every call of that persona.
const DENIED = ['hooks', 'mcpServers', 'lspServers', 'permissionMode'];
const DENIED_KEY = `["']?(?:${DENIED.join('|')})["']?[ \\t]*:`;
// A denied top-level key with its value: the key line plus every line up to the next top-level key (block or flow style).
const DENIED_BLOCK = new RegExp(`^${DENIED_KEY}[^\\n]*\\n(?:(?!["']?[\\w-]+["']?[ \\t]*:)[^\\n]*\\n)*`, 'gm');
// Leftover check: a denied key at a line start or inside a flow mapping.
const DENIED_LEFT = new RegExp(`(?:^|[{,][ \\t]*)${DENIED_KEY}`, 'm');
// YAML can spell a key so the patterns above miss it: escapes in a quoted key ("hooks"), tags (!!str hooks),
// complex keys (? hooks), anchors, aliases and merge keys, flow collections. A top-level line whose key part holds any
// of those is refused (fail closed), not parsed. List items and values (a Windows path in a description) are not keys.
// A mapping indented as a whole is the same mapping to YAML, so a first key that is indented is refused too.
const UNREADABLE_KEY = /^[?:]|^[^:]*[\\!&*<{[]/;
function unreadableLine(frontmatter) {
  const lines = frontmatter.split(/\r?\n/);
  const first = lines.find((line) => /\S/.test(line) && !/^\s*#/.test(line));
  if (first && /^\s/.test(first)) return first;
  return lines.find((line) => /^[^\s#]/.test(line) && !/^-(\s|$)/.test(line) && UNREADABLE_KEY.test(line));
}
// What a frontmatter still defines that the install refuses: a denied key, an unreadable key, or null (setup.mjs --check).
export function deniedKeyOf(text) {
  const front = frontmatterOf(text);
  if (front === null) return null;
  const found = front.match(DENIED_LEFT)?.[0];
  if (found) return DENIED.find((key) => found.includes(key));
  const line = unreadableLine(front);
  return line ? `a key it cannot read (${line.trim()})` : null;
}
const DEFINITION_FILES = ['hooks/hooks.json', '.mcp.json', '.lsp.json'];

const markdownFiles = (dir) => (existsSync(dir) ? readdirSync(dir, { withFileTypes: true }) : []).flatMap((entry) =>
  entry.name === '.git' || entry.name === 'node_modules' ? []
    : entry.isDirectory() ? markdownFiles(join(dir, entry.name))
      : entry.name.endsWith('.md') ? [join(dir, entry.name)] : []);

// Remove hook, MCP and LSP definitions from every Markdown frontmatter under root and the plugin definition files at
// its top; throw when one is left that this cannot remove (for example a one-line flow mapping).
export function stripDefinitions(root) {
  for (const file of DEFINITION_FILES) rmSync(join(root, file), { force: true });
  const left = [];
  for (const file of markdownFiles(root)) {
    const text = readFileSync(file, 'utf8');
    const head = text.match(FRONT);
    if (!head) continue;
    // The block pattern needs a line end after every line; the frontmatter's own last line end (none when the closing
    // --- sits mid-line) is put back after.
    const end = head[2].match(/\r?\n$/)?.[0] ?? '';
    const body = (head[2].slice(0, head[2].length - end.length) + '\n').replace(DENIED_BLOCK, '').replace(/\r?\n$/, '') + end;
    if (body !== head[2]) writeFileSync(file, head[1] + body + head[3] + text.slice(head[0].length));
    if (DENIED_LEFT.test(body) || unreadableLine(body)) left.push(file);
  }
  if (left.length) throw new Error(`Hook, MCP or LSP definition remains, or a permissionMode or a frontmatter key this setup cannot read: ${left.join(', ')}`);
}

// ---- EGM paths (trial TH-01) ----------------------------------------------------------------------------------------

// A bare reference is one not already preceded by a path segment, so a second run changes nothing.
const bare = (head) => new RegExp(`(?<![A-Za-z0-9_./}-])${head}`, 'g');

// `up` is the prefix that reaches the copied plugin root: "../../" from a SKILL.md, ".claude/" or ".agents/" (from the
// project root) in a persona or a reference document.
export function rewriteEgm(text, up, { bareRefs = true } = {}) {
  let out = text.replace(/\$\{CLAUDE_PLUGIN_ROOT\}\//g, up);
  if (!bareRefs) return out;
  out = out.replace(bare('docs/harnesses\\.md'), `${up}docs/harnesses.md`);
  out = out.replace(bare('resources/(execution_instructions\\.md|document_standards/)'), (m) => `${up}${m}`);
  // Plugin personas only; a skill's own agents/openai.yaml is not a reference (its Codex policy is set below).
  return out.replace(bare('agents/(?=[A-Za-z0-9_{}<>-]+\\.md)'), `${up}agents/`);
}

// ---- the copy plan -------------------------------------------------------------------------------------------------

const skillDirs = (dir) => (existsSync(dir) ? readdirSync(dir, { withFileTypes: true }) : [])
  .filter((e) => e.isDirectory() && existsSync(join(dir, e.name, 'SKILL.md'))).map((e) => e.name).sort();
const mdFiles = (dir) => (existsSync(dir) ? readdirSync(dir, { withFileTypes: true }) : [])
  .filter((e) => e.isFile() && e.name.endsWith('.md')).map((e) => e.name).sort();

// Every item one source contributes to one target: { kind, name, from, to } with `to` relative to the target base.
export function planSource(repo, dir, target) {
  const spec = CATALOGUE[repo];
  if (!spec) return [];
  const keep = (name) => !(spec.exclude ?? []).includes(name.replace(/\.md$/, ''));
  const items = [];
  for (const name of skillDirs(join(dir, spec.skills)).filter(keep).filter((n) => !spec.include || spec.include.includes(n))) {
    items.push({ kind: 'skill', name, from: join(dir, spec.skills, name), to: `skills/${name}` });
  }
  if (spec.agents) {
    for (const file of mdFiles(join(dir, spec.agents)).filter(keep)) {
      if (!frontmatterOf(readFileSync(join(dir, spec.agents, file), 'utf8'))) continue;
      items.push({ kind: 'agent', name: file.replace(/\.md$/, ''), from: join(dir, spec.agents, file), to: `agents/${file}` });
    }
  }
  if (spec.commands && target.commands) {
    for (const file of mdFiles(join(dir, spec.commands)).filter(keep)) {
      items.push({ kind: 'command', name: file.replace(/\.md$/, ''), from: join(dir, spec.commands, file), to: `commands/${file}` });
    }
  }
  for (const path of spec.extra ?? []) {
    if (existsSync(join(dir, path))) items.push({ kind: 'extra', name: path, from: join(dir, path), to: path });
  }
  for (const kind of ['docs', 'resources']) {
    if (spec[kind] && existsSync(join(dir, spec[kind]))) items.push({ kind, name: kind, from: join(dir, spec[kind]), to: kind });
  }
  return items.map((item) => ({ ...item, repo }));
}

// Built-in Claude Code skills and commands a project skill must not shadow.
export const BUILTIN = ['code-review', 'simplify', 'ship', 'loop', 'schedule', 'init', 'security-review', 'run', 'update-config',
  'keybindings-help', 'fewer-permission-prompts', 'claude-api', 'context', 'skills', 'agents', 'help', 'clear', 'compact'];

// Skills only the owner invokes (PrintWork ADR #156): Claude Code through skillOverrides in .claude/settings.json, Codex
// through the policy below, Antigravity through disable-model-invocation in its copy (it leaves such a skill out of the
// prompt; seen in its project settings 2026-12-22). EGM skills carry that flag upstream and get the Codex policy too.
export const OWNER_ONLY = ['ponytail', 'interview-me', 'test-driven-development', 'incremental-implementation', 'planning-and-task-breakdown',
  'code-review-and-quality', 'code-simplification', 'doubt-driven-development', 'source-driven-development', 'documentation-and-adrs',
  'deprecation-and-migration', 'idea-refine', 'performance-optimization'];
export const ownerOnly = (name, repo) => OWNER_ONLY.includes(name) || Boolean(CATALOGUE[repo]?.egm);

// Codex runs a skill implicitly unless the top-level policy block of its agents/openai.yaml says otherwise. The block is
// the indented and blank lines after a bare "policy:" line; the same key under another block (interface:) does not count.
const POLICY_BLOCK = /^policy:[ \t]*\r?\n((?:[ \t]+.*(?:\r?\n|$)|[ \t]*\r?\n)*)/m;
const IMPLICIT = /^([ \t]+)allow_implicit_invocation:.*$/m;
export const implicitDenied = (text) => /^[ \t]+allow_implicit_invocation:[ \t]*false[ \t]*$/m.test(text.match(POLICY_BLOCK)?.[1] ?? '');
// Sets that policy and keeps the rest of an upstream file; an inline policy value (policy: {}) is replaced.
export function denyImplicit(text) {
  const block = text.match(POLICY_BLOCK);
  if (block) {
    const indent = block[1].match(/^([ \t]+)\S/m)?.[1] ?? '  ';
    const body = IMPLICIT.test(block[1]) ? block[1].replace(IMPLICIT, '$1allow_implicit_invocation: false') : `${indent}allow_implicit_invocation: false\n${block[1]}`;
    return `${text.slice(0, block.index)}policy:\n${body}${text.slice(block.index + block[0].length)}`;
  }
  const rest = text.replace(/^policy:.*(\r?\n|$)/m, '');
  return `${rest}${rest && !rest.endsWith('\n') ? '\n' : ''}policy:\n  allow_implicit_invocation: false\n`;
}

// ---- edits ---------------------------------------------------------------------------------------------------------

export const mwgCliPath = (root) => posix(join(root, '.tooling', 'node', 'node_modules', 'modern-web-guidance', 'skills', 'modern-web-guidance', 'modern-web.mjs'));
const LATEST_CLI = /(?:npx(?:\.cmd)? -y |pnpx )modern-web-guidance@latest/g;

// A link to a skill of the same source that this setup does not install would dangle: keep the link text, drop the path.
export function unlinkSkills(text, names) {
  if (!names.length) return text;
  const name = `(${names.join('|')})`;
  return text.replace(new RegExp(`\\[([^\\]]+)\\]\\(\\.\\./${name}/SKILL\\.md\\)`, 'g'), '$1')
    .replace(new RegExp(`\\.\\./${name}/SKILL\\.md`, 'g'), '$1');
}

function editItem(item, stage, target, context, installed) {
  const spec = CATALOGUE[item.repo];
  const path = join(stage, item.to);
  const files = statSync(path).isFile() ? [path] : markdownFiles(path);
  for (const file of files) {
    let text = readFileSync(file, 'utf8');
    const before = text;
    const isSkillFile = item.kind === 'skill' && file === join(path, 'SKILL.md');
    // Inside a plugin (--cloud) the references resolve through the plugin root, so they stay as written.
    if (spec.egm && !target.plugin) {
      if (isSkillFile) text = rewriteEgm(text, '../../');
      else if (item.kind === 'agent') text = rewriteEgm(text, target.prefix);
      else if (item.kind === 'docs' || item.kind === 'resources') text = rewriteEgm(text, target.prefix, { bareRefs: false });
    }
    if (item.kind === 'skill') text = unlinkSkills(text, skillDirs(join(item.checkout, spec.skills)).filter((n) => !installed.has(n)));
    if (spec.pinnedCli) text = text.replace(LATEST_CLI, `node "${mwgCliPath(context.root)}"`);
    if (isSkillFile && spec.selfInvoked) {
      text = removeKey(text, 'disable-model-invocation').replace('Invoke with /i-have-adhd;', 'Use for every response to the owner, or on /i-have-adhd;');
    }
    if (text !== before) writeFileSync(file, text);
  }
}

// ---- install into one target -----------------------------------------------------------------------------------------

// A link in a source could point anywhere on the machine (a home folder, a login file), so a copied item never holds one,
// and the item itself, through every folder above it (the catalogue root such as skills/), resolves inside its checkout.
function refuseLinks(path) {
  const stat = lstatSync(path);
  if (stat.isSymbolicLink()) throw new Error(`${path} is a link; setup.mjs copies no link out of a skill source`);
  if (stat.isDirectory()) for (const entry of readdirSync(path)) refuseLinks(join(path, entry));
}
function refuseOutside(item, checkout) {
  if (!inside(realPath(item.from), realPath(checkout))) throw new Error(`${item.from} resolves outside its source ${checkout} through a link`);
}

const listFiles = (dir, base = dir) => (existsSync(dir) ? readdirSync(dir, { withFileTypes: true }) : []).flatMap((entry) =>
  entry.isDirectory() ? listFiles(join(dir, entry.name), base) : [posix(relative(base, join(dir, entry.name)))]);

// Builds the target in a staging folder (copy, edit, strip, check names), and only then writes it over the target: files
// this setup installed before and no longer installs are removed, other files in the target are left alone.
// target: { host, base, prefix, commands, plugin, stage }. Returns { files, items, skills, personas }.
export function installTarget(sources, target, context) {
  rmSync(target.stage, { recursive: true, force: true });
  mkdirSync(target.stage, { recursive: true });
  const items = sources.flatMap(({ repo, dir }) => planSource(repo, dir, target).map((item) => ({ ...item, checkout: dir })));
  const names = new Map();
  for (const item of items.filter((i) => !['docs', 'resources', 'extra'].includes(i.kind))) {
    const key = `${item.kind}:${item.name}`;
    if (names.has(key)) throw new Error(`${item.kind} ${item.name} comes from both ${names.get(key)} and ${item.repo}`);
    names.set(key, item.repo);
  }
  for (const item of items) {
    refuseOutside(item, item.checkout);
    refuseLinks(item.from);
  }
  for (const item of items) cpSync(item.from, join(target.stage, item.to), { recursive: true });
  const installed = new Set(items.filter((i) => i.kind === 'skill').map((i) => i.name));
  for (const item of items) editItem(item, target.stage, target, context, installed);
  // A Project thread ignores the skillOverrides of .claude/settings.json, so the plugin carries the owner-only mark itself.
  if (target.plugin) {
    for (const item of items.filter((i) => i.kind === 'skill' && ownerOnly(i.name, i.repo))) {
      const skill = join(target.stage, item.to, 'SKILL.md');
      writeFileSync(skill, setKey(readFileSync(skill, 'utf8'), 'disable-model-invocation', true));
    }
  }
  if (target.host === 'agents') {
    for (const item of items.filter((i) => i.kind === 'skill' && ownerOnly(i.name, i.repo))) {
      const file = join(target.stage, item.to, 'agents', 'openai.yaml');
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, denyImplicit(existsSync(file) ? readFileSync(file, 'utf8') : ''));
      const skill = join(target.stage, item.to, 'SKILL.md');
      writeFileSync(skill, setKey(readFileSync(skill, 'utf8'), 'disable-model-invocation', true));
    }
    // Claude Code tool names: Antigravity drops a persona that lists them.
    for (const item of items.filter((i) => i.kind === 'agent')) {
      const file = join(target.stage, item.to);
      writeFileSync(file, removeKey(readFileSync(file, 'utf8'), 'tools'));
    }
  }
  stripDefinitions(target.stage);
  if (target.trim) target.trim(items, target.stage);
  const kept = items.filter((item) => existsSync(join(target.stage, item.to)));
  const files = listFiles(target.stage);
  // Nothing is written or removed through a link inside the target (.claude/skills pointing at the user scope, say).
  const base = realPath(target.base);
  const escaping = [...files, ...(target.previous ?? [])].map((file) => join(target.base, file)).filter((path) => !inside(realPath(path), base));
  if (escaping.length) throw new Error(`${escaping[0]} leads outside ${target.base} through a link; nothing installed`);
  for (const file of target.previous ?? []) {
    if (!files.includes(file)) rmSync(join(target.base, file), { force: true });
  }
  pruneEmpty(target.base, target.previous ?? []);
  for (const file of files) {
    mkdirSync(dirname(join(target.base, file)), { recursive: true });
    cpSync(join(target.stage, file), join(target.base, file));
  }
  rmSync(target.stage, { recursive: true, force: true });
  return {
    files,
    skills: Object.fromEntries(kept.filter((i) => i.kind === 'skill').map((i) => [i.name, i.repo])),
    personas: Object.fromEntries(kept.filter((i) => i.kind === 'agent').map((i) => [i.name, i.repo])),
    commands: Object.fromEntries(kept.filter((i) => i.kind === 'command').map((i) => [i.name, i.repo])),
  };
}

// Remove the folders that removed files left empty, deepest first.
function pruneEmpty(base, files) {
  const dirs = [...new Set(files.flatMap((file) => {
    const parts = file.split('/').slice(0, -1);
    return parts.map((_, i) => parts.slice(0, i + 1).join('/'));
  }))].sort((a, b) => b.length - a.length);
  for (const dir of dirs) {
    const full = join(base, dir);
    if (existsSync(full) && statSync(full).isDirectory() && readdirSync(full).length === 0) rmSync(full, { recursive: true });
  }
}
