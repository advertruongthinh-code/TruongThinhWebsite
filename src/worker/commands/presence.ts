// POST /api/admin/presence { watch? } (docs/designs/cms/cms-account.md R3): the holding place reports every 60 s, hidden or not, so a
// minimised page stays alive. Not audited; unknown body fields are ignored. watch = the records the page has open, most recent first:
// the answer names the other live accounts with a fresh draft of them, and their stored versions (cms-presence.md R1).
import { ID, OPEN_TYPES } from "../../cms/contract.ts";
import { HttpError, isPlainObject, json, readJson } from "../http.ts";
import { activeOf, clientOf, LEASE_SECONDS, nowSeconds } from "../session.ts";
import type { Command } from "../command.ts";
import type { RecordType } from "../../cms/contract.ts";
import type { DraftRow, RecordRow } from "../rows.ts";

const MAX_WATCH = 20;
const EDITING_SECONDS = 30 * 60;
// CROSS JOIN keeps this order: live sessions first, then one full primary key lookup in drafts per account and watched record.
const EDITING_SQL = `SELECT DISTINCT d.type, d.id, d.email, d.updated_at AS at FROM account_session s CROSS JOIN json_each(?) w
  CROSS JOIN drafts d ON d.email = s.email AND d.type = json_extract(w.value, '$.type') AND d.id = json_extract(w.value, '$.id')
  WHERE s.active_client IS NOT NULL AND s.active_at > ? AND s.email != ? AND d.updated_at >= ? ORDER BY d.updated_at DESC, d.email`;
const VERSIONS_SQL = `SELECT DISTINCT r.type, r.id, r.version FROM json_each(?) w
  CROSS JOIN records r ON r.type = json_extract(w.value, '$.type') AND r.id = json_extract(w.value, '$.id')`;

function watched(watch: unknown = []) {
  if (!Array.isArray(watch)) throw new HttpError(400, { error: "shape" });
  return watch.slice(0, MAX_WATCH).map((item) => {
    if (!isPlainObject(item) || !OPEN_TYPES.includes(item.type as RecordType) || typeof item.id !== "string" || !ID.test(item.id)) throw new HttpError(400, { error: "shape" });
    return { type: item.type, id: item.id };
  });
}

export default {
  method: "POST",
  client: true,
  anyPlace: true,
  quiet: true,
  async run(request, env, _ctx, actor) {
    const watch = JSON.stringify(watched((await readJson<{ watch?: unknown }>(request)).watch));
    const client = clientOf(request) as string; // the router refuses this command without the header
    const now = nowSeconds();
    const [lease, drafts, versions] = await env.DB.batch([
      env.DB.prepare("UPDATE account_session SET active_at = ? WHERE email = ? AND active_client = ?").bind(now, actor.email, client),
      env.DB.prepare(EDITING_SQL).bind(watch, now - LEASE_SECONDS, actor.email, now - EDITING_SECONDS),
      env.DB.prepare(VERSIONS_SQL).bind(watch),
    ]) as [D1Result, D1Result<Pick<DraftRow, "type" | "id" | "email"> & { at: number }>, D1Result<Pick<RecordRow, "type" | "id" | "version">>];
    const session = lease.meta.changes === 1 ? { activeClient: client, activeAt: now } : actor.session;
    // Only the part before @ leaves the server.
    const editing = [...Map.groupBy(drafts.results, ({ type, id }) => `${type}/${id}`).values()]
      .map((rows) => ({ type: rows[0].type, id: rows[0].id, by: rows.map(({ email, at }) => ({ name: email.split("@")[0], at })) }));
    return json({ active: activeOf(session, client, now), editing, versions: versions.results });
  },
} satisfies Command;
