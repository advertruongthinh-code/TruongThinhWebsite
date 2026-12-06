// Owner gate (static-release R10): a PR that touches an OWNER_REVIEW path gets the hold label, so Automerge waits for the
// owner. A PR with no label starting with type: gets type:task in the same request (owner 2026-12-06: every PR carries a
// label). Runs from .github/workflows/owner-gate.yml (pull_request_target, code of main) with PR_NUMBER. Dependabot PRs are
// read like any PR, so a push after the owner removes hold re-holds them. The files API lists at most 3000 files: a PR whose
// listed files fall short of changed_files gets hold too. Always ends with a success status `owner-gate` on the head
// commit; any API error throws first, so a failed run leaves no status. The log carries the PR number and counts only.
import { pathToFileURL } from "node:url";
import { OWNER_REVIEW } from "../docs/agents-rules.mjs";
import { request } from "./nightly-card.mjs";

const PAGE = 100;
const MAX_PAGES = 30; // GitHub lists at most 3000 files of a PR.

async function ownerGate({ GITHUB_REPOSITORY, GH_TOKEN, PR_NUMBER }) {
  const repo = `/repos/${GITHUB_REPOSITORY}`;
  const pr = await request(`${repo}/pulls/${PR_NUMBER}`, GH_TOKEN);
  if (!Number.isInteger(pr.changed_files)) throw new Error("owner-gate: changed_files is not an integer");
  let listed = 0;
  let matched = 0;
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const files = await request(`${repo}/pulls/${PR_NUMBER}/files?per_page=${PAGE}&page=${page}`, GH_TOKEN);
    listed += files.length;
    matched += files.filter((f) => [f.filename, f.previous_filename].some((path) => path && OWNER_REVIEW.test(path))).length;
    if (files.length < PAGE) break;
  }
  const truncated = listed < pr.changed_files;
  const held = pr.labels.some((l) => l.name === "hold");
  const needsHold = matched > 0 || truncated;
  // POST only adds, so the labels already on the PR stay.
  const add = [...(needsHold && !held ? ["hold"] : []), ...(pr.labels.some((l) => l.name.startsWith("type:")) ? [] : ["type:task"])];
  if (add.length) await request(`${repo}/issues/${PR_NUMBER}/labels`, GH_TOKEN, { method: "POST", body: { labels: add } });
  const found = truncated ? `${listed} of ${pr.changed_files} files listed` : `${matched} owner-review files`;
  const reason = !needsHold ? "no owner-review path" : `${found}, ${held ? "hold already set" : "hold added"}`;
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
