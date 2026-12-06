// Body checks for issues and PRs (AGENTS.md "Theo dõi việc", ops#67). Pure functions with no imports: qa:docs, the HK13/HK14
// hooks and the tick tool all read the same rules from here (agents-rules.mjs re-exports them).

// Heading sections of a Markdown text, outside code fences: [{ title, lines }] where lines run to the next heading.
export function headingSections(markdown) {
  const out = [];
  let fenced = false;
  for (const raw of (markdown ?? '').split(/\r?\n/)) {
    // A heading typed with combining marks (NFD) still compares equal to the template's.
    const line = raw.normalize('NFC');
    if (/^\s*(```|~~~)/.test(line)) fenced = !fenced;
    const heading = !fenced && line.match(/^(#{1,6}) (.*)$/);
    if (heading) out.push({ title: heading[2].trimEnd(), level: heading[1].length, lines: [] });
    else out.at(-1)?.lines.push(line);
  }
  // A section runs to the next heading of the same or a higher level: its sub-sections belong to it.
  return out.map((s, i) => {
    const lines = [...s.lines];
    for (let j = i + 1; j < out.length && out[j].level > s.level; j += 1) { lines.push(`${'#'.repeat(out[j].level)} ${out[j].title}`); for (const l of out[j].lines) lines.push(l); }
    return { title: s.title, lines, ownLines: s.lines };
  });
}
export const TASK_ITEM = /^\s*[-*] \[[ xX]\] (.*)$/;
export const taskItems = (lines) => {
  let fenced = false;
  return lines.filter((l) => { if (/^\s*(```|~~~)/.test(l)) fenced = !fenced; return !fenced && TASK_ITEM.test(l); });
};

// Issue and PR writing (AGENTS.md "Theo dõi việc", ops#67, modelled on PrintWork). The five progress steps every card
// from tier 2 carries, in this order; the last box is ticked only with the owner's own words (card-tick.mjs).
export const PROGRESS_STEPS = ['Đã rõ yêu cầu', 'Đã làm xong', 'Đã kiểm và review', 'Đã lên main', 'Owner nghiệm thu'];
// Heading of the technical-task section: one tick box per task (owner 2026-12-06, modelled on PrintWork). Every check reads this name.
export const PLAN_HEADING = 'Việc kỹ thuật';
const HEAVY_SECTIONS = ['Tệp sẽ sửa', 'Rủi ro', 'Cách hoàn tác', 'Cách kiểm'];

export function progressErrors(markdown) {
  const section = headingSections(markdown).find((s) => s.title === 'Tiến độ');
  if (!section) return ['issue body: no heading "Tiến độ" with the five progress steps (issue-tracking.md "Mẫu issue")'];
  // Only the boxes directly under the heading: a sub-section may hold other lists.
  const items = taskItems(section.ownLines).map((l) => l.match(TASK_ITEM)[1].trim());
  if (items.length === PROGRESS_STEPS.length && PROGRESS_STEPS.every((step, i) => items[i].startsWith(step))) return [];
  return [`issue body: "Tiến độ" must hold exactly these boxes in this order: ${PROGRESS_STEPS.join(', ')}`];
}

// `labels` is the label list of a card being created, or null for an edit, where only an existing "Tiến độ" is kept valid.
// Tier 2-3 cards and Plan issues carry Tiến độ and the PLAN_HEADING section; tier 2-3 tasks also name files, risk, rollback and verification.
export function issueBodyErrors(body, { labels }) {
  if (labels === null) return headingSections(body).some((s) => s.title === 'Tiến độ') ? progressErrors(body) : [];
  const types = labels.filter((l) => l.startsWith('type:'));
  if (types.length !== 1) return [`issue labels: exactly one label type:plan|task|bug|qa|adr is required, found ${types.length}`];
  const tier = Math.max(0, ...labels.filter((l) => /^tier:\d$/.test(l)).map((l) => Number(l.slice(5))));
  if (tier < 2 && types[0] !== 'type:plan') return [];
  const errors = [...progressErrors(body)];
  if (!headingSections(body).some((s) => s.title === PLAN_HEADING && taskItems(s.lines).length)) errors.push(`issue body: no heading "${PLAN_HEADING}" followed by task-list steps`);
  if (types[0] === 'type:task' && tier >= 2) {
    const have = new Set(headingSections(body).map((s) => s.title));
    const missing = HEAVY_SECTIONS.filter((h) => !have.has(h));
    if (missing.length) errors.push(`issue body: a tier ${tier} task needs the headings: ${missing.join(', ')}`);
  }
  return errors;
}

// PR title `type(scope): description` (Conventional Commits, modelled on PrintWork) and the body sections that tell the
// reviewer what changed, what is still open and what was checked.
// GitHub's Revert button titles a PR `Revert "<old title>"`; that form passes too.
export const PR_TITLE = /^((feat|fix|docs|chore|test|refactor|ci|perf)(\([a-z0-9-]+\))?!?: \S|Revert ")/;
export const prTitleErrors = (title) => (PR_TITLE.test(title ?? '') ? []
  : [`pr title: "${String(title ?? '').slice(0, 60)}" is not type(scope): description with type one of feat, fix, docs, chore, test, refactor, ci, perf`]);

// A template hint line `<...>`: not an autolink (`://`) and not an HTML tag such as `<details>`.
const isHint = (line) => /^\s*<[^<>]*>\s*$/.test(line) && !line.includes('://') && !/^\s*<\/?[a-z][a-z0-9-]*[\s/>]/i.test(line);
// What a section really says: template hint lines, sub-headings and HTML comments (even across lines) dropped.
export const sectionContent = (lines) => lines.filter((l) => !isHint(l) && !/^#{1,6} /.test(l)).join('\n').replace(/<!--[\s\S]*?-->/g, '');

// Commits name the card with `Refs`: `Card close` closes it once no box is left unticked, `Closes` would skip that gate.
export const closesErrors = (messages) => messages
  .filter((m) => /(?:^|\s)(close[sd]?|fix(e[sd])?|resolve[sd]?):? +(\S*#\d+|https?:\/\/\S+\/issues\/\d+)/im.test(m))
  .map(() => 'closing keyword: the PR description or a commit message uses Closes, Fixes or Resolves with an issue; write Refs <card link> (issue-tracking.md "Mẫu issue và PR")');

const PR_SECTIONS = ['Đã làm', 'Còn mở cần kiểm', 'Kiểm'];
export function prBodyErrors(body) {
  const sections = headingSections(body);
  return PR_SECTIONS.flatMap((name) => {
    const section = sections.find((s) => s.title === name);
    // An HTML comment and a template hint line `<...>` are not content.
    const text = sectionContent(section?.lines ?? []).trim();
    if (!section) return [`pr body: no heading "${name}" (pull_request_template.md)`];
    return text ? [] : [`pr body: the section "${name}" is empty; write "Không có" if there is nothing to say`];
  });
}

