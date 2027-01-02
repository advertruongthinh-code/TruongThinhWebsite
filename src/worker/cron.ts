// One Cron Trigger "* * * * *" (CMS plan Q11). runCron picks the jobs by the UTC hour and minute of event.scheduledTime:
// | UTC minute | Job                                                       |
// | every      | flushBuild (Q8): cron_at heartbeat; except daily job minutes, the wanted content build (a failed dispatch retries at minutes divisible by 5) and settleVariants (P3) |
// | :00, :05.. | retryRevokes (cms-account R2): except daily job minutes, the Cloudflare revoke of a kick that failed |
// | 18:00      | exportDatabase (S5)                                       |
// | 18:05      | pruneBackups (S5), checkAccessDrift (P7)                  |
// | 18:10      | purgeOldTrash (P8)                                        |
// | 18:15      | removeOrphans, settlePublicFiles, pruneAudit (P8)         |
// | hh:33      | exportIfMissing (S5): retries the export until today's file exists |
import { checkAccessDrift } from "./access.ts";
import { exportDatabase, exportIfMissing, pruneBackups } from "./backup.ts";
import { pruneAudit, purgeOldTrash, removeOrphans } from "./cleanup.ts";
import { flushBuild } from "./dispatch.ts";
import { settlePublicFiles } from "./public-files.ts";
import { retryRevokes } from "./session.ts";
import { settleVariants } from "./variants.ts";
import type { Ctx, Env } from "./env.ts";

type Job = (env: Env) => Promise<void>;
const DAILY: Record<string, Job[]> = { "18:00": [exportDatabase], "18:05": [pruneBackups, checkAccessDrift], "18:10": [purgeOldTrash], "18:15": [removeOrphans, settlePublicFiles, pruneAudit] };
const jobsAt = (time: string) => DAILY[time] ?? (time.endsWith(":33") ? [exportIfMissing] : null);

// Awaited rather than handed to waitUntil, so the invocation stays alive for the whole export poll.
export async function runCron(event: Pick<ScheduledController, "scheduledTime">, env: Env, ctx: Ctx) {
  const scheduled = new Date(event.scheduledTime);
  const time = scheduled.toISOString().slice(11, 16);
  // A daily job minute skips settleVariants and the build dispatch, so the export's fetches and the R2 reads never share one invocation's limits.
  const jobs = jobsAt(time);
  if (!jobs) ctx?.waitUntil(settleVariants(env, ctx).catch((error) => console.error("settleVariants", error)));
  if (!jobs && scheduled.getUTCMinutes() % 5 === 0) ctx?.waitUntil(retryRevokes(env, Math.floor(scheduled.getTime() / 1000)).catch((error) => console.error("retryRevokes", String(error))));
  // The heartbeat never skips a minute; it costs one D1 call.
  ctx?.waitUntil(flushBuild(env, scheduled, { cron: true, send: !jobs }).catch((error) => console.error("flushBuild", error)));
  // String(error) keeps the message; Workers Logs showed only the stack of a logged Error.
  await Promise.all((jobs ?? []).map((job) => job(env).catch((error) => console.error(job.name, String(error)))));
}
