// The saved workspace of an account (cms-layout R14, `account_prefs.workspace`): the default layout, reading and writing. Two docks
// (cms-layout "Cách dựng"): `outer` holds the edge groups around one locked group with the panel WORKSPACE, `inner` is the workspace.
// A read never hands the saved JSON on: both docks are built again from the parts that pass, so Dockview gets only what it can load.
import type { GroupviewPanelState, Orientation, SerializedDockview, SerializedGridObject } from "dockview";
import { EDGES, PANELS, panelOf, showsRecord, type Edge, type Panel } from "./panels.ts";
import { EDGE_GROUPS, EDGE_MAX, EDGE_MIN, FOLDED, pinnedFirst, TAB_COLORS, WORKSPACE_MIN, type EdgeState, type Size } from "./rules.ts";

export const VERSION = 1;
/** major.minor of the installed Dockview; a layout written by another one is not read. */
export const DOCKVIEW = "8.11";
/** Id and component of the outer panel that holds the inner dock. */
export const WORKSPACE = "workspace";
/** What `prefs-set` takes, in characters. */
export const MAX_CHARS = 48_000;
export const EDGE_SIZE: Record<Edge, number> = { left: 280, right: 320 };
const NARROW = 1024; // cms-dock R3: the right edge starts closed in a window under this width
const MAX_DEPTH = 20; // no screen has room for a deeper split at the smallest group size

export type Edges = Record<Edge, EdgeState>;
export interface Workspace {
  v: number;
  dockview: string;
  layout: { outer: SerializedDockview; inner: SerializedDockview };
  edges: Edges;
  /** Canvas layouts by content type; the canvas checks its own part (cms-viewports R9). */
  canvas: Record<string, unknown>;
  /** The open branches of the panel Nội dung (cms-editor R2). */
  tree: string[];
  /** The width of a photo in the panel Media, in px (cms-editor-media R1). */
  thumb: number;
  /** The map of the page beside the canvas is on screen (cms-viewports R5). */
  pageMap: boolean;
  tabs: Pages;
}
/** What the open pages remember of their tab groups (R9), by recordKey: the order is one of slots (rules.ts). */
export type Pages = Record<string, { color: string; order: string[]; folded?: boolean }>;
/** What of it is not about the panels: a named layout leaves it as it is. */
export type Own = Pick<Workspace, "canvas" | "tree" | "thumb" | "pageMap" | "tabs">;
export const THUMB = { min: 72, max: 240, first: 120 };

type GroupState = SerializedDockview["grid"]["root"] extends SerializedGridObject<infer State> ? State : never;
type Leaf = { type: "leaf"; data: GroupState; size: number; visible?: boolean };
type Branch = { type: "branch"; data: Node[]; size: number; visible?: boolean };
type Node = Leaf | Branch;
type Grid = { root: Branch; horizontal: boolean; width: number; height: number };
type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);
const objectOf = (value: unknown): Json => (isObject(value) ? value : {});
const listOf = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const lengthOf = (value: unknown, fallback: number): number => (typeof value === "number" && Number.isFinite(value) && value > 0 ? value : fallback);
const leavesOf = (node: Node): Leaf[] => (node.type === "leaf" ? [node] : node.data.flatMap(leavesOf));

// ---------- Saved JSON to a clean grid ----------

/** The nodes left of a saved node once the groups without a view that `keep` takes are gone. */
function readNode(value: unknown, keep: (id: string) => boolean, depth = 0): Node[] {
  if (!isObject(value) || depth > MAX_DEPTH) return [];
  const size = lengthOf(value.size, WORKSPACE_MIN.width);
  if (value.type === "leaf") {
    const data = objectOf(value.data);
    const views = listOf(data.views).filter((id): id is string => typeof id === "string" && keep(id));
    if (!views.length) return [];
    return [{ type: "leaf", size, data: {
      id: typeof data.id === "string" ? data.id : "", // Dockview names a group without an id
      views,
      activeView: views.find((id) => id === data.activeView) ?? views[0],
    } }];
  }
  const nodes = listOf(value.data).flatMap((child) => readNode(child, keep, depth + 1));
  if (nodes.length > 1) return [{ type: "branch", data: nodes, size }];
  // One node left takes the place of its branch; a branch there runs along the parent's own axis, so its nodes join the parent.
  return nodes.flatMap((node) => (node.type === "leaf" ? [{ ...node, size }] : node.data));
}

