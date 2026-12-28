// The release commands (docs/designs/cms/cms-data.md R7, cms-editor-ops R1, R2): release, release-changes and the release part of
// build-status, with fake site Workers and a fake GitHub.
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { changesSince } from "../../src/worker/changes.ts";
import { COMMANDS } from "../../src/worker/router.ts";
import { createR2 } from "./r2-fake.mjs";
import { seededEnv } from "./worker-env.mjs";

const realFetch = globalThis.fetch;
globalThis.scheduler = { wait: async () => {} };
afterEach(() => { globalThis.fetch = realFetch; });

const [NEW_CODE, OLD_CODE, OTHER_CODE] = ["a", "b", "c"].map((letter) => letter.repeat(40));
const [NEW_CONTENT, OLD_CONTENT, OTHER_CONTENT] = ["1", "2", "3"].map((digit) => digit.repeat(64));
const [RULES, NEW_RULES] = ["e", "f"].map((letter) => letter.repeat(64));
const STAGING = { commit: NEW_CODE, snapshotId: NEW_CONTENT, snapshotAt: "2026-12-20T10:00:00.000Z", contract: RULES, version: "0.02+1937" };
const LIVE = { commit: OLD_CODE, snapshotId: OLD_CONTENT, snapshotAt: "2026-12-10T10:00:00.000Z", contract: RULES, version: "0.01+1930" };
const content = { scope: "content", commit: NEW_CODE, snapshotId: NEW_CONTENT };
const all = { ...content, scope: "all" };
const ago = (minutes) => new Date(Date.now() - minutes * 60_000).toISOString();

// runs: run id -> { status, conclusion, created_at } or null (GitHub does not answer); dispatch: the answer of a workflow_dispatch.
function setup({ staging = STAGING, live = LIVE, runs = {}, steps = {}, settings = {}, dispatch } = {}) {
  const t = seededEnv({ email: "nam@example.com" });
  t.env.MEDIA_PUBLIC = createR2();
  t.env.MEDIA_ORIGINALS = createR2();
  t.env.GITHUB_ACTIONS_TOKEN = "token";
  const site = (info) => ({ fetch: async (url) => { assert.equal(new URL(url).pathname, "/build-info.json"); return info ? Response.json(info) : new Response("no", { status: 500 }); } });
  t.env.SITE_STAGING = site(staging);
  t.env.SITE_LIVE = site(live);
  t.put = (key, value) => t.DB.sqlite.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)").run(key, typeof value === "string" ? value : JSON.stringify(value));
  t.setting = (key) => t.one("SELECT value FROM settings WHERE key = ?", key)?.value;
  for (const [key, value] of Object.entries({ cms_live: "1", cron_at: new Date().toISOString(), ...settings })) t.put(key, value);
  t.sent = [];
  t.runs = runs;
  globalThis.fetch = async (url, init = {}) => {
    if (init.method === "POST") {
      t.sent.push({ file: /workflows\/([^/]+)\/dispatches$/.exec(url)[1], ...JSON.parse(init.body) });
      return dispatch ? dispatch() : Response.json({ workflow_run_id: 900 + t.sent.length });
    }
    const [, id, jobs] = /\/actions\/runs\/(\d+)(\/jobs)?/.exec(url) ?? [];
    if (!id) return Response.json({ workflow_runs: [] });
    if (jobs) return Response.json({ jobs: [{ steps: [{ name: "inputs", conclusion: "success" }, { name: steps[id] ?? "Run pnpm", conclusion: "failure" }] }, {}] });
    return t.runs[id] ? Response.json({ html_url: `https://github/${id}`, created_at: ago(1), conclusion: null, ...t.runs[id] }) : new Response("no", { status: 404 });
  };
  // The local login of route() is always the owner, so a staff call goes to the command itself.
  t.staff = (body) => COMMANDS.release.run(new Request("http://127.0.0.1/", { method: "POST", body: JSON.stringify(body) }), t.env, undefined, { email: "nam@example.com", role: "staff" })
    .then((response) => response.status, (error) => `${error.status} ${error.body.error}`);
  t.job = (fields = {}) => t.put("live_job", { kind: "release", scope: "all", commit: NEW_CODE, snapshotId: NEW_CONTENT, versionId: null, by: "an", at: ago(2), runId: 5, ...fields });
  t.refused = async (body, status, error) => {
    assert.deepEqual(await t.call("release", body), { status, body: { error } });
    assert.equal(t.sent.length, 0, "nothing is dispatched");
    assert.equal(t.audits().at(-1), `release ${status} ${error}`);
  };
  return t;
}
const [green, red, busy] = [{ status: "completed", conclusion: "success" }, { status: "completed", conclusion: "failure" }, { status: "in_progress" }];

