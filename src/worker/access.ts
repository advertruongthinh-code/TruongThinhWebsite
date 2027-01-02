// Cloudflare Access calls of the admin Worker: the app policy kept in sync with the accounts table (docs/designs/cms/cms.md R2, CMS plan P7)
// and the session revoke of a kicked account (docs/designs/cms/cms-account.md R2).
// The token has "Access: Apps and Policies Write" and "Access: Organizations Revoke"; the Worker touches only the policy named by
// its secrets and revokes sessions only through revoke_user.
// PUT replaces the whole policy: send every field read back except the read-only ones, so no setting is reset.
import type { Env } from "./env.ts";

// The fields this module reads; every other field goes back as it came.
interface PolicyRule { email?: { email: string }; [key: string]: unknown }
interface Policy { include: PolicyRule[]; [key: string]: unknown }

const READ_ONLY_KEYS = ["id", "uid", "created_at", "updated_at", "version", "app_count", "reusable"];

// The admin app uses a reusable policy, edited at the account level (Cloudflare API "Update an Access reusable policy").
const policyPath = (env: Env) => `/access/policies/${env.ACCESS_POLICY_ID}`;

// path is relative to the account; returns the parsed answer, throws on a missing config or a status other than 200.
async function call<Result = unknown>(env: Env, path: string, init: RequestInit = {}): Promise<{ success?: boolean; result: Result }> {
  if (!env.ACCESS_API_TOKEN || !env.CF_ACCOUNT_ID) throw new Error("access not configured");
  const response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${env.CF_ACCOUNT_ID}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${env.ACCESS_API_TOKEN}`, "Content-Type": "application/json" },
    signal: AbortSignal.timeout(10_000),
  });
  if (response.status !== 200) throw new Error(`access ${response.status}`);
  return response.json();
}

async function policyCall(env: Env, init?: RequestInit) {
  if (!env.ACCESS_POLICY_ID) throw new Error("access not configured");
  return (await call<Policy>(env, policyPath(env), init)).result;
}

// Ends every Access session of the email (Cloudflare API "Revoke all Access tokens for a user"); true only on 200 with success.
export async function revokeUser(env: Env, email: string) {
  try {
    const payload = await call(env, "/access/organizations/revoke_user", { method: "POST", body: JSON.stringify({ email }) });
    return payload?.success === true;
  } catch (error) {
    console.error("revokeUser", (error as Error).message);
    return false;
  }
}

export const readPolicy = (env: Env) => policyCall(env);

export async function readPolicyEmails(env: Env) {
  return (await readPolicy(env)).include.filter((rule) => rule.email).map((rule) => rule.email!.email.toLowerCase());
}

// Keeps every non-email include rule and every other policy field; only the email rules are replaced.
export async function writePolicyEmails(env: Env, emails: string[]) {
  const policy = await readPolicy(env);
  const body = Object.fromEntries(Object.entries(policy).filter(([key]) => !READ_ONLY_KEYS.includes(key)));
  body.include = [...policy.include.filter((rule) => !rule.email), ...[...new Set(emails)].map((email) => ({ email: { email } }))];
  await policyCall(env, { method: "PUT", body: JSON.stringify(body) });
}

export const addPolicyEmail = async (env: Env, email: string) => writePolicyEmails(env, [...(await readPolicyEmails(env)), email]);
// Read back after the write: a concurrent add that read the policy earlier could have put the email back.
export async function removePolicyEmail(env: Env, email: string) {
  await writePolicyEmails(env, (await readPolicyEmails(env)).filter((entry) => entry !== email));
  if ((await readPolicyEmails(env)).includes(email)) throw new Error("access still lists the email");
}

// A lock that Cloudflare did not take stays on the list the owner sees until it goes through (cms-editor-ops R6).
export async function noteAccess(env: Env, email: string, still: boolean) {
  const saved = await env.DB.prepare("SELECT value FROM settings WHERE key = 'access_drift'").first<string>("value");
  const { onlyAccess, onlyAccounts } = saved ? JSON.parse(saved) as { onlyAccess: string[]; onlyAccounts: string[] } : { onlyAccess: [], onlyAccounts: [] };
  if (onlyAccess.includes(email) === still) return;
  const next = { onlyAccess: [...onlyAccess.filter((other) => other !== email), ...(still ? [email] : [])].sort(), onlyAccounts };
  await env.DB.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('access_drift', ?)").bind(next.onlyAccess.length || onlyAccounts.length ? JSON.stringify(next) : "").run();
}

// Daily (cron 18:05): records the difference, never repairs it; an empty string means in sync.
export async function checkAccessDrift(env: Env) {
  const [policy, { results }] = await Promise.all([
    readPolicyEmails(env),
    env.DB.prepare("SELECT email FROM accounts WHERE status = 'active'").all<{ email: string }>(),
  ]);
  const active = new Set(results.map((row) => row.email));
  const inPolicy = new Set(policy);
  const onlyAccess = [...inPolicy].filter((email) => !active.has(email)).sort();
  const onlyAccounts = [...active].filter((email) => !inPolicy.has(email)).sort();
  const value = onlyAccess.length || onlyAccounts.length ? JSON.stringify({ onlyAccess, onlyAccounts }) : "";
  await env.DB.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('access_drift', ?)").bind(value).run();
}
