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

/** The colours of a tab group, by Dockview's names for them, in the order new ones take them. */
export const TAB_COLORS: Record<string, string> = { grey: "Xám", blue: "Xanh dương", green: "Xanh lá", yellow: "Vàng", red: "Đỏ", purple: "Tím" };

/** Name and colour of one more tab group next to these. */
export function nextTabGroup(there: readonly { label: string; color?: string }[]): { label: string; color: string } {
  const colors = Object.keys(TAB_COLORS);
  let number = there.length + 1;
  while (there.some(({ label }) => label === `Nhóm ${number}`)) number += 1;
  return { label: `Nhóm ${number}`, color: colors.find((id) => !there.some(({ color }) => color === id)) ?? colors[there.length % colors.length] };
}

/** A tab of a group, in the order of its row, with the id of its tab group. */
export interface InRow { id: string; tabGroup?: string; pinned?: boolean }
/** A place in a row, counted without the tab that goes there: outside every tab group, or in one. */
export type At = { index: number } | { tabGroup: string; index: number };
/** What lies beside a dragged tab: another tab or the chip of a tab group, by id. */
export interface Beside { tab?: string; chip?: string }

const firstOf = (tabs: readonly InRow[], tabGroup: string) => tabs.findIndex((tab) => tab.tabGroup === tabGroup);
const sizeOf = (tabs: readonly InRow[], tabGroup: string) => tabs.filter((tab) => tab.tabGroup === tabGroup).length;

/** Where a dragged tab lands: between two tabs of a tab group, or right after its chip, it joins that one. `tabs` are the others, also
    those a folded tab group hides. */
export function dropAt(tabs: readonly InRow[], before?: Beside, after?: Beside): At {
  const next = tabs.find(({ id }) => id === after?.tab)?.tabGroup;
  if (before?.chip !== undefined) {
    const size = sizeOf(tabs, before.chip);
    return !size || next === before.chip ? { tabGroup: before.chip, index: 0 } : { index: firstOf(tabs, before.chip) + size };
  }
  const at = tabs.findIndex(({ id }) => id === before?.tab) + 1;
  const mine = tabs[at - 1]?.tabGroup;
  return mine !== undefined && next === mine ? { tabGroup: mine, index: at - firstOf(tabs, mine) } : { index: at };
}

/** Where one step to the left (-1) or to the right (1) puts a tab, or undefined where it can go no further. Past the end of its tab group
    it leaves that one; it goes past another one as a whole. */
export function stepAt(tabs: readonly InRow[], id: string, step: 1 | -1): At | undefined {
  const from = tabs.findIndex((tab) => tab.id === id);
  const { tabGroup: mine, pinned } = tabs[from];
  const next = tabs[from + step] as InRow | undefined;
  if (mine !== undefined) {
    const first = firstOf(tabs, mine);
    return next?.tabGroup === mine ? { tabGroup: mine, index: from + step - first } : { index: step < 0 ? first : first + sizeOf(tabs, mine) - 1 };
  }
  if (!next || Boolean(next.pinned) !== Boolean(pinned)) return undefined;
  return { index: from + step * (next.tabGroup === undefined ? 1 : sizeOf(tabs, next.tabGroup)) };
}
