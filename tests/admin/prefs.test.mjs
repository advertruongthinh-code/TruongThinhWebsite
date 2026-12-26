// When the theme and the workspace layout go to the server (docs/designs/cms/cms-account.md R3, R4), with a fake server and a fake clock.
import assert from "node:assert/strict";
import test, { mock } from "node:test";
import { call, SESSION_EVENT } from "../../src/admin/api.js";
import { createPrefs } from "../../src/admin/app/prefs.ts";

const OK = { status: 200, error: null };
const layout = (left) => ({ v: 1, edges: { left } });
const settle = async () => { for (let turn = 0; turn < 20; turn += 1) await Promise.resolve(); };
const after = async (ms) => { mock.timers.tick(ms); await settle(); };
// `answers` are given in turn, then OK; `hold` keeps every answer until its `release`.
function page({ saved = { theme: "light", workspace: layout("open"), layouts: [] }, answers = [], hold = false } = {}) {
  const seen = { bodies: [], keepalive: [], refused: 0, release: [] };
  const prefs = createPrefs({
    send: async (body, keepalive) => {
      seen.bodies.push(structuredClone(body));
      seen.keepalive.push(keepalive);
      const answer = answers.shift() ?? OK;
      if (hold) await new Promise((resolve) => { seen.release.push(resolve); });
      return answer;
    },
    refused: () => { seen.refused += 1; },
  });
  prefs.start(saved);
  return { prefs, seen };
}

test.beforeEach(() => mock.timers.enable({ apis: ["setTimeout"] }));
test.afterEach(() => mock.timers.reset());

test("one save, 3 seconds after the last change, with only what changed", async () => {
  const { prefs, seen } = page();
  prefs.set("workspace", layout("strip"));
  await after(2900);
  prefs.set("workspace", layout("off"));
  await after(2900);
  assert.deepEqual(seen.bodies, []);
  await after(100);
  assert.deepEqual(seen.bodies, [{ workspace: layout("off") }]);
  prefs.set("workspace", layout("off"));
  await after(3000);
  prefs.set("workspace", layout("open"));
  prefs.set("workspace", layout("off")); // there and back
  await after(3000);
  assert.equal(seen.bodies.length, 1, "the server has it already");
  prefs.set("theme", "dark");
  await after(3000);
  assert.deepEqual(seen.bodies.at(-1), { theme: "dark" });
});

test("the first save of an account takes the theme on screen along", async () => {
  const { prefs, seen } = page({ saved: null });
  prefs.set("theme", "dark");
  prefs.set("workspace", layout("open"));
  await after(3000);
  assert.deepEqual(seen.bodies, [{ theme: "dark", workspace: layout("open") }]);
});

test("a page that goes away sends the rest at once, and outlives itself only under 60,000 bytes", async () => {
  const { prefs, seen } = page();
  prefs.flush(true);
  assert.deepEqual(seen.bodies, [], "nothing changed");
  prefs.set("workspace", layout("strip"));
  prefs.flush(true); // hidden
  prefs.flush(true); // then gone
  await settle();
  prefs.set("workspace", layout("ộ".repeat(20_000))); // 3 bytes each
  prefs.flush(true);
  await after(5000);
  assert.deepEqual([seen.bodies.length, seen.keepalive], [2, [true, false]]);
});

test("saves go one by one, so the last layout is the one that stays", async () => {
  const { prefs, seen } = page({ hold: true });
  prefs.set("workspace", layout("strip"));
  await after(3000);
  prefs.set("workspace", layout("off"));
  await after(3000);
  assert.equal(seen.bodies.length, 1, "the first is still out");
  seen.release[0]();
  await settle();
  assert.deepEqual(seen.bodies.map(({ workspace }) => workspace.edges.left), ["strip", "off"]);
});

