import assert from "node:assert/strict";
import test from "node:test";
import { dragged, hasPageMap, mapOf, pageAt, pressed, topOf } from "../../src/admin/canvas/page-map.ts";

const short = mapOf({ page: 3000, seen: 1000, width: 1760, room: 500 });
const long = mapOf({ page: 21000, seen: 1000, width: 880, room: 500 });

test("a short page stands still, a long one moves so that both ends of it are reached", () => {
  assert.deepEqual([short.height, topOf(short, 0), topOf(short, 2000)], [150, 0, 100]);
  assert.equal(topOf(long, 0), 0);
  assert.equal(Math.round(topOf(long, 20000) + long.box), 500);
  assert.equal(pageAt(long, 20000, 500), 21000);
});

test("a press outside the box puts that part of the page in the middle, one in it moves nothing", () => {
  assert.equal(pressed(short, 0, 100), 1500);
  assert.equal(pressed(short, 0, 149), 2000);
  assert.equal(pressed(short, 0, 20), 0);
  assert.equal(pressed(short, 700, 40), 700);
});

test("the box stays under the pointer that drags it, also where the map moves", () => {
  const to = dragged(long, 5000, 40);
  assert.equal(Math.round(topOf(long, to) - topOf(long, 5000)), 40);
  assert.equal(dragged(long, 5000, 9999), 20000);
  assert.equal(dragged(mapOf({ page: 900, seen: 1000, width: 1200, room: 500 }), 0, 30), 0);
});

test("a card, whose page is a masonry, and the menu have no map", () => {
  assert.deepEqual(["news:a", "project:b", "page-copy:home", "contact:contact", "advertising-card:signage/a", "menu:menu"].map(hasPageMap), [true, true, true, true, false, false]);
});
