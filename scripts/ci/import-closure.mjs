// Static import closure of one or more entry files (scripts/tooling/pc-ci/README.md): relative `import ... from`, `export ... from`,
// bare `import '...'`, `import('...')` with a literal and `require('...')`, followed file by file. Builtins (node:fs, path)
// are dropped; any other specifier is an npm package and is reported, not followed. Used by the deploy paths test and by
// install-tasks.ps1, which pins merge-gate.mjs with its closure and stops when a package or an unresolved import shows up.
// `data` lists the files a module of the closure reads next to itself, `new URL('<relative path>', import.meta.url)`, that
// exist as files (agents-rules.mjs reads scripts/docs/ops-card-map.json): install-tasks.ps1 pins them too.
//   node scripts/ci/import-closure.mjs [--root <dir>] [--no-packages] <entry>...
import { existsSync, readFileSync, statSync } from 'node:fs';
import { isBuiltin } from 'node:module';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

const SPECIFIER = /\b(?:import|export)\s[^'";]*?\bfrom\s*['"]([^'"]+)['"]|\bimport\s*\(?\s*['"]([^'"]+)['"]|\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)/g;
const EXTENSIONS = ['', '.mjs', '.js', '.cjs', '/index.mjs', '/index.js'];
const DATA = /\bnew\s+URL\(\s*['"](\.{1,2}\/[^'"]+)['"]\s*,\s*import\.meta\.url\s*\)/g;

const packageName = (spec) => spec.split('/').slice(0, spec.startsWith('@') ? 2 : 1).join('/');

function resolveFile(from, spec) {
  const base = resolve(dirname(from), spec);
  return EXTENSIONS.map((ext) => base + ext).find((file) => existsSync(file) && statSync(file).isFile());
}

export function importClosure(entries, { root = process.cwd() } = {}) {
  const rel = (file) => relative(root, file).split(sep).join('/');
  const files = new Set();
  const packages = new Set();
  // A relative specifier with no file behind it: usually browser code inside a string (tests/site/harness.mjs).
  const unresolved = new Set();
  const data = new Set();
  const queue = entries.map((entry) => resolve(root, entry));
  while (queue.length) {
    const file = queue.pop();
    if (files.has(file)) continue;
    files.add(file);
    // Comments drop out first, so an import written in a comment is not followed.
    const code = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '$1');
    for (const match of code.matchAll(SPECIFIER)) {
      // A query or hash (./worker.mjs?inner) names the same file.
      const spec = (match[1] ?? match[2] ?? match[3]).replace(/[?#].*$/, '');
      if (spec.startsWith('.')) {
        const hit = resolveFile(file, spec);
        if (hit) queue.push(hit);
        else unresolved.add(`${rel(file)}: ${spec}`);
      } else if (!isBuiltin(spec)) packages.add(packageName(spec));
    }
    for (const [, spec] of code.matchAll(DATA)) {
      const target = resolve(dirname(file), spec.replace(/[?#].*$/, ''));
      if (existsSync(target) && statSync(target).isFile()) data.add(target);
    }
  }
  return {
    files: [...files].map(rel).sort(), packages: [...packages].sort(), unresolved: [...unresolved].sort(),
    data: [...data].filter((file) => !files.has(file)).map(rel).sort(),
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const rootAt = args.indexOf('--root');
  const root = rootAt >= 0 ? args.splice(rootAt, 2)[1] : process.cwd();
  const strict = args.includes('--no-packages');
  const result = importClosure(args.filter((a) => a !== '--no-packages'), { root: join(root) });
  console.log(JSON.stringify(result));
  if (strict && (result.packages.length || result.unresolved.length)) {
    console.error(`import-closure: npm packages or unresolved imports in the closure: ${[...result.packages, ...result.unresolved].join(', ')}`);
    process.exitCode = 1;
  }
}
