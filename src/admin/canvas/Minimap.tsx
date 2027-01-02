import { useRef, type PointerEvent } from "react";
import type { Size } from "../dock/rules.ts";
import { minimap, type Point, type Rect } from "./geometry.ts";
import { change } from "./store.ts";
import { cameraOf, goTo, mainOf, type Canvas } from "./views.ts";

const MAP = { width: 168, height: 108 };
const PRESS = 4; // px a press may move and still be a click
const boxOf = ({ x, y, width, height }: Rect) => ({ left: x, top: y, width, height });

/** The viewports made small, with what of them is in sight (cms-viewports R5). A press on one picks it and goes there; a drag moves the canvas. */
export function Minimap({ canvas, box, tab }: { canvas: Canvas; box: Size; tab: string }) {
  const { zoom, pan } = cameraOf(canvas, box);
  const map = minimap(canvas.views, { x: -pan.x / zoom, y: -pan.y / zoom, width: box.width / zoom, height: box.height / zoom }, MAP);
  const press = useRef<{ from: Point; moved: boolean }>(null);
  const place = ({ clientX, clientY, currentTarget }: PointerEvent): Point => {
    const { left, top } = currentTarget.getBoundingClientRect();
    return { x: clientX - left, y: clientY - top };
  };
  // That point of the canvas comes to the middle.
  const go = ({ x, y }: Point) => change((now) => ({ ...now, camera: { zoom, pan: { x: box.width / 2 - (map.left + x / map.scale) * zoom, y: box.height / 2 - (map.top + y / map.scale) * zoom } } }), tab);
  const onPointerDown = (event: PointerEvent) => {
    if (event.button) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    press.current = { from: place(event), moved: false };
  };
  const onPointerMove = (event: PointerEvent) => {
    const now = press.current;
    if (!now) return;
    const at = place(event);
    now.moved ||= Math.hypot(at.x - now.from.x, at.y - now.from.y) >= PRESS;
    if (now.moved) go(at);
  };
  const onPointerUp = (event: PointerEvent) => {
    const now = press.current;
    press.current = null;
    if (!now || now.moved || event.type === "pointercancel") return;
    const { x, y } = now.from;
    const index = map.views.findLastIndex((view) => x >= view.x && x <= view.x + view.width && y >= view.y && y <= view.y + view.height);
    if (index < 0) go(now.from);
    else change((state) => goTo(state, box, state.views[index].id), tab);
  };
  return (
    <div className="canvas__float canvas__map" role="img" aria-label="Minimap của canvas" data-tip="Bấm một viewport để tới đó, kéo để dời canvas" onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}>
      {map.views.map((view, index) => <i key={canvas.views[index].id} data-main={canvas.views[index].id === mainOf(canvas) || undefined} style={boxOf(view)} />)}
      <i className="canvas__seen" style={boxOf(map.visible)} />
    </div>
  );
}
