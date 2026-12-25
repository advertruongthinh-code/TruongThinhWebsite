// The canvas geometry without a browser (cms-viewports R3 to R6): snapping, selection by frame and lasso, arrange, fit, minimap.
import assert from "node:assert/strict";
import test from "node:test";
import { arrange, fit, inFrame, inLasso, minimap, snap, SNAP_PX, ZOOM_MIN } from "../../src/admin/canvas/geometry.ts";

const rect = (x, y, width, height, extra = {}) => ({ x, y, width, height, ...extra });
const ids = (views) => views.map(({ id }) => id);
const overlap = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

test("snap: edges and centres within 10 screen px, with the guide lines (R3)", () => {
  const other = rect(1000, 500, 400, 800);
  // Tops 6 screen px apart at zoom 50%; x is far from every line.
  assert.deepEqual(snap(rect(0, 512, 300, 300), [other], SNAP_PX / 0.5), { x: 0, y: 500, guides: { x: null, y: 500 } });
  // Centre on centre, then right edge on the other's left edge.
  assert.deepEqual(snap(rect(1053, 0, 300, 300), [other], 10), { x: 1050, y: 0, guides: { x: 1200, y: null } });
  assert.deepEqual(snap(rect(692, 0, 300, 300), [other], 10), { x: 700, y: 0, guides: { x: 1000, y: null } });
  // The threshold itself still snaps, one more does not.
  assert.equal(snap(rect(0, 510, 300, 300), [other], 10).y, 500);
  assert.equal(snap(rect(0, 511, 300, 300), [other], 10).y, 511);
  // The nearest line wins; nothing to snap to leaves the place alone.
  assert.equal(snap(rect(0, 104, 50, 50), [rect(900, 97, 7, 1), rect(900, 105, 900, 900)], 10).y, 105);
  assert.deepEqual(snap(rect(3, 4, 5, 6), [], 10), { x: 3, y: 4, guides: { x: null, y: null } });
});

test("frame: left to right keeps what is fully inside, right to left also what it touches (R4)", () => {
  const views = [rect(0, 0, 390, 844, { id: "phone" }), rect(500, 0, 768, 1024, { id: "tablet" }), rect(2000, 0, 100, 100, { id: "far" })];
  const [left, right] = [{ x: -10, y: -10 }, { x: 900, y: 1100 }];
  assert.deepEqual(ids(inFrame(left, right, views)), ["phone"]);
  assert.deepEqual(ids(inFrame(right, left, views)), ["phone", "tablet"]);
  // Only the horizontal direction counts: the same two frames drawn from the bottom up.
  assert.deepEqual(ids(inFrame({ x: -10, y: 1100 }, { x: 900, y: -10 }, views)), ["phone"]);
  assert.deepEqual(ids(inFrame({ x: 900, y: -10 }, { x: -10, y: 1100 }, views)), ["phone", "tablet"]);
  // A crossing frame that lies inside a viewport touches it.
  assert.deepEqual(ids(inFrame({ x: 700, y: 300 }, { x: 600, y: 200 }, views)), ["tablet"]);
});

test("lasso: clockwise keeps what is fully inside, counterclockwise also what it touches (R4)", () => {
  const views = [rect(0, 0, 100, 100, { id: "a" }), rect(200, 0, 100, 100, { id: "b" }), rect(900, 0, 100, 100, { id: "far" })];
  const clockwise = [{ x: -20, y: -20 }, { x: 250, y: -20 }, { x: 250, y: 120 }, { x: -20, y: 120 }];
  assert.deepEqual(ids(inLasso(clockwise, views)), ["a"]);
  assert.deepEqual(ids(inLasso(clockwise.toReversed(), views)), ["a", "b"]);
  // A notch cuts into "a" while all four of its corners stay inside the lasso.
  const notched = [{ x: -20, y: -20 }, { x: 40, y: -20 }, { x: 50, y: 50 }, { x: 60, y: -20 }, { x: 120, y: -20 }, { x: 120, y: 120 }, { x: -20, y: 120 }];
  assert.deepEqual(ids(inLasso(notched, views)), []);
  assert.deepEqual(ids(inLasso(notched.toReversed(), views)), ["a"]);
  // A thin lasso crosses "b" with no point in it and no corner of "b" inside; another one lies fully within "b".
  assert.deepEqual(ids(inLasso([{ x: 240, y: -50 }, { x: 240, y: 150 }, { x: 260, y: 150 }, { x: 260, y: -50 }], views)), ["b"]);
  assert.deepEqual(ids(inLasso([{ x: 220, y: 20 }, { x: 220, y: 60 }, { x: 260, y: 60 }], views)), ["b"]);
  assert.deepEqual(inLasso([], views), []);
});

