// Owner gate (static-release R10): a PR with no label starting with type: gets type:task (owner 2026-12-06: every PR
// carries a label), and the head commit gets a success status `owner-gate`. The gate never adds hold: hold comes only from
// the owner, or from an agent the owner asked to hold that PR (owner 2026-12-13); a PR that carries hold is not merged.
// Runs from .github/workflows/owner-gate.yml (pull_request_target, code of main) with PR_NUMBER. Any API error throws
// first, so a failed run leaves no status. The log carries the PR number only.
// gate() is the rule itself; merge-gate (scripts/tooling/pc-ci/README.md) calls it once CI runs on the PC.
import { pathToFileURL } from "node:url";
import { request } from "./nightly-card.mjs";

const hasLabel = (pr, name) => pr.labels.some((l) => l.name === name);

// The labels to add and the status text for a PR (its labels).
export function gate(pr) {
  // POST only adds, so the labels already on the PR stay.
  const add = pr.labels.some((l) => l.name.startsWith("type:")) ? [] : ["type:task"];
  const reason = hasLabel(pr, "hold") ? "hold set, not merged until it is removed" : "gated";
  return { add, reason };
}

async function ownerGate({ GITHUB_REPOSITORY, GH_TOKEN, PR_NUMBER }) {
  const repo = `/repos/${GITHUB_REPOSITORY}`;
  const pr = await request(`${repo}/pulls/${PR_NUMBER}`, GH_TOKEN);
  const { add, reason } = gate(pr);
  if (add.length) await request(`${repo}/issues/${PR_NUMBER}/labels`, GH_TOKEN, { method: "POST", body: { labels: add } });
  await request(`${repo}/statuses/${pr.head.sha}`, GH_TOKEN, {
    method: "POST",
    body: { state: "success", context: "owner-gate", description: reason.slice(0, 140) },
  });
  return reason;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!/^\d+$/.test(process.env.PR_NUMBER ?? "")) throw new Error("owner-gate: PR_NUMBER is not a number");
  console.log(`owner-gate: PR #${process.env.PR_NUMBER}: ${await ownerGate(process.env)}`);
}
