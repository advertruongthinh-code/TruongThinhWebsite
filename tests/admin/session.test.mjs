// The account's one editing place in the browser (docs/designs/cms/cms-account.md R1 to R3), with a fake BroadcastChannel and a fake clock.
import assert from "node:assert/strict";
import test, { mock } from "node:test";
import { call, SESSION_EVENT, setClient } from "../../src/admin/api.js";
import { ASK, AWAY, createPlace, gateMessage, MOVED } from "../../src/admin/app/session.ts";

const storage = (values = {}) => {
  const map = new Map(Object.entries(values));
  return {
    get length() { return map.size; },
    key: (index) => [...map.keys()][index] ?? null,
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: (key) => map.delete(key),
    keys: () => [...map.keys()],
  };
};
// One browser: what one channel posts, the others hear at once.
const browser = () => {
  const channels = [];
  return () => {
    const channel = { onmessage: null, postMessage: (data) => channels.forEach((other) => other !== channel && other.onmessage?.({ data })) };
    channels.push(channel);
    return channel;
  };
};
// The server of session.ts: one holder, alive until `sleeps`.
const server = () => {
  const held = { by: null, alive: false, calls: [], timeouts: [] };
  const active = (client) => ({ mine: held.by === client, free: !held.alive });
  held.answer = (command, client) => {
    held.calls.push(command);
    if (held.down) return { error: held.down, data: {} };
    if (command === "claim") Object.assign(held, { by: client, alive: true });
    return { error: null, data: { email: "a@x.vn", accountKey: "0123456789abcdef", active: active(client) } };
  };
  return held;
};
function page({ remote = server(), channel = browser()(), lock = (run) => run(), tab = storage(), local = storage() } = {}) {
  const seen = { gate: "", went: null, reloads: 0, client: "", tab, local };
  seen.place = createPlace({
    call: async (command, { timeout } = {}) => {
      remote.timeouts?.push(timeout);
      return remote.answer(command, seen.client);
    },
    setClient: (id) => { seen.client = id; },
    channel, lock, tab, local, origin: "https://cms.example",
    gate: (message) => { seen.gate = message; },
    go: (url) => { seen.went = url; },
    reload: () => { seen.reloads += 1; },
  });
  // start() with the wait for other tabs behind it
  seen.start = async () => {
    const started = seen.place.start();
    mock.timers.tick(100);
    return started;
  };
  return seen;
}
const answers = async () => { for (let turn = 0; turn < 10; turn += 1) await Promise.resolve(); };
const LOGOUT = "/cdn-cgi/access/logout?returnTo=https%3A%2F%2Fcms.example";

test.beforeEach(() => mock.timers.enable({ apis: ["setTimeout", "setInterval"] }));
test.afterEach(() => mock.timers.reset());

test("a reload keeps the id of its tab, a duplicated tab gets a new one", async () => {
  const [open, remote] = [browser(), server()];
  const first = page({ remote, channel: open() });
  await first.start();
  assert.match(first.client, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);

  const copy = page({ remote, channel: open(), tab: storage({ "tt-cms-client": first.client }) });
  assert.equal(await copy.start(), null);
  assert.notEqual(copy.client, first.client);
  assert.equal(copy.tab.getItem("tt-cms-client"), copy.client);
  assert.equal(copy.gate, ASK, "the first tab still has the place");

  const again = page({ remote, channel: browser()(), tab: first.tab });
  assert.equal((await again.start()).email, "a@x.vn");
  assert.equal(again.client, first.client);
});

test("claims a free place at once and asks for a taken one; Dùng ở đây claims it and starts the page again", async () => {
  const remote = server();
  const first = page({ remote });
  assert.equal((await first.start()).email, "a@x.vn");
  assert.deepEqual([remote.calls, first.gate], [["whoami", "claim"], ""]);

  const other = page({ remote });
  assert.equal(await other.start(), null);
  assert.deepEqual([other.gate, remote.by], [ASK, first.client]);
  await other.place.take();
  assert.deepEqual([remote.by, other.reloads], [other.client, 1]);
});

test("a CMS that does not open says why and claims nothing", async () => {
  for (const down of ["forbidden", "session", "offline"]) {
    const remote = Object.assign(server(), { down });
    const seen = page({ remote });
    assert.equal(await seen.start(), null);
    assert.deepEqual([seen.gate, remote.calls], [gateMessage(down), ["whoami"]]);
  }
});

test("the calls that open the CMS do not wait for ever", async () => {
  const remote = server();
  const first = page({ remote });
  await first.start();
  assert.deepEqual(remote.timeouts.map((ms) => ms > 0), [true, true]);
});

