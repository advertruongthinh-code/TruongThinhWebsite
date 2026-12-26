// Shared HTTP helpers of the admin Worker (docs/designs/cms/cms.md R1, R4).
import type { Loose } from "../cms/media-ref.ts";
import type { Env } from "./env.ts";

const MAX_JSON_BYTES = 600_000;

export function json(value: unknown, status = 200) {
  return new Response(JSON.stringify(value), {
    status,
    headers: { "Content-Type": "application/json; charset=UTF-8", "Cache-Control": "no-store" },
  });
}

// The record, account or variant a command works on, as the audit log names it.
export interface Target { type: string; id: string | null }
// A SQL condition with its bound values.
export interface Guard { sql: string; args: unknown[] }

// A refusal a handler throws; route() turns it into a response and an audit row. target = { type, id } when known.
export class HttpError extends Error {
  declare status: number;
  declare body: { error: string; [key: string]: unknown };
  declare target?: Target;
  constructor(status: number, body: HttpError["body"], target?: Target) {
    super(body?.error ?? String(status));
    this.status = status;
    this.body = body;
    this.target = target;
  }
}

export function isPlainObject(value: unknown): value is Loose {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

// T is what the command expects, not checked here: a field is `unknown` when the command's own shape test narrows it, and has
// its final type only when the test is one TypeScript cannot follow (includes, Number.isInteger, every).
export async function readJson<T = Loose>(request: Request): Promise<T> {
  const declared = Number(request.headers.get("Content-Length"));
  if (declared > MAX_JSON_BYTES) throw new HttpError(413, { error: "too large" });
  const text = await request.text();
  if (new TextEncoder().encode(text).byteLength > MAX_JSON_BYTES) throw new HttpError(413, { error: "too large" });
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    throw new HttpError(400, { error: "invalid json" });
  }
  // Every command takes an object; null or an array would throw a TypeError (503, no audit row) when destructured.
  if (!isPlainObject(body)) throw new HttpError(400, { error: "shape" });
  return body as T;
}

// guard = { sql, args } (records.ts guard()): the row is written only when that condition holds inside the same batch.
export function auditStatement(
  env: Env, actor: { email: string }, command: string, type: string | null, id: string | null, result: string,
  { detail = null, guard = null }: { detail?: string | null; guard?: Guard | null } = {},
) {
  const values = [new Date().toISOString(), actor.email, command, type, id, result, detail];
  if (!guard) {
    return env.DB
      .prepare("INSERT INTO audit_log (at, email, command, type, id, result, detail) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .bind(...values);
  }
  return env.DB
    .prepare(`INSERT INTO audit_log (at, email, command, type, id, result, detail) SELECT ?, ?, ?, ?, ?, ?, ? WHERE ${guard.sql}`)
    .bind(...values, ...guard.args);
}
