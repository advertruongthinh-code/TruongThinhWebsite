// Shared masonry yard (masonry-reuse step 7): the order in which cards are picked to be really built in one frame.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { env, pickMounts } from "../../src/site/masonry/host.mjs";

const distance = (id) => ({ a: 30, b: 10, c: 20, d: 5 })[id];

test("forced cards always mount, the rest by queue then distance up to the quota", () => {
  const picked = pickMounts({
    missing: ["a", "b", "c", "d"],
    mustMount: (id) => id === "a",
    distance,
    queued: (id) => id === "c",
    quota: () => 2,
  });
  assert.deepEqual([...picked], ["a", "c", "d"]);
});

test("a fast fling mounts only forced cards", () => {
  const picked = pickMounts({ missing: ["a", "b"], mustMount: (id) => id === "b", distance, fast: true, quota: () => 8 });
  assert.deepEqual([...picked], ["b"]);
});

test("mount shows ghosts for cards not allowed, reattaches queued cards and release queues the rest", async () => {
  const { parseHTML } = await import("linkedom");
  const { document } = parseHTML("<div id=root></div>");
  Object.assign(globalThis, { document, requestAnimationFrame: () => 1, cancelAnimationFrame: () => {} });
  const { createMasonryHost } = await import("../../src/site/masonry/host.mjs");
  const created = [];
  const host = createMasonryHost(document.getElementById("root"), {
    create: ({ card }) => {
      created.push(card.id);
      return Object.assign(document.createElement("figure"), { id: card.id });
    },
    detach: (id, node, queue) => {
      node.remove();
      queue?.put(id, node);
    },
    waitColors: () => ["#111111", "#222222", "#333333", "#444444"],
  });
  const place = (id, y) => ({ card: { id }, x: 0, y, pixelWidth: 10, pixelHeight: 10 });
  const placements = [place("a", 0), place("b", 20), place("c", 40)];
  const fresh = host.mount(placements, { allowed: new Set(["a", "b"]) });
  assert.deepEqual(fresh.map(([node]) => node.id), ["a", "b"]);
  assert.ok(host.ghosts.has("c"), "a card past the quota keeps a ghost");
  host.release(new Set(["b"]));
  assert.deepEqual([...host.rendered.keys()], ["b"]);
  assert.ok(host.detached.has("a"), "a released card waits in the queue");
  host.mount(placements);
  assert.deepEqual(created, ["a", "b", "c"], "the queued card is reattached, not created again");
  assert.equal(host.ghosts.has("c"), false, "the mounted card takes its ghost");
  host.release(new Set(), { queue: false });
  assert.equal(host.detached.has("b"), false, "a scope change does not queue");
});

// tick.idle (card #1678): requestIdleCallback with the timeout; without it a task `fallback` ms later and no deadline, or nothing
// when fallback is null. The host fallback must stay the same code as head-inline.js, which pages run.
test("tick.idle uses idle callbacks, else a timed task, and is the same code as head-inline.js", async () => {
  // The locale line and the tick functions, frame to the end of idle.
  const shared = (source) => [source.match(/locale: \(\) => .*$/m)?.[0],
    source.slice(source.indexOf("frame: () =>"), source.indexOf("},", source.indexOf("idle: (run")))];
  assert.deepEqual(shared(readFileSync(new URL("../../src/site/masonry/host.mjs", import.meta.url), "utf8")),
    shared(readFileSync(new URL("../../src/site/head-inline.js", import.meta.url), "utf8")));
  const calls = [];
  globalThis.requestIdleCallback = (run, options) => { calls.push(options); return 7; };
  globalThis.cancelIdleCallback = (id) => calls.push(`cancel ${id}`);
  env.tick.idle(() => {}, 250)();
  env.tick.idle(() => {}, undefined, null);
  assert.deepEqual(calls, [{ timeout: 250 }, "cancel 7", { timeout: undefined }]);
  delete globalThis.requestIdleCallback;
  delete globalThis.cancelIdleCallback;
  const args = await new Promise((resolve) => env.tick.idle((...given) => resolve(given), 250, 5));
  assert.deepEqual(args, [], "the fallback task passes no deadline");
  let ran = false;
  env.tick.idle(() => { ran = true; }, 250, null);
  env.tick.idle(() => { ran = true; }, 250, 0)();
  // A task queued after the cancelled one: that one would have run first.
  await new Promise((resolve) => env.tick.idle(resolve, 250, 1));
  assert.equal(ran, false, "null skips the work, and the cancel clears the timer");
});
