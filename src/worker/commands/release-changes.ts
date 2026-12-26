// GET /api/admin/release-changes (docs/designs/cms/cms-data.md R7): what a release would put on the live site, for the release dialog.
import { changesSince } from "../changes.ts";
import { HttpError, json } from "../http.ts";
import { readBuildInfo } from "../release.ts";
import type { Command } from "../command.ts";

export default {
  method: "GET",
  async run(_request, env) {
    const [staging, live] = await Promise.all([readBuildInfo(env.SITE_STAGING), readBuildInfo(env.SITE_LIVE)]);
    if (!staging) throw new HttpError(503, { error: "staging-unreadable" });
    if (!live) throw new HttpError(503, { error: "live-unreadable" });
    const { snapshotAt: since } = live;
    const { snapshotAt: until } = staging;
    // since null: the live site was never built from the CMS, so there is nothing to compare with.
    const changes = since && until ? await changesSince(env, since, until) : { items: [], truncated: false };
    return json({ since, until, ...changes, codeChanged: staging.commit !== live.commit });
  },
} satisfies Command;
