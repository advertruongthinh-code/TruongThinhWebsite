// The drafts of an account between this machine and the server (docs/designs/cms/cms-account.md R5), with a fake server and a fake clock.
// Every test runs the editor's real session (src/cms/draft-session.ts) on top, because that is where typed text would get lost.
import assert from "node:assert/strict";
import test, { mock } from "node:test";
import { accountPrefix, createDraftSync } from "../../src/admin/app/draft-sync.ts";
import { createSession } from "../../src/cms/draft-session.ts";
import { route } from "../../src/worker/router.ts";
import { seededEnv } from "../worker/worker-env.mjs";

const ME = "0123456789abcdef";
const OFFLINE = { status: 0, error: "offline", data: {} };
const ok = (data) => ({ status: 200, error: null, data });
const refuse = (status, error, data = {}) => ({ status, error, data: { error, ...data } });

const browser = (values = {}) => {
  const map = new Map(Object.entries(values));
  return {
    limit: Infinity,
    get length() { return map.size; },
    key: (index) => [...map.keys()][index] ?? null,
    getItem: (key) => map.get(key) ?? null,
    setItem(key, value) { if (value.length > this.limit) throw new Error("QuotaExceededError"); map.set(key, value); },
    removeItem: (key) => map.delete(key),
    keys: () => [...map.keys()],
    draft: (id, account = ME) => JSON.parse(map.get(`${accountPrefix(account)}news:${id}`) ?? "null"),
  };
};

// The commands of src/worker/commands/ that touch a draft. A request takes effect when it arrives. `hold` keeps the answer back and `late`
// the request itself, both until release(command); `lose` drops the answer; `fail` answers without doing anything.
const newServer = () => {
  const records = new Map(["a", "b"].map((id) => [id, { version: 4, title: `Bài ${id}` }]));
  const drafts = new Map();
  const waiting = new Map();
  const server = { records, drafts, log: [], hold: new Set(), late: new Set(), lose: new Set(), fail: {}, ups: 0 };
  const wait = (command) => new Promise((resolve) => { waiting.set(command, [...waiting.get(command) ?? [], resolve]); });
  const page = (id, title) => ({ id, layout: "news-2-5", title: { vi: title, en: id }, cover: { mediaId: "m0" }, blocks: [] });
  const drop = (id, known) => {
    const now = drafts.get(id);
    if (!known || known.rev === now?.rev || known.puts.includes(now?.body.put)) drafts.delete(id);
  };
  const run = {
    get({ query: { id } }) {
      const { version, title } = records.get(id);
      const draft = drafts.get(id) ?? null;
      return ok({ type: "news", id, status: "published", version, pending: 0, data: page(id, title), updatedAt: "2026-12-26T01:00:00Z", updatedBy: "owner@x.vn", variants: [], media: {}, draft });
    },
    "draft-put"({ query: { id, rev, baseVersion }, body }) {
      const now = drafts.get(id);
      if (rev === 0 ? now : now?.rev !== rev) return refuse(409, "stale", { rev: now?.rev ?? 0 });
      drafts.set(id, { baseVersion, rev: rev + 1, updatedAt: 1_800_000_000, body });
      return ok({ rev: rev + 1 });
    },
    "draft-delete"({ body: { id, draft } }) {
      drop(id, draft);
      return ok({ ok: true });
    },
    "draft-list": () => ok([...drafts].map(([id, { body }]) => ({ type: "news", id, name: records.get(id).title, changes: body.changes, updatedAt: 1 }))),
    save({ body: { id, version, data, draft } }) {
      const record = records.get(id);
      if (record.version !== version) return refuse(409, "version", { current: { version: record.version, data: page(id, record.title), updatedBy: "owner@x.vn", updatedAt: "2026-12-26T02:00:00Z" } });
      records.set(id, { version: version + 1, title: data.title.vi });
      drop(id, draft);
      return ok({ version: version + 1, status: "published", missing: [], pending: 0 });
    },
  };
  return Object.assign(server, {
    async call(command, request = {}) {
      const { query, body } = structuredClone(request);
      const id = query?.id ?? body?.id;
      if (command === "draft-put") {
        server.log.push(`put ${id} ${query.rev} ${body.data.title.vi}`);
        server.keepalive = request.keepalive;
      } else if (command !== "get" && command !== "draft-list") server.log.push(`${command.replace("draft-", "")} ${id}`);
      if (server.late.has(command)) await wait(command);
      if (server.fail[command]) return server.fail[command];
      const answer = structuredClone(run[command]({ query, body }));
      const lost = server.lose.has(command);
      if (server.hold.has(command)) await wait(command);
      return lost ? OFFLINE : answer;
    },
    release(command, count = Infinity) { waiting.get(command)?.splice(0, count).forEach((go) => go()); },
    draft: (id) => drafts.get(id)?.body.data.title.vi,
  });
};

