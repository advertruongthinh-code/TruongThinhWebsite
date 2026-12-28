// Entry of the demo Worker: only /api/* reaches this script (run_worker_first in wrangler.static.toml).
// No console.*, no storage: queries and images live only in memory for the request (advertising-search R4).
import { decodeIndex } from "./index-format.mjs";
import { embedQuery, readQuery } from "./query.mjs";
import { scoreInput } from "./score.mjs";
import config from "./score-config.json" with { type: "json" };

const json = (body, status) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });

// One decode per isolate; a failed load is retried by the next request.
let indexPromise;
const loadIndex = (env) =>
  (indexPromise ??= (async () => {
    const meta = await (await env.ASSETS.fetch("https://assets/search/advertising-index.json")).json();
    if (meta.status !== "ok") return null;
    const bin = await (await env.ASSETS.fetch("https://assets/search/advertising-index.bin")).arrayBuffer();
    return decodeIndex(meta, bin);
  })().catch(() => {
    indexPromise = undefined;
    return null;
  }));

async function search(request, env) {
  const query = await readQuery(request);
  if (query.code) return json({ status: query.status }, query.code);

  // Both limiters are declared in wrangler.static.toml; only local runs without bindings skip the limit.
  const limiter = query.images.length ? env.SEARCH_IMAGE_LIMIT : env.SEARCH_TEXT_LIMIT;
  const key = request.headers.get("CF-Connecting-IP") || "unknown";
  if (limiter && !(await limiter.limit({ key })).success) return json({ status: "rate_limited" }, 429);

  const index = await loadIndex(env);
  if (!index) return json({ status: "unavailable" }, 503);

  let inputs;
  try {
    inputs = await embedQuery(env, query);
  } catch {
    return json({ status: "model_error" }, 503);
  }
  return json({
    status: "ok",
    inputs: inputs.map(({ kind, vec }) => ({ kind, scores: scoreInput(vec, kind, index, config.anchors) })),
  });
}

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname !== "/api/search") return json({ status: "not_found" }, 404);
    if (request.method !== "POST") return json({ status: "method_not_allowed" }, 405);
    return search(request, env);
  },
};
