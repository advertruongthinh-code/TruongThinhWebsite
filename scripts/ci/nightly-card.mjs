// Nightly CI card (ci-test-suites R13, owner 2026-11-22): a red nightly run opens one card (an issue of this repository), or
// comments on the one already open; a green run comments and closes it. The job summary always lists the red suites.
// Runs from nightly-report.yml with CMS_CRON, the result of its cms-cron job, and reads the scheduled ci.yml run.
import { pathToFileURL } from "node:url";
import { CARD_REPO } from "../docs/agents-rules.mjs";

const { GITHUB_API_URL = "https://api.github.com", GITHUB_REPOSITORY, GITHUB_RUN_ID, GH_TOKEN, CMS_CRON, GITHUB_STEP_SUMMARY } = process.env;
export const TITLE = "Nightly CI đỏ";
const LABEL = "nightly-ci";
const NOT_SUITES = new Set(["select", "static-release", "deploy-demo", "deploy-admin", "content-deploy", "nightly-card"]);

// GitHub API call shared by the scripts that write cards (close-card.mjs).
export const request = async (path, token, { method = "GET", body } = {}) => {
  const res = await fetch(`${GITHUB_API_URL}${path}`, {
    method,
    headers: { authorization: `Bearer ${token}`, accept: "application/vnd.github+json", "content-type": "application/json" },
    body: body && JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${method} ${path} HTTP ${res.status} ${await res.text()}`);
  return res.json();
};
const issues = (path, options) => request(`/repos/${CARD_REPO}${path}`, GH_TOKEN, options);

// One line per run: date, red suites, the commands among them that went green on their rerun (flaky), run link.
export const runLine = ({ date, failed, flaky = [], runUrl }) => {
  if (!failed.length) return `${date}: xanh lại - ${runUrl}`;
  const note = flaky.length ? `; chập chờn (đỏ rồi xanh khi chạy lại): ${flaky.join(", ")}` : "";
  return `${date}: đỏ ${failed.length} suite (${failed.join(", ")})${note} - ${runUrl}`;
};

// Flaky commands of a job, from the annotations suites.mjs writes (flakyAnnotation): "flaky: <suite>: <command>".
export const flakyFrom = (annotations) => annotations.map((note) => note.message?.match(/^flaky: (.+)$/)?.[1]).filter(Boolean);

export const redSuites = (jobs) => jobs.filter((job) => job.conclusion === "failure" && !NOT_SUITES.has(job.name)).map((job) => job.name).sort();

// The nightly suites run on the PC from ci.yml's schedule (02:00); nightly-report.yml reads that run at 06:00 Vietnam time
// (docs/operations/pc-ci.md). Green only when the scheduled run of the last 24 hours succeeded and cms-cron is green.
export function nightlyStatus({ run, cmsCron, now = Date.now() }) {
  if (!run || now - Date.parse(run.created_at) > 24 * 3600e3) return { red: true, note: "không có lượt nightly trong 24 giờ (PC tắt?)" };
  if (run.status !== "completed") return { red: true, note: "nightly chưa xong (PC tắt?)" };
  return { red: run.conclusion !== "success" || cmsCron !== "success", note: "" };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const repo = `/repos/${GITHUB_REPOSITORY}`;
  const [run] = (await request(`${repo}/actions/workflows/ci.yml/runs?event=schedule&per_page=1`, GH_TOKEN)).workflow_runs;
  const status = nightlyStatus({ run, cmsCron: CMS_CRON });
  const runUrl = status.note ? `https://github.com/${GITHUB_REPOSITORY}/actions/runs/${GITHUB_RUN_ID}` : run.html_url;
  const jobs = status.note ? [] : (await request(`${repo}/actions/runs/${run.id}/jobs?per_page=100`, GH_TOKEN)).jobs;
  const suites = redSuites(jobs);
  const flaky = [];
  for (const job of jobs.filter((entry) => suites.includes(entry.name))) {
    flaky.push(...flakyFrom(await request(`${repo}/check-runs/${job.id}/annotations`, GH_TOKEN).catch(() => [])));
  }
  const failed = !status.red ? [] : [...suites, ...(CMS_CRON !== "success" ? ["cms-cron"] : [])];
  const red = status.red;
  const date = new Date().toISOString().slice(0, 10);
  const line = status.note ? `${date}: ${status.note} - ${runUrl}`
    : runLine({ date, failed: red && !failed.length ? ["static-release"] : failed, flaky, runUrl });
  if (GITHUB_STEP_SUMMARY) (await import("node:fs")).appendFileSync(GITHUB_STEP_SUMMARY, `## Nightly CI\n\n${line}\n`);
  console.log(line);
  const open = (await issues(`/issues?state=open&labels=${LABEL}&per_page=10`)).find((issue) => issue.title === TITLE && !issue.pull_request);
  if (open) await issues(`/issues/${open.number}/comments`, { method: "POST", body: { body: line } });
  if (red && !open) {
    const issue = await issues("/issues", {
      method: "POST",
      body: { title: TITLE, labels: [LABEL, "status:up-next", "priority:P1", "type:bug"], body: `Điều phối giao thread sửa các suite đỏ (link run bên dưới).\n\n${line}` },
    });
    console.log(`nightly-card: opened #${issue.number}`);
  } else if (!red && open) {
    await issues(`/issues/${open.number}`, { method: "PATCH", body: { state: "closed", state_reason: "completed" } });
    console.log(`nightly-card: closed #${open.number}`);
  } else if (open) console.log(`nightly-card: updated #${open.number}`);
}
