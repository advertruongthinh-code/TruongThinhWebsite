// Rollback and resume (CMS plan P6 item 6): owner only, 10 latest markers of staging or the live site, pause, dispatch of rollback.yml.
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { seedSql } from "../../scripts/cms/seed.mjs";
import { COMMANDS, route } from "../../src/worker/router.ts";
import { createD1, MIGRATIONS } from "./d1-fake.mjs";
import { createR2 } from "./r2-fake.mjs";

const SCHEMA = MIGRATIONS;
const SEED = await seedSql({ now: "2026-11-22T00:00:00.000Z" });
const ORIGIN = "http://127.0.0.1:8787";
const realFetch = globalThis.fetch;
globalThis.scheduler = { wait: async () => {} };
afterEach(() => { globalThis.fetch = realFetch; });

const version = (n) => `${String(n).padStart(8, "0")}-aaaa-4bbb-8ccc-${String(n).padStart(12, "0")}`;

async function setup({ status = 204, markers = 12 } = {}) {
  const DB = createD1(SCHEMA);
  DB.sqlite.exec(SEED);
  DB.sqlite.prepare("INSERT INTO accounts VALUES ('a@example.com', 'owner', 'active', 'x', 'x', 'x', 'x')").run();
  const env = {
    DB,
    MEDIA_PUBLIC: createR2(),
    MEDIA_ORIGINALS: createR2(),
    GITHUB_ACTIONS_TOKEN: "token",
    CMS_LOCAL_ADMIN_EMAIL: "a@example.com",
    ADMIN_WRITE_LIMIT: { limit: async () => ({ success: true }) },
    ADMIN_UPLOAD_LIMIT: { limit: async () => ({ success: true }) },
    ASSETS: { fetch: async () => new Response("asset") },
  };
  // Marker n=1 is the newest (smallest key); n grows into the past.
  for (let n = 1; n <= markers; n += 1) {
    const at = new Date(Date.UTC(2026, 10, 23, 12) - n * 60000);
    await env.MEDIA_PUBLIC.put(`deploys/${9999999999999 - at.getTime()}-${n}.json`, JSON.stringify({ versionId: version(n), commit: "c".repeat(40), snapshotId: null, at: at.toISOString() }));
  }
  const calls = [];
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url: String(url), method: init.method ?? "GET", body: init.body });
    if (init.method === "POST") return new Response(null, { status });
    return new Response(JSON.stringify({ workflow_runs: [{ id: 7, status: "completed", conclusion: "cancelled", created_at: "2026-11-23T12:00:00Z", html_url: "https://x/7", extra: 1 }, { id: 8, display_title: "Rollback production" }] }), { status: 200 });
  };
  const waits = [];
  const ctx = { waitUntil: (promise) => waits.push(promise) };
  const call = async (command, body) => {
    const init = body === undefined ? {} : { method: "POST", headers: { "Content-Type": "application/json", Origin: ORIGIN }, body: JSON.stringify(body) };
    const response = await route(new Request(`${ORIGIN}/api/admin/${command}`, init), env, ctx);
    await Promise.all(waits);
    return { status: response.status, body: await response.json() };
  };
  const setting = (key) => DB.sqlite.prepare("SELECT value FROM settings WHERE key = ?").get(key)?.value;
  const audits = () => DB.sqlite.prepare("SELECT command, id, result FROM audit_log ORDER BY seq").all().map((row) => `${row.command} ${row.id} ${row.result}`);
  return { env, calls, call, setting, audits };
}

// route() refuses staff with 403 and an audit row "403 role" for owner commands (tests/worker/auth.test.mjs); local login is always owner.
test("rollback and resume-publish are owner-only commands", () => {
  assert.equal(COMMANDS.rollback.owner, true);
  assert.equal(COMMANDS["resume-publish"].owner, true);
});

