import type { DockviewGroupPanel } from "dockview";
import { edgeOf } from "./controller.ts";

// The head of an edge group (cms-ui-system R10): the panel's name. A bottom group shows its tabs in its place.
export function EdgeTitle({ group }: { group: DockviewGroupPanel }) {
  const edge = edgeOf(group);
  return edge && edge !== "bottom" && <h2 className="dock-edge-title">{group.activePanel?.title}</h2>;
}