function readGrid(dock: Json, keep: (id: string) => boolean, size: Size): Grid {
  const saved = objectOf(dock.grid);
  const horizontal = saved.orientation !== "VERTICAL";
  const nodes = listOf(objectOf(saved.root).data).flatMap((node) => readNode(node, keep, 1));
  const box = { width: lengthOf(saved.width, size.width), height: lengthOf(saved.height, size.height) };
  const [only] = nodes;
  // A branch left alone becomes the root, and it runs along the other axis.
  if (nodes.length === 1 && only.type === "branch") return { root: { ...only, size: horizontal ? box.width : box.height }, horizontal: !horizontal, ...box };
  return { root: { type: "branch", data: nodes, size: horizontal ? box.height : box.width }, horizontal, ...box };
}

// ---------- Panels ----------

const panelState = (panel: Panel, id = panel.id, saved: Json = {}): GroupviewPanelState => ({
  id,
  contentComponent: panel.id,
  title: !panel.single && typeof saved.title === "string" ? saved.title : panel.title,
  renderer: "always",
  ...(panel.kind === "main" && { params: objectOf(saved.params), minimumWidth: WORKSPACE_MIN.width, minimumHeight: WORKSPACE_MIN.height }),
});

/** A saved main panel, or null: unknown, a Viewport riêng without `apart` (its viewport is on the canvas), or an id that is not its own. */
function readMain(dock: Json, id: string, apart = false): GroupviewPanelState | null {
  const panels = objectOf(dock.panels);
  if (id === "__proto__" || !Object.hasOwn(panels, id)) return null; // Dockview keeps panels in a plain object
  const saved = objectOf(panels[id]);
  const panel = panelOf(saved.contentComponent);
  if (panel?.kind !== "main" || (panel.id === "viewport" && !apart) || (panel.single ? id !== panel.id : panelOf(id))) return null;
  return panelState(panel, id, saved);
}

/** Puts a panel in a workspace group: the one with `groupId` at `index`, else the active one, else a new one with that id. */
function addMain(inner: SerializedDockview, state: GroupviewPanelState, groupId?: string, index = Infinity): void {
  const root = inner.grid.root as Branch;
  const groups = leavesOf(root).map((leaf) => leaf.data);
  const old = groups.find((group) => group.id === groupId);
  const group = old ?? groups.find(({ id }) => id === inner.activeGroup) ?? groups[0];
  inner.panels[state.id] = state;
  if (!group) return void root.data.push({ type: "leaf", size: inner.grid.width, data: { id: groupId ?? "", views: [state.id], activeView: state.id } });
  group.views.splice(old ? index : Infinity, 0, state.id);
  group.views = pinnedFirst(group.views.map((id) => inner.panels[id])).map(({ id }) => id);
}

// ---------- The two docks ----------

const dockOf = ({ root, horizontal, width, height }: Grid, panels: GroupviewPanelState[]): SerializedDockview => ({
  grid: { root: root as SerializedGridObject<GroupState>, width, height, orientation: (horizontal ? "HORIZONTAL" : "VERTICAL") as Orientation },
  panels: Object.fromEntries(panels.map((panel) => [panel.id, panel])),
});

