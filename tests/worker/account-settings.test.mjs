// One editing place, settings, layouts and server drafts (docs/designs/cms/cms-account.md R3 to R5), on the seeded fake D1 with the dev login.
import assert from "node:assert/strict";
import test from "node:test";
import { route } from "../../src/worker/router.mjs";
import { seededEnv } from "./worker-env.mjs";

const ORIGIN = "http://127.0.0.1:8787";
const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";

function setup(options) {
  const base = seededEnv(options);
  // call(command, { body, query, client, raw }) with the X-CMS-Client header; body undefined means GET.
  const call = async (command, { body, query = "", client, raw } = {}) => {
    const headers = { ...(client ? { "X-CMS-Client": client } : {}) };
    const init = body === undefined && raw === undefined ? { headers }
      : { method: "POST", headers: { ...headers, "Content-Type": "application/json", Origin: ORIGIN }, body: raw ?? JSON.stringify(body) };
    const response = await route(new Request(`${ORIGIN}/api/admin/${command}${query}`, init), base.env, { waitUntil() {} });
    return { status: response.status, body: await response.json() };
  };
  const news = base.one("SELECT id, version FROM records WHERE type = 'news' AND status = 'published' ORDER BY position LIMIT 1");
  const putQuery = (rev, { id = news.id, type = "news", changes = 2 } = {}) => `?type=${type}&id=${id}&rev=${rev}&baseVersion=${news.version}&changes=${changes}`;
  return { ...base, call, news, putQuery };
}

test("a write without the header passes while no place holds the account (old admin and temp pages)", async () => {
  const { call, putQuery } = setup();
  assert.equal((await call("draft-put", { raw: "{}", query: putQuery(0) })).status, 200);
});

test("a malformed header is 400 client, and claim and presence need the header", async () => {
  const { call, audits } = setup();
  assert.deepEqual(await call("prefs-set", { body: { theme: "dark" }, client: "not-a-uuid" }), { status: 400, body: { error: "client" } });
  assert.deepEqual(await call("claim", { body: {} }), { status: 400, body: { error: "client" } });
  assert.deepEqual(await call("presence", { body: {} }), { status: 400, body: { error: "client" } });
  assert.deepEqual(audits(), ["prefs-set 400 client", "claim 400 client", "presence 400 client"]);
});

test("another live place gets 409 moved with an audit row; claim and presence still run", async () => {
  const { call, audits } = setup();
  assert.deepEqual((await call("claim", { body: {}, client: A })).body.active, { mine: true, free: false, at: (await call("whoami", { client: A })).body.active.at });
  assert.deepEqual(await call("prefs-set", { body: { theme: "dark" }, client: B }), { status: 409, body: { error: "moved" } });
  assert.equal((await call("prefs-set", { body: { theme: "dark" }, client: A })).status, 200);
  // Without the header the transition rule still lets the old admin through.
  assert.equal((await call("prefs-set", { body: { theme: "light" } })).status, 200);
  assert.deepEqual((await call("presence", { body: { later: ["x"] }, client: B })).body.active.mine, false);
  assert.deepEqual(audits(), ["prefs-set 409 moved"]);
  // claim from B takes the place from live A, so it has an audit row; A is now the one moved.
  assert.equal((await call("claim", { body: {}, client: B })).status, 200);
  assert.deepEqual(await call("draft-delete", { body: { type: "news", id: "x" }, client: A }), { status: 409, body: { error: "moved" } });
  assert.deepEqual(audits(), ["prefs-set 409 moved", "claim ok", "draft-delete 409 moved"]);
});

