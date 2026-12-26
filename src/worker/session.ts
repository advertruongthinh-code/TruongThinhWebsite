// @ts-nocheck -- renamed only (step C3); types arrive in C4.
// One editing place per account and the session kick retry (docs/designs/cms/cms-account.md R2, R3).
import { revokeUser } from "./access.ts";
import { auditStatement } from "./http.ts";

// The holding place is alive while its last claim or presence is younger than this.
export const LEASE_SECONDS = 180;
// crypto.randomUUID() of the page (X-CMS-Client header).
export const CLIENT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const nowSeconds = () => Math.floor(Date.now() / 1000);

// The header value when well formed, null when absent, false when malformed.
export function clientOf(request) {
  const value = request.headers.get("X-CMS-Client");
  if (value === null) return null;
  return CLIENT_ID.test(value) ? value.toLowerCase() : false;
}

export const alive = (session, now = nowSeconds()) => Boolean(session?.activeClient) && now - session.activeAt < LEASE_SECONDS;

// whoami, claim and presence answer this shape: mine = the header is the holding place, free = no live holder.
export function activeOf(session, client, now = nowSeconds()) {
  const live = alive(session, now);
  return { mine: Boolean(client) && client === session?.activeClient, free: !live, at: live ? session.activeAt : null };
}

// Session columns of one email, for the dev login (the Access path reads them in requireActor's own SELECT).
export async function readSession(env, email) {
  const row = await env.DB.prepare("SELECT active_client, active_at FROM account_session WHERE email = ?").bind(email).first();
  return { activeClient: row?.active_client ?? null, activeAt: row?.active_at ?? null };
}

// Cron, minutes divisible by 5: retries the Cloudflare revoke of kicks older than 60 s (the command's own call) and younger than 24 h.
export async function retryRevokes(env, now = nowSeconds()) {
  const { results } = await env.DB
    .prepare("SELECT email, signed_out_before FROM account_session WHERE revoke_pending = 1 AND signed_out_before < ? AND signed_out_before > ?")
    .bind(now - 60, now - 24 * 60 * 60).all();
  for (const { email, signed_out_before: cutoff } of results) {
    if (!(await revokeUser(env, email))) continue;
    await env.DB.batch([
      env.DB.prepare("UPDATE account_session SET revoke_pending = 0 WHERE email = ? AND signed_out_before = ?").bind(email, cutoff),
      auditStatement(env, { email: "cron" }, "access-synced", "account", email, "ok", { detail: email }),
    ]);
  }
}
