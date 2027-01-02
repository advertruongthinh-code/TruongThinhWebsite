// Accounts and Access policy sync (CMS plan P7; cms.md R2, cms-editor-ops.md R6), against a fake Access API.
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { checkAccessDrift } from "../../src/worker/access.ts";
import { runCron } from "../../src/worker/cron.ts";
import { COMMANDS, route } from "../../src/worker/router.ts";
import { createD1, MIGRATIONS } from "./d1-fake.mjs";

const SCHEMA = MIGRATIONS;
const ORIGIN = "http://127.0.0.1:8787";
const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

// The fake policy keeps a non-email rule and extra fields that every PUT must carry over unchanged.
// revoke: "ok", "fail" (HTTP 500) or "unsuccessful" (200 with success false) for revoke_user calls, recorded in revokes.
function setup({ accounts = [["a@example.com", "owner", "active"]], fail = null, revoke = "ok" } = {}) {
  const DB = createD1(SCHEMA);
  for (const [email, role, status] of accounts) DB.sqlite.prepare("INSERT INTO accounts VALUES (?, ?, ?, 'x', 'x', 'x', 'x')").run(email, role, status);
  const policy = {
    id: "p1", name: "CMS admin owner", decision: "allow", precedence: 1, session_duration: "24h", exclude: [], require: [],
    include: [{ email_domain: { domain: "example.org" } }, ...accounts.filter(([, , status]) => status === "active").map(([email]) => ({ email: { email } }))],
    created_at: "x",
  };
  const puts = [];
  const revokes = [];
  globalThis.fetch = async (url, init = {}) => {
    assert.equal(init.headers.Authorization, "Bearer t");
    if (String(url) === "https://api.cloudflare.com/client/v4/accounts/acc/access/organizations/revoke_user") {
      assert.equal(init.method, "POST");
      revokes.push(JSON.parse(init.body));
      if (t.revoke === "fail") return new Response("{}", { status: 500 });
      return new Response(JSON.stringify({ success: t.revoke === "ok", result: null }), { status: 200 });
    }
    assert.equal(String(url), "https://api.cloudflare.com/client/v4/accounts/acc/access/policies/p1");
    const method = init.method ?? "GET";
    if (t.fail === method) return new Response("{}", { status: 500 });
    if (method === "PUT") {
      const body = JSON.parse(init.body);
      puts.push(body);
      Object.assign(policy, body);
    }
    return new Response(JSON.stringify({ success: true, result: policy }), { status: 200 });
  };
  const env = {
    DB,
    CF_ACCOUNT_ID: "acc",
    ACCESS_API_TOKEN: "t",
    ACCESS_POLICY_ID: "p1",
    CMS_LOCAL_ADMIN_EMAIL: "a@example.com",
    ADMIN_WRITE_LIMIT: { limit: async () => ({ success: true }) },
    ADMIN_UPLOAD_LIMIT: { limit: async () => ({ success: true }) },
    ASSETS: { fetch: async () => new Response("asset") },
  };
  const call = async (command, body) => {
    const init = body === undefined ? {} : { method: "POST", headers: { "Content-Type": "application/json", Origin: ORIGIN }, body: JSON.stringify(body) };
    const response = await route(new Request(`${ORIGIN}/api/admin/${command}`, init), env, {});
    return { status: response.status, body: await response.json() };
  };
  const rows = () => DB.sqlite.prepare("SELECT email, role, status FROM accounts ORDER BY email").all().map((row) => `${row.email} ${row.role} ${row.status}`);
  const emails = () => policy.include.filter((rule) => rule.email).map((rule) => rule.email.email);
  const audits = () => DB.sqlite.prepare("SELECT command, id, result FROM audit_log ORDER BY seq").all().map((row) => `${row.command} ${row.id} ${row.result}`);
  const t = { env, call, rows, emails, audits, puts, policy, revokes, revoke, fail };
  return t;
}

// route() refuses staff with 403 and an audit row "403 role" for owner commands (tests/worker/auth.test.mjs).
test("account commands are owner-only", () => {
  for (const name of ["account-add", "account-update", "account-list", "account-delete"]) assert.equal(COMMANDS[name].owner, true, name);
});