const settle = () => new Promise((resolve) => { setImmediate(resolve); });
const after = async (ms) => { mock.timers.tick(ms); await settle(); };
// One page of the editor in one browser.
const newPage = (server = newServer(), local = browser(), account = ME) => {
  const call = (...request) => (page.closed ? new Promise(() => {}) : server.call(...request)); // a closed page asks nothing more
  const drafts = createDraftSync({ call, storage: local });
  drafts.start(account);
  const session = createSession({ call, drafts });
  const page = {
    closed: false,
    server, local, drafts, session,
    open: (id) => session.open("news", id),
    type: (text) => session.mutate((s) => { s.data.title.vi = text; }, { group: "title.vi" }),
    title: () => session.state.data.title.vi,
    sync: (id) => drafts.sync(`news:${id}`),
    clash: (id) => drafts.clash(`news:${id}`),
  };
  return page;
};
const editing = async (...world) => {
  const page = newPage(...world);
  await page.open("a");
  return page;
};

test.beforeEach(() => mock.timers.enable({ apis: ["setTimeout", "Date"], now: 1_800_000_000_000 }));
test.afterEach(() => mock.timers.reset());

test("a change is on this machine at once, and on the server 3 seconds after the last one", async () => {
  const { server, local, type, sync } = await editing();
  type("M");
  assert.deepEqual([local.draft("a").data.title.vi, local.draft("a").rev, local.draft("a").dirty, sync("a")], ["M", 0, true, "waiting"]);
  await after(2000);
  type("Mới");
  await after(2999);
  assert.deepEqual(server.log, []);
  await after(1);
  assert.deepEqual(server.log, ["put a 0 Mới"]);
  assert.deepEqual([local.draft("a").rev, local.draft("a").dirty, sync("a"), server.keepalive], [1, false, "synced", true]);
  await after(120_000);
  assert.equal(server.log.length, 1, "nothing new, nothing sent");
});

test("typing without a pause still goes up every 30 seconds", async () => {
  const { server, type } = await editing();
  for (let second = 1; second <= 62; second += 1) {
    type(`Chữ ${second}`);
    await after(1000);
  }
  assert.deepEqual(server.log, ["put a 0 Chữ 30", "put a 1 Chữ 60"]);
});

test("a failed put goes again after 10, 30, 60 and 60 seconds; typing does not put it off, and online sends it at once", async () => {
  const { server, drafts, type, sync } = await editing();
  server.fail["draft-put"] = OFFLINE;
  type("Mới");
  await after(3000);
  for (const [wait, sent] of [[9999, 1], [1, 2], [29_999, 2], [1, 3], [59_999, 3], [1, 4], [59_000, 4], [1000, 5]]) {
    type(`Mới ${wait}`);
    await after(wait);
    assert.equal(server.log.length, sent, `after ${wait} ms`);
  }
  assert.equal(sync("a"), "waiting");
  server.fail = {};
  await drafts.flush(); // online
  assert.deepEqual([server.log.length, server.draft("a"), sync("a")], [6, "Mới 1000", "synced"]);
  type("Nữa");
  await after(3000);
  assert.equal(server.draft("a"), "Nữa", "the short wait is back");
});

test("429 and 503 are tried again; a missing record waits for the next change", async () => {
  for (const [answer, again] of [[refuse(429, "unavailable"), true], [refuse(503, "unavailable"), true], [refuse(404, "not-found"), false], [refuse(409, "limit"), false]]) {
    const { server, local, drafts, type } = await editing();
    server.fail["draft-put"] = answer;
    type("Mới");
    await after(3000);
    await after(10_000);
    assert.equal(server.log.length, again ? 2 : 1, answer.error);
    assert.deepEqual([local.draft("a").data.title.vi, drafts.unsynced()], ["Mới", 1]);
    type("Mới hơn");
    await after(30_000);
    assert.equal(server.log.length, again ? 3 : 2);
  }
});

test("a draft over the number the account may have says so, until the server takes it", async () => {
  const { server, type, sync } = await editing();
  server.fail["draft-put"] = refuse(409, "limit");
  type("Mới");
  await after(3000);
  assert.equal(sync("a"), "full");
  server.fail = {};
  type("Mới hơn");
  await after(30_000);
  assert.equal(sync("a"), "synced");
});

