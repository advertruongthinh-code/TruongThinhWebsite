// Independent AI review in CI (ci-evidence-shots.md R3, ops#9 PR3h, owner 2026-11-30): a ready PR at tầng 2 or 3 gets a review
// by a fresh Claude session that the implementing thread cannot write, skip or forge. The workflow runs on pull_request_target;
// this script always runs from main's checkout and talks to the API only (it never runs code of the PR):
//   gate   decides whether to review (prints run=true|false to GITHUB_OUTPUT), marks the status pending or passes tầng < 2
//   post   turns the reviewer's structured verdict into a PR comment and the signed commit status `ai-review`
// A success status carries an HMAC of "<sha>:pass" keyed by AI_REVIEW_KEY, a secret of the main-only environment `ops`:
// a status posted by any other workflow (a PR can add one) has no valid signature, and Automerge ignores it.
// Env: GH_TOKEN, GITHUB_REPOSITORY, PR_NUMBER, HEAD_SHA, AI_REVIEW_KEY, PR_BODY (gate), STRUCTURED (post).
import { createHmac, timingSafeEqual } from "node:crypto";
import { appendFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { HOT_FILES, SECRET_TEXT, declaredTier, tierFloor } from "../docs/agents-rules.mjs";

export const VERDICTS = ["đạt", "cần sửa"];
export const CONTEXT = "ai-review";

export const signature = (key, sha) => createHmac("sha256", key).update(`${sha}:pass`).digest("hex").slice(0, 32);

// A success status is genuine only with the signature for this commit at the end of its description.
export function signedPass(status, key, sha) {
  if (status?.state !== "success" || !key) return false;
  const got = String(status.description ?? "").match(/sig ([0-9a-f]{32})$/)?.[1];
  if (!got) return false;
  const want = signature(key, sha);
  return timingSafeEqual(Buffer.from(got), Buffer.from(want));
}

// The tier qa-docs also enforces: the higher of the declared line and the floor computed from the PR's files.
export function prTier(body, numstat) {
  return Math.max(declaredTier(body ?? "") ?? 0, tierFloor(numstat, HOT_FILES));
}

// Token shapes of the qa:docs secret check, plus any long unbroken base64-like run: the verdict lands in a public comment,
// so a prompt-injected reviewer must not be able to publish a secret it read.
const LONG_TOKEN = /[A-Za-z0-9+/=_-]{60,}/;
// Also with whitespace removed, so a token spaced out or split across fields still shows; a run counts only when it looks
// random (upper and lower case and digits), so ordinary prose joined together does not.
const randomLooking = (run) => /[A-Z]/.test(run) && /[a-z]/.test(run) && (run.match(/\d/g) ?? []).length >= 3;
export const leaksSecret = (text) => SECRET_TEXT.some(([, re]) => re.test(text) || re.test(text.replace(/\s+/g, "")))
  || [text, text.replace(/\s+/g, "")].some((t) => (t.match(new RegExp(LONG_TOKEN.source, "g")) ?? []).some(randomLooking));
const FIELD_MAX = 600;

export function parseVerdict(text) {
  let data;
  try { data = typeof text === "string" ? JSON.parse(text) : text; } catch { return { verdict: "cần sửa", findings: [], error: "the review returned no readable verdict" }; }
  const known = VERDICTS.includes(data?.verdict);
  const findings = (Array.isArray(data?.findings) ? data.findings : []).map((f) => Object.fromEntries(
    ["severity", "file", "line", "problem", "fix"].map((k) => [k, typeof f?.[k] === "string" ? f[k].slice(0, FIELD_MAX) : f?.[k]])));
  // Each field joined across findings, and all fields of a finding joined, with nothing between: a token split across
  // findings or fields joins back up.
  const KEYS = ["severity", "file", "problem", "fix"];
  const joined = [...KEYS.map((k) => findings.map((f) => (typeof f[k] === "string" ? f[k] : "")).join("")),
    ...findings.map((f) => KEYS.map((k) => (typeof f[k] === "string" ? f[k] : "")).join(""))];
  if (joined.some(leaksSecret)) return { verdict: "cần sửa", findings: [], error: "the review text looked like a secret and was withheld" };
  return { verdict: known ? data.verdict : "cần sửa", findings, error: known ? null : "the verdict is missing or unknown" };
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
  const { HEAD_SHA, PR_NUMBER, PR_BODY, STRUCTURED, GITHUB_OUTPUT, AI_REVIEW_KEY } = process.env;
  if (!AI_REVIEW_KEY) throw new Error("ai-review: secret AI_REVIEW_KEY of environment ops is not set");
  const pass = (label) => setStatus(HEAD_SHA, "success", `${label} sig ${signature(AI_REVIEW_KEY, HEAD_SHA)}`);
  if (mode === "gate") {
    const statuses = await api(`/commits/${HEAD_SHA}/statuses?per_page=100`);
    const latest = statuses.find((s) => s.context === CONTEXT);
    const files = [];
    for (let page = 1; ; page++) {
      const batch = await api(`/pulls/${PR_NUMBER}/files?per_page=100&page=${page}`);
      files.push(...batch);
      if (batch.length < 100) break;
    }
    const tier = prTier(PR_BODY, files.map((f) => ({ file: f.filename, added: f.additions, deleted: f.deletions })));
    let run = false;
    if (signedPass(latest, AI_REVIEW_KEY, HEAD_SHA)) console.log("already passed for this commit");
    // A failed review stays failed for its commit: lowering the declared tier in the description does not clear it.
    else if (latest?.state === "failure") console.log("this commit already failed review; push a fix");
    else if (tier < 2) await pass(`tầng ${tier}: không cần review CI`);
    else { run = true; await setStatus(HEAD_SHA, "pending", `tầng ${tier}: đang review`); }
    console.log(`tier ${tier}, run ${run}`);
    if (GITHUB_OUTPUT) appendFileSync(GITHUB_OUTPUT, `run=${run}\n`);
  } else if (mode === "post") {
    const result = STRUCTURED ? parseVerdict(STRUCTURED) : { verdict: "cần sửa", findings: [], error: "the review returned no verdict" };
    await api(`/issues/${PR_NUMBER}/comments`, { method: "POST", body: { body: commentBody(result, HEAD_SHA) } });
    if (result.verdict === "đạt") await pass("đạt");
    else await setStatus(HEAD_SHA, "failure", `cần sửa: ${result.findings.length} finding`);
    console.log(`verdict ${result.verdict}`);
  } else {
    console.error("usage: node scripts/ci/ai-review.mjs gate | post");
    process.exitCode = 2;
  }
}
