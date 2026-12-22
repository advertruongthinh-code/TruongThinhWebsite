// Soft gate report (card #1672, ci-test-suites R20): the nightly soft job's timings become one table in the job summary and
// one comment on the pinned status issue, edited in place each night. A soft red never turns CI red. A command that matched
// in the last report (or did not run) and is red now is listed with the PRs merged in between that change the suite's site source.
// node scripts/ci/soft-report.mjs <dir of suite-timing json>   -> job summary; the nightly schedule (GITHUB_EVENT_NAME=schedule,
// GH_TOKEN, GITHUB_REPOSITORY) also edits the comment, so a branch's full dispatch never overwrites main's nightly report.
import { appendFileSync, existsSync, readdirSync, readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { mergedPrs } from "./nightly-card.mjs";
import { manifest, resultOf, sharedFiles, softIds, suiteSources } from "./suites.mjs";

export const STATUS_ISSUE = 1325;
export const MARKER = "<!-- soft-gate -->";

const DRIFT = "Mới lệch, PR nghi gây ra:";

// Drift lines: a command red now that the last report did not already show red, with its suspects. A line of the last report
// stays while its command is red or did not run. `prs`: the PRs merged since that report, each { number, files }, or null
// when unknown (no commit in the last report, git failed).
export function driftLines(timings, last, prs) {
  const old = new Map([...last.matchAll(/^- `([^`\n]+)`: .*$/gm)].map(([line, cmd]) => [cmd, line]));
  const kept = [...old].filter(([cmd]) => !timings.some((t) => t.cmd === cmd) && softIds.some((id) => manifest.suites[id].tests.includes(cmd)));
  const red = timings.filter((t) => manifest.suites[t.suite]?.tests.includes(t.cmd) && resultOf(t) !== "PASS");
  return [...kept.map(([, line]) => line), ...red.flatMap(({ suite, cmd }) => {
    if (old.has(cmd)) return [old.get(cmd)];
    if (last.includes(`| ${suite} | FAIL | \`${cmd}\` |`)) return [];
    if (!prs) return [`- \`${cmd}\`: chưa rõ PR`];
    const by = (hit) => prs.filter(({ files }) => files.some(hit)).map(({ number }) => `#${number}`);
    const direct = by((file) => cmd.includes(file) || (!sharedFiles([file]).length && suiteSources(suite).some((glob) => path.matchesGlob(file, glob))));
    const shared = by((file) => /^(src|scripts|tests)\/site\//.test(file) && sharedFiles([file]).length).filter((number) => !direct.includes(number));
    const who = [direct.length && `chạm file của bộ ${direct.join(", ")}`, shared.length && `qua file dùng chung ${shared.join(", ")}`].filter(Boolean);
    return [`- \`${cmd}\`: ${who.join("; ") || "không PR nào chạm site, script dựng hay test của bộ"}`];
  })];
}

// PRs merged into main since the commit of the last report, from the git history (soft-report checks out all of it).
export function prsSince(sha) {
  const git = (...args) => execFileSync("git", args, { encoding: "utf8" });
  return git("log", "--first-parent", "--merges", "--format=%H %s", `${sha}..HEAD`).split("\n").filter(Boolean).flatMap((line) => {
    const [commit, ...subject] = line.split(" ");
    return mergedPrs([subject.join(" ")]).map((number) => ({ number, files: git("diff", "--name-only", "--no-renames", `${commit}^1`, commit).split("\n").filter(Boolean) }));
  });
}

