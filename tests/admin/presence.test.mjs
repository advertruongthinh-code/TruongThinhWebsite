// When the editor asks who else edits, and what it says (docs/designs/cms/cms-presence.md R2, R3), with a fake clock and a fake API.
import assert from "node:assert/strict";
import test, { mock } from "node:test";
import { createPresence, editors, NOBODY, notice, readPresence } from "../../src/admin/app/presence.ts";
import { createStore } from "../../src/admin/app/store.ts";

test.beforeEach(() => mock.timers.enable({ apis: ["setTimeout"] }));
test.afterEach(() => mock.timers.reset());
const answers = async () => { for (let turn = 0; turn < 10; turn += 1) await Promise.resolve(); };

// Counts the calls; `hold` keeps their answers back until it is called again with false.
function page({ visible = true } = {}) {
  const seen = { calls: 0, out: 0, most: 0, visible, release: null };
  let gate = Promise.resolve();
  seen.hold = () => { gate = new Promise((resolve) => { seen.release = resolve; }); };
  Object.assign(seen, createPresence({
    visible: () => seen.visible,
    ask: async () => {
      seen.calls += 1;
      seen.most = Math.max(seen.most, seen.out += 1);
      await gate;
      seen.out -= 1;
    },
  }));
  /** Lets the time go by in steps of a second, and says how many calls went out. */
  seen.wait = async (seconds) => {
    const before = seen.calls;
    for (let second = 0; second < seconds; second += 1) {
      mock.timers.tick(1000);
      await answers();
    }
    return seen.calls - before;
  };
  return seen;
}

test("asks at once for a record that opens, then every 10 seconds; not with nothing open or on a hidden page", async () => {
  const seen = page();
  assert.equal(await seen.wait(60), 0, "nothing is open");
  seen.follow("news:a", false);
  assert.equal(seen.calls, 1);
  assert.equal(await seen.wait(9), 0);
  assert.equal(await seen.wait(1), 1);
  assert.equal(await seen.wait(50), 5);
  seen.visible = false;
  seen.now(); // visibilitychange
  assert.equal(await seen.wait(120), 0, "session.ts has its 60 seconds for this");
  seen.visible = true;
  seen.now();
  assert.equal(await seen.wait(0), 0);
  assert.equal(seen.calls, 8);
  assert.equal(await seen.wait(10), 1);
});

test("an event asks at once, one time between two beats, and the 10 seconds start again from it", async () => {
  const seen = page();
  seen.follow("news:a", false);
  await seen.wait(14); // a beat at 10
  assert.equal(seen.calls, 2);
  seen.follow("news:a", true); // the first edit
  assert.equal(seen.calls, 3);
  seen.follow("news:a", true); // more typing
  seen.follow("news:b", false); // another tab
  seen.now(); // focus
  assert.equal(seen.calls, 3);
  assert.equal(await seen.wait(9), 0);
  assert.equal(await seen.wait(1), 1);
  seen.follow("news:b", false);
  assert.equal(seen.calls, 4, "nothing changed");
  seen.follow("news:b", true);
  await answers();
  assert.equal(seen.calls, 5);
});

test("one call at a time: a record that opens while one is out is asked about right after it", async () => {
  const seen = page();
  seen.follow("news:a", false);
  await seen.wait(9);
  seen.hold();
  assert.equal(await seen.wait(1), 1);
  seen.follow("news:b", false);
  assert.equal(await seen.wait(3), 0);
  seen.release();
  assert.equal(await seen.wait(0), 0);
  await answers();
  assert.equal(seen.calls, 3);
  seen.hold();
  await seen.wait(10); // this one never comes back
  assert.equal(await seen.wait(40), 0);
  assert.equal(seen.most, 1);
});

const says = (editing = [], versions = []) => ({ error: null, data: { editing, versions } });
const by = (...names) => [{ type: "news", id: "x", by: names.map((name, index) => ({ name, at: 1000 - index })) }];

test("an answer that says nothing new wakes nobody; a failed call takes the old names away", () => {
  const store = createStore();
  let woken = 0;
  store.subscribe(() => (woken += 1));
  const hear = (answer) => store.set({ presence: readPresence(store.get().presence, answer) });
  hear(says());
  assert.equal(woken, 0);
  hear(says(by("b")));
  hear({ error: null, data: { editing: [{ type: "news", id: "x", by: [{ name: "b", at: 2000 }] }], versions: [] } }); // b goes on typing
  assert.equal(woken, 1);
  hear({ error: "offline", data: {} });
  hear({ error: "unavailable", data: {} });
  assert.equal(woken, 2);
  assert.deepEqual(store.get().presence, { failed: true, editing: {}, versions: {} });
  hear(says());
  assert.equal(woken, 3);
});

test("the slot has the first line of the table that is true, and the popover a line for each person and for the newer version", () => {
  const open = { at: "news:x", name: "X", version: 3, changes: 0, saving: false };
  const slot = (answer, more) => notice({ ...open, presence: readPresence(NOBODY, answer), ...more });
  const version = (number) => [{ type: "news", id: "x", version: number }];
  assert.deepEqual(slot(says([], version(3))), { text: "", spoken: "", lines: [] });
  assert.equal(slot(says(by("b"))).text, "b đang sửa bài này");
  const two = slot(says(by("c", "b")));
  assert.equal(two.text, "c +1 đang sửa bài này");
  assert.deepEqual(two.lines, ["c đang sửa X. Ai lưu sau sẽ được hỏi giữ bản nào.", "b đang sửa X. Ai lưu sau sẽ được hỏi giữ bản nào."]);
  // Both type by turns: what a screen reader hears, and the marks, stay as they are.
  const turned = readPresence(NOBODY, says(by("b", "c")));
  assert.equal(two.spoken, slot(says(by("b", "c"))).spoken);
  assert.equal(two.spoken, editors(turned, "news:x"));
  assert.equal(two.spoken, "b, c đang sửa bài này");

  const newer = says(by("b"), version(4));
  assert.equal(slot(newer).text, "Bài này đã có bản lưu mới hơn. Đóng tab rồi mở lại.");
  assert.equal(slot(newer, { changes: 2 }).text, "Bài này đã có bản lưu mới hơn. Lưu sẽ hỏi giữ bản nào.");
  assert.deepEqual(slot(newer, { changes: 2 }).lines, ["X đã có bản lưu mới hơn. Lưu sẽ hỏi giữ bản nào.", "b đang sửa X. Ai lưu sau sẽ được hỏi giữ bản nào."]);
  assert.equal(slot(newer, { saving: true }).text, "b đang sửa bài này", "it may be the version of the save that is out");
  assert.equal(slot(newer, { version: 5 }).text, "b đang sửa bài này", "an answer from before the last save here");
  assert.equal(slot(newer, { at: "news:y" }).text, "", "about another record");
  assert.deepEqual(slot({ error: "offline", data: {} }), { text: "Không kiểm được ai đang sửa", spoken: "Không kiểm được ai đang sửa", lines: [] });
  assert.equal(slot({ error: "offline", data: {} }, { at: "" }).text, "");
  assert.equal(slot(newer, { gate: "CMS đang mở ở nơi khác" }).text, "", "this page asks no more, so what it knew gets old");
});