test("a draft too large for the server stays here, says so, and goes up once it is smaller", async () => {
  const { server, local, type, sync } = await editing();
  server.fail["draft-put"] = refuse(413, "too large");
  type("Dài ".repeat(50));
  await after(3000);
  assert.deepEqual([sync("a"), local.draft("a").dirty], ["large", true]);
  type("Dài ".repeat(60));
  await after(60_000);
  assert.equal(server.log.length, 1, "a larger one is not even sent");
  server.fail = {};
  type("Ngắn");
  await after(3000);
  assert.deepEqual([server.draft("a"), sync("a")], ["Ngắn", "synced"]);
});

test("a request over 60,000 bytes does not ask to outlive its page", async () => {
  const { server, type } = await editing();
  type("ộ".repeat(20_000)); // 3 bytes each
  await after(3000);
  assert.equal(server.keepalive, false);
});

test("a put answered after another record was opened touches only its own draft", async () => {
  const { server, local, open, type, title, sync } = await editing();
  server.hold.add("draft-put");
  type("A của tôi");
  await after(3000);
  await open("b");
  type("B của tôi");
  server.release("draft-put");
  await settle();
  assert.deepEqual([title(), sync("a"), sync("b"), local.draft("a").rev, local.draft("b").rev], ["B của tôi", "synced", "waiting", 1, 0]);
  await after(3000);
  server.release("draft-put");
  await settle();
  assert.deepEqual([server.draft("a"), server.draft("b")], ["A của tôi", "B của tôi"]);
});

test("a record left before its 3 seconds are over still goes up", async () => {
  const { server, open, type } = await editing();
  type("A của tôi");
  await open("b");
  await after(3000);
  assert.deepEqual(server.log, ["put a 0 A của tôi"]);
});

test("text typed while a put is out goes up next, one request at a time", async () => {
  const { server, local, type, sync } = await editing();
  server.hold.add("draft-put");
  type("Một");
  await after(3000);
  type("Hai");
  await after(40_000);
  assert.equal(server.log.length, 1);
  server.release("draft-put");
  await settle();
  assert.deepEqual([local.draft("a").data.title.vi, local.draft("a").rev, local.draft("a").dirty, sync("a")], ["Hai", 1, true, "waiting"]);
  server.hold.clear();
  await after(3000);
  assert.deepEqual([server.log.at(-1), sync("a")], ["put a 1 Hai", "synced"]);
});

test("Lưu waits for the put that is out and takes the waiting one away", async () => {
  const { server, local, session, type, sync } = await editing();
  server.hold.add("draft-put");
  type("Một");
  await after(3000);
  type("Hai");
  const saving = session.save();
  await after(60_000);
  assert.deepEqual(server.log, ["put a 0 Một"], "no save beside a put");
  type("Ba"); // while Lưu waits
  server.release("draft-put");
  assert.equal((await saving).kind, "saved");
  assert.deepEqual([server.log, server.records.get("a").title, server.draft("a")], [["put a 0 Một", "save a"], "Hai", undefined]);
  assert.deepEqual([local.draft("a").data.title.vi, local.draft("a").baseVersion, local.draft("a").rev, sync("a")], ["Ba", 5, 0, "waiting"]);
  server.hold.clear();
  await after(3000);
  assert.deepEqual([server.log.at(-1), server.draft("a")], ["put a 0 Ba", "Ba"]);
});

test("nothing goes up during or after a save that took it all; a refused save lets the draft go on", async () => {
  const { server, local, session, type, sync } = await editing();
  type("Một");
  await after(3000);
  type("Hai");
  server.hold.add("save");
  let saving = session.save();
  await after(60_000);
  server.release("save");
  await saving;
  await after(60_000);
  assert.deepEqual([server.log, local.keys(), sync("a")], [["put a 0 Một", "save a"], [], null]);

  server.fail.save = refuse(503, "unavailable");
  type("Ba");
  saving = session.save();
  assert.equal((await saving).kind, "retry");
  await after(3000);
  assert.deepEqual([server.draft("a"), sync("a")], ["Ba", "synced"]);
  await session.save();
  await after(60_000);
  assert.equal(server.log.filter((line) => line.startsWith("put")).length, 2, "a refused save changes no draft");
});

test("a save whose answer is lost: the draft goes up again without a question", async () => {
  const { server, session, type, sync, clash } = await editing();
  type("Một");
  await after(3000);
  server.lose.add("save");
  assert.equal((await session.save()).kind, "retry");
  type("Hai");
  await after(3000);
  assert.deepEqual([server.draft("a"), sync("a"), clash("a")], ["Hai", "synced", null]);
});

