// POST /api/admin/draft-put?type=&id=&rev=&baseVersion=&changes= (docs/designs/cms/cms-account.md R5): the caller's unsaved draft of one
// record, compare-and-set on rev (0 = new draft). The body is the raw draft JSON: the Worker never parses it (CPU), D1 checks it.
// 409 stale is the normal answer of a lost race and has no audit row.
import { ID, OPEN_TYPES, SINGLETON_TYPES } from "../../cms/contract.ts";
import { HttpError, json } from "../http.ts";
import { nowSeconds } from "../session.ts";
import type { Command } from "../command.ts";
import type { RecordType } from "../../cms/contract.ts";
import type { RecordRow } from "../rows.ts";

const MAX_BODY_BYTES = 600_000;
const MAX_DRAFTS = 100;
const COUNT = /^\d{1,9}$/;

// Same type and id rules as save.
export const draftTarget = (type: RecordType, id: unknown): id is string => OPEN_TYPES.includes(type) && type !== "media" && typeof id === "string" && ID.test(id)
  && (!SINGLETON_TYPES.includes(type) || id === "main");

export default {
  method: "POST",
  quiet: true,
  async run(request, env, _ctx, actor, url) {
    const q = (name: string) => url.searchParams.get(name) ?? "";
    const type = q("type") as RecordType; // draftTarget checks it
    const id = q("id");
    if (!draftTarget(type, id) || ![q("rev"), q("baseVersion"), q("changes")].every((value) => COUNT.test(value))) throw new HttpError(400, { error: "shape" });
    const target = { type, id };
    const [rev, baseVersion, changes] = [q("rev"), q("baseVersion"), q("changes")].map(Number);
    if (Number(request.headers.get("Content-Length")) > MAX_BODY_BYTES) throw new HttpError(413, { error: "too large" }, target);
    const body = await request.text();
    if (new TextEncoder().encode(body).byteLength > MAX_BODY_BYTES) throw new HttpError(413, { error: "too large" }, target);
    const record = await env.DB.prepare("SELECT status FROM records WHERE type = ? AND id = ?").bind(type, id).first<Pick<RecordRow, "status">>();
    if (!record || record.status === "trashed") throw new HttpError(404, { error: "not-found" }, target);
    const now = nowSeconds();
    const key = [actor.email, type, id];
    let written;
    try {
      written = rev === 0
        ? await env.DB.prepare(`INSERT INTO drafts (email, type, id, base_version, rev, changes, body, updated_at)
            SELECT ?, ?, ?, ?, 1, ?, ?, ? WHERE (SELECT COUNT(*) FROM drafts d JOIN records r ON r.type = d.type AND r.id = d.id WHERE d.email = ? AND r.status != 'trashed') < ${MAX_DRAFTS} ON CONFLICT DO NOTHING`)
          .bind(...key, baseVersion, changes, body, now, actor.email).run()
        : await env.DB.prepare("UPDATE drafts SET body = ?, base_version = ?, changes = ?, rev = rev + 1, updated_at = ? WHERE email = ? AND type = ? AND id = ? AND rev = ?")
          .bind(body, baseVersion, changes, now, ...key, rev).run();
    } catch (error) {
      if (/CHECK constraint/i.test(String((error as Error | undefined)?.message))) throw new HttpError(400, { error: "body" }, target);
      throw error;
    }
    if (written.meta.changes === 1) return json({ rev: rev + 1 });
    const current = await env.DB.prepare("SELECT rev FROM drafts WHERE email = ? AND type = ? AND id = ?").bind(...key).first<{ rev: number }>();
    if (current || rev > 0) return json({ error: "stale", rev: current?.rev ?? 0 }, 409);
    throw new HttpError(409, { error: "limit" }, target);
  },
} satisfies Command;
