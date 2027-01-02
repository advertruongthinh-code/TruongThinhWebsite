// POST /api/admin/account-update { email, role?, status? } (CMS plan P7; cms.md R2).
// Lock: D1 first (the Worker refuses the person at once), then Access; an Access error still answers 200 with accessSynced: false,
// and calling lock again retries the removal. Reopen: Access first, D1 only after it succeeds. At least one active owner stays,
// and nobody is promoted to owner: the CMS has exactly one owner (owner 2026-11-29).
import { addPolicyEmail, noteAccess, removePolicyEmail } from "../access.ts";
import { auditStatement, HttpError, json, readJson } from "../http.ts";
import { ROLES } from "./account-add.ts";
import type { Command, Role } from "../command.ts";
import type { AccountRow } from "../rows.ts";

const STATUSES: readonly AccountRow["status"][] = ["active", "locked"];

export default {
  method: "POST",
  owner: true,
  async run(request, env, _ctx, actor) {
    const body = await readJson<{ email?: unknown; role?: Role; status?: AccountRow["status"] }>(request);
    const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
    if (!email || (body.role !== undefined && !ROLES.includes(body.role)) || (body.status !== undefined && !STATUSES.includes(body.status))
      || (body.role === undefined && body.status === undefined)) throw new HttpError(400, { error: "shape" });
    const target = { type: "account", id: email };
    const row = await env.DB.prepare("SELECT role, status FROM accounts WHERE email = ?").bind(email).first<Pick<AccountRow, "role" | "status">>();
    if (!row) throw new HttpError(404, { error: "not-found" }, target);
    if (body.role === "owner" && row.role !== "owner") throw new HttpError(409, { error: "one-owner" }, target);
    const role = body.role ?? row.role;
    const status = body.status ?? row.status;
    if (role !== "owner" || status !== "active") {
      const { n } = (await env.DB.prepare("SELECT COUNT(*) AS n FROM accounts WHERE role = 'owner' AND status = 'active' AND email != ?").bind(email).first<{ n: number }>())!;
      if (n === 0) throw new HttpError(409, { error: "last-owner" }, target);
    }
    const reopen = status === "active" && row.status !== "active";
    if (reopen) {
      try {
        await addPolicyEmail(env, email);
      } catch (error) {
        console.error("account-update access", (error as Error).message);
        throw new HttpError(502, { error: "access" }, target);
      }
    }
    // The guard sits in the UPDATE itself, so two owners demoting each other at once cannot leave zero active owners.
    const keepsOwner = role === "owner" && status === "active" ? 1 : 0;
    const now = new Date().toISOString();
    const [updated] = await env.DB.batch([
      env.DB.prepare(`UPDATE accounts SET role = ?, status = ?, updated_at = ?, updated_by = ? WHERE email = ?
        AND (? = 1 OR EXISTS (SELECT 1 FROM accounts WHERE role = 'owner' AND status = 'active' AND email != ?))`)
        .bind(role, status, now, actor.email, email, keepsOwner, email),
      auditStatement(env, actor, "account-update", "account", email, "ok", { detail: `${role} ${status}`, guard: { sql: "EXISTS (SELECT 1 FROM accounts WHERE email = ? AND updated_at = ? AND updated_by = ?)", args: [email, now, actor.email] } }),
    ]);
    if (updated.meta.changes !== 1) {
      // The row went away under us (account-delete, cms-account.md R7): undo a reopen's policy add and answer 404.
      if (!(await env.DB.prepare("SELECT 1 FROM accounts WHERE email = ?").bind(email).first())) {
        if (reopen) await removePolicyEmail(env, email).catch((error) => console.error("account-update access", error.message));
        throw new HttpError(404, { error: "not-found" }, target);
      }
      throw new HttpError(409, { error: "last-owner" }, target);
    }
    let accessSynced = true;
    if (status === "locked") {
      accessSynced = await removePolicyEmail(env, email).then(() => true, (error) => {
        console.error("account-update access", error.message);
        return false;
      });
      if (!accessSynced) await auditStatement(env, actor, "account-update", "account", email, "access-not-synced").run();
      await noteAccess(env, email, !accessSynced);
    }
    return json({ email, role, status, accessSynced });
  },
} satisfies Command;
