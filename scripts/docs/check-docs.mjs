// Docs gate (docs/specs/docs-system.md R4): links, byte budget, spec ownership and code-spec sync.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, matchesGlob } from 'node:path';
import { changedLineNumbers, cssRuleHeads } from './css-rule-heads.mjs';
import { closesErrors, prBodyErrors, prTitleErrors, bodyEmojiErrors, CARD_LINE, CODE, OPS_REPO, cardClaimErrors, cardId, cardLevel, debtMarkerErrors, debtMarkerFiles, declaredTier, egmLineErrors, isLongTask, needsReview, planErrors, ponytailLineErrors, remainingFindingsErrors, renamedTo, reviewLineErrors, reviewedShas, tierFloor, tierLineErrors, cmsImportErrors, commentLanguageErrors, designLineErrors, diffLines, emojiErrors, isImageMaster, markdownNameErrors, ownerLockErrors, pngOriginErrors, qaLineErrors, secretFileErrors, sameCardErrors, secretTextErrors, secretWorkflowErrors, ssotPathErrors } from './agents-rules.mjs';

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

// Byte budget for files an agent loads on trigger (docs/specs/docs-system.md R9). Documents have no line limit (owner 2026-12-06).
const BYTE_BUDGET = [
  [/^AGENTS\.md$/, 12000],
  [/^docs\/operations\/agent-rule-ad-images\.md$/, 24000],
  [/^docs\/operations\/agent-rule-model-routing\.md$/, 16000],
  [/^docs\/operations\/agent-rule-/, 8000],
  [/^docs\/reference\//, 24000],
];
for (const file of files) {
  const max = BYTE_BUDGET.find(([re]) => re.test(file))?.[1];
  const bytes = max && statSync(file).size;
  if (bytes > max) errors.push(`${file}: ${bytes} bytes, over the ${max} limit`);
}

// A spec owns source files through the `source:` globs in its frontmatter.
const specs = files
  .filter((f) => f.startsWith('docs/specs/') && !f.endsWith('_template.md'))
  .map((file) => {
    const block = readFileSync(file, 'utf8').match(/^source:\n((?:\s+- .+\n)+)/m);
    return { file, globs: block ? block[1].split('\n').filter(Boolean).map((l) => l.replace(/^\s+- /, '').trim()) : [] };
  })
  .filter((s) => s.globs.length);
const owners = (path) => specs.filter((s) => s.globs.some((g) => matchesGlob(path, g)));

// Every non-media file in src/site/ belongs to a spec.
const MEDIA = /\.(avif|jxl|webp|jpe?g|png|gif|svg|mp4|webm|woff2?|ico)$/i;
const unowned = git('ls-files', 'src/site').split('\n').filter((f) => f && !MEDIA.test(f) && !owners(f).length);
if (unowned.length) errors.push(`ownership: ${unowned.length} files in src/site/ not owned by any spec: ${unowned.join(', ')}`);

// Sync runs on pull requests: CI sets DOCS_BASE to the base commit and PR_NUMBER to the PR number (empty DOCS_BASE skips sync).
// A local run without DOCS_BASE checks against origin/main, so the gap shows before the push, not as a red PR.
// The PR description is read through the API at run time, not from the event: a re-run after editing the description reads the new text.
// A local run without PR_NUMBER reads PR_BODY.
// Hot files (AGENTS.md: no two agents on the same sensitive area): a warning only, since a shared file is not always a clash.
const HOT_FILES = ['src/site/advertising-products/catalog.mjs', 'src/site/motion.js', 'src/site/masonry/skeleton-flow.mjs', 'scripts/site/build-image-variants.mjs', '.github/workflows/ci.yml', 'AGENTS.md'];
async function hotFileWarnings(api, prNumber, changed, openPrs) {
  const mine = changed.filter((f) => HOT_FILES.includes(f));
  if (!mine.length) return;
  for (const pr of openPrs.filter((p) => p.number !== Number(prNumber))) {
    const res = await api(`/pulls/${pr.number}/files?per_page=100`);
    const shared = res.ok ? (await res.json()).map((f) => f.filename).filter((f) => mine.includes(f)) : [];
    if (shared.length) console.warn(`WARN hot files: #${pr.number} also changes ${shared.join(', ')}; agree the merge order first`);
  }
}

// Cards are issues of the private ops repository, read with the secret OPS_TOKEN (issue-tracking.md).
const ops = (path) => fetch(`${process.env.GITHUB_API_URL ?? 'https://api.github.com'}/repos/${OPS_REPO}${path}`,
  { headers: { authorization: `Bearer ${process.env.OPS_TOKEN}`, accept: 'application/vnd.github+json' } }).catch(() => null);
// The parent issue of a sub-issue, or null; any answer other than 404 that is not ok throws so the check never passes on missing data.
async function parentIssue(number) {
  const res = await ops(`/issues/${number}/parent`);
  if (res?.status === 404) return null;
  if (!res?.ok) throw new Error(`card plan: cannot read the parent of ops issue ${number}, HTTP ${res?.status ?? 'no response'}`);
  return res.json();
}

// The branch's own code diff at `ref` (from its merge-base with the PR base, Markdown left out) as one git patch-id: a clean
// merge of main keeps it, a code change after the review does not (plan_notes 4 R1-feas-4). No context lines (-U0), so a line
// main changed next to the branch's change does not move the id; --verbatim, so a whitespace-only edit does.
const ownCodePatchId = (baseRef, ref) => {
  const diff = git('diff', '-U0', git('merge-base', baseRef, ref).trim(), ref, '--', '.', ':(exclude)*.md');
  return diff ? execFileSync('git', ['patch-id', '--verbatim'], { input: diff, encoding: 'utf8', maxBuffer: MAX_BUFFER }).split(' ')[0] : '';
};
function staleReviewErrors(baseRef, shas) {
  const head = ownCodePatchId(baseRef, 'HEAD');
  const known = shas.filter((sha) => { try { git('cat-file', '-e', `${sha}^{commit}`); return true; } catch { return false; } });
  if (!known.length) return [`review line: commit ${shas.join(', ')} of "Review: pass" is not in this repository; give the SHA of a commit on this branch`];
  if (known.some((sha) => ownCodePatchId(baseRef, sha) === head)) return [];
  return [`review line: code changed after the reviewed commit ${known.join(', ')} (only Markdown may change after it); review the new head again and write "Review: pass <SHA>"`];
}

const originMain = () => { try { return git('rev-parse', '--verify', '-q', 'origin/main').trim(); } catch { return ''; } };
let pngAdded = [];
let pngBody = '';
const docsBase = process.env.DOCS_BASE ?? (process.env.CI ? '' : originMain());
if (docsBase) {
  const { PR_NUMBER, GITHUB_API_URL, GITHUB_REPOSITORY, GH_TOKEN } = process.env;
  const res = PR_NUMBER && await fetch(`${GITHUB_API_URL}/repos/${GITHUB_REPOSITORY}/pulls/${PR_NUMBER}`, { headers: { authorization: `Bearer ${GH_TOKEN}` } });
  if (res && !res.ok) throw new Error(`sync: cannot read PR body, HTTP ${res.status}`);
  const pr = res ? await res.json() : null;
  const prBody = pr ? pr.body ?? '' : process.env.PR_BODY ?? '';
  // Title and body layout (issue-tracking.md "Mẫu PR"); a bot PR (Dependabot) writes its own text. PR_TITLE lets a local run check the title too.
  const prTitle = pr ? pr.title : process.env.PR_TITLE;
  // Only the bots this repository uses write their own PR text; any other login ending in [bot] is checked like a person.
  const botPr = ['dependabot[bot]', 'github-actions[bot]'].includes(pr?.user?.login);
  const base = `${docsBase}...HEAD`;
  const mergeBase = git('merge-base', docsBase, 'HEAD').trim();
  // Waiver lines count in the PR description or in any commit message on the branch: the local run reads commit
  // messages before the PR exists, and a rewritten description cannot drop them.
  const body = `${prBody}\n${git('log', '--format=%B', `${mergeBase}..HEAD`)}`;
  const changed = git('diff', '--name-only', base).split('\n').filter(Boolean);
  const numstat = git('diff', '--numstat', base).split('\n').filter(Boolean)
    .map((l) => { const [a, d, file] = l.split('\t'); return { file: renamedTo(file), added: Number(a), deleted: Number(d) }; });
  const floor = tierFloor(numstat, HOT_FILES);
  // Card gate (docs-system.md R4, issue-tracking.md): every PR names its card. A local run without PR_NUMBER or PR_BODY skips it.
  if ((PR_NUMBER || process.env.PR_BODY) && !CARD_LINE.test(body)) {
    errors.push(`card: the PR description or a commit message on this branch has no line, alone and unformatted: Card: https://github.com/${OPS_REPO}/issues/<number> (or Card: chờ tạo when the issue cannot be created yet)`);
  }
  // AGENTS.md rules on the branch (R11): new Markdown names, and the Ảnh QA and Design lines on PRs (same PR_NUMBER or PR_BODY condition as the card gate).
  errors.push(...markdownNameErrors(git('diff', '--name-only', '--diff-filter=A', base).split('\n').filter(Boolean)));
  // The pre-push hook has no PR body yet and passes this placeholder: the layout check waits for the PR run.
  const layout = !pr && prBody === '(pre-push)' ? [] : prBodyErrors(prBody);
  if ((PR_NUMBER || process.env.PR_BODY) && !botPr) errors.push(...layout, ...(prTitle === undefined ? [] : prTitleErrors(prTitle)),
    ...closesErrors([prBody, ...git('log', '--format=%B%x00', `${mergeBase}..HEAD`).split('\0')]));
  if (PR_NUMBER || process.env.PR_BODY) errors.push(...qaLineErrors(changed, body), ...designLineErrors(changed, body), ...bodyEmojiErrors(prBody));
  // Lines only a real PR can carry (plan T26): the review happens after the first push, so the pre-push run skips them.
  if (PR_NUMBER && !botPr) {
    // Findings and the Ponytail waiver are read from the PR description only: a pushed commit message cannot be rewritten.
    const reviewErrors = reviewLineErrors(changed, body, prBody);
    errors.push(...reviewErrors, ...egmLineErrors(isLongTask(numstat, HOT_FILES), body),
      ...remainingFindingsErrors(prBody), ...ponytailLineErrors(prBody));
    if (needsReview(changed) && !reviewErrors.length) errors.push(...staleReviewErrors(docsBase, reviewedShas(body)));
  }
  // Debt markers (plan T26): a marker this branch adds or rewrites says when to come back; a touched file with a marker is warned.
  const codeChanged = changed.filter((f) => CODE.test(f) && existsSync(f));
  const readCode = (f) => readFileSync(f, 'utf8');
  const addedLines = new Map(codeChanged.map((f) => [f, new Set(changedLineNumbers(git('diff', '-U0', base, '--', f)).added)]));
  errors.push(...debtMarkerErrors(codeChanged, readCode, addedLines));
  for (const f of debtMarkerFiles(codeChanged, readCode)) console.warn(`WARN debt marker: ${f} carries a debt marker; check whether this change can pay it off`);
  // Owner lock (R11): owner-dated spec sentences and test assertions change only with the owner's own words.
  const locked = changed.filter((f) => /^docs\/specs\/.*\.md$|^tests\/.*\.(m?js|cjs|ts)$/.test(f));
  errors.push(...ownerLockErrors(locked.map((file) => ({ file, ...diffLines(git('diff', '-U0', base, '--', file)) })), body));
  // One PR per card and the card claimed (AGENTS.md SSoT). Both need a real PR; a missing token or an unreadable card warns, never passes silently.
  if (PR_NUMBER) {
    const api = (path) => fetch(`${GITHUB_API_URL}/repos/${GITHUB_REPOSITORY}${path}`, { headers: { authorization: `Bearer ${GH_TOKEN}` } });
    const open = await api('/pulls?state=open&per_page=100');
    if (!open.ok) throw new Error(`one pr per card: cannot list open PRs, HTTP ${open.status}`);
    const openPrs = await open.json();
    errors.push(...sameCardErrors(PR_NUMBER, body, openPrs));
    await hotFileWarnings(api, PR_NUMBER, changed, openPrs);
    const id = cardId(body);
    let card = null;
    if (id && process.env.OPS_TOKEN) {
      const issue = await ops(`/issues/${id}`);
      if (issue?.ok) errors.push(...cardClaimErrors(card = await issue.json()));
      else console.warn(`WARN card claim: GitHub answered ${issue?.status ?? 'no response'} for ops issue ${id}; card status not checked`);
    } else if (id) console.warn('WARN card claim: secret OPS_TOKEN_READ is not set; card status not checked');
    // Trust tiers (agent-rule-verification-roles.md): from tầng 2 the card carries an approved plan, from tầng 3 a parent
    // plan card (Plan tổng). There an unreadable card or `Card: chờ tạo` fails instead of warning (owner 2026-11-23).
    errors.push(...tierLineErrors(floor, body, cardLevel(card)));
    const tier = Math.max(floor, declaredTier(body) ?? 0, cardLevel(card));
    if (tier >= 2 && !card) errors.push(`card plan: tầng ${tier} needs a readable card (secret OPS_TOKEN_READ set, a real Card: link); it was not read`);
    else if (tier === 2) errors.push(...planErrors(card.body, 'card'));
    else if (tier === 3) {
      const parent = await parentIssue(id);
      if (!parent) errors.push('card plan: tầng 3 needs the card as a sub-issue of a Plan tổng issue with the plan and its owner approval');
      else errors.push(...planErrors(parent.body, 'parent card (Plan tổng)'));
    }
  } else if (process.env.PR_BODY) errors.push(...tierLineErrors(floor, body));
  pngAdded = git('diff', '--name-only', '--diff-filter=A', base).split('\n').filter(isImageMaster);
  pngBody = body;
  const waived = /^Spec: không đổi - (?!<)\S/m.test(body);
  // Owners once per file: a PR renaming thousands of image variants otherwise runs owners() per spec per file (minutes).
  const changedOwners = new Map(changed.map((f) => [f, owners(f)]));
  for (const spec of specs) {
    const touched = changed.filter((f) => f !== spec.file && changedOwners.get(f).includes(spec));
    if (touched.length && !changed.includes(spec.file) && !waived) {
      errors.push(`sync: ${touched.join(', ')} changed but ${spec.file} did not; update the spec or add this line, alone and unformatted, to a commit message on this branch or the PR body: Spec: không đổi - <lý do>`);
    }
  }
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
const readText = (f) => readFileSync(f, 'utf8');
errors.push(...emojiErrors(tracked, readText), ...commentLanguageErrors(tracked, readText), ...cmsImportErrors(tracked, readText));
// SSoT (AGENTS.md): no secret files or token-shaped text in Git; ADR and work state live in the ops repository's issues.
errors.push(...secretFileErrors(tracked), ...secretTextErrors(tracked, readText), ...ssotPathErrors(tracked));
// PR workflows read no secret once the repo is private (docs/operations/pc-ci.md "Secret").
errors.push(...secretWorkflowErrors(tracked, readText));

// Site image masters and their AI PNG originals (agent-rule-ad-images.md "PNG gốc").
errors.push(...pngOriginErrors(git('ls-files', 'src/site/assets/content').split('\n').filter(isImageMaster), pngAdded, existsSync('docs/operations/png-goc.csv') ? readText('docs/operations/png-goc.csv') : '', pngBody));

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
