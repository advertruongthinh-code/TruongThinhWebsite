// Owner gate (static-release R10): a PR that touches an OWNER_REVIEW path gets the hold label, so Automerge waits for the
// owner. Runs from .github/workflows/owner-gate.yml (pull_request_target, code of main) with PR_NUMBER. Dependabot PRs carry
// hold from dependabot.yml, so their files are not read. Always ends with a success status `owner-gate` on the head commit;
// any API error throws first, so a failed run leaves no status. The log carries the PR number and counts only, never PR text.
import { pathToFileURL } from "node:url";
import { OWNER_REVIEW } from "../docs/agents-rules.mjs";
import { request } from "./nightly-card.mjs";

const PAGE = 100;

async function ownerGate({ GITHUB_REPOSITORY, GH_TOKEN, PR_NUMBER }) {
  const repo = `/repos/${GITHUB_REPOSITORY}`;
  const pr = await request(`${repo}/pulls/${PR_NUMBER}`, GH_TOKEN);
  let reason;
  if (pr.user?.login === "dependabot[bot]") {
    reason = "dependabot carries hold";
  } else {
    let matched = 0;
    for (let page = 1; ; page += 1) {
      const files = await request(`${repo}/pulls/${PR_NUMBER}/files?per_page=${PAGE}&page=${page}`, GH_TOKEN);
      matched += files.filter((f) => [f.filename, f.previous_filename].some((path) => path && OWNER_REVIEW.test(path))).length;
      if (files.length < PAGE) break;
    }
    const held = pr.labels.some((l) => l.name === "hold");
    if (matched && !held) await request(`${repo}/issues/${PR_NUMBER}/labels`, GH_TOKEN, { method: "POST", body: { labels: ["hold"] } });
    reason = !matched ? "no owner-review path" : `${matched} owner-review files, ${held ? "hold already set" : "hold added"}`;
  }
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
