#!/usr/bin/env node
// Every line that names a symbol, class, data attribute or file: text search first, because Graphify and Serena miss HTML,
// `window.x`, computed imports and strings (45 of 60 files on 20 hard cases, text search 60; 2026-12-22).
// node scripts/tooling/uses.mjs <name> [path...]
import { execFileSync } from 'node:child_process';
import { join, matchesGlob } from 'node:path';
import { pathToFileURL } from 'node:url';
import { sourceGlobs } from '../docs/design-docs.mjs';

const MAX_LINES = 150;
// Whole-line comments only: `/** @type {any} */ (window).x = 1` is code, and so is a line starting with `*` (a product
// split over lines looks like the middle of a comment block, and a hidden use costs more than an extra line).
const COMMENT = { slash: /^\s*(\/\/|\/\*(?!.*\*\/\s*\S))/, hash: /^\s*#/, html: /^\s*<!--(?!.*-->\s*\S)/ };
const isComment = (file, text) => (/\.(sh|ps1|psm1|py|ya?ml|toml)$/.test(file) ? COMMENT.hash : /\.html$/.test(file) ? COMMENT.html : COMMENT.slash).test(text);
const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const definition = (name) => new RegExp(`(?:function\\*?|const|let|var|class)\\s+${escape(name)}(?![\\w$])|window\\)?\\.${escape(name)}\\s*=(?!=)`);

// The other spelling of a data attribute: dataset.fooBar in scripts is data-foo-bar in HTML and CSS.
export function spellings(name) {
  if (name.startsWith('data-')) return [name, `dataset.${name.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase())}`];
  return /^[a-z]+(?:[A-Z][a-z0-9]*)+$/.test(name) ? [name, `data-${name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`] : [name];
}

// { code, comments, docs }: hits { file, line, text }; docs are Markdown files { file, lines, owns }, owns = its `source:`
// globs cover a file that defines the name. `paths` narrow code and comments, never docs. Never reads what Git ignores.
export function findUses(name, { cwd = process.cwd(), paths = [] } = {}) {
  const git = (args) => execFileSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'pipe'] });
  const root = git(['rev-parse', '--show-toplevel']).trim();
  const inPaths = new Set(paths.flatMap((path) => {
    const files = git(['ls-files', '-coz', '--exclude-standard', '--full-name', '--', path]).split('\0').filter(Boolean);
    // "0 lines" for a mistyped path would read as "nobody uses it".
    if (!files.length) throw new Error(`no file matches the path ${path}`);
    return files;
  }));
  let out = '';
  try {
    out = git(['grep', '--untracked', '--no-color', '--no-column', '--full-name', '-InwFz', ...spellings(name).flatMap((s) => ['-e', s]), '--', ':/']);
  } catch (error) {
    if (error.status !== 1) throw error; // 1 = no match
  }
  const hits = [...out.matchAll(/^([^\0\n]+)\0(\d+)[\0:](.*)$/gm)].map(([, file, line, text]) => ({ file, line: Number(line), text }));
  const code = hits.filter((h) => !h.file.endsWith('.md'));
  const defining = [...new Set(code.filter((h) => definition(name).test(h.text)).map((h) => h.file))];
  const docs = [...Map.groupBy(hits.filter((h) => h.file.endsWith('.md')), (h) => h.file)].map(([file, list]) => ({
    file, lines: list.map((h) => h.line), owns: sourceGlobs(join(root, file)).some((glob) => defining.some((d) => matchesGlob(d, glob))),
  }));
  const wanted = code.filter((h) => !paths.length || inPaths.has(h.file));
  return { code: wanted.filter((h) => !isComment(h.file, h.text)), comments: wanted.filter((h) => isComment(h.file, h.text)), docs };
}

export function report(name, { code, comments, docs }) {
  const files = Map.groupBy(code, (h) => h.file);
  const out = [`CODE ${code.length} lines, ${files.size} files${spellings(name).length > 1 ? ` (also ${spellings(name)[1]})` : ''}`];
  const long = code.length > MAX_LINES;
  const bare = name.split(/\/|\.(?!(?:[cm]?js|css|html|json|ps1)$)/).pop();
  if (!code.length && bare !== name) out.push(`No line has "${name}" as written: search the bare name ${bare}`);
  for (const [file, list] of files) {
    if (long) out.push(`  ${file}: ${list.length}`);
    else out.push(file, ...list.map((h) => `  ${h.line}  ${definition(name).test(h.text) ? '[def] ' : ''}${h.text.trim().slice(0, 160)}`));
  }
  if (long) out.push(`Over ${MAX_LINES} lines, so only counts: add a path, or use Serena find_referencing_symbols to tell which ones are this symbol.`);
  if (comments.length) out.push(`COMMENTS ${comments.length}: ${comments.map((h) => `${h.file}:${h.line}`).join(', ')}`);
  out.push(`DOCS ${docs.length} files`, ...[...docs].sort((a, b) => Number(b.owns) - Number(a.owns)).map((d) => `  ${d.owns ? '[source] ' : ''}${d.file}: ${d.lines.join(', ')}`));
  return out.join('\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [name, ...paths] = process.argv.slice(2);
  if (!name || name.startsWith('-')) {
    console.error('usage: node scripts/tooling/uses.mjs <name> [path...]');
    process.exit(2);
  }
  try {
    console.log(report(name, findUses(name, { paths })));
  } catch (error) {
    console.error(`uses: ${error.message}`);
    process.exit(2);
  }
}
