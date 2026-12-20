// Soft gate report (card #1672, ci-test-suites R20): the nightly soft job's timings become one table in the job summary and
// one comment on the pinned status issue, edited in place each night. A soft red never turns CI red.
// node scripts/ci/soft-report.mjs <dir of suite-timing json>   -> job summary; the nightly schedule (GITHUB_EVENT_NAME=schedule,
// GH_TOKEN, GITHUB_REPOSITORY) also edits the comment, so a branch's full dispatch never overwrites main's nightly report.
import { appendFileSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { resultOf } from "./suites.mjs";

export const STATUS_ISSUE = 1325;
export const MARKER = "<!-- soft-gate -->";

export function softReport(timings, runUrl = "") {
  const red = timings.filter((t) => resultOf(t) !== "PASS");
  const head = [
    MARKER,
    `### Soft gate (baseline owner đã duyệt): ${red.length ? `${red.length} lệnh lệch baseline` : "khớp baseline"}`,
    "Không làm đỏ CI; lệch là thay đổi hình thức cần owner xem, không phải lỗi hành vi.",
    ...(runUrl ? [`Lượt chạy: ${runUrl}`] : []),
  ];
  const table = ["| Suite | Kết quả | Lệnh |", "| --- | --- | --- |", ...timings.map((t) => `| ${t.suite} | ${resultOf(t)} | \`${t.cmd}\` |`)];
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
  const mine = comments.find((comment) => comment.body?.startsWith(MARKER));
  const init = { method: mine ? "PATCH" : "POST", body: JSON.stringify({ body }) };
  await api(mine ? `/issues/comments/${mine.id}` : `/issues/${STATUS_ISSUE}/comments`, init);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dir = process.argv[2];
  const timings = readdirSync(dir, { recursive: true }).filter((file) => file.endsWith(".json"))
    .flatMap((file) => JSON.parse(readFileSync(path.join(dir, file), "utf8")));
  const runUrl = process.env.GITHUB_RUN_ID ? `${process.env.GITHUB_SERVER_URL}/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}` : "";
  const body = softReport(timings, runUrl);
  console.log(body);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${body}\n`);
  if (process.env.GITHUB_EVENT_NAME === "schedule" && process.env.GH_TOKEN && process.env.GITHUB_REPOSITORY) await upsertComment(body);
}
