// POST /api/admin/rollback (CMS plan P6; cms.md R6, cms-editor-ops R3): owner only, rolls staging or the live site back to one of its
// 10 latest markers. Staging also pauses publishing until resume-publish; the live site only changes when someone presses a button,
// so nothing is paused. The Worker only dispatches rollback.yml; the Cloudflare token stays in GitHub.
import { dispatchWorkflow, githubGet, WORKFLOWS } from "../dispatch.ts";
import { auditStatement, HttpError, json, readJson } from "../http.ts";
import { COMMIT, readBuildInfo, readRun, readSettings, releaseState, runIds, startLiveJob } from "../release.ts";
import { readMarkers } from "./build-status.ts";
import type { Actor, Command } from "../command.ts";
import type { Ctx, Env } from "../env.ts";

const VERSION_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

// A release started by hand on GitHub ("ok phát hành") holds no lock. null when GitHub cannot be read: that does not stop a rollback.
async function releaseWaits(env: Env) {
  try {
    const response = await githubGet(env, `${WORKFLOWS}/release.yml/runs?per_page=1`);
    const { workflow_runs: [run] } = await response.json<{ workflow_runs: { status: string }[] }>();
    return run ? run.status !== "completed" : false;
  } catch {
    return null;
  }
}

// Works before cms_live and while the live site does not answer: that is when it is needed.
async function rollbackLive(env: Env, ctx: Ctx, actor: Actor, versionId: string) {
  const settings = await readSettings(env);
  const [markers, live, jobRun, waits] = await Promise.all([readMarkers(env, "releases"), readBuildInfo(env.SITE_LIVE), readRun(env, runIds(settings).job), releaseWaits(env)]);
  const marker = markers.find((item) => item.versionId === versionId);
  const { commit, snapshotId = null } = marker ?? {};
  if (typeof commit !== "string" || !COMMIT.test(commit)) throw new HttpError(400, { error: "version" });
  // The running build: after a rollback it is not the newest marker.
  if (live?.commit === commit && live.snapshotId === snapshotId) throw new HttpError(400, { error: "version" });
  if (releaseState(settings, { staging: null, live, buildRun: null, jobRun }).jobPhase === "running" || waits) throw new HttpError(409, { error: "release-running" });
  await startLiveJob(env, ctx, actor, settings, { kind: "rollback", scope: null, commit, snapshotId: snapshotId as string | null, versionId },
    { file: "rollback.yml", inputs: { version_id: versionId, target: "production" }, id: versionId, detail: "production" });
}

export default {
  method: "POST",
  owner: true,
  async run(request, env, ctx, actor) {
    const { versionId, target = "staging" } = await readJson(request);
    if (typeof versionId !== "string" || !VERSION_ID.test(versionId) || (target !== "staging" && target !== "production")) throw new HttpError(400, { error: "shape" });
    if (target === "production") {
      await rollbackLive(env, ctx, actor, versionId);
      return json({}, 202);
    }
    const deployments = await readMarkers(env, "deploys");
    // The newest marker is what staging already runs; a rollback goes to an older one only.
    if (!deployments.slice(1).some((marker) => marker.versionId === versionId)) throw new HttpError(400, { error: "version" });
    await env.DB.batch([
      env.DB.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('publish_paused', '1')"),
      auditStatement(env, actor, "rollback", null, versionId, "ok"),
    ]);
    // Publishing stays paused on a failed dispatch: the owner sees 502 and presses again.
    if (!(await dispatchWorkflow(env, "rollback.yml", { version_id: versionId, target }))) throw new HttpError(502, { error: "dispatch" });
    return json({ paused: true }, 202);
  },
} satisfies Command;
