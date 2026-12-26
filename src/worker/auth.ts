// Access JWT check and actor lookup of the admin Worker (docs/designs/cms/cms.md R2, CMS plan Q7).
import { isPlainObject } from "./http.ts";
import { readSession } from "./session.ts";
import type { Loose } from "../cms/media-ref.ts";
import type { Actor, ServiceActor, SignedOut } from "./command.ts";
import type { Env } from "./env.ts";
import type { AccountRow, AccountSessionRow } from "./rows.ts";

type Jwk = JsonWebKey & { kid?: string };
const ACCESS_JWKS_TTL_MS = 60 * 60 * 1000;
let accessJwksCache: { expiresAt: number; keys: Map<string, Jwk> } = { expiresAt: 0, keys: new Map() };
const SERVICE_PATHS = new Set(["/api/admin/snapshot", "/api/admin/media-original"]);

// Dev login for `pnpm cms:dev`: needs the CMS_LOCAL_ADMIN_EMAIL variable and a loopback host.
// Production does not set this variable and does not accept loopback host requests, so it still goes only through Access.
const LOOPBACK = new Set(["127.0.0.1", "localhost", "[::1]"]);

// Returns { email, role, session } for a person, { signedOut: true } for a JWT issued before the account's kick (401,
// docs/designs/cms/cms-account.md R2), { service: true } for the build, or null (403). session = { activeClient, activeAt } (R3).
export async function requireActor(request: Request, env: Env, url: URL): Promise<Actor | ServiceActor | SignedOut | null> {
  const local = localDevAdmin(request, env);
  // The dev login has no JWT, so no kick check, but it still reads the holding place so R3 runs under pnpm cms:dev.
  if (local) return { email: local, role: "owner", session: await readSession(env, local) };
  const servicePath = SERVICE_PATHS.has(url.pathname);
  const claims = await verifyAccessJwt(request, env, servicePath ? env.ACCESS_SERVICE_AUD : env.ACCESS_AUD);
  if (!claims) return null;
  if (servicePath) {
    // A service token JWT has no email; common_name is the token's client id (Cloudflare Access docs).
    return request.method === "GET" && claims.common_name && claims.common_name === env.SERVICE_TOKEN_CLIENT_ID ? { service: true } : null;
  }
  const email = typeof claims.email === "string" ? claims.email.trim().toLowerCase() : "";
  if (!email) return null;
  // One read per command: the account and its session row together.
  const row = await env.DB
    .prepare("SELECT a.role, a.status, s.signed_out_before, s.active_client, s.active_at FROM (SELECT ? AS email) e LEFT JOIN accounts a USING (email) LEFT JOIN account_session s USING (email)")
    .bind(email).first<{ [K in "role" | "status"]: AccountRow[K] | null } & Omit<AccountSessionRow, "email" | "revoke_pending">>();
  if (!row?.role) return bootstrapOwner(env, email).then((owner) => owner && { ...owner, session: { activeClient: null, activeAt: null } });
  // A locked account stays 403 even when it was also kicked.
  if (row.status !== "active") return null;
  // A JWT issued in the same second as the kick passes; one without an integer iat fails once the account was kicked.
  if (row.signed_out_before !== null && !(Number.isInteger(claims.iat) && (claims.iat as number) >= row.signed_out_before)) return { signedOut: true };
  return { email, role: row.role, session: { activeClient: row.active_client, activeAt: row.active_at } };
}

// Inserts the first owner once, only while accounts is empty and the email is CMS_BOOTSTRAP_OWNER.
export async function bootstrapOwner(env: Env, email: string): Promise<Pick<Actor, "email" | "role"> | null> {
  const owner = String(env.CMS_BOOTSTRAP_OWNER ?? "").trim().toLowerCase();
  if (!owner || email !== owner) return null;
  const { n } = (await env.DB.prepare("SELECT COUNT(*) AS n FROM accounts").first<{ n: number }>())!;
  if (n !== 0) return null;
  const now = new Date().toISOString();
  const inserted = await env.DB
    .prepare(
      "INSERT INTO accounts (email, role, status, created_at, created_by, updated_at, updated_by) SELECT ?, 'owner', 'active', ?, 'bootstrap', ?, 'bootstrap' WHERE NOT EXISTS (SELECT 1 FROM accounts)",
    )
    .bind(email, now, now)
    .run();
  return inserted.meta.changes === 1 ? { email, role: "owner" } : null;
}

