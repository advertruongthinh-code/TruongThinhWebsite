// GET /api/admin/context (CMS plan part 2 K11): published data as the build reads it, for the editor preview and the missing-fields tab:
// every news and project, and in `shared` (type -> list) the records the standard pages are built from (cms-editor R3).
// Stored JSON text is joined, never parsed (Workers Free CPU, like snapshot).
import { LIVE_DATA_SQL } from "./snapshot.ts";
import type { Command } from "../command.ts";
import type { RecordRow } from "../rows.ts";

const SHARED = ["page-copy", "hero-slide", "home-projects", "menu", "contact", "client-logo"];

export default {
  method: "GET",
  async run(_request, env) {
    const { results } = await env.DB.prepare(`${LIVE_DATA_SQL} AND r.type IN (${["news", "project", ...SHARED].map((type) => `'${type}'`).join()}) ORDER BY r.type, r.position, r.id`).all<Pick<RecordRow, "type" | "data">>();
    const join = (type: string) => results.filter((row) => row.type === type).map((row) => row.data).join(",");
    return new Response(`{"news":[${join("news")}],"projects":[${join("project")}],"shared":{${SHARED.map((type) => `"${type}":[${join(type)}]`).join()}}}`, {
      headers: { "Content-Type": "application/json; charset=UTF-8", "Cache-Control": "no-store" },
    });
  },
} satisfies Command;
