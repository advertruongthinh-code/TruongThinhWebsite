// POST /api/admin/taxonomy (advertising-taxonomy R2): { version, change } changes the clusters and products of Advertising, and answers with
// { version, data }. The change is an intent (src/cms/taxonomy.ts) and `version` the one the person looked at (0: still those of the repo), so
// two people at once do not overwrite each other. There is no draft: staging follows, and the live site waits for a release.
import { changed, pooled, TaxonomyError, TAXONOMY } from "../../cms/taxonomy.ts";
import { cronStale, flushBuild, wantBuildStatement } from "../dispatch.ts";
import { auditStatement, HttpError, isPlainObject, json, readJson } from "../http.ts";
import { contentRevStatement, guard, POOL_SQL, TAXONOMY_SQL, taxonomyOf } from "../records.ts";
import type { PoolRow } from "../../cms/rules.ts";
import type { Taxonomy, TaxonomyChange } from "../../cms/taxonomy.ts";
import type { Command } from "../command.ts";
import type { RecordRow, SettingRow } from "../rows.ts";

const NAME = "Cụm và sản phẩm quảng cáo";
const REV = "COALESCE((SELECT value FROM settings WHERE key = 'content_rev'), '0')";

export default {
  method: "POST",
  async run(request, env, ctx, actor) {
    const { version, change } = await readJson<{ version: number; change: TaxonomyChange }>(request);
    const target = { type: TAXONOMY, id: "main" };
    if (!Number.isInteger(version) || version < 0 || !isPlainObject(change) || JSON.stringify(change).length > 4000) throw new HttpError(400, { error: "shape" }, target);
    const transfer = change.op === "transfer";
    const [stored, { results: [{ rev }] }, cards] = await env.DB.batch([TAXONOMY_SQL, `SELECT ${REV} AS rev`, ...(transfer ? [POOL_SQL] : [])].map((sql) => env.DB.prepare(sql))) as
      [D1Result<Pick<RecordRow, "version" | "data">>, D1Result<{ rev: string }>, D1Result<PoolRow>?];
    const now = taxonomyOf(stored.results[0]);
    const stale = new HttpError(409, { error: "version" }, target);
    if (now.version !== version) throw stale;
    let data: Taxonomy;
    try {
      data = changed(now.data, change, pooled(cards?.results ?? []));
    } catch (error) {
      if (!(error instanceof TaxonomyError)) throw error;
      const { code, missing } = error;
      if (code === "slugVi" || code === "slugEn") throw new HttpError(409, { error: "slug", locale: code === "slugVi" ? "vi" : "en" }, target);
      if (code === "pool-min") throw new HttpError(409, { error: code, missing }, target);
      throw code === "not-found" ? new HttpError(404, { error: code }, target) : new HttpError(400, { error: "shape" }, target);
    }
    const text = JSON.stringify(data);
    const next = version + 1;
    const writeId = crypto.randomUUID();
    const at = new Date().toISOString();
    const G = guard(TAXONOMY, "main", writeId);
    const [write, ...rest] = await env.DB.batch<Pick<SettingRow, "value">>([
      // The first change makes the record, unless another one just did. A transfer counted the cards of the old cluster: it is written only
      // while no content has changed since (trash and save ask the same of the clusters, SAME_TAXONOMY).
      env.DB.prepare(`INSERT INTO records (type, id, status, version, live_version, pending, position, name, data, write_id, created_at, created_by, updated_at, updated_by)
        SELECT ?, 'main', 'published', ?, ?, 0, 0, ?, ?, ?, ?, ?, ?, ? WHERE COALESCE(?, ${REV}) = ${REV}
        ON CONFLICT (type, id) DO UPDATE SET version = excluded.version, live_version = excluded.version, data = excluded.data, write_id = excluded.write_id, updated_at = excluded.updated_at, updated_by = excluded.updated_by
        WHERE records.version = excluded.version - 1`)
        .bind(TAXONOMY, next, next, NAME, text, writeId, at, actor.email, at, actor.email, transfer ? rev : null),
      env.DB.prepare(`INSERT INTO versions (type, id, version, status, data, saved_at, saved_by) SELECT ?, 'main', ?, 'published', ?, ?, ? WHERE ${G.sql}`).bind(TAXONOMY, next, text, at, actor.email, ...G.args),
      contentRevStatement(env, G),
      wantBuildStatement(env, G),
      auditStatement(env, actor, "taxonomy", TAXONOMY, "main", "ok", { detail: JSON.stringify(change), guard: G }),
      env.DB.prepare("SELECT value FROM settings WHERE key = 'cron_at'"),
    ]);
    if (write.meta.changes !== 1) throw stale;
    // Dead Cron fallback, as in save.
    if (cronStale(rest.at(-1)!.results[0]?.value)) ctx?.waitUntil?.(flushBuild(env, new Date()).catch((error) => console.error("flushBuild", String(error))));
    return json({ version: next, data });
  },
} satisfies Command;
