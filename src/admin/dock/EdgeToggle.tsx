import { DOCK_KEYS } from "../app/keymap.ts";
import { Button } from "../ui/Button.tsx";
import { switchEdge, useDock } from "./controller.ts";
import { EDGE_NAMES, type Edge } from "./panels.ts";

// The button of an edge in the top bar (cms-layout R5). The right edge is about the record on screen: without one its button only says so.
export function EdgeToggle({ edge }: { edge: Edge }) {
  const dock = useDock();
  const name = EDGE_NAMES[edge].toLowerCase();
  const off = !dock || (edge === "right" && !dock.record);
  const label = `${!dock?.open[edge] ? "Mở" : edge === "left" ? "Thu" : "Ẩn"} ${name}`;
  return <Button kind="ghost" icon={`panel-${edge}`} iconOnly label={label} keys={DOCK_KEYS[edge]} aria-disabled={off || undefined} data-tip={off ? `Mở một trang để dùng ${name}` : label} onClick={() => switchEdge(edge)} />;
}
