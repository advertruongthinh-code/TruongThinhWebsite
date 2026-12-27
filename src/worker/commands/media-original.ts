// GET /api/admin/media-original?id= (CMS plan P2, Q9): original bytes and X-Hash for the variants job; service token only.
import { HttpError } from "../http.ts";
import { originalResponse, readId } from "../media.ts";
import type { Command } from "../command.ts";

export default {
  method: "GET",
  service: true,
  async run(request, env, _ctx, _actor, url) {
    const id = readId(url);
    const row = await env.DB.prepare("SELECT json_extract(data, '$.hash') AS hash FROM records WHERE type = 'media' AND id = ?").bind(id).first<{ hash: string | null }>();
    // The job reads repo files from its checkout, so a repo media is 404 here.
    return originalResponse(request, env, id, { "X-Hash": row?.hash ?? "" }, ({ source }) => {
      if (source !== "r2") throw new HttpError(404, { error: "not-found" });
      return null;
    });
  },
} satisfies Command;
