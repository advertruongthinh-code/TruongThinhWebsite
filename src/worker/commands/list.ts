// GET /api/admin/list?type=&status=&cursor= (CMS plan P1, Q9; part 2 K11): 100 rows a page by position, then id, one D1 query.
// trash writes updated_by and trashed_at, so a trashed row's updated_by is who trashed it (no audit_log join).
import { OPEN_TYPES } from "../../cms/contract.ts";
import { HttpError, json } from "../http.ts";
import type { Command } from "../command.ts";
import type { RecordType } from "../../cms/contract.ts";
import type { RecordRow } from "../rows.ts";

type Row = Pick<RecordRow, "id" | "name" | "status" | "version" | "pending" | "position" | "updated_at" | "updated_by" | "trashed_at" | "slug_vi">
  & { published: string | null; product: string | null; page: string | null; sector: string | null; media_id: string | null; src: string | null; legacy_src: string | null; variant_error: number };

const PAGE = 100;
const STATUSES = ["", "draft", "published", "trashed"];

export default {
  method: "GET",
  async run(_request, env, _ctx, _actor, url) {
    const type = (url.searchParams.get("type") ?? "") as RecordType; // checked below
    const status = url.searchParams.get("status") ?? "";
    const cursor = url.searchParams.get("cursor") ?? "";
    const match = cursor ? /^(-?\d{1,9})\|([a-z0-9-]{1,80})$/.exec(cursor) : ["", "-1", ""];
    if (!OPEN_TYPES.includes(type) || !STATUSES.includes(status) || !match) throw new HttpError(400, { error: "query" });
    const position = Number(match[1]);
    const { results } = await env.DB
      .prepare("SELECT id, name, status, version, pending, position, updated_at, updated_by, trashed_at, slug_vi, json_extract(data, '$.published') AS published, json_extract(data, '$.productIds[0]') AS product, json_extract(data, '$.page') AS page, json_extract(data, '$.sector') AS sector, json_extract(data, '$.mediaId') AS media_id, json_extract(data, '$.src') AS src, json_extract(data, '$.legacySrc') AS legacy_src, EXISTS (SELECT 1 FROM record_media m JOIN variants v ON v.key = m.variant_key WHERE m.type = records.type AND m.id = records.id AND v.status = 'error') AS variant_error FROM records WHERE type = ? AND (? = '' OR status = ?) AND (position > ? OR (position = ? AND id > ?)) ORDER BY position, id LIMIT ?")
      .bind(type, status, status, position, position, match[2], PAGE + 1)
      .all<Row>();
    const rows = results.slice(0, PAGE);
    const last = rows.at(-1);
    return json({
      items: rows.map((row) => ({
        id: row.id, name: row.name, status: row.status, version: row.version, pending: row.pending, updatedAt: row.updated_at, updatedBy: row.updated_by,
        variantError: row.variant_error === 1,
        ...(row.status === "trashed" ? { trashedBy: row.updated_by, trashedAt: row.trashed_at } : {}),
        // Editor content panel (E12): staging link, News order by date, card product groups, page of a hero slide, sector of a project, the photo of a hero slide and of a logo.
        ...(row.slug_vi ? { slugVi: row.slug_vi } : {}),
        ...(type === "news" && row.published ? { published: row.published } : {}),
        ...(type === "advertising-card" && row.product ? { product: row.product } : {}),
        ...(type === "hero-slide" ? { page: row.page } : {}),
        ...(type === "hero-slide" || type === "client-logo" ? { mediaId: row.media_id ?? undefined, src: row.src ?? undefined, legacySrc: row.legacy_src ?? undefined } : {}),
        ...(type === "project" ? { sector: row.sector } : {}),
      })),
      next: results.length > PAGE ? `${last!.position}|${last!.id}` : null,
    });
  },
} satisfies Command;
