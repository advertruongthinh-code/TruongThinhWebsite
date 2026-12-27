// POST /api/admin/viewport-profiles-set { profiles } (docs/designs/cms/cms-viewports.md R8): owner only; the list replaces the one before.
// Everyone reads it in whoami.
import { profilesProblem, type Profile } from "../../cms/viewport-profiles.ts";
import { auditStatement, HttpError, json, readJson } from "../http.ts";
import type { Command } from "../command.ts";

export default {
  method: "POST",
  owner: true,
  async run(request, env, _ctx, actor) {
    const { profiles } = await readJson<{ profiles?: unknown }>(request);
    const error = profilesProblem(profiles);
    if (error) throw new HttpError(400, { error });
    const clean = (profiles as Profile[]).map(({ id, name, group, width, height, open }) => ({ id, name: name.trim(), group, width, height, open }));
    await env.DB.batch([
      env.DB.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('viewport-profiles', ?)").bind(JSON.stringify(clean)),
      auditStatement(env, actor, "viewport-profiles-set", null, null, "ok"),
    ]);
    return json({ profiles: clean });
  },
} satisfies Command;
