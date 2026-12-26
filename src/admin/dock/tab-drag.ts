// Dragging a tab (cms-layout R4). The tab itself leaves its place and follows the pointer: along a row of tabs it slides in the row and the
// others make room, elsewhere it is a small card and the area that would take it lights up. The dock says what there is to drop on; nothing
// of the layout changes before the release, so every box is read once, at the start. Only a row that is too long for its tabs scrolls
// meanwhile, while the pointer is near one of its ends.
import type { DockviewGroupPanel } from "dockview";
import { HALF_SHARE, slotAt, type Half } from "./rules.ts";

export type Box = Pick<DOMRect, "left" | "top" | "right" | "bottom">;
/** A row of tabs and chips of tab groups, or the rows of the left edge (`down`: they lie under each other). `from` and `to`: the first and
    the last place the tab may take in it; `room` opens a row more, or takes it away again. `list` scrolls under the tabs, but not under
    the pinned ones at its start. */
export interface Row { group: DockviewGroupPanel; tabs: HTMLElement[]; box: Box; down: boolean; pinned: boolean; from: number; to: number; list?: HTMLElement; room?: (more: boolean) => void }
/** A box that takes the tab as a whole or, near a side, in half of it; an edge that shows nothing takes it from the `band` at its side. */
export interface Area { place: { group: DockviewGroupPanel } | { edge: string }; box: Box; band?: Box; whole: boolean; halves: Half[] }
export type Place = { row: Row; index: number } | { area: Area; half: Half | null };
export interface DragRules {
  start: () => { rows: Row[]; areas: Area[] };
  drop: (place: Place) => void;
  /** After a drop or a way back; the tab is still on its way. */
  end: () => void;
  /** The element of the tab, wherever it is now. */
  find: () => HTMLElement | undefined;
}

const FAR = 5; // a press that goes less far is a click
const SLACK = 10; // the pointer may leave the row it slides in by this much
const GAP = { row: 4, down: 2 }; // between two tabs, between two rows
const MOVE = { duration: 200, easing: "cubic-bezier(0.2, 0, 0, 1)" }; // also --tab-move in dockview-theme.css
const PULL = { near: 32, slow: 120, fast: 900 }; // px from an end where the row scrolls; px a second there and at the end itself
const holds = ({ left, top, right, bottom }: Box, x: number, y: number, slack = 0) => x >= left - slack && x < right + slack && y >= top - slack && y < bottom + slack;
const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(value, high));
const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
let settle: (() => void) | null = null; // ends the way of the tab dragged last, at once

/** The look of a tab: a copy of its own, or the icon and the name of a row of the left edge. */
function cardOf(source: HTMLElement) {
  const card = document.createElement("div");
  card.className = "dock-card";
  const own = source.querySelector(".dock-tab");
  if (own) card.append(own.cloneNode(true));
  else {
    const tab = document.createElement("div");
    const [icon, name] = [document.createElement("span"), document.createElement("span")];
    [tab.className, icon.className, name.className] = ["dock-tab", "dock-tab__icon", "dock-tab__name"];
    icon.append(source.querySelector("svg")!.cloneNode(true));
    name.textContent = source.ariaLabel;
    tab.append(icon, name);
    card.append(tab);
  }
  return card;
}

