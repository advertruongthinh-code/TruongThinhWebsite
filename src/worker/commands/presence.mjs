// POST /api/admin/presence {} (docs/designs/cms/cms-account.md R3): the holding place reports every 60 s, hidden or not, so a minimised
// page stays alive. Not audited. Body fields are ignored, so the per-record lock spec can add its own without a 400 here.
import { json } from "../http.mjs";
import { activeOf, clientOf, nowSeconds } from "../session.mjs";

export default {
  method: "POST",
  client: true,
  anyPlace: true,
  quiet: true,
  async run(request, env, _ctx, actor) {
    const client = clientOf(request);
    const now = nowSeconds();
    const { meta } = await env.DB.prepare("UPDATE account_session SET active_at = ? WHERE email = ? AND active_client = ?").bind(now, actor.email, client).run();
    const session = meta.changes === 1 ? { activeClient: client, activeAt: now } : actor.session;
    return json({ active: activeOf(session, client, now) });
  },
};
