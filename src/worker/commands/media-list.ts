// GET /api/admin/media-list?q=&filter=&in=&ids=&cursor= (CMS plan P2, Q9): 100 media a page, newest update first, then id. `q` is looked for in
// the id, the alts and the tags, without diacritics (cms-editor-media R1); SQLite cannot fold Vietnamese, so the Worker does. `in`: only what
// these records show, each "type", "type/id" or "type@scope" (the page of a hero slide, the sector of a project, the product of a card).
// `ids`: only these, at most a page. ?words: the id, the alts and the tags of every media, for the search of the Media panel (R9).
import { fold } from "../../cms/fold.ts";
import { HttpError, json } from "../http.ts";
import { usedByOf } from "../records.ts";
import type { Command } from "../command.ts";
import type { RecordRow, VariantRow } from "../rows.ts";

const PAGE = 100;
const USED = "EXISTS (SELECT 1 FROM record_media m WHERE m.media_id = records.id)";
const EMPTY = (field: string) => `TRIM(COALESCE(json_extract(data, '$.${field}'), '')) = ''`;
const FILTERS = new Map([
  ["", "1"],
  ["image", "json_extract(data, '$.kind') IS NOT 'video'"],
  ["video", "json_extract(data, '$.kind') = 'video'"],
  ["used", USED],
  ["unused", `NOT ${USED}`],
  ["alt", `(${EMPTY("altVi")} OR ${EMPTY("altEn")})`],
  ["error", "EXISTS (SELECT 1 FROM variants v WHERE v.media_id = records.id AND v.status = 'error' AND v.crop = '0,0,' || json_extract(data, '$.width') || ',' || json_extract(data, '$.height'))"],
]);
const IN = `id IN (SELECT m.media_id FROM json_each(?) t JOIN records r ON r.type = t.value ->> 0
  AND CASE t.value ->> 1 WHEN '/' THEN r.id = t.value ->> 2 WHEN '@' THEN COALESCE(json_extract(r.data, '$.page'), json_extract(r.data, '$.sector'), json_extract(r.data, '$.productIds[0]'), '') = t.value ->> 2 ELSE 1 END
  JOIN record_media m ON m.type = r.type AND m.id = r.id)`;
// Joined by SQLite, so the Worker parses nothing.
const WORDS = `SELECT json_group_array(json_object('id', id, 'altVi', data ->> 'altVi', 'altEn', data ->> 'altEn', 'tags', json(COALESCE(data -> 'tags', '[]')))) AS words
FROM (SELECT id, data FROM records WHERE type = 'media' AND status != 'trashed' ORDER BY updated_at DESC, id)`;

export default {
  method: "GET",
  async run(_request, env, _ctx, _actor, url) {
    if (url.searchParams.has("words")) return new Response((await env.DB.prepare(WORDS).first<string>("words"))!, { headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
    const ids = url.searchParams.get("ids");
    const q = url.searchParams.get("q") ?? "";
    const cursor = url.searchParams.get("cursor") ?? "";
    const match = cursor ? /^([^|]{1,40})\|([a-z0-9-]{1,80})$/.exec(cursor) : ["", "", ""];
    const filter = FILTERS.get(url.searchParams.get("filter") ?? "");
    const within = url.searchParams.get("in")?.split(",").map((term) => /^([a-z-]{1,40})(?:([/@])([a-z0-9/-]{0,80}))?$/.exec(term)?.slice(1)) ?? [];
    if (q.length > 100 || !match || !filter || within.length > 40 || (ids?.split(",").length ?? 0) > PAGE || !within.every(Boolean)) throw new HttpError(400, { error: "query" });
    const found = ids !== null ? JSON.stringify(ids.split(",")) : !q ? "" : JSON.stringify((await env.DB
      .prepare("SELECT id, id || ' ' || COALESCE(json_extract(data, '$.altVi'), '') || ' ' || COALESCE(json_extract(data, '$.altEn'), '') || ' ' || COALESCE(json_extract(data, '$.tags'), '') AS words FROM records WHERE type = 'media' AND status != 'trashed'")
      .all<{ id: string; words: string }>()).results.filter(({ words }) => fold(words).includes(fold(q))).map(({ id }) => id));
    const { results } = await env.DB
      .prepare(`SELECT id, status, version, data, updated_at FROM records WHERE type = 'media' AND status != 'trashed' AND ${filter} AND ${within.length ? IN : "?"} AND (? = '' OR id IN (SELECT value FROM json_each(NULLIF(?, '')))) AND (? = '' OR updated_at < ? OR (updated_at = ? AND id > ?)) ORDER BY updated_at DESC, id LIMIT ?`)
      .bind(within.length ? JSON.stringify(within) : 1, found, found, match[1], match[1], match[1], match[2], PAGE + 1)
      .all<Pick<RecordRow, "id" | "status" | "version" | "data" | "updated_at">>();
    const rows = results.slice(0, PAGE).map((row) => ({ ...row, data: JSON.parse(row.data) }));
    const shown = rows.map((row) => row.id);
    const [variants, uses] = await Promise.all([
      env.DB.prepare("SELECT media_id, key, crop, status, error FROM variants WHERE media_id IN (SELECT value FROM json_each(?))").bind(JSON.stringify(shown)).all<Omit<VariantRow, "created_at">>(),
      usedByOf(env, shown),
    ]);
    const last = rows.at(-1);
    return json({
      items: rows.map((row) => {
        const usedBy = uses.get(row.id)!;
        const full = variants.results.find((variant) => variant.media_id === row.id && variant.crop === `0,0,${row.data.width},${row.data.height}`);
        return {
          id: row.id, status: row.status, version: row.version, data: row.data, updatedAt: row.updated_at, usedBy, usedByCount: usedBy.reduce((sum, { places }) => sum + places.length, 0),
          variant: full ? { key: full.key, status: full.status, error: full.error } : null,
        };
      }),
      next: results.length > PAGE ? `${last!.updated_at}|${last!.id}` : null,
    });
  },
} satisfies Command;
