import assert from "node:assert/strict";
import test from "node:test";
import { cropOf, movedBy, viewOf, wholeView, withRatio, zoomedAt, zoomOf } from "../../src/cms/crop.ts";
import { CARD_RATIOS, matchesRatio } from "../../src/cms/ratios.ts";

const square = { width: 1200, height: 1200 };
const held = ([x, y, w, h], { width, height }) => [x, y, w, h].every(Number.isSafeInteger) && x >= 0 && y >= 0 && w > 0 && h > 0 && x + w <= width && y + h <= height;

test("cms-editor-media R4: a square photo at 3:4 gives 900 x 1200 in the middle, and 2:3 keeps the centre", () => {
  const view = wholeView(square, [3, 4]);
  assert.deepEqual(cropOf(view), [150, 0, 900, 1200]);
  assert.deepEqual(cropOf(withRatio(square, view, [2, 3])), [200, 0, 800, 1200]);
});

test("cms-editor-media R4: a move stops at the edge of the photo", () => {
  const view = wholeView(square, [3, 4]);
  assert.deepEqual(cropOf(movedBy(square, view, 40, 90)), [190, 0, 900, 1200]);
  assert.deepEqual(cropOf(movedBy(square, view, -9000, 0)), [0, 0, 900, 1200]);
  assert.deepEqual(cropOf(movedBy(square, view, 9000, 0)), [300, 0, 900, 1200]);
});

test("cms-editor-media R4: a zoom keeps the point under the pointer and never leaves an empty bar", () => {
  const start = wholeView(square, [1, 1]);
  const near = zoomedAt(square, start, 2, { x: 300, y: 600 });
  assert.deepEqual(cropOf(near), [150, 300, 600, 600]);
  assert.equal(zoomOf(square, near), 2);
  assert.deepEqual(cropOf(zoomedAt(square, near, 0.1)), [0, 0, 1200, 1200]);
  assert.equal(zoomOf(square, zoomedAt(square, start, 1000)), 8);
  // A small wheel step still moves a crop that has few steps.
  const tiny = wholeView({ width: 160, height: 90 }, [16, 9]);
  assert.equal(zoomedAt({ width: 160, height: 90 }, tiny, 1.001).step, 9);
});

test("cms-editor-media R4: a placement opens as it is, one from before the CMS at the nearest ratio", () => {
  const ratios = [[2, 3], [3, 4]];
  assert.deepEqual(cropOf(viewOf(square, ratios, [10, 20, 600, 800])), [10, 20, 600, 800]);
  assert.deepEqual(cropOf(viewOf(square, ratios)), [150, 0, 900, 1200]);
});

test("cms-editor-media R4: whatever is done, the crop is four whole numbers inside the photo at its ratio", () => {
  for (const media of [{ width: 1613, height: 907 }, { width: 733, height: 1999 }, { width: 161, height: 90 }]) {
    for (const ratio of CARD_RATIOS) {
      let view = wholeView(media, ratio);
      for (const [factor, dx, dy] of [[1.3, 17.5, -4.2], [2.1, -900, 33.3], [0.7, 0.5, 0.5], [9, 12.1, 700], [0.01, -3.3, 1]]) {
        view = movedBy(media, zoomedAt(media, view, factor, { x: 11.5, y: 80.25 }), dx, dy);
        const crop = cropOf(view);
        assert.ok(held(crop, media), `${crop} in ${media.width} x ${media.height}`);
        assert.ok(matchesRatio(crop, ratio), `${crop} at ${ratio}`);
      }
    }
  }
});
