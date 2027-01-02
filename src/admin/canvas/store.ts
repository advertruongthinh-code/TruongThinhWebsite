// The canvas of each record with a tab, and what the account keeps of it for the record's type (cms-viewports R9). Two tabs of
// one record have a canvas each that differ in their camera only; the key of the second is the recordKey, a space and the id of its tab.
import { useSyncExternalStore } from "react";
import type { Profile } from "../../cms/viewport-profiles.ts";
import { store } from "../app/store.ts";
import { canvasInUse, canvasLayout, setCanvasLayout } from "../dock/controller.ts";
import type { Size } from "../dock/rules.ts";
import type { Point } from "./geometry.ts";
import { allSeen, cameraOf, followed, fromSaved, setProfiles, toSaved, zoomed, type Canvas } from "./views.ts";

const canvases = new Map<string, Canvas>();
const lately = new Map<string, ReturnType<typeof toSaved>>(); // layouts of a type that are not written yet
const listeners = new Set<() => void>();
const typeOf = (at: string) => at.slice(0, at.indexOf(":"));
let timer: ReturnType<typeof setTimeout> | undefined;

const recordIn = (key: string) => key.split(" ")[0];

/** One opened for the first time starts from the layout of its type, a second one of a record with all viewports in sight. */
export function canvasOf(key: string): Canvas {
  let canvas = canvases.get(key);
  if (!canvas) canvases.set(key, canvas = key === recordIn(key) ? fromSaved(lately.get(typeOf(key)) ?? canvasLayout(typeOf(key))) : { ...canvasOf(recordIn(key)), camera: null });
  return canvas;
}
/** Lets go of the canvas of every record that no tab shows: the next time it opens, it starts from the layout of its type (R9). */
export function keepCanvases(shown: readonly string[]) {
  for (const key of canvases.keys()) if (!shown.includes(recordIn(key))) canvases.delete(key);
}
/** The one of the page in hand, in the tab that was used last. */
export const keyNow = (): string => canvasInUse(store.get().page);
export const canvasNow = (): Canvas => canvasOf(keyNow());

export function change(command: (canvas: Canvas) => Canvas, key = keyNow()) {
  const before = canvasOf(key);
  const next = command(before);
  if (next === before) return;
  for (const [other, { camera }] of canvases) if (other !== key && recordIn(other) === recordIn(key)) canvases.set(other, { ...next, camera });
  canvases.set(key, next);
  listeners.forEach((listener) => listener());
  clearTimeout(timer);
  lately.set(typeOf(key), toSaved(next));
  timer = setTimeout(() => { // a wheel or a drag is many changes
    for (const [type, layout] of lately) setCanvasLayout(type, layout);
    lately.clear();
  }, 250);
}

/** The owner saved another list of profiles: every open canvas shows it at once (cms-viewports R8). */
export function changeProfiles(list: readonly Profile[]) {
  setProfiles(list);
  for (const [key, canvas] of canvases) canvases.set(key, followed(canvas));
  listeners.forEach((listener) => listener());
}

export const useCanvas = (key: string): Canvas => useSyncExternalStore((listener) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}, () => canvasOf(key));

// ---------- Minimap (R5) ----------

// null: it comes by itself when a viewport is out of sight. Else what the user asked for, until the CMS loads again.
let asked: boolean | null = null;
const hasMinimap = (canvas: Canvas, box: Size) => asked ?? !allSeen(canvas, box);
export const flipMinimap = () => {
  asked = !hasMinimap(canvasNow(), boxOf());
  listeners.forEach((listener) => listener());
};
export function useMinimap(canvas: Canvas, box: Size): boolean {
  useSyncExternalStore((listener) => {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  }, () => asked);
  return hasMinimap(canvas, box);
}

// ---------- Room on screen ----------

const boxes = new Map<string, Size>();
/** Size of a canvas on screen, which every camera command needs; always the same object. */
export function boxOf(key = keyNow()): Size {
  let box = boxes.get(key);
  if (!box) boxes.set(key, box = { width: 0, height: 0 });
  return box;
}
/** Zooms by `factor`, or to 100% without one, around a point of the canvas on screen or its middle. */
export function zoomBy(factor: number | null, point?: Point, key?: string) {
  const box = boxOf(key);
  change((canvas) => zoomed(canvas, box, factor === null ? 1 : cameraOf(canvas, box).zoom * factor, point ?? { x: box.width / 2, y: box.height / 2 }), key);
}
