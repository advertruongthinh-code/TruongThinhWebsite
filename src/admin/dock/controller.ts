// The two docks (cms-layout "Cách dựng"): the outer one holds the edges around one locked group, the inner one in that group is the
// workspace. This file wires rules.ts, layout.ts, history.ts and sash.ts to them; Dock.tsx draws what Dockview leaves to the CMS.
import { useSyncExternalStore } from "react";
import { createDockview, type DockviewApi, type DockviewComponentOptions, type DockviewGroupPanel, type DockviewPanelApi, type IDockviewPanel } from "dockview";
import { panelHost } from "../app/panel-hosts.ts";
import { createHistory } from "./history.ts";
import { DOCKVIEW, EDGE_SIZE, framed, frameOf, putBack, readWorkspace, savedSizes, takeBack, THUMB, VERSION, WORKSPACE, writeWorkspace, type Edges, type Frame, type Pages, type Popout, type Workspace } from "./layout.ts";
import { EDGES, panelOf, showsRecord, type Edge } from "./panels.ts";
import { closeWindow, closeWindows, keepWindow, nameWindow, openWindow, showWindow, themeWindows } from "./popout.ts";
import { arranged, canClose, canDrop, canSplit, closeEdge, EDGE_MAX, EDGE_MIN, FOLDED, GROUP_MIN, isAmongIts, nextColor, remembered, slideState, stepped, toggleBoth, toggleEdge, WORKSPACE_MIN, type EdgeState, type Half, type RowTab } from "./rules.ts";
import { dragToHide, followPointer } from "./sash.ts";
import { dragTab, type Area, type Box, type Row } from "./tab-drag.ts";

const HALVES: readonly Half[] = ["left", "right", "top", "bottom"];
const RESIZED_MS = 150; // a window that has kept its size this long is done changing it
const theme = (colorScheme: "light" | "dark") => ({ name: "tt", className: "dockview-theme-tt", colorScheme, tabGroupIndicator: "none" }) as const;
const said = (what: string) => (title: string) => `${what} ${title}`;

/** Something of the CMS inside an element that Dockview places; Dock.tsx draws it there. */
export type Part = { key: string; element: HTMLElement } & (
  | { kind: "tab"; panel: DockviewPanelApi }
  | { kind: "head" | "list" | "maximize"; group: DockviewGroupPanel }
  | { kind: "popout"; id: string }
  | { kind: "watermark" | "foot" });
type PartContent = Part extends infer P ? (P extends Part ? Omit<P, "key" | "element"> : never) : never;
export interface EdgeGroup { id: string; active: string | undefined; tabs: { id: string; title: string }[] }

let root: HTMLElement;
let outer: DockviewApi;
let inner: DockviewApi;
let sashes: ReturnType<typeof dragToHide>[] = [];
let edges: Edges; // as the user chose; the right one is on screen only with a record there too, and with room for it (R5)
let rightOpen = false;
let canvas: Workspace["canvas"] = {};
let tree: string[] = [];
let thumb = THUMB.first;
let pageMap = true;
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
let inHand: string | undefined; // the record on screen that was used last (cms-dock R5), by recordKey
let onRecord: (at: string) => void;
let onWindow: (win: Window) => void;
let out: Out[] = []; // the panels in a window of their own (R12), in the order they left
let aside = false; // a panel went to its window or came back: no step of the history (R11)
let pages: Pages = {}; // the tab groups of the open pages (R9)
const parts = new Map<HTMLElement, Part>();
const titles = new Map<string, string>(); // names that change while the CMS runs; a loaded layout has the ones of the table

// ---------- What Dock.tsx reads ----------

const read = (left = edgeGroups("left")[0]) => ({
  edges,
  open: { left: isOpen("left"), right: isOpen("right") },
  record: recordOnScreen(),
  records: recordTabs(),
  left: { id: left.id, active: left.activePanel?.id, tabs: left.panels.map(({ id, title = id }) => ({ id, title })) } as EdgeGroup,
  parts: [...parts.values()],
  maximized: inner.hasMaximizedGroup(),
  split: inner.groups.length > 1,
  out: out.map(({ id, title }) => ({ id, title })),
});
let view: ReturnType<typeof read> | null = null;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
export const useDock = () => useSyncExternalStore(subscribe, () => view);
/** Dockview only hides a panel behind another tab, so its size does not tell. */
export const useOnScreen = (id: string) => useSyncExternalStore(subscribe, () => {
  const atEdge = outer?.getPanel(id);
  return (atEdge ?? mainPanel(id))?.api.isVisible === true && (!atEdge || isOpen(edgeOf(atEdge.group)!));
});