test("an id outside the 10 latest markers, the newest marker or a malformed id is 400 and nothing is paused", async () => {
  const t = await setup();
  assert.deepEqual(await t.call("rollback", { versionId: version(11) }), { status: 400, body: { error: "version" } });
  assert.deepEqual(await t.call("rollback", { versionId: version(1) }), { status: 400, body: { error: "version" } });
  assert.deepEqual(await t.call("rollback", { versionId: "not-a-uuid" }), { status: 400, body: { error: "shape" } });
  assert.equal(t.setting("publish_paused"), undefined);
  assert.equal(t.calls.length, 0);
});

test("a rollback pauses publishing, snapshot answers 423 and GitHub gets rollback.yml with the version id", async () => {
  const t = await setup();
  assert.deepEqual(await t.call("rollback", { versionId: version(10) }), { status: 202, body: { paused: true } });
  assert.equal(t.setting("publish_paused"), "1");
  assert.equal(t.calls.length, 1);
  assert.match(t.calls[0].url, /\/workflows\/rollback\.yml\/dispatches$/);
  assert.equal(t.calls[0].body, `{"ref":"main","inputs":{"version_id":"${version(10)}","target":"staging"},"return_run_details":true}`);
  await assert.rejects(COMMANDS.snapshot.run(new Request(`${ORIGIN}/api/admin/snapshot`), t.env, {}, { service: true }, new URL(`${ORIGIN}/api/admin/snapshot`)), (error) => error.status === 423);
  assert.deepEqual(t.audits(), [`rollback ${version(10)} ok`]);
});

test("a failed dispatch is 502 and publishing stays paused", async () => {
  const t = await setup({ status: 500 });
  assert.deepEqual(await t.call("rollback", { versionId: version(3) }), { status: 502, body: { error: "dispatch" } });
  assert.equal(t.setting("publish_paused"), "1");
});

test("resume-publish clears the pause and dispatches a content build", async () => {
  const t = await setup();
  await t.call("rollback", { versionId: version(2) });
  t.calls.length = 0;
  assert.deepEqual(await t.call("resume-publish", {}), { status: 200, body: { paused: false } });
  assert.equal(t.setting("publish_paused"), "0");
  assert.equal(t.calls.length, 1);
  assert.equal(t.calls[0].body, '{"ref":"main","inputs":{"content":"true"},"return_run_details":true}');
});

test("build-status lists the latest staging rollback runs with five fields, or null when GitHub fails", async () => {
  const t = await setup();
  const { body } = await t.call("build-status");
  assert.deepEqual(body.rollbackRuns, [{ id: 7, status: "completed", conclusion: "cancelled", created_at: "2026-11-23T12:00:00Z", html_url: "https://x/7" }]);
  assert.ok(t.calls.some((c) => c.url.endsWith("/rollback.yml/runs?per_page=10")));
  globalThis.fetch = async () => new Response("no", { status: 500 });
  assert.equal((await t.call("build-status")).body.rollbackRuns, null);
});

const CODE = "d".repeat(40);
const CONTENT = "1".repeat(64);
// Release markers: 1 is the newest; the live site runs marker 1 unless `live` says otherwise.
async function liveSetup({ live = { commit: CODE, snapshotId: CONTENT }, ...options } = {}) {
  const t = await setup(options);
  const at = Date.UTC(2026, 10, 23, 12);
  const content = (n) => `${CONTENT.slice(String(n).length)}${n}`;
  for (let n = 1; n <= 12; n += 1) await t.env.MEDIA_PUBLIC.put(`releases/${9999999999999 - at + n * 60000}-${n}.json`, JSON.stringify({ versionId: version(100 + n), commit: CODE, snapshotId: n === 9 ? null : content(n) }));
  t.env.SITE_LIVE = { fetch: async () => (live ? Response.json(live) : new Response("", { status: 500 })) };
  t.to = (n) => t.call("rollback", { versionId: version(100 + n), target: "production" });
  t.content = content;
  return t;
}

