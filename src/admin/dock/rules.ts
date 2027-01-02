// Decisions of the dock that need no DOM (cms-layout R1, R4, R5, R6, R9, R15): sizes, allowed drops, edge states, drag to hide, pins,
// tab groups.
import type { Edge, Panel } from "./panels.ts";

export interface Size { width: number; height: number }

export const WORKSPACE_MIN: Size = { width: 320, height: 200 };
/** Width of an open edge. */
export const EDGE_MIN: Record<Edge, number> = { left: 200, right: 280 };
export const EDGE_MAX = 560;

export type Half = "top" | "bottom" | "left" | "right";
/** The left edge is one column; the right one splits into an upper and a lower group (R15), each at least this high. */
export const EDGE_GROUPS: Record<Edge, number> = { left: 1, right: 2 };
export const GROUP_MIN = 120;
/** A half reaches this share of the group in from each side; the rest is the centre (R4). */
export const HALF_SHARE = 0.3;

/** May the panel become a tab there? `edge` is null for a workspace group. */
export const canDrop = (panel: Panel, edge: Edge | null): boolean => (edge ? panel.edge === edge : panel.kind === "main");

/** May the panel take that half of a group? `groups` counts the groups the edge has now. */
export function canSplit(panel: Panel, edge: Edge | null, half: Half, group: Size, groups: number): boolean {
  if (!canDrop(panel, edge)) return false;
  return !edge || ((half === "top" || half === "bottom") && groups < EDGE_GROUPS[edge] && group.height >= GROUP_MIN * 2);
}

/** The place in a row that a dragged tab has reached, counted among the others: past the middle of one it takes that one's place. `lead`
    is its near side from the start of the row, where the others stand closed up. */
export function slotAt(lead: number, sizes: readonly number[], gap: number): number {
  let near = 0;
  let slot = 0;
  for (const size of sizes) {
    if (near + size / 2 <= lead) slot += 1;
    near += size + gap;
  }
  return slot;
}

// ---------- Edge states (R5) ----------

export type Closed = "strip" | "off";
/** How an edge folds. Only the left one has a strip of icons; the right one goes away and leaves its button in the top bar. */
export const FOLDED: Record<Edge, Closed> = { left: "strip", right: "off" };
/** What the user chose; the right edge also goes away by itself, which changes nothing here. `closed` is the closed state the user chose last: the edge's key goes back to it. */
export interface EdgeState { state: "open" | Closed; closed: Closed; /** What it was when one key hid both edges. */ before?: "open" | Closed }

/** The user closes an edge this way. An edge closed to make room for the other one keeps its own `closed` instead. */
export const closeEdge = (how: Closed): EdgeState => ({ state: how, closed: how });
export const toggleEdge = ({ state, closed }: EdgeState): EdgeState => ({ state: state === "open" ? closed : "open", closed });
/** One key for both edges: with either on screen both go away whole, else each is again what it was then; one that was closed by itself opens. */
export const toggleBoth = (edges: Record<Edge, EdgeState>, seen: boolean): Record<Edge, EdgeState> => {
  // An edge that this key hid earlier, and nobody opened since, still goes back to what it was then.
  const next = ({ state, closed, before }: EdgeState): EdgeState => (seen ? { state: "off", closed, before: (state === "off" && before) || state } : { state: before ?? "open", closed });
  return { left: next(edges.left), right: next(edges.right) };
};
/** What the left edge shows while its sash is dragged to `x`, counted from the window's side (measured on claude.ai's sidebar). */
export const slideState = (x: number): EdgeState["state"] => (x <= 20 ? "off" : x < 100 ? "strip" : "open");

// ---------- Drag to hide (R15) ----------

/** Would a release hide the area? One threshold for both ways, so on the way out the red goes where it came. */
export const isHiding = (size: number, min: number): boolean => size <= min / 2;
export const fade = (size: number, min: number): number => Math.min(1, Math.max(0.1, 1 - 1.1 * (1 - size / min)));

// ---------- Pinned tabs (R6) ----------

type Tab = { params?: { pinned?: unknown } };
const isPinned = (tab: Tab): boolean => Boolean(tab.params?.pinned);
export const pinnedFirst = <T extends Tab>(tabs: readonly T[]): T[] => [...tabs.filter(isPinned), ...tabs.filter((tab) => !isPinned(tab))];
/** An edge panel has no close at all; a pinned tab is unpinned first. */
export const canClose = (panel: Panel, tab: Tab): boolean => panel.kind === "main" && !isPinned(tab);

