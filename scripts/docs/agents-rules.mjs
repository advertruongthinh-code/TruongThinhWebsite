// AGENTS.md rules a machine can check (docs/specs/docs-system.md R11). Pure functions: callers pass file lists and a reader.
// Repo paths are POSIX on every OS (git output), so a Windows run (PC runner) resolves them the same way.
import { readFileSync } from 'node:fs';
import { matchesGlob, posix } from 'node:path';
import { SECRET_FILE } from '../tooling/pre-tool-guard.mjs';

export * from './issue-pr-rules.mjs';

const { dirname, join, normalize } = posix;

const TEXT = /\.(m?js|cjs|tsx?|css|html|md|json|ya?ml|toml|sh|ps1|psm1|py|txt|svg)$/i;
export const CODE = /\.(m?js|cjs|tsx?|css|html|ya?ml|toml|sh|ps1|psm1|py)$/i;
const HASH_COMMENT = /\.(ya?ml|toml|sh|ps1|psm1|py)$/i;
// Pictographs and dingbats; plain symbols such as arrows or the check mark in box-drawing are not emoji.
export const EMOJI = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B50}\u{2B55}\u{FE0F}]/u;
const VI_LETTER = /[àáảãạăằắẳẵặâầấẩẫậđèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵ]/i;

// The PR description counts too: Claude Code's default PR attribution line carries an emoji (ops#27). Commit messages are
// left out: a pushed message cannot be fixed without a rebase, which AGENTS.md forbids, so the PR would stay red.
export const bodyEmojiErrors = (body) => (EMOJI.test(body)
  ? ['emoji: the PR description has emoji; edit it: AGENTS.md bans emoji, drop the default "Generated with Claude Code" icon too']
  : []);

export function emojiErrors(files, read) {
  const errors = [];
  for (const file of files.filter((f) => TEXT.test(f) && f !== 'pnpm-lock.yaml')) {
    read(file).split('\n').forEach((line, i) => {
      if (EMOJI.test(line)) errors.push(`emoji: ${file}:${i + 1}: AGENTS.md bans emoji; write plain words`);
    });
  }
  return errors;
}