for (const [what, command, start] of [
  ["save", "save", (page) => page.session.save()],
  ["Bỏ nháp", "draft-delete", (page) => { page.session.discard(); page.drafts.flush(); }],
]) {
  test(`a ${what} of a closed page that arrives late never drops the newer draft`, async () => {
    const page = await editing();
    const { server, local } = page;
    page.type("Một");
    await after(3000);
    server.late.add(command);
    void start(page);
    await settle();
    Object.assign(page, { closed: true }).drafts.stop();
    server.late.clear();
    const next = await editing(server, local);
    next.type("Hai");
    await after(3000);
    assert.equal(server.draft("a"), "Hai");
    server.release(command);
    await settle();
    assert.equal(server.draft("a"), "Hai");
    assert.equal((await editing(server, browser())).title(), "Hai");
  });
}

test("a save answered after another record was opened keeps what was typed after it", async () => {
  const { server, local, session, open, type, title } = await editing();
  server.hold.add("save");
  type("Một");
  const saving = session.save();
  type("Hai");
  await open("b");
  type("B của tôi");
  server.release("save");
  await saving;
  assert.deepEqual([title(), local.draft("a").data.title.vi, local.draft("a").baseVersion], ["B của tôi", "Hai", 5]);
  await after(3000);
  assert.deepEqual([server.draft("a"), server.draft("b")], ["Hai", "B của tôi"]);
});

test("Bỏ nháp while a put is out drops the draft on the server too, and no answer brings it back", async () => {
  const { server, local, session, open, type, title, sync } = await editing();
  server.hold.add("draft-put");
  type("Bỏ đi");
  await after(3000);
  session.discard();
  await open("a"); // this answer still has the draft
  assert.deepEqual([title(), session.state.changes, sync("a"), local.draft("a").data], ["Bài a", 0, null, undefined], "only the drop is still here, for the server");
  server.release("draft-put");
  await settle();
  server.hold.add("get");
  const opening = open("a"); // read before the delete, answered after it
  await after(3000);
  assert.deepEqual([server.log.at(-1), server.draft("a")], ["delete a", undefined]);
  server.release("get");
  await opening;
  assert.deepEqual([title(), session.state.changes], ["Bài a", 0]);
});

test("Bỏ nháp without a connection, then a reload: the draft stays gone, here and on the server", async () => {
  const { server, local, drafts, session, type } = await editing();
  type("Bỏ đi");
  await after(3000);
  Object.assign(server.fail, { "draft-delete": OFFLINE });
  session.discard();
  await drafts.flush();
  drafts.stop();
  server.fail = {};
  const next = newPage(server, local);
  await next.drafts.load();
  assert.deepEqual(next.drafts.list().rows, []);
  await next.open("a");
  assert.deepEqual([next.title(), next.session.state.changes], ["Bài a", 0]);
  await after(3000);
  assert.deepEqual([server.draft("a"), local.keys()], [undefined, []]);
});

test("a drop from before a reload never takes the newer draft of another machine", async () => {
  for (const opens of [true, false]) {
    const { server, local, drafts, session, type } = await editing();
    type("Bỏ đi");
    await after(3000);
    server.fail["draft-delete"] = OFFLINE;
    session.discard();
    await drafts.flush();
    drafts.stop();
    server.fail = {};
    const other = await editing(server);
    other.type("Sửa tiếp ở máy kia");
    await after(3000);
    other.drafts.stop();
    const next = newPage(server, local);
    if (opens) await next.open("a");
    await after(3000);
    assert.deepEqual([server.draft("a"), next.drafts.list().rows.map(({ id }) => id)], ["Sửa tiếp ở máy kia", ["a"]]);
    if (opens) assert.equal(next.title(), "Sửa tiếp ở máy kia");
    next.drafts.stop();
  }
});

test("a delete that fails goes again, and text typed after it wins", async () => {
  const { server, session, open, type, title } = await editing();
  type("Một");
  await after(3000);
  server.fail["draft-delete"] = OFFLINE;
  session.discard();
  await open("a");
  await after(3000);
  assert.deepEqual([server.draft("a"), title()], ["Một", "Bài a"]);
  server.fail = {};
  type("Hai");
  await after(10_000);
  assert.deepEqual([server.log.at(-1), server.draft("a")], ["put a 1 Hai", "Hai"]);
});

test("undo back to the saved text takes the draft off the server; without a draft there it sends nothing", async () => {
  const { server, session, type, sync } = await editing();
  type("Một");
  session.undo();
  await after(60_000);
  assert.deepEqual([server.log, sync("a")], [[], null]);
  type("Hai");
  await after(3000);
  session.undo();
  await after(3000);
  assert.deepEqual([server.log, server.draft("a")], [["put a 0 Hai", "delete a"], undefined]);
});

