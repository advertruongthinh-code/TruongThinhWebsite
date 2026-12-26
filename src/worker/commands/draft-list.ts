// GET /api/admin/draft-list (docs/designs/cms/cms-account.md R5): the caller's drafts for the Nháp panel and the "N nháp" count.
// Reads names from records and never the draft body; drafts of trashed or purged records are left out.
import { json } from "../http.ts";
import type { Command } from "../command.ts";
import type { DraftRow } from "../rows.ts";

export default {
  method: "GET",
  async run(_request, env, _ctx, actor) {
    const { results } = await env.DB
      .prepare("SELECT d.type, d.id, r.name, d.changes, d.updated_at AS updatedAt FROM drafts d JOIN records r ON r.type = d.type AND r.id = d.id WHERE d.email = ? AND r.status != 'trashed' ORDER BY d.updated_at DESC, d.type, d.id")
      .bind(actor.email).all<Pick<DraftRow, "type" | "id" | "changes"> & { name: string; updatedAt: number }>();
    return json(results);
  },
} satisfies Command;
