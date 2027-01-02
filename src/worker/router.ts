// Admin API dispatch (docs/designs/cms/cms.md R1, R2, R4; CMS plan Q7, Q9; docs/designs/cms/cms-account.md R2, R3). Every non-GET refusal writes
// one audit row, except a 429 of a quiet command (background writes) and the 401 of a kicked session.
import { hasAllowedOrigin, requireActor } from "./auth.ts";
import { auditStatement, HttpError, json } from "./http.ts";
import { clientOf } from "./session.ts";
import type { Actor, Command } from "./command.ts";
import type { Ctx, Env } from "./env.ts";
import accountAdd from "./commands/account-add.ts";
import accountDelete from "./commands/account-delete.ts";
import accountList from "./commands/account-list.ts";
import accountSignout from "./commands/account-signout.ts";
import accountUpdate from "./commands/account-update.ts";
import auditLog from "./commands/audit-log.ts";
import buildStatus from "./commands/build-status.ts";
import claim from "./commands/claim.ts";
import context from "./commands/context.ts";
import create from "./commands/create.ts";
import draftDelete from "./commands/draft-delete.ts";
import draftList from "./commands/draft-list.ts";
import draftPut from "./commands/draft-put.ts";
import get from "./commands/get.ts";
import list from "./commands/list.ts";
import purge from "./commands/purge.ts";
import rebuild from "./commands/rebuild.ts";
import release from "./commands/release.ts";
import releaseChanges from "./commands/release-changes.ts";
import reorder from "./commands/reorder.ts";
import restore from "./commands/restore.ts";
import resumePublish from "./commands/resume-publish.ts";
import retryVariant from "./commands/retry-variant.ts";
import rollback from "./commands/rollback.ts";
import save from "./commands/save.ts";
import mediaFile from "./commands/media-file.ts";
import mediaList from "./commands/media-list.ts";
import mediaOriginal from "./commands/media-original.ts";
import mediaSearch from "./commands/media-search.ts";
import prefsSet from "./commands/prefs-set.ts";
import presence from "./commands/presence.ts";
import snapshot from "./commands/snapshot.ts";
import taxonomy from "./commands/taxonomy.ts";
import trash from "./commands/trash.ts";
import updateMedia from "./commands/update-media.ts";
import uploadMedia from "./commands/upload-media.ts";
import viewportProfilesSet from "./commands/viewport-profiles-set.ts";
import whoami from "./commands/whoami.ts";

// Every command of the API; the flags the router reads are in command.ts.
export const COMMANDS: Record<string, Command> = {
  "account-add": accountAdd,
  "account-delete": accountDelete,
  "account-list": accountList,
  "account-signout": accountSignout,
  "account-update": accountUpdate,
  "audit-log": auditLog,
  "build-status": buildStatus,
  claim,
  context,
  create,
  "draft-delete": draftDelete,
  "draft-list": draftList,
  "draft-put": draftPut,
  get,
  list,
  "media-file": mediaFile,
  "media-list": mediaList,
  "media-original": mediaOriginal,
  "media-search": mediaSearch,
  "prefs-set": prefsSet,
  presence,
  purge,
  rebuild,
  release,
  "release-changes": releaseChanges,
  reorder,
  restore,
  "resume-publish": resumePublish,
  "retry-variant": retryVariant,
  rollback,
  save,
  snapshot,
  taxonomy,
  trash,
  "update-media": updateMedia,
  "upload-media": uploadMedia,
  "viewport-profiles-set": viewportProfilesSet,
  whoami,
};

export async function route(request: Request, env: Env, ctx: Ctx): Promise<Response> {
  const url = new URL(request.url);
  if (!url.pathname.startsWith("/api/admin/")) return env.ASSETS.fetch(request);
  const command = url.pathname.slice("/api/admin/".length);
  const handler = Object.hasOwn(COMMANDS, command) ? COMMANDS[command] : undefined;
  if (!handler) return json({ error: "Not Found" }, 404);
  try {
    const actor = await requireActor(request, env, url);
    if (!actor) return json({ error: "Forbidden" }, 403); // no audit row: there is no email to record
    if (actor.signedOut) return json({ error: "signed-out" }, 401); // no audit row: the page logs out on it
    if (Boolean(actor.service) !== Boolean(handler.service)) return json({ error: "Forbidden" }, 403);
    if (request.method !== handler.method) return json({ error: "Method Not Allowed" }, 405);
    const refuse = async (status: number, result: string, error = result) => {
      if (handler.method !== "GET" && !(handler.quiet && status === 429)) await auditStatement(env, actor as Actor, command, null, null, result).run();
      return json({ error }, status);
    };
    if (handler.method !== "GET") {
      if (!hasAllowedOrigin(request, url, env)) return refuse(403, "403 origin");
      if (!handler.upload && !(request.headers.get("Content-Type") ?? "").startsWith("application/json")) return refuse(415, "415");
      if (!(await env[handler.asks ? "ADMIN_SEARCH_LIMIT" : "ADMIN_WRITE_LIMIT"].limit({ key: actor.email! })).success) return refuse(429, "429");
      if (handler.upload && !(await env.ADMIN_UPLOAD_LIMIT.limit({ key: actor.email! })).success) return refuse(429, "429");
      // One editing place per account, also after 180 seconds of silence: a page that lost its place claims before it writes (cms-account R3). Until the UI PR, a write without the header still passes (old admin, temp pages).
      const client = clientOf(request);
      if (client === false || (handler.client && !client)) return refuse(400, "400 client", "client");
      if (!handler.anyPlace && client && actor.session?.activeClient && actor.session.activeClient !== client) return refuse(409, "409 moved", "moved");
    }
    if (handler.owner && actor.role !== "owner") return refuse(403, "403 role");
    try {
      // The service check above paired the actor with the command.
      return await handler.run(request, env, ctx, actor as never, url);
    } catch (error) {
      if (!(error instanceof HttpError)) throw error;
      if (handler.method !== "GET") await auditStatement(env, actor as Actor, command, error.target?.type ?? null, error.target?.id ?? null, `${error.status} ${error.body.error ?? ""}`.trim()).run();
      return json(error.body, error.status);
    }
  } catch (error) {
    console.error(command, error);
    return json({ error: "storage unavailable" }, 503);
  }
}