test("staff release the content of staging on the code of the live site", async () => {
  assert.equal(COMMANDS.release.owner, undefined, "the router lets staff through");
  const t = setup();
  assert.equal(await t.staff(content), 202);
  assert.deepEqual(t.sent, [{ file: "release.yml", ref: "main", inputs: { commit: OLD_CODE, snapshot_id: NEW_CONTENT }, return_run_details: true }]);
  const { at, ...job } = JSON.parse(t.setting("live_job"));
  assert.deepEqual(job, { kind: "release", scope: "content", commit: OLD_CODE, snapshotId: NEW_CONTENT, versionId: null, by: "nam", runId: 901 });
  assert.ok(Date.now() - Date.parse(at) < 60_000);
  assert.deepEqual(t.one("SELECT email, command, id, result, detail FROM audit_log"), { email: "nam@example.com", command: "release", id: "content", result: "ok", detail: `${OLD_CODE} ${NEW_CONTENT}` });
});

test("the owner releases content and code; staff cannot", async () => {
  const t = setup();
  assert.equal((await t.call("release", all)).status, 202);
  assert.deepEqual(t.sent[0].inputs, { commit: NEW_CODE, snapshot_id: NEW_CONTENT });
  const staff = setup();
  assert.equal(await staff.staff(all), "403 role");
  assert.deepEqual([staff.sent, staff.setting("live_job")], [[], undefined]);
});

test("a malformed body is 400 shape", async () => {
  const t = setup();
  for (const bad of [{}, { ...content, scope: "code" }, { ...content, commit: "main" }, { ...content, commit: `${NEW_CODE}\n` }, { ...content, commit: [NEW_CODE] }, { ...content, snapshotId: "x" }]) await t.refused(bad, 400, "shape");
});

// Every row also has the reasons of the rows below it, so the order is part of the test.
test("the first reason in the order of the spec stops the release", async () => {
  const later = { settings: { publish_paused: "1", build_wanted: "2", build_sent: "1" }, staging: { ...STAGING, contract: NEW_RULES }, live: { ...LIVE, contract: RULES } };
  const asked = { ...content, snapshotId: OTHER_CONTENT };
  const rows = [
    ["cms-not-live", { ...later, settings: { ...later.settings, cms_live: "0" } }, asked],
    ["paused", later, asked],
    ["staging-unreadable", { ...later, settings: { build_wanted: "2" }, staging: null }, asked],
    ["staging-changed", { ...later, settings: { build_wanted: "2" } }, asked],
    ["staging-behind", { ...later, settings: { build_wanted: "2", build_sent: "1", build_run: "7" }, runs: { 7: red } }, content],
    ["staging-failed", { live: null, settings: { build_run: "7" }, staging: { ...STAGING, snapshotAt: "2026-01-01T00:00:00.000Z" }, runs: { 7: red } }, content],
    ["live-unreadable", { live: null }, content],
    ["already-released", { live: { ...LIVE, snapshotId: NEW_CONTENT, contract: NEW_RULES } }, content],
    ["needs-code", { staging: later.staging, settings: { live_job: { at: ago(1), runId: null } } }, content],
    ["release-running", { settings: { live_job: { at: ago(1), runId: null } } }, content],
  ];
  for (const [error, options, body] of rows) await setup(options).refused(body, error.endsWith("unreadable") ? 503 : 409, error);
});

