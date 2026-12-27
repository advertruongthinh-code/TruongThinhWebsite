// The canvas of each record opened since the CMS started, and what the account keeps of it for the record's type (cms-viewports R9).
import { useSyncExternalStore } from "react";
import type { Profile } from "../../cms/viewport-profiles.ts";
import { store } from "../app/store.ts";
import { canvasLayout, setCanvasLayout } from "../dock/controller.ts";
import type { Size } from "../dock/rules.ts";
import type { Point } from "./geometry.ts";
import { cameraOf, followed, fromSaved, setProfiles, toSaved, zoomed, type Canvas } from "./views.ts";

const canvases = new Map<string, Canvas>(); // by recordKey
const listeners = new Set<() => void>();
const typeOf = (at: string) => at.slice(0, at.indexOf(":"));
let timer: ReturnType<typeof setTimeout> | undefined;

/** The canvas of a record; one opened for the first time starts from the layout of its type. */
export function canvasOf(at: string): Canvas {
  let canvas = canvases.get(at);
  if (!canvas) canvases.set(at, canvas = fromSaved(canvasLayout(typeOf(at))));
  return canvas;
}
/** The canvas of the open record. */
export const canvasNow = (): Canvas => canvasOf(store.get().at);

export function change(command: (canvas: Canvas) => Canvas) {
  const { at } = store.get();
  const before = canvasOf(at);
  const next = command(before);
  if (next === before) return;
  canvases.set(at, next);
  listeners.forEach((listener) => listener());
  clearTimeout(timer);
  timer = setTimeout(() => setCanvasLayout(typeOf(at), toSaved(next)), 250); // a wheel or a drag is many changes
}

/** The owner saved another list of profiles: every open canvas shows it at once (cms-viewports R8). */
export function changeProfiles(list: readonly Profile[]) {
  setProfiles(list);
  for (const [at, canvas] of canvases) canvases.set(at, followed(canvas));
  listeners.forEach((listener) => listener());
}

export const useCanvas = (at: string): Canvas => useSyncExternalStore((listener) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}, () => canvasOf(at));

// ---------- Room on screen ----------

/** Size of the canvas on screen, which every camera command needs. */
export const box: Size = { width: 0, height: 0 };
/** Zooms by `factor`, or to 100% without one, around a point of the canvas on screen or its middle. */
export const zoomBy = (factor: number | null, at: Point = { x: box.width / 2, y: box.height / 2 }) =>
  change((canvas) => zoomed(canvas, box, factor === null ? 1 : cameraOf(canvas, box).zoom * factor, at));
