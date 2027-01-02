import assert from "node:assert/strict";
import test, { mock } from "node:test";
import { accountPrefix, createDraftSync } from "../../src/admin/app/draft-sync.ts";
import { createSession as sessionOn, recordKey, wireData } from "../../src/cms/draft-session.ts";

// The session on the real drafts of one account. The clock stands still, so none of them goes to the server here: that is in
// tests/admin/draft-sync.test.mjs.
const ACCOUNT = "0123456789abcdef";
const draftKey = (type, id) => accountPrefix(ACCOUNT) + recordKey(type, id);
const draftsOf = (call, storage) => {
  const drafts = createDraftSync({ call, storage });
  drafts.start(ACCOUNT);
  return drafts;
};
const createSession = ({ call, storage, now }) => sessionOn({ call, drafts: draftsOf(call, storage), now });
const listDrafts = (storage) => draftsOf(async () => {}, storage).list().rows.map(({ type, id, name, changes }) => ({ type, id, name, changes }));
test.beforeEach(() => mock.timers.enable({ apis: ["setTimeout"] }));
test.afterEach(() => mock.timers.reset());

const memory = (limit = Infinity) => {
  const map = new Map();
  return {
    limit,
    get length() { return map.size; },
    key: (index) => [...map.keys()][index],
    getItem: (key) => map.get(key) ?? null,
    setItem(key, value) { if (value.length > this.limit) throw Object.assign(new Error("full"), { name: "QuotaExceededError" }); map.set(key, value); },
    removeItem: (key) => map.delete(key),
  };
};
const page = (extra = {}) => ({ id: "bai", layout: "news-2-5", title: { vi: "Bài", en: "Post" }, cover: { mediaId: "m0", crop: [0, 0, 10, 10], src: "/a.webp", width: 10, height: 10 }, blocks: [], ...extra });
const record = (data, version = 4) => ({ type: "news", id: "bai", status: "published", version, pending: 0, data, updatedAt: "2026-11-28T01:00:00Z", updatedBy: "owner@x.vn", variants: [], media: {} });
// A fake admin API: get answers `got`, save answers the next of `saves`.
const fake = (got, ...saves) => {
  const calls = [];
  const call = async (command, args) => {
    calls.push([command, args]);
    if (command === "get") return { status: 200, error: null, data: structuredClone(got.current) };
    const next = saves.shift();
    return next.error ? { status: next.status, error: next.error, data: next.body ?? {} } : { status: next.status, error: null, data: next.body };
  };
  return { call, calls };
};
const open = async (api, storage = memory()) => {
  const session = createSession({ call: api.call, storage });
  await session.open("news", "bai");
  return { session, storage };
};

test("typing in one field is one undo step and one change; another field is another", async () => {
  const api = fake({ current: record(page()) });
  const { session } = await open(api);
  let clock = 0;
  const timed = createSession({ call: api.call, storage: memory(), now: () => clock });
  await timed.open("news", "bai");
  for (const text of ["a", "ab", "abc"]) { clock += 100; timed.mutate((s) => { s.data.title.vi = text; }, { group: "title.vi" }); }
  assert.equal(timed.state.changes, 1);
  timed.mutate((s) => { s.data.title.en = "x"; }, { group: "title.en" });
  assert.equal(timed.state.changes, 2);
  timed.undo();
  assert.equal(timed.state.data.title.en, "Post");
  timed.undo();
  assert.equal(timed.state.data.title.vi, "Bài");
  assert.equal(timed.state.changes, 0);
  assert.equal(session.canUndo(), false);
  // The user left the text and came back to it at once: what is typed then goes alone.
  for (const text of ["a", "ab"]) {
    timed.mutate((state) => { state.data.title.vi = text; }, { group: "title.vi" });
    timed.endStep();
  }
  timed.undo();
  assert.equal(timed.state.data.title.vi, "a");
});