/** Follows the pointer from `down` on `source`. `begun` gets what takes the drag back, once it is one. */
export function dragTab(down: PointerEvent, source: HTMLElement, root: HTMLElement, rules: DragRules, begun: (cancel: (() => void) | null) => void) {
  const gone = new AbortController();
  const { signal } = gone;
  window.addEventListener("pointermove", (event) => {
    if (event.pointerId !== down.pointerId || Math.hypot(event.clientX - down.clientX, event.clientY - down.clientY) < FAR) return;
    gone.abort();
    if (source.isConnected) follow(event);
  }, { signal });
  for (const type of ["pointerup", "pointercancel"]) window.addEventListener(type, () => gone.abort(), { signal });

  function follow(first: PointerEvent) {
    settle?.();
    const drag = new AbortController();
    const live = { signal: drag.signal };
    const from = source.getBoundingClientRect();
    const { rows, areas } = rules.start();
    const lanes = rows.map((row) => {
      const boxes = row.tabs.map((tab) => tab.getBoundingClientRect());
      const own = row.tabs.indexOf(source);
      const [near, size] = row.down ? ["top", "height"] as const : ["left", "width"] as const;
      const others = row.tabs.map((tab, index) => ({ tab, index, size: boxes[index][size] })).filter(({ index }) => index !== own);
      return { ...row, own, others, start: boxes[0][near], first: boxes[0], gap: GAP[row.down ? "down" : "row"], left: row.list?.getBoundingClientRect().left ?? 0, scrolled: row.list?.scrollLeft ?? 0 };
    });
    type Lane = (typeof lanes)[number];

    const holder = document.createElement("div");
    holder.className = "dock-holder dockview-theme-tt";
    holder.ariaHidden = "true";
    const card = cardOf(source);
    const light = document.createElement("div");
    light.className = "dock-drop";
    holder.append(card);
    root.append(holder);
    const width = source.closest(".dv-tab") ? from.width : card.offsetWidth;
    const grip = { x: Math.min(down.clientX - from.left, width - 12), y: down.clientY - from.top };
    root.setPointerCapture(first.pointerId); // from here on also outside the window; the click after it is no click on the tab
    root.classList.add("is-dragging");
    root.style.setProperty("--room", `${width + GAP.row}px`);
    source.dataset.lifted = "";

    let lane: Lane | null = null;
    let place: Place | null = null;
    let glide: Animation | undefined;
    /** Puts the card there; `gently`: from where it shows now, while it already follows the pointer. */
    const put = (x: number, y: number, wide: number, gently: boolean) => {
      const now = gently && !still() ? card.getBoundingClientRect() : null;
      holder.style.translate = `${x}px ${y}px`;
      card.style.width = `${wide}px`;
      if (!now) return;
      glide?.cancel();
      glide = card.animate({ translate: [`${now.left - x}px ${now.top - y}px`, "0 0"] }, MOVE);
    };
    const lengthIn = (row: Lane) => (row.down ? row.first.height : width);
    /** Makes room at `slot`, a place among the other tabs; null: the row closes up. */
    const part = (row: Lane, slot: number | null) => row.others.forEach(({ tab, index }, at) => {
      const step = lengthIn(row) + row.gap;
      const way = (row.own >= 0 && index > row.own ? -step : 0) + (slot !== null && at >= slot ? step : 0);
      tab.style.translate = way ? (row.down ? `0 ${way}px` : `${way}px 0`) : "";
    });
    const enter = (next: Lane | null) => {
      if (lane) {
        part(lane, null);
        if (lane.own < 0) lane.room?.(false);
      }
      lane = next;
      if (lane && lane.own < 0) lane.room?.(true);
      card.dataset.in = lane ? (lane.down ? "rows" : "tabs") : "";
    };
    const shine = (box: Box | null) => {
      if (!box) return light.remove();
      Object.assign(light.style, { left: `${box.left}px`, top: `${box.top}px`, width: `${box.right - box.left}px`, height: `${box.bottom - box.top}px` });
      if (!light.isConnected) root.append(light);
    };

    const areaAt = (x: number, y: number): Place | null => {
      const area = areas.find(({ band }) => band && holds(band, x, y)) ?? areas.find(({ band, box }) => !band && holds(box, x, y));
      if (!area) return null;
      const { left, top, right, bottom } = area.box;
      const share = { left: (x - left) / (right - left), right: (right - x) / (right - left), top: (y - top) / (bottom - top), bottom: (bottom - y) / (bottom - top) };
      const half = area.halves.filter((side) => share[side] < HALF_SHARE).sort((a, b) => share[a] - share[b])[0] ?? null;
      return half || area.whole ? { area, half } : null;
    };
    const boxOf = ({ box: { left, top, right, bottom } }: Area, half: Half | null): Box => ({
      left: half === "right" ? (left + right) / 2 : left, right: half === "left" ? (left + right) / 2 : right,
      top: half === "bottom" ? (top + bottom) / 2 : top, bottom: half === "top" ? (top + bottom) / 2 : bottom,
    });

    /** Where the row starts now, and the part of its list that a tab may show in. */
    const reach = (row: Lane, clear: number) => {
      if (!row.list) return { start: row.start, low: -Infinity, high: Infinity };
      const low = row.left + GAP.row / 2 + clear;
      return { start: row.left + GAP.row / 2 - (row.pinned ? 0 : row.list.scrollLeft), low, high: Math.max(low, row.list.getBoundingClientRect().right - GAP.row / 2 - width) };
    };
    let timer: ReturnType<typeof setTimeout> | undefined;
    let rest = 0; // of a px: a browser scrolls by whole ones
    /** Scrolls the row while the pointer stays near one of its ends. With a timer: Dockview writes the scroll it last heard of back in the
        animation frame, over one made there. */
    const pull = (row: Lane, x: number, low: number, high: number) => {
      const past = Math.max(low + PULL.near - x, x - (high + width) + PULL.near);
      const list = row.list;
      if (!list || row.pinned || past <= 0 || timer) return;
      const speed = (PULL.slow + (PULL.fast - PULL.slow) * Math.min(1, past / PULL.near)) * (x < low + PULL.near ? -1 : 1);
      const began = performance.now();
      timer = setTimeout(() => {
        timer = undefined;
        if (lane !== row) return;
        const was = list.scrollLeft;
        const way = rest + (speed * Math.min(50, performance.now() - began)) / 1000;
        list.scrollLeft = was + Math.trunc(way);
        rest = way - Math.trunc(way);
        if (list.scrollLeft !== was || !Math.trunc(way)) move(at); // else the row is at its end
      }, 16);
    };

    let at: Pick<PointerEvent, "clientX" | "clientY"> = first;
    const move = (event: typeof at) => {
      at = event;
      const { clientX: x, clientY: y } = event;
      const atEdge = areas.some(({ band }) => band && holds(band, x, y));
      const next = lane && holds(lane.box, x, y, SLACK) ? lane : atEdge ? null : lanes.find(({ box }) => holds(box, x, y)) ?? null;
      const changes = next !== lane;
      if (changes) enter(next);
      if (!lane) {
        place = areaAt(x, y);
        shine(place && "area" in place ? boxOf(place.area, place.half) : null);
        for (const { place: at } of areas) if ("edge" in at) root.querySelector(`.dock-room[data-edge="${at.edge}"]`)?.toggleAttribute("data-over", place !== null && "area" in place && place.area.place === at);
        return put(clamp(x - grip.x, 4, innerWidth - width - 4), clamp(y - grip.y, 4, innerHeight - from.height - 4), width, changes);
      }
      if (changes) shine(null);
      const sizes = lane.others.map(({ size }) => size + lane!.gap);
      const ends = [0, ...sizes].map((_, at) => sizes.slice(0, at).reduce((sum, size) => sum + size, 0)); // where the tab lies in each place
      const { start, low, high } = reach(lane, ends[lane.from]);
      const lead = clamp(clamp(lane.down ? y - grip.y : x - grip.x, start + ends[lane.from], start + ends[lane.to]), low, high);
      const index = clamp(slotAt(lead - start, lane.others.map(({ size }) => size), lane.gap), lane.from, lane.to);
      if (changes || (place && "row" in place && place.index !== index) || !place || "area" in place) part(lane, index);
      place = { row: lane, index };
      if (lane.down) put(lane.first.left, lead, lane.first.width, changes);
      else put(lead, lane.first.top, width, changes);
      pull(lane, x, low, high);
    };

    /** Off the pointer: the card goes to the tab, and the tab shows when it is there. */
    const land = (tab: HTMLElement | undefined) => {
      const done = () => {
        if (settle !== done) return;
        settle = null;
        glide?.cancel();
        holder.remove();
        delete tab?.dataset.lifted;
        for (const { others } of lanes) for (const other of others) other.tab.style.translate = "";
        root.classList.remove("is-settling");
      };
      settle = done;
      if (!tab) return done();
      tab.dataset.lifted = "";
      const { left, top, width: wide } = tab.getBoundingClientRect();
      card.dataset.in = tab.closest(".dv-tab") ? "tabs" : "rows";
      put(left, top, wide, true);
      if (glide && !still()) glide.finished.then(done, () => {});
      else done();
    };
    const finish = () => {
      drag.abort();
      clearTimeout(timer);
      begun(null);
      light.remove();
      if (root.hasPointerCapture(first.pointerId)) root.releasePointerCapture(first.pointerId);
      root.classList.remove("is-dragging");
      if (lane && lane.own < 0) lane.room?.(false);
    };
    const cancel = () => {
      finish();
      root.classList.add("is-settling"); // the others go back as the tab does
      for (const row of lanes) {
        part(row, row.own < 0 ? null : row.own);
        if (row.list) row.list.scrollLeft = row.scrolled;
      }
      rules.end();
      land(source.isConnected ? source : undefined);
    };
    begun(cancel);
    window.addEventListener("pointermove", (event) => { if (event.pointerId === first.pointerId) move(event); }, live);
    window.addEventListener("pointerup", (event) => {
      if (event.pointerId !== first.pointerId) return;
      const to = place;
      const others = lanes.flatMap((row) => row.others.map(({ tab }) => ({ tab, was: tab.getBoundingClientRect() }))); // first: the end of the drag ends their way too
      if (!to || ("row" in to && to.row.group.element.contains(source) && to.index === lane?.own)) return cancel();
      finish();
      delete source.dataset.lifted;
      for (const { tab } of others) tab.style.translate = ""; // the layout has them there now
      rules.drop(to);
      rules.end();
      // React has drawn the tab by the next frame, and nothing has been painted since the release.
      settle = () => { settle = null; holder.remove(); };
      const waiting = settle;
      requestAnimationFrame(() => {
        if (settle !== waiting) return;
        land(rules.find());
        if (still()) return;
        for (const { tab, was } of others) { // one that was still on its way goes on from there
          const { left, top } = tab.getBoundingClientRect();
          if (tab.checkVisibility() && (was.left !== left || was.top !== top)) tab.animate({ translate: [`${was.left - left}px ${was.top - top}px`, "0 0"] }, MOVE);
        }
      });
    }, live);
    for (const type of ["pointercancel", "contextmenu"]) window.addEventListener(type, cancel, { capture: true, ...live });
    put(from.left, from.top, width, false);
    enter(lanes.find(({ own }) => own >= 0) ?? null); // so the row closes up also when the first move leaves it
    move(first);
  }
}
