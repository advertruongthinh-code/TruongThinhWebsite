// Decisions of the canvas that need no DOM (cms-viewports R3 to R6): snapping, selection, arrange, fit, minimap. Lengths are canvas
// units and y points down; a view's width and height are the ones shown, so a turned viewport comes in already swapped.
import type { DeviceGroup } from "../../cms/viewport-profiles.ts";
import type { Size } from "../dock/rules.ts";

export interface Point { x: number; y: number }
export type Rect = Point & Size;

const GROUPS: readonly DeviceGroup[] = ["mobile", "tablet", "desktop"];

function bounds(rects: readonly Rect[]): Rect {
  const x = Math.min(...rects.map((rect) => rect.x));
  const y = Math.min(...rects.map((rect) => rect.y));
  return { x, y, width: Math.max(...rects.map((rect) => rect.x + rect.width)) - x, height: Math.max(...rects.map((rect) => rect.y + rect.height)) - y };
}

// ---------- Snapping (R3) ----------

/** Snap distance in screen px; divide by the zoom to get the `threshold` of `snap`. */
export const SNAP_PX = 10;

const lines = (start: number, length: number): number[] => [start, start + length / 2, start + length];
function nearest(own: number[], others: number[], threshold: number): { shift: number; line: number } | null {
  let best: { shift: number; line: number } | null = null;
  for (const from of own) {
    for (const line of others) {
      const shift = line - from;
      if (Math.abs(shift) <= threshold && (!best || Math.abs(shift) < Math.abs(best.shift))) best = { shift, line };
    }
  }
  return best;
}

/** Where the dragged viewport lands; `others` are the viewports that do not move with it. A guide is a canvas x or y, or null. */
export function snap(rect: Rect, others: readonly Rect[], threshold: number): Point & { guides: { x: number | null; y: number | null } } {
  const x = nearest(lines(rect.x, rect.width), others.flatMap((other) => lines(other.x, other.width)), threshold);
  const y = nearest(lines(rect.y, rect.height), others.flatMap((other) => lines(other.y, other.height)), threshold);
  return { x: rect.x + (x?.shift ?? 0), y: rect.y + (y?.shift ?? 0), guides: { x: x?.line ?? null, y: y?.line ?? null } };
}

// ---------- Selection (R4) ----------

/** Drawn left to right: viewports fully inside the frame. Right to left: also the ones it touches. */
export function inFrame<T extends Rect>(start: Point, end: Point, views: readonly T[]): T[] {
  const [left, right] = [Math.min(start.x, end.x), Math.max(start.x, end.x)];
  const [top, bottom] = [Math.min(start.y, end.y), Math.max(start.y, end.y)];
  return views.filter((view) => (end.x < start.x
    ? view.x <= right && view.x + view.width >= left && view.y <= bottom && view.y + view.height >= top
    : view.x >= left && view.x + view.width <= right && view.y >= top && view.y + view.height <= bottom));
}

/** Does the segment touch the rectangle or its inside? Clips the segment to the rectangle, one axis at a time. */
function meets(a: Point, b: Point, { x, y, width, height }: Rect): boolean {
  let [from, to] = [0, 1];
  for (const [start, end, low, high] of [[a.x, b.x, x, x + width], [a.y, b.y, y, y + height]] as const) {
    if (start === end) {
      if (start < low || start > high) return false;
      continue;
    }
    const [one, two] = [(low - start) / (end - start), (high - start) / (end - start)];
    from = Math.max(from, Math.min(one, two));
    to = Math.min(to, Math.max(one, two));
  }
  return from <= to;
}

/** Drawn clockwise: viewports fully inside the lasso. Counterclockwise: also the ones it touches. The lasso closes itself. */
export function inLasso<T extends Rect>(points: readonly Point[], views: readonly T[]): T[] {
  const sides = points.map((point, index) => [point, points[(index + 1) % points.length]] as const);
  const clockwise = sides.reduce((area, [a, b]) => area + a.x * b.y - b.x * a.y, 0) > 0;
  // Even-odd rule: a ray to the right of the point crosses the lasso an odd number of times.
  const holds = ({ x, y }: Point): boolean => sides.filter(([a, b]) => (a.y > y) !== (b.y > y) && x < a.x + ((b.x - a.x) * (y - a.y)) / (b.y - a.y)).length % 2 === 1;
  return views.filter((view) => {
    // With no side on the viewport, one corner answers for all of it.
    const touched = sides.some(([a, b]) => meets(a, b, view));
    return clockwise ? !touched && holds(view) : touched || holds(view);
  });
}