test("redo takes back an undo, each step of it, until something else is edited", async () => {
  const { session } = await open(fake({ current: record(page()) }));
  const title = (vi) => session.mutate((s) => { s.data.title.vi = vi; });
  const now = () => [session.state.data.title.vi, session.state.changes];
  title("a");
  title("b");
  assert.equal(session.redo(), false);
  session.undo();
  session.undo();
  assert.deepEqual(now(), ["Bài", 0]);
  session.redo();
  assert.deepEqual(now(), ["a", 1]);
  session.redo();
  assert.deepEqual(now(), ["b", 2]);
  session.undo();
  title("c");
  assert.equal(session.redo(), false, "the steps after an undo go with the next edit");
  session.undo();
  assert.deepEqual(now(), ["a", 1]);
});

test("a change is a draft on this machine, shown again on reopen, and gone after Bỏ nháp", async () => {
  const api = fake({ current: record(page()) });
  const { session, storage } = await open(api);
  session.mutate((s) => { s.data.title.vi = "Mới"; });
  assert.deepEqual(JSON.parse(storage.getItem(draftKey("news", "bai"))).baseVersion, 4);
  const again = createSession({ call: api.call, storage });
  await again.open("news", "bai");
  assert.equal(again.state.data.title.vi, "Mới");
  assert.equal(again.state.changes, 1);
  assert.deepEqual(listDrafts(storage), [{ type: "news", id: "bai", name: "Mới", changes: 1 }]);
  again.discard();
  assert.deepEqual(listDrafts(storage), []);
});

test("Bỏ thay đổi gives the saved text back at once: the next edit keeps nothing of what was dropped", async () => {
  const { session } = await open(fake({ current: record(page()) }));
  const saved = structuredClone(session.state.data);
  session.mutate((s) => { s.data.title.vi = "Bỏ đi"; });
  session.discard();
  assert.deepEqual([session.state.data, session.state.changes, session.canUndo()], [saved, 0, false]);
  session.mutate((s) => { s.data.title.en = "Kept"; });
  assert.deepEqual(session.state.data.title, { ...saved.title, en: "Kept" });
});

test("a record that answers after the user opened another one changes nothing", async () => {
  const waiting = {};
  const call = (_command, { query }) => new Promise((resolve) => { waiting[query.id] = () => resolve({ status: 200, error: null, data: { ...record(page({ id: query.id })), id: query.id } }); });
  const session = createSession({ call, storage: memory() });
  const open = (id) => session.open("news", id);
  let heard = 0;
  session.events.addEventListener("open", () => { heard += 1; });
  const both = [open("dau"), open("bam")];
  waiting.bam();
  await both[1];
  waiting.dau();
  await both[0];
  assert.deepEqual([session.state.record.id, session.state.data.id, heard], ["bam", "bam", 1]);
});

test("a draft older than the record opens the 409 dialog at once (R8)", async () => {
  const api = fake({ current: record(page({ title: { vi: "Của owner", en: "Owner" } }), 5) });
  const storage = memory();
  storage.setItem(draftKey("news", "bai"), JSON.stringify({ baseVersion: 4, data: page({ title: { vi: "Của tôi", en: "Mine" } }), changes: 2 }));
  const { session } = await open(api, storage);
  assert.equal(session.state.conflict.current.updatedBy, "owner@x.vn");
  assert.equal(session.state.conflict.current.version, 5);
  assert.equal(session.state.data.title.vi, "Của tôi");
});

