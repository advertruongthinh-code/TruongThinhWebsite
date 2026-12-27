// GET /api/admin/whoami (cms-editor R1, CMS plan E12; docs/designs/cms/cms-account.md R3, R4): the caller's email and role, read once when
// the editor opens, the public staging origin for "Mở trên staging" links, the localStorage key prefix, the saved settings, who
// holds the editing place and the screen profiles of the owner (cms-viewports.md R8), null while there are none. A locked or unknown account never gets here (router answers 403).
import { json } from "../http.ts";
import { activeOf, clientOf } from "../session.ts";
import type { Command } from "../command.ts";
import type { AccountPrefsRow } from "../rows.ts";

// First 16 hex of SHA-256 of the email: a key prefix that keeps the email out of localStorage, not a secret.
async function accountKey(email: string) {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(email)));
  return [...digest.slice(0, 8)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export default {
  method: "GET",
  async run(request, env, _ctx, actor) {
    const [row, profiles] = await Promise.all([
      env.DB.prepare("SELECT theme, workspace, layouts FROM account_prefs WHERE email = ?").bind(actor.email).first<AccountPrefsRow>(),
      env.DB.prepare("SELECT value FROM settings WHERE key = 'viewport-profiles'").first<string>("value"),
    ]);
    const prefs = row ? { theme: row.theme, workspace: row.workspace === null ? null : JSON.parse(row.workspace), layouts: JSON.parse(row.layouts) } : null;
    return json({
      email: actor.email,
      role: actor.role,
      stagingOrigin: env.STAGING_ORIGIN_PUBLIC ?? null,
      accountKey: await accountKey(actor.email),
      prefs,
      firstUse: !prefs?.workspace,
      profiles: profiles && JSON.parse(profiles),
      active: activeOf(actor.session, clientOf(request) || null),
    });
  },
} satisfies Command;
