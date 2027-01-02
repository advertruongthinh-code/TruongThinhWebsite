import { CANVAS_KEYS } from "../app/keymap.ts";
import { flipPageMap, usePageMap } from "../dock/controller.ts";
import { Button } from "../ui/Button.tsx";
import type { IconName } from "../ui/icons.ts";
import { Help } from "../ui/Tooltip.tsx";
import { canvasCommands } from "./commands.ts";
import { hasPageMap } from "./page-map.ts";
import type { Tool } from "./views.ts";

const TOOLS: [Tool, string, IconName][] = [["frame", "Chọn bằng khung", "square-dashed"], ["lasso", "Chọn bằng lasso", "lasso"], ["hand", "Kéo canvas", "hand"]];
const HOW = "Kéo trên nền để chọn nhiều khung: kéo sang phải thì lấy khung nằm trọn, sang trái thì lấy cả khung chạm vào. Giữ Shift để chọn thêm. "
  + "Kéo nhãn của khung để dời, giữ Alt để không bắt dính. Lăn chuột, kéo bằng chuột giữa, hoặc giữ Space rồi kéo để đi, Ctrl+lăn chuột để zoom.";
// The browser makes one Tab stop of the bar, with arrow keys inside it; an older one stops at each button.
const ONE_STOP = { focusgroup: "toolbar wrap" };

type ZoomCommand = "zoomOut" | "full" | "zoomIn" | "fit";
/** The camera buttons of a plane (cms-viewports R5, R7). `keys`: those of the canvas, where it is that one. */
export const ZoomButtons = ({ zoom, on, keys }: { zoom: number; on: Record<ZoomCommand, () => void>; keys?: typeof CANVAS_KEYS }) => (
  <>
    <Button kind="ghost" size="s" icon="minus" iconOnly label="Thu nhỏ" keys={keys?.zoomOut} onClick={on.zoomOut} />
    <button type="button" className="canvas__zoom" aria-label={`Về 100%, đang ${Math.round(zoom * 100)}%`} data-tip="Về 100%" data-tip-keys={keys?.full} onClick={on.full}>{Math.round(zoom * 100)}%</button>
    <Button kind="ghost" size="s" icon="plus" iconOnly label="Phóng to" keys={keys?.zoomIn} onClick={on.zoomIn} />
    <Button kind="ghost" size="s" icon="scan" iconOnly label="Vừa khung" keys={keys?.fit} onClick={on.fit} />
  </>
);

// The one bar on the canvas (cms-viewports R4, R5). A narrow canvas has no maps, so no buttons of them.
export function CanvasTools({ at, tool, zoom, minimap }: { at: string; tool: Tool; zoom: number; minimap: boolean }) {
  const map = usePageMap();
  return (
    <div className="canvas__float canvas__tools" role="toolbar" aria-label="Công cụ của canvas" {...ONE_STOP}>
      <div role="group" aria-label="Kéo chuột để">
        {TOOLS.map(([id, label, icon]) => (
          <Button key={id} kind="ghost" size="s" icon={icon} iconOnly label={label} keys={CANVAS_KEYS[id]} aria-pressed={tool === id} onClick={canvasCommands[id]} />
        ))}
      </div>
      <div role="group" aria-label="Zoom"><ZoomButtons zoom={zoom} on={canvasCommands} keys={CANVAS_KEYS} /></div>
      <div className="canvas__wide" role="group" aria-label="Bản đồ">
        {hasPageMap(at) && <Button kind="ghost" size="s" icon="panel-map" iconOnly label="Bản đồ trang" aria-pressed={map} onClick={flipPageMap} />}
        <Button kind="ghost" size="s" icon="minimap" iconOnly label="Minimap" keys={CANVAS_KEYS.minimap} aria-pressed={minimap} onClick={canvasCommands.minimap} />
      </div>
      <Help about="cách dùng canvas" icon="circle-help">{HOW}</Help>
    </div>
  );
}