test("save: each row of the R8 table; the draft stays unless the save went through", async () => {
  const cases = [
    [{ status: 200, body: { version: 5, status: "published", missing: [], pending: 0 } }, "saved", "Đã lưu. Đang đưa lên staging.", false],
    [{ status: 200, body: { version: 5, status: "published", missing: [], pending: 3 } }, "saved", "Đã lưu. Đang xử lý 3 media, xong sẽ tự lên staging.", false],
    [{ status: 200, body: { version: 5, status: "draft", missing: ["a", "b"], pending: 0 } }, "draft", "Đã lưu, chưa đăng. Còn thiếu 2 mục.", false],
    [{ status: 400, error: "shape", body: { errors: [{ message: "x" }] } }, "invalid", "Chưa lưu được: có chỗ chưa hợp lệ.", true],
    [{ status: 400, error: "missing", body: { missing: [{ message: "x" }] } }, "invalid", "Chưa lưu được: còn thiếu 1 mục.", true],
    [{ status: 409, error: "slug" }, "slug", "Link này đã có bài khác dùng.", true],
    [{ status: 403, error: "forbidden" }, "forbidden", "Tài khoản không có quyền này.", true],
    [{ status: 429, error: "unavailable" }, "retry", "Chưa lưu được, nháp vẫn ở máy này. Thử lại sau.", true],
    [{ status: 503, error: "unavailable" }, "retry", "Chưa lưu được, nháp vẫn ở máy này. Thử lại sau.", true],
    [{ status: 0, error: "offline" }, "retry", "Chưa lưu được, nháp vẫn ở máy này. Thử lại sau.", true],
  ];
  for (const [answer, kind, message, kept] of cases) {
    const api = fake({ current: record(page()) }, answer);
    const { session, storage } = await open(api);
    session.mutate((s) => { s.data.title.vi = "Mới"; });
    const result = await session.save();
    assert.equal(result.kind, kind, JSON.stringify(answer));
    assert.equal(result.message, message);
    assert.equal(storage.getItem(draftKey("news", "bai")) !== null, kept, JSON.stringify(answer));
  }
});

test("409 version: the draft survives; Giữ bản của tôi saves again on the new version", async () => {
  const api = fake({ current: record(page()) },
    { status: 409, error: "version", body: { current: { version: 5, data: page(), updatedBy: "owner@x.vn", updatedAt: "2026-11-28T02:00:00Z" } } },
    { status: 200, body: { version: 6, status: "published", missing: [], pending: 0 } });
  const { session, storage } = await open(api);
  session.mutate((s) => { s.data.title.vi = "Của nhân viên"; });
  assert.equal((await session.save()).kind, "conflict");
  assert.equal(session.state.conflict.current.updatedBy, "owner@x.vn");
  assert.notEqual(storage.getItem(draftKey("news", "bai")), null);
  const saving = [];
  session.events.addEventListener("change", () => saving.push(session.saving()));
  const kept = await session.resolve("keep");
  assert.ok(saving.includes(true), "the page hears that this save is out");
  assert.equal(kept.kind, "saved");
  assert.equal(api.calls.filter(([command]) => command === "save").at(-1)[1].body.version, 5);
  assert.equal(storage.getItem(draftKey("news", "bai")), null);
});

test("a full storage says so and keeps the change in memory", async () => {
  const api = fake({ current: record(page()) });
  const { session } = await open(api, memory(10));
  session.mutate((s) => { s.data.title.vi = "Mới"; });
  assert.equal(session.state.storageFull, true);
  assert.equal(session.state.data.title.vi, "Mới");
});

test("the save body keeps only mediaId and crop of a placement, and seeded ones as they are", () => {
  const data = page({ blocks: [{ id: "a", type: "media-single", position: "wide", image: { mediaId: "m1", crop: [0, 0, 3, 2], src: "/v/k/m1.webp", width: 3, height: 2, altVi: "a", altEn: "b" } },
    { id: "b", type: "media-single", position: "wide", image: { mediaId: "m2", legacySrc: "/assets/content/x.webp", src: "/assets/content/x.webp", width: 3, height: 2, altVi: "a", altEn: "b" } }] });
  const wire = wireData("news", data);
  assert.deepEqual(wire.blocks[0].image, { mediaId: "m1", crop: [0, 0, 3, 2] });
  assert.equal(wire.blocks[1].image.legacySrc, "/assets/content/x.webp");
  assert.deepEqual(wire.cover, { mediaId: "m0", crop: [0, 0, 10, 10] });
  data.cover.focal = { x: 30, y: 50 };
  assert.deepEqual(wireData("news", data).cover, { mediaId: "m0", crop: [0, 0, 10, 10], focal: { x: 30, y: 50 } }, "and the point the site keeps in the frame");
  const pan = { kind: "pan", from: { x: 20, y: 50 }, to: { x: 60, y: 50 } };
  assert.deepEqual(wireData("project", { blocks: [{ type: "hero-project", image: { mediaId: "m0", phoneMove: pan, src: "x" } }] }).blocks[0].image, { mediaId: "m0", phoneMove: pan }, "and how it moves on a phone");
});