// Fails closed: a soft suite with no timings (build broke, job timed out) is reported as not run, never as a match. Only rows
// whose suite and command are in the manifest are printed, so artifact text cannot inject markdown into the comment.
export function softReport(timings, runUrl = "", expected = softIds, { sha = "", drift = [] } = {}) {
  const known = timings.filter((t) => expected.includes(t.suite) && manifest.suites[t.suite]?.tests.includes(t.cmd))
    .map((t) => ({ suite: t.suite, cmd: t.cmd, status: Number(t.status), rerunStatus: t.rerunStatus === undefined ? undefined : Number(t.rerunStatus) }));
  const missing = expected.filter((id) => !known.some((t) => t.suite === id));
  const red = known.filter((t) => resultOf(t) !== "PASS");
  const verdict = [red.length && `${red.length} lệnh lệch baseline`, missing.length && `${missing.length} bộ không chạy`].filter(Boolean).join(", ");
  const head = [
    MARKER,
    `### Soft gate (baseline owner đã duyệt): ${verdict || "khớp baseline"}`,
    "Không làm đỏ CI; lệch là thay đổi hình thức cần owner xem, không phải lỗi hành vi.",
    ...(runUrl ? [`Lượt chạy: ${runUrl}`] : []),
    ...(sha ? [`Commit: ${sha}`] : []),
    ...(drift.length ? ["", DRIFT, ...drift] : []),
  ];
  const table = ["| Suite | Kết quả | Lệnh |", "| --- | --- | --- |", ...known.map((t) => `| ${t.suite} | ${resultOf(t)} | \`${t.cmd}\` |`),
    ...missing.map((id) => `| ${id} | KHÔNG CHẠY | - |`)];
  return [...head, "", ...table].join("\n");
}

// Edits the bot's comment of the last report; `write` gets that report's text ("" the first time) and returns the new one.
async function upsertComment(write) {
  const { GH_TOKEN, GITHUB_REPOSITORY } = process.env;
  const api = (url, init = {}) => fetch(`https://api.github.com/repos/${GITHUB_REPOSITORY}${url}`, {
    ...init, headers: { authorization: `Bearer ${GH_TOKEN}`, accept: "application/vnd.github+json", ...init.headers },
  }).then((response) => {
    if (!response.ok) throw new Error(`${init.method ?? "GET"} ${url}: ${response.status}`);
    return response.json();
  });
  const comments = await api(`/issues/${STATUS_ISSUE}/comments?per_page=100`);
  // Only the bot's own comment: anyone can comment on the public issue, marker included.
  const mine = comments.find((comment) => comment.user?.login === "github-actions[bot]" && comment.body?.startsWith(MARKER));
  const body = write(mine?.body ?? "");
  const init = { method: mine ? "PATCH" : "POST", body: JSON.stringify({ body }) };
  await api(mine ? `/issues/comments/${mine.id}` : `/issues/${STATUS_ISSUE}/comments`, init);
  return body;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dir = process.argv[2];
  // No artifact at all (every soft job failed before uploading): every suite is reported as not run.
  const timings = !existsSync(dir) ? [] : readdirSync(dir, { recursive: true, encoding: "utf8" }).filter((file) => file.endsWith(".json"))
    .flatMap((file) => JSON.parse(readFileSync(path.join(dir, file), "utf8")));
  const runUrl = process.env.GITHUB_RUN_ID ? `${process.env.GITHUB_SERVER_URL}/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}` : "";
  const write = (last) => {
    const since = last.match(/^Commit: ([0-9a-f]{40})$/m)?.[1];
    let prs = null;
    try {
      if (since) prs = prsSince(since);
    } catch (error) {
      console.error(`soft-report: no suspects: ${error.message}`);
    }
    return softReport(timings, runUrl, softIds, { sha: process.env.GITHUB_SHA, drift: driftLines(timings, last, prs) });
  };
  const nightly = process.env.GITHUB_EVENT_NAME === "schedule" && process.env.GH_TOKEN && process.env.GITHUB_REPOSITORY;
  // The table reaches the log and the job summary even when the comment cannot be read or written.
  const body = !nightly ? write("") : await upsertComment(write).catch((error) => {
    console.error(`soft-report: ${error.message}`);
    process.exitCode = 1;
    return write("");
  });
  console.log(body);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${body}\n`);
}