// ---------- Tab groups (R9) ----------

/** The colours of a tab group, in the order the pages take them. */
export const TAB_COLORS: Record<string, string> = { blue: "Xanh dương", green: "Xanh lá", yellow: "Vàng", red: "Đỏ", purple: "Tím", grey: "Xám" };
export const nextColor = (used: readonly string[]): string => Object.keys(TAB_COLORS).find((id) => !used.includes(id)) ?? Object.keys(TAB_COLORS)[0];

/** A tab of a row. `page`: the record it shows; `slot`: the place of a Viewport tab in its page. A page's own tab, the root of its tab
    group, has no slot. */
export interface RowTab { id: string; page?: string; slot?: string; pinned?: boolean }

/** The tabs of the same page in a row: one tab group. */
const mates = <T extends RowTab>(tabs: readonly T[], { id, page }: RowTab) => tabs.filter((tab) => (page === undefined ? tab.id === id : tab.page === page));
/** The tab groups of a row whose pages are in one piece, each tab without one by itself. */
const pieces = <T extends RowTab>(tabs: readonly T[]) => tabs.flatMap((tab) => { const all = mates(tabs, tab); return all[0] === tab ? [all] : []; });
const isPinnedPiece = (tabs: readonly RowTab[]) => tabs.some(({ pinned }) => pinned);

/** The row as it has to be: every page in one piece where its own tab is, that tab first, its viewports in the order the page remembers;
    the pinned pieces before the others (R6). Without the page's tab a viewport that was `moved` goes to the others. */
export function arranged<T extends RowTab>(tabs: readonly T[], orderOf: (page: string) => readonly string[], moved?: string): T[] {
  const place = ({ page, slot }: RowTab) => {
    if (slot === undefined) return -1;
    const order = orderOf(page!);
    return order.includes(slot) ? order.indexOf(slot) : order.length;
  };
  const row = tabs.flatMap((tab) => {
    const all = mates(tabs, tab);
    const first = all.find(({ slot }) => slot === undefined) ?? all.find(({ id }) => id !== moved) ?? tab;
    return first === tab ? [all.sort((a, b) => place(a) - place(b))] : [];
  });
  return [...row.filter(isPinnedPiece), ...row.filter((piece) => !isPinnedPiece(piece))].flat();
}

/** The row after one step to the left (-1) or to the right (1), or undefined where the tab can go no further: a viewport changes places
    inside its page, any other tab goes past a whole page with its own. */
export function stepped<T extends RowTab>(row: readonly T[], id: string, step: 1 | -1): T[] | undefined {
  const tab = row.find((other) => other.id === id)!;
  const inPage = tab.slot !== undefined && mates(row, tab).length > 1;
  const parts = inPage ? row.map((other) => [other]) : pieces(row);
  const from = parts.findIndex((piece) => piece.includes(tab));
  const next = parts[from + step];
  if (!next || (inPage ? next[0].page !== tab.page || next[0].slot === undefined : isPinnedPiece(next) !== isPinnedPiece(parts[from]))) return undefined;
  return parts.with(from, next).with(from + step, parts[from]).flat();
}

/** Did the Viewport tab `id` come down among the tabs of its page, and not before the page's own? */
export function isAmongIts(row: readonly RowTab[], id: string): boolean {
  const at = row.findIndex((tab) => tab.id === id);
  const [before, after] = [row[at - 1], row[at + 1]] as (RowTab | undefined)[];
  return before?.page === row[at].page || (after?.page === row[at].page && after?.slot !== undefined);
}
/** The order that a page remembers once its Viewport tab `id` is where `row` has it. */
export function remembered(order: readonly string[], row: readonly RowTab[], id: string): string[] {
  const tab = row.find((other) => other.id === id)!;
  const slots = mates(row, tab).flatMap(({ slot }) => slot ?? []);
  const at = slots.indexOf(tab.slot!);
  const rest = order.filter((slot) => slot !== tab.slot);
  return rest.toSpliced(at ? rest.indexOf(slots[at - 1]) + 1 : Math.max(0, rest.indexOf(slots[1])), 0, tab.slot!);
}
