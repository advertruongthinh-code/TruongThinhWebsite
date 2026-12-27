import type { PointerEvent, ReactNode } from "react";
import { CANVAS_KEYS } from "../app/keymap.ts";
import { Button } from "../ui/Button.tsx";
import { canvasCommands } from "./commands.ts";
import { minimap, type Rect } from "./geometry.ts";
import { change } from "./store.ts";
import type { Size } from "../dock/rules.ts";
import { cameraOf, mainOf, type Canvas } from "./views.ts";

const MAP = { width: 168, height: 108 };
const boxOf = ({ x, y, width, height }: Rect) => ({ left: x, top: y, width, height });

type ZoomCommand = "zoomOut" | "full" | "zoomIn" | "fit";
/** The camera buttons of a plane (cms-viewports R5, R7). `keys`: those of the canvas, where it is that one. */
export const ZoomBar = ({ label, zoom, on, keys, children }: { label: string; zoom: number; on: Record<ZoomCommand, () => void>; keys?: typeof CANVAS_KEYS; children?: ReactNode }) => (
  <div role="toolbar" aria-label={label}>
    <Button kind="ghost" size="s" icon="minus" iconOnly label="Thu nhỏ" keys={keys?.zoomOut} onClick={on.zoomOut} />
    <button type="button" className="canvas__zoom" aria-label={`Về 100%, đang ${Math.round(zoom * 100)}%`} data-tip="Về 100%" data-tip-keys={keys?.full} onClick={on.full}>{Math.round(zoom * 100)}%</button>
    <Button kind="ghost" size="s" icon="plus" iconOnly label="Phóng to" keys={keys?.zoomIn} onClick={on.zoomIn} />
    <Button kind="ghost" size="s" icon="scan" iconOnly label="Vừa khung" keys={keys?.fit} onClick={on.fit} />
    {children}
  </div>
);

// Camera buttons over a minimap (cms-viewports R5).
export function NavCluster({ canvas, box }: { canvas: Canvas; box: Size }) {
  const { zoom, pan } = cameraOf(canvas, box);
  const map = minimap(canvas.views, { x: -pan.x / zoom, y: -pan.y / zoom, width: box.width / zoom, height: box.height / zoom }, MAP);
  const go = (event: PointerEvent) => {
    if (event.type === "pointerdown") event.currentTarget.setPointerCapture(event.pointerId);
    else if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
    const { left, top } = event.currentTarget.getBoundingClientRect();
    const x = map.left + (event.clientX - left) / map.scale;
    const y = map.top + (event.clientY - top) / map.scale;
    change((now) => ({ ...now, camera: { zoom, pan: { x: box.width / 2 - x * zoom, y: box.height / 2 - y * zoom } } }));
  };
  return (
    <div className="canvas__float canvas__nav">
      <ZoomBar label="Điều hướng canvas" zoom={zoom} on={canvasCommands} keys={CANVAS_KEYS}>
        <Button kind="ghost" size="s" icon="focus" iconOnly label="Vừa vùng chọn" keys={CANVAS_KEYS.fitPicked} disabled={!canvas.picked.length} onClick={canvasCommands.fitPicked} />
      </ZoomBar>
      <div className="canvas__map" role="img" aria-label="Bản đồ nhỏ của canvas" data-tip="Bấm hoặc kéo để đi tới chỗ đó" onPointerDown={go} onPointerMove={go}>
        {map.views.map((view, index) => <i key={canvas.views[index].id} data-main={canvas.views[index].id === mainOf(canvas) || undefined} style={boxOf(view)} />)}
        <i className="canvas__seen" style={boxOf(map.visible)} />
      </div>
    </div>
  );
}
