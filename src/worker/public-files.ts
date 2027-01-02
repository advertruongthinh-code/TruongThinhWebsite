// The public files of a media that is purged (cms-content.md R3, cms-data.md R7): which ones are its own, whether the live site shows one,
// and their removal. The purge marks their variants rows `error` with error 'purge'; the same bytes sent again make them anew.
import { variantKey } from "../cms/media-ref.ts";
import { parseJob, readRun, readSettings, releaseState, siteMediaKeys } from "./release.ts";
import type { Env } from "./env.ts";

/** For each media that is about to go, the keys of the public files that no media which stays shares with it (same bytes, same files). */
export async function ownKeys(env: Env, going: { id: string; hash?: string | null }[]): Promise<Map<string, string[]>> {
  const ids = JSON.stringify(going.map(({ id }) => id)), hashes = JSON.stringify(going.map(({ hash }) => hash ?? null));
  const [twins, rows] = await env.DB.batch<any>([
    env.DB.prepare("SELECT DISTINCT json_extract(data, '$.hash') AS hash FROM records WHERE type = 'media' AND id NOT IN (SELECT value FROM json_each(?)) AND json_extract(data, '$.hash') IN (SELECT value FROM json_each(?))").bind(ids, hashes),
    // The row of a key names the first media of those bytes, which may be purged already.
    env.DB.prepare("SELECT key, media_id, crop FROM variants WHERE media_id IN (SELECT value FROM json_each(?)) OR (error IS NOT 'purged' AND media_id NOT IN (SELECT id FROM records WHERE type = 'media'))").bind(ids),
  ]);
  const hashOf = new Map(going.map(({ id, hash }) => [id, hash])), shared = new Set(twins.results.map((row) => row.hash));
  return new Map(await Promise.all(going.map(async ({ id, hash }): Promise<[string, string[]]> => {
    if (!hash || shared.has(hash)) return [id, []];
    // A row of a media that goes too needs no key made anew, only one whose media is gone: the cron has little CPU time.
    const own = await Promise.all(rows.results.map(async ({ key, media_id, crop }) => ((hashOf.has(media_id) ? hashOf.get(media_id) === hash : await variantKey(hash, crop.split(",").map(Number)) === key) ? [key] : [])));
    return [id, own.flat()];
  })));
}

export type Refusal = "live-on-production" | "live-unreadable" | "release-running";
/** Answers whether the live site lets go of these keys. A release on its way may carry one that the site does not show yet. */
export async function liveGuard(env: Env): Promise<(keys: string[]) => Refusal | null> {
  const [settings, live] = await Promise.all([readSettings(env), siteMediaKeys(env.SITE_LIVE)]);
  const jobRun = await readRun(env, parseJob(settings)?.runId ?? null);
  const running = releaseState(settings, { staging: null, live: live?.info ?? null, buildRun: null, jobRun }).jobPhase === "running";
  return (keys) => (!keys.length ? null : !live?.keys ? "live-unreadable" : keys.some((key) => live.keys!.has(key)) ? "live-on-production" : running ? "release-running" : null);
}

/** Part of the batch that deletes the media: the removal is owed from then on. Returns the keys it marked. */
export const owePublicFiles = (env: Env, keys: string[], guard: { sql: string; args: unknown[] }) =>
  env.DB.prepare(`UPDATE variants SET status = 'error', error = 'purge', settled_at = ? WHERE key IN (SELECT value FROM json_each(?)) AND ${guard.sql} RETURNING key`).bind(new Date().toISOString(), JSON.stringify(keys), ...guard.args);

export async function deletePublicFiles(env: Env, keys: string[]) {
  for (const key of keys) {
    let page;
    do {
      page = await env.MEDIA_PUBLIC.list({ prefix: `v/${key}/` }); // at most 1000, what one delete takes
      if (page.objects.length) await env.MEDIA_PUBLIC.delete(page.objects.map((object) => object.key));
    } while (page.truncated);
  }
}

/** Daily: once more for what was owed, two hours later, when no variants job can still write into the folder. */
export async function settlePublicFiles(env: Env, now = Date.now()) {
  const { results } = await env.DB.prepare("SELECT key FROM variants WHERE error = 'purge' AND settled_at < ? ORDER BY settled_at LIMIT 100").bind(new Date(now - 2 * 3_600_000).toISOString()).all<{ key: string }>();
  if (!results.length) return;
  const keys = results.map(({ key }) => key);
  await deletePublicFiles(env, keys);
  await env.DB.prepare("UPDATE variants SET error = 'purged' WHERE error = 'purge' AND key IN (SELECT value FROM json_each(?))").bind(JSON.stringify(keys)).run();
}
