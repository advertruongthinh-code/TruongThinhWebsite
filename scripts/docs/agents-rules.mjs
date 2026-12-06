// AGENTS.md rules a machine can check (docs/specs/docs-system.md R11). Pure functions: callers pass file lists and a reader.
import { dirname, join, normalize } from 'node:path';
import { SECRET_FILE } from '../tooling/pre-tool-guard.mjs';
import { headingSections, PLAN_HEADING, sectionContent, taskItems } from './issue-pr-rules.mjs';

export * from './issue-pr-rules.mjs';

const TEXT = /\.(m?js|cjs|ts|css|html|md|json|ya?ml|toml|sh|ps1|psm1|py|txt|svg)$/i;
export const CODE = /\.(m?js|cjs|ts|css|html|ya?ml|toml|sh|ps1|psm1|py)$/i;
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

// The static site never loads CMS code: src/site may not import src/worker, src/admin or src/db.
export function cmsImportErrors(files, read) {
  const errors = [];
  for (const file of files.filter((f) => f.startsWith('src/site/') && /\.(m?js|cjs|html)$/.test(f))) {
    for (const [, spec] of read(file).matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*|\bsrc=)["']([^"']+)["']/g)) {
      const target = spec.startsWith('.') ? normalize(join(dirname(file), spec)) : spec.replace(/^\//, '');
      if (/^src\/(worker|admin|db)\//.test(target)) errors.push(`cms import: ${file} loads ${spec}; static pages never use CMS code (AGENTS.md)`);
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

// A PR that changes site source states its screenshot QA: a filled `Ảnh QA` line, or why there is none.
export function qaLineErrors(changedFiles, body) {
  const ui = changedFiles.some((f) => f.startsWith('src/site/') && !f.endsWith('.md'));
  if (!ui) return [];
  const line = body.match(/^Ảnh QA[^:\n]*:[ \t]*(.*)$/m)?.[1]?.trim() ?? '';
  if (line && !line.startsWith('<')) return [];
  return ['qa line: the PR changes src/site/ but has no filled line "Ảnh QA (UI): <links or measures at 384, 768, 1024, 1280, 1440, 1920>" (or "Ảnh QA (UI): không đổi UI - <lý do>")'];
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
// secret, except docs.yml reading OPS_TOKEN_READ until the cards move into this repo; of those workflows only ci.yml may
// pass `secrets: inherit` (its content-deploy job and the old deploy jobs). Fails safe: comments drop out, any form of the
// `on:` block (map at any indent, flow style, list) with a pull_request word counts as a PR trigger, and any use of
// `secrets` other than `secrets.NAME`, a `secrets:` key or `secrets: inherit` (toJSON(secrets), secrets['X']) is an error.
const SECRET_ALLOWED = { '.github/workflows/docs.yml': ['OPS_TOKEN_READ'] };
const hasPrTrigger = (code) => /\bpull_request(_target)?\b/.test(code.match(/^(?:on|"on"|'on'|true):(.*(?:\n(?:[ \t].*|[ \t]*)$)*)/m)?.[1] ?? '');
export function secretWorkflowErrors(files, read) {
  const errors = [];
  for (const file of files.filter((f) => /^\.github\/workflows\/[^/]+\.ya?ml$/.test(f))) {
    const code = read(file).replace(/(^|\s)#.*$/gm, '$1');
    if (!hasPrTrigger(code)) continue;
    const fail = (what) => errors.push(`secret rule: ${file} runs on pull_request and ${what}; move that job to a workflow without a PR trigger (docs/operations/pc-ci.md)`);
    const allowed = SECRET_ALLOWED[file] ?? [];
    for (const name of new Set([...code.matchAll(/\bsecrets\.([A-Za-z_][A-Za-z0-9_]*)/g)].map((m) => m[1]))) {
      if (!allowed.includes(name)) fail(`names secrets.${name}`);
    }
    if (/\bsecrets\b(?!\.[A-Za-z_]|:)/.test(code)) fail('reads secrets as a whole or by index');
    if (file !== '.github/workflows/ci.yml' && /\bsecrets:\s*inherit\b/.test(code)) fail('passes secrets: inherit; only ci.yml may');
  }
  return errors;
}
// No application code before its design passed review (AGENTS.md "Nguyên tắc làm việc"; agents decide design, owner 2026-12-07):
// a PR that changes application source links that design (EGM review, card) or the owner's direct order (both https).
const APP_SOURCE = /^src\/(site|search|worker|admin|db)\/(?!.*\.md$)/;
// Paths a PR touches that wait for the owner (Owner gate, static-release R10), reading C of ops#38 Q5. It does not cover
// tests/: a PR that changes only tests/ gets no hold, and the required checks still run its test code. The lint and
// type configs match at any depth: the lint-types job loads them from the PR's checkout.
export const OWNER_REVIEW = /^(src\/|design-system\/components\/|\.github\/|patches\/|scripts\/(docs|ci|site|search|cms)\/|\.codex\/|docs\/operations\/agent-rule-[^/]+\.md$|(wrangler(\.static)?\.toml|package\.json|pnpm-lock\.yaml|pnpm-workspace\.yaml|\.npmrc|\.pnpmfile\.cjs|tooling-versions\.json|playwright\.config\.cjs|tests\/ci-suites\.json|AGENTS\.md|\.claude\/settings\.json|\.agents\/hooks\.json|\.worktreeinclude)$|scripts\/tooling\/((setup|hooks|pc-ci)\/|(pre-tool-guard\.mjs|issue-pr-guard\.mjs|card-tick\.mjs|stop-gate\.mjs|setup\.mjs|routes\.json|check-workflow\.mjs|cloud-setup\.sh|[^/]*git-hooks\.ps1|common\.ps1|serve-static-parity\.mjs)$)|(.*\/)?(eslint\.config\.[cm]?js|jsconfig\.json|tsconfig[^/]*\.json)$)/;
export function designLineErrors(changedFiles, body) {
  if (!changedFiles.some((f) => APP_SOURCE.test(f))) return [];
  if (/^Design: (https:\/\/\S+|lệnh trực tiếp - https:\/\/\S+ - (?!<)\S)/m.test(body)) return [];
  return ['design line: the PR changes application source but has no line "Design: <https link to the reviewed design or its card>" or "Design: lệnh trực tiếp - <https link to the owner\'s message> - <tóm tắt>" (AGENTS.md)'];
}

// Independent review (agent-rule-verification-roles.md, plan_notes 4 R1-feas-4): a PR with any file outside NOT_LOC,
// GENERATED and IMAGE (JSON data counts) carries `Review: pass <SHA> <https link to the review comment>`. The link makes
// the claim checkable by a person; CI only checks its form. Whether the branch's own code changed after that SHA needs
// git, so check-docs compares it (only .md may differ). `Review: findings <n>` in the PR description always fails; a
// pushed commit message cannot be rewritten, so its findings line does not count.
export const needsReview = (changedFiles) => changedFiles.some((f) => !NOT_LOC.test(f) && !GENERATED.test(f) && !IMAGE.test(f));
const REVIEW_PASS = /^Review: pass ([0-9a-f]{7,40}) https:\/\/\S+/gm;
export const reviewedShas = (body) => [...body.matchAll(REVIEW_PASS)].map((m) => m[1]);
export function reviewLineErrors(changedFiles, body, description = body) {
  if (/^Review: findings\b/m.test(description)) return ['review line: the PR description has a line "Review: findings ..."; fix the findings, have the reviewer check them again and write "Review: pass <SHA> <link>" (agent-rule-verification-roles.md)'];
  if (!needsReview(changedFiles) || reviewedShas(body).length) return [];
  return ['review line: the PR changes code but has no line "Review: pass <SHA of the reviewed commit> <https link to the review comment>" (agent-rule-verification-roles.md)'];
}
// EGM (plan_notes 4 R4-feas-1): a diff over the long-task thresholds names the Plan card its design ran under.
export function egmLineErrors(longTask, body) {
  if (!longTask || /^EGM: https:\/\/\S+/m.test(body)) return [];
  return [`egm line: the diff is a long task (${LONG_TASK.loc} LOC, ${LONG_TASK.files} source or test files, ${LONG_TASK.hot} hot files or ${LONG_TASK.zones} zones) but the PR has no line "EGM: <https link to the Plan card>" (agent-rule-plan-review.md)`];
}

// Out-of-scope findings (agent-rule-evidence-qa-handoff.md): every line of the section "Phát hiện còn lại" links the card or
// issue that now holds it.
export function remainingFindingsErrors(description) {
  const section = headingSections(description).find((s) => s.title === 'Phát hiện còn lại');
  const lines = sectionContent(section?.lines ?? []).split('\n').map((l) => l.trim()).filter(Boolean);
  return lines.filter((l) => !/https:\/\/\S/.test(l))
    .map((l) => `remaining findings: "${l.slice(0, 80)}" under "Phát hiện còn lại" has no https link to the card that holds it (agent-rule-evidence-qa-handoff.md)`);
}

// The owner's ponytail-review waiver (plan_notes 7): `Ponytail: owner bỏ qua - <link to his message> - <diff id>`, the
// diff id being a git patch-id (40 hex) or a sha256 (64 hex) of the branch's own diff.
const PONYTAIL_LINE = /^Ponytail: owner bỏ qua - https:\/\/\S+ - ([0-9a-f]{40}|[0-9a-f]{64})\s*$/;
export function ponytailLineErrors(body) {
  return body.split(/\r?\n/).filter((l) => l.startsWith('Ponytail:') && !PONYTAIL_LINE.test(l))
    .map((l) => `ponytail line: "${l.slice(0, 80)}" is not "Ponytail: owner bỏ qua - <https link to the owner's message> - <diff id>"`);
}

// Debt markers (agent-rule-workflow-tools.md "Ponytail", plan_notes 4 F1): a comment that starts with the marker word,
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
      if (added.get(file).has(line) && !hasComeBack(m[2])) errors.push(`debt marker: ${file}:${line}: write "${m[1]}: <limit>, <when to come back>" (agent-rule-workflow-tools.md)`);
    }
  }
  return errors;
}

// Cards are issues of the private ops repository (docs/operations/issue-tracking.md). A PR names its card with a line
// `Card: <issue link>`, or `Card: chờ tạo` when the issue cannot be created yet.
export const OPS_REPO = 'advertruongthinh-code/TruongThinhWebsite-ops';
export const CARD_LINE = new RegExp(String.raw`^Card: (https://github\.com/${OPS_REPO}/issues/(\d+)\b\S*|chờ tạo)`, 'm');

// One PR per card (AGENTS.md, owner 2026-11-21): the issue number of the PR's `Card:` line, or null for `Card: chờ tạo`.
// A real link anywhere wins over an earlier `Card: chờ tạo` (the PR body may lag behind a backfilled commit message).
const CARD_LINKS = new RegExp(String.raw`^Card: https://github\.com/${OPS_REPO}/issues/(\d+)\b`, 'gm');
export function cardId(body) {
  return [...body.matchAll(CARD_LINKS)][0]?.[1] ?? null;
}

// Another open PR naming the same card fails: finish or close it first, or open a new card.
export function sameCardErrors(prNumber, body, openPrs) {
  const id = cardId(body);
  if (!id) return [];
  return openPrs.filter((pr) => pr.number !== Number(prNumber) && cardId(pr.body ?? '') === id)
    .map((pr) => `one pr per card: #${pr.number} is already open for this card; one card has exactly one PR (AGENTS.md)`);
}

const labels = (issue) => (issue?.labels ?? []).map((l) => (typeof l === 'string' ? l : l.name));

// The card is claimed before the work: label status:in-progress (or the issue closed once merged) and a line
// `Agent: <thread>` in the issue body (owner 2026-11-21). Every card, open or closed, has exactly one type:* label
// (plan T33, owner 2026-12-06: every issue and PR is labelled in English).
export function cardClaimErrors(issue) {
  const types = labels(issue).filter((l) => l.startsWith('type:'));
  const n = issue?.number ?? '<n>';
  const fix = types.length ? `remove all but one, for example: gh issue edit ${n} --remove-label ${types[1]}` : `for example: gh issue edit ${n} --add-label type:task`;
  const typeErrors = types.length === 1 ? []
    : [`card claim: ops issue #${issue?.number ?? '?'} has ${types.length} type:* labels, needs exactly one; in the ops repository ${fix} (issue-tracking.md)`];
  return [...claimErrors(issue), ...typeErrors];
}

function claimErrors(issue) {
  const statuses = labels(issue).filter((l) => l.startsWith('status:'));
  // Closed as not planned (dropped, merged into another card) is not a claim; work goes under the surviving card.
  const status = issue?.state === 'closed' ? (issue.state_reason === 'completed' || !issue.state_reason ? 'closed' : `closed ${issue.state_reason}`)
    : statuses.join(', ') || 'no status label';
  // A template placeholder `Agent: <thread>` is not a claim.
  const agent = issue?.body?.match(/^Agent: (?!<)(.+)$/m)?.[1].trim() ?? '';
  if (['closed', 'status:in-progress'].includes(status) && agent) return [];
  // The message names no label or body text: qa-docs logs are public and the card lives in a private repository.
  return [`card claim: ops issue #${issue?.number ?? '?'} needs exactly the label status:in-progress (or to be closed) and a line "Agent: <thread>" before the PR opens (AGENTS.md)`];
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
    } else if (/^tests\/.*\.(m?js|cjs|ts)$/.test(file)) {
      const gone = [...new Set(removed.filter((l) => ASSERTION.test(l)).map((l) => l.trim()))].filter((l) => !added.some((a) => a.trim() === l));
      if (gone.length && !added.some((l) => ASSERTION.test(l))) errors.push(`owner lock: ${file} deletes assertions and adds none: ${gone.map((l) => `"${l.slice(0, 100)}"`).join(', ')}`);
    }
  }
  const ask = '; show the owner the old and new text, and after he says ok in his own words add the line: Owner đổi: <link to his message>';
  return errors.map((e) => e + ask);
}