function readInner(dock: Json, size: Size, apart: boolean): SerializedDockview {
  const panels = new Map<string, GroupviewPanelState>();
  const grid = readGrid(dock, (id) => {
    const state = panels.has(id) ? null : readMain(dock, id, apart);
    if (state) panels.set(id, state);
    return state !== null;
  }, size);
  const active = leavesOf(grid.root).find(({ data }) => data.id === dock.activeGroup);
  return { ...dockOf(grid, [...panels.values()]), ...(active && { activeGroup: active.data.id }) };
}

/** The groups of each edge and the edge's size, by where they lie around the workspace; `strays` are the main panels among them. */
function readOuter(dock: Json, size: Size) {
  const groups: Record<Edge, Leaf[]> = { left: [], right: [] };
  const sizes = { ...EDGE_SIZE };
  const strays: string[] = [];
  const seen = new Set<string>();
  const holdsWorkspace = (node: Node) => leavesOf(node).some(({ data }) => data.views.includes(WORKSPACE));
  const take = (edge: Edge, node: Node) => {
    for (const leaf of leavesOf(node)) {
      const views = leaf.data.views.map((id) => (id === "media-picker" ? "media" : id)).filter((id) => {
        const panel = panelOf(id);
        if (panel?.kind !== "edge") strays.push(id);
        return panel?.edge === edge && !seen.has(id) && seen.add(id);
      });
      if (views.length) groups[edge].push({ ...leaf, data: { ...leaf.data, views, activeView: views.find((id) => id === leaf.data.activeView) ?? views[0] } });
    }
    if (groups[edge].length) sizes[edge] = node.size;
  };
  const walk = (node: Node, horizontal: boolean) => {
    if (node.type === "leaf") return;
    const at = node.data.findIndex(holdsWorkspace);
    node.data.forEach((child, index) => {
      if (index === at) walk(child, !horizontal);
      else if (at >= 0 && horizontal) take(index < at ? "left" : "right", child);
    });
  };
  const grid = readGrid(dock, () => true, size);
  walk(grid.root, grid.horizontal);

  // Asset is over the others of its edge (cms-layout R3); a layout from before it had a place is split once, and the next save keeps what the user made of it.
  const asset = (views: string[]): Leaf => ({ type: "leaf", size: size.height / 2, data: { id: "", views, activeView: views[0] } });
  if (!seen.has("asset")) {
    const [top, second] = groups.right;
    if (second) top.data = { ...top.data, views: ["asset", ...top.data.views], activeView: "asset" };
    else groups.right = [asset(["asset"]), top ? { ...top, size: size.height / 2 } : asset(PANELS.filter(({ id, edge }) => edge === "right" && id !== "asset" && seen.add(id)).map(({ id }) => id))];
    seen.add("asset");
  }
  for (const edge of EDGES) {
    while (groups[edge].length > EDGE_GROUPS[edge]) {
      const [into, extra] = groups[edge].splice(-2);
      groups[edge].push({ ...into, size: into.size + extra.size, data: { ...into.data, views: [...into.data.views, ...extra.data.views] } });
    }
  }
  for (const { id, edge } of PANELS) {
    if (!edge || seen.has(id)) continue;
    const home = groups[edge].at(-1);
    if (home) home.data.views.push(id);
    else groups[edge].push({ type: "leaf", size: sizes[edge], data: { id: "", views: [id], activeView: id } });
  }
  return { groups, sizes, strays };
}

/** The edge sizes of an outer dock, also of the edges that are closed. */
export const savedSizes = (outer: SerializedDockview): Record<Edge, number> => readOuter(outer as unknown as Json, outer.grid).sizes;