test("another browser of the same account shows the draft and goes on from it", async () => {
  const { server, session, type } = await editing();
  session.addMediaRecord({ id: "m9", width: 100, height: 80, altVi: "a", altEn: "a" });
  session.mutate((s) => { s.data.cover = { mediaId: "m9" }; });
  type("Từ máy một");
  await after(3000);
  const other = await editing(server);
  assert.deepEqual([other.title(), other.session.state.changes, other.session.state.mediaById.get("m9").width, other.sync("a")], ["Từ máy một", 2, 100, "synced"]);
  other.type("Từ máy hai");
  await after(3000);
  assert.deepEqual([server.log.at(-1), other.clash("a")], ["put a 1 Từ máy hai", null]);
});

// This machine has "Của máy này" on rev 1 that never went up; the server has "Của máy kia" on rev 2.
const twoDrafts = async () => {
  const { server, local, drafts, type } = await editing();
  type("Đầu");
  await after(3000);
  server.fail["draft-put"] = OFFLINE;
  type("Của máy này");
  await after(3000);
  drafts.stop();
  server.fail = {};
  const other = await editing(server);
  other.type("Của máy kia");
  await after(3000);
  other.drafts.stop();
  server.log.length = 0;
  return { server, local };
};

test("two drafts: nothing is written over until the person chooses, also when the record is not open", async () => {
  for (const wait of [0, 3000]) { // asked by the answer of get, or by the put that goes up on its own
    const { server, local } = await twoDrafts();
    const page = newPage(server, local);
    await after(wait);
    await page.open("a");
    assert.deepEqual([page.title(), page.clash("a").server.body.data.title.vi, page.sync("a")], ["Của máy này", "Của máy kia", "clash"]);
    page.type("Của máy này, thêm");
    await page.drafts.flush();
    await after(120_000);
    assert.equal(server.draft("a"), "Của máy kia");
    assert.equal((await page.session.save()).kind, "conflict");
    assert.deepEqual([server.records.get("a").title, server.draft("a"), page.drafts.unsynced()], ["Bài a", "Của máy kia", 1], "a save would drop the other draft");
    assert.equal(local.draft("a").data.title.vi, "Của máy này, thêm");
  }
});

test("Giữ bản trên máy này writes over the other draft, Lấy bản trên server takes it", async () => {
  let { server, local } = await twoDrafts();
  let page = await editing(server, local);
  await page.session.resolveDraft("keep");
  await settle();
  assert.deepEqual([server.draft("a"), page.title(), page.sync("a"), page.clash("a")], ["Của máy này", "Của máy này", "synced", null]);

  ({ server, local } = await twoDrafts());
  page = await editing(server, local);
  server.fail.get = OFFLINE;
  assert.ok((await page.session.resolveDraft("take")).error);
  assert.deepEqual([page.title(), local.draft("a").data.title.vi, page.sync("a")], ["Của máy này", "Của máy này", "clash"], "without a connection both stay");
  server.fail = {};
  await page.session.resolveDraft("take");
  assert.deepEqual([page.title(), local.draft("a").data.title.vi, page.sync("a"), page.session.canUndo()], ["Của máy kia", "Của máy kia", "synced", false]);
  page.type("Của máy kia, thêm");
  await after(3000);
  assert.equal(server.draft("a"), "Của máy kia, thêm");
});

test("Bỏ nháp between two drafts drops only the one of this machine", async () => {
  const { server, local } = await twoDrafts();
  const page = await editing(server, local);
  await page.drafts.load();
  page.session.discard();
  assert.deepEqual(page.drafts.list().rows.map(({ id, sync }) => [id, sync]), [["a", "synced"]], "the other one is still listed");
  await page.open("a");
  await after(60_000);
  assert.deepEqual([page.title(), server.draft("a"), server.log], ["Của máy kia", "Của máy kia", []]);
});

test("a save that waits for a put finds the other draft and does not drop it", async () => {
  const { server, local } = await twoDrafts();
  const page = newPage(server, local);
  server.hold.add("draft-put");
  await after(3000); // the draft goes up by itself; the answer will be "stale"
  server.late.add("get");
  const opening = page.open("a");
  // The record is on screen before the second get, which the stale answer asks for.
  server.release("get");
  await opening;
  server.late.clear();
  const saving = page.session.save();
  server.release("draft-put");
  assert.equal((await saving).kind, "conflict");
  assert.deepEqual([server.records.get("a").title, server.draft("a")], ["Bài a", "Của máy kia"]);
});

