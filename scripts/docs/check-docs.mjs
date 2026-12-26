// Docs gate (docs/designs/shared/docs-system.md R4): links, byte budget, spec ownership and code-spec sync.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, matchesGlob } from 'node:path';
import { declaredSuites, sharedFiles } from '../ci/suites.mjs';
import { changedLineNumbers, cssRuleHeads } from './css-rule-heads.mjs';
import { isSpec, isSynced, readmeDriftErrors, sourceGlobs, testGlobs } from './design-docs.mjs';
import { commitsBehind } from './stale-docs.mjs';
import { tickDone } from '../tooling/card.mjs';
import { closesErrors, bodyEmojiErrors, CARD_LINE, CARD_REPO, cardId, CODE, debtMarkerErrors, debtMarkerFiles, skipRatchetErrors, cmsImportErrors, adminHtmlErrors, commentLanguageErrors, diffLines, doneItems, emojiErrors, isLightChange, markdownNameErrors, ownerLockErrors, secretFileErrors, secretTextErrors, secretWorkflowErrors, ssotPathErrors } from './agents-rules.mjs';

// A 1 GiB buffer: a branch diff over execFileSync's 1 MB default would crash with ENOBUFS instead of being checked.
const MAX_BUFFER = 1 << 30;
const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: MAX_BUFFER });
// Raw evidence under source-assets/ and research/ lives on the owner's PC by design (docs/index.md).
const LOCAL_EVIDENCE = /^(source-assets|research)\//;
const files = git('ls-files', '*.md').split('\n').filter(Boolean);
const errors = [];
const anchorCache = new Map();

