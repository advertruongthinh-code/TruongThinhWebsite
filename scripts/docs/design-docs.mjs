// Living design docs (docs/designs/shared/docs-system.md R1): one folder per website part, each indexed by SITEMAP.md.
// check-docs.mjs and scripts/ci/suites.mjs read spec files and their `source:` globs through this module only.
import { existsSync, readFileSync } from 'node:fs';

export const DESIGN_AREAS = ['site', 'cms', 'shared'];

// A spec is a Markdown file directly in an area folder; SITEMAP.md and _template.md are not specs.
export const isSpec = (file) => /^docs\/designs\/(site|cms|shared)\/[^/]+\.md$/.test(file) && !/\/(SITEMAP|_template)\.md$/.test(file);

// The sync gate also covers docs/hooks.md, the architecture page and READMEs under scripts/ that list `source:` globs; they are not specs
// (no ownership of src/site/, no CI suite).
export const isSynced = (file) => isSpec(file) || (/^docs\/(hooks|architecture)\.md$/.test(file) || /^scripts\/.+\/README\.md$/.test(file));

// Path of a spec from its bare name (tests/ci-suites.json lists names), or undefined.
export const specPath = (name) => DESIGN_AREAS.map((area) => `docs/designs/${area}/${name}.md`).find((path) => existsSync(path));

const frontList = (file, key) => {
  const block = readFileSync(file, 'utf8').match(new RegExp(`^${key}:\\n((?:\\s+- .+\\n)+)`, 'm'));
  return block ? block[1].split('\n').filter(Boolean).map((line) => line.replace(/^\s+- /, '').trim()) : [];
};

// `source:` and `tests:` globs in the frontmatter of a spec file.
export const sourceGlobs = (file) => frontList(file, 'source');
export const testGlobs = (file) => frontList(file, 'tests');

// Directory READMEs (EGM Peanuts and Hay) next to the code under src/ (docs-system R12). A change to a source file needs
// its nearest README (own folder, else the closest parent up to src/) in the same branch, or a waiver line.
export const README_SOURCE = /^src\/.+\.(m?js|cjs|ts|sql)$/;
export const README_WAIVER = /^README: không đổi - (?!<)\S/m;

export function nearestReadme(file, readmes) {
  const parts = file.split('/').slice(0, -1);
  for (let depth = parts.length; depth > 1; depth -= 1) {
    const readme = `${parts.slice(0, depth).join('/')}/README.md`;
    if (readmes.has(readme)) return readme;
  }
  return null;
}

export function readmeDriftErrors(changed, readmes, body) {
  if (README_WAIVER.test(body)) return [];
  const stale = new Map();
  for (const file of changed.filter((f) => README_SOURCE.test(f))) {
    const readme = nearestReadme(file, readmes);
    if (readme && !changed.includes(readme)) stale.set(readme, [...(stale.get(readme) ?? []), file]);
  }
  return [...stale].map(([readme, files]) => `readme drift: ${files.join(', ')} changed but ${readme} did not; update the README (Interface, Invariants, Side Effects) or add this line, alone and unformatted, to a commit message on this branch or the PR body: README: không đổi - <lý do>`);
}