test("a put whose answer never came is no other draft: the page, or the next one, goes on without a question", async () => {
  const { server, local, drafts, type, clash } = await editing();
  server.lose.add("draft-put");
  type("Một");
  await after(3000);
  type("Hai");
  server.lose.clear();
  await after(10_000);
  assert.deepEqual([server.draft("a"), clash("a")], ["Hai", null], "the put after it knows the first one as its own");
  server.lose.add("draft-put");
  type("Ba");
  await after(3000);
  drafts.stop(); // the page is closed with "Ba" on its way and "Bốn" only here
  local.setItem(`${accountPrefix(ME)}news:a`, JSON.stringify({ ...local.draft("a"), data: { ...local.draft("a").data, title: { vi: "Bốn", en: "a" } } }));
  server.lose.clear();
  const next = await editing(server, local);
  assert.deepEqual([next.title(), next.clash("a")], ["Bốn", null]);
  await after(3000);
  assert.deepEqual([server.draft("a"), next.sync("a")], ["Bốn", "synced"]);
});

test("a dirty draft of an earlier page goes up by itself, also when its record is not opened", async () => {
  const { server, local, drafts, type } = await editing();
  server.fail["draft-put"] = OFFLINE;
  type("Chưa gửi");
  await after(3000);
  drafts.stop();
  server.fail = {};
  const next = newPage(server, local);
  assert.deepEqual(next.drafts.list().rows, [{ type: "news", id: "a", name: "Chưa gửi", changes: 1, sync: "waiting" }]);
  await after(3000);
  assert.deepEqual([server.draft("a"), next.sync("a")], ["Chưa gửi", "synced"]);
});

test("a copy the server has is only a copy: saved or changed elsewhere, the server's word counts", async () => {
  const { server, local, drafts, type } = await editing();
  type("Đã lên server");
  await after(3000);
  drafts.stop();
  const other = await editing(server);
  other.type("Sửa tiếp ở máy kia");
  await after(3000);
  let next = newPage(server, local);
  await next.drafts.load();
  await next.open("a");
  assert.deepEqual([next.title(), next.clash("a")], ["Sửa tiếp ở máy kia", null]);
  next.drafts.stop();
  await other.session.save();
  next = newPage(server, local);
  await next.drafts.load();
  assert.deepEqual(next.drafts.list().rows, []);
  await next.open("a");
  assert.deepEqual([next.title(), next.session.state.changes, local.keys()], ["Sửa tiếp ở máy kia", 0, []]);
});

test("an unsent draft of a record saved elsewhere is kept, and the version dialog asks", async () => {
  const { server, local, drafts, type } = await editing();
  type("Đầu");
  await after(3000);
  server.fail["draft-put"] = OFFLINE;
  type("Chưa gửi");
  drafts.stop();
  server.fail = {};
  const other = await editing(server);
  await other.session.save();
  const next = await editing(server, local);
  assert.deepEqual([next.title(), next.clash("a"), next.session.state.conflict.current.version], ["Chưa gửi", null, 5]);
  await next.session.resolve("take");
  await after(3000);
  assert.deepEqual([next.title(), server.draft("a"), local.keys()], ["Đầu", undefined, []]);
});

test("a page that lost its place writes nothing more, here or on the server, whatever its put answers", async () => {
  for (const command of ["hold", "late"]) {
    const { server, local, drafts, type } = await editing();
    server[command].add("draft-put");
    type("Cũ");
    await after(3000);
    drafts.stop();
    server[command].clear();
    const next = newPage(server, local);
    const opening = next.open("a");
    server.release("draft-put");
    await opening;
    next.type("Mới ở trang kia");
    const kept = local.draft("a").data.title.vi;
    await settle();
    type("Gõ sau khi mất chỗ");
    await drafts.flush();
    assert.deepEqual([kept, local.draft("a").data.title.vi, next.clash("a")], ["Mới ở trang kia", "Mới ở trang kia", null], command);
    await after(120_000);
    assert.equal(server.draft("a"), "Mới ở trang kia", command);
    assert.ok(!server.log.some((line) => line.includes("Gõ sau")));
  }
});

test("Đăng xuất during a put sends the rest and counts only what the server does not have", async () => {
  const { server, drafts, open, type } = await editing();
  server.hold.add("draft-put");
  type("A một");
  await after(3000);
  type("A hai");
  await open("b");
  type("B một");
  assert.equal(drafts.unsynced(), 2);
  const flushed = drafts.flush();
  await settle();
  server.release("draft-put");
  await settle();
  server.release("draft-put");
  await flushed;
  assert.deepEqual([server.draft("a"), server.draft("b"), drafts.unsynced()], ["A hai", "B một", 0]);
  server.fail["draft-put"] = OFFLINE;
  type("B hai");
  await drafts.flush();
  assert.equal(drafts.unsynced(), 1);
});

