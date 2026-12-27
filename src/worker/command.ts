// Who calls the admin API and what a command file exports. Types only.
import type { Ctx, Env } from "./env.ts";

export type Role = "owner" | "staff";
// The place that holds the account (docs/designs/cms/cms-account.md R3); both fields are set together.
export interface Session { activeClient: string | null; activeAt: number | null }

// Answers of requireActor: a person, the build's service token, or a person whose sessions were kicked.
export interface Actor { email: string; role: Role; session: Session; service?: undefined; signedOut?: undefined }
export interface ServiceActor { service: true; email?: undefined; role?: undefined; session?: undefined; signedOut?: undefined }
export interface SignedOut { signedOut: true }

interface Flags {
  owner?: boolean;
  upload?: boolean;
  quiet?: boolean; // no audit row on 429
  anyPlace?: boolean; // runs even when another place holds the account
  asks?: boolean; // a POST that only asks, counted apart from the writes
}
type Run<A> = (request: Request, env: Env, ctx: Ctx, actor: A, url: URL) => Response | Promise<Response>;
// The router checks X-CMS-Client on writes only, and auth.ts lets the service token read only.
type PersonMethod = { method: "GET"; client?: undefined } | { method: "POST"; client?: boolean /* X-CMS-Client is required */ };
export type PersonCommand = Flags & PersonMethod & { service?: undefined; run: Run<Actor> };
export interface ServiceCommand extends Flags { method: "GET"; client?: undefined; service: true; run: Run<ServiceActor> }
export type Command = PersonCommand | ServiceCommand;