test("the live site goes back to one of its 10 latest releases and nothing is paused", async () => {
  const t = await liveSetup();
  assert.deepEqual(await t.to(2), { status: 202, body: {} });
  assert.deepEqual(t.calls.filter(({ method }) => method === "POST").map(({ url, body }) => [url.split("/workflows/")[1], JSON.parse(body).inputs]), [["rollback.yml/dispatches", { version_id: version(102), target: "production" }]]);
  assert.equal(t.setting("publish_paused"), undefined);
  const { at, ...job } = JSON.parse(t.setting("live_job"));
  assert.ok(Math.abs(Date.now() - Date.parse(at)) < 60_000, "the lock carries the time of the press");
  assert.deepEqual(job, { kind: "rollback", scope: null, commit: CODE, snapshotId: t.content(2), versionId: version(102), by: "a", runId: null });
  assert.deepEqual(t.audits(), [`rollback ${version(102)} ok`]);
  assert.deepEqual(await t.to(3), { status: 409, body: { error: "release-running" } }, "one job on the live site at a time");
});

test("the live site: not the running release, not a staging version, not one past the 10 latest", async () => {
  const t = await liveSetup();
  for (const id of [version(101), version(2), version(111)]) assert.deepEqual(await t.call("rollback", { versionId: id, target: "production" }), { status: 400, body: { error: "version" } });
  assert.deepEqual(await t.call("rollback", { versionId: version(102), target: "live" }), { status: 400, body: { error: "shape" } });
  assert.deepEqual(await t.call("rollback", { versionId: version(102) }), { status: 400, body: { error: "version" } }, "without target it is staging");
  assert.equal(t.calls.filter(({ method }) => method === "POST").length, 0);
  // After a rollback the newest marker is not what runs, so it can be chosen again.
  const back = await liveSetup({ live: { commit: CODE, snapshotId: t.content(2) } });
  assert.equal((await back.to(2)).status, 400);
  assert.equal((await back.to(1)).status, 202);
});

test("the live site: 409 while a release runs, from the CMS or started by hand; 202 once it is over or GitHub is silent", async () => {
  const status = async ({ job, run, latest }) => {
    const t = await liveSetup();
    if (job) t.env.DB.sqlite.prepare("INSERT INTO settings VALUES ('live_job', ?)").run(JSON.stringify({ kind: "release", scope: "all", commit: CODE, snapshotId: t.content(1), versionId: null, by: "a", at: new Date().toISOString(), runId: 5 }));
    const dispatch = globalThis.fetch;
    globalThis.fetch = async (url, init = {}) => {
      if (init.method === "POST") return dispatch(url, init);
      if (String(url).endsWith("/actions/runs/5")) return Response.json({ status: run, conclusion: null, created_at: "2026-11-23T12:00:00Z", html_url: "https://x/5" });
      assert.ok(String(url).endsWith("/workflows/release.yml/runs?per_page=1"));
      return latest ? Response.json({ workflow_runs: [{ status: latest }] }) : new Response("no", { status: 500 });
    };
    return (await t.to(2)).status;
  };
  assert.equal(await status({ job: true, run: "in_progress", latest: "completed" }), 409);
  assert.equal(await status({ job: true, run: "completed", latest: "completed" }), 202, "a bad release that is over can be rolled back at once");
  assert.equal(await status({ latest: "queued" }), 409);
  assert.equal(await status({ latest: "completed" }), 202);
  assert.equal(await status({}), 202);
});

test("a rollback works while the live site does not answer, and to a release built from the repo", async () => {
  const t = await liveSetup({ live: null });
  assert.equal((await t.to(9)).status, 202);
  assert.equal(JSON.parse(t.setting("live_job")).snapshotId, null);
});

test("a failed dispatch of a live rollback is 502 and gives the lock back", async () => {
  const t = await liveSetup({ status: 500 });
  assert.deepEqual(await t.to(2), { status: 502, body: { error: "dispatch" } });
  assert.equal(t.setting("live_job"), undefined);
});