test("account-add writes Access first, then D1, and keeps the other policy rules and fields", async () => {
  const t = setup();
  const result = await t.call("account-add", { email: "  New@Example.com ", role: "staff" });
  assert.equal(result.status, 201);
  assert.deepEqual(t.rows(), ["a@example.com owner active", "new@example.com staff active"]);
  assert.deepEqual(t.emails(), ["a@example.com", "new@example.com"]);
  assert.deepEqual(t.puts[0].include[0], { email_domain: { domain: "example.org" } });
  assert.deepEqual(Object.keys(t.puts[0]).sort(), ["decision", "exclude", "include", "name", "precedence", "require", "session_duration"]);
  assert.deepEqual(t.audits(), ["account-add new@example.com ok"]);
  assert.equal((await t.call("account-add", { email: "new@example.com", role: "owner" })).status, 409);
  assert.equal((await t.call("account-add", { email: "not-an-email", role: "staff" })).status, 400);
  assert.equal((await t.call("account-add", { email: "b@example.com", role: "admin" })).status, 400);
});

test("account-add answers 502 and leaves D1 unchanged when Access fails", async () => {
  const t = setup({ fail: "PUT" });
  const result = await t.call("account-add", { email: "new@example.com", role: "staff" });
  assert.deepEqual(result, { status: 502, body: { error: "access" } });
  assert.deepEqual(t.rows(), ["a@example.com owner active"]);
  assert.deepEqual(t.audits(), ["account-add new@example.com 502 access"]);
});

test("the last active owner cannot be locked or made staff", async () => {
  const t = setup({ accounts: [["a@example.com", "owner", "active"], ["s@example.com", "staff", "active"]] });
  assert.deepEqual(await t.call("account-update", { email: "a@example.com", status: "locked" }), { status: 409, body: { error: "last-owner" } });
  assert.equal((await t.call("account-update", { email: "a@example.com", role: "staff" })).status, 409);
  assert.deepEqual(t.rows(), ["a@example.com owner active", "s@example.com staff active"]);
  assert.equal(t.puts.length, 0);
});

test("an owner may lock themself while another owner stays active", async () => {
  const t = setup({ accounts: [["a@example.com", "owner", "active"], ["b@example.com", "owner", "active"]] });
  assert.equal((await t.call("account-update", { email: "a@example.com", status: "locked" })).status, 200);
  assert.deepEqual(t.emails(), ["b@example.com"]);
});

test("lock writes D1 first, then removes the email from the policy; an Access error answers accessSynced false", async () => {
  const t = setup({ accounts: [["a@example.com", "owner", "active"], ["s@example.com", "staff", "active"]] });
  assert.deepEqual((await t.call("account-update", { email: "s@example.com", status: "locked" })).body,
    { email: "s@example.com", role: "staff", status: "locked", accessSynced: true });
  assert.deepEqual(t.emails(), ["a@example.com"]);

  const failing = setup({ accounts: [["a@example.com", "owner", "active"], ["s@example.com", "staff", "active"]], fail: "PUT" });
  const result = await failing.call("account-update", { email: "s@example.com", status: "locked" });
  assert.equal(result.status, 200);
  assert.equal(result.body.accessSynced, false);
  assert.deepEqual(failing.rows(), ["a@example.com owner active", "s@example.com staff locked"]);
  assert.deepEqual(failing.audits(), ["account-update s@example.com ok", "account-update s@example.com access-not-synced"]);
  const left = async (setup) => (await setup.call("account-list")).body.accessDrift?.onlyAccess ?? [];
  assert.deepEqual(await left(failing), ["s@example.com"], "the list says so after a reload too");
  failing.fail = undefined;
  assert.equal((await failing.call("account-update", { email: "s@example.com", status: "locked" })).body.accessSynced, true);
  assert.deepEqual(await left(failing), []);
});

test("reopen adds to Access first; an Access error answers 502 and keeps the lock", async () => {
  const failing = setup({ accounts: [["a@example.com", "owner", "active"], ["s@example.com", "staff", "locked"]], fail: "PUT" });
  assert.equal((await failing.call("account-update", { email: "s@example.com", status: "active" })).status, 502);
  assert.deepEqual(failing.rows(), ["a@example.com owner active", "s@example.com staff locked"]);

  const t = setup({ accounts: [["a@example.com", "owner", "active"], ["s@example.com", "staff", "locked"]] });
  assert.equal((await t.call("account-update", { email: "s@example.com", status: "active" })).status, 200);
  assert.deepEqual(t.rows(), ["a@example.com owner active", "s@example.com staff active"]);
  assert.deepEqual(t.emails(), ["a@example.com", "s@example.com"]);
});

