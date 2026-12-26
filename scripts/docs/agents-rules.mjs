// AGENTS.md rules a machine can check (docs/designs/shared/docs-system.md R11). Pure functions: callers pass file lists and a reader.
// Repo paths are POSIX on every OS (git output), so a Windows run (PC runner) resolves them the same way.
import { readFileSync } from 'node:fs';
import { posix } from 'node:path';
import { SECRET_FILE } from '../tooling/pre-tool-guard.mjs';

export * from './issue-pr-rules.mjs';

const { dirname, join, normalize } = posix;

const TEXT = /\.([mc]?[jt]sx?|css|html|md|json|ya?ml|toml|sh|ps1|psm1|py|txt|svg)$/i;
export const CODE = /\.([mc]?[jt]sx?|css|html|ya?ml|toml|sh|ps1|psm1|py)$/i;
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

// The static site never loads CMS code: src/site, the staging HUD (src/staging-hud) and the site build (scripts/site) may not
// import src/worker, src/admin or src/db. The shared core src/cms runs in the browser, the Worker and Node, so it imports none of those, no node: module and no package
// (CMS React design, ops#16).
const CMS_ONLY = /^src\/(worker|admin|db)\//;
export function cmsImportErrors(files, read) {
  const errors = [];
  for (const file of files.filter((f) => /^(src\/site|src\/staging-hud|scripts\/site|src\/cms)\//.test(f) && /\.([mc]?[jt]sx?|html)$/.test(f))) {
    const core = file.startsWith('src/cms/');
    for (const [, spec] of read(file).matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*|\bsrc=)["']([^"']+)["']/g)) {
      const target = spec.startsWith('.') ? normalize(join(dirname(file), spec)) : spec.replace(/^\//, '');
      if (CMS_ONLY.test(target)) errors.push(`cms import: ${file} loads ${spec}; ${core ? 'the shared core src/cms never uses CMS-only code' : 'static pages never use CMS code'} (AGENTS.md)`);
      else if (core && !/^[./]/.test(spec)) errors.push(`cms import: ${file} loads ${spec}; the shared core src/cms also runs in the browser and the Worker, so it imports no node: module and no package`);
    }
  }
  return errors;
}

// Stored XSS in the CMS: ESLint bans raw HTML in src/admin .js and .mjs but does not parse TypeScript or JSX, so those files are read here.
const RAW_HTML = /\b(innerHTML|outerHTML|srcdoc|srcDoc|insertAdjacentHTML|dangerouslySetInnerHTML)\b/;
export function adminHtmlErrors(files, read) {
  return files.filter((f) => /^src\/admin\/.*\.([mc]?tsx?|[mc]?jsx)$/.test(f)).flatMap((file) => read(file).split('\n').flatMap((line, i) => {
    const hit = RAW_HTML.exec(line);
    return hit ? [`admin html: ${file}:${i + 1}: ${hit[1]}; text enters the CMS page as React children or a text node, never as HTML`] : [];
  }));
}

// New Markdown files carry a descriptive slug: lowercase words joined by hyphens, no code prefix (F1, R4, P13) and no date.
const UPPER_NAMES = new Set(['README.md', 'AGENTS.md', 'CLAUDE.md', 'SKILL.md', 'STATE.md', 'DESIGN.md', 'PRODUCT.md', 'TOOLING.md', 'CHANGELOG.md', 'SITEMAP.md']);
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

