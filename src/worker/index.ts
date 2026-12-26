// Admin Worker of the CMS (docs/designs/cms/cms.md R1): admin API only; every other path is a static asset.
import { runCron } from "./cron.ts";
import { route } from "./router.ts";
import type { Env } from "./env.ts";

export default {
  fetch: (request, env, ctx) => route(request, env, ctx),
  scheduled: (event, env, ctx) => runCron(event, env, ctx),
} satisfies ExportedHandler<Env>;
