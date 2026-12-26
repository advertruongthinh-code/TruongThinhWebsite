// POST /api/admin/account-add { email, role } (CMS plan P7; cms.md R2): Access policy first, D1 only after it succeeds.
// The CMS has exactly one owner (owner 2026-11-29), so a new account is always staff: role owner is 409 one-owner.
import { addPolicyEmail, removePolicyEmail } from "../access.ts";
import { auditStatement, HttpError, json, readJson } from "../http.ts";
import { nowSeconds } from "../session.ts";
import type { Command, Role } from "../command.ts";

export const EMAIL = /^[^@\s"'<>(),;:\\[\]]+@[^@\s"'<>(),;:\\[\]]+\.[^@\s"'<>(),;:\\[\]]+$/;
export const ROLES: readonly Role[] = ["owner", "staff"];

export default {
  method: "POST",
  owner: true,
  async run(request, env, _ctx, actor) {
    const body = await readJson<{ email?: unknown; role: Role }>(request);
    const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
    if (email.length > 254 || !EMAIL.test(email) || !ROLES.includes(body.role)) throw new HttpError(400, { error: "shape" });
    const target = { type: "account", id: email };
    if (body.role === "owner") throw new HttpError(409, { error: "one-owner" }, target);
    if (await env.DB.prepare("SELECT 1 FROM accounts WHERE email = ?").bind(email).first()) throw new HttpError(409, { error: "exists" }, target);
    try {
      await addPolicyEmail(env, email);
    } catch (error) {
      console.error("account-add access", (error as Error).message);
      throw new HttpError(502, { error: "access" }, target);
    }
    const now = new Date().toISOString();
    // A failed insert takes the email back out of Access, so no login exists without an account. A re-added email starts empty
    // (cms-account.md R7): rows a deleted person's last request wrote after the delete go, and the kick cutoff is now, so a JWT
    // from before the delete never works again.
    await env.DB.batch([
      env.DB.prepare("INSERT INTO accounts (email, role, status, created_at, created_by, updated_at, updated_by) VALUES (?, ?, 'active', ?, ?, ?, ?)")
        .bind(email, body.role, now, actor.email, now, actor.email),
      env.DB.prepare("DELETE FROM account_prefs WHERE email = ?").bind(email),
      env.DB.prepare("DELETE FROM drafts WHERE email = ?").bind(email),
      env.DB.prepare(`INSERT INTO account_session (email, signed_out_before) VALUES (?, ?) ON CONFLICT (email) DO UPDATE SET
        signed_out_before = excluded.signed_out_before, revoke_pending = 0, active_client = NULL, active_at = NULL`).bind(email, nowSeconds()),
      auditStatement(env, actor, "account-add", "account", email, "ok", { detail: body.role }),
    ]).catch(async (error) => {
      await removePolicyEmail(env, email).catch(() => {});
      throw error;
    });
    return json({ email, role: body.role, status: "active" }, 201);
  },
} satisfies Command;
