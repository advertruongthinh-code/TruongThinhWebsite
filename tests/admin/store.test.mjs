import assert from "node:assert/strict";
import test, { mock } from "node:test";
import { createDraftSync } from "../../src/admin/app/draft-sync.ts";
import { createStore, followSession } from "../../src/admin/app/store.ts";
import { createSession } from "../../src/cms/draft-session.ts";

// The store of the React frame (cms-editor R1, R8) on a real draft session with a fake API and storage.
function fakeStorage() {
  const items = new Map();
  return { items, length: 0, key: () => null, getItem: (key) => items.get(key) ?? null, setItem: (key, value) => items.set(key, value), removeItem: (key) => items.delete(key) };
}
async function setup(call) {
  const storage = fakeStorage();
  const record = { type: "contact", id: "x", status: "published", version: 3, data: { name: "Bài A" } };
  const answer = async (...args) => call?.(...args) ?? { error: null, status: 200, data: structuredClone(record) };
  const drafts = createDraftSync({ storage, call: answer });
  drafts.start("0123456789abcdef");
  const session = createSession({ call: answer, drafts });
  const store = createStore();
  const state = new EventTarget();
  let labels = 0;
  state.addEventListener("draft", () => (labels += 1));
  const stop = followSession(store, session, state);
  await session.open("contact", "x");
  return { store, session, storage, stop, drafts: () => labels };
}
test.beforeEach(() => mock.timers.enable({ apis: ["setTimeout"] })); // no draft goes to the server here
test.afterEach(() => mock.timers.reset());
const rename = (name) => (draft) => { draft.data.name = name; };

test("a patch that changes nothing keeps the snapshot and wakes nobody", () => {
  const store = createStore();
  let woken = 0;
  const off = store.subscribe(() => (woken += 1));
  const before = store.get();
  store.set({ saving: false });
  assert.equal(store.get(), before);
  store.set({ saving: true });
  assert.notEqual(store.get(), before);
  off();
  store.set({ saving: false });
  assert.equal(woken, 1);
});

test("the top bar follows the session, and a draft label is announced once per change", async () => {
  const { store, session, drafts, stop } = await setup();
  const { name, status, changes, canUndo } = store.get();
  assert.deepEqual({ name, status, changes, canUndo }, { name: "Bài A", status: "published", changes: 0, canUndo: false });
  assert.equal(drafts(), 1);
  session.mutate(rename("Bài B"));
  session.mutate(rename("Bài C"));
  assert.deepEqual([store.get().name, store.get().changes, store.get().canUndo, drafts()], ["Bài C", 2, true, 2]);
  session.undo();
  session.undo();
  assert.deepEqual([store.get().name, store.get().changes, drafts()], ["Bài A", 0, 3]);
  stop();
  session.mutate(rename("Bài D"));
  assert.equal(store.get().name, "Bài A", "a stopped store no longer listens");
});

test("a full browser storage says so", async () => {
  const { store, session, storage } = await setup();
  storage.setItem = () => { throw new Error("QuotaExceededError"); };
  session.mutate(rename("Bài B"));
  assert.deepEqual(store.get().toast, { text: "Bộ nhớ trình duyệt đầy, nháp chưa ghi được. Lưu bài sớm.", shown: true, turn: 1 });
});

test("a version conflict reaches the dialog, and comes back with the next change after Esc", async () => {
  const current = { version: 4, updatedBy: "a@b.vn", updatedAt: "2026-12-01T00:00:00.000Z" };
  const { store, session } = await setup((command) => (command === "save" ? { error: "version", status: 409, data: { current } } : null));
  session.mutate(rename("Bài B"));
  await session.save();
  assert.deepEqual(store.get().conflict, { current });
  store.set({ conflict: null });
  session.drafts.events.dispatchEvent(new Event("change")); // a draft that goes up by itself does not ask
  assert.equal(store.get().conflict, null);
  session.mutate(rename("Bài C"));
  assert.deepEqual(store.get().conflict, { current });
});
