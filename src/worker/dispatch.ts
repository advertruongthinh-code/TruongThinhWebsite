// Workflow dispatch of the admin Worker (CMS plan Q8, P3, P4).
import type { Env } from "./env.ts";
import type { Guard } from "./http.ts";
import type { SettingRow, VariantRow } from "./rows.ts";

export const VARIANT_LOT = 8;
export const ACTIONS = "https://api.github.com/repos/advertruongthinh-code/TruongThinhWebsite/actions";
export const WORKFLOWS = `${ACTIONS}/workflows`;
const RETRY_MS = [1000, 2000, 4000];
const wait = (ms: number) => ((globalThis as { scheduler?: Scheduler }).scheduler?.wait ? scheduler.wait(ms) : new Promise((resolve) => setTimeout(resolve, ms)));

// One settings key per workflow, so a variants dispatch never clears or hides a failed build dispatch.
export const dispatchErrorKey = (file: string) => `dispatch_error:${file}`;
const retriable = (status: string | number) => status === "network" || status === 429 || (status as number) >= 500;

export const githubGet = (env: Env, url: string) => {
  if (!env.GITHUB_ACTIONS_TOKEN) throw new Error("no token");
  return fetch(url, {
    headers: { Authorization: `Bearer ${env.GITHUB_ACTIONS_TOKEN}`, Accept: "application/vnd.github+json", "User-Agent": "tt-cms" },
    signal: AbortSignal.timeout(5000),
  });
};

// Four calls at most (retries after 1, 2, 4 s, only for 5xx, 429 and network errors). A sent dispatch clears that workflow's
// error and gives the run id (null when GitHub did not name the run); a failed one records the error and gives null.
// once: for a workflow that changes the live site. GitHub may have started a run although its answer was lost, so only a 429 is
// tried again, and no answer in 5 s or a gateway error (502, 504) counts as sent with an unknown run.
export async function dispatchWorkflow(env: Env, file: string, inputs: Record<string, string>, { once = false } = {}): Promise<{ runId: number | null } | null> {
  let status: string | number = "no-token";
  if (env.GITHUB_ACTIONS_TOKEN) {
    for (let attempt = 0; attempt <= RETRY_MS.length; attempt += 1) {
      if (attempt && !(once ? status === 429 : retriable(status))) break;
      if (attempt) await wait(RETRY_MS[attempt - 1]);
      const response = await fetch(`${WORKFLOWS}/${file}/dispatches`, {
        method: "POST",
        headers: { Authorization: `Bearer ${env.GITHUB_ACTIONS_TOKEN}`, Accept: "application/vnd.github+json", "User-Agent": "tt-cms" },
        body: JSON.stringify({ ref: "main", inputs, return_run_details: true }),
        signal: once ? AbortSignal.timeout(5000) : undefined, // a retried workflow must not start twice because GitHub is slow
      }).catch(() => null);
      if (response?.ok) {
        await env.DB.prepare("DELETE FROM settings WHERE key = ?").bind(dispatchErrorKey(file)).run();
        const run = await response.json<{ workflow_run_id?: unknown }>().catch(() => null);
        return { runId: Number.isSafeInteger(run?.workflow_run_id) ? run!.workflow_run_id as number : null };
      }
      if (once && (!response || response.status === 502 || response.status === 504)) return { runId: null };
      status = response ? response.status : "network";
    }
  }
  await env.DB.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)").bind(dispatchErrorKey(file), `${new Date().toISOString()} ${file} ${status}`).run();
  return null;
}

