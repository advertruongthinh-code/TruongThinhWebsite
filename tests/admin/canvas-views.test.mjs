import assert from "node:assert/strict";
import test from "node:test";
import { MAX_VIEWPORTS, PROFILES } from "../../src/cms/viewport-profiles.ts";
import { add, arranged, cameraOf, firstCanvas, fitPicked, followed, fromSaved, mainOf, nameOf, panned, pick, pickMore, pickNext, remove, rotate, setApart, setProfile, setProfiles, toSaved, zoomed } from "../../src/admin/canvas/views.ts";

// The canvas of a record as data (cms-viewports R1, R4, R6, R7, R9).
const box = { width: 1000, height: 700 };
const ids = ({ views }) => views.map(({ id }) => id);
const sizes = ({ views }) => views.map(({ width, height }) => `${width}x${height}`);
const [phone, tablet, laptop] = ids(firstCanvas());

test("a record starts with the profiles marked open, side by side, the last one being the main viewport", () => {
  const canvas = firstCanvas();
  assert.deepEqual(canvas.views.map(nameOf), PROFILES.filter(({ open }) => open).map(({ name }) => name));
  canvas.views.slice(1).forEach((view, index) => assert.ok(view.x > canvas.views[index].x + canvas.views[index].width));
  assert.deepEqual([mainOf(canvas), canvas.picked, canvas.locale, canvas.editing], [laptop, [laptop], "vi", true]);
});

test("the viewport picked last is the main one, and there is none while nothing is selected", () => {
  let canvas = pick(firstCanvas(), [phone]);
  assert.deepEqual([canvas.picked, mainOf(canvas)], [[phone], phone]);
  canvas = pick(canvas, [tablet], true);
  assert.deepEqual([canvas.picked, mainOf(canvas)], [[phone, tablet], tablet]);
  assert.equal(mainOf(pick(canvas, [])), undefined);
  canvas = pick(canvas, [tablet], true);
  assert.deepEqual([canvas.picked, mainOf(canvas)], [[phone], phone], "Shift takes it out of the selection");
  canvas = pickMore(canvas, [laptop, phone]);
  assert.deepEqual(canvas.picked, [laptop, phone]);
  assert.equal(mainOf(remove(canvas)), undefined);
  assert.deepEqual([1, -1].map((step) => mainOf(pickNext(pick(canvas, []), step))), [phone, laptop]);
  assert.deepEqual([mainOf(pickNext(pick(firstCanvas(), [laptop]), 1)), mainOf(pickNext(pick(firstCanvas(), [phone]), -1))], [phone, laptop]);
});

test("a canvas keeps one viewport and takes four at most", () => {
  const all = pick(firstCanvas(), [phone, tablet, laptop]);
  assert.equal(remove(all), all);
  let canvas = firstCanvas();
  for (let step = 0; step < 3; step += 1) canvas = add(canvas);
  assert.equal(canvas.views.length, MAX_VIEWPORTS);
  assert.equal(new Set(ids(canvas)).size, MAX_VIEWPORTS);
  assert.deepEqual([nameOf(canvas.views[3]), canvas.picked], ["Màn hình lớn", [canvas.views[3].id]]);
  assert.deepEqual(ids(add(remove(pick(canvas, [phone])))).toSorted(), ids(canvas).toSorted(), "a new viewport takes a free id");
});

test("a viewport in a panel of its own leaves the canvas, still counts, and comes back to its place", () => {
  const first = firstCanvas();
  const out = setApart(first, [laptop]);
  assert.deepEqual([ids(out), out.apart, out.picked], [[phone, tablet], [first.views[2]], [tablet]]);
  assert.equal(setApart(out, [laptop]), out);
  const full = add(out);
  assert.equal(add(full), full, "four in all");
  assert.ok(full.views[2].x > first.views[2].x + first.views[2].width, "a new one leaves its place free");
  assert.deepEqual(toSaved(out).views.map(({ id }) => id), [phone, tablet, laptop], "saved as on the canvas");
  const back = setApart(out, []);
  assert.deepEqual([back.views, back.apart, back.picked], [first.views, [], [laptop]]);
  const moved = setApart({ ...out, views: out.views.map((view) => ({ ...view, x: first.views[2].x })) }, []);
  assert.ok(moved.views[2].x >= moved.views[0].x + moved.views[1].width, "to the right when another one lies there now");
  assert.deepEqual(ids(setApart(first, [phone, tablet, laptop])).length, 1, "one stays");
  assert.deepEqual(setApart(pick(first, []), [laptop]).picked, []);
});

