// The right-click menus of a tab or strip icon, and of the chip of a tab group (cms-layout R10): what does not apply to the place is left
// out, never greyed.
import type { DockviewGroupPanel, IDockviewPanel, ITabGroup } from "dockview";
import { DOCK_KEYS } from "../app/keymap.ts";
import type { MenuEntry } from "../ui/Menu.tsx";
import { reloadFrames } from "../canvas/preview.ts";
import { toast } from "../app/store.ts";
import { state } from "../state.js";
import { addToTabGroup, canvasKey, closeTab, dissolve, edgeGroups, isPinned, leaveTabGroup, maximize, maximized, mayClose, nameTabGroup, pinTab, popOut, recordOf, splitTab, tabGroupOf, tabGroupsOf, tabsIn, tabStep, workspaceGroups } from "./controller.ts";
import { panelOf } from "./panels.ts";
import { canSplit, TAB_COLORS } from "./rules.ts";

const HALVES = [["Trái", "left"], ["Phải", "right"], ["Trên", "top"], ["Dưới", "bottom"]] as const;
/** Clusters of entries with a separator between them. */
const clusters = (...all: MenuEntry[][]): MenuEntry[] => all.filter(({ length }) => length).flatMap((entries, index) => (index ? [null, ...entries] : entries));

/** "Làm mới" (cms-layout R2): a tab of a record loads its frames again, Media and So sánh their lists. */
const reload = (panel: IDockviewPanel) => {
  const at = recordOf(panel);
  if (at) reloadFrames(at, panel.api.component === "viewport" ? panel.id : canvasKey(panel));
  else state.dispatchEvent(new Event(panel.api.component === "compare" ? "compare" : "library"));
};

export function tabMenu(panel: IDockviewPanel): MenuEntry[] {
  const spec = panelOf(panel.api.component)!;
  const { group } = panel;
  const placesAmong = (groups: readonly DockviewGroupPanel[]): MenuEntry[] => [
    ...(group.size > 1 ? HALVES.filter(([, half]) => canSplit(spec, spec.edge, half, group.api, groups.length)) : []).map(([label, position]) => ({ label, run: () => panel.api.moveTo({ group, position }) })),
    ...(spec.id === "record" && recordOf(panel) ? [{ label: "Chia phải", run: () => splitTab(panel, "right") }, { label: "Chia dưới", run: () => splitTab(panel, "below") }] : []),
    ...groups.filter((other) => other !== group).map((other) => ({ label: `Nhóm của ${other.activePanel?.title}`, run: () => panel.api.moveTo({ group: other, position: "center" }) })),
  ];
  const places = placesAmong(spec.edge ? edgeGroups(spec.edge) : workspaceGroups());
  if (spec.edge) return places.length ? [{ label: "Chuyển tới", items: places }] : [];
  const closable = group.panels.filter(mayClose);
  const others = closable.filter((other) => other !== panel);
  const mine = tabGroupOf(panel);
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
      { label: isPinned(panel) ? "Bỏ ghim tab" : "Ghim tab", keys: DOCK_KEYS.pin, run: () => pinTab(panel) },
      ...(workspaceGroups().length > 1 ? [{ label: maximized.isOpen() ? "Hiện lại bố cục" : "Phóng to group", keys: DOCK_KEYS.maximize, run: () => maximize(panel) }] : []),
      ...(isPinned(panel) ? [] : [{ label: "Thêm vào nhóm tab", keys: "N", items: clusters(
        [{ label: "Nhóm mới", run: () => addToTabGroup(panel) }],
        tabGroupsOf(group).map((tabGroup) => ({ label: tabGroup.label, checked: tabGroup === mine, run: () => addToTabGroup(panel, tabGroup) })),
        mine ? [{ label: "Bỏ khỏi nhóm", run: () => leaveTabGroup(panel) }] : [],
      ) }]),
    ],
    [
      ...(steps.length ? [{ label: "Sắp lại", items: steps }] : []),
      ...(places.length ? [{ label: "Chuyển tới", items: places }] : []),
      ...(spec.popout ? [{ label: "Mở thành cửa sổ riêng", run: () => { if (!popOut(panel)) toast("Trình duyệt chặn cửa sổ mới. Cho phép cửa sổ bật lên cho trang này rồi thử lại."); } }] : []),
    ],
  );
}

export const chipMenu = (tabGroup: ITabGroup): MenuEntry[] => [
  { label: "Đổi tên", run: () => nameTabGroup(tabGroup) },
  { label: "Màu", items: Object.entries(TAB_COLORS).map(([id, label]) => ({ label, swatch: `var(--dv-tab-group-color-${id})`, checked: tabGroup.color === id, run: () => tabGroup.setColor(id) })) },
  { label: "Bỏ nhóm", run: () => dissolve(tabGroup) },
  { label: "Đóng các tab trong nhóm", run: () => tabsIn(tabGroup).forEach(closeTab) },
];
