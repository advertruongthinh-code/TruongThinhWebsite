import { DOCK_KEYS } from "../app/keymap.ts";
import { Button } from "../ui/Button.tsx";
import { switchEdge, useDock } from "./controller.ts";
import { EDGE_NAMES, type Edge } from "./panels.ts";

// The button of an edge in the top bar (cms-layout R5). It keeps its place when there is nothing to open.
export function EdgeToggle({ edge }: { edge: Edge }) {
  const dock = useDock();
  const open = dock?.edges[edge].state === "open";
  const does = !open ? "Mở" : edge === "left" ? "Thu" : "Ẩn";
  return <Button kind="ghost" icon={`panel-${edge}`} iconOnly label={`${does} ${EDGE_NAMES[edge].toLowerCase()}`} keys={DOCK_KEYS[edge]} disabled={!dock?.groups[edge].length} onClick={() => switchEdge(edge)} />;
}
