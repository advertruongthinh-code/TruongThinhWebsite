// Release state of the live site (docs/designs/cms/cms-data.md R7, cms-editor-ops R1, R2): what staging and the live site run,
// the content build and the job on the live site. The release command and build-status share releaseBlock, so the button and
// the command never disagree.
import { ACTIONS, dispatchErrorKey, dispatchWorkflow, githubGet } from "./dispatch.ts";
import { auditStatement, HttpError } from "./http.ts";
import type { Ctx, Env } from "./env.ts";
import type { SettingRow } from "./rows.ts";

export type Scope = "content" | "all";
export const COMMIT = /^[0-9a-f]{40}$/;
export const HASH = /^[0-9a-f]{64}$/;
const ISO = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/;
const VERSION = /^\d+\.\d\d\+(\d+|dev)$/;
const SITE_TIMEOUT_MS = 5000;
const BEHIND_MS = 10 * 60_000;
// A job whose run cannot be read counts as running for this long.
const JOB_UNKNOWN_MS = 30 * 60_000;

// build-info.json of a site build; a field that is missing or malformed is null.
export interface BuildInfo { commit: string | null; snapshotId: string | null; snapshotAt: string | null; contract: string | null; version: string | null }

// Read from the running site itself: the newest marker in R2 is wrong after a rollback and after a skipped build.
export const readBuildInfo = async (site: Fetcher | undefined) => (await siteMediaKeys(site))?.info ?? null;

/** The build of a site and the keys of the public media files in it (`mediaKeys`); keys null: a CMS build that does not say. */
export async function siteMediaKeys(site: Fetcher | undefined): Promise<{ info: BuildInfo; keys: Set<unknown> | null } | null> {
  try {
    const response = await site?.fetch("https://site/build-info.json", { signal: AbortSignal.timeout(SITE_TIMEOUT_MS) });
    if (!response?.ok) return null;
    const info = await response.json<Record<string, unknown>>();
    const field = (key: string, shape: RegExp) => { const value = info[key]; return typeof value === "string" && shape.test(value) ? value : null; };
    const { mediaKeys } = info;
    return {
      info: { commit: field("commit", COMMIT), snapshotId: field("snapshotId", HASH), snapshotAt: field("snapshotAt", ISO), contract: field("contract", HASH), version: field("version", VERSION) },
      // A build from the repo shows no uploaded media.
      keys: Array.isArray(mediaKeys) ? new Set(mediaKeys) : info.snapshotId === null ? new Set() : null,
    };
  } catch {
    return null;
  }
}

// settings.live_job: the one lock for every job that changes the live site. runId is null until GitHub answers with it.
export interface LiveJob { kind: "release" | "rollback"; scope: Scope | null; commit: string; snapshotId: string | null; versionId: string | null; by: string; at: string; runId: number | null }

const KEYS = ["cms_live", "publish_paused", "build_wanted", "build_sent", "build_run", "live_job", "last_save_at", "access_drift", "cron_at", dispatchErrorKey("ci.yml"), dispatchErrorKey("cms-variants.yml")];
export type Settings = Partial<Record<string, string>>;
export async function readSettings(env: Env): Promise<Settings> {
  const { results } = await env.DB.prepare("SELECT key, value FROM settings WHERE key IN (SELECT value FROM json_each(?))").bind(JSON.stringify(KEYS)).all<SettingRow>();
  return Object.fromEntries(results.map((row) => [row.key, row.value]));
}

export interface Run { status: string; conclusion: string | null; createdAt: string; url: string }
// null without an id and when GitHub cannot be read.
export async function readRun(env: Env, id: number | null): Promise<Run | null> {
  if (!id) return null;
  try {
    const response = await githubGet(env, `${ACTIONS}/runs/${id}`);
    if (!response.ok) return null;
    const run = await response.json<{ status: string; conclusion: string | null; created_at: string; html_url: string }>();
    return { status: run.status, conclusion: run.conclusion, createdAt: run.created_at, url: run.html_url };
  } catch {
    return null;
  }
}

// Steps of release.yml and deploy-demo.yml named after the reason of a stop (cms-data R6).
const STOPS = ["staging-changed", "ci-red", "snapshot-changed"];
const RED = ["failure", "timed_out", "startup_failure"];
export async function readStop(env: Env, id: number | null, run: Run | null): Promise<string | null> {
  if (!id || run?.status !== "completed" || run.conclusion === "success") return null;
  if (run.conclusion === "cancelled") return "cancelled";
  try {
    const response = await githubGet(env, `${ACTIONS}/runs/${id}/jobs?per_page=50`);
    if (!response.ok) return "build";
    const { jobs } = await response.json<{ jobs: { steps?: { name: string; conclusion: string | null }[] }[] }>();
    const failed = jobs.flatMap((job) => job.steps ?? []).filter((step) => step.conclusion === "failure").map((step) => step.name);
    return STOPS.find((name) => failed.includes(name)) ?? "build";
  } catch {
    return "build";
  }
}

export const runIds = (settings: Settings) => ({ build: Number(settings.build_run) || null, job: parseJob(settings)?.runId ?? null });
export const parseJob = (settings: Settings): LiveJob | null => (settings.live_job ? JSON.parse(settings.live_job) as LiveJob : null);

export interface ReleaseState {
  cmsLive: boolean;
  paused: boolean;
  staging: BuildInfo | null;
  live: BuildInfo | null;
  contentBuild: "pending" | "failed" | "idle";
  job: LiveJob | null;
  jobPhase: "running" | "done" | "failed" | null;
}