test("a role change alone does not call Access", async () => {
  // Two owners exist only in data from before the one-owner rule; demoting one is a role change.
  const t = setup({ accounts: [["a@example.com", "owner", "active"], ["b@example.com", "owner", "active"]] });
  assert.equal((await t.call("account-update", { email: "b@example.com", role: "staff" })).status, 200);
  assert.equal(t.puts.length, 0);
  assert.equal((await t.call("account-update", { email: "x@example.com", role: "staff" })).status, 404);
});

test("account-list returns rows, the caller and the stored drift", async () => {
  const t = setup({ accounts: [["a@example.com", "owner", "active"], ["s@example.com", "staff", "active"]] });
  t.policy.include.push({ email: { email: "extra@example.com" } });
  t.policy.include = t.policy.include.filter((rule) => rule.email?.email !== "s@example.com");
  await checkAccessDrift(t.env);
  const { body } = await t.call("account-list");
  assert.equal(body.me, "a@example.com");
  assert.deepEqual(body.items.map((row) => row.email), ["a@example.com", "s@example.com"]);
  assert.deepEqual(body.accessDrift, { onlyAccess: ["extra@example.com"], onlyAccounts: ["s@example.com"] });

  const synced = setup();
  await checkAccessDrift(synced.env);
  assert.equal((await synced.call("account-list")).body.accessDrift, null);
});

test("two owners demoting each other at once leave one active owner", async () => {
  const t = setup({ accounts: [["a@example.com", "owner", "active"], ["b@example.com", "owner", "active"]] });
  const results = await Promise.all([
    t.call("account-update", { email: "a@example.com", role: "staff" }),
    t.call("account-update", { email: "b@example.com", role: "staff" }),
  ]);
  assert.deepEqual(results.map((result) => result.status).sort(), [200, 409]);
  assert.equal(t.rows().filter((row) => row.endsWith("owner active")).length, 1);
});

// Session kick (docs/designs/cms/cms-account.md R2).
const session = (t, email) => {
  const row = t.env.DB.sqlite.prepare("SELECT signed_out_before, revoke_pending, active_client FROM account_session WHERE email = ?").get(email);
  return row && { ...row };
};

test("account-signout: the owner kicks another account without locking it and Cloudflare revokes it", async () => {
  const t = setup({ accounts: [["a@example.com", "owner", "active"], ["s@example.com", "staff", "active"]] });
  t.env.DB.sqlite.prepare("INSERT INTO account_session (email, active_client, active_at) VALUES ('s@example.com', ?, 1)").run("11111111-1111-4111-8111-111111111111");
  assert.deepEqual(await t.call("account-signout", { email: " S@Example.com " }), { status: 200, body: { accessSynced: true } });
  assert.deepEqual(t.revokes, [{ email: "s@example.com" }]);
  const row = session(t, "s@example.com");
  assert.ok(Math.abs(row.signed_out_before - Date.now() / 1000) < 5);
  assert.deepEqual({ ...row, signed_out_before: 0 }, { signed_out_before: 0, revoke_pending: 0, active_client: null });
  assert.deepEqual(t.rows(), ["a@example.com owner active", "s@example.com staff active"]);
  assert.deepEqual(t.audits(), ["account-signout s@example.com ok"]);
  assert.deepEqual(await t.call("account-signout", { email: "nobody@example.com" }), { status: 404, body: { error: "not-found" } });
  assert.deepEqual(await t.call("account-signout", { email: "" }), { status: 400, body: { error: "shape" } });
});

