// POST /api/admin/purge (CMS plan P1, Q9; cms.md R5): owner only, deletes a record for good, from the trash or directly.
// A record still live goes through the same cross-record rules as trash. The public files of a media go at once and not while the live site
// shows one (public-files.ts); its original goes 30 days later (cleanup.ts).
import { ID, OPEN_TYPES } from "../../cms/contract.ts";
import { wantBuildStatement } from "../dispatch.ts";
import { HttpError, json, readJson } from "../http.ts";
import { deletePublicFiles, liveGuard, owePublicFiles, ownKeys } from "../public-files.ts";
import { FIXED_TYPES, referencedBy, SAME_TAXONOMY, trashRefusal } from "../records.ts";
import type { Command } from "../command.ts";
import type { RecordType } from "../../cms/contract.ts";
import type { RecordRow } from "../rows.ts";

export default {
  method: "POST",
  owner: true,
  async run(request, env, _ctx, actor) {
    const { type, id, confirm } = await readJson<{ type: RecordType; id: unknown; confirm?: unknown }>(request);
    if (!OPEN_TYPES.includes(type) || FIXED_TYPES.includes(type) || typeof id !== "string" || !ID.test(id)) throw new HttpError(400, { error: "shape" });
    const target = { type, id };
    const row = await env.DB.prepare("SELECT status, version, name, data, json_extract(data, '$.page') AS page FROM records WHERE type = ? AND id = ?").bind(type, id).first<Pick<RecordRow, "status" | "version" | "name" | "data"> & { page: string | null }>();
    if (!row) throw new HttpError(404, { error: "not-found" }, target);
    if (confirm !== row.name) throw new HttpError(400, { error: "confirm" }, target);
    const taxonomy = row.status !== "trashed" || type === "media" ? await trashRefusal(env, type, id, row, target) : null;
    const hash: string | null = (type === "media" && JSON.parse(row.data).hash) || null;
    const keys = type === "media" ? (await ownKeys(env, [{ id, hash }])).get(id)! : [];
    const refusal = keys.length ? (await liveGuard(env))(keys) : null;
    if (refusal) throw new HttpError(refusal === "live-unreadable" ? 503 : 409, { error: refusal }, target);
    // The first DELETE holds the version that was read: a save landing in between turns the purge into a 409, and so does a post saved with the photo.
    const gone = "NOT EXISTS (SELECT 1 FROM records WHERE type = ? AND id = ?)";
    const [deleted, ...rest] = await env.DB.batch<{ key: string }>([
      env.DB.prepare(`DELETE FROM records WHERE type = ? AND id = ? AND version = ? AND status = ? AND NOT (type = 'media' AND id IN (SELECT media_id FROM record_media)) AND ${SAME_TAXONOMY}`).bind(type, id, row.version, row.status, taxonomy),
      ...["versions", "record_media", "slug_history", "drafts"].map((table) => env.DB.prepare(`DELETE FROM ${table} WHERE type = ? AND id = ? AND ${gone}`).bind(type, id, type, id)),
      env.DB.prepare(`INSERT INTO audit_log (at, email, command, type, id, result, detail) SELECT ?, ?, 'purge', ?, ?, 'ok', ? WHERE ${gone}`)
        .bind(new Date().toISOString(), actor.email, type, id, row.data, type, id),
      env.DB.prepare(`INSERT INTO settings (key, value) SELECT 'content_rev', '1' WHERE ${gone} ON CONFLICT (key) DO UPDATE SET value = CAST(CAST(value AS INTEGER) + 1 AS TEXT)`).bind(type, id),
      ...(row.status === "published" ? [wantBuildStatement(env, { sql: gone, args: [type, id] })] : []),
      // Last, and not when the same bytes were sent again meanwhile.
      ...(keys.length ? [owePublicFiles(env, keys, { sql: `${gone} AND NOT EXISTS (SELECT 1 FROM records WHERE type = 'media' AND json_extract(data, '$.hash') = ?)`, args: [type, id, hash] })] : []),
    ]);
    if (deleted.meta.changes !== 1) throw new HttpError(409, { error: "changed" }, target);
    // What fails here goes with the daily job.
    const owed = keys.length ? rest.at(-1)!.results.map(({ key }) => key) : [];
    await deletePublicFiles(env, owed).catch((error) => console.error("deletePublicFiles", String(error)));
    return json({ referencedBy: await referencedBy(env, type, id) });
  },
} satisfies Command;