test("the drafts of another account are not listed, read, sent or cleared; only copies the server has go", async () => {
  const theirs = "fedcba9876543210";
  const old = JSON.stringify({ baseVersion: 4, data: { title: { vi: "Nháp kiểu cũ" } }, changes: 1 });
  const local = browser({ "tt-cms-draft:news:a": old });
  const server = newServer();
  const first = await editing(server, local, theirs);
  first.type("Đã lên server");
  await after(3000);
  server.fail["draft-put"] = OFFLINE;
  await first.open("b");
  first.type("Chưa lên server");
  first.drafts.stop();
  server.fail = {};
  server.drafts.clear(); // of the other account
  server.log.length = 0;
  const mine = await editing(server, local);
  assert.deepEqual([mine.title(), mine.drafts.list().rows, mine.drafts.unsynced()], ["Bài a", [], 0]);
  await after(120_000);
  assert.deepEqual(server.log, []);
  assert.deepEqual([local.draft("a", theirs), local.draft("b", theirs).data.title.vi], [null, "Chưa lên server"]);
  assert.equal(local.getItem("tt-cms-draft:news:a"), old, "a draft from before drafts had an account stays where it is");
  mine.drafts.stop();
  const back = await editing(server, local, theirs);
  await back.open("b");
  assert.equal(back.title(), "Chưa lên server");
});

test("with a full browser storage the text still reaches the server and survives another record", async () => {
  const { server, local, session, open, type, title, drafts } = await editing();
  local.limit = 10;
  type("Chỉ có trên màn hình");
  assert.equal(session.state.storageFull, true);
  await open("b");
  await open("a");
  assert.equal(title(), "Chỉ có trên màn hình");
  assert.equal(drafts.unsynced(), 1);
  await after(3000);
  assert.deepEqual([server.draft("a"), drafts.unsynced()], ["Chỉ có trên màn hình", 0]);
});

test("the list has the drafts of the server and of this machine; a failed list says so and is asked again", async () => {
  const { server, drafts, open, type, session } = await editing();
  server.drafts.set("b", { baseVersion: 4, rev: 3, updatedAt: 1, body: { baseVersion: 4, changes: 2, data: { title: { vi: "Tên trong nháp" } } } });
  server.fail["draft-list"] = OFFLINE;
  type("Của tôi");
  await drafts.load();
  assert.deepEqual([drafts.list().failed, drafts.list().rows.map(({ id }) => id)], [true, ["a"]]);
  server.fail = {};
  await drafts.load();
  assert.deepEqual(drafts.list().rows.map(({ id, name, changes, sync }) => [id, name, changes, sync]), [["b", "Bài b", 2, "synced"], ["a", "Của tôi", 1, "waiting"]]);
  assert.equal(drafts.list(), drafts.list(), "the same answer until something changes");
  drafts.write("news:b", null); // "Bỏ nháp" of a record that was never opened here
  await after(3000);
  assert.deepEqual([drafts.list().rows.map(({ id }) => id), server.draft("b")], [["a"], undefined]);
  await session.save();
  await open("a");
  assert.deepEqual(drafts.list().rows, []);
});

test("Bỏ nháp before the two drafts were compared drops only the one of this machine, and the list shows the other", async () => {
  const { server, local } = await twoDrafts();
  const { drafts } = newPage(server, local);
  await drafts.load();
  drafts.write("news:a", null);
  await drafts.flush();
  assert.deepEqual([server.draft("a"), local.draft("a"), drafts.list().rows.length], ["Của máy kia", null, 1]);
});

test("a save after Bỏ nháp that could not read the record again keeps the other draft", async () => {
  const { server, local } = await twoDrafts();
  const { session, open, type, clash } = await editing(server, local);
  assert.ok(clash("a"));
  session.discard();
  server.fail.get = OFFLINE;
  await open("a");
  server.fail = {};
  type("Mới");
  assert.equal((await session.save()).kind, "saved");
  assert.deepEqual([server.records.get("a").title, server.draft("a")], ["Mới", "Của máy kia"]);
});

test("with a full browser storage the older text of this machine does not come back as a second draft", async () => {
  const { server, local, drafts, type } = await editing();
  type("Cũ");
  local.limit = 10;
  type("Mới nhất");
  await after(3000);
  drafts.stop();
  const next = await editing(server, local);
  assert.deepEqual([next.title(), next.clash("a")], ["Mới nhất", null]);
});

test("a long time offline after a lost answer ends without a question", async () => {
  const { server, type, clash, drafts } = await editing();
  server.lose.add("draft-put");
  type("Một");
  await after(3000);
  server.lose.clear();
  server.fail["draft-put"] = OFFLINE;
  for (let minute = 0; minute < 25; minute += 1) await after(60_000);
  type("Hai");
  server.fail = {};
  await drafts.flush();
  assert.deepEqual([server.draft("a"), clash("a")], ["Hai", null]);
});