// SSoT (AGENTS.md "SSoT"): this repository holds the product only. Decisions (ADR) and work state live in the ops repository's issues.
const OFF_SSOT = [/^docs\/decisions\//, /^docs\/STATE\.md$/, /^docs\/operations\//];
export function ssotPathErrors(files) {
  return files.filter((f) => OFF_SSOT.some((re) => re.test(f)))
    .map((f) => `ssot: ${f} belongs in an issue of the ops repository (ADR, work state), not in this repository; rules go in AGENTS.md, runbooks in the README next to their code (AGENTS.md SSoT)`);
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

// Secrets without environments (scripts/tooling/pc-ci/README.md "Secret"): a private repo on GitHub Free ignores environment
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
    const fail = (what) => errors.push(`secret rule: ${file} runs on pull_request and ${what}; move that job to a workflow without a PR trigger (scripts/tooling/pc-ci/README.md)`);
    for (const name of new Set([...code.matchAll(/\bsecrets\.([A-Za-z_][A-Za-z0-9_]*)/g)].map((m) => m[1]))) fail(`names secrets.${name}`);
    if (/\bsecrets\b(?!\.[A-Za-z_]|:)/.test(code)) fail('reads secrets as a whole or by index');
    if (file !== '.github/workflows/ci.yml' && /\bsecrets:\s*inherit\b/.test(code)) fail('passes secrets: inherit; only ci.yml may');
  }
  return errors;
}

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