test("a claim that fails opens nothing and reloads nothing", async () => {
  const remote = server();
  const { answer } = remote;
  remote.answer = (command, client) => (command === "claim" ? { error: "offline", data: {} } : answer(command, client));
  const seen = page({ remote });
  assert.equal(await seen.start(), null);
  assert.equal(seen.gate, gateMessage("offline"));
  await seen.place.take();
  assert.equal(seen.reloads, 0);
  mock.timers.tick(60_000);
  assert.deepEqual(remote.calls, ["whoami"], "no presence without the place");
});

test("two tabs that start together: the one the server heard last has the place, the other waits", async () => {
  const [open, remote] = [browser(), server()];
  // The answers come back in the wrong order when both claims are out at once.
  const { answer } = remote;
  let claims = 0;
  const slow = { answer: async (command, client) => {
    const said = answer(command, client);
    if (command === "claim" && (claims += 1) === 1) for (let turn = 0; turn < 50; turn += 1) await Promise.resolve();
    return said;
  } };
  let last = Promise.resolve();
  const lock = (run) => { last = last.then(run); return last; };
  const [one, two] = [page({ remote: slow, channel: open(), lock }), page({ remote: slow, channel: open(), lock })];
  const users = [one.place.start(), two.place.start()];
  await Promise.all(users);
  assert.equal(remote.by, two.client);
  assert.deepEqual([one.gate, two.gate], [AWAY, ""]);
});

test("presence goes out every 60 seconds and on focus; a lost place says so for 3 seconds, then signs out", async () => {
  const remote = server();
  const seen = page({ remote, local: storage({ "tt-cms-draft:news:a": "{}", "tt-cms-theme": "dark", "tt-cms-open": "{}", other: "1" }) });
  await seen.place.presence(); // focus before the place is held
  await seen.start();
  remote.calls.length = 0;
  mock.timers.tick(59_999);
  assert.deepEqual(remote.calls, []);
  mock.timers.tick(1);
  await answers();
  mock.timers.tick(60_000);
  await answers();
  await seen.place.presence();
  assert.deepEqual(remote.calls, ["presence", "presence", "presence"]);
  assert.equal(seen.gate, "");

  remote.down = "offline";
  await seen.place.presence();
  assert.equal(seen.gate, "", "no answer is no loss");
  remote.down = null;
  remote.by = "another machine";
  mock.timers.tick(60_000);
  await answers();
  assert.equal(seen.gate, MOVED);
  mock.timers.tick(2999);
  assert.equal(seen.went, null);
  mock.timers.tick(1);
  assert.equal(seen.went, LOGOUT);
  assert.deepEqual([seen.local.keys(), seen.tab.keys()], [["tt-cms-draft:news:a", "other"], []], "drafts stay, the rest goes");
  remote.calls.length = 0;
  mock.timers.tick(120_000);
  assert.deepEqual(remote.calls, [], "a page that left asks nothing");
});

test("a presence call says what is open and hands its answer on; one at a time, and the 60 seconds start again from it", async () => {
  const [remote, bodies, heard] = [server(), [], []];
  const place = createPlace({
    call: async (command, request) => {
      if (command === "presence") {
        bodies.push(request.body);
        assert.ok(request.timeout < 60_000, "a call that hangs ends before the next one is due");
      }
      return remote.answer(command, "one");
    },
    setClient: () => {}, channel: browser()(), lock: (run) => run(), tab: storage(), local: storage(), origin: "", gate: () => {}, go: () => {}, reload: () => {},
    watch: () => [{ type: "news", id: "a" }],
    heard: (answer) => heard.push(answer.error),
  });
  const started = place.start();
  mock.timers.tick(100);
  await started;
  mock.timers.tick(50_000);
  await Promise.all([place.presence(), place.presence()]);
  assert.deepEqual(bodies, [{ watch: [{ type: "news", id: "a" }] }]);
  mock.timers.tick(59_999);
  assert.equal(bodies.length, 1);
  remote.down = "offline";
  mock.timers.tick(1);
  await answers();
  assert.deepEqual([bodies.length, heard], [2, [null, "offline"]]);
});

test("Đăng xuất that lets the drafts go clears every key of the CMS but the drafts of others", async () => {
  // Another account that uses this browser, and a draft from before drafts had an account (nobody knows whose it is).
  const others = { "tt-cms-draft:fedcba9876543210:news:a": "{}", "tt-cms-draft:news:a": "{}", other: "1" };
  const mine = "tt-cms-draft:0123456789abcdef:news:a";
  const seen = page({ local: storage({ ...others, [mine]: "{}", "tt-cms-theme": "dark" }), tab: storage({ "tt-cms-client": "x" }) });
  await seen.start();
  seen.place.leave(false);
  assert.deepEqual([seen.local.keys(), seen.tab.keys(), seen.went], [Object.keys(others), [], LOGOUT]);
  seen.local.setItem(mine, "{}"); // written while the browser goes to the login page
  seen.place.clear();
  assert.deepEqual(seen.local.keys(), Object.keys(others));
});

