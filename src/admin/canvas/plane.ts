import { useEffect, useRef, useState, type RefObject } from "react";
import type { Size } from "../dock/rules.ts";
import { windowOf } from "../ui/place.ts";
import type { Point } from "./geometry.ts";
import { typing } from "./ViewportFrame.tsx";

/** The box of a plane on screen and what moves its camera. Those of the first render are kept, so they read nothing of a render. */
export interface Plane { box: () => Size; zoomBy: (factor: number, at: Point) => void; pan: (dx: number, dy: number) => void }

// The wheel, the middle button and Space on a plane with pages on it (cms-viewports R3, R10): the canvas, or the panel of one viewport.
export function usePlane(root: RefObject<HTMLDivElement | null>, given: Plane) {
  const plane = useRef(given).current;
  const [space, setSpace] = useState(false);

  const place = (event: { clientX: number; clientY: number }): Point => {
    const { left, top } = root.current!.getBoundingClientRect();
    return { x: event.clientX - left, y: event.clientY - top };
  };
  const wheel = (event: WheelEvent, at: Point) => {
    if (zooms(event)) plane.zoomBy(wheelFactor(event, plane.box()), at);
    else if (event.shiftKey && !event.deltaX) plane.pan(-event.deltaY, 0);
    else plane.pan(-event.deltaX, -event.deltaY);
  };

  useEffect(() => {
    const node = root.current!;
    const gone = new AbortController();
    const { signal } = gone;
    // Not React's onWheel: that one is passive, and the browser would zoom the whole CMS.
    node.addEventListener("wheel", (event) => {
      event.preventDefault();
      wheel(event, place(event));
    }, { passive: false, signal });
    const spaceKey = (event: KeyboardEvent) => onSpace(event, setSpace);
    node.addEventListener("keydown", (event) => {
      if (event.target !== node) return;
      spaceKey(event);
      const [x, y] = ARROWS[event.key] ?? [];
      if (x === undefined || event.ctrlKey || event.altKey || event.metaKey) return;
      event.preventDefault();
      plane.pan(-x * STEP, -y! * STEP); // towards what lies there, as a scroll goes
    }, { signal });
    windowOf(node).addEventListener("keyup", spaceKey, { signal });
    windowOf(node).addEventListener("blur", () => setSpace(false), { signal });
    return () => gone.abort();
  }, []);

  // Runs once per page a frame loads, so it reads nothing of a render but refs and setters. `scrolls`: a plain wheel is the page's.
  const onPage = (win: Window, scrolls: () => boolean) => {
    const at = (event: MouseEvent): Point => {
      const { left, top, width } = win.frameElement!.getBoundingClientRect();
      const scale = width / win.innerWidth;
      return place({ clientX: left + event.clientX * scale, clientY: top + event.clientY * scale });
    };
    // Where the middle button pans from, on the plane: the frame moves under the pointer, and screen pixels leave out the zoom of the browser.
    let from: Point | null = null;
    win.addEventListener("wheel", (event) => {
      if (!zooms(event) && !from && scrolls()) return;
      event.preventDefault();
      event.stopImmediatePropagation(); // the site's smooth scroll
      if (zooms(event) || !from) wheel(event, at(event));
    }, { passive: false, capture: true });
    win.addEventListener("keydown", (event) => {
      if (typing(event.target)) return;
      onSpace(event, setSpace);
      if (event.key !== "Escape") return;
      root.current?.focus();
      if (!win.document.querySelector("dialog[open]")) event.preventDefault(); // the page of a card would go back to its list
    }, true);
    win.addEventListener("keyup", (event) => onSpace(event, setSpace), true);
    // The page never gets the middle button: the browser would scroll it, a drag of the site would start, and a release over a link, which
    // came along under the pointer, would open a tab.
    for (const type of ["pointerdown", "mousedown", "auxclick"] as const) win.addEventListener(type, (event) => {
      if (event.button !== 1) return;
      event.stopImmediatePropagation();
      if (type !== "pointerdown") event.preventDefault();
      if (type === "mousedown") from = at(event);
    }, true);
    win.addEventListener("pointermove", (event) => {
      if (!(event.buttons & 4)) from = null; // released where no page could see it
      if (!from) return;
      const [now, { x, y }] = [at(event), from];
      from = now;
      plane.pan(now.x - x, now.y - y);
    }, true);
    win.addEventListener("pointerup", () => { from = null; }, true);
  };
  return { space, place, onPage };
}

const ARROWS: Record<string, [x: number, y: number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
const STEP = 60; // px on screen for one press
const zooms = ({ ctrlKey, metaKey }: WheelEvent) => ctrlKey || metaKey; // or the browser zooms the whole CMS
/** Zoom of one wheel step or pinch, the same for a mouse and a touchpad. */
function wheelFactor({ deltaY, deltaMode }: WheelEvent, box: Size) {
  const unit = deltaMode === 1 ? 16 : deltaMode === 2 ? box.height : 1;
  return Math.exp(-Math.max(-50, Math.min(50, deltaY * unit)) * 0.005);
}
function onSpace(event: KeyboardEvent, set: (down: boolean) => void) {
  if (event.code !== "Space") return;
  if (event.type === "keydown") event.preventDefault(); // or the page inside scrolls by a screen
  set(event.type === "keydown");
}