test("a save sent while another is out, because the page may go away, goes once more when it stays", async () => {
  const { prefs, seen } = page({ hold: true });
  prefs.set("workspace", layout("strip"));
  await after(3000);
  prefs.set("workspace", layout("off"));
  prefs.flush(true); // hidden
  await settle();
  assert.equal(seen.bodies.length, 2);
  seen.release[1]();
  seen.release[0](); // the server may have taken the older one last
  await settle();
  await after(3000);
  seen.release[2]();
  await settle();
  await after(10_000);
  assert.deepEqual(seen.bodies.map(({ workspace }) => workspace.edges.left), ["strip", "off", "off"]);
});

test("a page that lost its place sends nothing more, also when it goes away or its last save fails late", async () => {
  const { prefs, seen } = page({ answers: [{ status: 503, error: "unavailable" }], hold: true });
  prefs.set("workspace", layout("strip"));
  await after(3000);
  prefs.set("workspace", layout("off"));
  prefs.stop();
  seen.release[0]();
  await settle();
  prefs.set("workspace", layout("open"));
  prefs.flush(true);
  await after(10_000);
  assert.deepEqual([seen.bodies.length, seen.refused], [1, 0]);
});

test("a failed save goes again with the next change; the person hears of it once until one goes through", async () => {
  const down = { status: 503, error: "unavailable" };
  const { prefs, seen } = page({ answers: [down, down, OK, down] });
  prefs.set("workspace", layout("strip"));
  await after(3000);
  prefs.set("theme", "dark");
  await after(3000);
  assert.deepEqual(seen.bodies.at(-1), { workspace: layout("strip"), theme: "dark" });
  assert.equal(seen.refused, 1);
  await prefs.flush();
  assert.equal(seen.bodies.length, 3);
  prefs.set("theme", "light");
  await after(3000);
  assert.equal(seen.refused, 2);
});

test("a layout the server cannot take is told once and not sent again", async () => {
  const { prefs, seen } = page({ answers: [{ status: 400, error: "workspace" }] });
  prefs.set("workspace", layout("strip"));
  await after(3000);
  await prefs.flush();
  prefs.set("workspace", null); // over the length limit
  await after(3000);
  assert.deepEqual([seen.bodies.length, seen.refused], [1, 1]);
});

test("no answer to a settings save opens the login gate; without a connection or a session nobody is told", async () => {
  const heard = [];
  globalThis.window = new EventTarget();
  globalThis.window.addEventListener(SESSION_EVENT, (event) => heard.push(event.detail));
  const fetched = [];
  const answers = [
    () => Response.json({ error: "moved" }, { status: 409 }),
    () => Response.json({ error: "signed-out" }, { status: 401 }),
    () => new Response("<html>", { headers: { "Content-Type": "text/html" } }),
    () => { throw new TypeError("Failed to fetch"); },
  ];
  const { fetch } = globalThis;
  globalThis.fetch = async (_url, init) => { fetched.push(init.keepalive); return answers.shift()(); };
  let refused = 0;
  const prefs = createPrefs({ send: (body, keepalive) => call("prefs-set", { body, quiet: true, keepalive }), refused: () => { refused += 1; } });
  prefs.start(null);
  prefs.set("theme", "dark");
  for (const last of [false, true, false, false]) await prefs.flush(last);
  assert.deepEqual([heard, refused, fetched], [[], 0, [true, true, true, true]]);
  await call("whoami").catch(() => {});
  globalThis.fetch = async () => Response.json({ error: "moved" }, { status: 409 });
  await call("save", { body: {} });
  assert.deepEqual(heard, ["moved"], "every other command still says so");
  globalThis.fetch = fetch;
  delete globalThis.window;
});

test("requests that outlive the page share the 64 KiB the browser gives them; the next one goes without", async () => {
  const seen = [];
  const answers = [];
  globalThis.fetch = (_url, { keepalive }) => new Promise((resolve) => { seen.push(keepalive); answers.push(() => resolve(Response.json({}))); });
  const send = (length) => call("draft-put", { body: { text: "x".repeat(length) }, keepalive: true });
  const first = [send(35_000), send(35_000), send(20_000)];
  assert.deepEqual(seen, [true, false, true]);
  answers.forEach((answer) => answer());
  await Promise.all(first);
  void send(50_000);
  assert.equal(seen.at(-1), true);
});