test("a media list the layout cannot hold blocks the save instead of losing media", async () => {
  const api = fake({ current: record(page()) });
  const { session } = await open(api);
  const item = (n) => ({ image: { mediaId: `m${n}`, crop: [0, 0, 1200, 800] } });
  session.setMedia(Array.from({ length: 6 }, (_, n) => item(n)));
  assert.equal(session.fit(), "over-max");
  assert.equal((await session.save()).kind, "fit");
  session.setMedia(Array.from({ length: 6 }, (_, n) => item(n)), "news-6-11");
  assert.equal(session.fit(), null);
  assert.equal(session.state.data.layout, "news-6-11");
});

test("edits typed while a save is in flight stay as a new draft on the saved version", async () => {
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const calls = [];
  const call = async (command) => {
    calls.push(command);
    if (command === "get") return { status: 200, error: null, data: structuredClone(record(page(), calls.includes("save") ? 5 : 4)) };
    await gate;
    return { status: 200, error: null, data: { version: 5, status: "published", missing: [], pending: 0 } };
  };
  const storage = memory();
  const session = createSession({ call, storage });
  await session.open("news", "bai");
  session.mutate((s) => { s.data.title.vi = "Một"; });
  const saving = session.save();
  session.mutate((s) => { s.data.title.vi = "Hai"; }); // typed while the request is out
  release();
  assert.equal((await saving).kind, "saved");
  assert.equal(session.state.data.title.vi, "Hai");
  assert.equal(session.state.changes, 1);
  assert.equal(session.state.baseVersion, 5);
  assert.equal(JSON.parse(storage.getItem(draftKey("news", "bai"))).data.title.vi, "Hai");
});

test("an edit that throws leaves the data, the change count and the undo stack as they were", async () => {
  const api = fake({ current: record(page()) });
  const { session } = await open(api);
  assert.throws(() => session.mutate((s) => { s.data.title.vi = "x"; throw new Error("boom"); }), /boom/);
  assert.equal(session.state.data.title.vi, "Bài");
  assert.equal(session.state.changes, 0);
  assert.equal(session.canUndo(), false);
});

test("a media record picked in the library comes back with the draft", async () => {
  const api = fake({ current: record(page()) });
  const { session, storage } = await open(api);
  session.addMediaRecord({ id: "m9", width: 100, height: 80, altVi: "a", altEn: "a" });
  session.mutate((s) => { s.data.cover = { mediaId: "m9" }; });
  const again = createSession({ call: api.call, storage });
  await again.open("news", "bai");
  assert.equal(again.state.mediaById.get("m9").width, 100);
});

test("on a legacy page a media change blocks the save until a layout takes it", async () => {
  const legacy = page({ layout: "legacy", blocks: [{ id: "a", type: "media-single", position: "wide", image: { mediaId: "m1", crop: [0, 0, 10, 10] } }] });
  const api = fake({ current: record(legacy) });
  const { session } = await open(api);
  assert.equal(session.fit(), null);
  session.setMedia([]);
  assert.ok(session.fit(), "the blocks still hold the removed media");
  assert.equal((await session.save()).kind, "fit");
});

// A fake whose save waits for `release()`; the reloaded record shows version 5 after the save.
const slowSave = () => {
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const calls = [];
  const call = async (command) => {
    calls.push(command);
    if (command === "get") return { status: 200, error: null, data: structuredClone(record(page(), calls.includes("save") ? 5 : 4)) };
    await gate;
    return { status: 200, error: null, data: { version: 5, status: "published", missing: [], pending: 0 } };
  };
  return { call, calls, release: () => release() };
};

