// Independent AI review in CI (ci-evidence-shots.md R3, ops#9 PR3h, owner 2026-11-30): a ready PR at tầng 2 or 3 gets a review
// by a fresh Claude session that the implementing thread cannot write or skip. The workflow runs on pull_request_target from
// main's copy of this script; the PR head is only read. The result is the commit status `ai-review` on the PR head.
//   node <trusted>/scripts/ci/ai-review.mjs gate   decides whether to review: prints run=true|false for GITHUB_OUTPUT
//   node <trusted>/scripts/ci/ai-review.mjs post   comments the reviewer's structured verdict and sets the status
// Run both from the PR checkout (cwd), so `git diff` sees the PR; env: GH_TOKEN, GITHUB_REPOSITORY, PR_NUMBER, HEAD_SHA,
// BASE_REF, PR_BODY (gate), STRUCTURED (post, the action's structured_output).
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { HOT_FILES, declaredTier, renamedTo, tierFloor } from "../docs/agents-rules.mjs";

export const VERDICTS = ["đạt", "cần sửa"];
export const CONTEXT = "ai-review";

// The tier qa-docs also enforces: the higher of the declared line and the floor computed from the diff (card labels need the
// ops token and qa-docs already holds the declared line at or above them).
export function prTier(body, numstat) {
  return Math.max(declaredTier(body ?? "") ?? 0, tierFloor(numstat, HOT_FILES));
}

export function parseVerdict(text) {
  let data;
  try { data = typeof text === "string" ? JSON.parse(text) : text; } catch { return { verdict: "cần sửa", findings: [], error: "the review returned no readable verdict" }; }
  const known = VERDICTS.includes(data?.verdict);
  return { verdict: known ? data.verdict : "cần sửa", findings: Array.isArray(data?.findings) ? data.findings : [], error: known ? null : "the verdict is missing or unknown" };
}

// PR comment: a hidden marker with the reviewed commit, the verdict, then one line per finding.
export function commentBody({ verdict, findings, error }, sha) {
  const lines = findings.map((f) => `- **${f.severity ?? "?"}** \`${f.file ?? "?"}:${f.line ?? "?"}\`: ${f.problem ?? ""}${f.fix ? ` Sửa: ${f.fix}` : ""}`);
  return [
    `<!-- ai-review sha=${sha} verdict=${verdict} -->`,
    `## Review độc lập (CI): ${verdict}`,
    "",
    `Commit: \`${sha}\`${error ? `. Lỗi: ${error}` : ""}`,
    "",
    ...(lines.length ? lines : ["Không có finding."]),
  ].join("\n");
}

const api = async (path, { method = "GET", body } = {}) => {
  const { GITHUB_API_URL = "https://api.github.com", GITHUB_REPOSITORY, GH_TOKEN } = process.env;
  const res = await fetch(`${GITHUB_API_URL}/repos/${GITHUB_REPOSITORY}${path}`, {
    method,
    headers: { authorization: `Bearer ${GH_TOKEN}`, accept: "application/vnd.github+json", "content-type": "application/json" },
    body: body && JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`ai-review: ${method} ${path} HTTP ${res.status}`);
  return res.json();
};
const setStatus = (sha, state, description) =>
  api(`/statuses/${sha}`, { method: "POST", body: { context: CONTEXT, state, description: description.slice(0, 140) } });

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const mode = process.argv[2];
  const { HEAD_SHA, PR_NUMBER, BASE_REF, PR_BODY, STRUCTURED, GITHUB_OUTPUT } = process.env;
  if (mode === "gate") {
    // A commit already reviewed with "đạt" is not reviewed again (a description edit re-runs the workflow).
    const statuses = await api(`/commits/${HEAD_SHA}/statuses?per_page=100`);
    const latest = statuses.find((s) => s.context === CONTEXT);
    execFileSync("git", ["fetch", "-q", "origin", BASE_REF]);
    const numstat = execFileSync("git", ["diff", "--numstat", `origin/${BASE_REF}...HEAD`], { encoding: "utf8" }).split("\n").filter(Boolean)
      .map((l) => { const [a, d, file] = l.split("\t"); return { file: renamedTo(file), added: Number(a), deleted: Number(d) }; });
    const tier = prTier(PR_BODY, numstat);
    let run = false;
    if (latest?.state === "success" && /^đạt/.test(latest.description ?? "")) console.log(`already reviewed: ${latest.description}`);
    else if (tier < 2) await setStatus(HEAD_SHA, "success", `tầng ${tier}: không cần review CI`);
    else { run = true; await setStatus(HEAD_SHA, "pending", `tầng ${tier}: đang review`); }
    console.log(`tier ${tier}, run ${run}`);
    if (GITHUB_OUTPUT) (await import("node:fs")).appendFileSync(GITHUB_OUTPUT, `run=${run}\n`);
  } else if (mode === "post") {
    const result = STRUCTURED ? parseVerdict(STRUCTURED) : { verdict: "cần sửa", findings: [], error: "the review returned no verdict" };
    await api(`/issues/${PR_NUMBER}/comments`, { method: "POST", body: { body: commentBody(result, HEAD_SHA) } });
    await setStatus(HEAD_SHA, result.verdict === "đạt" ? "success" : "failure", result.verdict === "đạt" ? "đạt" : `cần sửa: ${result.findings.length} finding`);
    console.log(`verdict ${result.verdict}`);
  } else {
    console.error("usage: node scripts/ci/ai-review.mjs gate | post");
    process.exitCode = 2;
  }
}