// Trust tiers (agent-rule-verification-roles.md, owner 2026-11-23): one scale 0-3 shared by the PR line
// `Kiểm độc lập: tầng N` and the card's `Plan level`. CI computes the lowest tier the diff allows from what it can see
// (zones and the long-task thresholds of agent-rule-plan-review.md); interaction and motion stay declared.
const CMS = /^src\/(worker|admin|db)\//;
const SITE = /^src\/(site|search)\//;
const ZONES = [SITE, CMS, /^(scripts\/|\.github\/workflows\/)/, /^design-system\//];
const NOT_LOC = /\.md$|(^|\/)pnpm-lock\.yaml$|^(\.site-output|\.tmp|\.tooling|graphify-out|\.wrangler|vendor)\//;
// Design System files built from the site source by scripts/docs/build-design-system.mjs: they follow the site change, so they are
// neither LOC nor a zone of their own. Markdown still counts as a zone: specs and rules are Markdown (trust tiers, PR #1123).
const GENERATED = /^design-system\/components\/(bundle\.(css|js)|[^/]+\/preview\.html)$/;
export const LONG_TASK = { loc: 400, files: 8, hot: 2, zones: 2 };
// The long-task thresholds alone (agent-rule-plan-review.md "Ngưỡng task dài"): CMS raises the tier but is not long by itself.
export function isLongTask(numstat, hotFiles = []) {
  const files = numstat.map((r) => r.file);
  const loc = numstat.filter((r) => !NOT_LOC.test(r.file) && !GENERATED.test(r.file)).reduce((n, r) => n + (r.added || 0) + (r.deleted || 0), 0);
  const sourceTest = files.filter((f) => /^(src|tests)\//.test(f) && !f.endsWith('.md') && !IMAGE.test(f)).length;
  const hot = files.filter((f) => hotFiles.includes(f)).length;
  const zoneFiles = files.filter((f) => !GENERATED.test(f));
  const zones = ZONES.filter((z) => zoneFiles.some((f) => z.test(f))).length;
  return loc >= LONG_TASK.loc || sourceTest >= LONG_TASK.files || hot >= LONG_TASK.hot || zones >= LONG_TASK.zones;
}
// Image files are media, not source: one approved image ships as several size and format variants, so they do not count
// toward the long-task file threshold. svg stays source (hand-written icons). png-goc.csv covers content masters only.
const IMAGE = /\.(webp|avif|jxl|png|jpe?g)$/i;

// numstat names a rename `dir/{old => new}.ext` or `old => new`; the tier rules look at the new path.
export const renamedTo = (file) => file.replace(/\{[^}]* => ([^}]*)\}/, '$1').replace(/^.* => /, '').replace(/\/\//g, '/');

// numstat: [{ file, added, deleted }] from `git diff --numstat` (binary files carry NaN and count as 0 LOC).
export function tierFloor(numstat, hotFiles = []) {
  const files = numstat.map((r) => r.file);
  if (files.some((f) => CMS.test(f)) || isLongTask(numstat, hotFiles)) return 3;
  return files.some((f) => SITE.test(f)) ? 1 : 0;
}

export function declaredTier(body) {
  const m = body.match(/^Kiểm độc lập: tầng ([0-3])\b/m);
  return m ? Number(m[1]) : null;
}

// The card's tier is its label tier:0 .. tier:3; no label counts as 0, and a card left with two tier labels counts the higher.
export function cardLevel(issue) {
  return Math.max(0, ...labels(issue).map((l) => l.match(/^tier:([0-3])$/)?.[1]).filter(Boolean).map(Number));
}

// The PR declares a tier no lower than the diff's floor or the card's Plan level. Returns the tier the PR runs at.
export function tierLineErrors(floor, body, level = 0) {
  const tier = declaredTier(body);
  if (tier === null) return floor > 0 || level > 0
    ? [`tier line: the PR needs a line "Kiểm độc lập: tầng <N>, ..." with N at least ${Math.max(floor, level)} (agent-rule-verification-roles.md)`] : [];
  const errors = [];
  if (tier < floor) errors.push(`tier line: the PR declares tầng ${tier} but the diff is at least tầng ${floor} (CMS code or a long task means 3, src/site or src/search means 1)`);
  if (tier < level) errors.push(`tier line: the PR declares tầng ${tier} but the card's Plan level is ${level}; raise the PR line or ask the owner before lowering the card`);
  return errors;
}

// A plan (issue-tracking.md "Sổ việc trên card"): a PLAN_HEADING heading followed by at least one task-list item, and a line
// "Plan đã duyệt: <link to the approval>" (the passing plan review; agents decide plans, owner 2026-12-07). `markdown` is the issue body; `what` names the issue in the error.
export function planErrors(markdown, what = 'card') {
  const lines = (markdown ?? '').split(/\r?\n/);
  const plan = headingSections(markdown).find((s) => s.title === PLAN_HEADING);
  const todos = plan ? taskItems(plan.lines) : [];
  const approved = lines.find((l) => l.startsWith('Plan đã duyệt:'));
  const errors = [];
  if (!todos.length) errors.push(`card plan: the ${what} has no heading "${PLAN_HEADING}" followed by task-list steps (issue-tracking.md "Sổ việc trên card")`);
  if (!approved || !/https?:\/\/\S+/.test(approved)) errors.push(`card plan: the ${what} has no line "Plan đã duyệt: <link to the plan review or approval>"`);
  return errors;
}

// Unticked task-list steps of an issue body.
export const openSteps = (markdown) => (markdown ?? '').split(/\r?\n/).filter((l) => /^\s*[-*] \[ \] /.test(l)).length;
