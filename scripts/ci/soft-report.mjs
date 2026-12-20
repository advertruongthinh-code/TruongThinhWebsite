// Soft gate report (card #1672, ci-test-suites R20): the nightly soft job's timings become one table in the job summary and
// one comment on the pinned status issue, edited in place each night. A soft red never turns CI red.
// node scripts/ci/soft-report.mjs <dir of suite-timing json>   -> job summary; the nightly schedule (GITHUB_EVENT_NAME=schedule,
// GH_TOKEN, GITHUB_REPOSITORY) also edits the comment, so a branch's full dispatch never overwrites main's nightly report.
import { appendFileSync, existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { manifest, resultOf, softIds } from "./suites.mjs";

export const STATUS_ISSUE = 1325;
export const MARKER = "<!-- soft-gate -->";

// Fails closed: a soft suite with no timings (build broke, job timed out) is reported as not run, never as a match. Only rows
// whose suite and command are in the manifest are printed, so artifact text cannot inject markdown into the comment.
export function softReport(timings, runUrl = "", expected = softIds) {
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
  ];
  const table = ["| Suite | Kết quả | Lệnh |", "| --- | --- | --- |", ...known.map((t) => `| ${t.suite} | ${resultOf(t)} | \`${t.cmd}\` |`),
    ...missing.map((id) => `| ${id} | KHÔNG CHẠY | - |`)];
  return [...head, "", ...table].join("\n");
}

async function upsertComment(body) {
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
  const init = { method: mine ? "PATCH" : "POST", body: JSON.stringify({ body }) };
  await api(mine ? `/issues/comments/${mine.id}` : `/issues/${STATUS_ISSUE}/comments`, init);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dir = process.argv[2];
  // No artifact at all (every soft job failed before uploading): every suite is reported as not run.
  const timings = !existsSync(dir) ? [] : readdirSync(dir, { recursive: true, encoding: "utf8" }).filter((file) => file.endsWith(".json"))
    .flatMap((file) => JSON.parse(readFileSync(path.join(dir, file), "utf8")));
  const runUrl = process.env.GITHUB_RUN_ID ? `${process.env.GITHUB_SERVER_URL}/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}` : "";
  const body = softReport(timings, runUrl);
  console.log(body);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${body}\n`);
  if (process.env.GITHUB_EVENT_NAME === "schedule" && process.env.GH_TOKEN && process.env.GITHUB_REPOSITORY) await upsertComment(body);
}
