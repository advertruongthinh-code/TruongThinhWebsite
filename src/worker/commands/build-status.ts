// GET /api/admin/build-status (CMS plan Q9, P4; part 2 K11): publish state, deployment and release markers, recent CI runs, token
// expiry, records held back by pending variants, whether staging lags, and what blocks a release (release.ts).
import { latestBackupAt } from "../backup.ts";
import { cronStale, dispatchErrorKey, flushBuild, githubGet, WORKFLOWS } from "../dispatch.ts";
import { json } from "../http.ts";
import { isStagingBehind, readBuildInfo, readRun, readSettings, readStop, releaseBlock, releaseState, runIds } from "../release.ts";
import type { Command } from "../command.ts";
import type { Env } from "../env.ts";
import type { Run } from "../release.ts";
import type { RecordRow } from "../rows.ts";

const GITHUB_CACHE_SECONDS = 30;
const RUN_FIELDS = ["id", "status", "conclusion", "event", "display_title", "created_at", "html_url"];

// Marker the deploy job writes; the fields the Worker reads.
interface Deployment { versionId?: string; snapshotAt?: string; [key: string]: unknown }
type Runs = { workflow_runs: Record<string, unknown>[] };

// deploys/ of staging, releases/ of the live site. Q6 key <9999999999999 - epoch ms, 13 digits>-<run id>.json lists newest first;
// one list plus at most ten gets each keep the Free subrequest budget.
export async function readMarkers(env: Env, folder: "deploys" | "releases") {
  const { objects } = await env.MEDIA_PUBLIC.list({ prefix: `${folder}/`, limit: 10 });
  const markers = await Promise.all(objects.map(async ({ key }) => (await env.MEDIA_PUBLIC.get(key))?.json<Deployment>().catch(() => null)));
  return markers.filter(Boolean) as Deployment[];
}

// GitHub sends "2027-01-01 00:00:00 UTC"; ISO parses in every browser.
const isoExpiry = (value: string | null) => {
  const time = value ? Date.parse(value.replace(" UTC", "Z").replace(" ", "T")) : NaN;
  return Number.isFinite(time) ? new Date(time).toISOString() : null;
};

async function readRuns(env: Env) {
  const response = await githubGet(env, `${WORKFLOWS}/ci.yml/runs?branch=main&per_page=5`);
  if (!response.ok) throw new Error(`runs ${response.status}`);
  const { workflow_runs: runs } = await response.json<Runs>();
  return { runs: runs.map((run) => Object.fromEntries(RUN_FIELDS.map((field) => [field, run[field]]))), tokenExpiresAt: isoExpiry(response.headers.get("github-authentication-token-expiration")) };
}

// The three latest staging rollbacks among ten rollback.yml runs (P6; liveJob has the live site); null when GitHub cannot be read.
async function readRollbackRuns(env: Env) {
  const response = await githubGet(env, `${WORKFLOWS}/rollback.yml/runs?per_page=10`);
  if (!response.ok) throw new Error(`rollback runs ${response.status}`);
  const { workflow_runs: runs } = await response.json<Runs>();
  // run-name of rollback.yml.
  return runs.filter((run) => run.display_title !== "Rollback production").slice(0, 3).map((run) => Object.fromEntries(["id", "status", "conclusion", "created_at", "html_url"].map((field) => [field, run[field]])));
}