test("needs-code: only content, when the live site has another contract or was never built from the CMS", async () => {
  for (const live of [{ ...LIVE, contract: NEW_RULES }, { ...LIVE, contract: undefined }, { ...LIVE, snapshotId: null }, { ...LIVE, commit: null }]) {
    await setup({ live }).refused(content, 409, "needs-code");
    assert.equal((await setup({ live }).call("release", all)).status, 202);
  }
  await setup({ live: { ...LIVE, contract: undefined }, staging: { ...STAGING, contract: undefined } }).refused(content, 409, "needs-code");
});

test("code on staging that changed in the meantime stops only a release of the code", async () => {
  await setup().refused({ ...all, commit: OTHER_CODE }, 409, "staging-changed");
  assert.equal((await setup().call("release", { ...content, commit: OTHER_CODE })).status, 202);
});

test("content already live: staff have nothing to release, the owner can still release the code", async () => {
  const live = { ...LIVE, snapshotId: NEW_CONTENT };
  await setup({ live }).refused(content, 409, "already-released");
  assert.equal((await setup({ live }).call("release", all)).status, 202);
  await setup({ live: STAGING }).refused(all, 409, "already-released");
  assert.equal((await setup({ live: null }).call("release", all)).status, 202, "the owner does not need the live site to answer");
});

test("release-running: until the run ends, 30 minutes when the run is unknown, for a rollback too", async () => {
  const status = async (job, runs = {}) => { const t = setup({ runs }); t.job(job); return (await t.call("release", content)).status; };
  assert.equal(await status({ at: ago(300) }, { 5: busy }), 409, "waiting for a runner for hours");
  assert.equal(await status({ kind: "rollback" }, { 5: busy }), 409);
  assert.equal(await status({}, { 5: red }), 202);
  assert.equal(await status({}, { 5: green }), 202);
  assert.equal(await status({ at: ago(29) }), 409, "GitHub does not answer");
  assert.equal(await status({ at: ago(31) }), 202);
  assert.equal(await status({ at: ago(29), runId: null }), 409);
});

test("two presses at once: one 202, one 409, one dispatch, one ok in the log", async () => {
  for (const earlier of [false, true]) {
    const t = setup({ runs: { 5: green } });
    if (earlier) t.job();
    const replies = await Promise.all([t.call("release", content), t.call("release", all)]);
    assert.deepEqual(replies.map(({ status }) => status).sort(), [202, 409]);
    assert.deepEqual(replies.find(({ status }) => status === 409).body, { error: "release-running" });
    assert.equal(t.sent.length, 1);
    assert.deepEqual(t.audits().sort(), ["release 409 release-running", "release ok"]);
  }
});

test("a failed dispatch is 502 and gives the lock back; an answer without a run id keeps the job", async () => {
  const t = setup({ dispatch: () => new Response("", { status: 500 }) });
  assert.deepEqual(await t.call("release", content), { status: 502, body: { error: "dispatch" } });
  assert.equal(t.setting("live_job"), undefined);
  const old = setup({ dispatch: () => new Response(null, { status: 204 }) });
  assert.equal((await old.call("release", content)).status, 202);
  assert.equal(JSON.parse(old.setting("live_job")).runId, null);
});

test("GitHub errors are not sent again, except 429; a lost answer keeps the lock for the 30 minutes", async () => {
  const tries = async (...answers) => {
    const t = setup({ dispatch: () => { const answer = answers.shift(); if (!answer) throw new TypeError("network"); return answer === 200 ? Response.json({ workflow_run_id: 5 }) : new Response("", { status: answer }); } });
    const { status } = await t.call("release", content);
    return [status, t.sent.length, t.setting("live_job") && JSON.parse(t.setting("live_job")).runId];
  };
  assert.deepEqual(await tries(500), [502, 1, undefined]);
  for (const gateway of [502, 504]) assert.deepEqual(await tries(gateway), [202, 1, null], "GitHub may have started a run");
  assert.deepEqual(await tries(429, 200), [202, 2, 5]);
  assert.deepEqual(await tries(0), [202, 1, null]);
});

test("a closed tab does not stop the dispatch: the work is handed to waitUntil", async () => {
  const t = setup();
  await t.call("release", content);
  assert.equal(t.waits.length, 1);
});