test("a page that never learned its account clears no draft", () => {
  const seen = page({ local: storage({ "tt-cms-draft:0123456789abcdef:news:a": "{}", "tt-cms-theme": "dark" }) });
  seen.place.leave(false);
  assert.deepEqual(seen.local.keys(), ["tt-cms-draft:0123456789abcdef:news:a"]);
});

test("a page that goes away without signing out keeps everything", () => {
  const seen = page({ local: storage({ "tt-cms-draft:news:a": "{}" }) });
  seen.place.clear();
  assert.deepEqual(seen.local.keys(), ["tt-cms-draft:news:a"]);
});

test("a place taken by a tab of the same browser waits instead of signing both out", async () => {
  const [open, remote] = [browser(), server()];
  const first = page({ remote, channel: open() });
  await first.start();
  const second = page({ remote, channel: open() });
  await second.start();
  await second.place.take();
  assert.equal(first.gate, AWAY);
  first.place.moved();
  mock.timers.tick(120_000);
  assert.deepEqual([first.gate, first.went], [AWAY, null]);
  await first.place.take();
  assert.deepEqual([remote.by, first.reloads], [first.client, 1]);

  // The server's answer can come before the other tab's word: the sign-out under way stops.
  const third = page({ remote, channel: open() });
  remote.alive = false;
  await third.start();
  const fourth = page({ remote, channel: open() });
  await fourth.start();
  third.place.moved();
  assert.equal(third.gate, MOVED);
  await fourth.place.take();
  mock.timers.tick(3000);
  assert.deepEqual([third.gate, third.went], [AWAY, null]);
});

test("every command carries X-CMS-Client; 409 moved, 401 signed-out and an expired session are told apart", async (t) => {
  const sent = [];
  const heard = [];
  let answer;
  globalThis.window = new EventTarget();
  t.after(() => { delete globalThis.window; setClient(""); });
  t.mock.method(globalThis, "fetch", async (_url, init) => { sent.push(init.headers); return answer(); });
  globalThis.window.addEventListener(SESSION_EVENT, ({ detail }) => heard.push(detail));
  const says = (status, body) => { answer = () => Response.json(body, { status }); };

  says(200, {});
  await call("whoami");
  setClient("id");
  await call("whoami");
  await call("save", { body: {} });
  await call("upload-media", { upload: new Blob(["x"], { type: "image/png" }) });
  assert.deepEqual(sent, [{}, { "X-CMS-Client": "id" }, { "X-CMS-Client": "id", "Content-Type": "application/json" }, { "X-CMS-Client": "id", "Content-Type": "image/png" }]);

  for (const [status, error] of [[409, "moved"], [401, "signed-out"]]) {
    says(status, { error });
    assert.deepEqual(await call("save", { body: {} }), { status, error: "session", data: {} });
  }
  answer = () => new Response("<html>", { headers: { "Content-Type": "text/html" } });
  assert.equal((await call("save", { body: {} })).error, "session");
  assert.deepEqual(heard, ["moved", "signed-out", "session"]);
  answer = () => new Response("<html>", { status: 502, headers: { "Content-Type": "text/html" } });
  assert.equal((await call("presence", { body: {} })).error, "unavailable", "a gateway page is no lost session");
  says(409, { error: "version", current: { version: 2 } });
  assert.deepEqual(await call("save", { body: {} }), { status: 409, error: "version", data: { error: "version", current: { version: 2 } } });
  assert.equal(heard.length, 3, "a save conflict is not a lost place");
});

test("a call with a timeout ends as offline when no answer comes, or only half of one", async () => {
  mock.timers.reset(); // AbortSignal.timeout has its own clock
  const ends = (signal) => new Promise((_, reject) => { signal.addEventListener("abort", () => reject(signal.reason)); });
  const offline = { status: 0, error: "offline", data: {} };
  globalThis.fetch = (_url, { signal }) => ends(signal);
  const alive = setTimeout(() => {}, 5000); // that clock does not keep Node running
  assert.deepEqual(await call("presence", { body: {}, timeout: 20 }), offline);
  globalThis.fetch = async (_url, { signal }) => ({ ok: true, status: 200, type: "basic", headers: new Headers({ "Content-Type": "application/json" }), json: () => ends(signal) });
  assert.deepEqual(await call("presence", { body: {}, timeout: 20 }), offline);
  clearTimeout(alive);
});
