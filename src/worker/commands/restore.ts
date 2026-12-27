// POST /api/admin/restore (CMS plan P1, Q3, Q9): back to the status before the trash; a live slug leaves the history.
// A record that no longer passes the save rules (its photo now sits on another page) comes back as a draft, so the build never breaks.
import { fullErrors, ID, OPEN_TYPES } from "../../cms/contract.ts";
import { wantBuildStatement } from "../dispatch.ts";
import { auditStatement, HttpError, json, readJson } from "../http.ts";
import { contentRevStatement, FIXED_TYPES, guard, takenSlug, validationContext } from "../records.ts";
import type { Command } from "../command.ts";
import type { RecordError, RecordType } from "../../cms/contract.ts";
import type { RecordRow } from "../rows.ts";

export default {
  method: "POST",
  async run(request, env, _ctx, actor) {
    const { type, id } = await readJson<{ type: RecordType; id: unknown }>(request);
    if (!OPEN_TYPES.includes(type) || FIXED_TYPES.includes(type) || typeof id !== "string" || !ID.test(id)) throw new HttpError(400, { error: "shape" });
    const target = { type, id };
    const row = await env.DB.prepare("SELECT prev_status, data, slug_vi, slug_en FROM records WHERE type = ? AND id = ? AND status = 'trashed'").bind(type, id).first<Pick<RecordRow, "prev_status" | "data" | "slug_vi" | "slug_en">>();
    if (!row) throw new HttpError(404, { error: "not-found" }, target);
    let missing: RecordError[] = [];
    if (row.prev_status === "published" && type !== "media") {
      const data = JSON.parse(row.data);
      missing = await fullErrors(type, data, await validationContext(env, type, data, id));
    }
    const status = missing.length ? "draft" : row.prev_status ?? "draft";
    const writeId = crypto.randomUUID();
    const now = new Date().toISOString();
    const G = guard(type, id, writeId);
    const slugDeletes = status === "published"
      ? [["vi", row.slug_vi], ["en", row.slug_en]].filter(([, slug]) => slug)
        .map(([locale, slug]) => env.DB.prepare(`DELETE FROM slug_history WHERE type = ? AND locale = ? AND slug = ? AND ${G.sql}`).bind(type, locale, slug, ...G.args))
      : [];
    let update: D1Result;
    try {
      [update] = await env.DB.batch([
        env.DB.prepare("UPDATE records SET status = ?, prev_status = NULL, trashed_at = NULL, write_id = ?, updated_at = ?, updated_by = ? WHERE type = ? AND id = ? AND status = 'trashed'")
          .bind(status, writeId, now, actor.email, type, id),
        ...slugDeletes,
        contentRevStatement(env, G),
        ...(status === "published" ? [wantBuildStatement(env, G)] : []),
        auditStatement(env, actor, "restore", type, id, "ok", { guard: G }),
      ]);
    } catch (error) {
      const locale = takenSlug(error);
      if (locale) throw new HttpError(409, { error: "slug", locale }, target);
      throw error;
    }
    if (update.meta.changes === 0) throw new HttpError(404, { error: "not-found" }, target);
    return json(missing.length ? { status, missing } : { status });
  },
} satisfies Command;
