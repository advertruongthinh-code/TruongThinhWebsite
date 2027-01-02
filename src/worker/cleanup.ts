// Daily cleanup (cms.md R3, cms-content.md R3): the trash after 30 days, the public files of purged media with them, their originals 30 days later, the log after a year.
import { contentRevStatement } from "./records.ts";
import { liveGuard, owePublicFiles, ownKeys } from "./public-files.ts";
import type { Env } from "./env.ts";
import type { RecordRow } from "./rows.ts";

const daysAgo = (days: number, now: number) => new Date(now - days * 86_400_000).toISOString();

/** The daily twin of the purge command: same rows gone, same log line. A media that a record or the live site still uses stays. */
export async function purgeOldTrash(env: Env, now = Date.now()) {
  const due = "status = 'trashed' AND trashed_at < ? AND NOT (type = 'media' AND id IN (SELECT media_id FROM record_media))";
  const before = daysAgo(30, now);
  // The oldest 500; what is left goes the next day.
  const { results } = await env.DB.prepare(`SELECT type, id, json_extract(data, '$.hash') AS hash FROM records WHERE ${due} ORDER BY trashed_at LIMIT 500`).bind(before).all<Pick<RecordRow, "type" | "id"> & { hash: string | null }>();
  if (!results.length) return;
  const owned = await ownKeys(env, results.filter(({ type }) => type === "media"));
  const refused = [...owned.values()].some((keys) => keys.length) ? await liveGuard(env) : () => null;
  const going = results.filter(({ type, id }) => type !== "media" || !refused(owned.get(id)!));
  if (!going.length) return;
  const keys = going.flatMap(({ type, id }) => (type === "media" ? owned.get(id)! : []));
  const ids = JSON.stringify(going.map(({ type, id }) => [type, id]));
  const listed = "(type, id) IN (SELECT json_extract(value, '$[0]'), json_extract(value, '$[1]') FROM json_each(?))";
  await env.DB.batch([
    // `due` again: a record restored since the read keeps everything.
    env.DB.prepare(`INSERT INTO audit_log (at, email, command, type, id, result, detail) SELECT ?, 'cron', 'purge', type, id, 'ok', data FROM records WHERE ${listed} AND ${due}`).bind(new Date(now).toISOString(), ids, before),
    env.DB.prepare(`DELETE FROM records WHERE ${listed} AND ${due}`).bind(ids, before),
    ...["versions", "record_media", "slug_history", "drafts"].map((table) => env.DB.prepare(`DELETE FROM ${table} WHERE ${listed} AND NOT EXISTS (SELECT 1 FROM records r WHERE r.type = ${table}.type AND r.id = ${table}.id)`).bind(ids)),
    // A media restored since the read keeps its files.
    owePublicFiles(env, keys, { sql: "media_id NOT IN (SELECT id FROM records WHERE type = 'media')", args: [] }),
    contentRevStatement(env, { sql: "1", args: [] }),
  ]);
}

/** The original file of a media purged more than 30 days ago, by hand or by the job above; the log line holds its key. */
export async function removeOrphans(env: Env, now = Date.now()) {
  // Keys outside originals/ are the D1 dumps (backup.ts). Deleting a key twice is harmless, so nothing marks the done ones.
  // One R2 call takes 1000 keys. The newest come first, so a line is passed over only when one day purges more than that.
  const { results } = await env.DB.prepare(`SELECT json_extract(detail, '$.originalKey') AS key FROM audit_log WHERE command = 'purge' AND type = 'media' AND result = 'ok' AND at < ? AND json_extract(detail, '$.originalKey') LIKE 'originals/%'
    AND json_extract(detail, '$.originalKey') NOT IN (SELECT json_extract(data, '$.originalKey') FROM records WHERE type = 'media' AND json_extract(data, '$.originalKey') IS NOT NULL) ORDER BY seq DESC LIMIT 1000`).bind(daysAgo(30, now)).all<{ key: string }>();
  if (results.length) await env.MEDIA_ORIGINALS.delete(results.map(({ key }) => key));
}

export async function pruneAudit(env: Env, now = Date.now()) {
  await env.DB.prepare("DELETE FROM audit_log WHERE at < ?").bind(daysAgo(365, now)).run();
}
