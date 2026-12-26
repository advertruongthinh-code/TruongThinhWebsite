// POST /api/admin/account-delete { email } (docs/designs/cms/cms-account.md R7): owner only, staff rows only.
// Access policy first (an error answers 502 and changes nothing), then one D1 batch removes the account and its session,
// settings and drafts, so the Worker refuses the person at once; then revoke_user ends their open Access sessions.
// History keeps the email as text (created_by, updated_by, saved_by, audit_log). A revoke error answers accessSynced: false.
import { removePolicyEmail, revokeUser } from "../access.ts";
import { auditStatement, HttpError, json, readJson } from "../http.ts";
import type { Command } from "../command.ts";
import type { AccountRow } from "../rows.ts";

export default {
  method: "POST",
  owner: true,
  async run(request, env, _ctx, actor) {
    const body = await readJson(request);
    const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
    if (!email) throw new HttpError(400, { error: "shape" });
    const target = { type: "account", id: email };
    const row = await env.DB.prepare("SELECT role FROM accounts WHERE email = ?").bind(email).first<Pick<AccountRow, "role">>();
    if (!row) throw new HttpError(404, { error: "not-found" }, target);
    if (row.role !== "staff") throw new HttpError(409, { error: "owner" }, target);
    try {
      await removePolicyEmail(env, email);
    } catch (error) {
      console.error("account-delete access", (error as Error).message);
      throw new HttpError(502, { error: "access" }, target);
    }
    // The audit row and the child deletes run only while the staff row still exists, so a second delete at once answers 404.
    const staff = { sql: "EXISTS (SELECT 1 FROM accounts WHERE email = ? AND role = 'staff')", args: [email] };
    const results = await env.DB.batch([
      auditStatement(env, actor, "account-delete", "account", email, "ok", { guard: staff }),
      ...["account_session", "account_prefs", "drafts"].map((table) => env.DB.prepare(`DELETE FROM ${table} WHERE email = ? AND ${staff.sql}`).bind(email, email)),
      env.DB.prepare("DELETE FROM accounts WHERE email = ? AND role = 'staff'").bind(email),
    ]);
    if (results.at(-1)!.meta.changes !== 1) throw new HttpError(404, { error: "not-found" }, target);
    const accessSynced = await revokeUser(env, email);
    if (!accessSynced) await auditStatement(env, actor, "account-delete", "account", email, "access-not-synced").run();
    return json({ email, accessSynced });
  },
} satisfies Command;
