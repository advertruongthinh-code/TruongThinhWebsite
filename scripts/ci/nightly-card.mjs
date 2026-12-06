// Nightly CI card (ci-test-suites R13, owner 2026-11-22): a red nightly run opens one issue in the ops repository, or
// comments on the one already open; a green run comments and closes it. The job summary always lists the red suites.
// Without OPS_TOKEN it only writes the summary and exits 1 on red so the run still shows it.
import { pathToFileURL } from "node:url";
import { OPS_REPO } from "../docs/agents-rules.mjs";

const { GITHUB_API_URL = "https://api.github.com", GITHUB_REPOSITORY, GITHUB_RUN_ID, GH_TOKEN, OPS_TOKEN, RESULT, GITHUB_STEP_SUMMARY } = process.env;
export const TITLE = "Nightly CI đỏ";
const LABEL = "nightly-ci";
const NOT_SUITES = new Set(["select", "static-release", "deploy-demo", "nightly-card"]);

// GitHub API call shared by the scripts that write ops cards (close-card.mjs).
export const request = async (path, token, { method = "GET", body } = {}) => {
  const res = await fetch(`${GITHUB_API_URL}${path}`, {
    method,
    headers: { authorization: `Bearer ${token}`, accept: "application/vnd.github+json", "content-type": "application/json" },
    body: body && JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${method} ${path} HTTP ${res.status} ${await res.text()}`);
  return res.json();
};
const ops = (path, options) => request(`/repos/${OPS_REPO}${path}`, OPS_TOKEN, options);

// One line per run: date, red suites, run link.
export const runLine = ({ date, failed, runUrl }) =>
  failed.length ? `${date}: đỏ ${failed.length} suite (${failed.join(", ")}) - ${runUrl}` : `${date}: xanh lại - ${runUrl}`;

export const redSuites = (jobs) => jobs.filter((job) => job.conclusion === "failure" && !NOT_SUITES.has(job.name)).map((job) => job.name).sort();

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const runUrl = `https://github.com/${GITHUB_REPOSITORY}/actions/runs/${GITHUB_RUN_ID}`;
  const failed = redSuites((await request(`/repos/${GITHUB_REPOSITORY}/actions/runs/${GITHUB_RUN_ID}/jobs?per_page=100`, GH_TOKEN)).jobs);
  const red = RESULT !== "success";
  const line = runLine({ date: new Date().toISOString().slice(0, 10), failed: red && !failed.length ? ["static-release"] : red ? failed : [], runUrl });
  if (GITHUB_STEP_SUMMARY) (await import("node:fs")).appendFileSync(GITHUB_STEP_SUMMARY, `## Nightly CI\n\n${line}\n`);
  console.log(line);
  if (!OPS_TOKEN) {
    console.warn("nightly-card: secret OPS_TOKEN of the environment ops is not set; no card");
    process.exitCode = red ? 1 : 0;
  } else {
    const open = (await ops(`/issues?state=open&labels=${LABEL}&per_page=10`)).find((issue) => issue.title === TITLE && !issue.pull_request);
    if (open) await ops(`/issues/${open.number}/comments`, { method: "POST", body: { body: line } });
    if (red && !open) {
      const issue = await ops("/issues", {
        method: "POST",
        body: { title: TITLE, labels: [LABEL, "status:up-next", "priority:P1", "type:bug"], body: `Điều phối giao thread sửa các suite đỏ (link run bên dưới).\n\n${line}` },
      });
      console.log(`nightly-card: opened ops#${issue.number}`);
    } else if (!red && open) {
      await ops(`/issues/${open.number}`, { method: "PATCH", body: { state: "closed", state_reason: "completed" } });
      console.log(`nightly-card: closed ops#${open.number}`);
    } else if (open) console.log(`nightly-card: updated ops#${open.number}`);
  }
}
