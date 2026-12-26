// POST /api/admin/release (docs/designs/cms/cms-data.md R7, cms-editor-ops R2): puts staging on the live site. scope "content": the
// content of staging on the code the live site runs, for staff and owner; "all": content and code of staging, owner only.
// The Worker only dispatches release.yml, which checks again before the deploy; the Cloudflare token stays in GitHub.
import { dispatchWorkflow } from "../dispatch.ts";
import { auditStatement, HttpError, json, readJson } from "../http.ts";
import { COMMIT, HASH, readBuildInfo, readRun, readSettings, releaseBlock, releaseState, runIds, targetCommit } from "../release.ts";
import type { Command } from "../command.ts";
import type { LiveJob } from "../release.ts";

export default {
  method: "POST",
  async run(request, env, _ctx, actor) {
    const { scope, commit, snapshotId } = await readJson(request);
    if ((scope !== "content" && scope !== "all") || typeof commit !== "string" || !COMMIT.test(commit) || typeof snapshotId !== "string" || !HASH.test(snapshotId)) throw new HttpError(400, { error: "shape" });
    if (scope === "all" && actor.role !== "owner") throw new HttpError(403, { error: "role" });
    const settings = await readSettings(env);
    const ids = runIds(settings);
    const [staging, live, buildRun, jobRun] = await Promise.all([readBuildInfo(env.SITE_STAGING), readBuildInfo(env.SITE_LIVE), readRun(env, ids.build), readRun(env, ids.job)]);
    const state = releaseState(settings, { staging, live, buildRun, jobRun });
    const block = releaseBlock(scope, state, { commit, snapshotId });
    if (block) throw new HttpError(block.endsWith("-unreadable") ? 503 : 409, { error: block });

    const target = targetCommit(scope, state)!;
    const job: LiveJob = { kind: "release", scope, commit: target, snapshotId, versionId: null, by: actor.email.split("@")[0], at: new Date().toISOString(), runId: null };
    const value = JSON.stringify(job);
    // Written only when live_job is still what was read: of two presses at once, one gets the lock.
    const [locked] = await env.DB.batch([
      env.DB.prepare("INSERT INTO settings (key, value) SELECT 'live_job', ? WHERE (SELECT value FROM settings WHERE key = 'live_job') IS ? ON CONFLICT (key) DO UPDATE SET value = excluded.value").bind(value, settings.live_job ?? null),
      auditStatement(env, actor, "release", null, scope, "ok", { detail: `${target} ${snapshotId}`, guard: { sql: "EXISTS (SELECT 1 FROM settings WHERE key = 'live_job' AND value = ?)", args: [value] } }),
    ]);
    if (locked.meta.changes !== 1) throw new HttpError(409, { error: "release-running" });
    const sent = await dispatchWorkflow(env, "release.yml", { commit: target, snapshot_id: snapshotId });
    if (!sent) {
      await env.DB.prepare("DELETE FROM settings WHERE key = 'live_job' AND value = ?").bind(value).run();
      throw new HttpError(502, { error: "dispatch" });
    }
    await env.DB.prepare("UPDATE settings SET value = ? WHERE key = 'live_job' AND value = ?").bind(JSON.stringify({ ...job, runId: sent.runId }), value).run();
    return json({}, 202);
  },
} satisfies Command;
