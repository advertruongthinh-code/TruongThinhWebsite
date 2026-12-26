// POST /api/admin/release (docs/designs/cms/cms-data.md R7, cms-editor-ops R2): puts staging on the live site. scope "content": the
// content of staging on the code the live site runs, for staff and owner; "all": content and code of staging, owner only.
// The Worker only dispatches release.yml, which checks again before the deploy; the Cloudflare token stays in GitHub.
import { HttpError, json, readJson } from "../http.ts";
import { COMMIT, HASH, readBuildInfo, readRun, readSettings, releaseBlock, releaseState, runIds, startLiveJob, targetCommit } from "../release.ts";
import type { Command } from "../command.ts";

export default {
  method: "POST",
  async run(request, env, ctx, actor) {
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
    await startLiveJob(env, ctx, actor, settings, { kind: "release", scope, commit: target, snapshotId, versionId: null },
      { file: "release.yml", inputs: { commit: target, snapshot_id: snapshotId }, id: scope, detail: `${target} ${snapshotId}` });
    return json({}, 202);
  },
} satisfies Command;