test("a place older than 180 seconds is free, and claiming a free place writes no audit row", async () => {
  const { call, DB, audits } = setup();
  await call("claim", { body: {}, client: A });
  DB.sqlite.prepare("UPDATE account_session SET active_at = active_at - 180").run();
  const seen = (await call("whoami", { client: B })).body.active;
  assert.equal(seen.free, true);
  assert.equal(seen.mine, false);
  assert.equal((await call("prefs-set", { body: { theme: "dark" }, client: B })).status, 409, "free to claim, not to write: B may be a page that slept while A took over");
  await call("claim", { body: {}, client: B });
  assert.equal((await call("prefs-set", { body: { theme: "dark" }, client: B })).status, 200);
  assert.deepEqual(audits(), ["prefs-set 409 moved"]);
  // presence of the holder refreshes active_at; presence of another place does not.
  DB.sqlite.prepare("UPDATE account_session SET active_at = active_at - 100").run();
  assert.equal((await call("presence", { body: {}, client: B })).body.active.mine, true);
  assert.ok(Math.floor(Date.now() / 1000) - DB.sqlite.prepare("SELECT active_at FROM account_session").get().active_at < 5);
});

test("prefs-set replaces only the keys it gets; whoami returns them", async () => {
  const { call } = setup();
  const layout = { name: " Viết bài ", frame: { v: 1, edges: {} }, updatedAt: 1 };
  assert.equal((await call("prefs-set", { body: { theme: "dark" } })).status, 200);
  assert.equal((await call("prefs-set", { body: { workspace: { v: 1 }, layouts: [layout] } })).status, 200);
  const me = (await call("whoami")).body;
  assert.deepEqual(me.prefs, { theme: "dark", workspace: { v: 1 }, layouts: [{ ...layout, name: "Viết bài" }] });
  assert.equal(me.firstUse, false);
  assert.deepEqual(await call("prefs-set", { body: {} }), { status: 400, body: { error: "empty" } });
  assert.deepEqual(await call("prefs-set", { body: { theme: "blue" } }), { status: 400, body: { error: "theme" } });
  assert.deepEqual(await call("prefs-set", { body: { workspace: [] } }), { status: 400, body: { error: "workspace" } });
});

test("limits: exactly at the cap passes, one over is refused", async () => {
  const { call } = setup();
  const workspace = (size) => ({ pad: "x".repeat(size - '{"pad":""}'.length) });
  assert.equal((await call("prefs-set", { body: { workspace: workspace(48_000) } })).status, 200);
  assert.deepEqual(await call("prefs-set", { body: { workspace: workspace(48_001) } }), { status: 400, body: { error: "workspace" } });
  const layouts = (n) => Array.from({ length: n }, (_, i) => ({ name: `B${i}`, frame: {}, updatedAt: 0 }));
  assert.equal((await call("prefs-set", { body: { layouts: layouts(20) } })).status, 200);
  for (const bad of [layouts(21), [...layouts(1), { name: "b0", frame: {}, updatedAt: 0 }], [{ name: "Mặc định", frame: {}, updatedAt: 0 }],
    [{ name: "x".repeat(41), frame: {}, updatedAt: 0 }], [{ name: "  ", frame: {}, updatedAt: 0 }], [{ name: "a", frame: [], updatedAt: 0 }]]) {
    assert.deepEqual(await call("prefs-set", { body: { layouts: bad } }), { status: 400, body: { error: "layouts" } });
  }
  assert.equal((await call("prefs-set", { body: { layouts: [{ name: "x".repeat(40), frame: {}, updatedAt: 0 }] } })).status, 200);
});

test("quiet commands write no audit row on 429, other commands still do", async () => {
  const { env, call, audits } = setup();
  env.ADMIN_WRITE_LIMIT = { limit: async () => ({ success: false }) };
  assert.equal((await call("prefs-set", { body: { theme: "dark" } })).status, 429);
  assert.equal((await call("presence", { body: {}, client: A })).status, 429);
  assert.equal((await call("claim", { body: {}, client: A })).status, 429);
  assert.deepEqual(audits(), ["claim 429"]);
});