test("typing that merges into the last undo step while a save is out is kept as a draft", async () => {
  const slow = slowSave();
  const storage = memory();
  const session = createSession({ call: slow.call, storage, now: () => 0 });
  await session.open("news", "bai");
  session.mutate((s) => { s.data.title.vi = "Ab"; }, { group: "title.vi" });
  const saving = session.save();
  session.mutate((s) => { s.data.title.vi = "Abc"; }, { group: "title.vi" }); // merged: no new undo step
  slow.release();
  await saving;
  assert.equal(session.state.data.title.vi, "Abc");
  assert.ok(session.state.changes > 0);
  assert.equal(JSON.parse(storage.getItem(draftKey("news", "bai"))).data.title.vi, "Abc");
});

test("an undo while a save is out is kept as a draft, not overwritten by the reload", async () => {
  const slow = slowSave();
  const session = createSession({ call: slow.call, storage: memory() });
  await session.open("news", "bai");
  session.mutate((s) => { s.data.title.vi = "Một"; });
  const saving = session.save();
  session.undo();
  slow.release();
  await saving;
  assert.equal(session.state.data.title.vi, "Bài");
  assert.ok(session.state.changes > 0);
});

test("a second save while one is out is the same request, so it cannot conflict with itself", async () => {
  const slow = slowSave();
  const session = createSession({ call: slow.call, storage: memory() });
  await session.open("news", "bai");
  session.mutate((s) => { s.data.title.vi = "Một"; });
  const first = session.save();
  const second = session.save();
  assert.equal(session.saving(), true);
  slow.release();
  assert.deepEqual(await second, await first);
  assert.equal(slow.calls.filter((command) => command === "save").length, 1);
  assert.equal(session.saving(), false);
});

test("Lấy bản mới without a connection keeps the draft and the dialog", async () => {
  const state = { current: record(page(), 6) };
  let offline = false;
  const call = async (command) => (offline ? { status: 0, error: "offline", data: {} } : { status: 200, error: null, data: structuredClone(state.current) });
  const storage = memory();
  const draft = createSession({ call, storage });
  await draft.open("news", "bai");
  draft.mutate((s) => { s.data.title.vi = "Mới"; });
  storage.setItem(draftKey("news", "bai"), JSON.stringify({ ...JSON.parse(storage.getItem(draftKey("news", "bai"))), baseVersion: 4 }));
  const session = createSession({ call, storage });
  await session.open("news", "bai");
  assert.ok(session.state.conflict);
  offline = true;
  assert.ok((await session.resolve("take")).error);
  assert.ok(session.state.conflict, "the dialog stays");
  assert.equal(JSON.parse(storage.getItem(draftKey("news", "bai"))).data.title.vi, "Mới");
});

const item = (n) => ({ image: { mediaId: `m${n}`, crop: [0, 0, 1200, 800] } });
test("a video the layout cannot place blocks the save and says so", async () => {
  const api = fake({ current: record(page()) });
  const { session } = await open(api);
  session.setMedia([item(0), { video: { mediaId: "clip-01" } }, item(2)], "news-2-5");
  assert.equal(session.fit(), "video-slot");
  const result = await session.save();
  assert.equal(result.kind, "fit");
  assert.match(result.message, /video/i);
});

test("a save that went through but could not reload: the next save starts from the new version", async () => {
  const api = fake({ current: record(page()) }, { status: 200, body: { version: 5, status: "published", missing: [], pending: 0 } }, { status: 200, body: { version: 6, status: "published", missing: [], pending: 0 } });
  let online = true;
  const { session } = await open({ call: (command, args) => (command === "get" && !online ? Promise.resolve({ status: 0, error: "offline", data: null }) : api.call(command, args)) });
  session.mutate((s) => { s.data.title.vi = "Mới"; });
  online = false;
  assert.equal((await session.save()).kind, "saved");
  session.mutate((s) => { s.data.title.vi = "Mới hơn"; });
  await session.save();
  assert.deepEqual(api.calls.filter(([command]) => command === "save").map(([, { body }]) => body.version), [4, 5]);
});