function outerDock(groups: Record<Edge, Leaf[]>, sizes: Record<Edge, number>, open: Record<Edge, boolean>, { width, height }: Size): SerializedDockview {
  const room = (edge: Edge) => (open[edge] ? sizes[edge] : 0);
  const nodesOf = (edge: Edge): Node[] => {
    const hidden = !open[edge] && { visible: false };
    const leaves = groups[edge].map(({ data, size }, index): Leaf => ({ type: "leaf", size, ...hidden, data: { id: `${edge}-${index + 1}`, views: data.views, activeView: data.activeView } }));
    if (leaves.length > 1) return [{ type: "branch", data: leaves, size: sizes[edge], ...hidden }];
    return leaves.map((leaf) => ({ ...leaf, size: sizes[edge] }));
  };
  const middle = Math.max(WORKSPACE_MIN.width, width - room("left") - room("right"));
  const centre: Leaf = { type: "leaf", size: middle, data: { id: WORKSPACE, views: [WORKSPACE], activeView: WORKSPACE, locked: "no-drop-target", hideHeader: true } };
  const root: Branch = { type: "branch", size: height, data: [...nodesOf("left"), centre, ...nodesOf("right")] };
  return dockOf({ root, horizontal: true, width, height }, [
    { id: WORKSPACE, contentComponent: WORKSPACE, renderer: "always" },
    ...PANELS.filter(({ kind }) => kind === "edge").map((panel) => panelState(panel)),
  ]);
}

/** The edges on screen: first the right one, then the left one makes way for the smallest workspace. The user still has the right one open. */
function fitEdges(edges: Edges, sizes: Record<Edge, number>, width: number, record: boolean): Record<Edge, boolean> {
  const left = edges.left.state === "open" && sizes.left + WORKSPACE_MIN.width <= width;
  return { left, right: record && edges.right.state === "open" && (left ? sizes.left : 0) + sizes.right + WORKSPACE_MIN.width <= width };
}

function readEdges(value: unknown, windowWidth: number): Edges {
  const saved = objectOf(value);
  const read = (edge: Edge): EdgeState => {
    const { state, closed, before } = objectOf(saved[edge]);
    const known = (value: unknown) => (value === "open" || value === "off" ? value : value === "strip" ? FOLDED[edge] : undefined);
    const first = edge === "left" || windowWidth < NARROW ? FOLDED[edge] : "open"; // the workspace has the most room at first (R5)
    const was = known(before);
    return { state: known(state) ?? first, closed: closed === "off" ? "off" : FOLDED[edge], ...(was && { before: was }) };
  };
  return { left: read("left"), right: read("right") };
}

const readThumb = (value: unknown): number => Math.min(THUMB.max, Math.max(THUMB.min, lengthOf(value, THUMB.first)));
const readTree = (value: unknown): string[] => (Array.isArray(value) ? value.filter((key) => typeof key === "string" && key.length <= 100).slice(0, 200) : []);

function readTabs(value: unknown, panels: SerializedDockview["panels"]): Pages {
  const open = new Set(Object.values(panels).map(({ params }) => params?.record));
  return Object.fromEntries(Object.entries(objectOf(value)).flatMap(([page, saved]) => {
    const { color, order, folded } = objectOf(saved);
    if (!open.has(page) || typeof color !== "string" || !Object.hasOwn(TAB_COLORS, color)) return [];
    return [[page, { color, order: [...new Set(listOf(order).filter((slot) => typeof slot === "string"))], ...(folded === true && { folded }) }]];
  }));
}

// ---------- Read and write ----------

/** The workspace to load from a saved value, whatever it is. `dock` is the room of the outer dock. `apart`: keeps the panels Viewport riêng,
    which a CMS that starts does not open again. */
