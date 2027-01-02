// POST /api/admin/trash (CMS plan P1, Q9, Q10): moves a list record to the trash after the cross-record checks.
import { ID, LOGOS_MIN, OPEN_TYPES } from "../../cms/contract.ts";
import { wantBuildStatement } from "../dispatch.ts";
import { auditStatement, HttpError, json, readJson } from "../http.ts";
import { contentRevStatement, FIXED_TYPES, guard, referencedBy, SAME_TAXONOMY, trashRefusal } from "../records.ts";
import type { Command } from "../command.ts";
import type { RecordType } from "../../cms/contract.ts";
import type { RecordRow } from "../rows.ts";

export default {
  method: "POST",
  async run(request, env, _ctx, actor) {
    const { type, id } = await readJson<{ type: RecordType; id: unknown }>(request);
    if (!OPEN_TYPES.includes(type) || FIXED_TYPES.includes(type) || typeof id !== "string" || !ID.test(id)) throw new HttpError(400, { error: "shape" });
    const target = { type, id };
    const row = await env.DB.prepare("SELECT status, json_extract(data, '$.page') AS page FROM records WHERE type = ? AND id = ?").bind(type, id).first<Pick<RecordRow, "status"> & { page: string | null }>();
    if (!row || row.status === "trashed") throw new HttpError(404, { error: "not-found" }, target);
    const taxonomy = await trashRefusal(env, type, id, row, target);
    const writeId = crypto.randomUUID();
    const now = new Date().toISOString();
    const G = guard(type, id, writeId);
    const [update] = await env.DB.batch([
      env.DB.prepare(`UPDATE records SET prev_status = status, status = 'trashed', trashed_at = ?, write_id = ?, updated_at = ?, updated_by = ? WHERE type = ? AND id = ? AND status != 'trashed' AND (type != 'client-logo' OR status != 'published' OR (SELECT COUNT(*) FROM records WHERE type = 'client-logo' AND status = 'published') > ?) AND ${SAME_TAXONOMY}`)
        .bind(now, writeId, now, actor.email, type, id, LOGOS_MIN, taxonomy), // the count is in the write: two people at once do not go under it, nor does one who moves a product to another cluster meanwhile
      contentRevStatement(env, G),
      ...(row.status === "published" ? [wantBuildStatement(env, G)] : []),
      auditStatement(env, actor, "trash", type, id, "ok", { guard: G }),
    ]);
    if (update.meta.changes === 0) {
      const there = type === "client-logo" && await env.DB.prepare("SELECT 1 FROM records WHERE type = ? AND id = ? AND status = 'published'").bind(type, id).first();
      if (taxonomy !== null && await env.DB.prepare("SELECT 1 FROM records WHERE type = ? AND id = ? AND status != 'trashed'").bind(type, id).first()) throw new HttpError(409, { error: "stale" }, target);
      throw there ? new HttpError(409, { error: "logos-min" }, target) : new HttpError(404, { error: "not-found" }, target);
    }
    return json({ status: "trashed", referencedBy: await referencedBy(env, type, id) });
  },
} satisfies Command;
