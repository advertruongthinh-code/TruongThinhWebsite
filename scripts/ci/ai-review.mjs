// Independent AI review in CI (ci-evidence-shots.md R3, ops#9 PR3h, owner 2026-11-30): a ready PR that declares tầng 2 or 3
// gets a review by a fresh Claude session that the implementing thread cannot write or skip. Two steps around the review:
//   node scripts/ci/ai-review.mjs tier            prints the declared tier of the PR body (0 when none), for the job's `if`
//   node scripts/ci/ai-review.mjs post <file>     reads the reviewer's verdict file, comments it on the PR, exits 1 unless "đạt"
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { declaredTier } from "../docs/agents-rules.mjs";

export const VERDICTS = ["đạt", "cần sửa"];

// The reviewer writes { verdict, findings: [{ severity, file, line, problem, fix }] }; anything else counts as "cần sửa".
export function parseVerdict(text) {
  let data;
  try { data = JSON.parse(text); } catch { return { verdict: "cần sửa", findings: [], error: "the verdict file is not JSON" }; }
  const verdict = VERDICTS.includes(data?.verdict) ? data.verdict : "cần sửa";
  const findings = Array.isArray(data?.findings) ? data.findings : [];
  return { verdict, findings, error: VERDICTS.includes(data?.verdict) ? null : "the verdict is missing or unknown" };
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

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [mode, file] = process.argv.slice(2);
  if (mode === "tier") {
    console.log(declaredTier(process.env.PR_BODY ?? "") ?? 0);
  } else if (mode === "post") {
    let text = "";
    try { text = readFileSync(file, "utf8"); } catch { /* the reviewer wrote no file */ }
    const result = text ? parseVerdict(text) : { verdict: "cần sửa", findings: [], error: "the reviewer wrote no verdict file" };
    const body = commentBody(result, process.env.HEAD_SHA ?? "unknown");
    const { GITHUB_API_URL = "https://api.github.com", GITHUB_REPOSITORY, GH_TOKEN, PR_NUMBER } = process.env;
    const res = await fetch(`${GITHUB_API_URL}/repos/${GITHUB_REPOSITORY}/issues/${PR_NUMBER}/comments`, {
      method: "POST",
      headers: { authorization: `Bearer ${GH_TOKEN}`, accept: "application/vnd.github+json", "content-type": "application/json" },
      body: JSON.stringify({ body }),
    });
    if (!res.ok) throw new Error(`ai-review: comment HTTP ${res.status}`);
    console.log(body);
    process.exitCode = result.verdict === "đạt" ? 0 : 1;
  } else {
    console.error("usage: node scripts/ci/ai-review.mjs tier | post <verdict.json>");
    process.exitCode = 2;
  }
}