// ---------- Arrange (R6) ----------

export const VIEW_GAP = 120;
const GROUP_GAP = 320;
/** `group` comes from the profile; a custom viewport has none and goes by its width. */
export type View = Rect & { group?: DeviceGroup };
/** The device group of a viewport; a custom one goes by its width. */
export const groupOf = ({ group, width }: { group?: DeviceGroup; width: number }): DeviceGroup => group ?? (width < 600 ? "mobile" : width < 1200 ? "tablet" : "desktop");
const diagonal = ({ width, height }: Size): number => Math.hypot(width, height);

/** The views in the same order at their new places: one row, or one column, per device group. */
export function arrange<T extends View>(views: readonly T[], kind: "rows" | "columns"): T[] {
  const rows = kind === "rows";
  const places = new Map<T, Point>();
  let across = 0;
  for (const group of GROUPS) {
    const members = views.filter((view) => groupOf(view) === group).sort((a, b) => diagonal(a) - diagonal(b));
    if (!members.length) continue;
    let along = 0;
    for (const view of members) {
      places.set(view, rows ? { x: along, y: across } : { x: across, y: along });
      along += (rows ? view.width : view.height) + VIEW_GAP;
    }
    across += Math.max(...members.map((view) => (rows ? view.height : view.width))) + GROUP_GAP;
  }
  return views.map((view) => ({ ...view, ...places.get(view) }));
}

// ---------- Fit and minimap (R3, R5) ----------

export const ZOOM_MIN = 0.08;
export const ZOOM_MAX = 1.5;
/** Screen px kept free around the viewports: their labels above, the bar below. */
const FIT_MARGIN = { side: 30, top: 60, bottom: 50 };

/** Zoom and pan that show every view in a canvas of `size` screen px; screen = canvas * zoom + pan. `views` is not empty. */
export function fit(views: readonly Rect[], size: Size): { zoom: number; pan: Point } {
  const { side, top, bottom } = FIT_MARGIN;
  const { x, y, width, height } = bounds(views);
  const zoom = Math.max(ZOOM_MIN, Math.min((size.width - side * 2) / width, (size.height - top - bottom) / height, 1));
  return { zoom, pan: { x: (size.width - width * zoom) / 2 - x * zoom, y: top - y * zoom } };
}

/** The pan that puts a box of screen px in the middle; where it is larger than the canvas its start stays in sight, with its label. */
export const middle = ({ x, y, width, height }: Rect, size: Size): Point =>
  ({ x: Math.max(FIT_MARGIN.side, (size.width - width) / 2) - x, y: Math.max(FIT_MARGIN.top, (size.height - height) / 2) - y });

const MINIMAP_MARGIN = 0.15;

/**
 * The views and the visible canvas area drawn in a minimap of `box` px. The scale follows the views only. A point p of the minimap is
 * the canvas point (left + p.x / scale, top + p.y / scale). `views` is not empty.
 */
export function minimap(views: readonly Rect[], visible: Rect, box: Size): { scale: number; left: number; top: number; views: Rect[]; visible: Rect } {
  const { x, y, width, height } = bounds(views);
  const [left, top] = [x - width * MINIMAP_MARGIN, y - height * MINIMAP_MARGIN];
  const scale = Math.min(box.width / width, box.height / height) / (1 + MINIMAP_MARGIN * 2);
  const draw = (rect: Rect): Rect => ({ x: (rect.x - left) * scale, y: (rect.y - top) * scale, width: rect.width * scale, height: rect.height * scale });
  return { scale, left, top, views: views.map(draw), visible: draw(visible) };
}
