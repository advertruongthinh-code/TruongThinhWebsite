// The parts the free version lacks, on public API plus DOM roles only.
import type { DockviewApi, IDockviewGroupPanel, IDockviewPanel } from "dockview-react";
import { useEffect, useState } from "react";

const edgeOf = (group: any): string | null => (group?.api.location.type === "edge" ? group.api.location.position : null);
const later = (fn: () => void) => setTimeout(fn, 0);

// Q5: which tabs of a group are not fully visible in its strip.
export function useHiddenTabs(group: IDockviewGroupPanel, panels: IDockviewPanel[]) {
  const [hidden, setHidden] = useState<string[]>([]);
  useEffect(() => {
    const strip = group.element.querySelector(".dv-tabs-container");
    if (!strip) return;
    const seen = new Map<string, boolean>();
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) seen.set((e.target as HTMLElement).dataset.tabPanelId!, e.intersectionRatio >= 0.99);
      setHidden(group.panels.map((p) => p.id).filter((id) => seen.get(id) === false));
    }, { root: strip, threshold: [0, 0.99, 1] });
    strip.querySelectorAll(".dv-tab").forEach((tab) => io.observe(tab));
    return () => io.disconnect();
  }, [group, panels]);
  return hidden;
}

// Q5: pinned tabs (params.pinned) stay first and out of tab groups, whatever a drag does.
export function keepPinnedFirst(api: DockviewApi) {
  const pinned = (p: IDockviewPanel) => !!(p.params as any)?.pinned;
  let busy = false;
  const sort = (group: IDockviewGroupPanel) => {
    if (busy || !group) return;
    busy = true;
    const active = group.activePanel;
    for (const tg of api.getTabGroups({ groupId: group.id })) for (const p of group.panels) if (pinned(p) && tg.containsPanel(p.id)) tg.removePanel(p.id);
    group.panels.filter(pinned).forEach((p, index) => { if (group.panels[index] !== p) p.api.moveTo({ group, position: "center", index, skipSetActive: true } as any); });
    active?.api.setActive();
    busy = false;
  };
  api.onDidAddPanel((p) => { p.api.onDidParametersChange(() => later(() => sort(p.group))); later(() => sort(p.group)); });
  api.onDidMovePanel(({ panel }) => later(() => sort(panel.group)));
}

// Q7: lock every group the dragged panel may not enter for the length of the drag, mark the others.
export function blockDrops(api: DockviewApi, edgesOf: (id: string) => string[] | undefined) {
  let locked: any[] = [];
  let marked: HTMLElement[] = [];
  const end = () => {
    locked.forEach((g) => { g.locked = false; });
    marked.forEach((el) => delete el.dataset.drop);
    locked = []; marked = [];
  };
  const start = (ids: string[]) => {
    end();
    for (const group of api.groups as any[]) {
      const edge = edgeOf(group);
      const ok = ids.every((id) => (edgesOf(id) ? !!edge && edgesOf(id)!.includes(edge) : !edge));
      if (ok) { group.element.dataset.drop = "ok"; marked.push(group.element); } else { group.locked = "no-drop-target"; locked.push(group); }
    }
  };
  api.onWillDragPanel(({ panel }) => start([panel.id]));
  api.onWillDragGroup(({ group }) => start(group.panels.map((p) => p.id)));
  // An edge takes tabs only, never a split; the outer layout edge would add a grid group.
  api.onWillShowOverlay((e) => { if (e.kind === "edge" || (e.kind === "content" && edgeOf(e.group) && e.position !== "center")) e.preventDefault(); });
  document.addEventListener("dragend", end, true);
  document.addEventListener("drop", () => later(end), true);
  document.addEventListener("pointerup", () => later(end), true); // touch drags have no dragend
}

// Q6: sashes become focusable separators; arrows replay a pointer drag, so min/max and events stay Dockview's.
export function keyboardSashes(api: DockviewApi) {
  const root = document.querySelector<HTMLElement>(".dv-shell, .dv-dockview")!.closest<HTMLElement>("#root")!;
  const parts = (sash: Element) => {
    const split = sash.parentElement!.parentElement!;
    const i = [...sash.parentElement!.children].indexOf(sash);
    const views = [...split.querySelector(":scope > .dv-view-container")!.children] as HTMLElement[];
    return { horizontal: split.classList.contains("dv-horizontal"), before: views[i], after: views[i + 1] };
  };
  const name = (view?: HTMLElement) => [...(view?.querySelectorAll(".dv-tab") ?? [])].map((t) => t.getAttribute("aria-label")).join(", ");
  const sync = () => root.querySelectorAll<HTMLElement>(".dv-sash").forEach((sash) => {
    const { horizontal, before, after } = parts(sash);
    if (!before || !after) return;
    const [a, b] = [before, after].map((v) => (horizontal ? v.offsetWidth : v.offsetHeight));
    sash.tabIndex = sash.classList.contains("dv-disabled") ? -1 : 0;
    const set = (k: string, v: string | number) => { if (sash.getAttribute(k) !== String(v)) sash.setAttribute(k, String(v)); };
    set("role", "separator"); set("aria-orientation", horizontal ? "vertical" : "horizontal");
    set("aria-valuenow", a); set("aria-valuemin", 0); set("aria-valuemax", a + b);
    set("aria-label", `Đổi cỡ ${name(before)} và ${name(after)}`);
  });
  root.addEventListener("keydown", (e) => {
    const sash = e.target as HTMLElement;
    if (!sash.classList.contains("dv-sash")) return;
    const { horizontal } = parts(sash);
    const step = (e.shiftKey ? 50 : 10) * ({ [horizontal ? "ArrowLeft" : "ArrowUp"]: -1, [horizontal ? "ArrowRight" : "ArrowDown"]: 1 }[e.key] ?? 0);
    if (!step) return;
    e.preventDefault();
    const fire = (target: EventTarget, type: string, at: number) => target.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: at, clientY: at }));
    fire(sash, "pointerdown", 0); fire(document, "pointermove", step); fire(document, "pointerup", step);
    sync();
  });
  const queue = () => later(sync);
  api.onDidLayoutChange(queue); api.onDidAddGroup(queue); api.onDidRemoveGroup(queue);
  // onDidLayoutChange stays silent when an edge is resized or collapsed, so watch the views themselves.
  const ro = new ResizeObserver(queue);
  const watch = () => root.querySelectorAll(".dv-view").forEach((view) => ro.observe(view));
  api.onDidAddGroup(() => later(watch)); later(watch);
  queue();
}

// Q6: Delete and Backspace on a tab are Dockview's own; stop them for edge and pinned tabs.
export function tabKeys(api: DockviewApi, isEdgePanel: (id: string) => boolean) {
  document.addEventListener("keydown", (e) => {
    const id = (e.target as HTMLElement).dataset?.tabPanelId;
    if (!id || (e.key !== "Delete" && e.key !== "Backspace")) return;
    if (isEdgePanel(id) || (api.getPanel(id)?.params as any)?.pinned) e.stopPropagation();
  }, true);
}