const LAPTOP = rect(7, 7, 1440, 900, { id: "laptop", group: "desktop" });
const TABLET = rect(7, 7, 768, 1024, { id: "tablet", group: "tablet" });
const PHONE = rect(7, 7, 390, 844, { id: "phone", group: "mobile" });
const SMALL = rect(7, 7, 667, 375, { id: "se", group: "mobile" }); // turned: 375 x 667, the diagonal stays

test("arrange: a row or a column per device group, small diagonal first, 120 and 320 apart (R6)", () => {
  const views = [LAPTOP, TABLET, PHONE, SMALL];
  const places = (kind) => Object.fromEntries(arrange(views, kind).map(({ id, x, y }) => [id, [x, y]]));
  assert.deepEqual(places("rows"), { se: [0, 0], phone: [667 + 120, 0], tablet: [0, 844 + 320], laptop: [0, 844 + 320 + 1024 + 320] });
  assert.deepEqual(places("columns"), { se: [0, 0], phone: [0, 375 + 120], tablet: [667 + 320, 0], laptop: [667 + 320 + 768 + 320, 0] });
  for (const kind of ["rows", "columns"]) {
    const placed = arrange(views, kind);
    assert.deepEqual(ids(placed), ids(views));
    placed.forEach((a, i) => placed.slice(i + 1).forEach((b) => assert.ok(!overlap(a, b), `${kind}: ${a.id} and ${b.id}`)));
  }
  assert.equal(LAPTOP.x, 7, "the given views are not changed");
});

test("arrange: a group with no viewport takes no space, and a custom viewport is grouped by width (R6)", () => {
  assert.deepEqual(arrange([LAPTOP, PHONE], "rows").map(({ y }) => y), [844 + 320, 0]);
  const custom = [1200, 1199, 600, 599].map((width) => rect(0, 0, width, 100));
  assert.deepEqual(arrange(custom, "rows").map(({ x, y }) => [x, y]), [[0, 840], [600 + 120, 420], [0, 420], [0, 0]]);
});

test("fit: every viewport is in view, never above 100% or below the lowest zoom (R3, R5)", () => {
  const size = { width: 850, height: 760 };
  const spread = [rect(-300, 200, 390, 844), rect(2400, -500, 1440, 900)];
  for (const views of [spread, arrange([LAPTOP, TABLET, PHONE, SMALL], "rows"), [PHONE]]) {
    const { zoom, pan } = fit(views, size);
    assert.ok(zoom <= 1);
    for (const view of views) {
      const [left, top] = [view.x * zoom + pan.x, view.y * zoom + pan.y];
      assert.ok(left >= 0 && top >= 0 && left + view.width * zoom <= size.width && top + view.height * zoom <= size.height);
    }
  }
  assert.equal(fit([rect(0, 0, 240, 240)], size).zoom, 1);
  assert.equal(fit([rect(0, 0, 90_000, 240)], size).zoom, ZOOM_MIN);
  assert.equal(fit([PHONE], { width: 10, height: 10 }).zoom, ZOOM_MIN);
});

test("minimap: the scale follows the viewports with 15% around them, not the visible area (R5)", () => {
  const views = [rect(100, 0, 400, 1000), rect(700, 0, 400, 500)];
  const box = { width: 160, height: 100 };
  const map = minimap(views, rect(0, 0, 500, 400), box);
  // 1000 x 1000 plus 15% on each side is 1300 x 1300, so the height decides.
  assert.equal(map.scale, 100 / 1300);
  const panned = minimap(views, rect(9000, -4000, 50, 40), box);
  assert.deepEqual([panned.scale, panned.views], [map.scale, map.views]);
  assert.notDeepEqual(panned.visible, map.visible);
  for (const view of map.views) assert.ok(view.x >= 0 && view.y >= 0 && view.x + view.width <= box.width && view.y + view.height <= box.height);
  assert.equal(map.views[0].width, 400 * map.scale);
  // A point of the minimap goes back to its canvas point.
  assert.ok(Math.abs(map.views[1].x / map.scale + map.left - 700) < 1e-9);
  assert.ok(Math.abs(map.views[1].y / map.scale + map.top) < 1e-9);
});
