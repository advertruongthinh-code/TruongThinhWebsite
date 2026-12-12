// Owner gate (static-release R10): a PR that touches an OWNER_REVIEW path (CMS, workflows, secret guards) gets the hold
// label, so Automerge waits until the agent removes it once the work is done (owner 2026-12-10, ops#77). A PR with no
// label starting with type: gets type:task in the same request (owner 2026-12-06: every PR carries a label). Runs from
// .github/workflows/owner-gate.yml (pull_request_target, code of main) with PR_NUMBER. Dependabot PRs are read like any
// PR, so a push after hold is removed re-holds them. The files API lists at most 3000 files: a PR whose listed files fall
// short of changed_files gets hold too. Always ends with a success status `owner-gate` on the head commit; any API error
// throws first, so a failed run leaves no status. The log carries the PR number and counts only.
// gate() is the rule itself; merge-gate (docs/operations/pc-ci.md) calls it once CI runs on the PC.
import { pathToFileURL } from "node:url";
import { OWNER_REVIEW } from "../docs/agents-rules.mjs";
import { request } from "./nightly-card.mjs";

const PAGE = 100;
const MAX_PAGES = 30; // GitHub lists at most 3000 files of a PR.

// Every listed file of a PR, page by page; `get` returns one page of the files API.
export async function listPrFiles(get) {
  const all = [];
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const files = await get(`?per_page=${PAGE}&page=${page}`);
    all.push(...files);
    if (files.length < PAGE) break;
  }
  return all;
}

// The labels to add and the status text for a PR (labels, changed_files) and its listed files.
export function gate(pr, files) {
  if (!Number.isInteger(pr.changed_files)) throw new Error("owner-gate: changed_files is not an integer");
  const matched = files.filter((f) => [f.filename, f.previous_filename].some((path) => path && OWNER_REVIEW.test(path))).length;
  const truncated = files.length < pr.changed_files;
  const held = pr.labels.some((l) => l.name === "hold");
  const needsHold = matched > 0 || truncated;
  // POST only adds, so the labels already on the PR stay.
  const add = [...(needsHold && !held ? ["hold"] : []), ...(pr.labels.some((l) => l.name.startsWith("type:")) ? [] : ["type:task"])];
  const found = truncated ? `${files.length} of ${pr.changed_files} files listed` : `${matched} owner-review files`;
  const reason = !needsHold ? "no owner-review path" : `${found}, ${held ? "hold already set" : "hold added"}`;
  return { add, needsHold, reason };
}

async function ownerGate({ GITHUB_REPOSITORY, GH_TOKEN, PR_NUMBER }) {
  const repo = `/repos/${GITHUB_REPOSITORY}`;
  const pr = await request(`${repo}/pulls/${PR_NUMBER}`, GH_TOKEN);
  const files = await listPrFiles((query) => request(`${repo}/pulls/${PR_NUMBER}/files${query}`, GH_TOKEN));
  const { add, reason } = gate(pr, files);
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
