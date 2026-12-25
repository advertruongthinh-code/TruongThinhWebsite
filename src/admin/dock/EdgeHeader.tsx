import type { DockviewGroupPanel } from "dockview";
import { DOCK_KEYS } from "../app/keymap.ts";
import { Button } from "../ui/Button.tsx";
import { collapseEdge, edgeOf } from "./controller.ts";
import { EDGE_NAMES } from "./panels.ts";

// The head of an edge group (cms-ui-system R10): the panel's name, then "Thu mép". A bottom group shows its tabs in place of the name.
export function EdgeTitle({ group }: { group: DockviewGroupPanel }) {
  const edge = edgeOf(group);
  return edge && edge !== "bottom" && <h2 className="dock-edge-title">{group.activePanel?.title}</h2>;
}

export function EdgeClose({ group }: { group: DockviewGroupPanel }) {
  const edge = edgeOf(group);
  return edge && <Button kind="ghost" size="s" icon={`panel-${edge}`} iconOnly label={`Thu ${EDGE_NAMES[edge].toLowerCase()}`} keys={DOCK_KEYS[edge]} onClick={() => collapseEdge(edge, group.activePanel?.id)} />;
}
