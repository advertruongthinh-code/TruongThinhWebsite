// GET /api/admin/snapshot for the build (CMS plan Q2, Q12). Workers Free has 10 ms CPU per request, and the whole snapshot
// (1.26 MB on the seed) measured 17-38 ms in S4, so it is served in pages: no query = index, ?type=&page= = one page.
// Pages join stored JSON text without parsing it. collectSnapshot (src/cms/collect-snapshot.ts) puts them back together.
// ?part=changes&since=&until= lists the content changes between two snapshots for the staging HUD (cms-staging-hud R4).
// ?part=media lists every photo of the library for its vectors (scripts/cms/index-media.mjs).
// The index also carries cronAt for the nightly dead-Cron check (scripts/cms/check-cron.mjs); collectSnapshot leaves it out.
import { changesSince } from "../changes.ts";
import { HttpError } from "../http.ts";
import { LOOK } from "../media.ts";
import type { Command } from "../command.ts";
import type { RecordRow } from "../rows.ts";

export const PAGE_SIZE = 40;
const LIVE = "r.status = 'published' AND r.type != 'media' AND (r.pending = 0 OR r.live_version IS NOT NULL)";
// The data the site builds from: the latest version, or the live one while variants are pending. Also read by context.
export const LIVE_DATA_SQL = `SELECT r.type AS type, CASE WHEN r.pending = 0 THEN r.data ELSE v.data END AS data
FROM records r
LEFT JOIN versions v ON v.type = r.type AND v.id = r.id AND v.version = r.live_version
WHERE ${LIVE}`;
const PAGE_SQL = `${LIVE_DATA_SQL} AND r.type = ?
ORDER BY r.position, r.id LIMIT ${PAGE_SIZE} OFFSET ?`;
const TYPES_SQL = `SELECT r.type AS type, COUNT(*) AS n FROM records r WHERE ${LIVE} GROUP BY r.type ORDER BY r.type`;
// Lets a reader tell that pages come from different moments. settings.content_rev is raised in the same batch as every
// write to records or slug_history (cms-data R2); count and newest updated_at also catch writers that forget it.
const STAMP_SQL = `SELECT COALESCE((SELECT value FROM settings WHERE key = 'content_rev'), '0') || ':' || COUNT(*) || ':' ||
  COALESCE(MAX(updated_at), '') AS stamp FROM records WHERE type != 'media'`;
const REDIRECTS_SQL = "SELECT type, locale, slug, id FROM slug_history ORDER BY type, locale, slug";
const CRON_SQL = "SELECT value FROM settings WHERE key = 'cron_at'";
const HELD_SQL = "SELECT type, id FROM records WHERE status = 'published' AND type != 'media' AND pending > 0 AND live_version IS NULL";
// Joined by SQLite, so the Worker parses nothing. shortcut: one text of at most 2 MB, some 8000 photos; pages when the library gets there.
const MEDIA_SQL = `SELECT json_group_array(json_object('id', id, 'key', ${LOOK}, 'hash', data ->> 'hash', 'source', data ->> 'source', 'path', data ->> 'path', 'width', data ->> 'width', 'height', data ->> 'height')) AS media
FROM records WHERE type = 'media' AND status != 'trashed' AND data ->> 'kind' IS NOT 'video' AND data ->> 'mime' IS NOT 'image/svg+xml'`;

// The form of takenAt and of audit_log.at: the query compares them as text.
const INSTANT = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/;

interface Stamp { stamp: string }
const reply = (text: string) => new Response(text, { headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

export default {
  method: "GET",
  service: true,
  async run(request, env) {
    const params = new URL(request.url).searchParams;
    if (params.get("part") === "media") return reply((await env.DB.prepare(MEDIA_SQL).first<{ media: string }>())!.media);
    const paused = await env.DB.prepare("SELECT value FROM settings WHERE key = 'publish_paused'").first<{ value: string }>();
    if (paused?.value === "1") throw new HttpError(423, { error: "publish paused" });
    if (params.has("part")) {
      const [since, until] = [params.get("since") ?? "", params.get("until") ?? ""];
      if (params.get("part") !== "changes" || !INSTANT.test(since) || !INSTANT.test(until)) throw new HttpError(400, { error: "bad part" });
      return reply(JSON.stringify({ since, until, ...await changesSince(env, since, until) }));
    }
    const type = params.get("type");
    if (type === null && !params.has("page")) {
      const [stamp, types, redirects, held, cron] = await env.DB.batch([STAMP_SQL, TYPES_SQL, REDIRECTS_SQL, HELD_SQL, CRON_SQL].map((sql) => env.DB.prepare(sql))) as [
        D1Result<Stamp>, D1Result<{ type: string; n: number }>, D1Result, D1Result, D1Result<{ value: string }>,
      ];
      const counts = Object.fromEntries(types.results.map((row) => [row.type, row.n]));
      return reply(JSON.stringify({ schema: 1, takenAt: new Date().toISOString(), stamp: stamp.results[0].stamp, pageSize: PAGE_SIZE, types: counts, redirects: redirects.results, held: held.results, cronAt: cron.results[0]?.value ?? null }));
    }
    const pageText = params.get("page") ?? "";
    if (!type || !/^\d{1,6}$/.test(pageText)) throw new HttpError(400, { error: "bad page" });
    const page = Number(pageText);
    const [stamp, rows] = await env.DB.batch([env.DB.prepare(STAMP_SQL), env.DB.prepare(PAGE_SQL).bind(type, page * PAGE_SIZE)]) as [D1Result<Stamp>, D1Result<Pick<RecordRow, "type" | "data">>];
    let body = "";
    for (const row of rows.results) body += (body ? "," : "") + row.data;
    return reply(`{"stamp":${JSON.stringify(stamp.results[0].stamp)},"type":${JSON.stringify(type)},"page":${page},"records":[${body}]}`);
  },
} satisfies Command;