// Skip ratchet (docs-system.md R11, #1671): a branch adds no more skipped or todo tests (in test files) and debt markers
// (in any code file) than it removes, unless the PR body or a commit message has a line `Skip: <lý do>`.
// `files`: the branch's changed files, renames off so a moved test nets to zero; `before`, `after`: file to text ('' when absent).
const ratchetFile = (f) => CODE.test(f) || /\.[jt]sx$/i.test(f);
const TEST_FILE = /(^|\/)tests?\/|\.(test|spec|e2e)\.[cm]?[jt]sx?$/;
// node:test `{ skip: <reason or condition> }`, not a pagination `{ skip: 10 }` or `skip: false`.
const SKIP = /\.(skip|skipIf|todo|fixme)\(|\b(test|it|describe)\.skip\b|\bskip:\s*(?!\d|false\b)\S/;
const ratchetCount = (file, text) => markers(file, text).length + (TEST_FILE.test(file) ? text.split('\n').filter((l) => SKIP.test(l)).length : 0);
export function skipRatchetErrors(files, before, after, body) {
  if (/^Skip: (?!<)\S/m.test(body)) return [];
  const net = files.filter(ratchetFile).reduce((n, f) => n + ratchetCount(f, after(f)) - ratchetCount(f, before(f)), 0);
  return net > 0 ? [`skip ratchet: this branch adds ${net} more skipped tests or debt markers than it removes; remove them or add this line, alone and unformatted, to the PR body or a commit message: Skip: <lý do>`] : [];
}

// Cards are issues of this repository (AGENTS.md "Card, label, board"). A PR names its card with a line
// `Card: <issue link>`, or `Card: chờ tạo` when the issue cannot be created yet.
export const CARD_REPO = 'advertruongthinh-code/TruongThinhWebsite';
// Until 2026-12-12 cards lived in a separate ops repository (owner: "Chuyển rồi xóa"); every card moved here with a new
// number. OPS_CARD_MAP maps each old number to the new one, so an `ops#<n>` note or an old `Card:` link still resolves.
export const OPS_CARD_MAP = JSON.parse(readFileSync(new URL('../../scripts/docs/ops-card-map.json', import.meta.url), 'utf8'));
const OPS_REPO = 'advertruongthinh-code/TruongThinhWebsite-ops';
const REPOS = `(${CARD_REPO}|${OPS_REPO})`;
// Light work needs no card (AGENTS.md "Mức việc", owner 2026-12-15): Markdown only, outside specs, runbooks, the Design
// System, product truth, agent rules and published content under src/. An empty list is not light. Case is ignored: the
// PC's file system would load `.Claude/` as `.claude/`.
const HEAVIER_DOC = /^docs\/hooks\.md$|^scripts\/.+\/README\.md$|^tests\/README\.md$|^(docs\/designs|design-system|\.claude|\.agents|\.codex|\.impeccable)\/|^src\/(?!.*README\.md$)|(^|\/)(AGENTS|CLAUDE|SKILL)\.md$|^(docs\/architecture|PRODUCT|DESIGN)\.md$/i;
// Heavy tier (AGENTS.md Routing `tiers.heavy`): gates, hooks, workflows, migrations, auth, deploy and secret handling. The
// handoff gate (HK23) and its Stop reminder use it.
const HEAVY_FILE = /^(scripts\/(ci|docs)\/|tests\/ci-suites\.json$|\.github\/workflows\/|scripts\/tooling\/(hooks\/|pc-ci\/|pre-tool-guard\.mjs$|guard-config\.json$|cloud-setup\.sh$)|\.(claude|codex|agents)\/(settings|hooks)\.json$|src\/db\/migrations\/|src\/worker\/auth\.mjs$|wrangler[^/]*\.toml$|scripts\/cms\/[^/]*deploy)/i;
export const isHeavyFile = (file) => HEAVY_FILE.test(file);
export const isLightChange = (files) => files.length > 0 && files.every((f) => f.endsWith('.md') && !HEAVIER_DOC.test(f));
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
// or rewrites a test assertion (a rewrite outside tests/tooling/ may say why with a line `Test đổi: <reason>`, #1668),
// needs the owner's own words: a line `Owner đổi: <link to his message>`, or for an ok given
// in the agent chat (owner 2026-12-13) `Owner đổi: chat <date> "<his words verbatim>"`.
// Sentences are compared whole and trimmed, so a moved sentence or a re-indented assertion passes.
const OWNER_DATE = /owner[^)\n]{0,40}?20\d\d-\d\d-\d\d/i;
const ASSERTION = /\b(assert(\.\w+)?|expect)\s*\(/;
const TEST_REASON = /^Test đổi: (?!<)\S/m;
const sentences = (lines) => new Set(lines.flatMap((l) => l.split(/(?<=[.;:])\s+/)).map((s) => s.trim()).filter(Boolean));
// Link targets are paths, not the owner's words: a sentence whose only change is where a link points (a moved file) is kept.
const unlinked = (sentence) => sentence.replace(/\]\([^)\s]*\)/g, '](...)');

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
  if (/^Owner đổi: (https?:\/\/\S+|chat 20\d\d-\d\d-\d\d "[^"\n]+")/m.test(body)) return [];
  const errors = [];
  for (const { file, removed, added } of diffs) {
    if (/^docs\/designs\/.*\.md$/.test(file)) {
      const kept = new Set([...sentences(added)].map(unlinked));
      for (const s of sentences(removed)) {
        if (OWNER_DATE.test(s) && !kept.has(unlinked(s))) errors.push(`owner lock: ${file} drops or rewrites an owner decision: "${s.slice(0, 160)}"`);
      }
    } else if (/^tests\/.*\.[mc]?[jt]sx?$/.test(file)) {
      const gone = [...new Set(removed.filter((l) => ASSERTION.test(l)).map((l) => l.trim()))].filter((l) => !added.some((a) => a.trim() === l));
      const quoted = gone.map((l) => `"${l.slice(0, 100)}"`).join(', ');
      if (gone.length && !added.some((l) => ASSERTION.test(l))) errors.push(`owner lock: ${file} deletes assertions and adds none: ${quoted}`);
      // A rewritten assertion can be a weaker one (#1668): it needs a reason, and a gate test (tests/tooling/) the owner's words.
      else if (gone.length && (file.startsWith('tests/tooling/') || !TEST_REASON.test(body))) {
        errors.push(`owner lock: ${file} rewrites assertions: ${quoted}${file.startsWith('tests/tooling/') ? '; a gate test needs Owner đổi' : '; if the test changed on purpose add the line: Test đổi: <lý do>'}`);
      }
    }
  }
  const ask = '; show the owner the old and new text, and after he says ok in his own words add the line: Owner đổi: <link to his message>, or for an ok in chat: Owner đổi: chat <YYYY-MM-DD> "<his words verbatim>"';
  return errors.map((e) => e + ask);
}

// Unticked task-list steps of an issue body.
export const openSteps = (markdown) => (markdown ?? '').split(/\r?\n/).filter((l) => /^\s*[-*] \[ \] /.test(l)).length;
