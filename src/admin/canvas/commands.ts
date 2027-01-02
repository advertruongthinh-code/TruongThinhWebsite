// The commands of the preview canvas (cms-viewports R3 to R7) on the record in hand, for its keys, its bar and its two clusters.
import type { CanvasCommands } from "../app/keymap.ts";
import { canvasShown, closeViewports, focusPanel, openViewport } from "../dock/controller.ts";
import { store } from "../app/store.ts";
import { boxOf, canvasNow, canvasOf, change, zoomBy } from "./store.ts";
import { add, arranged, fitPicked, mainOf, nameOf, pick, pickNext, remove, rotate, slotKey, type Tool } from "./views.ts";

export const STEP = 1.25;
export const setTool = (tool: Tool) => change((canvas) => ({ ...canvas, tool }));
/** Closes the panel of a viewport, which is back on the canvas then (cms-viewports R7). */
export function takeBack(at: string, view: string) {
  closeViewports(at, canvasOf(at).apart.filter((id) => id !== view));
  focusPanel("record");
}
export const canvasCommands: CanvasCommands & { picked: () => boolean; shown: () => boolean } = {
  zoomIn: () => zoomBy(STEP),
  zoomOut: () => zoomBy(1 / STEP),
  full: () => zoomBy(null),
  fit: () => change((canvas) => ({ ...canvas, camera: null })),
  fitPicked: () => change((canvas) => fitPicked(canvas, boxOf())),
  rows: () => change((canvas) => arranged(canvas, "rows")),
  columns: () => change((canvas) => arranged(canvas, "columns")),
  next: () => change((canvas) => pickNext(canvas, 1)),
  previous: () => change((canvas) => pickNext(canvas, -1)),
  rotate: () => change(rotate),
  add: () => change(add),
  remove: () => change(remove),
  open: () => {
    const canvas = canvasNow();
    const main = canvas.views.find(({ id }) => id === mainOf(canvas));
    if (main) openViewport(store.get().at, main.id, slotKey(canvas, main.id), nameOf(main));
  },
  nav: () => change((canvas) => ({ ...canvas, nav: !canvas.nav })),
  frame: () => setTool("frame"),
  lasso: () => setTool("lasso"),
  hand: () => setTool("hand"),
  all: () => change((canvas) => pick(canvas, canvas.views.map(({ id }) => id))),
  none: () => change((canvas) => pick(canvas, [])),
  picked: () => canvasNow().picked.length > 0,
  shown: () => canvasShown(store.get().at),
};
