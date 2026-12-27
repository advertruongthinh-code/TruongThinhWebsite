// GET /api/admin/audit-log?cursor=&email=&command= (CMS plan P1, Q9; part 2 K11): newest first, 100 rows a page.
// `name`, `status` and the `page` of a hero slide are those of the record now; a purged one has none.
// Staff always see only their own rows: their email filter is forced, whatever the query says.
import { HttpError, json } from "../http.ts";
import type { Command } from "../command.ts";
import type { AuditRow } from "../rows.ts";

const PAGE = 100;

export default {
  method: "GET",
  async run(_request, env, _ctx, actor, url) {
    const cursor = url.searchParams.get("cursor") ?? "";
    const command = url.searchParams.get("command") ?? "";
    const asked = (url.searchParams.get("email") ?? "").toLowerCase();
    if ((cursor && !/^\d{1,15}$/.test(cursor)) || (command && !/^[a-z-]{1,40}$/.test(command)) || asked.length > 254) throw new HttpError(400, { error: "query" });
    const before = cursor ? Number(cursor) : Number.MAX_SAFE_INTEGER;
    const email = actor.role === "owner" ? asked : actor.email;
    // Fixed fragments only, values bound: an email filter keeps the audit_log_email (email, seq) index.
    const filters = [["a.email = ?", email], ["a.command = ?", command]].filter(([, value]) => value);
    const { results } = await env.DB
      .prepare(`SELECT a.seq, a.at, a.email, a.command, a.type, a.id, a.result, r.name, r.status, CASE a.type WHEN 'hero-slide' THEN json_extract(r.data, '$.page') END AS page FROM audit_log a LEFT JOIN records r ON r.type = a.type AND r.id = a.id WHERE a.seq < ?${filters.map(([sql]) => ` AND ${sql}`).join("")} ORDER BY a.seq DESC LIMIT ?`)
      .bind(before, ...filters.map(([, value]) => value), PAGE + 1)
      .all<AuditRow & { name: string | null; status: string | null; page: string | null }>();
    const rows = results.slice(0, PAGE);
    return json({ items: rows, next: results.length > PAGE ? String(rows.at(-1)!.seq) : null });
  },
} satisfies Command;
