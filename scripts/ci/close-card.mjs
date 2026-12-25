// Close card on merge (AGENTS.md "Card, label, board", owner 2026-12-01, #1316): a merged PR closes the card named in its
// `Card:` line (PR description or a commit message). First it ticks the boxes its `Done:` line names (#1668); a Done: item
// that names no single unticked box ticks nothing, comments and adds status:needs-update. A card with unticked steps is a plan with work left: it gets a comment
// and stays open. A card someone closed with unticked steps gets a comment saying so (owner 2026-12-06: ticks show
// progress). Runs from .github/workflows/card-close.yml with PR_NUMBER (Automerge dispatch) or MERGE_SHA (a push to
// main: the PRs merged by that commit). A card that already mentions the PR is left alone, so a re-run changes nothing.
import { pathToFileURL } from "node:url";
import { CARD_REPO, cardId, doneItems, openSteps } from "../docs/agents-rules.mjs";
import { tickDone } from "../tooling/card.mjs";
import { isStateLabel } from "./card-states.mjs";
import { request } from "./nightly-card.mjs";

const boxes = (markdown) => markdown.split("\n").filter((l) => /^\s*[-*] \[[ xX]\] /.test(l)).length;

// What to do with the card once its PR merged: null (nothing), or the comment, whether to close, the new body when Done:
// ticked boxes, and a label to add. `done` is the PR's doneItems list (null without a Done: line).
export function cardAction(card, pr, comments = [], done = null) {
  // Issues and pull requests share their numbers: a number that is a pull request is not a card.
  if (!card || card.pull_request || comments.some((c) => String(c.body).includes(pr.html_url))) return null;
  const merged = `${pr.html_url} đã merge (commit ${String(pr.merge_commit_sha).slice(0, 8)})`;
  let body = (card.body ?? "").replace(/\r\n/g, "\n");
  let ticked = null;
  if (done?.length && card.state === "open") {
    const result = tickDone(body, done, { again: true });
    if (result.failed.length) {
      // The PR's words reach the card as code spans only: this comment is written with the owner's account on the PC.
      const items = result.failed.map(({ item, reason }) => `\`${item.replaceAll("`", "")}\` ${reason}`).join("; ");
      return { close: false, label: "status:needs-update", comment: `${merged}; dòng Done: của PR không khớp card nên không tick ô nào (${items}). Sửa card hoặc tick bằng card.mjs tick, rồi gỡ status:needs-update.` };
    }
    if (result.body !== body) ticked = body = result.body;
  }
  const left = openSteps(body);
  if (card.state !== "open") {
    // Closed as not planned or duplicate keeps its unticked steps on purpose.
    if (!left || ["not_planned", "duplicate"].includes(card.state_reason)) return null;
    return { close: false, closed: true, comment: `${merged}; card đã đóng nhưng còn ${left} bước chưa tick: tick bước đã xong, hoặc mở lại card.` };
  }
  if (left) return { body: ticked, close: false, comment: `${merged}; card còn ${left} bước chưa tick (${boxes(body) - left}/${boxes(body)}) nên để mở.` };
  return { body: ticked, close: true, comment: `${merged}; card đóng tự động (close-card.mjs).` };
}

/** @param {string | number} number @param {{ GITHUB_REPOSITORY?: string, GH_TOKEN?: string }} env */
export async function closeFor(number, env) {
  const { GITHUB_REPOSITORY, GH_TOKEN } = env;
  const pr = await request(`/repos/${GITHUB_REPOSITORY}/pulls/${number}`, GH_TOKEN);
  if (!pr.merged) return `PR #${number} is not merged`;
  const commits = await request(`/repos/${GITHUB_REPOSITORY}/pulls/${number}/commits?per_page=100`, GH_TOKEN);
  const text = [pr.body ?? "", ...commits.map((c) => c.commit.message)].join("\n");
  const id = cardId(text);
  if (!id) return `PR #${number}: no card`;
  const onCard = (path, options) => request(`/repos/${CARD_REPO}/issues/${id}${path}`, GH_TOKEN, options);
  // A Card: link to a missing issue is the PR's mistake, not a reason to turn main red: warn and go on.
  const card = await onCard("").catch((error) => (console.warn(`close-card: PR #${number}: card #${id} unreadable: ${error.message}`), null));
  // Only comments since the merge can mention it, so a card with hundreds of older comments is still read in one page.
  const since = `/comments?per_page=100&since=${encodeURIComponent(pr.merged_at)}`;
  const done = doneItems(text);
  let action = card && cardAction(card, pr, card.state === "open" || openSteps(card.body) ? await onCard(since) : [], done);
  if (!action) return `PR #${number}: card #${id} left as it is`;
  // Tick and close first, then say so: a failed write never leaves a comment claiming it. The body is read again right
  // before the write, so an edit made meanwhile is ticked too, not overwritten.
  if (action.body) {
    const fresh = await onCard("");
    if (fresh.body !== card.body) action = cardAction(fresh, pr, [], done) ?? action;
    if (action.body) await onCard("", { method: "PATCH", body: { body: action.body } });
  }
  if (action.label) await onCard("/labels", { method: "POST", body: { labels: [action.label] } });
  if (action.close) {
    await onCard("", { method: "PATCH", body: { state: "closed", state_reason: "completed" } });
    for (const { name } of card.labels.filter((l) => isStateLabel(l.name))) {
      await onCard(`/labels/${encodeURIComponent(name)}`, { method: "DELETE" });
    }
  }
  await onCard("/comments", { method: "POST", body: { body: action.comment } });
  const state = action.close ? "closed" : action.closed ? "closed with unticked steps, reported" : action.label ? "Done: mismatch, reported" : "kept open";
  return `PR #${number}: card #${id} ${action.body ? "ticked, " : ""}${state}`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const env = process.env;
  if (env.PR_NUMBER && !/^\d+$/.test(env.PR_NUMBER)) throw new Error(`close-card: PR_NUMBER "${env.PR_NUMBER}" is not a number`);
  const numbers = env.PR_NUMBER ? [env.PR_NUMBER]
    : (await request(`/repos/${env.GITHUB_REPOSITORY}/commits/${env.MERGE_SHA}/pulls`, env.GH_TOKEN)).filter((p) => p.merged_at).map((p) => p.number);
  for (const number of numbers) console.log(`close-card: ${await closeFor(number, env)}`);
  if (!numbers.length) console.log(`close-card: ${env.MERGE_SHA} merged no PR`);
}
