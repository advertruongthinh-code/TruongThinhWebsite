// Card and commit rules shared by qa:docs and the tick tool (agents-rules.mjs re-exports them). Pure, no imports.

// Commits name the card with `Refs`: `Card close` closes it after the merge, `Closes` would skip that path.
export const closesErrors = (messages) => messages
  .filter((m) => /(?:^|\s)(close[sd]?|fix(e[sd])?|resolve[sd]?):? +(\S*#\d+|https?:\/\/\S+\/issues\/\d+)/im.test(m))
  .map(() => 'closing keyword: the PR description or a commit message uses Closes, Fixes or Resolves with an issue; write Refs <card link> (AGENTS.md)');

// `Done: <box text>; <box text>` or `Done: none` in the PR description or a commit message (#1668): the boxes of the card
// this PR finishes, ticked by the merge step only (close-card.mjs). null when no such line; a list without `none`.
export function doneItems(text) {
  const lines = [...text.matchAll(/^Done: (.+)$/gm)].map((m) => m[1].trim());
  if (!lines.length) return null;
  return [...new Set(lines.filter((l) => l.toLowerCase() !== 'none').flatMap((l) => l.split(';')).map((s) => s.trim()).filter(Boolean))];
}
