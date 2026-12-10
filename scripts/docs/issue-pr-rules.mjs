// Card and commit rules shared by qa:docs and the tick tool (agents-rules.mjs re-exports them). Pure, no imports.

// The progress boxes card-tick.mjs knows; the last box is ticked only with the owner's own words.
export const PROGRESS_STEPS = ['Đã rõ yêu cầu', 'Đã làm xong', 'Đã kiểm và review', 'Đã lên main', 'Owner nghiệm thu'];

// Commits name the card with `Refs`: `Card close` closes it after the merge, `Closes` would skip that path.
export const closesErrors = (messages) => messages
  .filter((m) => /(?:^|\s)(close[sd]?|fix(e[sd])?|resolve[sd]?):? +(\S*#\d+|https?:\/\/\S+\/issues\/\d+)/im.test(m))
  .map(() => 'closing keyword: the PR description or a commit message uses Closes, Fixes or Resolves with an issue; write Refs <card link> (issue-tracking.md)');