// Two records on one server, "a" and "b"; a request named in `hold` ("save", "get a") waits until `release(name)`. `refuse` is the next
// answer of a save, and `down` the records whose get fails.
const twoRecords = async (hold) => {
  const server = { a: 4, b: 4 };
  const waiting = new Map();
  const api = { hold: new Set(), refuse: null, down: new Set(), saves: [], release: (name, count = Infinity) => waiting.get(name)?.splice(0, count).forEach((go) => go()) };
  const call = async (command, { query, body }) => {
    const id = query?.id ?? body.id;
    const name = command === "get" ? `get ${id}` : "save";
    if (command === "save") api.saves.push([id, body.version]);
    const got = { ...record(page({ id, title: { vi: `Bài ${id}`, en: id } }), server[id]), id }; // read when the request arrives
    if (api.hold.has(name)) await new Promise((resolve) => { waiting.set(name, [...waiting.get(name) ?? [], resolve]); });
    if (command === "get") return api.down.has(id) ? { status: 0, error: "offline", data: null } : { status: 200, error: null, data: got };
    if (api.refuse) return api.refuse;
    server[id] += 1;
    return { status: 200, error: null, data: { version: server[id], status: "published", missing: [], pending: 0 } };
  };
  const storage = memory();
  const draft = (id) => JSON.parse(storage.getItem(draftKey("news", id)));
  const session = createSession({ call, storage });
  const type = (text) => session.mutate((s) => { s.data.title.vi = text; }, { group: "title.vi" });
  await session.open("news", "b");
  type("B của tôi");
  await session.open("news", "a");
  type("A của tôi");
  api.hold = new Set(hold);
  return { api, server, session, storage, draft, type };
};
const settle = () => new Promise((resolve) => { setImmediate(resolve); });
const shown = ({ state }) => ({ id: state.record.id, title: state.data.title.vi, version: state.baseVersion, changes: state.changes, conflict: state.conflict !== null });
const B = { id: "b", title: "B của tôi", version: 4, changes: 1, conflict: false };

test("a save that comes back after another record was opened leaves that record and its draft alone", async () => {
  const { api, session, draft } = await twoRecords(["save"]);
  const saving = session.save();
  await session.open("news", "b");
  api.release("save");
  const result = await saving;
  assert.deepEqual(shown(session), B);
  assert.equal(draft("b").data.title.vi, "B của tôi");
  assert.equal(draft("a"), null);
  assert.deepEqual([result.kind, result.away], ["saved", "A của tôi"]);
});

test("a save that comes back while another record is on its way does not take its place", async () => {
  const { api, session, draft } = await twoRecords(["save", "get a", "get b"]);
  const saving = session.save();
  const opening = session.open("news", "b");
  api.release("save");
  await settle();
  api.release("get b");
  await opening;
  api.release("get a");
  assert.equal((await saving).kind, "saved");
  assert.equal(draft("a"), null);
  assert.deepEqual(shown(session), B);
  assert.equal(draft("b").data.title.vi, "B của tôi");
});

test("a record opened while the saved one reloads stays open", async () => {
  const { api, session, draft } = await twoRecords(["get a"]);
  const saving = session.save();
  await settle();
  await session.open("news", "b");
  api.release("get a");
  await saving;
  assert.deepEqual(shown(session), B);
  assert.equal(draft("b").data.title.vi, "B của tôi");
});

test("text typed after the send survives in the draft of its own record, on the saved version", async () => {
  const { api, session, draft, type } = await twoRecords(["save"]);
  const saving = session.save();
  type("A sau khi gửi");
  await session.open("news", "b");
  api.release("save");
  await saving;
  const { baseVersion, changes, data } = draft("a");
  assert.deepEqual([baseVersion, changes, data.title.vi], [5, 1, "A sau khi gửi"]);
  assert.deepEqual(shown(session), B);
  await session.open("news", "a");
  assert.deepEqual(shown(session), { id: "a", title: "A sau khi gửi", version: 5, changes: 1, conflict: false });
});