test("turning and a new profile hold for the whole selection; a turned viewport stays turned", () => {
  const turned = rotate(pick(firstCanvas(), [tablet, laptop]));
  assert.deepEqual(sizes(turned), ["390x844", "1024x768", "900x1440"]);
  assert.deepEqual(sizes(setProfile(turned, PROFILES[0])), ["390x844", "844x390", "844x390"]);
  assert.deepEqual(sizes(rotate(turned)), sizes(firstCanvas()));
  const out = rotate(setApart(firstCanvas(), [laptop]), [laptop]);
  assert.deepEqual([out.apart[0].width, sizes(out)], [900, ["390x844", "768x1024"]], "the one of a panel by its id");
});

test("arrange puts one device group in a row and shows all of it again", () => {
  const canvas = arranged(panned(firstCanvas(), box, 40, 0), "rows");
  assert.deepEqual(canvas.views.map(({ x }) => x), [0, 0, 0]);
  assert.ok(canvas.views[2].y > canvas.views[1].y);
  assert.equal(canvas.camera, null);
});

test("zoom keeps the point under the pointer and stops at its limits", () => {
  const at = { x: 300, y: 200 };
  const under = (canvas) => { const { zoom, pan } = cameraOf(canvas, box); return [(at.x - pan.x) / zoom, (at.y - pan.y) / zoom].map(Math.round); };
  const canvas = zoomed(firstCanvas(), box, 0.8, at);
  assert.equal(canvas.camera.zoom, 0.8);
  assert.deepEqual(under(canvas), under(firstCanvas()));
  assert.deepEqual([zoomed(canvas, box, 9, at).camera.zoom, zoomed(canvas, box, 0, at).camera.zoom], [1.5, 0.08]);
  const near = fitPicked(pick(canvas, [phone]), box);
  assert.ok(near.camera.zoom > cameraOf(firstCanvas(), box).zoom);
  assert.equal(fitPicked(pick(firstCanvas(), []), box).camera, null, "nothing picked: the camera stays");
});

test("a saved canvas comes back without its selection and its language", () => {
  const canvas = { ...panned(rotate(pick(firstCanvas(), [phone])), box, 10, 20), tool: "lasso", nav: false, locale: "en", editing: false };
  const back = fromSaved(JSON.parse(JSON.stringify(toSaved(canvas))));
  assert.deepEqual([sizes(back), back.views[0].rotated, back.tool, back.nav], [sizes(canvas), true, "lasso", false]);
  assert.deepEqual([back.picked, back.locale, back.editing], [[laptop], "vi", true]);
  assert.ok(Math.abs(back.camera.zoom - canvas.camera.zoom) < 0.001);
});

test("a saved value that cannot be read gives the first canvas, and a bad viewport is left out", () => {
  for (const value of [undefined, null, 3, "x", {}, { views: "x" }, { views: [null, { id: "a" }] }]) assert.deepEqual(fromSaved(value), firstCanvas());
  const good = { id: "a", profile: "gone", width: 400, height: 800, x: 0, y: 0 };
  const canvas = fromSaved({ views: [good, { ...good }, { ...good, id: "b", width: 90000 }, { ...good, id: "c", x: "1" }, { ...good, id: "d" }], camera: { zoom: 90, pan: { x: 0, y: 0 } }, tool: "saw" });
  assert.deepEqual([ids(canvas), nameOf(canvas.views[0]), canvas.camera, canvas.tool], [["a", "d"], "Tùy chỉnh", null, "frame"]);
  assert.equal(fromSaved({ views: Array.from({ length: 9 }, (_, index) => ({ ...good, id: `${index}` })) }).views.length, MAX_VIEWPORTS);
});

test("the owner's profiles: a viewport takes the new size of its profile, and one whose profile is gone keeps its own", (t) => {
  t.after(() => setProfiles(PROFILES));
  const before = rotate(pick(firstCanvas(), [phone]));
  const saved = toSaved(before);
  setProfiles([{ ...PROFILES[0], width: 400, height: 900 }, { ...PROFILES[2], name: "Máy bàn" }]);
  for (const canvas of [followed(before), fromSaved(saved)]) {
    assert.deepEqual(sizes(canvas), ["900x400", "768x1024", "1440x900"]);
    assert.deepEqual(canvas.views.map(nameOf), ["Điện thoại", "Tùy chỉnh", "Máy bàn"]);
  }
  assert.deepEqual(sizes(firstCanvas()), ["400x900", "1440x900"]);
});
