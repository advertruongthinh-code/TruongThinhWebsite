// POST /api/admin/draft-delete { type, id } (docs/designs/cms/cms-account.md R5): drops the caller's draft; no draft is still ok.
import { HttpError, json, readJson } from "../http.mjs";
import { draftTarget } from "./draft-put.mjs";

export default {
  method: "POST",
  quiet: true,
  async run(request, env, _ctx, actor) {
    const { type, id } = await readJson(request);
    if (!draftTarget(type, id)) throw new HttpError(400, { error: "shape" });
    await env.DB.prepare("DELETE FROM drafts WHERE email = ? AND type = ? AND id = ?").bind(actor.email, type, id).run();
    return json({ ok: true });
  },
};