test("a refused save of a record that is no longer open keeps both drafts and puts no dialog on the open one", async () => {
  const current = { version: 5, data: page({ id: "a" }), updatedBy: "owner@x.vn", updatedAt: "2026-11-28T02:00:00Z" };
  for (const [refuse, kind] of [[{ status: 409, error: "version", data: { current } }, "conflict"], [{ status: 400, error: "shape", data: { errors: [{ message: "x" }] } }, "invalid"]]) {
    const { api, server, session, draft } = await twoRecords(["save"]);
    api.refuse = refuse;
    const saving = session.save();
    await session.open("news", "b");
    api.release("save");
    const result = await saving;
    assert.deepEqual(shown(session), B, kind);
    assert.deepEqual([result.kind, result.away], [kind, "A của tôi"]);
    assert.ok(result.message, "the person is told");
    assert.deepEqual([draft("a").data.title.vi, draft("a").baseVersion, draft("b").data.title.vi], ["A của tôi", 4, "B của tôi"]);
    if (kind !== "conflict") continue;
    server.a = 5;
    await session.open("news", "a");
    assert.equal(session.state.conflict.current.version, 5, "the dialog waits on the record it is about");
  }
});

test("a record left and opened again before its save is back ends on the saved version, without a dialog", async () => {
  const { api, session, draft } = await twoRecords(["save"]);
  const saving = session.save();
  await session.open("news", "b");
  await session.open("news", "a");
  api.release("save");
  assert.equal((await saving).away, undefined);
  assert.deepEqual([shown(session).id, shown(session).version, shown(session).changes, shown(session).conflict], ["a", 5, 0, false]);
  assert.equal(draft("a"), null);
  assert.equal(draft("b").data.title.vi, "B của tôi");
});

test("when the other record cannot be opened, the saved one goes on from its new version", async () => {
  const { api, session, draft, type } = await twoRecords(["save", "get b"]);
  const saving = session.save();
  const opening = session.open("news", "b");
  api.down.add("b");
  api.release("save");
  await saving;
  api.release("get b");
  assert.equal((await opening).error, "offline");
  type("A lần hai");
  assert.equal(draft("a").data.title.vi, "A lần hai");
  api.hold.clear();
  assert.equal((await session.save()).kind, "saved");
  assert.deepEqual(api.saves, [["a", 4], ["a", 5]]);
});

test("a letter typed between the save answer and the reloaded record is kept and counts as unsaved", async () => {
  for (const limit of [Infinity, 10]) { // 10: a full storage, so the text is only in memory
    const storage = memory(limit);
    let version = 4;
    let reloaded;
    const call = async (command) => {
      if (command === "save") return { status: 200, error: null, data: { version: version += 1, status: "published", missing: [], pending: 0 } };
      if (version > 4) await new Promise((resolve) => { reloaded = resolve; });
      return { status: 200, error: null, data: structuredClone(record(page(), version)) };
    };
    const session = createSession({ call, storage, now: () => 0 }); // all of it inside the 800 ms of one undo step
    const type = (text) => session.mutate((s) => { s.data.title.vi = text; }, { group: "title.vi" });
    await session.open("news", "bai");
    type("Ab");
    const saving = session.save();
    await settle();
    type("Abc");
    reloaded();
    assert.equal((await saving).kind, "saved");
    const { data, changes, baseVersion, conflict } = session.state;
    assert.deepEqual([data.title.vi, changes, baseVersion, conflict], ["Abc", 1, 5, null], `limit ${limit}`);
    if (limit === Infinity) assert.equal(JSON.parse(storage.getItem(draftKey("news", "bai"))).data.title.vi, "Abc");
  }
});

test("with a full storage, text typed after the send stays on screen when the save is back", async () => {
  const slow = slowSave();
  const session = createSession({ call: slow.call, storage: memory(10) });
  await session.open("news", "bai");
  session.mutate((s) => { s.data.title.vi = "Một"; });
  const saving = session.save();
  session.mutate((s) => { s.data.title.vi = "Hai"; });
  slow.release();
  await saving;
  assert.deepEqual([session.state.data.title.vi, session.state.changes, session.state.baseVersion], ["Hai", 1, 5]);
});

