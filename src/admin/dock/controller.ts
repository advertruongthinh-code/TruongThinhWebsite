// The two docks (cms-layout "Cách dựng"): the outer one holds the edges around one locked group, the inner one in that group is the
// workspace. This file wires rules.ts, layout.ts, history.ts and sash.ts to them; Dock.tsx draws what Dockview leaves to the CMS.
import { useSyncExternalStore } from "react";
import { createDockview, type DockviewApi, type DockviewComponentOptions, type DockviewGroupPanel, type DockviewPanelApi, type IDockviewPanel, type ITabGroup } from "dockview";
import { panelHost } from "../app/panel-hosts.ts";
import { createHistory } from "./history.ts";
import { DOCKVIEW, EDGE_SIZE, framed, frameOf, readWorkspace, savedSizes, VERSION, WORKSPACE, writeWorkspace, type Edges, type Frame, type Workspace } from "./layout.ts";
import { EDGES, panelOf, type Edge, type Panel } from "./panels.ts";
import { canClose, canDrop, canSplit, closeEdge, dropAt, EDGE_MIN, EDGE_SPLIT, edgeMax, FOLDED, nextTabGroup, pinnedFirst, slideState, stepAt, TAB_COLORS, toggleEdge, WORKSPACE_MIN, type At, type Beside, type EdgeState, type Half } from "./rules.ts";
import { dragToHide, followPointer } from "./sash.ts";
import { dragTab, type Area, type Box, type Row } from "./tab-drag.ts";

const RECORD_TAB = "record:open"; // shortcut: one tab for the open record, until several records open side by side (cms-dock R5)
const FOOT = 77; // Cài đặt and Đăng xuất at the end of the open left edge (dockview-theme.css)
const HALVES: readonly Half[] = ["left", "right", "top", "bottom"];
const BAND = 64; // how near to the side of the window an edge that shows nothing takes a tab
const RESIZED_MS = 150; // a window that has kept its size this long is done changing it
const theme = (colorScheme: "light" | "dark") => ({ name: "tt", className: "dockview-theme-tt", colorScheme, tabGroupIndicator: "none" }) as const;
const said = (what: string) => (title: string) => `${what} ${title}`;

/** Something of the CMS inside an element that Dockview places; Dock.tsx draws it there. */
export type Part = { key: string; element: HTMLElement } & (
  | { kind: "tab"; panel: DockviewPanelApi }
  | { kind: "chip"; tabGroup: ITabGroup }
  | { kind: "head" | "list" | "maximize"; group: DockviewGroupPanel }
  | { kind: "watermark" | "foot" });
type PartContent = Part extends infer P ? (P extends Part ? Omit<P, "key" | "element"> : never) : never;
export interface EdgeGroup { id: string; active: string | undefined; tabs: { id: string; title: string }[] }

let root: HTMLElement;
let outer: DockviewApi;
let inner: DockviewApi;
let sashes: ReturnType<typeof dragToHide>[] = [];
let edges: Edges;
let canvas: Workspace["canvas"] = {};
let history: ReturnType<typeof createHistory<ReturnType<typeof snapshot>>>;
let save: (workspace: Workspace | null) => void;
let dragged: IDockviewPanel | null = null;
let busy = false; // a load or a sash drag: what the docks say meanwhile is no change of the user yet
let queued = false;
let resizing: ReturnType<typeof setTimeout> | undefined; // the window changes its size: what moves now is no step
let foot: HTMLElement;
let undrag: (() => void) | null = null; // takes a drag of the left edge or of a tab back
let fitted = { width: 0, height: 0 }; // the room the workspace's groups needed when the edges last made way for them
let held: { node: Element; id: string | undefined; inPanel: boolean } | null = null; // what had the keyboard focus in the dock
let made = 0;
let used: string[] = []; // panels, the one used last first
let naming = ""; // the tab group whose chip shows a field for its name
const parts = new Map<HTMLElement, Part>();
const titles = new Map<string, string>(); // names that change while the CMS runs; a loaded layout has the ones of the table

// ---------- What Dock.tsx reads ----------

const read = (drops: Edge[]) => ({
  edges,
  groups: Object.fromEntries(EDGES.map((edge) => [edge, groupsOf(edge).map((group): EdgeGroup => ({ id: group.id, active: group.activePanel?.id, tabs: group.panels.map(({ id, title = id }) => ({ id, title })) }))])) as Record<Edge, EdgeGroup[]>,
  parts: [...parts.values()],
  /** Edges that show nothing and take the tab being dragged. */
  drops,
  maximized: inner.hasMaximizedGroup(),
  split: inner.groups.length > 1,
  naming,
});
let view: ReturnType<typeof read> | null = null;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
export const useDock = () => useSyncExternalStore(subscribe, () => view);

