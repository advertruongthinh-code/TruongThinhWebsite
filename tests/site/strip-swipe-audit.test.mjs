import assert from "node:assert/strict";
import { test } from "node:test";
import { moveStrip, trackStripSwipe as trackSwipe } from "../../src/site/masonry/strip.mjs";

test("a short horizontal swipe without pointermove advances once", () => {
  const handlers = new Map();
  const releases = [];
  trackSwipe({ addEventListener: (type, handler) => handlers.set(type, handler) }, {
    width: () => 300, canStep: () => true, drag() {}, release: (step) => releases.push(step),
  });
  const down = { isPrimary: true, pointerId: 1, clientX: 100, clientY: 100, timeStamp: 0 };
  handlers.get("pointerdown")(down);
  handlers.get("pointerup")({ ...down, clientX: 80, timeStamp: 100 });
  assert.deepEqual(releases, [1]);
  handlers.get("pointerdown")(down);
  handlers.get("pointerup")({ ...down, clientX: 105, timeStamp: 100 });
  assert.deepEqual(releases, [1], "a tap must not advance");
  handlers.get("pointerdown")(down);
  handlers.get("pointermove")({ ...down, clientY: 130, timeStamp: 30 });
  handlers.get("pointerup")({ ...down, clientX: 80, clientY: 140, timeStamp: 100 });
  assert.deepEqual(releases, [1], "vertical scrolling must not advance");
});

test("every lane of a strip starts with the first one that starts", async () => {
  const lane = (ready) => ({ animate: () => ({ ready, pending: true, startTime: null }) });
  const shown = Promise.withResolvers();
  const hidden = new Promise(() => {});
  const [first, late] = moveStrip([{ nodes: [lane(shown.promise)], slot: 0 }, { nodes: [lane(hidden)], slot: 1 }], 300, 0, -300, {});
  Object.assign(first, { pending: false, startTime: 40 });
  shown.resolve(first);
  await new Promise(setImmediate);
  assert.equal(late.startTime, 40, "a media hidden under its wait layer does not trail the strip");
});

test("a lane that turns ready in the same frame with a later start time joins the first one", async () => {
  const lane = (startTime) => ({ animate: () => ({ get ready() { return Promise.resolve(this); }, pending: false, startTime }) });
  const animations = moveStrip([{ nodes: [lane(40)], slot: 0 }, { nodes: [lane(56.7), lane(40)], slot: 1 }], 300, 0, -300, {});
  await new Promise(setImmediate);
  assert.deepEqual(animations.map(({ startTime }) => startTime), [40, 40, 40], "no lane trails the strip (#1844)");
});
