// Close card on merge (issue-tracking.md rule 5, owner 2026-12-01, ops#28): a merged PR closes the ops card named in its
// `Card:` line (PR description or a commit message). A card with unticked steps is a plan with work left: it gets a comment
// and stays open. A card someone closed with unticked steps gets a comment saying so (owner 2026-12-06: ticks show
// progress). Runs from .github/workflows/card-close.yml with PR_NUMBER (Automerge dispatch) or MERGE_SHA (a push to
// main: the PRs merged by that commit). A card that already mentions the PR is left alone, so a re-run changes nothing.
import { pathToFileURL } from "node:url";
import { OPS_REPO, cardId, openSteps } from "../docs/agents-rules.mjs";
import { isStateLabel } from "./card-states.mjs";
import { request } from "./nightly-card.mjs";

// What to do with the card once its PR merged: null (nothing), or the comment and whether to close.
export function cardAction(card, pr, comments = []) {
  // An issue number that is a pull request of the ops repository is not a card.
  if (!card || card.pull_request || comments.some((c) => String(c.body).includes(pr.html_url))) return null;
  const left = openSteps(card.body);
  const merged = `${pr.html_url} đã merge (commit ${String(pr.merge_commit_sha).slice(0, 8)})`;
  if (card.state !== "open") {
    // Closed as not planned or duplicate keeps its unticked steps on purpose.
    if (!left || ["not_planned", "duplicate"].includes(card.state_reason)) return null;
    return { close: false, closed: true, comment: `${merged}; card đã đóng nhưng còn ${left} bước chưa tick: tick bước đã xong, hoặc mở lại card.` };
  }
  if (left) return { close: false, comment: `${merged}; card còn ${left} bước chưa tick nên để mở.` };
  return { close: true, comment: `${merged}; card đóng tự động (card-close.yml).` };
}

export async function closeFor(number, { GITHUB_REPOSITORY, GH_TOKEN, OPS_TOKEN }) {
  const pr = await request(`/repos/${GITHUB_REPOSITORY}/pulls/${number}`, GH_TOKEN);
  if (!pr.merged) return `PR #${number} is not merged`;
  const commits = await request(`/repos/${GITHUB_REPOSITORY}/pulls/${number}/commits?per_page=100`, GH_TOKEN);
  const id = cardId([pr.body ?? "", ...commits.map((c) => c.commit.message)].join("\n"));
  if (!id) return `PR #${number}: no card`;
  const ops = (path, options) => request(`/repos/${OPS_REPO}/issues/${id}${path}`, OPS_TOKEN, options);
  // A Card: link to a missing issue is the PR's mistake, not a reason to turn main red: warn and go on.
  const card = await ops("").catch((error) => (console.warn(`close-card: PR #${number}: card #${id} unreadable: ${error.message}`), null));
  // Only comments since the merge can mention it, so a card with hundreds of older comments is still read in one page.
  const since = `/comments?per_page=100&since=${encodeURIComponent(pr.merged_at)}`;
  const action = card && cardAction(card, pr, card.state === "open" || openSteps(card.body) ? await ops(since) : []);
  if (!action) return `PR #${number}: card #${id} left as it is`;
  // Close first, then say so: a failed close never leaves a comment claiming it.
  if (action.close) {
    await ops("", { method: "PATCH", body: { state: "closed", state_reason: "completed" } });
    for (const { name } of card.labels.filter((l) => isStateLabel(l.name))) {
      await ops(`/labels/${encodeURIComponent(name)}`, { method: "DELETE" });
    }
  }
  await ops("/comments", { method: "POST", body: { body: action.comment } });
  return `PR #${number}: card #${id} ${action.close ? "closed" : action.closed ? "closed with unticked steps, reported" : "kept open"}`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const env = process.env;
  // Same as nightly-card: without the write token, say so and leave the run green.
  if (!env.OPS_TOKEN) {
    console.warn("close-card: secret OPS_TOKEN of the environment ops is not set; no card closed");
    process.exit(0);
  }
  if (env.PR_NUMBER && !/^\d+$/.test(env.PR_NUMBER)) throw new Error(`close-card: PR_NUMBER "${env.PR_NUMBER}" is not a number`);
  const numbers = env.PR_NUMBER ? [env.PR_NUMBER]
    : (await request(`/repos/${env.GITHUB_REPOSITORY}/commits/${env.MERGE_SHA}/pulls`, env.GH_TOKEN)).filter((p) => p.merged_at).map((p) => p.number);
  for (const number of numbers) console.log(`close-card: ${await closeFor(number, env)}`);
  if (!numbers.length) console.log(`close-card: ${env.MERGE_SHA} merged no PR`);
}