let stale = false;
function changed() {
  if (stale) return;
  stale = true;
  queueMicrotask(() => {
    stale = false;
    if (!sashes.length) return;
    const last = groupsOf("left").at(-1);
    if (last && foot.parentElement !== last.element) last.element.append(foot);
    const drops = dragged ? hiddenEdges(panelOf(dragged.api.component)!) : [];
    for (const group of [...outer.groups, ...inner.groups]) {
      const edge = edgeOf(group);
      const { dataset, style } = group.element;
      dataset.edge = edge ?? "";
      // The head of a left group grows with its rows: said here, before Dockview measures where the panel goes in the next frame.
      style.setProperty("--rows", String(group.panels.length));
      group.element.toggleAttribute("data-foot", group === last);
      group.element.inert = !group.api.isVisible; // its area is 0px high or wide, but its tabs would still take the focus
    }
    for (const panel of outer.panels) if (panel.id !== WORKSPACE) panelHost(panel.id).inert = !panel.api.isVisible;
    view = read(drops);
    listeners.forEach((listener) => listener());
    sashes.forEach(({ sync }) => sync());
    setTimeout(holdFocus); // after React has drawn
  });
}

function part<Init = unknown>(content: (params: Init) => PartContent, className = "") {
  const element = document.createElement("div");
  element.className = className;
  return {
    element,
    init(params: Init) {
      parts.set(element, { ...content(params), element, key: String(made += 1) } as Part);
      changed();
    },
    dispose() {
      parts.delete(element);
      changed();
    },
  };
}

// ---------- Edges ----------

const centre = () => outer.getPanel(WORKSPACE)?.group;

