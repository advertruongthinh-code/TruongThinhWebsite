// GET /api/admin/get?type=&id= (CMS plan P1, Q9; part 2 K11): the record, the variants its placements use and the media records
// it places (`media`, id -> data), which the editor needs to validate and preview a draft (cms-editor R3, R4), and the caller's
// server draft (`draft`, docs/designs/cms/cms-account.md R5) with its body spliced in as stored text, never parsed here. Of a media also
// `usedBy`, the records that place it (cms-editor-media R1).
import { mediaRefs } from "../../cms/media-ref.ts";
import { HttpError, json } from "../http.ts";
import { loadMedia } from "../records.ts";
import type { Command } from "../command.ts";
import type { RecordType } from "../../cms/contract.ts";
import type { DraftRow, RecordRow } from "../rows.ts";

export default {
  method: "GET",
  async run(_request, env, _ctx, actor, url) {
    const type = (url.searchParams.get("type") ?? "") as RecordType; // an unknown type finds no row
    const id = url.searchParams.get("id") ?? "";
    const [record, variants, draft] = await env.DB.batch([
      env.DB.prepare("SELECT status, version, pending, data, updated_at, updated_by FROM records WHERE type = ? AND id = ?").bind(type, id),
      env.DB.prepare("SELECT DISTINCT v.key, v.media_id AS mediaId, v.status, v.error FROM record_media m JOIN variants v ON v.key = m.variant_key WHERE m.type = ? AND m.id = ? ORDER BY v.key").bind(type, id),
      env.DB.prepare("SELECT base_version, rev, json(body) AS body, updated_at FROM drafts WHERE email = ? AND type = ? AND id = ?").bind(actor.email, type, id),
    ]) as [
      D1Result<Pick<RecordRow, "status" | "version" | "pending" | "data" | "updated_at" | "updated_by">>,
      D1Result,
      D1Result<Pick<DraftRow, "base_version" | "rev" | "body" | "updated_at">>,
    ];
    const row = record.results[0];
    if (!row) throw new HttpError(404, { error: "not-found" });
    const data = JSON.parse(row.data);
    const ids = [...new Set(mediaRefs(type, data).map((ref) => ref.mediaId).filter((mediaId) => typeof mediaId === "string"))];
    const media = Object.fromEntries(await loadMedia(env, ids));
    const usedBy = type === "media" ? (await env.DB
      .prepare("SELECT r.type, r.id, r.name, json_extract(r.data, '$.page') AS page FROM records r WHERE EXISTS (SELECT 1 FROM record_media m WHERE m.type = r.type AND m.id = r.id AND m.media_id = ?) ORDER BY r.type, r.id")
      .bind(id).all()).results : undefined;
    const head = JSON.stringify({ type, id, status: row.status, version: row.version, pending: row.pending, data, updatedAt: row.updated_at, updatedBy: row.updated_by, variants: variants.results, media, usedBy });
    const saved = draft.results[0];
    // body is valid JSON object text (CHECK in migration 0003), so splicing it keeps the answer valid JSON.
    const draftText = saved ? `{"baseVersion":${saved.base_version},"rev":${saved.rev},"updatedAt":${saved.updated_at},"body":${saved.body}}` : "null";
    return new Response(`${head.slice(0, -1)},"draft":${draftText}}`, { headers: json(null).headers });
  },
} satisfies Command;