test("draft-put compares rev: new draft, update, stale, limit, missing record, bad query", async () => {
  const { call, DB, news, putQuery, audits } = setup();
  assert.deepEqual(await call("draft-put", { raw: '{"data":{}}', query: putQuery(0) }), { status: 200, body: { rev: 1 } });
  assert.deepEqual(await call("draft-put", { raw: '{"data":{"a":1}}', query: putQuery(1) }), { status: 200, body: { rev: 2 } });
  assert.deepEqual(await call("draft-put", { raw: "{}", query: putQuery(1) }), { status: 409, body: { error: "stale", rev: 2 } });
  assert.deepEqual(await call("draft-put", { raw: "{}", query: putQuery(0) }), { status: 409, body: { error: "stale", rev: 2 } });
  await call("draft-delete", { body: { type: "news", id: news.id } });
  assert.deepEqual(await call("draft-put", { raw: "{}", query: putQuery(2) }), { status: 409, body: { error: "stale", rev: 0 } });
  assert.deepEqual(await call("draft-put", { raw: "{}", query: putQuery(0, { id: "no-such-news" }) }), { status: 404, body: { error: "not-found" } });
  assert.deepEqual(await call("draft-put", { raw: "{}", query: `?type=news&id=${news.id}&rev=-1&baseVersion=1&changes=0` }), { status: 400, body: { error: "shape" } });
  assert.deepEqual(await call("draft-put", { raw: "[]", query: putQuery(0) }), { status: 400, body: { error: "body" } });
  assert.deepEqual(await call("draft-put", { raw: "{}", query: putQuery(0, { type: "media" }) }), { status: 400, body: { error: "shape" } });
  // Exactly 600,000 bytes passes, one more is 413.
  const sized = (n) => `{"p":"${"x".repeat(n - 8)}"}`;
  assert.equal((await call("draft-put", { raw: sized(600_000), query: putQuery(0) })).status, 200);
  assert.equal((await call("draft-put", { raw: sized(600_001), query: putQuery(1) })).status, 413);
  // The 100th draft is fine, the 101st is 409 limit.
  const ids = DB.sqlite.prepare("SELECT id FROM records WHERE type = 'news' AND status != 'trashed'").all().map((row) => row.id);
  DB.sqlite.prepare("DELETE FROM drafts").run();
  // Drafts of trashed records do not count toward the limit, so p99 (trashed) is extra.
  const record = DB.sqlite.prepare("INSERT INTO records (type, id, status, version, position, name, data, write_id, created_at, created_by, updated_at, updated_by) VALUES ('project', ?, ?, 1, 0, 'p', '{}', 'w', 'x', 'x', 'x', 'x')");
  for (let i = 0; i < 100; i += 1) {
    record.run(`p${i}`, i === 99 ? "trashed" : "draft");
    DB.sqlite.prepare("INSERT INTO drafts VALUES ('owner@example.com', 'project', ?, 1, 1, 0, '{}', 0)").run(`p${i}`);
  }
  assert.equal((await call("draft-put", { raw: "{}", query: putQuery(0, { id: ids[0] }) })).status, 200);
  assert.deepEqual(await call("draft-put", { raw: "{}", query: putQuery(0, { id: ids[1] }) }), { status: 409, body: { error: "limit" } });
  // 409 stale is never audited; the refusals around it are.
  assert.deepEqual(audits(), ["draft-put 404 not-found", "draft-put 400 shape", "draft-put 400 body", "draft-put 400 shape", "draft-put 413 too large", "draft-put 409 limit"]);
});

test("drafts belong to one account: get and draft-list return only the caller's", async () => {
  const { call, DB, news, putQuery } = setup();
  DB.sqlite.prepare("INSERT INTO drafts VALUES ('other@example.com', 'news', ?, 1, 7, 9, '{\"x\":1}', 5)").run(news.id);
  assert.equal((await call("get", { query: `?type=news&id=${news.id}` })).body.draft, null);
  assert.deepEqual((await call("draft-list")).body, []);
  await call("draft-put", { raw: '{"data":{"k":"v"}}', query: putQuery(0) });
  const got = (await call("get", { query: `?type=news&id=${news.id}` })).body.draft;
  assert.deepEqual({ ...got, updatedAt: typeof got.updatedAt }, { baseVersion: news.version, rev: 1, body: { data: { k: "v" } }, updatedAt: "number" });
  const listed = (await call("draft-list")).body;
  assert.deepEqual(listed.map(({ type, id, changes }) => ({ type, id, changes })), [{ type: "news", id: news.id, changes: 2 }]);
  assert.equal(typeof listed[0].name, "string");
});