interface Github { runs: Record<string, unknown>[] | null; tokenExpiresAt: string | null; rollbackRuns: Record<string, unknown>[] | null; buildRun: Run | null; jobRun: Run | null; stop: string | null }
// Kept 30 s in the Cache API so several open editors do not multiply GitHub calls. Failures are not cached.
// The run ids are in the key, so a run sent just now never gets the answer about the run before it.
async function readGithub(env: Env, origin: string, ids: ReturnType<typeof runIds>): Promise<Github> {
  const cache = (globalThis as { caches?: CacheStorage }).caches?.default;
  // Cache API keys belong to the Worker's own hostname.
  const key = new Request(`${origin}/__cache/build-status-github?build=${ids.build}&job=${ids.job}`);
  const hit = await cache?.match(key);
  if (hit) return hit.json<Github>();
  const [github, rollbackRuns, buildRun, jobRun] = await Promise.all([
    readRuns(env).catch(() => null),
    readRollbackRuns(env).catch(() => null),
    readRun(env, ids.build),
    readRun(env, ids.job),
  ]);
  const stop = await readStop(env, ids.job, jobRun);
  const value = { runs: github?.runs ?? null, tokenExpiresAt: github?.tokenExpiresAt ?? null, rollbackRuns, buildRun, jobRun, stop };
  if (cache && github && rollbackRuns && !buildRun === !ids.build && !jobRun === !ids.job) await cache.put(key, new Response(JSON.stringify(value), { headers: { "Cache-Control": `max-age=${GITHUB_CACHE_SECONDS}` } }));
  return value;
}

export default {
  method: "GET",
  async run(request, env, ctx, actor) {
    const settings = await readSettings(env);
    const { last_save_at: orderedAt, access_drift: accessDrift, cron_at: cronAt } = settings;
    const [savedAt, held, deployments, releases, github, staging, live, backupAt] = await Promise.all([
      env.DB.prepare("SELECT MAX(updated_at) AS at FROM records WHERE status = 'published' AND type != 'media'").first<string>("at"),
      env.DB.prepare("SELECT type, id, name, pending FROM records WHERE status = 'published' AND type != 'media' AND (pending > 0 OR live_version IS NULL) ORDER BY updated_at DESC LIMIT 50").all<Pick<RecordRow, "type" | "id" | "name" | "pending">>(),
      readMarkers(env, "deploys").catch((): Deployment[] => []),
      readMarkers(env, "releases").catch((): Deployment[] => []),
      readGithub(env, new URL(request.url).origin, runIds(settings)),
      readBuildInfo(env.SITE_STAGING),
      readBuildInfo(env.SITE_LIVE),
      latestBackupAt(env).catch(() => null),
    ]);
    // reorder writes settings.last_save_at, since it changes no updated_at.
    const lastSaveAt = [savedAt, orderedAt].filter(Boolean).sort().at(-1) ?? null;
    // Dead Cron fallback (dispatch.ts CRON_STALE_MS): opening the status page sends a wanted build.
    const stale = cronStale(cronAt);
    if (stale) ctx?.waitUntil?.(flushBuild(env, new Date()).catch((error) => console.error("flushBuild", String(error))));
    const state = releaseState(settings, { staging, live, buildRun: github.buildRun, jobRun: github.jobRun });
    const { job, jobPhase } = state;
    return json({
      paused: state.paused,
      dispatchError: settings[dispatchErrorKey("ci.yml")] ?? settings[dispatchErrorKey("cms-variants.yml")] ?? null,
      lastSaveAt,
      stagingBehind: isStagingBehind(settings, state, github.buildRun),
      contentBuild: state.contentBuild,
      buildRun: github.buildRun,
      held: held.results,
      cronAt: cronAt ?? null,
      cronStale: stale,
      cmsLive: state.cmsLive,
      staging,
      live,
      releaseBlock: { content: releaseBlock("content", state), all: releaseBlock("all", state) },
      liveJob: job && { kind: job.kind, scope: job.scope, phase: jobPhase, reason: jobPhase === "failed" ? github.stop ?? "unknown" : null, by: job.by, at: job.at, url: github.jobRun?.url ?? null },
      deployments,
      releases,
      runs: github.runs,
      rollbackRuns: github.rollbackRuns,
      tokenExpiresAt: github.tokenExpiresAt,
      backupAt,
      ...(actor.role === "owner" ? { accessDrift: accessDrift ? JSON.parse(accessDrift) : null } : {}),
    });
  },
} satisfies Command;
