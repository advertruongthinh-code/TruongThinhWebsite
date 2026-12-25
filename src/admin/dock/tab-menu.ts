// The right-click menu of a tab or strip icon (cms-layout R10): what does not apply to the place is left out, never greyed. Reload,
// close others, tab groups, reorder, split and its own window come with their steps.
import type { IDockviewPanel } from "dockview";
import { DOCK_KEYS } from "../app/keymap.ts";
import type { MenuEntry } from "../ui/Menu.tsx";
import { closeTab, edgeOf, isPinned, maximize, maximized, mayClose, moveToEdge, pinTab, workspaceGroups } from "./controller.ts";
import { EDGE_NAMES, panelOf } from "./panels.ts";

const HALVES = [["Trái", "left"], ["Phải", "right"], ["Trên", "top"], ["Dưới", "bottom"]] as const;

export function tabMenu(panel: IDockviewPanel): MenuEntry[] {
  const { kind, edges } = panelOf(panel.api.component)!;
  const { group } = panel;
  if (kind === "edge") {
    const others = edges.filter((edge) => edge !== edgeOf(group));
    return others.length ? [{ label: "Chuyển tới", items: others.map((edge) => ({ label: EDGE_NAMES[edge], run: () => moveToEdge(panel.id, edge) })) }] : [];
  }
  const places: MenuEntry[] = [
    ...(group.size > 1 ? HALVES.map(([label, position]) => ({ label, run: () => panel.api.moveTo({ group, position }) })) : []),
    ...workspaceGroups().filter((other) => other !== group).map((other) => ({ label: `Nhóm của ${other.activePanel?.title}`, run: () => panel.api.moveTo({ group: other, position: "center" }) })),
  ];
  return [
    ...(mayClose(panel) ? [{ label: "Đóng tab", run: () => closeTab(panel) }, null] : []),
    { label: isPinned(panel) ? "Bỏ ghim tab" : "Ghim tab", keys: DOCK_KEYS.pin, run: () => pinTab(panel) },
    ...(workspaceGroups().length > 1 ? [{ label: maximized.isOpen() ? "Hiện lại bố cục" : "Phóng to group", keys: DOCK_KEYS.maximize, run: () => maximize(panel) }] : []),
    ...(places.length ? [null, { label: "Chuyển tới", items: places }] : []),
  ];
}