let stale = false;
function changed() {
  if (stale) return;
  stale = true;
  queueMicrotask(() => {
    stale = false;
    if (!sashes.length) return;
    const left = edgeGroups("left")[0].element;
    if (foot.parentElement !== left) left.append(foot);
    for (const group of [...outer.groups, ...inner.groups]) {
      const edge = edgeOf(group);
      const { dataset, style } = group.element;
      dataset.edge = edge ?? "";
      // The head of the left group grows with its rows: said here, before Dockview measures where the panel goes in the next frame.
      style.setProperty("--rows", String(group.panels.length));
      group.element.inert = !group.api.isVisible; // its area is 0px high or wide, but its tabs would still take the focus
    }
    for (const panel of outer.panels) if (panel.id !== WORKSPACE) panelHost(panel.id).inert = !panel.api.isVisible;
    turnTo();
    view = read();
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
  return group.element.compareDocumentPosition(middle) & Node.DOCUMENT_POSITION_FOLLOWING ? "left" : "right";
}
export const edgeGroups = (edge: Edge) => outer.groups.filter((group) => edgeOf(group) === edge)
  .sort((a, b) => (a.element.compareDocumentPosition(b.element) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
/** Is it on screen? */
const isOpen = (edge: Edge) => (edge === "left" ? edges.left.state === "open" : rightOpen);
const recordOnScreen = () => onScreen().some(({ api }) => showsRecord(api.component));
/** The panels that the workspace and the windows show now. */
const onScreen = () => [...inner.groups.flatMap(({ api, activePanel }) => (api.isVisible && activePanel ? [activePanel] : [])), ...out];
const sizeOf = (edge: Edge) => (isOpen(edge) ? edgeGroups(edge)[0].api.width : 0);
const least = () => ({
  width: Math.max(WORKSPACE_MIN.width, inner.minimumWidth),
  height: Math.max(WORKSPACE_MIN.height, inner.minimumHeight),
});

type Limits = Partial<Record<"minimumWidth" | "maximumWidth" | "minimumHeight" | "maximumHeight", number>>;
/** Only when it changes something: Dockview reports every call as a layout change, and pin() runs after each of those. */
function limit(group: DockviewGroupPanel | undefined, limits: Limits) {
  if (group && (Object.keys(limits) as (keyof Limits)[]).some((name) => group[name] !== limits[name])) group.api.setConstraints(limits);
}
/** An open edge keeps its size when the window or another edge changes: its smallest size is its largest one. A closed one keeps it too. */
function resizeEdge(edge: Edge, size: number) {
  for (const group of edgeGroups(edge)) limit(group, { minimumWidth: size, maximumWidth: size, minimumHeight: GROUP_MIN });
}
function pin() {
  const sizes = EDGES.map((edge) => [edge, sizeOf(edge)] as const);
  for (const [edge, size] of sizes) if (size) resizeEdge(edge, size);
  const { width, height } = least();
  limit(centre(), { minimumWidth: Math.min(width, outer.width - sizeOf("left") - sizeOf("right")), minimumHeight: Math.min(height, outer.height) });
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
  followRecord();
  const now = snapshot();
  history.replace(now);
  keep(now);
}

/** Gives the workspace its smallest size back: the right edge goes away first, then the left one folds. `kept` was just opened. */
function fit(kept?: Edge) {
  if (!outer.width) return; // not on screen
  const missing = () => sizeOf("left") + sizeOf("right") + least().width - outer.width;
  if (kept !== "right" && isOpen("right") && missing() > 0) place("right", edges.right, false);
  if (kept !== "left" && isOpen("left") && missing() > 0) place("left", { ...edges.left, state: FOLDED.left });
  if (kept && missing() > 0) resizeEdge(kept, Math.max(EDGE_MIN[kept], sizeOf(kept) - missing()));
  fitted = { width: inner.minimumWidth, height: inner.minimumHeight };
  pin();
  layOut();
}

/** The right edge comes with a record on screen and goes with it (R5), while the user has it open. It never comes where there is no room;
    fit() takes it away. None of it is a step of the user. */
function followRecord() {
  const open = edges.right.state === "open" && recordOnScreen();
  if (open === rightOpen) return;
  if (open && sizeOf("left") + edgeGroups("right")[0].minimumWidth + least().width > outer.width) return;
  place("right", edges.right, open);
  history?.replace(snapshot());
}

/** The strip follows the left edge at once, so the docks are laid out in the room they will have. */
function show() {
  root.dataset.left = edges.left.state;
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
/** setEdge without the rest: also a step of a change under way. `open`: the right edge on screen, whatever the user chose. */
function place(edge: Edge, next: EdgeState, open = next.state === "open") {
  const groups = edgeGroups(edge);
  const moves = open !== isOpen(edge);
  edges = { ...edges, [edge]: next };
  if (edge === "right") rightOpen = open;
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

/** Is this panel in a window of its own? */
export const inWindow = (id: string) => out.some((panel) => panel.id === id);
/** Puts the keyboard focus on a panel's tab or strip icon, whichever is on screen. */
const focusTab = (id: string | undefined) => [...root.querySelectorAll<HTMLElement>(`[data-tab-panel-id="${id}"]`)].find((tab) => tab.checkVisibility())?.focus();
const focusWorkspace = () => (inner.activePanel ? focusTab(inner.activePanel.id) : root.querySelector<HTMLElement>(".dock-watermark button")?.focus());

/** Which panel the focus is about: the one of a tab or icon, the one around a field, or the shown one of an edge's own button. */
function panelIdAt(node: Element): string | undefined {
  const around = [...outer.panels, ...mainPanels()].find((panel) => panel.id !== WORKSPACE && hostOf(panel).contains(node));
  const edge = node.closest<HTMLElement>("[data-edge]")?.dataset.edge as Edge | "" | undefined;
  return node.closest<HTMLElement>("[data-tab-panel-id]")?.dataset.tabPanelId ?? around?.id ?? (edge ? edgeGroups(edge)[0]?.activePanel?.id : undefined);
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

/** The button and the key of an edge. The right one does nothing without a record on screen. */
export function switchEdge(edge: Edge) {
  if (edge === "left" || rightOpen) setEdge(edge, toggleEdge(edges[edge]));
  else if (recordOnScreen()) openEdge(edge);
}
export const openEdge = (edge: Edge) => setEdge(edge, { state: "open", closed: edges[edge].closed });
/** The key of both edges. The right one comes back only with a record on screen and with room for it. */
export function switchEdges() {
  rest();
  const next = toggleBoth(edges, edges.left.state !== "off" || rightOpen);
  place("right", next.right, false);
  place("left", next.left);
  followRecord();
}

/** The left edge under the pointer (R5): as wide as the pointer is far, then its smallest size, its strip, nothing. It jumps between
    them during the drag, and what shows at the release stays. `down` is on its sash, or on the zone that stands for it. */
export function slide(down: PointerEvent) {
  rest();
  const before = edges;
  const right = rightOpen;
  const size = edgeGroups("left")[0].api.width || EDGE_SIZE.left;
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
    resizeEdge("left", Math.max(EDGE_MIN.left, Math.min(x, room, EDGE_MAX)));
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
      if (edges.left.state !== before.left.state) place("left", before.left);
      if (rightOpen !== right) place("right", before.right, right);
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

/** The tabs that show a record: `params.record` is its recordKey, `params.kept` says that it is no temporary tab (cms-dock R5). */
const recordPanels = () => mainPanels().filter(({ api }) => api.component === "record");
export const recordOf = (panel: IDockviewPanel) => panel.params?.record as string | undefined;
export const isKept = (panel: IDockviewPanel) => Boolean(panel.params?.kept) || isPinned(panel);
/** The canvas a tab shows (canvas/store.ts): the record's own, or for a tab that was split off another look at it. */
export const canvasKey = (panel: IDockviewPanel) => `${recordOf(panel)}${panel.params?.split ? ` ${panel.id}` : ""}`;
const age = ({ id }: IDockviewPanel) => (used.includes(id) ? used.indexOf(id) : used.length);
const byUse = (panels: IDockviewPanel[]) => panels.sort((a, b) => age(a) - age(b));
const tabOf = (at: string | undefined) => byUse(recordPanels().filter((panel) => recordOf(panel) === at)).at(0);
const recordTab = () => tabOf(inHand) ?? recordPanels()[0];
/** The work goes over to the record on screen that was used last. */
function turnTo() {
  const [next] = byUse(onScreen().filter(recordOf));
  if (next && recordOf(next) !== inHand) onRecord(inHand = recordOf(next)!);
}
/** The person works in a panel of the workspace: a press or the focus in it, also in a frame of it. */
export function workIn(node: Element) {
  const id = panelIdAt(node);
  const panel = id === undefined ? undefined : mainPanel(id);
  if (!panel) return;
  if (inner.activePanel !== panel && !isOut(panel)) panel.api.setActive();
  use(id);
  turnTo();
}
/** Shows a record: in the tab it has, else in the temporary tab of the chosen group, which has at most one. */
export function showRecord(at: string, title: string) {
  let panel = tabOf(at);
  if (!panel) {
    titles.set(at, title);
    panel = recordPanels().find((other) => !recordOf(other)) ?? recordPanels().find((other) => other.group === inner.activeGroup && !isKept(other));
    if (panel) {
      panel.api.updateParameters({ record: at });
      panel.api.setTitle(title);
    } else {
      panel = addTab(freshTab(), "record", title, { record: at });
    }
  }
  raise(panel);
}
function freshTab() {
  let id = "record:open";
  for (let number = 1; mainPanel(id); number += 1) id = `record:${number}`;
  return id;
}
/** "Chia phải", "Chia dưới" (cms-layout R10): one more tab of the same record, in a group next to this one. */
export function splitTab(panel: IDockviewPanel, direction: "right" | "below") {
  const at = recordOf(panel)!;
  keepTab(at);
  raise(addTab(freshTab(), "record", panel.title ?? "", { record: at, kept: true, split: true }, { referencePanel: panel.id, direction }));
}
const recordTabs = () => recordPanels().map((panel) => ({ id: panel.id, at: recordOf(panel), canvas: canvasKey(panel), out: isOut(panel) }));
export const recordsShown = () => recordPanels().flatMap((panel) => recordOf(panel) ?? []);
/** The canvas of a record in the tab of it that was used last. */
export const canvasInUse = (at: string) => { const panel = tabOf(at); return panel ? canvasKey(panel) : at; };
export const canvasShown = (at: string) => { const panel = tabOf(at); return panel !== undefined && onScreen().includes(panel); };
/** The record that the CMS starts with. An empty tab takes it and stays where it is, behind what the user opened while it loaded; without
    one, "Bài" opens it. */
export function setInHand(at: string, title: string) {
  inHand = at;
  titles.set(at, title);
  const empties = recordPanels().filter((panel) => !recordOf(panel));
  const empty = empties.find((panel) => !isPinned(panel)) ?? empties[0];
  empty?.api.updateParameters({ record: at });
  empty?.api.setTitle(title);
}
export const recordInHand = () => inHand;
/** A tab "Bài" without a record: the first visit, or a layout from before the tabs kept theirs. */
export const hasEmptyTab = () => recordPanels().some((panel) => !recordOf(panel));
export const keepTab = (at: string | undefined) => recordPanels().filter((panel) => at && recordOf(panel) === at && !panel.params?.kept).forEach(({ api }) => api.updateParameters({ kept: true }));
export const closeRecord = (at: string) => recordPanels().filter((panel) => recordOf(panel) === at).forEach(({ api }) => api.close());

/** Opens a panel by its id in panels.ts: an edge panel opens its edge, a main panel is a tab of the chosen workspace group. */
export function focusPanel(id: string) {
  const { edge, title } = panelOf(id)!;
  if (edge) {
    const panel = outer.getPanel(id)!;
    panel.api.setActive();
    const record = recordTab();
    if (edge === "right" && !recordOnScreen()) {
      if (!record) return; // nothing it could be about
      raise(record);
      followRecord();
    }
    if (!isOpen(edge)) openEdge(edge);
    // Now, not with the next frame, when Dockview shows the panel: the caller may move the focus into it.
    panelHost(id).inert = panel.group.element.inert = false;
    panel.view.content.element.closest<HTMLElement>(".dv-render-overlay")!.style.visibility = "";
    return;
  }
  const open = id === "record" ? recordTab() : mainPanel(id);
  if (open) raise(open);
  else if (id === "record" && inHand) showRecord(inHand, titles.get(inHand) ?? title);
  else addTab(id === "record" ? "record:open" : id, id, titles.get(id) ?? title);
}
const addTab = (id: string, component: string, title: string, params?: object, position?: { referencePanel: string; direction: "right" | "below" }) =>
  inner.addPanel({ id, component, title, params, position, renderer: "always", minimumWidth: WORKSPACE_MIN.width, minimumHeight: WORKSPACE_MIN.height });

/** The panels Viewport riêng (cms-viewports R7), each by its viewport and record. This dock is what says which viewports have one. `slot`:
    its place among those of the record (R9). */
export const viewportTab = (at: string, view: string) => `viewport:${view}@${at}`;
export const viewportTitle = (name: string) => `Viewport: ${name}`;
export function openViewport(at: string, view: string, slot: string, name: string) {
  const open = mainPanel(viewportTab(at, view));
  if (open) return raise(open);
  const { color = nextColor(Object.values(pages).map((page) => page.color)), order = [] } = pages[at] ?? {};
  pages = { ...pages, [at]: { color, order: order.includes(slot) ? order : [...order, slot] } };
  raise(addTab(viewportTab(at, view), "viewport", viewportTitle(name), { record: at, view, slot }));
}
const viewportPanels = (at: string) => mainPanels().filter((panel) => panel.api.component === "viewport" && recordOf(panel) === at);
/** None without the tab of their record. */
export const viewportsApart = (at: string): string[] => (tabOf(at) ? viewportPanels(at).map(({ params }) => params!.view) : []);
export const closeViewports = (at: string, kept: readonly string[] = []) => viewportPanels(at).filter(({ params }) => !kept.includes(params!.view)).forEach(({ api }) => api.close());

/** Shows a tab of the workspace, also from a folded tab group (R9) or from behind a maximized group. */
function raise(panel: IDockviewPanel) {
  if (isOut(panel)) showWindow(panel.id);
  else {
    if (inner.hasMaximizedGroup() && !panel.group.api.isVisible) inner.exitMaximizedGroup();
    if (isViewport(panel)) foldTabs(recordOf(panel)!, false);
    panel.api.setActive();
  }
  use(panel.id); // the dock says nothing when it was the active tab all along, while the person worked in a window
  turnTo();
}
/** Goes to a tab of any group and gives it the focus (R7). */
export function goTo(panel: IDockviewPanel) {
  if (panelOf(panel.api.component)!.kind === "edge") focusPanel(panel.id);
  else raise(panel);
  if (!isOut(panel)) focusTab(panel.id);
}
const hostOf = ({ id, api }: IDockviewPanel) => panelHost(showsRecord(api.component) ? id : api.component);
/** F6 (cms-keymap R2): the focus goes round the top bar, the left edge, the workspace and the right edge, to the open tab or row of each. */
export function stepArea(step: 1 | -1) {
  const groups = (edge: Edge) => edgeGroups(edge).map(({ element }) => element);
  const areas = [[document.querySelector(".topbar")!], [document.querySelector(".dock-strip")!, ...groups("left")], inner.groups.map(({ element }) => element), groups("right")].map((parts) => {
    const all = parts.flatMap((part) => [...part.querySelectorAll<HTMLElement>("button, input, select, textarea, a[href], [tabindex]")])
      .filter((node) => node.tabIndex >= 0 && !node.matches(":disabled") && !node.closest("[inert]") && node.checkVisibility({ visibilityProperty: true }));
    return { parts, to: all.find((node) => node.matches(".dv-active-tab, [aria-selected=true]")) ?? all[0] };
  });
  // A panel is drawn in its own layer over its group, so the place of the focus is asked by the panel too.
  const group = [...outer.panels, ...inner.panels].find((panel) => hostOf(panel).contains(document.activeElement))?.group.element;
  const now = areas.findIndex(({ parts }) => parts.some((part) => part.contains(document.activeElement) || part === group));
  for (let turn = 1; turn <= areas.length; turn += 1) {
    const { to } = areas[(Math.max(now, step > 0 ? -1 : 0) + step * turn + areas.length * turn) % areas.length];
    if (to) return to.focus();
  }
}
const use = (id: string | undefined) => { if (id && id !== WORKSPACE) used = [id, ...used.filter((other) => other !== id)]; };
/** Every tab, the one used last first (R7); the right edge has none to go to without a record. */
export function tabsByUse() {
  return byUse([...mainPanels(), ...edgeGroups("left")[0].panels, ...(recordPanels().length ? edgeGroups("right").flatMap(({ panels }) => panels) : [])]);
}
/** `id`: of a panel, or a recordKey for the tabs of that record. */
export function setPanelTitle(id: string, title: string) {
  titles.set(id, title);
  for (const panel of [outer?.getPanel(id) ?? mainPanel(id), ...recordPanels().filter((other) => recordOf(other) === id)]) panel?.api.setTitle(title);
}
export const isPinned = (panel: IDockviewPanel) => Boolean(panel.params?.pinned);
export const closeTab = (panel: IDockviewPanel) => { if (mayClose(panel)) panel.api.close(); };
export const mayClose = (panel: IDockviewPanel) => canClose(panelOf(panel.api.component)!, panel);
export function pinTab(panel = inner.activePanel) {
  if (!panel || isViewport(panel)) return;
  keepTab(recordOf(panel)); // a pinned tab is no temporary one, also after it is unpinned
  if (!isPinned(panel)) foldTabs(recordOf(panel), true);
  panel.api.updateParameters({ pinned: !isPinned(panel) || undefined });
}
export function maximize(panel = inner.activePanel) {
  if (inner.hasMaximizedGroup()) inner.exitMaximizedGroup();
  else if (panel && inner.groups.length > 1) inner.maximizeGroup(panel);
}
/** The groups behind the maximized one, and the way to have one of them there instead. */
export const hiddenGroups = () => (inner.hasMaximizedGroup() ? inner.groups.filter(({ api }) => !api.isVisible) : []);
export function maximizeInstead({ activePanel }: DockviewGroupPanel) {
  if (!activePanel) return;
  inner.maximizeGroup(activePanel);
  activePanel.api.setActive();
  focusTab(activePanel.id);
}
export const maximized = { isOpen: () => inner.hasMaximizedGroup(), close: () => inner.exitMaximizedGroup() };
export const workspaceTab = () => inner.activePanel;
export const workspaceGroups = () => inner.groups;

function merge(groups: DockviewGroupPanel[], group: DockviewGroupPanel) {
  const active = group.activePanel;
  for (const panel of groups.flatMap(({ panels }) => [...panels])) panel.api.moveTo({ group, position: "center", skipSetActive: true });
  active?.api.setActive();
}

// ---------- Tab groups and the order of the tabs (R9, R10) ----------
// A tab group is a page and its viewports in one row. Dockview's own tab group holds the viewports alone: folded it hides all it has.

export const isViewport = (panel: IDockviewPanel) => panel.api.component === "viewport";
const tabIn = (panel: IDockviewPanel): RowTab => ({ id: panel.id, page: recordOf(panel), slot: panel.params?.slot, pinned: isPinned(panel) });
const rowOf = ({ panels }: DockviewGroupPanel) => panels.map(tabIn);
const rootIn = (group: DockviewGroupPanel, page: string | undefined) => group.panels.find((panel) => page !== undefined && !isViewport(panel) && recordOf(panel) === page);
const viewportsIn = (group: DockviewGroupPanel, page: string | undefined) => group.panels.filter((panel) => isViewport(panel) && recordOf(panel) === page);
/** Is the tab, or the tab of its page in that row, pinned? */
export const isHeld = (panel: IDockviewPanel) => isPinned(panel) || (isViewport(panel) && rootIn(panel.group, recordOf(panel))?.params?.pinned === true);

/** What a tab shows of its tab group: on the one of a viewport the name of its page; the colour, while its page has a viewport in a tab, and on the page's own tab how many of them lie
    behind it and whether they are folded away. */
export function tabGroupOf(panel: IDockviewPanel) {
  const page = recordOf(panel);
  const has = page !== undefined && inner.panels.some((other) => isViewport(other) && recordOf(other) === page);
  return { page: has && isViewport(panel) ? titles.get(page) ?? "" : "", color: has ? pages[page]?.color : undefined, size: isViewport(panel) ? 0 : viewportsIn(panel.group, page).length, folded: Boolean(page && pages[page]?.folded) };
}
function setPage(page: string | undefined, change: Partial<Pages[string]>) {
  if (!page || !pages[page]) return;
  pages = { ...pages, [page]: { ...pages[page], ...change } };
  inner.groups.forEach((group) => regroup(group));
  changed();
  queue();
}
export const foldTabs = (page: string | undefined, folded = !pages[page!]?.folded) => { if (Boolean(pages[page!]?.folded) !== folded) setPage(page, { folded }); };
export const colorTabs = (page: string, color: string) => setPage(page, { color });

const same = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((id, index) => id === b[index]);
/** Puts the tabs of a row in the order of `row`, and Dockview's tab groups and their folds as the pages have them. */
function regroup(group: DockviewGroupPanel, moved?: string, row?: readonly RowTab[]) {
  const groupId = group.id;
  // Two tabs of one page came together ("Chia phải"): the one that was there stays.
  for (const page of new Set(group.panels.flatMap((panel) => recordOf(panel) ?? []))) {
    const roots = group.panels.filter((panel) => !isViewport(panel) && recordOf(panel) === page);
    const stays = roots.find(({ id }) => id !== moved) ?? roots[0];
    for (const root of roots) if (root !== stays) {
      if (group.activePanel === root) stays.api.setActive();
      root.api.close();
    }
  }
  const want = arranged(row?.filter(({ id }) => group.panels.some((panel) => panel.id === id)) ?? rowOf(group), (page) => pages[page]?.order ?? [], moved).map(({ id }) => id);
  const groups = [...new Set(want.flatMap((id) => { const panel = inner.getPanel(id)!; return isViewport(panel) ? recordOf(panel)! : []; }))]
    .map((page) => ({ page, ids: want.filter((id) => viewportsIn(group, page).some((panel) => panel.id === id)) }));
  const made = () => inner.getTabGroups({ groupId, order: "tab" });
  if (!same(want, group.panels.map(({ id }) => id)) || !same(groups.map(({ ids }) => ids.join()), made().map(({ panelIds }) => panelIds.join()))) {
    const active = group.activePanel;
    for (const { id } of made()) inner.dissolveTabGroup({ groupId, tabGroupId: id });
    want.forEach((id, index) => { if (group.panels[index].id !== id) inner.getPanel(id)!.api.moveTo({ group, position: "center", index, skipSetActive: true }); });
    for (const { ids } of groups) {
      const { id } = inner.createTabGroup({ groupId });
      for (const panelId of ids) inner.addPanelToTabGroup({ groupId, tabGroupId: id, panelId });
    }
    if (group.activePanel !== active) active?.api.setActive();
  }
  made().forEach((tabGroup, index) => {
    const root = rootIn(group, groups[index].page);
    if (!root || !pages[groups[index].page]?.folded) return tabGroup.expand();
    if (group.activePanel && tabGroup.panelIds.includes(group.activePanel.id)) root.api.setActive(); // or Dockview would choose
    const focused = tabGroup.panelIds.includes(document.activeElement?.closest<HTMLElement>(".dv-tab")?.dataset.tabPanelId ?? "");
    tabGroup.collapse();
    if (focused) focusTab(root.id);
  });
  // The arrow keys may have left the row's stop of Tab on a tab that is folded now.
  for (const tab of group.element.querySelectorAll<HTMLElement>(".dv-tab")) tab.tabIndex = tab.dataset.tabPanelId === group.activePanel?.id ? 0 : -1;
}

/** Moves a tab; the one of a folded page takes its viewports along. */
export function moveTab(panel: IDockviewPanel, to: { group: DockviewGroupPanel; position?: Half | "center"; index?: number }) {
  const from = panel.group;
  const page = recordOf(panel);
  if (from === to.group && to.index !== undefined && inner.groups.includes(from)) {
    const row = rowOf(from).filter(({ id }) => id !== panel.id).toSpliced(to.index, 0, tabIn(panel));
    if (isViewport(panel) && isAmongIts(row, panel.id)) remember(panel, row);
    return regroup(from, panel.id, row);
  }
  const along = !isViewport(panel) && page && pages[page]?.folded ? viewportsIn(from, page) : [];
  panel.api.moveTo({ position: "center", ...to });
  const { group } = panel;
  if (group !== from) for (const other of along) other.api.moveTo({ group, position: "center", skipSetActive: true });
  if (!inner.groups.includes(group)) return; // of an edge
  if (isViewport(panel)) foldTabs(page, false);
  regroup(group, panel.id);
}
function remember(panel: IDockviewPanel, row: readonly RowTab[]) {
  const page = recordOf(panel)!;
  if (pages[page]) pages = { ...pages, [page]: { ...pages[page], order: remembered(pages[page].order, row, panel.id) } };
}
/** What moves the tab one place, or undefined when it cannot go further that way. */
export function tabStep(panel: IDockviewPanel, step: 1 | -1) {
  const row = stepped(rowOf(panel.group), panel.id, step);
  return row && (() => {
    if (isViewport(panel) && isAmongIts(row, panel.id)) remember(panel, row);
    regroup(panel.group, undefined, row);
    queue();
  });
}
/** For the key on a tab: Dockview has read the arrow as a move of the focus already, so the focus comes back. */
export function moveTabAt(target: EventTarget | null, step: 1 | -1) {
  const panel = panelAt(target)!;
  tabStep(panel, step)?.();
  focusTab(panel.id);
}

// ---------- Drops (R4, R15) ----------

/** Where the panel may go: rows of tabs and the areas around them (tab-drag.ts). */
function placesFor(panel: IDockviewPanel) {
  const spec = panelOf(panel.api.component)!;
  const rows: Row[] = [];
  const areas: Area[] = [];
  const row = (group: DockviewGroupPanel, list: HTMLElement, box: Box, down: boolean, room?: Row["room"]) => {
    const tabs = [...list.querySelectorAll<HTMLElement>("[data-tab-panel-id]")].filter((tab) => tab.checkVisibility());
    const others = tabs.flatMap(({ dataset: { tabPanelId: id } }) => (id === panel.id ? [] : group.panels.find((other) => other.id === id) ?? []));
    // Pinned tabs, with the viewports of a pinned page, stay before the others (R6).
    const held = others.filter(isHeld).length;
    rows.push({ group, tabs, box, down, room, pinned: isPinned(panel), from: isHeld(panel) ? 0 : held, to: isPinned(panel) ? held : others.length, list: down ? undefined : list });
  };
  for (const group of [...outer.groups, ...inner.groups]) {
    const edge = edgeOf(group);
    if (group === centre() || !group.api.isVisible || !canDrop(spec, edge)) continue;
    const box = group.element.getBoundingClientRect();
    const head = group.element.querySelector<HTMLElement>(".dv-tabs-and-actions-container")!;
    if (edge === "left") row(group, head, head.getBoundingClientRect(), true, (more) => group.element.style.setProperty("--rows", String(group.panels.length + Number(more))));
    else row(group, head.querySelector<HTMLElement>(".dv-tabs-container")!, head.getBoundingClientRect(), false, (more) => head.toggleAttribute("data-room", more));
    const own = panel.group === group;
    areas.push({ group, box, whole: !own, halves: own && group.size === 1 ? [] : HALVES.filter((half) => canSplit(spec, edge, half, group.api, edge ? edgeGroups(edge).length : 0)) });
  }
  if (spec.edge === "left" && edges.left.state === "strip") {
    const strip = root.querySelector(".dock-strip")!;
    row(panel.group, strip.querySelector<HTMLElement>('[role="tablist"]')!, strip.getBoundingClientRect(), true);
  }
  return { rows, areas };
}

const tabsOf = (id: string) => [...root.querySelectorAll<HTMLElement>(`[data-tab-panel-id="${CSS.escape(id)}"]`)];
/** A press on a tab, a row or an icon: it may become a drag. */
function pressTab(down: PointerEvent) {
  const pressed = down.target as Element;
  const source = pressed.closest<HTMLElement>("[data-tab-panel-id]");
  const id = source?.dataset.tabPanelId;
  const panel = id === undefined ? undefined : outer.getPanel(id) ?? inner.getPanel(id);
  if (!source || !panel || down.button !== 0 || down.pointerType === "touch" || pressed.closest(".dock-tab button")) return;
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
        const after = tabs.filter((tab) => tab !== source)[place.index]?.dataset.tabPanelId;
        const others = group.panels.filter((other) => other !== panel);
        return moveTab(panel, { group, index: after === undefined ? others.length : others.findIndex(({ id }) => id === after) });
      }
      moveTab(panel, { group: place.area.group, position: place.half ?? "center" });
    },
    end: () => {
      dragged = null;
      changed();
      queue();
    },
    find: () => tabsOf(panel.id).find((tab) => tab.checkVisibility()),
  }, (cancel) => { undrag = cancel; });
}

// ---------- Windows (R12) ----------

/** A panel in its own window, as much of a Dockview panel as this file asks of one. `from`: the place it left. */
type Out = IDockviewPanel & { from: Popout };
const isOut = (panel: IDockviewPanel): panel is Out => (out as IDockviewPanel[]).includes(panel);
/** The main panels, wherever they are. */
const mainPanels = (): IDockviewPanel[] => [...(inner?.panels ?? []), ...out];
const mainPanel = (id: string) => inner?.getPanel(id) ?? out.find((panel) => panel.id === id);

/** "Mở thành cửa sổ riêng". False: the browser does not let the CMS open one. */
export function popOut(panel: IDockviewPanel): boolean {
  const { id } = panel;
  return openWindow(panel.group.api, (win) => {
    if (!inner.panels.includes(panel)) return win.close(); // closed, or in another window, by now
    keepTab(recordOf(panel)); // or the next record would take its place
    onWindow(win);
    keepWindow(id, win, () => bringBack(id));
    nameWindow(id, panel.title ?? "");
    win.document.body.append(bar(id), hostOf(moveOut(panel)));
    for (const type of ["pointerdown", "focusin"]) win.addEventListener(type, ({ target }) => workIn(target as Element), true);
    use(id);
    turnTo();
  });
}
function bar(id: string) {
  const { element, init } = part(() => ({ kind: "popout", id }), "popout-bar");
  init(null);
  return element;
}
function moveOut(panel: IDockviewPanel): Out {
  const { id, group, api: { component } } = panel;
  if (!isViewport(panel)) foldTabs(recordOf(panel), false); // a window holds one panel, so the viewports stay (R9)
  const from: Popout = { panel: inner.toJSON().panels[id], group: group.id, index: group.panels.indexOf(panel) };
  if (from.panel.params) from.panel.params = { ...from.panel.params, pinned: undefined }; // it comes back as any other tab (R6)
  const moved = {
    id, from,
    get title() { return from.panel.title; },
    get params() { return from.panel.params; },
    api: {
      component, isVisible: true,
      setTitle(title: string) { from.panel.title = title; nameWindow(id, title); changed(); },
      updateParameters(params: object) { from.panel.params = { ...from.panel.params, ...params }; queue(); },
      close() { leave(id); hostOf(moved).remove(); queue(); },
    },
  } as unknown as Out;
  out = [...out, moved];
  aside = true;
  panel.api.close();
  return moved;
}
/** Closes the window of a panel. Returns the place that the panel goes back to. */
function leave(id: string): Popout {
  const { from } = out.find((panel) => panel.id === id)!;
  const { index, rest } = takeBack(out.map((panel) => panel.from), id);
  out = out.filter((panel) => panel.id !== id);
  out.forEach((panel, nth) => { panel.from = rest[nth]; });
  for (const [element, content] of parts) if (content.kind === "popout" && content.id === id) parts.delete(element);
  closeWindow(id);
  return { ...from, index };
}
/** The panel goes back to its place; without its group, to the end of the chosen one. */
export function bringBack(id: string) {
  aside = true;
  const { panel, group, index } = leave(id);
  if (panel.contentComponent === "viewport") foldTabs(panel.params?.record, false);
  const home = (inner.getGroup(group) ?? (inner.groups.length ? undefined : inner.addGroup({ id: group, direction: "right" }))) as DockviewGroupPanel | undefined;
  inner.addPanelFromJSON(panel, { position: home ? { referenceGroup: home, index } : { referenceGroup: inner.activeGroup! } });
  use(id);
}

// ---------- Layout: save, history, load ----------

/** A panel in its own window counts as in the place it left (R14). */
const snapshot = () => ({ outer: outer.toJSON(), inner: putBack(inner.toJSON(), out.map(({ from }) => from)), edges, tabs: pages });

function queue() {
  if (queued) return;
  queued = true;
  queueMicrotask(commit);
}
function commit() {
  queued = false;
  if (busy || dragged || !sashes.length) return;
  const shown = mainPanels().map(recordOf);
  if (Object.keys(pages).some((page) => !shown.includes(page))) pages = Object.fromEntries(Object.entries(pages).filter(([page]) => shown.includes(page)));
  inner.groups.forEach((group) => regroup(group));
  // A drag brought a second temporary tab into a group: the one on screen stays temporary.
  for (const group of inner.groups) {
    const temporary = recordPanels().filter((panel) => panel.group === group && recordOf(panel) && !isKept(panel));
    if (temporary.length > 1) for (const panel of temporary) if (panel !== group.activePanel) keepTab(recordOf(panel));
  }
  // Groups that need more room than before get it from the edges; an edge the user opens in a narrow window stays.
  if (inner.minimumWidth > fitted.width || inner.minimumHeight > fitted.height) fit();
  fitted = { width: inner.minimumWidth, height: inner.minimumHeight };
  pin();
  show();
  layOut();
  history[resizing === undefined && !aside ? "record" : "replace"](snapshot());
  aside = false;
  followRecord(); // after the step that brought or took the record
  keep(snapshot());
}
const own = () => ({ canvas, tree, thumb, pageMap, tabs: pages });
function keep(now: ReturnType<typeof snapshot>) {
  save(writeWorkspace({ ...now, ...own() }));
  changed();
}

const saveNow = () => { if (!busy) save(writeWorkspace({ ...snapshot(), ...own() })); }; // a load or a drag of a sash saves by itself when it is over
/** What the account keeps of the preview canvas for one record type (cms-viewports R9); the canvas checks it. */
export const canvasLayout = (type: string): unknown => canvas[type];
export function setCanvasLayout(type: string, layout: object) {
  canvas = { ...canvas, [type]: layout };
  saveNow();
}
/** The open branches of the panel Nội dung (cms-editor R2). */
export const useTree = () => useSyncExternalStore(subscribe, () => tree);
export function setTree(next: string[]) {
  tree = next;
  listeners.forEach((listener) => listener()); // at once: the press that opens a branch draws it
  saveNow();
}
/** The width of a photo in the panel Media (cms-editor-media R1). */
export const useThumb = () => useSyncExternalStore(subscribe, () => thumb);
export function setThumb(next: number) {
  thumb = next;
  listeners.forEach((listener) => listener());
  saveNow();
}
/** The map of the page beside the canvas, the same choice for every page (cms-viewports R5). */
export const usePageMap = () => useSyncExternalStore(subscribe, () => pageMap);
export function flipPageMap() {
  pageMap = !pageMap;
  listeners.forEach((listener) => listener());
  saveNow();
}

/** Loads a layout, whatever it is; the panels it keeps stay the same elements, so nothing in them starts again. */
function load(value: unknown, starts = false) {
  rest();
  busy = true;
  const box = root.querySelector<HTMLElement>(".dock-outer")!;
  const readNow = () => readWorkspace(value, { width: box.clientWidth, height: box.clientHeight }, innerWidth, !starts);
  edges = readNow().edges;
  show(); // the strip takes its room first
  const next = readNow();
  ({ edges, canvas, tree, thumb, pageMap, tabs: pages } = next);
  layOut(); // Dockview stretches a layout to the size it has: the one from before the strip came or went
  outer.fromJSON(next.layout.outer, { reuseExistingPanels: true });
  inner.fromJSON(next.layout.inner, { reuseExistingPanels: true });
  rightOpen = edgeGroups("right")[0].api.isVisible;
  const sizes = savedSizes(next.layout.outer);
  // A closed edge opens at its own size. An open one may be off: once Dockview has cleared an edge of two groups, it lays the next layout out in the width of that edge.
  for (const edge of EDGES) resizeEdge(edge, sizes[edge]);
  layOut();
  pin();
  show();
  layOut();
  fit();
  for (const [id, title] of titles) setPanelTitle(id, title);
  inner.groups.forEach((group) => regroup(group));
  busy = false;
}
const asSaved = ({ edges, tabs, ...layout }: ReturnType<typeof snapshot>) => ({ v: VERSION, dockview: DOCKVIEW, layout, edges, ...own(), tabs });

function travel(to: ReturnType<typeof snapshot> | undefined) {
  if (!to) return;
  for (const { id } of [...out].reverse()) bringBack(id);
  // Which record a tab shows is no step: it keeps the one of now.
  for (const saved of Object.values(to.inner.panels)) {
    const now = inner.getPanel(saved.id);
    if (now && recordOf(now)) saved.params = { ...saved.params, record: recordOf(now), kept: now.params?.kept };
  }
  // Nor is the colour of a page or its fold.
  for (const [page, saved] of Object.entries(to.tabs)) if (pages[page]) Object.assign(saved, { color: pages[page].color, folded: pages[page].folded });
  load(asSaved(to));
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
  load(framed(frame, inner.toJSON(), own()));
  queue();
}
export function setDockTheme(scheme: string) {
  for (const dock of [outer, inner]) dock.updateOptions({ theme: theme(scheme === "dark" ? "dark" : "light") });
  themeWindows();
}

// ---------- Start ----------

/** `workspace` is the saved one, or null; `onLayout` gets the one of now after every change, or null when it is too long to save. */
export function startDock(main: HTMLElement, { workspace: saved, firstUse, onLayout, ...on }: { workspace: unknown; firstUse: boolean; onLayout: typeof save; onRecord: typeof onRecord; onWindow: typeof onWindow }) {
  const gone = new AbortController();
  const { signal } = gone;
  root = main;
  save = onLayout;
  ({ onRecord, onWindow } = on);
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
    createComponent: ({ id, name }) => ({ element: panelHost(showsRecord(name) ? id : name), init() {} }),
    createTabGroupChipComponent: () => { // the arrow of the page's own tab stands for it (R9)
      const element = document.createElement("span");
      element.hidden = true;
      return { element, init() {}, dispose() {} };
    },
    createRightHeaderActionComponent: (group) => part(() => ({ kind: "maximize", group }), "dock-ends"),
    createWatermarkComponent: () => part(() => ({ kind: "watermark" }), "dock-watermark"),
  });
  end.init(null);
  // Dockview's own observer cannot be turned off, and at the start of a frame gives the size of the one before. This one was made after
  // it, so it asks for the frame after it, and takes that back before anything is drawn.
  const late = new ResizeObserver(() => requestAnimationFrame(layOutInner));
  late.observe(workspace);

  load(saved, true);
  if (firstUse) focusPanel("record"); // only the account's first visit opens a record by itself (R13)
  followRecord();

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
        return wide ? EDGE_MIN[edge] : GROUP_MIN;
      },
      max: ([group, ...more], wide) => {
        const edge = more.some((other) => !edgeOf(other)) ? null : edgeOf(group);
        return edge && wide ? EDGE_MAX : Infinity;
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
    dock.onDidActivePanelChange(({ panel }) => {
      if (busy) return;
      use(panel?.id);
      turnTo();
    });
    dock.onDidLayoutChange(({ reasons }) => {
      if (busy) return;
      if (reasons.size === 1 && reasons.has("panelTitle")) changed(); // a record that opened, not a change of the user
      else queue();
    });
  }
  root.addEventListener("pointerdown", pressTab, { signal });
  root.addEventListener("pointerdown", ({ target }) => { if ((target as Element).closest(".panel")) workIn(target as Element); }, { capture: true, signal });
  const takeBack = ({ target }: Event) => { // on the tab that is open already, which takes the work back from a window
    const panel = (target as Element).closest(".dv-tab") && panelAt(target);
    if (panel && panel === inner.activePanel) raise(panel);
  };
  root.addEventListener("click", takeBack, { signal });
  root.addEventListener("keydown", (event) => { if (["Enter", " "].includes(event.key)) takeBack(event); }, { signal });
  root.addEventListener("dblclick", ({ target }) => {
    const panel = (target as Element).closest(".dv-tab") && panelAt(target);
    if (panel && panelOf(panel.api.component)?.id === "record") keepTab(recordOf(panel));
  }, { signal });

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
  window.addEventListener("pagehide", closeWindows, { signal }); // the layout that is saved has their panels back in place
  window.addEventListener("keydown", ({ key }) => { if (!["Control", "Shift", "Alt", "Meta"].includes(key)) rest(); }, { capture: true, signal });
  document.addEventListener("focusin", ({ target }) => {
    const node = target as Element;
    held = root.contains(node) ? { node, id: panelIdAt(node), inPanel: node.closest(".panel") !== null } : null;
    if (!held?.inPanel) return;
    use(held.id);
    turnTo();
  }, { signal });

  return () => {
    gone.abort();
    late.disconnect();
    clearTimeout(resizing);
    resizing = undefined;
    held = null;
    sashes = [];
    undrag = null;
    closeWindows();
    out = [];
    outer.dispose(); // with the workspace inside it
    inner.dispose();
    parts.clear();
    box.replaceChildren();
    view = null;
    listeners.forEach((listener) => listener());
  };
}