test("a failed revoke answers accessSynced false, keeps revoke_pending and shows it in account-list", async () => {
  for (const revoke of ["fail", "unsuccessful"]) {
    const t = setup({ accounts: [["a@example.com", "owner", "active"], ["s@example.com", "staff", "active"]], revoke });
    assert.deepEqual(await t.call("account-signout", { email: "s@example.com" }), { status: 200, body: { accessSynced: false } }, revoke);
    assert.equal(session(t, "s@example.com").revoke_pending, 1);
    assert.deepEqual(t.audits(), ["account-signout s@example.com ok", "account-signout s@example.com access-not-synced"]);
    const items = (await t.call("account-list")).body.items;
    assert.deepEqual(items.map((row) => [row.email, row.revokePending]), [["a@example.com", false], ["s@example.com", true]]);
  }
});

test("Cron retries a pending revoke at minutes divisible by 5, only for kicks between 60 s and 24 h old", async () => {
  const t = setup({ accounts: [["a@example.com", "owner", "active"], ["s@example.com", "staff", "active"], ["n@example.com", "staff", "active"], ["o@example.com", "staff", "active"]] });
  const at = Date.parse("2026-11-29T08:05:00Z");
  const now = at / 1000;
  const pending = t.env.DB.sqlite.prepare("INSERT INTO account_session (email, signed_out_before, revoke_pending) VALUES (?, ?, 1)");
  pending.run("s@example.com", now - 120);
  pending.run("n@example.com", now - 30);
  pending.run("o@example.com", now - 25 * 60 * 60);
  const run = async (time) => {
    const waits = [];
    await runCron({ scheduledTime: time }, t.env, { waitUntil: (promise) => waits.push(promise) });
    await Promise.all(waits);
  };
  await run(at + 60_000); // 08:06: not a retry minute
  await run(Date.parse("2026-11-29T18:05:00Z")); // a daily-job minute: the retry waits
  assert.deepEqual(t.revokes, []);
  t.revoke = "fail";
  await run(at);
  assert.deepEqual(t.revokes, [{ email: "s@example.com" }]);
  assert.equal(session(t, "s@example.com").revoke_pending, 1);
  t.revoke = "ok";
  await run(at);
  assert.equal(session(t, "s@example.com").revoke_pending, 0);
  assert.equal(session(t, "n@example.com").revoke_pending, 1);
  assert.equal(session(t, "o@example.com").revoke_pending, 1);
  const given = (await t.call("account-list")).body.items.map((row) => [row.email, row.revokePending, row.revokeGivenUp]);
  assert.deepEqual(given.at(1).slice(1), [true, true]);
  const synced = t.env.DB.sqlite.prepare("SELECT email, command, id, result, detail FROM audit_log WHERE command = 'access-synced'").all().map((row) => ({ ...row }));
  assert.deepEqual(synced, [{ email: "cron", command: "access-synced", id: "s@example.com", result: "ok", detail: "s@example.com" }]);
});

test("the CMS has exactly one owner: adding or promoting an owner is 409 one-owner and touches neither D1 nor Access", async () => {
  const t = setup({ accounts: [["a@example.com", "owner", "active"], ["s@example.com", "staff", "active"]] });
  assert.deepEqual(await t.call("account-add", { email: "new@example.com", role: "owner" }), { status: 409, body: { error: "one-owner" } });
  assert.deepEqual(await t.call("account-update", { email: "s@example.com", role: "owner" }), { status: 409, body: { error: "one-owner" } });
  assert.deepEqual(t.rows(), ["a@example.com owner active", "s@example.com staff active"]);
  assert.equal(t.puts.length, 0);
  assert.deepEqual(t.audits(), ["account-add new@example.com 409 one-owner", "account-update s@example.com 409 one-owner"]);
  // The owner keeping the owner role is not a promotion.
  assert.equal((await t.call("account-update", { email: "a@example.com", role: "owner" })).status, 200);
});

