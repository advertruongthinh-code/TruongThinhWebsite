// POST /api/admin/media-search { text } or { images: [JPEG in base64] } (cms-editor-media R9): the ids of the media whose photo is near what is
// asked for, nearest first; a video by its poster. Nothing of the question is kept or logged. 503: search by words goes on without it.
import { decodeMedia, MEDIA_INDEX } from "../../search/media-index.mjs";
import { embedQuery, readQuery } from "../../search/query.mjs";
import { cosine } from "../../search/score.mjs";
import { HttpError, json } from "../http.ts";
import { LOOK } from "../media.ts";
import type { Command } from "../command.ts";

// The least cosine of a photo that shows what a sentence says, and of one like another photo.
const NEAR = { text: 0.7, image: 0.75 };
const MOST = 100;
const IDS_SQL = `SELECT id, look FROM (SELECT id, ${LOOK} AS look FROM (SELECT r.id AS id, COALESCE(p.data, r.data) AS data FROM records r
  LEFT JOIN records p ON p.type = 'media' AND p.id = r.data ->> 'posterId' WHERE r.type = 'media' AND r.status != 'trashed'))
  WHERE look IN (SELECT value FROM json_each(?)) ORDER BY id`;

export default {
  method: "POST",
  quiet: true,
  anyPlace: true,
  asks: true,
  async run(request, env) {
    const query = await readQuery(request);
    if ("code" in query) throw new HttpError(query.code, { error: query.status });
    if (query.text && query.images.length) throw new HttpError(400, { error: "shape" });
    let near: Map<string, number>;
    try {
      const [[{ kind, vec }], file] = await Promise.all([embedQuery(env, query), env.MEDIA_PUBLIC.get(MEDIA_INDEX)]);
      near = new Map(decodeMedia(await file!.arrayBuffer()).map(({ key, q, s }) => [key, cosine(vec, q, s)] as const)
        .filter(([, score]) => score >= NEAR[kind]).sort(([, a], [, b]) => b - a).slice(0, MOST));
    } catch {
      return json({ error: "search" }, 503);
    }
    const { results } = await env.DB.prepare(IDS_SQL).bind(JSON.stringify([...near.keys()])).all<{ id: string; look: string }>();
    return json({ ids: results.sort((a, b) => near.get(b.look)! - near.get(a.look)!).map(({ id }) => id) });
  },
} satisfies Command;
