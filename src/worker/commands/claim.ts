// POST /api/admin/claim {} (docs/designs/cms/cms-account.md R3): this page becomes the account's one editing place.
// Audited only when it takes the place from another live one; the page then reloads records, drafts and layout.
import { auditStatement, json } from "../http.ts";
import { activeOf, alive, clientOf, nowSeconds } from "../session.ts";
import type { Command } from "../command.ts";

export default {
  method: "POST",
  client: true,
  anyPlace: true,
  async run(request, env, _ctx, actor) {
    const client = clientOf(request) as string; // the router refuses this command without the header
    const now = nowSeconds();
    const takesOver = alive(actor.session, now) && actor.session.activeClient !== client;
    await env.DB.batch([
      env.DB.prepare("INSERT INTO account_session (email, active_client, active_at) VALUES (?, ?, ?) ON CONFLICT (email) DO UPDATE SET active_client = excluded.active_client, active_at = excluded.active_at")
        .bind(actor.email, client, now),
      ...(takesOver ? [auditStatement(env, actor, "claim", null, null, "ok")] : []),
    ]);
    return json({ active: activeOf({ activeClient: client, activeAt: now }, client, now) });
  },
} satisfies Command;