export function readWorkspace(value: unknown, dock: Size, windowWidth: number, apart = false): Workspace {
  const saved = objectOf(value);
  const known = saved.v === VERSION ? saved : {};
  const layout = known.dockview === DOCKVIEW ? objectOf(known.layout) : {};
  const { groups, sizes, strays } = readOuter(objectOf(layout.outer), dock);
  for (const edge of EDGES) sizes[edge] = Math.max(EDGE_MIN[edge], Math.min(EDGE_MAX, sizes[edge]));
  const inner = readInner(objectOf(layout.inner), dock, apart);
  for (const id of strays) {
    const state = Object.hasOwn(inner.panels, id) ? null : readMain(objectOf(layout.outer), id);
    if (state) addMain(inner, state);
  }
  const edges = readEdges(known.edges, windowWidth);
  const shown = leavesOf(inner.grid.root as Branch).map(({ data }) => inner.panels[data.activeView!].contentComponent);
  const open = fitEdges(edges, sizes, dock.width, shown.some(showsRecord));
  if (!open.left && edges.left.state === "open") edges.left = { ...edges.left, state: FOLDED.left };
  return { v: VERSION, dockview: DOCKVIEW, layout: { outer: outerDock(groups, sizes, open, dock), inner }, edges, canvas: objectOf(known.canvas), tree: readTree(known.tree), thumb: readThumb(known.thumb), pageMap: known.pageMap !== false, tabs: readTabs(known.tabs, inner.panels) };
}

export const defaultWorkspace = (dock: Size, windowWidth: number): Workspace => readWorkspace(null, dock, windowWidth);

/** A panel in its own window, with the workspace group and tab index it left (R12). Lists of them are in the order they left. */
export interface Popout { panel: GroupviewPanelState; group: string; index: number }

/** Closes one window: the tab index its panel takes now, and the popouts left, their indexes counting that tab again. */
export function takeBack(popouts: readonly Popout[], id: string): { index: number; rest: Popout[] } {
  const at = popouts.findIndex(({ panel }) => panel.id === id);
  let { index } = popouts[at];
  const rest = popouts.filter((popout) => popout.panel.id !== id).map((popout, i) => {
    if (i < at || popout.group !== popouts[at].group) return popout;
    if (popout.index >= index) return { ...popout, index: popout.index + 1 };
    index -= 1;
    return popout;
  });
  return { index, rest };
}

/** What a named layout keeps (cms-account R4): the edges with their panels and sizes, not the tabs of the workspace. */
export interface Frame { v: number; dockview: string; outer: { grid: SerializedDockview["grid"] }; edges: Edges }
export const frameOf = ({ outer: { grid }, edges }: { outer: SerializedDockview; edges: Edges }): Frame => ({ v: VERSION, dockview: DOCKVIEW, outer: { grid }, edges });

/** A frame around the tabs of `inner`, as a value for readWorkspace. null, or a frame of another version, is Mặc định. */
export function framed(frame: unknown, inner: SerializedDockview, own: Own) {
  const { v, dockview, outer, edges } = objectOf(frame);
  const known = v === VERSION;
  return { v: VERSION, dockview: DOCKVIEW, layout: { outer: known && dockview === DOCKVIEW ? outer : null, inner }, edges: known ? edges : null, ...own };
}

/** The workspace with the panels that are out in their own windows back in the places they left. */
export function putBack(inner: SerializedDockview, popouts: readonly Popout[]): SerializedDockview {
  if (!popouts.length) return inner;
  const kept = structuredClone(inner);
  // The last one out goes back first, so each index counts the tabs that were there; then those whose group is gone, in order.
  const groups = new Set(leavesOf(kept.grid.root as Branch).map((leaf) => leaf.data.id));
  if (!groups.size) groups.add(popouts.at(-1)!.group);
  for (const { panel, group, index } of popouts.filter((popout) => groups.has(popout.group)).reverse()) addMain(kept, panel, group, index);
  for (const { panel } of popouts.filter((popout) => !groups.has(popout.group))) addMain(kept, panel);
  return kept;
}

/** The value to save, or null when the server would refuse its length. `outer` and `inner` are the `toJSON()` of the two docks. */
export function writeWorkspace({ outer, inner, popouts = [], ...rest }: Workspace["layout"] & Pick<Workspace, "edges"> & Own & { popouts?: Popout[] }): Workspace | null {
  const value: Workspace = { ...rest, v: VERSION, dockview: DOCKVIEW, layout: { outer, inner: putBack(inner, popouts) } };
  return JSON.stringify(value).length <= MAX_CHARS ? value : null;
}
