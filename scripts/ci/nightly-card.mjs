// Nightly CI card (ci-test-suites R13, owner 2026-11-22): a red nightly run opens one card (an issue of this repository), or
// comments on the one already open; a green run comments and closes it. The job summary always lists the red suites.
// Runs from nightly-report.yml with CMS_CRON, the result of its cms-cron job, and reads the scheduled ci.yml run.
import { pathToFileURL } from "node:url";
import { CARD_REPO } from "../docs/agents-rules.mjs";
import { select, sharedFiles } from "./suites.mjs";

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

// PR numbers of the merge commits between two nightly runs (repository merges with "Merge pull request #N").
export const mergedPrs = (messages) =>
  [...new Set(messages.map((message) => message.match(/^Merge pull request #(\d+)/)?.[1]).filter(Boolean).map(Number))];

// How a merged PR touches a suite (ci-test-suites R9), from its site source only (src/site): "direct" when a file belongs to
// the suite (suites.mjs R3), "shared" when it changes a shared site file (style.css, motion.js, ...). Tests, tooling and files
// owned by no suite do not count: site.e2e.cjs belongs to most suites, and the others select every suite in R3.
export function touch(files, suite) {
  const site = files.filter((file) => file.startsWith("src/site/"));
  const shared = new Set(sharedFiles(site));
  const direct = site.some((file) => {
    if (shared.has(file)) return false;
    const hits = select([file]);
    return hits.includes(suite) && hits.length < select(["src/site/style.css"]).length;
  });
  return direct ? "direct" : shared.size ? "shared" : null;
}

// Suspects line of a red suite: the PRs merged since the last nightly run where the suite passed, direct ones first.
export const suspectLine = (suite, { since = "", direct = [], shared = [] }) => {
  if (!since) return `- ${suite}: chưa thấy đêm xanh trong các lượt đêm gần nhất`;
  const list = (numbers) => numbers.map((number) => `#${number}`).join(", ");
  const parts = [direct.length && `chạm file của suite ${list(direct)}`, shared.length && `qua file dùng chung ${list(shared)}`].filter(Boolean);
  return `- ${suite}: ${parts.length ? parts.join("; ") : "không PR nào chạm file của suite (nghi chập chờn hoặc môi trường)"} (gộp sau đêm xanh ${since})`;
};

// Soft gate jobs ("soft <suite>", card #1672) report owner baselines and never count as red.
export const redSuites = (jobs) => jobs.filter((job) => job.conclusion === "failure" && !NOT_SUITES.has(job.name) && !/^soft /.test(job.name) && job.name !== "soft-report")
  .map((job) => job.name).sort();

// The nightly suites run on the PC from ci.yml's schedule (02:00); nightly-report.yml reads that run at 06:00 Vietnam time
// (scripts/tooling/pc-ci/README.md). Green only when the scheduled run of the last 24 hours succeeded and cms-cron is green.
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
  const suspects = [];
  if (suites.length) {
    // shortcut: reads only the 10 latest nightly runs and 100 files per PR, widen when a suite stays red past 10 nights.
    const history = (await request(`${repo}/actions/workflows/ci.yml/runs?event=schedule&status=completed&per_page=10`, GH_TOKEN))
      .workflow_runs.filter((entry) => entry.id !== run.id);
    const jobsOf = new Map();
    const filesOf = new Map();
    for (const suite of suites) {
      let green;
      for (const entry of history) {
        if (!jobsOf.has(entry.id)) jobsOf.set(entry.id, (await request(`${repo}/actions/runs/${entry.id}/jobs?per_page=100`, GH_TOKEN)).jobs);
        if (jobsOf.get(entry.id).some((job) => job.name === suite && job.conclusion === "success")) { green = entry; break; }
      }
      if (!green) { suspects.push(suspectLine(suite, {})); continue; }
      const { commits } = await request(`${repo}/compare/${green.head_sha}...${run.head_sha}`, GH_TOKEN);
      const found = { direct: [], shared: [] };
      for (const number of mergedPrs(commits.map((commit) => commit.commit.message))) {
        if (!filesOf.has(number)) filesOf.set(number, (await request(`${repo}/pulls/${number}/files?per_page=100`, GH_TOKEN)).map((file) => file.filename));
        found[touch(filesOf.get(number), suite)]?.push(number);
      }
      suspects.push(suspectLine(suite, { since: green.created_at.slice(0, 10), ...found }));
    }
  }
  const line = (status.note ? `${date}: ${status.note} - ${runUrl}`
    : runLine({ date, failed: red && !failed.length ? ["static-release"] : failed, flaky, runUrl }))
    + (suspects.length ? `\n\nPR nghi gây đỏ:\n${suspects.join("\n")}` : "");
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