test("Lấy bản mới that fails puts the draft back on its own record, not on the one opened since", async () => {
  const { api, session, server, draft } = await twoRecords([]);
  server.a = 5;
  await session.open("news", "a");
  assert.ok(session.state.conflict);
  api.hold.add("get a");
  const taking = session.resolve("take");
  await session.open("news", "b");
  api.down.add("a");
  api.release("get a");
  await taking;
  assert.equal(draft("a").data.title.vi, "A của tôi");
  assert.equal(draft("b").data.title.vi, "B của tôi");
});

test("with a full storage, the older draft left there does not come back over the saved text", async () => {
  for (const back of [false, true]) {
    const { api, session, storage, draft, type } = await twoRecords(["save"]);
    session.mutate((s) => { s.data.title.en = "x"; }); // the draft on this machine stays "A của tôi"
    storage.limit = 10;
    type("A mới");
    const saving = session.save();
    await session.open("news", "b");
    if (back) await session.open("news", "a");
    storage.limit = Infinity;
    api.release("save");
    await saving;
    assert.equal(draft("a"), null);
    await session.open("news", "a");
    assert.deepEqual([shown(session).version, shown(session).changes], [5, 0]);
  }
});

test("an undo back to the start while the save is out is a draft of its record", async () => {
  const { api, session, draft, type } = await twoRecords(["save"]);
  session.discard();
  await session.open("news", "a");
  type("A đã xóa chữ");
  const saving = session.save();
  session.undo();
  await session.open("news", "b");
  api.release("save");
  await saving;
  assert.deepEqual([draft("a").data.title.vi, draft("a").baseVersion, draft("a").changes], ["Bài a", 5, 1]);
  assert.deepEqual(shown(session), B);
});

test("an undo back to the start leaves no draft when the save is refused", async () => {
  const { api, session, draft, type } = await twoRecords([]);
  session.discard();
  await session.open("news", "a");
  type("A đã xóa chữ");
  api.refuse = { status: 400, error: "shape", data: { errors: [] } };
  const saving = session.save();
  session.undo();
  await saving;
  assert.equal(draft("a"), null);
  assert.equal(session.state.changes, 0);
});

test("Bỏ nháp while the save is out stays dropped", async () => {
  const { api, session, draft, type } = await twoRecords(["save", "get a"]);
  const saving = session.save();
  type("A gõ thêm rồi bỏ");
  session.discard();
  const opening = session.open("news", "a");
  await settle();
  api.hold.clear();
  api.release("save");
  await saving;
  api.release("get a");
  await opening;
  assert.equal(draft("a"), null);
  assert.deepEqual([shown(session).version, shown(session).changes], [5, 0]);
});

test("Lấy bản mới that fails keeps the text typed while it was out", async () => {
  const { api, session, server, draft, type } = await twoRecords([]);
  server.a = 5;
  await session.open("news", "a");
  api.hold.add("get a");
  const taking = session.resolve("take");
  type("A gõ thêm");
  await session.open("news", "b");
  api.down.add("a");
  api.release("get a");
  await taking;
  assert.equal(draft("a").data.title.vi, "A gõ thêm");
});

test("Giữ bản của tôi waits for the save of another record, then saves its own", async () => {
  const { api, server, session } = await twoRecords(["save"]);
  server.b = 5;
  const saving = session.save();
  await session.open("news", "b");
  assert.ok(session.state.conflict);
  const keeping = session.resolve("keep");
  api.hold.clear();
  api.release("save");
  await saving;
  const result = await keeping;
  assert.deepEqual([result.kind, result.away], ["saved", undefined]);
  assert.deepEqual(api.saves, [["a", 4], ["b", 5]]);
});

test("opening a record that the save opens again answers with that second opening", async () => {
  const { api, session } = await twoRecords(["save"]);
  const saving = session.save();
  await session.open("news", "b");
  api.hold.add("get a");
  const opening = session.open("news", "a");
  await settle();
  api.release("save");
  await settle();
  api.release("get a", 1); // the answer of the first opening is good, the one of the second is not
  await settle();
  api.down.add("a");
  api.release("get a");
  assert.equal((await opening).error, "offline");
  await saving;
  assert.deepEqual(shown(session), B);
});