// Comment text of each line: whole-line comments, block comment bodies and trailing comments.
function comments(file, text) {
  const hash = HASH_COMMENT.test(file);
  const out = [];
  let block = false;
  text.split('\n').forEach((line, i) => {
    const s = line.trim();
    let body = null;
    if (block) {
      body = line;
      if (/\*\/|-->/.test(line)) block = false;
    } else if (/^(\/\/|\/\*|\*|<!--)/.test(s) || (hash && s.startsWith('#'))) {
      body = s;
      block = (s.startsWith('/*') && !s.includes('*/')) || (s.startsWith('<!--') && !s.includes('-->'));
    } else {
      body = line.match(/\s\/\/\s(.*)$/)?.[1] ?? (hash ? line.match(/\s#\s(.*)$/)?.[1] : null) ?? line.match(/\/\*(.*?)\*\//)?.[1] ?? null;
    }
    if (body) out.push([i + 1, body]);
  });
  return out;
}

// A comment is Vietnamese prose when, after dropping quoted UI copy, at least 3 words and 30% of words carry Vietnamese letters.
// Quoting a Vietnamese label or name inside an English comment stays allowed (AGENTS.md: UI text is not code).
export function isVietnameseProse(comment) {
  const words = comment.replace(/"[^"]*"|`[^`]*`|“[^”]*”/g, ' ').split(/[^\p{L}]+/u).filter(Boolean);
  const vi = words.filter((w) => VI_LETTER.test(w)).length;
  return vi >= 3 && vi / words.length >= 0.3;
}

export function commentLanguageErrors(files, read) {
  const errors = [];
  for (const file of files.filter((f) => CODE.test(f) && !f.startsWith('design-system/'))) {
    for (const [line, body] of comments(file, read(file))) {
      if (isVietnameseProse(body)) errors.push(`comment language: ${file}:${line}: code comments are English (AGENTS.md); quote Vietnamese UI copy inside an English sentence`);
    }
  }
  return errors;
}

// Every `source:` glob of a spec names at least one tracked file, so a rename cannot drop a file out of its spec's sync gate
// (docs-system.md R11). SPEC_SOURCE_PLANNED lists globs for folders a spec plans before they exist.
const SPEC_SOURCE_PLANNED = ['src/admin/media/**'];
export function specSourceErrors(specs, tracked) {
  return specs.flatMap(({ file, globs }) => globs
    .filter((glob) => !SPEC_SOURCE_PLANNED.includes(glob) && !tracked.some((f) => matchesGlob(f, glob)))
    .map((glob) => `spec source: ${file} lists source "${glob}" but no tracked file matches it; fix the glob after a rename or move`));
}

// The static site never loads CMS code: src/site and the site build (scripts/site) may not import src/worker, src/admin or
// src/db. The shared core src/cms runs in the browser, the Worker and Node, so it imports none of those and no node: module
// (CMS React design, ops#16).
const CMS_ONLY = /^src\/(worker|admin|db)\//;
export function cmsImportErrors(files, read) {
  const errors = [];
  for (const file of files.filter((f) => /^(src\/site|scripts\/site|src\/cms)\//.test(f) && /\.(m?js|cjs|tsx?|html)$/.test(f))) {
    const core = file.startsWith('src/cms/');
    for (const [, spec] of read(file).matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*|\bsrc=)["']([^"']+)["']/g)) {
      const target = spec.startsWith('.') ? normalize(join(dirname(file), spec)) : spec.replace(/^\//, '');
      if (CMS_ONLY.test(target)) errors.push(`cms import: ${file} loads ${spec}; ${core ? 'the shared core src/cms never uses CMS-only code' : 'static pages never use CMS code'} (AGENTS.md)`);
      else if (core && spec.startsWith('node:')) errors.push(`cms import: ${file} loads ${spec}; the shared core src/cms also runs in the browser and the Worker, so it never imports node: modules`);
    }
  }
  return errors;
}

// New Markdown files carry a descriptive slug: lowercase words joined by hyphens, no code prefix (F1, R4, P13) and no date.
const UPPER_NAMES = new Set(['README.md', 'AGENTS.md', 'CLAUDE.md', 'SKILL.md', 'STATE.md', 'DESIGN.md', 'PRODUCT.md', 'TOOLING.md', 'CHANGELOG.md']);
export function markdownNameErrors(addedFiles) {
  const errors = [];
  for (const file of addedFiles.filter((f) => f.endsWith('.md'))) {
    const name = file.split('/').pop();
    if (UPPER_NAMES.has(name) || name.startsWith('_')) continue;
    const parts = name.slice(0, -3).split('-');
    const bad = !/^[a-z0-9]+(-[a-z0-9]+)*\.md$/.test(name) || /^[a-z]?\d+[a-z]?$/.test(parts[0]) || /\d{4}/.test(name);
    if (bad) errors.push(`markdown name: ${file}: use a descriptive lowercase slug without code or date (AGENTS.md)`);
  }
  return errors;
}

// Every site image master has a row in docs/operations/png-goc.csv naming the approved AI PNG it came from
// (agent-rule-ad-images.md "PNG gốc"). Old rows may leave png empty (known gap from the audit); a master added
// by this branch needs png and sha256, unless the PR states why it has no AI PNG.
const SIZE_VARIANT = /-(240|480|960|1600)\.webp$/;
export const isImageMaster = (f) => /^src\/site\/assets\/content\/.+\.(webp|jpg|png)$/.test(f) && !SIZE_VARIANT.test(f);
export const masterKey = (f) => f.replace(/^src\/site\/assets\/content\//, '').replace(/\.(webp|jpg|png)$/, '');

export function pngOriginErrors(masters, addedMasters, csvText, body) {
  const rows = new Map(csvText.split('\n').slice(1).filter(Boolean).map((line) => {
    const [anh, png = '', sha256 = ''] = line.split(',');
    return [anh, { png, sha256 }];
  }));
  const errors = [];
  for (const key of new Set(masters.map(masterKey))) {
    if (!rows.has(key)) errors.push(`png goc: ${key} has no row in docs/operations/png-goc.csv (anh,png,sha256)`);
  }
  const waived = /^PNG gốc: không có - (?!<)\S/m.test(body);
  for (const key of new Set(addedMasters.map(masterKey))) {
    const row = rows.get(key);
    if (row && !(row.png && /^[0-9a-f]{64}$/.test(row.sha256)) && !waived) {
      errors.push(`png goc: new image ${key} needs the approved AI PNG path and its sha256 in docs/operations/png-goc.csv, or this line in the PR body: PNG gốc: không có - <lý do>`);
    }
  }
  return errors;
}

// SSoT (AGENTS.md "SSoT"): this repository holds the product only. Decisions (ADR) and work state live in the ops repository's issues.
const OFF_SSOT = [/^docs\/decisions\//, /^docs\/STATE\.md$/];
export function ssotPathErrors(files) {
  return files.filter((f) => OFF_SSOT.some((re) => re.test(f)))
    .map((f) => `ssot: ${f} belongs in an issue of the ops repository (ADR, work state), not in this repository (AGENTS.md SSoT)`);
}

// Secrets never enter Git: env files, keytabs, private keys, real databases (AGENTS.md SSoT).
export function secretFileErrors(files) {
  return files.filter((f) => SECRET_FILE.test(f)).map((f) => `secret file: ${f} is tracked; remove it from Git and rotate the secret if it was real`);
}

// Token shapes anchored on length so ordinary words (kiosk-posm, --mask-x) never match. The value is never printed.
const SECRET_TEXT = [
  ['OpenAI-style key', /\bsk-[A-Za-z0-9_-]{20,}/],
  ['AWS key', /\bAKIA[0-9A-Z]{16}\b/],
  ['GitHub token', /\b(ghp|gho|ghs|ghu|ghr)_[A-Za-z0-9]{30,}|\bgithub_pat_[A-Za-z0-9_]{30,}/],
  ['Cloudflare token', /\bcfat_[A-Za-z0-9_-]{20,}/],
  ['integration token', /\b(ntn|secret)_[A-Za-z0-9]{40,}/],
  ['Slack token', /\bxox[abpr]-[A-Za-z0-9-]{20,}/],
  ['private key', /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
];
export function secretTextErrors(files, read) {
  const errors = [];
  for (const file of files.filter((f) => TEXT.test(f) && f !== 'pnpm-lock.yaml')) {
    read(file).split('\n').forEach((line, i) => {
      const hit = SECRET_TEXT.find(([, re]) => re.test(line));
      if (hit) errors.push(`secret text: ${file}:${i + 1}: looks like a ${hit[0]}; never commit secrets (value not shown)`);
    });
  }
  return errors;
}

// Secrets without environments (docs/operations/pc-ci.md "Secret"): a private repo on GitHub Free ignores environment
// secrets, so any job can read every repo secret. A workflow triggered by pull_request or pull_request_target names no
// secret; of those workflows only ci.yml may pass `secrets: inherit` (its content-deploy job and the old deploy jobs).
// Fails safe: comments drop out, any form of the `on:` block (map at any indent, flow style, list) with a pull_request
// word counts as a PR trigger, and any use of `secrets` other than `secrets.NAME`, a `secrets:` key or `secrets: inherit`
// (toJSON(secrets), secrets['X']) is an error.
const hasPrTrigger = (code) => /\bpull_request(_target)?\b/.test(code.match(/^(?:on|"on"|'on'|true):(.*(?:\n(?:[ \t].*|[ \t]*)$)*)/m)?.[1] ?? '');
export function secretWorkflowErrors(files, read) {
  const errors = [];
  for (const file of files.filter((f) => /^\.github\/workflows\/[^/]+\.ya?ml$/.test(f))) {
    const code = read(file).replace(/(^|\s)#.*$/gm, '$1');
    if (!hasPrTrigger(code)) continue;
    const fail = (what) => errors.push(`secret rule: ${file} runs on pull_request and ${what}; move that job to a workflow without a PR trigger (docs/operations/pc-ci.md)`);
    for (const name of new Set([...code.matchAll(/\bsecrets\.([A-Za-z_][A-Za-z0-9_]*)/g)].map((m) => m[1]))) fail(`names secrets.${name}`);
    if (/\bsecrets\b(?!\.[A-Za-z_]|:)/.test(code)) fail('reads secrets as a whole or by index');
    if (file !== '.github/workflows/ci.yml' && /\bsecrets:\s*inherit\b/.test(code)) fail('passes secrets: inherit; only ci.yml may');
  }
  return errors;
}
// Paths whose PR gets the hold label (Owner gate, static-release R10, owner 2026-12-10 ops#77): CMS code, workflows and the
// files that guard secrets or the gate itself. The agent removes hold itself once the work is done; no review is needed.
export const OWNER_REVIEW = /^(src\/(worker|admin|db|cms)\/|scripts\/cms\/|\.github\/workflows\/|\.codex\/|(wrangler[^/]*\.toml|\.claude\/settings\.json|\.agents\/hooks\.json|scripts\/ci\/(owner-gate|merge-gate)\.mjs|scripts\/docs\/(agents-rules|check-docs)\.mjs|scripts\/tooling\/pc-ci\/[^/]+\.(psm?1|mjs)|\.worktreeinclude|scripts\/tooling\/pre-tool-guard\.mjs)$)/;
// Debt markers (docs-system.md R11): a comment that starts with the marker word,
// old style included, written as `<marker> <limit>, <when to come back>`. Only comment lines of code files count.
const MARKER = /^(?:\/\/|\/\*+|\*|#|<!--)?\s*(shortcut|ponytail):\s*(.*)$/;
const markers = (file, text) => comments(file, text).map(([line, body]) => [line, body.trim().match(MARKER)]).filter(([, m]) => m);
// Text on both sides of the first comma; indexOf keeps it linear on long lines.
const hasComeBack = (rest) => {
  const comma = rest.indexOf(',');
  return comma > 0 && rest.slice(0, comma).trim() !== '' && rest.slice(comma + 1).trim() !== '';
};
export function debtMarkerFiles(files, read) {
  return files.filter((f) => CODE.test(f) && markers(f, read(f)).length);
}
// `added`: Map of file to the Set of line numbers this branch added or changed.
export function debtMarkerErrors(files, read, added) {
  const errors = [];
  for (const file of files.filter((f) => CODE.test(f) && added.get(f)?.size)) {
    for (const [line, m] of markers(file, read(file))) {
      if (added.get(file).has(line) && !hasComeBack(m[2])) errors.push(`debt marker: ${file}:${line}: write "${m[1]}: <limit>, <when to come back>" (docs-system.md R11)`);
    }
  }
  return errors;
}

// Cards are issues of this repository (docs/operations/issue-tracking.md). A PR names its card with a line
// `Card: <issue link>`, or `Card: chờ tạo` when the issue cannot be created yet.
export const CARD_REPO = 'advertruongthinh-code/TruongThinhWebsite';
// Until 2026-12-12 cards lived in a separate ops repository (owner: "Chuyển rồi xóa"); every card moved here with a new
// number. OPS_CARD_MAP maps each old number to the new one, so an `ops#<n>` note or an old `Card:` link still resolves.
export const OPS_CARD_MAP = JSON.parse(readFileSync(new URL('../../docs/operations/ops-card-map.json', import.meta.url), 'utf8'));
const OPS_REPO = 'advertruongthinh-code/TruongThinhWebsite-ops';
const REPOS = `(${CARD_REPO}|${OPS_REPO})`;
export const CARD_LINE = new RegExp(String.raw`^Card: (https://github\.com/${REPOS}/issues/(\d+)\b\S*|chờ tạo)`, 'm');

// The issue number of the PR's `Card:` line (close-card.mjs), or null for `Card: chờ tạo`. An old ops link gives the moved
// card's number, never this repository's issue that happens to carry the old number.
// A real link anywhere wins over an earlier `Card: chờ tạo` (the PR body may lag behind a backfilled commit message).
const CARD_LINKS = new RegExp(String.raw`^Card: https://github\.com/${REPOS}/issues/(\d+)\b`, 'gm');
export function cardId(body) {
  for (const [, repo, number] of body.matchAll(CARD_LINKS)) {
    const id = repo === CARD_REPO ? number : OPS_CARD_MAP[number];
    if (id) return String(id);
  }
  return null;
}

// Owner decisions stay put (owner 2026-11-22): a PR that drops or rewrites a spec sentence carrying an owner date, or deletes
// a test assertion without adding one in the same file, needs the owner's own words: a line `Owner đổi: <link to his message>`.
// Sentences are compared whole and trimmed, so a moved sentence or a re-indented assertion passes.
const OWNER_DATE = /owner[^)\n]{0,40}?20\d\d-\d\d-\d\d/i;
const ASSERTION = /\b(assert(\.\w+)?|expect)\s*\(/;
const sentences = (lines) => new Set(lines.flatMap((l) => l.split(/(?<=[.;:])\s+/)).map((s) => s.trim()).filter(Boolean));

export function diffLines(diff) {
  const removed = [];
  const added = [];
  let header = true;
  for (const line of diff.split('\n')) {
    if (line.startsWith('@@')) header = false;
    else if (header) continue;
    else if (line.startsWith('-')) removed.push(line.slice(1));
    else if (line.startsWith('+')) added.push(line.slice(1));
  }
  return { removed, added };
}

export function ownerLockErrors(diffs, body) {
  if (/^Owner đổi: https?:\/\/\S+/m.test(body)) return [];
  const errors = [];
  for (const { file, removed, added } of diffs) {
    if (/^docs\/specs\/.*\.md$/.test(file)) {
      const kept = sentences(added);
      for (const s of sentences(removed)) {
        if (OWNER_DATE.test(s) && !kept.has(s)) errors.push(`owner lock: ${file} drops or rewrites an owner decision: "${s.slice(0, 160)}"`);
      }
    } else if (/^tests\/.*\.(m?js|cjs|tsx?)$/.test(file)) {
      const gone = [...new Set(removed.filter((l) => ASSERTION.test(l)).map((l) => l.trim()))].filter((l) => !added.some((a) => a.trim() === l));
      if (gone.length && !added.some((l) => ASSERTION.test(l))) errors.push(`owner lock: ${file} deletes assertions and adds none: ${gone.map((l) => `"${l.slice(0, 100)}"`).join(', ')}`);
    }
  }
  const ask = '; show the owner the old and new text, and after he says ok in his own words add the line: Owner đổi: <link to his message>';
  return errors.map((e) => e + ask);
}

// Unticked task-list steps of an issue body.
export const openSteps = (markdown) => (markdown ?? '').split(/\r?\n/).filter((l) => /^\s*[-*] \[ \] /.test(l)).length;