// Account delete (docs/designs/cms/cms-account.md R7).
test("account-delete removes a staff account from Access and D1 with its session, settings and drafts; history keeps the email", async () => {
  const t = setup({ accounts: [["a@example.com", "owner", "active"], ["s@example.com", "staff", "active"], ["l@example.com", "staff", "locked"]] });
  const sql = (text, ...args) => t.env.DB.sqlite.prepare(text).run(...args);
  sql("INSERT INTO account_session (email, signed_out_before, revoke_pending) VALUES ('s@example.com', 1, 1)");
  sql("INSERT INTO account_prefs (email, theme) VALUES ('s@example.com', 'dark')");
  for (const email of ["s@example.com", "a@example.com"]) sql("INSERT INTO drafts VALUES (?, 'news', 'n1', 1, 1, 2, '{}', 1)", email);
  sql("INSERT INTO audit_log (at, email, command, type, id, result) VALUES ('x', 's@example.com', 'save', 'news', 'n1', 'ok')");
  assert.deepEqual((await t.call("account-list")).body.items.map((row) => [row.email, row.drafts]), [["a@example.com", 1], ["l@example.com", 0], ["s@example.com", 1]]);
  assert.deepEqual(await t.call("account-delete", { email: " S@Example.com " }), { status: 200, body: { email: "s@example.com", accessSynced: true } });
  assert.deepEqual(t.rows(), ["a@example.com owner active", "l@example.com staff locked"]);
  assert.deepEqual(t.emails(), ["a@example.com"]);
  assert.deepEqual(t.revokes, [{ email: "s@example.com" }]);
  const count = (table) => t.env.DB.sqlite.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE email = 's@example.com'`).get().n;
  assert.deepEqual(["account_session", "account_prefs", "drafts", "audit_log"].map(count), [0, 0, 0, 1]);
  assert.equal(t.env.DB.sqlite.prepare("SELECT COUNT(*) AS n FROM drafts").get().n, 1);
  // A locked staff account is deleted the same way; the email can be added again at once as a new account.
  assert.equal((await t.call("account-delete", { email: "l@example.com" })).status, 200);
  // A second delete at once finds no row: 404, no second "ok" row.
  assert.deepEqual(await t.call("account-delete", { email: "l@example.com" }), { status: 404, body: { error: "not-found" } });
  // A request of s that passed the actor check before the delete wrote after it; the re-add still starts empty, with a kick cutoff.
  sql("INSERT INTO drafts VALUES ('s@example.com', 'news', 'n2', 1, 1, 1, '{}', 1)");
  sql("INSERT INTO account_prefs (email, theme) VALUES ('s@example.com', 'light')");
  assert.equal((await t.call("account-add", { email: "s@example.com", role: "staff" })).status, 201);
  assert.ok(t.emails().includes("s@example.com"));
  assert.deepEqual(["account_prefs", "drafts"].map(count), [0, 0]);
  assert.ok(Math.abs(session(t, "s@example.com").signed_out_before - Date.now() / 1000) < 5);
  assert.deepEqual(t.audits(), ["save n1 ok", "account-delete s@example.com ok", "account-delete l@example.com ok", "account-delete l@example.com 404 not-found", "account-add s@example.com ok"]);
});

test("account-delete refuses the owner, an unknown email and a bad body; an Access error changes nothing; a failed revoke still deletes", async () => {
  const t = setup({ accounts: [["a@example.com", "owner", "active"], ["s@example.com", "staff", "active"]] });
  assert.deepEqual(await t.call("account-delete", { email: "a@example.com" }), { status: 409, body: { error: "owner" } });
  assert.deepEqual(await t.call("account-delete", { email: "nobody@example.com" }), { status: 404, body: { error: "not-found" } });
  assert.deepEqual(await t.call("account-delete", { email: "" }), { status: 400, body: { error: "shape" } });
  t.revoke = "fail";
  assert.deepEqual(await t.call("account-delete", { email: "s@example.com" }), { status: 200, body: { email: "s@example.com", accessSynced: false } });
  assert.deepEqual(t.rows(), ["a@example.com owner active"]);
  assert.deepEqual(t.audits(), ["account-delete a@example.com 409 owner", "account-delete nobody@example.com 404 not-found", "account-delete null 400 shape",
    "account-delete s@example.com ok", "account-delete s@example.com access-not-synced"]);
  // setup() replaces the global fetch, so the Access-error case runs last.
  const failing = setup({ accounts: [["a@example.com", "owner", "active"], ["s@example.com", "staff", "active"]], fail: "PUT" });
  assert.deepEqual(await failing.call("account-delete", { email: "s@example.com" }), { status: 502, body: { error: "access" } });
  assert.deepEqual(failing.rows(), ["a@example.com owner active", "s@example.com staff active"]);
  assert.deepEqual(failing.revokes, []);
});
