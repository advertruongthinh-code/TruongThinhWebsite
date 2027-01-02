// The right-click menu of a tab or strip icon (cms-layout R10): what does not apply to the place is left out, never greyed.
import type { DockviewGroupPanel, IDockviewPanel } from "dockview";
import { DOCK_KEYS } from "../app/keymap.ts";
import type { MenuEntry } from "../ui/Menu.tsx";
import { reloadFrames } from "../canvas/preview.ts";
import { toast } from "../app/store.ts";
import { state } from "../state.js";
import { canvasKey, closeTab, colorTabs, edgeGroups, foldTabs, isHeld, isPinned, isViewport, maximize, maximized, mayClose, moveTab, pinTab, popOut, recordOf, splitTab, tabGroupOf, tabStep, workspaceGroups } from "./controller.ts";
import { panelOf } from "./panels.ts";
import { canSplit, TAB_COLORS } from "./rules.ts";

const HALVES = [["Trái", "left"], ["Phải", "right"], ["Trên", "top"], ["Dưới", "bottom"]] as const;
/** Clusters of entries with a separator between them. */
const clusters = (...all: MenuEntry[][]): MenuEntry[] => all.filter(({ length }) => length).flatMap((entries, index) => (index ? [null, ...entries] : entries));

/** "Làm mới" (cms-layout R2): a tab of a record loads its frames again, Media and So sánh their lists. */
const reload = (panel: IDockviewPanel) => {
  const at = recordOf(panel);
  if (at) reloadFrames(at, isViewport(panel) ? panel.id : canvasKey(panel));
  else state.dispatchEvent(new Event("compare"));
};

export function tabMenu(panel: IDockviewPanel): MenuEntry[] {
  const spec = panelOf(panel.api.component)!;
  const { group } = panel;
  const placesAmong = (groups: readonly DockviewGroupPanel[]): MenuEntry[] => [
    ...(group.size > 1 ? HALVES.filter(([, half]) => canSplit(spec, spec.edge, half, group.api, groups.length)) : []).map(([label, position]) => ({ label, run: () => moveTab(panel, { group, position }) })),
    ...(spec.id === "record" && recordOf(panel) ? [{ label: "Chia phải", run: () => splitTab(panel, "right") }, { label: "Chia dưới", run: () => splitTab(panel, "below") }] : []),
    ...groups.filter((other) => other !== group).map((other) => ({ label: `Group của ${other.activePanel?.title}`, run: () => moveTab(panel, { group: other }) })),
  ];
  const places = placesAmong(spec.edge ? edgeGroups(spec.edge) : workspaceGroups());
  if (spec.edge) return places.length ? [{ label: "Chuyển tới", items: places }] : [];
  const closable = group.panels.filter((other) => mayClose(other) && !isHeld(other));
  // A viewport keeps the tab of its page, and that one keeps them all (R9).
  const others = closable.filter((other) => other !== panel && !(recordOf(panel) && recordOf(other) === recordOf(panel) && isViewport(other) !== isViewport(panel)));
  const { color, size, folded } = tabGroupOf(panel);
  const steps = ([["Sang trái", -1], ["Sang phải", 1]] as const).flatMap(([label, step]) => {
    const run = tabStep(panel, step);
    return run ? [{ label, run }] : [];
  });
  return clusters(
    [
      ...(mayClose(panel) ? [{ label: "Đóng tab", run: () => closeTab(panel) }] : []),
      ...(others.length ? [{ label: "Đóng các tab khác", run: () => others.forEach(closeTab) }, { label: "Đóng tất cả", run: () => closable.forEach(closeTab) }] : []),
    ],
    spec.reload ? [{ label: "Làm mới", keys: "L", run: () => reload(panel) }] : [],
    [
      ...(isViewport(panel) ? [] : [{ label: isPinned(panel) ? "Bỏ ghim tab" : "Ghim tab", keys: DOCK_KEYS.pin, run: () => pinTab(panel) }]),
      ...(workspaceGroups().length > 1 ? [{ label: maximized.isOpen() ? "Hiện lại bố cục" : "Phóng to group", keys: DOCK_KEYS.maximize, run: () => maximize(panel) }] : []),
    ],
    [
      ...(size ? [{ label: folded ? "Mở nhóm tab" : "Thu nhóm tab", run: () => foldTabs(recordOf(panel)) }] : []),
      ...(color && !isViewport(panel) ? [{ label: "Màu", items: Object.entries(TAB_COLORS).map(([id, label]) => ({ label, swatch: `var(--dv-tab-group-color-${id})`, checked: color === id, run: () => colorTabs(recordOf(panel)!, id) })) }] : []),
    ],
    [
      ...(steps.length ? [{ label: "Sắp lại", items: steps }] : []),
      ...(places.length ? [{ label: "Chuyển tới", items: places }] : []),
      ...(spec.popout ? [{ label: "Mở thành cửa sổ riêng", keys: "R", run: () => { if (!popOut(panel)) toast("Trình duyệt chặn cửa sổ mới. Cho phép cửa sổ bật lên cho trang này rồi thử lại."); } }] : []),
    ],
  );
}
