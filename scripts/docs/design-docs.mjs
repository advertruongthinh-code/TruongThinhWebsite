// Living design docs (docs/designs/shared/docs-system.md R1): one folder per website part, each indexed by SITEMAP.md.
// check-docs.mjs and scripts/ci/suites.mjs read spec files and their `source:` globs through this module only.
import { existsSync, readFileSync } from 'node:fs';

export const DESIGN_AREAS = ['site', 'cms', 'shared'];

// A spec is a Markdown file directly in an area folder; SITEMAP.md and _template.md are not specs.
export const isSpec = (file) => /^docs\/designs\/(site|cms|shared)\/[^/]+\.md$/.test(file) && !/\/(SITEMAP|_template)\.md$/.test(file);

// Path of a spec from its bare name (tests/ci-suites.json lists names), or undefined.
export const specPath = (name) => DESIGN_AREAS.map((area) => `docs/designs/${area}/${name}.md`).find((path) => existsSync(path));

// `source:` globs in the frontmatter of a spec file.
export const sourceGlobs = (file) => {
  const block = readFileSync(file, 'utf8').match(/^source:\n((?:\s+- .+\n)+)/m);
  return block ? block[1].split('\n').filter(Boolean).map((line) => line.replace(/^\s+- /, '').trim()) : [];
};
