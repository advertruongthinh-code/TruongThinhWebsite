// Who else is editing a watched record (docs/designs/cms/cms-presence.md R1), on the seeded fake D1. The dev login is the caller a@;
// the other accounts are rows, because it always is one email.
import assert from "node:assert/strict";
import test from "node:test";
import { route } from "../../src/worker/router.mjs";
import { LEASE_SECONDS, nowSeconds } from "../../src/worker/session.mjs";
import { seededEnv } from "./worker-env.mjs";

const ORIGIN = "http://127.0.0.1:8787";
const CLIENT = "11111111-1111-4111-8111-111111111111";
const OTHER_CLIENT = "22222222-2222-4222-8222-222222222222";
const DRAFT_SECONDS = 30 * 60;
const MARGIN = 5; // a slow run stays on its side of a time limit

function setup(options) {
  const base = seededEnv({ email: "a@example.com", ...options });
  const session = (email, age) => base.DB.sqlite.prepare("INSERT OR REPLACE INTO account_session (email, active_client, active_at) VALUES (?, ?, ?)")
    .run(email, email === "a@example.com" ? CLIENT : OTHER_CLIENT, nowSeconds() - age);
  const draft = (email, { type, id }, age) => {
    const at = nowSeconds() - age;
    base.DB.sqlite.prepare("INSERT OR REPLACE INTO drafts VALUES (?, ?, ?, 1, 1, 1, '{}', ?)").run(email, type, id, at);
    return at;
  };
  const presence = async (body) => {
    const response = await route(new Request(`${ORIGIN}/api/admin/presence`, {
      method: "POST", headers: { "Content-Type": "application/json", Origin: ORIGIN, "X-CMS-Client": CLIENT }, body: JSON.stringify(body),
    }), base.env, { waitUntil() {} });
    return { status: response.status, body: await response.json() };
  };
  const [x, y] = base.all("SELECT type, id FROM records WHERE type = 'advertising-card' ORDER BY position, id LIMIT 2");
  session("a@example.com", 60);
  return { ...base, session, draft, presence, x, y };
}

test("a live account with a fresh draft is editing the record, named by the part before @ only", async () => {
  const { session, draft, presence, x, y } = setup();
  session("b@example.com", LEASE_SECONDS - MARGIN);
  const at = draft("b@example.com", x, DRAFT_SECONDS - MARGIN);
  const { status, body } = await presence({ watch: [x, y] });
  assert.equal(status, 200);
  assert.deepEqual(body.editing, [{ ...x, by: [{ name: "b", at }] }]);
  assert.ok(!JSON.stringify(body).includes("@"));
});

test("several editors: the latest draft first, and a record watched twice counts once", async () => {
  const { session, draft, presence, x } = setup();
  for (const [email, age] of [["b@example.com", 90], ["c@example.com", 10]]) { session(email, 0); draft(email, x, age); }
  const { editing, versions } = (await presence({ watch: [x, x] })).body;
  assert.deepEqual(editing.map(({ by }) => by.map(({ name }) => name)), [["c", "b"]]);
  assert.equal(versions.length, 1);
});

test("nobody is editing: ended or signed-out session, old draft, deleted draft, a record that is not watched", async () => {
  const { DB, session, draft, presence, x, y } = setup();
  const editing = async () => (await presence({ watch: [x] })).body.editing;
  session("b@example.com", 0);
  draft("b@example.com", x, 0);
  assert.equal((await editing()).length, 1);
  session("b@example.com", LEASE_SECONDS);
  assert.deepEqual(await editing(), []);
  DB.sqlite.prepare("UPDATE account_session SET active_client = NULL, active_at = NULL WHERE email = 'b@example.com'").run();
  assert.deepEqual(await editing(), []);
  session("b@example.com", 0);
  draft("b@example.com", x, DRAFT_SECONDS + MARGIN);
  assert.deepEqual(await editing(), []);
  DB.sqlite.prepare("DELETE FROM drafts").run();
  draft("b@example.com", y, 0);
  assert.deepEqual(await editing(), []);
});

test("the caller never sees their own draft", async () => {
  const { draft, presence, x } = setup();
  draft("a@example.com", x, 0);
  assert.deepEqual((await presence({ watch: [x] })).body.editing, []);
});

test("only the first 20 watched records count, and the lease is still renewed", async () => {
  const { all, one, session, draft, presence } = setup();
  const watch = all("SELECT type, id FROM records WHERE type = 'advertising-card' ORDER BY position, id LIMIT 21");
  assert.equal(watch.length, 21);
  session("b@example.com", 0);
  draft("b@example.com", watch[19], 0);
  draft("b@example.com", watch[20], 0);
  const { status, body } = await presence({ watch });
  assert.equal(status, 200);
  assert.deepEqual(body.editing.map(({ id }) => id), [watch[19].id]);
  assert.equal(body.versions.length, 20);
  assert.equal(body.active.mine, true);
  assert.ok(nowSeconds() - one("SELECT active_at FROM account_session WHERE email = 'a@example.com'").active_at < MARGIN);
});

test("versions are the stored ones; an unknown record has none, and success writes no audit row", async () => {
  const { DB, presence, x, y, audits } = setup();
  DB.sqlite.prepare("UPDATE records SET version = 7 WHERE type = ? AND id = ?").run(x.type, x.id);
  const { versions } = (await presence({ watch: [x, y, { type: "news", id: "no-such-news" }] })).body;
  const byId = Object.fromEntries(versions.map(({ id, version }) => [id, version]));
  assert.deepEqual(byId, { [x.id]: 7, [y.id]: 1 });
  assert.deepEqual(audits(), []);
});

test("a malformed watch is 400 shape and does not renew the lease; no watch gives empty lists", async () => {
  const { one, presence, x } = setup();
  const at = () => one("SELECT active_at FROM account_session WHERE email = 'a@example.com'").active_at;
  const before = at();
  for (const watch of [null, "x", {}, [null], ["x"], [[]], [{ type: x.type }], [{ type: "account", id: x.id }], [{ type: [x.type], id: x.id }], [{ type: x.type, id: 1 }], [{ type: x.type, id: "x' OR '1'='1" }]]) {
    assert.deepEqual(await presence({ watch }), { status: 400, body: { error: "shape" } }, JSON.stringify(watch));
  }
  assert.equal(at(), before);
  const { status, body } = await presence({});
  assert.deepEqual([status, body.editing, body.versions], [200, [], []]);
});
