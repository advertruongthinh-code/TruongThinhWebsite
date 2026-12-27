// The commands of the preview canvas (cms-viewports R3 to R7) on the open record, for its keys, its bar and its two clusters.
import type { CanvasCommands } from "../app/keymap.ts";
import { box, canvasNow, change, zoomBy } from "./store.ts";
import { add, arranged, fitPicked, pick, pickNext, remove, rotate, type Tool } from "./views.ts";

const STEP = 1.25;
export const setTool = (tool: Tool) => change((canvas) => ({ ...canvas, tool }));
export const canvasCommands: CanvasCommands & { picked: () => boolean } = {
  zoomIn: () => zoomBy(STEP),
  zoomOut: () => zoomBy(1 / STEP),
  full: () => zoomBy(null),
  fit: () => change((canvas) => ({ ...canvas, camera: null })),
  fitPicked: () => change((canvas) => fitPicked(canvas, box)),
  rows: () => change((canvas) => arranged(canvas, "rows")),
  columns: () => change((canvas) => arranged(canvas, "columns")),
  next: () => change((canvas) => pickNext(canvas, 1)),
  previous: () => change((canvas) => pickNext(canvas, -1)),
  rotate: () => change(rotate),
  add: () => change(add),
  remove: () => change(remove),
  nav: () => change((canvas) => ({ ...canvas, nav: !canvas.nav })),
  frame: () => setTool("frame"),
  lasso: () => setTool("lasso"),
  hand: () => setTool("hand"),
  all: () => change((canvas) => pick(canvas, canvas.views.map(({ id }) => id))),
  none: () => change((canvas) => pick(canvas, [])),
  picked: () => canvasNow().picked.length > 0,
};
