import { CANVAS_KEYS } from "../app/keymap.ts";
import { Button } from "../ui/Button.tsx";
import type { IconName } from "../ui/icons.ts";
import { Help } from "../ui/Tooltip.tsx";
import { canvasCommands } from "./commands.ts";
import type { Canvas, Tool } from "./views.ts";

const TOOLS: [Tool, string, IconName][] = [["frame", "Chọn bằng khung", "square-dashed"], ["lasso", "Chọn bằng lasso", "lasso"], ["hand", "Kéo canvas", "hand"]];
const HOW = "Kéo trên nền để chọn nhiều khung: kéo sang phải thì lấy khung nằm trọn, sang trái thì lấy cả khung chạm vào. Giữ Shift để chọn thêm. "
  + "Kéo nhãn của khung để dời, giữ Alt để không bắt dính. Lăn chuột, kéo bằng chuột giữa, hoặc giữ Space rồi kéo để đi, Ctrl+lăn chuột để zoom.";

// What a drag on the ground of the canvas does (cms-viewports R4).
export const ToolCluster = ({ canvas }: { canvas: Canvas }) => (
  <div className="canvas__float canvas__tools" role="toolbar" aria-label="Công cụ của canvas">
    {TOOLS.map(([id, label, icon]) => (
      <Button key={id} kind="ghost" size="s" icon={icon} iconOnly label={label} keys={CANVAS_KEYS[id]} aria-pressed={canvas.tool === id} onClick={canvasCommands[id]} />
    ))}
    <Help about="cách dùng canvas">{HOW}</Help>
  </div>
);