export async function dispatchVariants(env: Env, keys: string[]) {
  type Row = Pick<VariantRow, "key" | "media_id" | "crop"> & { source: string; path: string | null; kind: string };
  const { results } = await env.DB.prepare("SELECT v.key, v.media_id, v.crop, json_extract(r.data, '$.source') AS source, json_extract(r.data, '$.path') AS path, json_extract(r.data, '$.kind') AS kind FROM variants v JOIN records r ON r.type = 'media' AND r.id = v.media_id WHERE v.key IN (SELECT value FROM json_each(?))")
    .bind(JSON.stringify(keys)).all<Row>();
  const item = (row: Row) => ({ m: row.media_id, c: row.crop.split(",").map(Number), p: row.source === "repo" ? row.path : undefined });
  // A video is one dispatch of its own (the job needs up to 90 minutes), never part of an image lot.
  const videos = results.filter((row) => row.kind === "video").map((row) => [{ ...item(row), k: "video" }]);
  const items = results.filter((row) => row.kind !== "video").map(item);
  const lots: object[][] = [];
  for (let start = 0; start < items.length; start += VARIANT_LOT) lots.push(items.slice(start, start + VARIANT_LOT));
  lots.push(...videos);
  // In parallel: each failing lot may wait 7 s of retries, and waitUntil has a time limit.
  await Promise.all(lots.map((lot) => dispatchWorkflow(env, "cms-variants.yml", { items: JSON.stringify(lot) })));
}

// Content build (Q8): a command never calls GitHub; it sets build_wanted to the content_rev its batch raised, and Cron sends
// at most one ci.yml dispatch a minute (many quick saves give one build). where: a guard ({ sql, args }) for a batch statement.
export const wantBuildStatement = (env: Env, where: Guard = { sql: "1", args: [] }) => env.DB
  .prepare(`INSERT INTO settings (key, value) SELECT 'build_wanted', COALESCE((SELECT value FROM settings WHERE key = 'content_rev'), '0') WHERE ${where.sql} ON CONFLICT (key) DO UPDATE SET value = excluded.value`)
  .bind(...where.args);

// Dead Cron check (owner 2026-11-23: "nếu dùng cron thì phải có fallback, kiểm tra khi cron chết"): every Cron minute writes
// cron_at; when it is older than this, a published save and a build-status read send the wanted build themselves, the status
// page warns, and the nightly CI run turns red (scripts/cms/check-cron.mjs).
export const CRON_STALE_MS = 5 * 60_000;
export const cronStale = (cronAt: string | null | undefined, now = Date.now()) => !(now - Date.parse(cronAt as string) <= CRON_STALE_MS);

const STATE_SQL = "SELECT key, value FROM settings WHERE key IN ('publish_paused', 'build_wanted', 'build_sent', ?)";
// settings by key; a key without a row is absent.
type State = Partial<Record<string, string>>;
// heartbeat: also store the time as cron_at, in the same batch as the read (one D1 call a minute).
async function buildState(env: Env, heartbeat?: boolean): Promise<State> {
  const read = env.DB.prepare(STATE_SQL).bind(dispatchErrorKey("ci.yml"));
  const results = heartbeat
    ? (await env.DB.batch<SettingRow>([env.DB.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('cron_at', ?)").bind(new Date().toISOString()), read]))[1].results
    : (await read.all<SettingRow>()).results;
  return Object.fromEntries(results.map((row) => [row.key, row.value]));
}

// Paused publishing never calls GitHub and returns "paused"; after unpausing, Cron sends the wanted build. A sent dispatch
// records build_sent, so a "Dựng lại" by hand also covers the wanted build, and build_run, whose state release.ts reads.
export async function dispatchBuild(env: Env, state?: State) {
  const { publish_paused: paused, build_wanted: wanted } = state ?? await buildState(env);
  if (paused === "1") return "paused";
  const sent = await dispatchWorkflow(env, "ci.yml", { content: "true" });
  if (sent) {
    await env.DB.prepare(`INSERT OR REPLACE INTO settings (key, value) VALUES ('build_run', ?)${wanted ? ", ('build_sent', ?)" : ""}`)
      .bind(String(sent.runId ?? ""), ...(wanted ? [wanted] : [])).run();
  }
  return sent;
}

// Cron every minute (cron: true writes the heartbeat; send: false on daily job minutes, which keep the subrequest budget),
// and the dead-Cron fallback: dispatch when a build is wanted and not yet sent; after a failed ci.yml dispatch, retry only
// at minutes divisible by 5 (also for a failed "Dựng lại").
export async function flushBuild(env: Env, now: Date, { cron = false, send = true } = {}) {
  const state = await buildState(env, cron);
  if (!send) return;
  const failed = state[dispatchErrorKey("ci.yml")];
  if (failed ? now.getUTCMinutes() % 5 !== 0 : !state.build_wanted || state.build_wanted === state.build_sent) return;
  await dispatchBuild(env, state);
}