test("build-status: what runs, what blocks each kind, the newest release markers", async () => {
  const t = setup({ staging: { ...STAGING, contract: NEW_RULES } });
  for (let n = 1; n <= 12; n += 1) await t.env.MEDIA_PUBLIC.put(`releases/${String(n).padStart(13, "0")}-1.json`, JSON.stringify({ versionId: `v${n}` }));
  const { body } = await t.call("build-status");
  assert.equal(body.cmsLive, true);
  assert.deepEqual([body.staging, body.live], [{ ...STAGING, contract: NEW_RULES }, LIVE]);
  assert.deepEqual(body.releaseBlock, { content: "needs-code", all: null });
  assert.deepEqual(body.releases.map(({ versionId }) => versionId), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => `v${n}`));
  assert.deepEqual([body.deployments, body.liveJob], [[], null]);
  assert.deepEqual((await setup({ live: null }).call("build-status")).body.releaseBlock, { content: "live-unreadable", all: null });
  assert.deepEqual((await setup({ staging: null }).call("build-status")).body.releaseBlock, { content: "staging-unreadable", all: "staging-unreadable" });
});

test("build-status: a build-info.json with other shapes gives null fields, not foreign text", async () => {
  const { body } = await setup({ live: { commit: "main", snapshotId: 1, snapshotAt: "today", contract: "<b>", version: "0.1<b>" } }).call("build-status");
  assert.deepEqual(body.live, { commit: null, snapshotId: null, snapshotAt: null, contract: null, version: null });
});

test("build-status liveJob: phase and reason", async () => {
  const jobOf = async (run, { step, live, ...fields } = {}) => {
    const t = setup({ runs: { 5: run }, steps: { 5: step }, ...(live ? { live } : {}) });
    t.job(fields);
    const { phase, reason, url, kind, by } = (await t.call("build-status")).body.liveJob;
    assert.deepEqual([kind, by, url], ["release", "an", run ? "https://github/5" : null]);
    return [phase, reason];
  };
  assert.deepEqual(await jobOf(busy), ["running", null]);
  assert.deepEqual(await jobOf(green), ["done", null]);
  for (const step of ["staging-changed", "ci-red", "snapshot-changed"]) assert.deepEqual(await jobOf(red, { step }), ["failed", step]);
  assert.deepEqual(await jobOf(red), ["failed", "build"]);
  assert.deepEqual(await jobOf({ status: "completed", conclusion: "cancelled" }), ["failed", "cancelled"]);
  assert.deepEqual(await jobOf(red, { live: STAGING }), ["done", null], "deployed, a later step failed");
  assert.deepEqual(await jobOf(null), ["running", null]);
  assert.deepEqual(await jobOf(null, { at: ago(31) }), ["failed", "unknown"]);
});

test("stagingBehind: the build could not be sent, failed, or is late", async () => {
  const behind = async (settings, run, staging) => (await setup({ settings, runs: { 7: run }, ...(staging ? { staging } : {}) }).call("build-status")).body.stagingBehind;
  const old = { ...STAGING, snapshotAt: "2026-01-01T00:00:00.000Z" };
  assert.equal(await behind({}), false);
  assert.equal(await behind({ "dispatch_error:ci.yml": "x ci.yml 500" }), true);
  assert.equal(await behind({ build_run: "7" }, { ...busy, created_at: ago(9) }), false);
  assert.equal(await behind({ build_run: "7" }, { ...busy, created_at: ago(11) }), true);
  assert.equal(await behind({ build_run: "7" }, green), false, "a save that changed nothing leaves no marker and is not late");
  assert.equal(await behind({ build_run: "7" }, red, old), true);
  assert.equal(await behind({ build_run: "7" }, red, { ...STAGING, snapshotAt: new Date().toISOString() }), false, "a later deploy brought the content");
  assert.equal(await behind({ build_run: "7" }, { status: "completed", conclusion: "cancelled" }), false);
});