test("the real Worker takes the draft, gives it to another browser and drops it with the save", async () => {
  const { env, one } = seededEnv();
  const { id } = one("SELECT id FROM records WHERE type = 'news' AND status = 'published' ORDER BY position LIMIT 1");
  const call = async (command, { query = {}, body } = {}) => {
    const origin = "http://127.0.0.1:8787";
    const init = body && { method: "POST", headers: { "Content-Type": "application/json", Origin: origin }, body: JSON.stringify(body) };
    const response = await route(new Request(`${origin}/api/admin/${command}?${new URLSearchParams(query)}`, init), env, { waitUntil() {} });
    const data = await response.json();
    return { status: response.status, error: response.ok ? null : data.error, data };
  };
  const start = async () => {
    const page = newPage({ call });
    await page.open(id);
    return page;
  };
  // D1 answers later than one turn of the loop.
  const until = async (done) => { for (let turn = 0; turn < 200 && !done(); turn += 1) await settle(); };
  const page = await start();
  page.type("Nháp thật");
  mock.timers.tick(3000);
  await until(() => page.sync(id) === "synced");
  const other = await start();
  assert.deepEqual([other.title(), other.session.state.changes, other.sync(id)], ["Nháp thật", 1, "synced"]);
  assert.equal((await other.session.save()).kind, "saved");
  assert.deepEqual((await call("draft-list")).data, []);
});

// Random orders of everything above on one machine: whatever happens, the last text typed in a record is saved, on the server or here.
test("no order of events loses the last text of a record", async () => {
  for (let seed = 1; seed <= 400; seed += 1) {
    let state = seed;
    const pick = (list) => { state = (state * 48_271) % 2_147_483_647; return list[state % list.length]; };
    const server = newServer();
    const local = browser();
    let page = await editing(server, local);
    const last = { a: "Bài a", b: "Bài b" };
    const steps = [];
    // An undo back to the saved text leaves nothing unsaved to look for.
    const shown = () => { if (page.session.state.record) last[page.session.state.record.id] = page.session.state.changes ? page.title() : null; };
    const places = (id) => [server.records.get(id).title, server.draft(id), local.draft(id)?.data?.title.vi];
    const commands = ["draft-put", "draft-delete", "save", "get"];
    const reload = async () => {
      page.closed = true;
      page.drafts.stop();
      page = newPage(server, local);
      void page.open("a");
      await settle();
    };
    const step = {
      type: () => { if (page.session.state.record) { page.type(`Chữ ${steps.length}`); shown(); } },
      undo: () => { if (page.session.state.record) { page.session.undo(); shown(); } },
      wait: () => after(pick([500, 3000, 10_000, 30_000])),
      open: () => { void page.open(pick(["a", "b"])); return settle(); },
      save: () => { if (page.session.state.changes) void page.session.save(); return settle(); },
      keep: async () => {
        if (page.session.state.conflict) void page.session.resolve("keep");
        else if (page.session.state.record) await page.session.resolveDraft("keep");
        await settle();
      },
      hold: () => { server[pick(["hold", "late"])].add(pick(commands)); },
      lose: () => { server.lose.add(pick(commands)); },
      fail: () => { server.fail[pick(commands)] = OFFLINE; },
      heal: async () => {
        for (const set of [server.hold, server.late, server.lose]) set.clear();
        server.fail = {};
        for (const command of commands) server.release(command);
        await settle();
      },
      hide: () => { void page.drafts.flush(); return settle(); },
      reload,
    };
    const check = () => {
      for (const id of ["a", "b"]) assert.ok(last[id] === null || places(id).includes(last[id]), `seed ${seed}, ${id}: "${last[id]}" is not in ${JSON.stringify(places(id))} after ${steps.join(" ")}`);
    };
    for (let turn = 0; turn < 40; turn += 1) {
      const name = pick(["type", "type", "type", "undo", "wait", "wait", "open", "save", "keep", "hold", "lose", "fail", "heal", "heal", "hide", "reload"]);
      steps.push(name);
      await step[name]();
      check();
    }
    // Everything back to normal: the next page shows the text, and the server gets it.
    for (let turn = 0; turn < 3; turn += 1) await step.heal();
    await reload();
    for (const id of ["a", "b"]) {
      await page.open(id);
      assert.equal(page.title(), last[id] ?? page.title(), `seed ${seed}, ${id} after ${steps.join(" ")}`);
      // A put of a closed page may land after a save: then the server has an older text, and the person is asked.
      if (page.clash(id)) await page.session.resolveDraft("keep");
    }
    await after(60_000);
    await after(60_000);
    assert.equal(page.drafts.unsynced(), 0, `seed ${seed}`);
    page.drafts.stop();
  }
});