/** The edge a group lies on, from its place around the workspace; null for a workspace group. */
export function edgeOf(group: DockviewGroupPanel): Edge | null {
  const middle = centre()?.element;
  let around = group.element.parentElement;
  while (around && !around.contains(middle ?? null)) around = around.parentElement;
  if (!middle || !around || group.element === middle || !outer.groups.includes(group)) return null;
  if (around.closest(".dv-split-view-container")!.classList.contains("dv-vertical")) return "bottom";
  return group.element.compareDocumentPosition(middle) & Node.DOCUMENT_POSITION_FOLLOWING ? "left" : "right";
}
const groupsOf = (edge: Edge) => outer.groups.filter((group) => edgeOf(group) === edge)
  .sort((a, b) => (a.element.compareDocumentPosition(b.element) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
const isOpen = (edge: Edge) => edges[edge].state === "open";
const sizeOf = (edge: Edge) => (isOpen(edge) ? groupsOf(edge)[0]?.api[edge === "bottom" ? "height" : "width"] ?? 0 : 0);
const least = () => ({
  width: Math.max(WORKSPACE_MIN.width, inner.minimumWidth),
  height: Math.max(WORKSPACE_MIN.height, inner.minimumHeight),
});

type Limits = Partial<Record<"minimumWidth" | "maximumWidth" | "minimumHeight" | "maximumHeight", number>>;
/** Only when it changes something: Dockview reports every call as a layout change, and pin() runs after each of those. */
function limit(group: DockviewGroupPanel | undefined, limits: Limits) {
  if (group && (Object.keys(limits) as (keyof Limits)[]).some((name) => group[name] !== limits[name])) group.api.setConstraints(limits);
}
/** The smallest size of a group along the split of its edge (R15). The last left one also holds the foot. */
const splitMin = (edge: Edge, group: DockviewGroupPanel) => EDGE_SPLIT[edge].min + (group === groupsOf("left").at(-1) ? FOOT : 0);
/** An open edge keeps its size when the window or another edge changes: its smallest size is its largest one. */
function resizeEdge(edge: Edge, size: number) {
  for (const group of groupsOf(edge)) {
    const min = splitMin(edge, group);
    limit(group, edge === "bottom" ? { minimumHeight: size, maximumHeight: size, minimumWidth: min } : { minimumWidth: size, maximumWidth: size, minimumHeight: min });
  }
}
function pin() {
  const sizes = EDGES.map((edge) => [edge, sizeOf(edge)] as const);
  for (const [edge, size] of sizes) if (size) resizeEdge(edge, size);
  const { width, height } = least();
  limit(centre(), { minimumWidth: Math.min(width, outer.width - sizeOf("left") - sizeOf("right")), minimumHeight: Math.min(height, outer.height - sizeOf("bottom")) });
  for (const group of inner.groups) limit(group, { minimumWidth: WORKSPACE_MIN.width, minimumHeight: WORKSPACE_MIN.height });
}

/** Ends what is under way, so that the next change starts from a layout at rest: a sash drag, its way back, a new window size. Every key
    and press of the user comes here first, and so does what changes the layout by itself. */
function rest() {
  undrag?.();
  sashes.forEach(({ stop }) => stop());
  if (resizing === undefined) return;
  clearTimeout(resizing);
  resizing = undefined;
  layOut();
  fit();
  const now = snapshot();
  history.replace(now);
  keep(now);
}

/** Gives the workspace its smallest size back: the right edge folds first, then the left one. `kept` was just opened. */
function fit(kept?: Edge) {
  if (!outer.width) return; // not on screen
  const missing = () => sizeOf("left") + sizeOf("right") + least().width - outer.width;
  for (const edge of ["right", "left"] as const) if (edge !== kept && isOpen(edge) && missing() > 0) place(edge, { ...edges[edge], state: FOLDED[edge] });
  if (kept && kept !== "bottom" && missing() > 0) resizeEdge(kept, Math.max(EDGE_MIN[kept], sizeOf(kept) - missing()));
  const most = Math.floor(edgeMax("bottom", innerHeight));
  if (sizeOf("bottom") > most) resizeEdge("bottom", most);
  const room = outer.height - least().height;
  if (sizeOf("bottom") > room) {
    if (kept === "bottom") resizeEdge("bottom", Math.max(EDGE_MIN.bottom, room));
    else place("bottom", { ...edges.bottom, state: FOLDED.bottom });
  }
  fitted = { width: inner.minimumWidth, height: inner.minimumHeight };
  pin();
  layOut();
}

/** The strip follows the left edge at once, so the docks are laid out in the room they will have. Without panels it stays: it also
    holds Cài đặt. `loading`: the groups are not there to count yet. */
function show(loading = false) {
  root.dataset.left = loading || groupsOf("left").length ? edges.left.state : "strip";
}
const resize = (dock: DockviewApi, width: number, height: number) => { if (dock.width !== width || dock.height !== height) dock.layout(width, height); };
/** The workspace takes its size from the group around it, at every change of that one: a size that comes late would look like a change
    of the user. */
function layOutInner() {
  const middle = centre();
  if (middle) resize(inner, middle.api.width, middle.api.height);
}
/** Both docks at the size they have now. */
function layOut() {
  const box = root.querySelector<HTMLElement>(".dock-outer")!;
  resize(outer, box.clientWidth, box.clientHeight);
  layOutInner();
}
function setEdge(edge: Edge, next: EdgeState) {
  rest();
  place(edge, next);
}
/** setEdge without the rest: also a step of a change under way. */
function place(edge: Edge, next: EdgeState) {
  const groups = groupsOf(edge);
  if (!groups.length) return;
  const open = next.state === "open";
  const moves = open !== isOpen(edge);
  edges = { ...edges, [edge]: next };
  show();
  // Each hidden group hands its room on to the next one, so the way back in reverse gives every group its own size.
  if (moves) for (const group of open ? groups.reverse() : groups) group.api.setVisible(open);
  layOut();
  if (open) fit(edge);
  else {
    pin();
    layOut();
  }
  changed();
  queue();
}

/** Puts the keyboard focus on a panel's tab or strip icon, whichever is on screen. */
const focusTab = (id: string | undefined) => [...root.querySelectorAll<HTMLElement>(`[data-tab-panel-id="${id}"]`)].find((tab) => tab.checkVisibility())?.focus();
const focusWorkspace = () => (inner.activePanel ? focusTab(inner.activePanel.id) : root.querySelector<HTMLElement>(".dock-watermark button")?.focus());

/** Which panel the focus is about: the one of a tab or icon, the one around a field, or the shown one of an edge's own button. */
function panelIdAt(node: Element): string | undefined {
  const around = [...outer.panels, ...inner.panels].find((panel) => panel.id !== WORKSPACE && panel.view.content.element.contains(node));
  const edge = node.closest<HTMLElement>("[data-edge]")?.dataset.edge as Edge | "" | undefined;
  return node.closest<HTMLElement>("[data-tab-panel-id]")?.dataset.tabPanelId ?? around?.id ?? (edge ? groupsOf(edge)[0]?.activePanel?.id : undefined);
}
/** What had the focus closed or went away: its icon takes the focus, or the workspace when it has none on screen. */
function holdFocus() {
  const now = document.activeElement;
  if (!held || !sashes.length || (now && now !== document.body && !now.closest("[inert]"))) return;
  if (held.node.isConnected && held.node.checkVisibility() && !held.node.closest("[inert]")) return; // the user left it
  const { id, inPanel } = held;
  held = null;
  if (inPanel && id && (outer.getPanel(id) ?? inner.getPanel(id))?.api.isVisible) return; // the panel only drew its content again
  focusTab(id);
  if (!root.contains(document.activeElement) || document.activeElement!.closest("[inert]")) focusWorkspace();
}

export const switchEdge = (edge: Edge) => setEdge(edge, toggleEdge(edges[edge]));
export const openEdge = (edge: Edge) => setEdge(edge, { ...edges[edge], state: "open" });

/** The left edge under the pointer (R5): as wide as the pointer is far, then its smallest size, its strip, nothing. It jumps between
    them during the drag, and what shows at the release stays. `down` is on its sash, or on the zone that stands for it. */
export function slide(down: PointerEvent) {
  rest();
  const before = edges;
  const size = groupsOf("left")[0].api.width || EDGE_SIZE.left;
  const from = isOpen("left") ? size : down.clientX;
  const to = (x: number) => {
    const state = slideState(x);
    if (state !== "open") {
      if (edges.left.state === state) return;
      if (isOpen("left")) resizeEdge("left", size); // it opens again at the size before the drag
      return place("left", closeEdge(state));
    }
    if (!isOpen("left")) place("left", { ...before.left, state });
    const room = outer.width - sizeOf("right") - least().width;
    resizeEdge("left", Math.max(EDGE_MIN.left, Math.min(x, room, edgeMax("left", innerHeight))));
    layOut();
  };
  const done = () => {
    undrag = null;
    busy = false;
    root.classList.remove("is-sliding");
    pin();
    changed();
  };
  const drag = followPointer(down, root, (x) => {
    busy = true;
    root.classList.add("is-sliding");
    to(from + x);
  }, () => {
    done();
    queue();
  });
  undrag = () => {
    drag.abort();
    if (busy) {
      if (isOpen("left")) resizeEdge("left", size);
      for (const edge of ["left", "right"] as const) if (edges[edge].state !== before[edge].state) place(edge, before[edge]);
      edges = before;
    }
    done();
  };
  for (const type of ["pointercancel", "contextmenu"]) window.addEventListener(type, () => undrag?.(), { capture: true, signal: drag.signal });
}

// ---------- Panels ----------

/** The panel of a Dockview tab or strip icon under an event. */
export function panelAt(target: EventTarget | null): IDockviewPanel | undefined {
  const id = (target as Element | null)?.closest?.<HTMLElement>("[data-tab-panel-id]")?.dataset.tabPanelId;
  return id === undefined ? undefined : outer.getPanel(id) ?? inner.getPanel(id);
}
const tabId = (id: string) => (id === "record" ? RECORD_TAB : id);

/** Opens a panel by its id in panels.ts: an edge panel opens its edge, a main panel is a tab of the chosen workspace group. */
export function focusPanel(id: string) {
  const { kind, title } = panelOf(id)!;
  if (kind === "edge") {
    const panel = outer.getPanel(id)!;
    panel.api.setActive();
    const edge = edgeOf(panel.group)!;
    if (!isOpen(edge)) openEdge(edge);
    // Now, not with the next frame, when Dockview shows the panel: the caller may move the focus into it.
    panelHost(id).inert = panel.group.element.inert = false;
    panel.view.content.element.closest<HTMLElement>(".dv-render-overlay")!.style.visibility = "";
    return;
  }
  const open = inner.getPanel(tabId(id));
  if (open) raise(open);
  else inner.addPanel({ id: tabId(id), component: id, title: titles.get(id) ?? title, renderer: "always", minimumWidth: WORKSPACE_MIN.width, minimumHeight: WORKSPACE_MIN.height });
}
/** Shows a tab of the workspace, also from a folded tab group (R9) or from behind a maximized group. */
function raise(panel: IDockviewPanel) {
  if (inner.hasMaximizedGroup() && !panel.group.api.isVisible) inner.exitMaximizedGroup();
  tabGroupOf(panel)?.expand();
  panel.api.setActive();
}
/** Goes to a tab of any group and gives it the focus (R7). */
export function goTo(panel: IDockviewPanel) {
  if (panelOf(panel.api.component)!.kind === "edge") focusPanel(panel.id);
  else raise(panel);
  focusTab(panel.id);
}
const use = (id: string | undefined) => { if (id && id !== WORKSPACE) used = [id, ...used.filter((other) => other !== id)]; };
/** Every tab, the one used last first (R7). */
export function tabsByUse() {
  const age = ({ id }: IDockviewPanel) => (used.includes(id) ? used.indexOf(id) : used.length);
  return [...inner.panels, ...outer.panels.filter(({ id }) => id !== WORKSPACE)].sort((a, b) => age(a) - age(b));
}
export function setPanelTitle(id: string, title: string) {
  titles.set(id, title);
  (outer?.getPanel(id) ?? inner?.getPanel(tabId(id)))?.api.setTitle(title);
}
export const isPinned = (panel: IDockviewPanel) => Boolean(panel.params?.pinned);
export const closeTab = (panel: IDockviewPanel) => { if (mayClose(panel)) panel.api.close(); };
export const mayClose = (panel: IDockviewPanel) => canClose(panelOf(panel.api.component)!, panel);
export function pinTab(panel = inner.activePanel) {
  if (panel) panel.api.updateParameters({ pinned: !isPinned(panel) || undefined });
}
export function maximize(panel = inner.activePanel) {
  if (inner.hasMaximizedGroup()) inner.exitMaximizedGroup();
  else if (panel && inner.groups.length > 1) inner.maximizeGroup(panel);
}
export const maximized = { isOpen: () => inner.hasMaximizedGroup(), close: () => inner.exitMaximizedGroup() };
export const workspaceGroups = () => inner.groups;

const moveInto = (panel: IDockviewPanel, group: DockviewGroupPanel, at?: At) => panel.api.moveTo({ group, position: "center", at });
/** Moves an edge panel to an allowed edge: into its first group, or a new one when the edge is empty. */
export function moveToEdge(id: string, edge: Edge) {
  const panel = outer.getPanel(id)!;
  const group = groupsOf(edge)[0];
  if (group) {
    moveInto(panel, group);
    if (edges[edge].state === "off") openEdge(edge); // the panel would be gone from the screen
    return;
  }
  const added = outer.addGroup(edge === "bottom" ? { referenceGroup: centre()!, direction: "below" } : { direction: edge });
  edges = { ...edges, [edge]: { ...edges[edge], state: "open" } };
  show();
  panel.api.moveTo({ group: added, position: "center" });
  layOut();
  resizeEdge(edge, EDGE_SIZE[edge]);
  fit(edge);
}
function merge(groups: DockviewGroupPanel[], group: DockviewGroupPanel) {
  const active = group.activePanel;
  for (const panel of groups.flatMap(({ panels }) => [...panels])) panel.api.moveTo({ group, position: "center", skipSetActive: true });
  active?.api.setActive();
}
function sortPinned(group: DockviewGroupPanel) {
  const order = pinnedFirst(group.panels);
  if (order.every((panel, index) => group.panels[index] === panel)) return;
  const active = group.activePanel;
  order.forEach((panel, index) => { if (group.panels[index] !== panel) panel.api.moveTo({ group, position: "center", index, skipSetActive: true }); });
  active?.api.setActive();
}

// ---------- Tab groups and the order of the tabs (R9, R10) ----------

export const tabGroupOf = (panel: IDockviewPanel) => (inner.getPanel(panel.id) ? inner : outer).getTabGroupForPanel({ groupId: panel.group.id, panelId: panel.id });
export const tabGroupsOf = (group: DockviewGroupPanel) => inner.getTabGroups({ groupId: group.id, order: "tab" });
export function tabGroupAt(target: EventTarget | null): ITabGroup | undefined {
  const id = (target as Element | null)?.closest?.<HTMLElement>("[data-tab-group]")?.dataset.tabGroup;
  return inner.groups.flatMap(tabGroupsOf).find((tabGroup) => tabGroup.id === id);
}
/** Without a tab group it makes a new one and asks for its name. */
export function addToTabGroup(panel: IDockviewPanel, tabGroup?: ITabGroup) {
  const { group } = panel;
  const into = tabGroup ?? inner.createTabGroup({ groupId: group.id, ...nextTabGroup(tabGroupsOf(group)) });
  inner.addPanelToTabGroup({ groupId: group.id, tabGroupId: into.id, panelId: panel.id });
  if (!tabGroup) nameTabGroup(into);
}
export const leaveTabGroup = (panel: IDockviewPanel) => inner.removePanelFromTabGroup({ groupId: panel.group.id, panelId: panel.id });
export const tabsIn = (tabGroup: ITabGroup) => tabGroup.panelIds.map((id) => inner.getPanel(id)!);
export const dissolve = (tabGroup: ITabGroup) => inner.dissolveTabGroup({ groupId: tabsIn(tabGroup)[0].group.id, tabGroupId: tabGroup.id });
/** The chip shows a field for the name; null: a chip again. */
export function nameTabGroup(tabGroup: ITabGroup | null) {
  naming = tabGroup?.id ?? "";
  changed();
}
const inRow = (panels: readonly IDockviewPanel[]) => panels.map((panel) => ({ id: panel.id, tabGroup: tabGroupOf(panel)?.id, pinned: isPinned(panel) }));
/** What moves the tab one place, or undefined when it cannot go further that way. */
export function tabStep(panel: IDockviewPanel, step: 1 | -1) {
  const { group } = panel;
  const at = stepAt(inRow(group.panels), panel.id, step);
  return at && (() => panel.api.moveTo({ group, at, skipSetActive: true }));
}
/** For the key on a tab: Dockview has read the arrow as a move of the focus already, so the focus comes back. */
export function moveTabAt(target: EventTarget | null, step: 1 | -1) {
  const panel = panelAt(target)!;
  tabStep(panel, step)?.();
  focusTab(panel.id);
}

// ---------- Drops (R4, R15) ----------

/** The room an edge that shows nothing will take, inside <main>. */
export function roomOf(edge: Edge) {
  const from = root.getBoundingClientRect();
  const all = root.querySelector(".dock-outer")!.getBoundingClientRect();
  const middle = centre()!.element.getBoundingClientRect();
  const group = groupsOf(edge)[0];
  const size = group?.[edge === "bottom" ? "minimumHeight" : "minimumWidth"] ?? EDGE_SIZE[edge]; // resizeEdge: a closed edge keeps its size there
  const [left, right, top] = edge === "left" ? [from.left, from.left + size, all.top] : edge === "right" ? [all.right - size, all.right, all.top] : [middle.left, middle.right, all.bottom - size];
  return { left: left - from.left, top: top - from.top, width: right - left, height: all.bottom - top };
}

/** Where the panel may go: rows of tabs, areas around them, and edges that show nothing (tab-drag.ts). */
function placesFor(panel: IDockviewPanel) {
  const spec = panelOf(panel.api.component)!;
  const lefts = groupsOf("left");
  const strip = root.querySelector(".dock-strip")!;
  const lists = [...strip.querySelectorAll<HTMLElement>('[role="tablist"]')];
  const rows: Row[] = [];
  const areas: Area[] = [];
  const row = (group: DockviewGroupPanel, list: HTMLElement, box: Box, down: boolean, room?: Row["room"]) => {
    const tabs = [...list.querySelectorAll<HTMLElement>("[data-tab-panel-id], [data-tab-group]")].filter((tab) => tab.checkVisibility());
    // Pinned tabs stay before the others (R6).
    const pinned = group.panels.filter((other) => other !== panel && isPinned(other)).length;
    const others = tabs.filter((tab) => tab.dataset.tabPanelId !== panel.id).length;
    rows.push({ group, tabs, box, down, room, pinned: isPinned(panel), from: isPinned(panel) ? 0 : pinned, to: isPinned(panel) ? pinned : others, list: down ? undefined : list });
  };
  for (const group of [...outer.groups, ...inner.groups]) {
    const edge = edgeOf(group);
    if (group === centre() || !group.api.isVisible || !canDrop(spec, edge)) continue;
    const box = group.element.getBoundingClientRect();
    const head = group.element.querySelector<HTMLElement>(".dv-tabs-and-actions-container")!;
    if (edge === "left") row(group, head, head.getBoundingClientRect(), true, (more) => group.element.style.setProperty("--rows", String(group.panels.length + Number(more))));
    else row(group, head.querySelector<HTMLElement>(".dv-tabs-container")!, head.getBoundingClientRect(), false, (more) => head.toggleAttribute("data-room", more));
    const own = panel.group === group;
    const size = { width: group.api.width, height: group.api.height - (group === lefts.at(-1) ? FOOT : 0) };
    areas.push({ place: { group }, box, whole: !own, halves: own && group.size === 1 ? [] : HALVES.filter((half) => canSplit(spec, edge, half, size, edge ? groupsOf(edge).length : 0)) });
  }
  if (canDrop(spec, "left") && edges.left.state === "strip") {
    const all = strip.getBoundingClientRect();
    lefts.forEach((group, index) => {
      const { top, bottom } = lists[index].getBoundingClientRect();
      row(group, lists[index], { left: all.left, right: all.right, top: index ? top - 7 : all.top, bottom: index < lefts.length - 1 ? bottom + 7 : all.bottom }, true, (more) => lists[index].toggleAttribute("data-room", more));
    });
  }
  const { left: x, top: y } = root.getBoundingClientRect();
  for (const edge of hiddenEdges(spec)) {
    const { left, top, width, height } = roomOf(edge);
    const box = { left: x + left, top: y + top, right: x + left + width, bottom: y + top + height };
    const band = { ...box, ...(edge === "left" ? { right: box.left + BAND } : edge === "right" ? { left: box.right - BAND } : { top: box.bottom - BAND }) };
    areas.push({ place: { edge }, box, band, whole: true, halves: [] });
  }
  return { rows, areas };
}
/** Edges that take the panel and show nothing now. */
const hiddenEdges = (panel: Panel) => EDGES.filter((edge) => canDrop(panel, edge) && (!groupsOf(edge).length || edges[edge].state === "off"));

const tabsOf = (id: string) => [...root.querySelectorAll<HTMLElement>(`[data-tab-panel-id="${CSS.escape(id)}"]`)];
/** A press on a tab, a row or an icon: it may become a drag. */
function pressTab(down: PointerEvent) {
  const pressed = down.target as Element;
  const source = pressed.closest<HTMLElement>("[data-tab-panel-id]");
  const id = source?.dataset.tabPanelId;
  const panel = id === undefined ? undefined : outer.getPanel(id) ?? inner.getPanel(id);
  if (!source || !panel || down.button !== 0 || down.pointerType === "touch" || pressed.closest(".dock-tab__end")) return;
  dragTab(down, source, root, {
    start: () => {
      dragged = panel;
      changed();
      return placesFor(panel);
    },
    drop: (place) => {
      dragged = null;
      if ("row" in place) {
        const { group, tabs } = place.row;
        const others = tabs.filter((tab) => tab !== source).map(({ dataset }): Beside => ({ tab: dataset.tabPanelId, chip: dataset.tabGroup }));
        return moveInto(panel, group, dropAt(inRow(group.panels.filter((other) => other !== panel)), others[place.index - 1], others[place.index]));
      }
      const { place: at } = place.area;
      if ("edge" in at) moveToEdge(panel.id, at.edge as Edge);
      else panel.api.moveTo({ group: at.group, position: place.half ?? "center" });
    },
    end: () => {
      dragged = null;
      changed();
      queue();
    },
    find: () => tabsOf(panel.id).find((tab) => tab.checkVisibility()),
  }, (cancel) => { undrag = cancel; });
}

// ---------- Layout: save, history, load ----------

const snapshot = () => ({ outer: outer.toJSON(), inner: inner.toJSON(), edges });

function queue() {
  if (queued) return;
  queued = true;
  queueMicrotask(commit);
}
function commit() {
  queued = false;
  if (busy || dragged || !sashes.length) return;
  for (const panel of inner.panels) if (isPinned(panel) && tabGroupOf(panel)) leaveTabGroup(panel); // R6
  inner.groups.forEach(sortPinned);
  // Groups that need more room than before get it from the edges; an edge the user opens in a narrow window stays.
  if (inner.minimumWidth > fitted.width || inner.minimumHeight > fitted.height) fit();
  fitted = { width: inner.minimumWidth, height: inner.minimumHeight };
  pin();
  show();
  layOut();
  const now = snapshot();
  if (resizing !== undefined) history.replace(now);
  else history.record(now);
  keep(now);
}
function keep(now: ReturnType<typeof snapshot>) {
  save(writeWorkspace({ ...now, canvas }));
  changed();
}

/** Loads a layout, whatever it is; the panels it keeps stay the same elements, so nothing in them starts again. */
function load(value: unknown) {
  rest();
  busy = true;
  const at = { width: innerWidth, height: innerHeight };
  const box = root.querySelector<HTMLElement>(".dock-outer")!;
  const readNow = () => readWorkspace(value, { width: box.clientWidth, height: box.clientHeight }, at);
  edges = readNow().edges;
  show(true); // the strip takes its room first
  const next = readNow();
  ({ edges, canvas } = next);
  layOut(); // Dockview stretches a layout to the size it has: the one from before the strip came or went
  outer.fromJSON(next.layout.outer, { reuseExistingPanels: true });
  inner.fromJSON(next.layout.inner, { reuseExistingPanels: true });
  const sizes = savedSizes(next.layout.outer);
  for (const edge of EDGES) if (!isOpen(edge)) resizeEdge(edge, sizes[edge]); // a closed edge opens at its own size
  pin();
  show();
  layOut();
  fit();
  for (const [id, title] of titles) setPanelTitle(id, title);
  busy = false;
}
const asSaved = (layout: { outer: unknown; inner: unknown }, state: unknown) => ({ v: VERSION, dockview: DOCKVIEW, layout, edges: state, canvas });

function travel(to: ReturnType<typeof snapshot> | undefined) {
  if (!to) return;
  load(asSaved(to, to.edges));
  const now = snapshot();
  history.replace(now); // the window may have another size than at that step
  keep(now);
}
export const undoLayout = () => travel(history.undo());
export const redoLayout = () => travel(history.redo());
/** The frame to save under a name (cms-account R4). */
export function frameNow() {
  rest();
  return frameOf(snapshot());
}
/** Puts the edges as in a named layout, or in Mặc định (null); the workspace keeps its tabs (cms-account R4). */
export function applyFrame(frame: Frame | null) {
  load(framed(frame, inner.toJSON(), canvas));
  queue();
}
export const setDockTheme = (scheme: string) => [outer, inner].forEach((dock) => dock.updateOptions({ theme: theme(scheme === "dark" ? "dark" : "light") }));

// ---------- Start ----------

/** `workspace` is the saved one, or null; `onLayout` gets the one of now after every change, or null when it is too long to save. */
export function startDock(main: HTMLElement, { workspace: saved, firstUse, onLayout }: { workspace: unknown; firstUse: boolean; onLayout: typeof save }) {
  const gone = new AbortController();
  const { signal } = gone;
  root = main;
  save = onLayout;
  const box = root.querySelector<HTMLElement>(".dock-outer")!;
  const middle = document.createElement("div");
  middle.className = "dock-centre";
  const workspace = document.createElement("div");
  workspace.className = "dock-inner";
  middle.append(workspace);
  const end = part(() => ({ kind: "foot" }), "dock-foot dock-foot--rows");
  foot = end.element;

  const shared: Omit<DockviewComponentOptions, "createComponent"> = {
    theme: theme("light"),
    disableFloatingGroups: true,
    disableDnd: true, // tab-drag.ts moves the tabs
    disableTabsOverflowList: true, // TabList.tsx
    createLeftHeaderActionComponent: (group) => part(() => ({ kind: "list", group }), "dock-more"),
    defaultTabComponent: "tab",
    createTabComponent: () => part<{ api: DockviewPanelApi }>(({ api }) => ({ kind: "tab", panel: api }), "dock-tab-slot"),
    messages: {
      panelOpened: said("Đã mở"), panelClosed: said("Đã đóng"), groupMaximized: said("Đã phóng to"), groupRestored: () => "Đã hiện lại bố cục",
      closeTab: said("Đóng"), closeTabPlain: () => "Đóng tab",
    },
  };
  outer = createDockview(box, {
    ...shared,
    createComponent: ({ name }) => (name === WORKSPACE
      ? { element: middle, init: ({ api }) => { api.onDidDimensionsChange(layOutInner); } }
      : { element: panelHost(name), init() {} }),
    createPrefixHeaderActionComponent: (group) => part(() => ({ kind: "head", group }), "dock-head"),
  });
  inner = createDockview(workspace, {
    ...shared,
    createComponent: ({ name }) => ({ element: panelHost(name), init() {} }),
    tabGroupColors: Object.keys(TAB_COLORS).map((id) => ({ id, value: `var(--dv-tab-group-color-${id})` })),
    createTabGroupChipComponent: (tabGroup) => {
      const chip = part(() => ({ kind: "chip", tabGroup }), "dock-chip");
      chip.element.dataset.tabGroup = tabGroup.id;
      return chip;
    },
    createRightHeaderActionComponent: (group) => part(() => ({ kind: "maximize", group })),
    createWatermarkComponent: () => part(() => ({ kind: "watermark" }), "dock-watermark"),
  });
  end.init(null);
  // Dockview's own observer cannot be turned off, and at the start of a frame gives the size of the one before. This one was made after
  // it, so it asks for the frame after it, and takes that back before anything is drawn.
  const late = new ResizeObserver(() => requestAnimationFrame(layOutInner));
  late.observe(workspace);

  load(saved);
  if (firstUse) focusPanel("record"); // only the account's first visit opens a record by itself (R13)

  const start = () => { busy = true; };
  const settled = () => {
    busy = false;
    pin();
    queue();
  };
  sashes = [
    dragToHide(box, outer, {
      start, settled,
      min: (group, wide) => {
        const edge = edgeOf(group);
        if (!edge) return wide ? Math.min(least().width, group.api.width) : Math.min(least().height, group.api.height);
        return wide === (edge !== "bottom") ? EDGE_MIN[edge] : splitMin(edge, group);
      },
      max: ([group, ...more], wide) => {
        const edge = more.some((other) => !edgeOf(other)) ? null : edgeOf(group);
        return edge && wide === (edge !== "bottom") ? edgeMax(edge, innerHeight) : Infinity;
      },
      canHide: (groups) => groups.every(edgeOf),
      name: (groups) => (groups.every(edgeOf) ? groups.map((group) => group.activePanel?.title) : inner.panels.map(({ title }) => title)).join(", ") || "vùng làm việc",
      takes: (before, after, down) => {
        const left = edgeOf(before[0]) === "left" && !after.every(edgeOf);
        if (left && down.button === 0) slide(down);
        return left;
      },
      hide: (groups, into, pointer) => {
        const edge = edgeOf(groups[0])!;
        if (into.every(edgeOf)) {
          merge(groups, into[0]);
          if (!pointer) queueMicrotask(() => focusTab(into[0].activePanel?.id));
          return;
        }
        setEdge(edge, closeEdge(FOLDED[edge]));
        if (!pointer) focusWorkspace();
      },
    }, signal),
    dragToHide(workspace, inner, {
      start, settled,
      min: (_, wide) => (wide ? WORKSPACE_MIN.width : WORKSPACE_MIN.height),
      max: () => Infinity,
      takes: () => false,
      canHide: () => true,
      name: (groups) => groups.flatMap(({ panels }) => panels.map(({ title }) => title)).join(", "),
      hide: (groups, [into], pointer) => {
        merge(groups, into);
        if (!pointer) focusTab(into.activePanel?.id);
      },
    }, signal),
  ];
  history = createHistory(snapshot());
  if (firstUse) keep(snapshot());
  else changed(); // not saved: a narrow window folded edges that the account's other machines have room for

  used = [];
  use(inner.activePanel?.id);
  for (const dock of [outer, inner]) {
    dock.onDidActivePanelChange(({ panel }) => { if (!busy) use(panel?.id); });
    dock.onDidLayoutChange(({ reasons }) => {
      if (busy) return;
      if (reasons.size === 1 && reasons.has("panelTitle")) changed(); // a record that opened, not a change of the user
      else queue();
    });
  }
  root.addEventListener("pointerdown", pressTab, { signal });

  window.addEventListener("resize", () => {
    if (resizing === undefined) {
      // A sash drag measures in the old size, and going back to its start is no step. The user's last change still is one, also a sash
      // that had let go. `queued` first: stopping a drag queues too.
      undrag?.();
      const pending = [queued, ...sashes.map(({ stop }) => stop())].includes(true);
      if (pending) commit();
    }
    clearTimeout(resizing);
    resizing = setTimeout(rest, RESIZED_MS);
  }, { signal });
  window.addEventListener("pointerdown", rest, { capture: true, signal });
  window.addEventListener("keydown", ({ key }) => { if (!["Control", "Shift", "Alt", "Meta"].includes(key)) rest(); }, { capture: true, signal });
  document.addEventListener("focusin", ({ target }) => {
    const node = target as Element;
    held = root.contains(node) ? { node, id: panelIdAt(node), inPanel: node.closest(".panel") !== null } : null;
    if (held?.inPanel) use(held.id);
  }, { signal });

  return () => {
    gone.abort();
    late.disconnect();
    clearTimeout(resizing);
    resizing = undefined;
    held = null;
    sashes = [];
    undrag = null;
    outer.dispose(); // with the workspace inside it
    inner.dispose();
    parts.clear();
    box.replaceChildren();
    view = null;
    listeners.forEach((listener) => listener());
  };
}