// ADMIN_ORIGIN ([vars] of wrangler.toml) names the one admin origin; without it (local run, tests) the request's own origin.
export function hasAllowedOrigin(request: Request, url: URL, env: Pick<Env, "ADMIN_ORIGIN"> = {}) {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).origin === (env.ADMIN_ORIGIN || url.origin);
  } catch {
    return false;
  }
}

function localDevAdmin(request: Request, env: Env) {
  const email = String(env.CMS_LOCAL_ADMIN_EMAIL || "").trim().toLowerCase();
  const host = new URL(request.url).hostname;
  return email && (LOOPBACK.has(host) || host === "admin.localhost") ? email : null;
}

export async function verifyAccessJwt(request: Request, env: Env, audience: string | undefined): Promise<Loose | null> {
  const teamOrigin = accessTeamOrigin(env);
  const audiences = String(audience || "").split(",").map((value) => value.trim()).filter(Boolean);
  const token = request.headers.get("Cf-Access-Jwt-Assertion");
  if (!teamOrigin || !audiences.length || !token) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  let header: unknown;
  let claims: unknown;
  let signature: Uint8Array<ArrayBuffer>;
  try {
    header = decodeJwtPart(parts[0]);
    claims = decodeJwtPart(parts[1]);
    signature = base64UrlBytes(parts[2]);
  } catch {
    return null;
  }
  if (!isPlainObject(header) || header.alg !== "RS256" || typeof header.kid !== "string" || !isPlainObject(claims)) return null;
  if (claims.iss !== teamOrigin || !hasExpectedAudience(claims.aud, audiences) || !validJwtTime(claims)) return null;
  const jwk = await accessJwk(teamOrigin, header.kid);
  if (!jwk) return null;
  try {
    const key = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
    const signed = new TextEncoder().encode(`${parts[0]}.${parts[1]}`);
    return (await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, signature, signed)) ? claims : null;
  } catch {
    return null;
  }
}

function accessTeamOrigin(env: Env) {
  try {
    const team = new URL(String(env.ACCESS_TEAM_DOMAIN || "").trim());
    return team.protocol === "https:" && team.hostname.endsWith(".cloudflareaccess.com") && team.pathname === "/" ? team.origin : null;
  } catch {
    return null;
  }
}

// shortcut: keys refresh only when the cache expires (an Access key rotation can refuse logins for up to an hour), refetch on an unknown kid when a rotation locks the owner out.
async function accessJwk(teamOrigin: string, kid: string) {
  if (Date.now() >= accessJwksCache.expiresAt) {
    try {
      const response = await fetch(`${teamOrigin}/cdn-cgi/access/certs`, { headers: { accept: "application/json" } });
      const payload = await response.json<{ keys?: Jwk[] }>();
      if (!response.ok || !Array.isArray(payload.keys)) return null;
      accessJwksCache = {
        expiresAt: Date.now() + ACCESS_JWKS_TTL_MS,
        keys: new Map(payload.keys.filter((key) => key?.kty === "RSA" && key?.alg === "RS256" && typeof key.kid === "string").map((key) => [key.kid as string, key])),
      };
    } catch {
      return null;
    }
  }
  return accessJwksCache.keys.get(kid) || null;
}

function decodeJwtPart(value: string): unknown {
  return JSON.parse(new TextDecoder().decode(base64UrlBytes(value)));
}

function base64UrlBytes(value: string) {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) throw new Error("Invalid JWT encoding");
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(value.length / 4) * 4, "=");
  const decoded = atob(base64);
  const bytes = Uint8Array.from(decoded, (character) => character.charCodeAt(0));
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  const canonical = btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  if (canonical !== value) throw new Error("Non-canonical JWT encoding");
  return bytes;
}

function hasExpectedAudience(aud: unknown, expected: string[]) {
  const tokenAudiences: unknown[] = Array.isArray(aud) ? aud : [aud];
  return tokenAudiences.some((value) => typeof value === "string" && expected.includes(value));
}

function validJwtTime(claims: Loose) {
  const now = Math.floor(Date.now() / 1000);
  return Number.isFinite(claims.exp) && (claims.exp as number) > now && (!Number.isFinite(claims.nbf) || (claims.nbf as number) <= now + 60);
}