// GitHub heading slug: lowercase, strip punctuation, spaces to hyphens, number duplicates.
function anchors(file) {
  if (!anchorCache.has(file)) {
    const seen = new Map();
    const set = new Set();
    let fence = false;
    for (const line of readFileSync(file, 'utf8').split('\n')) {
      if (/^\s*(```|~~~)/.test(line)) fence = !fence;
      const m = !fence && line.match(/^#{1,6}\s+(.*?)\s*#*\s*$/);
      if (!m) continue;
      const base = m[1].toLowerCase().replace(/<[^>]*>/g, '').replace(/[^\p{L}\p{M}\p{N}\- _]/gu, '').replace(/ /g, '-');
      const n = seen.get(base) ?? 0;
      seen.set(base, n + 1);
      set.add(n ? `${base}-${n}` : base);
    }
    anchorCache.set(file, set);
  }
  return anchorCache.get(file);
}

const ignored = (path) => {
  try { git('check-ignore', '-q', path); return true; } catch { return false; }
};

for (const file of files) {
  let fence = false;
  readFileSync(file, 'utf8').split('\n').forEach((line, i) => {
    if (/^\s*(```|~~~)/.test(line)) fence = !fence;
    if (fence) return;
    for (const [, raw] of line.replace(/`[^`]*`/g, '').matchAll(/\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
      if (/^(https?:|mailto:|tel:|data:)/.test(raw)) continue;
      let decoded;
      try { decoded = decodeURIComponent(raw); } catch {
        errors.push(`${file}:${i + 1}: malformed link ${raw}`);
        continue;
      }
      const [path, hash] = decoded.split('#');
      const target = path ? join(dirname(file), path) : file;
      const where = `${file}:${i + 1}`;
      if (!existsSync(target)) {
        if (!ignored(target) && !LOCAL_EVIDENCE.test(target)) errors.push(`${where}: broken link ${raw}`);
        continue;
      }
      if (hash && target.endsWith('.md') && statSync(target).isFile() && !anchors(target).has(hash.toLowerCase())) {
        errors.push(`${where}: missing anchor ${raw}`);
      }
    }
  });
}

// Byte budget for files an agent loads on trigger (docs/designs/shared/docs-system.md R9). Documents have no line limit (owner 2026-12-06).
const BYTE_BUDGET = [
  [/^AGENTS\.md$/, 20000],
  [/^docs\/reference\//, 24000],
];
for (const file of files) {
  const max = BYTE_BUDGET.find(([re]) => re.test(file))?.[1];
  const bytes = max && statSync(file).size;
  if (bytes > max) errors.push(`${file}: ${bytes} bytes, over the ${max} limit`);
}

// A spec, docs/hooks.md, a scripts/ README or the architecture page owns source files through the `source:` globs in its frontmatter.
const specs = files
  .filter(isSynced)
  .map((file) => ({ file, globs: sourceGlobs(file) }))
  .filter((s) => s.globs.length);
const owners = (path) => specs.filter((s) => s.globs.some((g) => matchesGlob(path, g)));

// Every non-media file in src/ and the site's build and search scripts belongs to a spec.
const MEDIA = /\.(avif|jxl|webp|jpe?g|png|gif|svg|mp4|webm|woff2?|ico)$/i;
// Directory READMEs document the code (R12) and belong to no spec.
const unowned = git('ls-files', 'src', 'scripts/search', 'scripts/site').split('\n').filter((f) => f && !MEDIA.test(f) && !f.endsWith('/README.md') && !owners(f).length);
if (unowned.length) errors.push(`ownership: ${unowned.length} files in src/, scripts/search/ or scripts/site/ not owned by any spec: ${unowned.join(', ')}`);

const WAIVER_CAP = 5;

// Sync runs on pull requests: CI sets DOCS_BASE to the base branch (origin/main) and PR_NUMBER to the PR number (empty DOCS_BASE skips sync).
// A local run without DOCS_BASE checks against origin/main, so the gap shows before the push, not as a red PR.
// The PR description is read through the API at run time, not from the event: a re-run after editing the description reads the new text.
// A local run without PR_NUMBER reads PR_BODY.
const originMain = () => { try { return git('rev-parse', '--verify', '-q', 'origin/main').trim(); } catch { return ''; } };
const docsBase = process.env.DOCS_BASE ?? (process.env.CI ? '' : originMain());
if (docsBase) {
  const { PR_NUMBER, GITHUB_API_URL, GITHUB_REPOSITORY, GH_TOKEN } = process.env;
  const res = PR_NUMBER && await fetch(`${GITHUB_API_URL}/repos/${GITHUB_REPOSITORY}/pulls/${PR_NUMBER}`, { headers: { authorization: `Bearer ${GH_TOKEN}` } });
  if (res && !res.ok) throw new Error(`sync: cannot read PR body, HTTP ${res.status}`);
  const pr = res ? await res.json() : null;
  const prBody = pr ? pr.body ?? '' : process.env.PR_BODY ?? '';
  // Only the bots this repository uses write their own PR text; any other login ending in [bot] is checked like a person.
  const botPr = ['dependabot[bot]', 'github-actions[bot]'].includes(pr?.user?.login);
  const base = `${docsBase}...HEAD`;
  const mergeBase = git('merge-base', docsBase, 'HEAD').trim();
  // Waiver lines count in the PR description or in any commit message on the branch: the local run reads commit
  // messages before the PR exists, and a rewritten description cannot drop them.
  const body = `${prBody}\n${git('log', '--format=%B', `${mergeBase}..HEAD`)}`;
  const changed = git('diff', '--name-only', base).split('\n').filter(Boolean);
  // Card gate (docs-system.md R4, AGENTS.md "Card, label, board"): every PR names its card, light work excepted. A local run without
  // PR_NUMBER or PR_BODY skips it. Without rename detection, so a spec moved out of docs/designs/ still counts.
  const light = isLightChange(git('diff', '--name-only', '--no-renames', base).split('\n').filter(Boolean));
  if ((PR_NUMBER || process.env.PR_BODY) && !light && !CARD_LINE.test(body)) {
    errors.push(`card: the PR description or a commit message on this branch has no line, alone and unformatted: Card: https://github.com/${CARD_REPO}/issues/<number> (or Card: chờ tạo when the issue cannot be created yet)`);
  }
  // Done gate (#1668): each item of a `Done:` line names exactly one unticked box of the live card, which only the merge
  // step ticks. Needs a token: a local run without GH_TOKEN (pre-push) only warns, CI checks it.
  // A closed PR is past that step: its boxes are already ticked.
  const done = doneItems(body);
  if (done?.length && pr?.state !== 'closed') {
    const id = cardId(body);
    if (!id) errors.push('done: a Done: line names boxes of a card, so the branch needs a Card: link to that card');
    else if (!GH_TOKEN) console.warn(`WARN done: no GH_TOKEN, so the Done: line is not checked against card #${id}; CI checks it`);
    else {
      const res = await fetch(`${GITHUB_API_URL ?? 'https://api.github.com'}/repos/${CARD_REPO}/issues/${id}`, { headers: { authorization: `Bearer ${GH_TOKEN}` } })
        .catch((error) => ({ ok: false, status: error.message, json: async () => ({}) }));
      // A cloud thread's GH_TOKEN is a placeholder that only gh can use: without PR_NUMBER (pre-push) this warns, CI checks it.
      if (!res.ok && !PR_NUMBER) console.warn(`WARN done: cannot read card #${id} (${res.status}); CI checks the Done: line`);
      else if (!res.ok) errors.push(`done: cannot read card #${id}, HTTP ${res.status}`);
      else {
        const card = (await res.json()).body ?? '';
        for (const error of tickDone(card.replace(/\r\n/g, '\n'), done).errors) {
          errors.push(`done: card #${id}: ${error.replace(/^card: /, '')}; each Done: item names one unticked box (punctuation, backticks and case ignored), and only the merge step ticks it`);
        }
      }
    }
  }
  // Suite gate (ci-test-suites.md R4): a shared file runs only smoke on the PR, so the PR names the suites it affects.
  const shared = sharedFiles(changed);
  const suiteLine = declaredSuites(body);
  if ((PR_NUMBER || process.env.PR_BODY) && !botPr && shared.length && !suiteLine.valid) {
    const unknown = suiteLine.unknown.length ? ` (unknown suite: ${suiteLine.unknown.join(', ')})` : '';
    errors.push(`suite: ${shared.join(', ')} is shared by every CI suite, so the PR runs only smoke${unknown}; add a line, alone and unformatted, to the PR description or a commit message: Suite: <ids from tests/ci-suites.json, comma-separated> (run in full) or Suite: không - <lý do>`);
  }
  // New Markdown names on the branch (R11); on PRs no closing keyword and no emoji in the description. The PR form itself
  // is not checked (owner 2026-12-10, #1365).
  errors.push(...markdownNameErrors(git('diff', '--name-only', '--diff-filter=A', base).split('\n').filter(Boolean)));
  if ((PR_NUMBER || process.env.PR_BODY) && !botPr) errors.push(...closesErrors([prBody, ...git('log', '--format=%B%x00', `${mergeBase}..HEAD`).split('\0')]));
  if (PR_NUMBER || process.env.PR_BODY) errors.push(...bodyEmojiErrors(prBody));
  // Debt markers (plan T26): a marker this branch adds or rewrites says when to come back; a touched file with a marker is warned.
  const codeChanged = changed.filter((f) => CODE.test(f) && existsSync(f));
  const readCode = (f) => readFileSync(f, 'utf8');
  const addedLines = new Map(codeChanged.map((f) => [f, new Set(changedLineNumbers(git('diff', '-U0', base, '--', f)).added)]));
  errors.push(...debtMarkerErrors(codeChanged, readCode, addedLines));
  for (const f of debtMarkerFiles(codeChanged, readCode)) console.warn(`WARN debt marker: ${f} carries a debt marker; check whether this change can pay it off`);
  // Skip ratchet (R11): skipped tests and debt markers never go up without a `Skip:` line.
  const names = (filter) => git('-c', 'core.quotePath=false', 'diff', '--name-only', '--no-renames', `--diff-filter=${filter}`, base).split('\n').filter(Boolean);
  const [newFiles, goneFiles] = [new Set(names('A')), new Set(names('D'))];
  errors.push(...skipRatchetErrors(names('ADMT'), (f) => (newFiles.has(f) ? '' : git('show', `${mergeBase}:${f}`)), (f) => (goneFiles.has(f) ? '' : readFileSync(f, 'utf8')), body));
  // Owner lock (R11): owner-dated spec sentences and test assertions change only with the owner's own words.
  // A moved spec or test is diffed against its old path, so a move alone drops no sentence or assertion.
  const renamed = new Map(git('diff', '--name-status', '-M', '--diff-filter=R', base).split('\n').filter(Boolean)
    .map((line) => line.split('\t')).map(([, from, to]) => [to, from]));
  const movedAway = new Set(renamed.values());
  const locked = changed.filter((f) => !movedAway.has(f) && /^docs\/designs\/.*\.md$|^tests\/.*\.[mc]?[jt]sx?$/.test(f));
  const lockDiff = (file) => (renamed.has(file) ? git('diff', '-U0', '-M', base, '--', renamed.get(file), file) : git('diff', '-U0', base, '--', file));
  errors.push(...ownerLockErrors(locked.map((file) => ({ file, ...diffLines(lockDiff(file)) })), body));
  const waived = /^Spec: không đổi - (?!<)\S/m.test(body);
  // Owners once per file: a PR renaming thousands of image variants otherwise runs owners() per spec per file (minutes).
  const changedOwners = new Map(changed.map((f) => [f, owners(f)]));
  for (const spec of specs) {
    // A directory README under src/ follows its own gate (R12), not the spec sync.
    const touched = changed.filter((f) => f !== spec.file && !/^src\/.*README\.md$/.test(f) && changedOwners.get(f).includes(spec));
    if (!touched.length || changed.includes(spec.file)) continue;
    if (!waived) {
      errors.push(`sync: ${touched.join(', ')} changed but ${spec.file} did not; update the spec or add this line, alone and unformatted, to a commit message on this branch or the PR body: Spec: không đổi - <lý do>`);
      continue;
    }
    // Waiver cap (docs-system R4): counted at the merge base, so the PR's own commits never block it.
    const behind = commitsBehind(git, spec.file, spec.globs, mergeBase);
    if (behind >= WAIVER_CAP) errors.push(`sync cap: ${spec.file} is ${behind} source commits behind (cap ${WAIVER_CAP}), so "Spec: không đổi" does not cover it; update that doc in this PR`);
  }
  // README gate (docs-system R12): source changed under a folder with a README needs that README or a waiver line.
  const readmes = new Set(git('ls-files', 'src').split('\n').filter((f) => f.endsWith('/README.md')));
  errors.push(...readmeDriftErrors(changed, readmes, body));
  // Component gate (design-system.md R6): the first `Nguồn:` line of a component README lists files and CSS selectors; a PR that changes
  // them without editing that README needs a `Design System: không đổi - <lý do>` line in the PR description or a commit message.
  // The selector of the rule enclosing each changed CSS line, both added lines (new file) and removed lines (base file): removing or renaming a rule
  // also changes the selector.
  const ruleHeads = new Map();
  for (const file of changed.filter((f) => /^src\/site\/.*\.css$/.test(f))) {
    const { added, removed } = changedLineNumbers(git('diff', '-U0', base, '--', file));
    const before = removed.length ? git('show', `${mergeBase}:${file}`).split('\n') : [];
    const after = existsSync(file) ? readFileSync(file, 'utf8').split('\n') : [];
    ruleHeads.set(file, [...cssRuleHeads(after, added), ...cssRuleHeads(before, removed)].join('\n'));
  }
  const dsWaived = /^Design System: không đổi - (?!<)\S/m.test(body);
  for (const readme of git('ls-files', 'design-system/components/*/README.md').split('\n').filter(Boolean)) {
    const line = readFileSync(readme, 'utf8').match(/^Nguồn: (.*)$/m)?.[1] ?? '';
    const refs = [...line.matchAll(/`([^`]+)`/g)].map(([, ref]) => ref);
    const files = refs.filter((ref) => /^(src|scripts)\//.test(ref));
    const selectors = refs.filter((ref) => ref.startsWith('.'));
    const hit = [
      ...files.filter((f) => changed.includes(f)),
      ...selectors.filter((sel) => [...ruleHeads.values()].some((heads) => new RegExp(`${sel.replace(/[.]/g, '\\.')}(?![\\w-])`).test(heads))),
    ];
    if (hit.length && !changed.includes(readme) && !dsWaived) {
      errors.push(`design-system sync: ${hit.join(', ')} changed but ${readme} did not; update it or add this line, alone and unformatted, to a commit message on this branch or the PR body: Design System: không đổi - <lý do>`);
    }
  }
}

// AGENTS.md rules on every tracked file (R11): no emoji, English code comments, no CMS code in the static site.
const tracked = git('ls-files').split('\n').filter((f) => f && existsSync(f));
// A `source:` glob that matches no tracked file is a stale line: the code it named moved or was deleted. A planned
// spec names code that does not exist yet.
for (const { file, globs } of specs) {
  if (/^status: planned$/m.test(readFileSync(file, 'utf8'))) continue;
  for (const glob of globs.filter((g) => !tracked.some((f) => matchesGlob(f, g)))) errors.push(`source: ${file} lists ${glob}, which matches no tracked file`);
}
// The same for a spec's `tests:` entries: a renamed or deleted test leaves the spec pointing nowhere.
for (const file of files.filter(isSpec)) {
  if (/^status: planned$/m.test(readFileSync(file, 'utf8'))) continue;
  for (const glob of testGlobs(file).filter((g) => !tracked.some((f) => matchesGlob(f, g)))) errors.push(`tests: ${file} lists ${glob}, which matches no tracked file`);
}
const readText = (f) => readFileSync(f, 'utf8');
errors.push(...emojiErrors(tracked, readText), ...commentLanguageErrors(tracked, readText), ...cmsImportErrors(tracked, readText), ...adminHtmlErrors(tracked, readText));
// SSoT (AGENTS.md): no secret files or token-shaped text in Git; ADR and work state live in the ops repository's issues.
errors.push(...secretFileErrors(tracked), ...secretTextErrors(tracked, readText), ...ssotPathErrors(tracked));
// PR workflows read no secret once the repo is private (scripts/tooling/pc-ci/README.md "Secret").
errors.push(...secretWorkflowErrors(tracked, readText));

// Design drift (design-system.md R1.2): every custom property in the top :root block of style.css has a token with the same name and value.
const tokens = JSON.parse(readFileSync('design-system/tokens.json', 'utf8'));
const tokenValues = new Map(Object.values(tokens).flatMap((family) => family?.tokens ?? [])
  .map((t) => [t.name, typeof t.value === 'string' ? t.value : Object.values(t.value)[0]]));
const rootVars = new Map([...readFileSync('src/site/style.css', 'utf8').match(/^:root \{\n([\s\S]*?)\n\}/m)[1]
  .matchAll(/--([\w-]+):\s*([^;]+);/g)].map(([, name, value]) => [name, value.trim()]));
for (const [name, raw] of rootVars) {
  if (name in (tokens.meta?.cssOnly ?? {})) continue;
  const value = raw.replace(/^var\(--([\w-]+)\)$/, (whole, ref) => rootVars.get(ref) ?? whole);
  if (!tokenValues.has(name)) errors.push(`design drift: --${name} in :root of src/site/style.css has no token in design-system/tokens.json`);
  else if (tokenValues.get(name) !== value) errors.push(`design drift: --${name} is ${value} in CSS but the token says ${tokenValues.get(name)}`);
}

// Typography (design-system.md R1.2): every function expression in a type token's "CSS thật:" appears verbatim in the site CSS.
const siteCss = ['src/site/style.css', 'src/site/detail.css'].map((f) => readFileSync(f, 'utf8')).join('\n').replace(/\s+/g, ' ');
// Balanced-parenthesis function expression starting at position i (min, max, clamp, calc, var).
const balanced = (text, i) => {
  let depth = 0;
  for (let j = text.indexOf('(', i); j < text.length; j += 1) {
    if (text[j] === '(') depth += 1;
    if (text[j] === ')' && --depth === 0) return text.slice(i, j + 1);
  }
  return text.slice(i);
};
for (const style of (tokens.type?.groups ?? []).flatMap((group) => group.styles)) {
  const real = style.usage?.split('CSS thật:')[1];
  if (!real) continue;
  for (const m of real.matchAll(/(?<![\w-])(?:clamp|min|max|calc|var)\(/g)) {
    const expr = balanced(real, m.index).replace(/\s+/g, ' ');
    if (!siteCss.includes(expr)) errors.push(`design drift: type token ${style.name} says CSS thật ${expr}, not found in src/site/style.css or detail.css`);
  }
}

// Generated files: preview, bundle.css and images match the site source (design-system.md R3); DESIGN.md and sidecar match design-system/ (R4).
for (const script of ['build-design-system.mjs', 'build-design-md.mjs']) {
  try {
    execFileSync(process.execPath, [`scripts/docs/${script}`, '--check'], { encoding: 'utf8', stdio: 'pipe' });
  } catch (error) {
    errors.push(error.stderr.trim());
  }
}

// Captured Advertising markup (design-system.md R3): every class in the preview still exists in the site source (CSS, runtime, HTML, scripts/site generators), otherwise recapture.
const siteText = git('ls-files', 'src/site', 'scripts/site').split('\n').filter((f) => /\.(css|m?js|html)$/.test(f)).map((f) => readFileSync(f, 'utf8')).join('\n');
for (const preview of git('ls-files', 'design-system/components/*/preview.html').split('\n').filter(Boolean)) {
  const classes = new Set([...readFileSync(preview, 'utf8').matchAll(/\sclass="([^"]*)"/g)].flatMap(([, list]) => list.split(/\s+/)).filter(Boolean));
  // swiper-* classes are built at run time by the vendor Swiper (Gallery), not in the site source.
  const gone = [...classes].filter((name) => !name.startsWith('swiper-') && !new RegExp(`(^|[^\\w-])${name.replace(/[^\w-]/g, '\\$&')}($|[^\\w-])`).test(siteText));
  if (gone.length) errors.push(`design-system: ${preview} uses classes no longer in src/site (${gone.join(', ')}); run node scripts/docs/capture-design-system.mjs then build-design-system.mjs`);
}

if (errors.length) {
  console.error(errors.join('\n'));
  console.error(`qa:docs FAIL: ${errors.length} errors`);
  process.exit(1);
}
console.log(`qa:docs PASS: ${files.length} Markdown files`);
