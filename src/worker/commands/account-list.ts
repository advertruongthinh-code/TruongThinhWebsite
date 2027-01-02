// GET /api/admin/account-list (CMS plan P7; cms-editor-ops.md R6): owner only; me marks the caller's own row; revokePending marks a
// kick whose Cloudflare revoke has not gone through yet, revokeGivenUp one the Cron no longer tries (docs/designs/cms/cms-account.md R2); drafts counts the row's server drafts for the
// delete dialog (R7).
import { json } from "../http.ts";
import { nowSeconds, REVOKE_FOR } from "../session.ts";
import type { Command } from "../command.ts";
import type { AccountRow } from "../rows.ts";

export default {
  method: "GET",
  owner: true,
  async run(_request, env, _ctx, actor) {
    const [{ results }, drift] = await Promise.all([
      env.DB.prepare(`SELECT a.email, a.role, a.status, a.updated_at, coalesce(s.revoke_pending, 0) = 1 AS revoke_pending, s.signed_out_before,
        (SELECT COUNT(*) FROM drafts d WHERE d.email = a.email) AS drafts FROM accounts a LEFT JOIN account_session s USING (email) ORDER BY a.email`).all<AccountRow & { revoke_pending: number; signed_out_before: number | null; drafts: number }>(),
      env.DB.prepare("SELECT value FROM settings WHERE key = 'access_drift'").first<string>("value"),
    ]);
    const items = results.map(({ revoke_pending: pending, signed_out_before: cutoff, ...row }) => ({ ...row, revokePending: pending === 1, revokeGivenUp: pending === 1 && cutoff! <= nowSeconds() - REVOKE_FOR }));
    return json({ items, me: actor.email, accessDrift: drift ? JSON.parse(drift) : null });
  },
} satisfies Command;
