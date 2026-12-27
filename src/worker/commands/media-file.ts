// GET /api/admin/media-file?id=&small (CMS plan P2, Q9): the original for the editor preview; a repo media redirects to its path.
// `small`: the 480px copy that the site has of a photo, for a thumbnail; the original where there is none (yet). The browser keeps the copy:
// an id has one file for good (media.ts:nextMediaId).
import { variantKey } from "../../cms/media-ref.ts";
import { HttpError } from "../http.ts";
import { originalResponse, readId } from "../media.ts";
import type { Command } from "../command.ts";

export default {
  method: "GET",
  run: (request, env, _ctx, _actor, url) => {
    const small = url.searchParams.has("small");
    return originalResponse(request, env, readId(url), {}, async ({ id, source, hash, path, width, height }) => {
      if (source === "r2") {
        const copy = small ? await env.MEDIA_PUBLIC.get(`v/${await variantKey(hash, [0, 0, width, height])}/${id}-480.webp`) : null;
        return copy && new Response(copy.body, { headers: { "Content-Type": "image/webp", "Cache-Control": "private, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff" } });
      }
      // Only a same-site path: "//host" or a missing path would be an open or broken redirect.
      if (typeof path !== "string" || !/^\/(?![\/\\])/.test(path)) throw new HttpError(404, { error: "not-found" });
      return new Response(null, { status: 302, headers: { Location: small && width > 480 ? path.replace(/\.webp$/, "-480.webp") : path } });
    });
  },
} satisfies Command;