// A red run stops counting once staging shows content taken after it started (a code deploy builds the content too).
const contentBuildOf = (settings: Settings, run: Run | null, staging: BuildInfo | null): ReleaseState["contentBuild"] => {
  if (settings.build_wanted && settings.build_wanted !== settings.build_sent) return "pending";
  if (!run) return "idle";
  if (run.status !== "completed") return "pending";
  return RED.includes(run.conclusion ?? "") && !(Date.parse(staging?.snapshotAt ?? "") > Date.parse(run.createdAt)) ? "failed" : "idle";
};

// done also when the live site runs the build the job sent although a step after the deploy failed.
const phaseOf = (job: LiveJob, run: Run | null, live: BuildInfo | null, now: number): "running" | "done" | "failed" => {
  if (run ? run.status !== "completed" : now - Date.parse(job.at) < JOB_UNKNOWN_MS) return "running";
  return run?.conclusion === "success" || (live?.commit === job.commit && live.snapshotId === job.snapshotId) ? "done" : "failed";
};

export function releaseState(settings: Settings, { staging, live, buildRun, jobRun }: { staging: BuildInfo | null; live: BuildInfo | null; buildRun: Run | null; jobRun: Run | null }, now = Date.now()): ReleaseState {
  const job = parseJob(settings);
  return {
    cmsLive: settings.cms_live === "1",
    paused: settings.publish_paused === "1",
    staging,
    live,
    contentBuild: contentBuildOf(settings, buildRun, staging),
    job,
    jobPhase: job && phaseOf(job, jobRun, live, now),
  };
}

// The build could not be sent, failed, or has been on its way for more than 10 minutes.
export const isStagingBehind = (settings: Settings, state: Pick<ReleaseState, "contentBuild">, run: Run | null, now = Date.now()) =>
  Boolean(settings[dispatchErrorKey("ci.yml")]) || state.contentBuild === "failed"
  || (run !== null && run.status !== "completed" && now - Date.parse(run.createdAt) > BEHIND_MS);

// The commit a release puts live: the caller never chooses it.
export const targetCommit = (scope: Scope, { staging, live }: Pick<ReleaseState, "staging" | "live">) => (scope === "all" ? staging : live)?.commit ?? null;

export type Block = "cms-not-live" | "paused" | "staging-unreadable" | "staging-changed" | "staging-behind" | "staging-failed" | "live-unreadable" | "already-released" | "needs-code" | "release-running";
// The first reason that blocks a release, in the order of cms-data R7. asked: the staging build the caller has confirmed.
export function releaseBlock(scope: Scope, state: ReleaseState, asked?: { commit: string; snapshotId: string }): Block | null {
  const { staging, live } = state;
  if (!state.cmsLive) return "cms-not-live";
  if (state.paused) return "paused";
  if (!staging?.commit || !staging.snapshotId) return "staging-unreadable";
  if (asked && (asked.snapshotId !== staging.snapshotId || (scope === "all" && asked.commit !== staging.commit))) return "staging-changed";
  if (state.contentBuild === "pending") return "staging-behind";
  if (state.contentBuild === "failed") return "staging-failed";
  // The owner can release without this read: the same build once more does no harm.
  if (!live && scope === "content") return "live-unreadable";
  if (live?.commit && live.commit === targetCommit(scope, state) && live.snapshotId === staging.snapshotId) return "already-released";
  if (scope === "content" && !(live?.commit && live.snapshotId && live.contract && live.contract === staging.contract)) return "needs-code";
  return state.jobPhase === "running" ? "release-running" : null;
}

// Takes the lock, writes the audit row (command = job.kind) and dispatches the workflow of a job on the live site. waitUntil: a tab
// closed during the press must not leave the lock without a run.
export async function startLiveJob(
  env: Env, ctx: Ctx, actor: { email: string }, settings: Settings, fields: Omit<LiveJob, "by" | "at" | "runId">,
  { file, inputs, id, detail }: { file: string; inputs: Record<string, string>; id: string; detail: string },
) {
  const job: LiveJob = { ...fields, by: actor.email.split("@")[0], at: new Date().toISOString(), runId: null };
  const value = JSON.stringify(job);
  const start = async () => {
    // Written only when live_job is still what was read: of two presses at once, one gets the lock.
    const [locked] = await env.DB.batch([
      env.DB.prepare("INSERT INTO settings (key, value) SELECT 'live_job', ? WHERE (SELECT value FROM settings WHERE key = 'live_job') IS ? ON CONFLICT (key) DO UPDATE SET value = excluded.value").bind(value, settings.live_job ?? null),
      auditStatement(env, actor, job.kind, null, id, "ok", { detail, guard: { sql: "EXISTS (SELECT 1 FROM settings WHERE key = 'live_job' AND value = ?)", args: [value] } }),
    ]);
    if (locked.meta.changes !== 1) throw new HttpError(409, { error: "release-running" });
    const sent = await dispatchWorkflow(env, file, inputs, { once: true });
    if (!sent) {
      await env.DB.prepare("DELETE FROM settings WHERE key = 'live_job' AND value = ?").bind(value).run();
      throw new HttpError(502, { error: "dispatch" });
    }
    await env.DB.prepare("UPDATE settings SET value = ? WHERE key = 'live_job' AND value = ?").bind(JSON.stringify({ ...job, runId: sent.runId }), value).run();
  };
  const started = start();
  ctx?.waitUntil(started.catch(() => {})); // the caller reports the error
  await started;
}
