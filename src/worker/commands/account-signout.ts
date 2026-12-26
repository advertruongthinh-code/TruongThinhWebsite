// POST /api/admin/account-signout { email } (docs/designs/cms/cms-account.md R2): kicks every session of an account without locking it.
// The owner may kick anyone, staff only themselves. D1 first (the Worker refuses older JWTs at once), then Cloudflare revoke_user;
// a revoke error answers accessSynced: false and leaves revoke_pending for the Cron retry.
import { revokeUser } from "../access.ts";
import { auditStatement, HttpError, json, readJson } from "../http.ts";
import { nowSeconds } from "../session.ts";
import type { Command } from "../command.ts";

export default {
  method: "POST",
  anyPlace: true,
  async run(request, env, _ctx, actor) {
    const body = await readJson(request);
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    if (!email) throw new HttpError(400, { error: "shape" });
    const target = { type: "account", id: email };
    if (actor.role !== "owner" && email !== actor.email) throw new HttpError(403, { error: "role" }, target);
    if (!(await env.DB.prepare("SELECT 1 FROM accounts WHERE email = ?").bind(email).first())) throw new HttpError(404, { error: "not-found" }, target);
    const now = nowSeconds();
    await env.DB.batch([
      env.DB.prepare(`INSERT INTO account_session (email, signed_out_before, revoke_pending) VALUES (?, ?, 1)
        ON CONFLICT (email) DO UPDATE SET signed_out_before = excluded.signed_out_before, revoke_pending = 1, active_client = NULL, active_at = NULL`)
        .bind(email, now),
      auditStatement(env, actor, "account-signout", "account", email, "ok"),
    ]);
    const accessSynced = await revokeUser(env, email);
    if (accessSynced) await env.DB.prepare("UPDATE account_session SET revoke_pending = 0 WHERE email = ? AND signed_out_before = ?").bind(email, now).run();
    else await auditStatement(env, actor, "account-signout", "account", email, "access-not-synced").run();
    return json({ accessSynced });
  },
} satisfies Command;