test("a content build stores its run id with build_sent", async () => {
  const t = setup({ settings: { build_wanted: "8", build_sent: "7", build_run: "3" } });
  assert.equal((await t.call("rebuild", {})).status, 202);
  assert.deepEqual([t.setting("build_sent"), t.setting("build_run")], ["8", "901"]);
  const old = setup({ settings: { build_run: "3" }, dispatch: () => new Response(null, { status: 204 }) });
  await old.call("rebuild", {});
  assert.equal(old.setting("build_run"), "", "the run before it no longer counts");
});

// Audit rows by hand: [day of December, command, type, id].
function log(t, rows) {
  const insert = t.DB.sqlite.prepare("INSERT INTO audit_log (at, email, command, type, id, result) VALUES (?, ?, ?, ?, ?, ?)");
  for (const [day, command, type, id, result = "ok"] of rows) insert.run(`2026-12-${day}T09:00:00.000Z`, `u${day}@example.com`, command, type, id, result);
}

test("release-changes: one item per record, labelled by its first and last command", async () => {
  const t = setup();
  const news = t.all("SELECT id, name FROM records WHERE type = 'news' AND status = 'published' ORDER BY id");
  const [edited, added, trashed, comeAndGone, draft, waiting] = news.map(({ id }) => id);
  const update = (id, set) => t.DB.sqlite.exec(`UPDATE records SET ${set} WHERE type = 'news' AND id = '${id}'`);
  update(trashed, "status = 'trashed'");
  update(comeAndGone, "status = 'trashed'");
  update(draft, "status = 'draft'");
  update(waiting, "pending = 1");
  const media = t.one("SELECT id FROM records WHERE type = 'media' LIMIT 1").id;
  log(t, [
    ["09", "save", "news", news.at(-1).id], ["10", "save", "news", news.at(-1).id], ["21", "save", "news", news.at(-1).id],
    ["11", "save", "news", edited], ["12", "save", "news", edited], ["12", "save", "news", news.at(-2).id, "409 version"],
    ["12", "create", "news", added], ["13", "save", "news", added],
    ["13", "save", "news", trashed], ["14", "trash", "news", trashed],
    ["11", "create", "news", comeAndGone], ["15", "trash", "news", comeAndGone],
    ["15", "save", "news", draft], ["16", "save", "news", waiting], ["17", "purge", "news", "gone"],
    ["18", "upload-media", "media", media], ["19", "update-media", "media", media], ["19", "reorder", "client-logo", null],
  ]);
  const { status, body } = await t.call("release-changes");
  assert.equal(status, 200);
  assert.deepEqual([body.since, body.until, body.truncated, body.codeChanged], [LIVE.snapshotAt, STAGING.snapshotAt, false, true]);
  assert.deepEqual(body.items.map(({ id, kind, pending, by }) => [id, kind, pending, by]), [
    [media, "edit", false, "u19"], ["gone", "delete", false, "u17"], [waiting, "edit", true, "u16"],
    [trashed, "delete", false, "u14"], [added, "new", false, "u13"], [edited, "edit", false, "u12"],
  ], "the saves before the live snapshot, after the staging snapshot and the refused one are not in it");
  assert.deepEqual(body.items.at(-1), { type: "news", id: edited, name: news[0].name, kind: "edit", pending: false, by: "u12", at: "2026-12-12T09:00:00.000Z" });
  assert.equal(body.items.find(({ id }) => id === "gone").name, null);
});

test("release-changes: first release from the CMS, unreadable sites, more than 1000 changes", async () => {
  const first = await setup({ live: { ...LIVE, snapshotId: null, snapshotAt: null, commit: NEW_CODE } }).call("release-changes");
  assert.deepEqual(first.body, { since: null, until: STAGING.snapshotAt, items: [], truncated: false, codeChanged: false });
  assert.deepEqual(await setup({ staging: null }).call("release-changes"), { status: 503, body: { error: "staging-unreadable" } });
  assert.deepEqual(await setup({ live: null }).call("release-changes"), { status: 503, body: { error: "live-unreadable" } });
  const t = setup();
  log(t, Array.from({ length: 1001 }, (_, n) => ["12", "purge", "news", `n${n}`]));
  const { items, truncated } = await changesSince(t.env, LIVE.snapshotAt, STAGING.snapshotAt);
  assert.deepEqual([items.length, items[0].id, truncated], [1000, "n1000", true]);
});
