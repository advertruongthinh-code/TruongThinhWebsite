// Close card on merge (issue-tracking.md rule 5, owner 2026-12-01, ops#28): a merged PR closes the ops card named in its
// `Card:` line (PR description or a commit message). A card with unticked steps is a plan with work left: it gets a comment
// and stays open. Safe to run twice: a closed card is left as it is. Runs from .github/workflows/card-close.yml.
import { pathToFileURL } from "node:url";
import { OPS_REPO, cardId, openSteps } from "../docs/agents-rules.mjs";
import { request } from "./nightly-card.mjs";

// What to do with the card once its PR merged: null (nothing), or the comment and whether to close.
export function cardAction(card, pr) {
  if (!card || card.state !== "open") return null;
  const left = openSteps(card.body);
  const merged = `${pr.html_url} đã merge (commit ${String(pr.merge_commit_sha).slice(0, 8)})`;
  if (left) return { close: false, comment: `${merged}; card còn ${left} bước chưa tick nên để mở.` };
  return { close: true, comment: `${merged}; card tự đóng (card-close.yml).` };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { GITHUB_REPOSITORY, GH_TOKEN, OPS_TOKEN, PR_NUMBER } = process.env;
  const pr = await request(`/repos/${GITHUB_REPOSITORY}/pulls/${PR_NUMBER}`, GH_TOKEN);
  if (!pr.merged) {
    console.log(`close-card: PR #${PR_NUMBER} is not merged`);
  } else {
    const commits = await request(`/repos/${GITHUB_REPOSITORY}/pulls/${PR_NUMBER}/commits?per_page=100`, GH_TOKEN);
    const id = cardId([pr.body ?? "", ...commits.map((c) => c.commit.message)].join("\n"));
    const ops = (path, options) => request(`/repos/${OPS_REPO}/issues/${id}${path}`, OPS_TOKEN, options);
    const card = id && await ops("");
    const action = cardAction(card, pr);
    if (!action) console.log(`close-card: PR #${PR_NUMBER}: ${id ? `card #${id} already closed` : "no card"}`);
    else {
      await ops("/comments", { method: "POST", body: { body: action.comment } });
      if (action.close) {
        const labels = card.labels.map((l) => l.name).filter((name) => !name.startsWith("status:"));
        await ops("", { method: "PATCH", body: { state: "closed", state_reason: "completed", labels } });
      }
      console.log(`close-card: PR #${PR_NUMBER}: card #${id} ${action.close ? "closed" : "kept open"}`);
    }
  }
}