test("a successful save deletes the caller's draft, a 409 save keeps it; purge deletes every account's draft", async () => {
  const { call, DB, news, putQuery } = setup();
  const drafts = () => DB.sqlite.prepare("SELECT email FROM drafts ORDER BY email").all().map((row) => row.email);
  const record = (await call("get", { query: `?type=news&id=${news.id}` })).body;
  await call("draft-put", { raw: "{}", query: putQuery(0) });
  assert.equal((await call("save", { body: { type: "news", id: news.id, version: record.version + 5, data: record.data } })).status, 409);
  assert.deepEqual(drafts(), ["owner@example.com"]);
  DB.sqlite.prepare("INSERT INTO drafts VALUES ('other@example.com', 'news', ?, 1, 1, 0, '{}', 0)").run(news.id);
  assert.equal((await call("save", { body: { type: "news", id: news.id, version: record.version, data: record.data } })).status, 200);
  assert.deepEqual(drafts(), ["other@example.com"]);
  const name = DB.sqlite.prepare("SELECT name FROM records WHERE type = 'news' AND id = ?").get(news.id).name;
  const purged = await call("purge", { body: { type: "news", id: news.id, confirm: name } });
  assert.equal(purged.status, 200, JSON.stringify(purged.body));
  assert.deepEqual(drafts(), []);
});

test("a save or draft-delete that names a draft drops that one, or one a put of the page left, and never a newer one", async () => {
  const { call, DB, news, putQuery } = setup();
  const count = () => DB.sqlite.prepare("SELECT COUNT(*) AS n FROM drafts").get().n;
  const target = { type: "news", id: news.id };
  const record = (await call("get", { query: `?type=news&id=${news.id}` })).body;
  await call("draft-put", { raw: '{"put":"p1"}', query: putQuery(0) });
  const save = (version, draft) => call("save", { body: { ...target, version, data: record.data, draft } });
  for (const draft of [null, { rev: 1 }, { rev: "1", puts: [] }, { rev: 1, puts: [2] }, { rev: 1, puts: Array(21).fill("p") }]) {
    assert.equal((await save(record.version, draft)).status, 400);
    assert.equal((await call("draft-delete", { body: { ...target, draft } })).status, 400);
  }
  assert.equal((await save(record.version, { rev: 0, puts: ["p0"] })).status, 200);
  assert.equal((await call("draft-delete", { body: { ...target, draft: { rev: 2, puts: [] } } })).status, 200);
  assert.equal(count(), 1);
  assert.equal((await save(record.version + 1, { rev: 0, puts: ["p1"] })).status, 200);
  assert.equal(count(), 0);
  await call("draft-put", { raw: "{}", query: putQuery(0) });
  await call("draft-delete", { body: { ...target, draft: { rev: 1, puts: [] } } });
  assert.equal(count(), 0);
});

test("a save whose record changes after its first read is 409 and keeps the draft", async () => {
  let bump = null;
  const { call, DB, news, putQuery } = setup({
    afterSelect: (sql) => { if (bump && sql.includes("slug_vi, slug_en") && sql.includes("FROM records")) { bump(); bump = null; } },
  });
  const record = (await call("get", { query: `?type=news&id=${news.id}` })).body;
  await call("draft-put", { raw: "{}", query: putQuery(0) });
  bump = () => DB.sqlite.prepare("UPDATE records SET version = version + 1 WHERE type = 'news' AND id = ?").run(news.id);
  assert.equal((await call("save", { body: { type: "news", id: news.id, version: record.version, data: record.data } })).status, 409);
  assert.equal(bump, null);
  assert.equal(DB.sqlite.prepare("SELECT COUNT(*) AS n FROM drafts").get().n, 1);
});

test("account-signout is not blocked by another live place", async () => {
  const { call } = setup();
  await call("claim", { body: {}, client: A });
  assert.equal((await call("account-signout", { body: { email: "owner@example.com" }, client: B })).status, 200);
});

test("the dev login still reads the holding place", async () => {
  const { call } = setup();
  await call("claim", { body: {}, client: A });
  assert.equal((await call("whoami", { client: A })).body.active.mine, true);
  assert.equal((await call("prefs-set", { body: { theme: "dark" }, client: B })).status, 409);
});
