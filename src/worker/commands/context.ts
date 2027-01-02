// GET /api/admin/context (CMS plan part 2 K11): published data as the build reads it, for the editor preview and the missing-fields tab:
// every news and project, and in `shared` (type -> list) the records the standard pages are built from (cms-editor R3).
// `uses` ([media, type, id] of the published records) and `pool` (PoolRow of the published cards) let the Kiểm tra hiển thị panel find
// what the save would refuse: a photo of another page, a cluster that loses a frame.
// `taxonomy`: { version, data } of the clusters and products, null while they are those of the repo (advertising-taxonomy R2).
// Stored JSON text is joined, never parsed (Workers Free CPU, like snapshot).
import { POOL_SQL, TAXONOMY_SQL } from "../records.ts";
import { LIVE_DATA_SQL } from "./snapshot.ts";
import type { Command } from "../command.ts";
import type { RecordRow } from "../rows.ts";

const SHARED = ["page-copy", "hero-slide", "home-projects", "menu", "contact", "client-logo"];

export default {
  method: "GET",
  async run(_request, env) {
    const [{ results }, { results: [{ uses }] }, { results: [{ pool }] }, { results: [taxonomy] }] = await env.DB.batch([
      env.DB.prepare(`${LIVE_DATA_SQL} AND r.type IN (${["news", "project", ...SHARED].map((type) => `'${type}'`).join()}) ORDER BY r.type, r.position, r.id`),
      env.DB.prepare("SELECT json_group_array(json_array(m.media_id, m.type, m.id)) AS uses FROM (SELECT DISTINCT media_id, type, id FROM record_media) m JOIN records r ON r.type = m.type AND r.id = m.id WHERE r.status = 'published' AND r.type != 'media'"),
      env.DB.prepare(`SELECT json_group_array(json_object('id', id, 'products', products, 'width', width, 'height', height, 'keys', keys)) AS pool FROM (${POOL_SQL})`),
      env.DB.prepare(TAXONOMY_SQL),
    ]) as [D1Result<Pick<RecordRow, "type" | "data">>, D1Result<{ uses: string }>, D1Result<{ pool: string }>, D1Result<Pick<RecordRow, "version" | "data">>];
    const join = (type: string) => results.filter((row) => row.type === type).map((row) => row.data).join(",");
    return new Response(`{"news":[${join("news")}],"projects":[${join("project")}],"shared":{${SHARED.map((type) => `"${type}":[${join(type)}]`).join()}},"uses":${uses},"pool":${pool},"taxonomy":${taxonomy ? `{"version":${taxonomy.version},"data":${taxonomy.data}}` : null}}`, {
      headers: { "Content-Type": "application/json; charset=UTF-8", "Cache-Control": "no-store" },
    });
  },
} satisfies Command;
