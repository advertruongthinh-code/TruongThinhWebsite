// Drag to hide and keys on a sash (cms-layout R15), on Dockview's own sashes: at the press the smallest sizes are taken away, Dockview moves the sash, and this file only reads sizes. The way back and the keys replay pointer
// events into the same drag, so run editor.e2e.mjs again after every Dockview upgrade.
import type { DockviewApi, DockviewGroupPanel } from "dockview";
import { fade, isHiding } from "./rules.ts";

type Groups = DockviewGroupPanel[];
type Point = [x: number, y: number];
/** What the dock decides; `wide` is true for a sash that changes widths. */
export interface SashRules {
  min: (group: DockviewGroupPanel, wide: boolean) => number;
  max: (groups: Groups, wide: boolean) => number;
  canHide: (groups: Groups) => boolean;
  name: (groups: Groups) => string;
  /** True: the caller moves this sash itself, as it does for the left edge (R5). */
  takes: (before: Groups, after: Groups, down: PointerEvent) => boolean;
  start: () => void;
  /** The area goes; `into` is what lies on the other side of the sash. No pointer: hidden with the keyboard. */
  hide: (groups: Groups, into: Groups, pointer: PointerEvent | null) => void;
  settled: () => void;
}
interface Area { view: HTMLElement; groups: Groups; min: number; canHide: boolean; hiding: boolean }

const STEP = 16;
const BACK_MS = 180;
const PILL_GAP = 14;
const replayed = new WeakSet<Event>(); // events of a settling drag, for Dockview only
const send = (target: EventTarget, type: string, [clientX, clientY]: Point) => {
  const event = new PointerEvent(type, { bubbles: true, clientX, clientY });
  replayed.add(event);
  target.dispatchEvent(event);
};
const viewsOf = (split: Element) => [...split.querySelector(":scope > .dv-view-container")!.children] as HTMLElement[];
const isWide = (split: Element) => split.classList.contains("dv-horizontal");
const splitOf = (sash: Element) => sash.parentElement!.parentElement!;
const middle = (sash: HTMLElement): Point => {
  const box = sash.getBoundingClientRect();
  return [box.x + box.width / 2, box.y + box.height / 2];
};
const layer = (className: string, text = "") => {
  const node = document.createElement("div");
  node.className = className;
  node.textContent = text;
  node.ariaHidden = "true";
  return node;
};

export function dragToHide(box: HTMLElement, dock: DockviewApi, rules: SashRules, signal: AbortSignal) {
  const red = layer("dock-red");
  const pill = layer("dock-pill", "Ẩn");
  box.closest(".dock-outer")!.append(red, pill); // not in the workspace: its layer is moved with a transform, which would shift them (position: fixed)
  const idle = () => false;
  let stop = idle; // ends the drag under way, at once; true: it had let go and was on its way back, so its new size is a change of the user

  const groupsIn = (view: Element) => dock.groups.filter((group) => view.contains(group.element));
  const sizeOf = (view: HTMLElement, wide: boolean) => (wide ? view.offsetWidth : view.offsetHeight);
  function minOf(view: Element, wide: boolean): number {
    const split = view.querySelector(":scope > .dv-branch-node > .dv-split-view-container");
    const [group] = groupsIn(view);
    if (!split) return group?.api.isVisible ? rules.min(group, wide) : 0;
    const mins = viewsOf(split).map((child) => minOf(child, wide));
    return isWide(split) === wide ? mins.reduce((sum, min) => sum + min, 0) : Math.max(...mins);
  }
  const limit = (group: DockviewGroupPanel, wide: boolean, low: number, high: number) =>
    group.api.setConstraints(wide ? { minimumWidth: low, maximumWidth: high } : { minimumHeight: low, maximumHeight: high });

  /** The two areas beside a sash of this dock, or null for a sash of the dock inside it. */
  function read(sash: Element) {
    const split = splitOf(sash);
    const wide = isWide(split);
    const views = viewsOf(split);
    const at = [...sash.parentElement!.children].indexOf(sash);
    const areas = [views[at], views[at + 1]].map((view): Area => {
      const groups = view ? groupsIn(view) : [];
      return { view, groups, min: groups.length ? minOf(view, wide) : 0, canHide: rules.canHide(groups), hiding: false };
    });
    if (areas.some(({ groups }) => !groups.length)) return null;
    return { wide, areas, others: views.filter((_, index) => index !== at && index !== at + 1).flatMap(groupsIn) };
  }

  /** Roles, names and values of the sashes (R4, cms-ui-system R10); a sash beside a hidden area is no stop. */
  function sync() {
    for (const sash of box.querySelectorAll<HTMLElement>(".dv-sash")) {
      const found = read(sash);
      if (!found) continue;
      const { wide, areas } = found;
      const [before, after] = areas;
      const shown = areas.every(({ groups }) => groups.some((group) => group.api.isVisible));
      sash.style.display = shown ? "" : "none";
      if (!shown) continue;
      sash.tabIndex = 0;
      sash.role = "separator";
      sash.ariaOrientation = wide ? "vertical" : "horizontal";
      sash.ariaLabel = `Đổi cỡ ${rules.name(before.groups)} và ${rules.name(after.groups)}`;
      const [area, other] = after.canHide && !before.canHide ? [after, before] : [before, after];
      const now = sizeOf(area.view, wide);
      sash.ariaValueNow = String(now);
      sash.ariaValueMin = String(area.min);
      sash.ariaValueMax = String(Math.min(rules.max(area.groups, wide), now + sizeOf(other.view, wide) - other.min));
    }
  }

  function press(down: PointerEvent) {
    const sash = down.target as HTMLElement;
    if (!sash.classList?.contains("dv-sash")) return;
    if (down.button !== 0) return down.stopImmediatePropagation(); // Dockview takes any button
    const found = read(sash);
    if (!found) return;
    const { wide, areas, others } = found;
    if (rules.takes(areas[0].groups, areas[1].groups, down)) return down.stopImmediatePropagation();
    const [x, y] = middle(sash);
    const grip = wide ? down.clientX - x : down.clientY - y;
    const along = (delta: number): Point => (wide ? [down.clientX + delta, down.clientY] : [down.clientX, down.clientY + delta]);
    const isShort = (area: Area) => sizeOf(area.view, wide) < area.min;
    const drag = new AbortController();
    const live = AbortSignal.any([signal, drag.signal]);
    let settling = false;
    let rest = 0; // where the sash goes when something else ends the drag: back to the start, or to the end of its way back
    rules.start();
    for (const group of others) if (group.api.isVisible) limit(group, wide, wide ? group.api.width : group.api.height, wide ? group.api.width : group.api.height);
    for (const area of areas) for (const group of area.groups) limit(group, wide, area.canHide ? 0 : rules.min(group, wide), rules.max(area.groups, wide));
    sash.classList.add("is-dragged");
    if (down.pointerId) sash.setPointerCapture(down.pointerId); // the resize cursor stays when the pointer runs ahead of the sash; the keys have no pointer
    /** Can the sash still take room from `from` for `to`? */
    const gives = (from: Area, to: Area) => sizeOf(from.view, wide) > (from.canHide ? 0 : from.min) && sizeOf(to.view, wide) < rules.max(to.groups, wide);

    const paint = (event?: PointerEvent) => {
      for (const area of areas) {
        const { view, groups, min } = area;
        const size = sizeOf(view, wide);
        const short = size < min;
        area.hiding = !settling && area.canHide && isHiding(size, min);
        view.classList.toggle("is-short", short);
        view.classList.toggle("is-before", area === areas[0]);
        view.classList.toggle("is-wide", wide);
        view.style.setProperty("--least", `${min}px`);
        view.style.setProperty("--fade", String(fade(size, min)));
        const edge = view.getBoundingClientRect();
        // A panel lies in a layer above the grid, which nothing clips to its area.
        for (const panel of groups.flatMap((group) => group.panels)) {
          const cover = panel.view.content.element.closest<HTMLElement>(".dv-render-overlay");
          if (!cover) continue;
          const inside = panel.group.element.querySelector(".dv-content-container")!.getBoundingClientRect();
          cover.classList.toggle("is-short", short);
          cover.style.setProperty("--fade", String(fade(size, min)));
          cover.style.setProperty("--cut", `inset(${[edge.top - inside.top, inside.right - edge.right, inside.bottom - edge.bottom, edge.left - inside.left].map((gap) => `${Math.max(0, gap)}px`).join(" ")})`);
        }
      }
      const [before, after] = areas;
      const [back, on] = [gives(before, after), gives(after, before)];
      sash.style.cursor = settling || back === on ? "" : wide ? (back ? "w-resize" : "e-resize") : back ? "n-resize" : "s-resize";
      const hiding = areas.find((area) => area.hiding);
      for (const node of [red, pill, sash]) node.classList.toggle("is-hiding", hiding !== undefined);
      if (!hiding) return;
      const { left, top, right, bottom, width, height } = hiding.view.getBoundingClientRect();
      Object.assign(red.style, { left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px` });
      // The word lies in the area, beside the sash, and moves with both.
      const [w, h] = [pill.offsetWidth, pill.offsetHeight];
      const x = !wide ? (left + right - w) / 2 : hiding === before ? right - w - PILL_GAP : left + PILL_GAP;
      const y = wide ? (event ?? down).clientY - h / 2 : (top + bottom - h) / 2;
      const inside = (at: number, room: number) => `${Math.max(8, Math.min(at, room - 8))}px`;
      Object.assign(pill.style, { left: inside(x, innerWidth - w), top: inside(y, innerHeight - h) });
    };

    // Dockview's drag and ours end together, with the sash at `delta`. Until the caller goes on, the dock is as if it had been put there.
    const finish = (delta: number) => {
      drag.abort();
      stop = idle;
      settling = true;
      send(document, "pointermove", along(delta));
      send(document, "pointerup", along(delta));
      for (const group of [...others, ...areas.flatMap((area) => area.groups)]) limit(group, wide, rules.min(group, wide), Infinity);
      sash.classList.remove("is-dragged");
      paint();
      rules.settled(); // the other edges are fixed again before they could take room that hiding an area leaves
    };
    const release = (event: PointerEvent) => {
      if (replayed.has(event)) return;
      event.stopImmediatePropagation(); // for Dockview the drag goes on until the sash has settled
      if (settling) return;
      const hiding = areas.find((area) => area.hiding);
      const short = areas.find(isShort);
      if (hiding) { // back to the size before the drag first: that is the size it opens at again
        finish(0);
        rules.hide(hiding.groups, areas.find((area) => area !== hiding)!.groups, event);
        return rules.settled();
      }
      if (!short) return finish(wide ? event.clientX - down.clientX : event.clientY - down.clientY);
      settling = true;
      // The sash stops at the dock's side while the pointer goes on, so the way back starts where the sash is.
      const now = middle(sash);
      const from = (wide ? now[0] - down.clientX : now[1] - down.clientY) + grip;
      const missing = (short.min - sizeOf(short.view, wide)) * (short === areas[0] ? 1 : -1);
      rest = from + missing;
      const began = performance.now();
      const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
      const step = () => {
        if (live.aborted) return;
        const part = still ? 1 : Math.min(1, (performance.now() - began) / BACK_MS);
        if (part === 1) return finish(rest);
        send(document, "pointermove", along(from + missing * (1 - (1 - part) ** 3)));
        requestAnimationFrame(step);
      };
      step();
    };
    stop = () => {
      finish(rest);
      return rest !== 0;
    };
    window.addEventListener("pointermove", (event) => { if (settling && !replayed.has(event)) event.stopImmediatePropagation(); }, { capture: true, signal: live });
    window.addEventListener("pointermove", paint, { signal: live }); // after `document`, where Dockview moves the sash
    window.addEventListener("pointerup", release, { capture: true, signal: live });
    // Dockview takes both for a release; here the sash goes back and nothing hides.
    for (const type of ["pointercancel", "contextmenu"]) window.addEventListener(type, () => stop(), { capture: true, signal: live });
  }

  // Arrows resize down to the smallest size; Shift+arrow hides the area on that side at once (R15).
  function key(event: KeyboardEvent) {
    const sash = event.target as HTMLElement;
    const found = sash.classList.contains("dv-sash") ? read(sash) : null;
    if (!found) return;
    const { wide, areas: [before, after] } = found;
    const way = { [wide ? "ArrowLeft" : "ArrowUp"]: -1, [wide ? "ArrowRight" : "ArrowDown"]: 1 }[event.key];
    if (!way) return;
    event.preventDefault();
    event.stopPropagation();
    const [toward, other] = way < 0 ? [before, after] : [after, before];
    if (event.shiftKey) {
      if (!toward.canHide) return;
      rules.start();
      rules.hide(toward.groups, other.groups, null);
      return rules.settled();
    }
    const room = Math.min(STEP, Math.max(0, sizeOf(toward.view, wide) - toward.min));
    const [x, y] = middle(sash);
    const to: Point = wide ? [x + way * room, y] : [x, y + way * room];
    const fire = (target: EventTarget, type: string, [clientX, clientY]: Point) => target.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX, clientY }));
    fire(sash, "pointerdown", [x, y]);
    fire(document, "pointermove", to);
    fire(document, "pointerup", to);
  }

  box.addEventListener("pointerdown", press, { capture: true, signal });
  box.addEventListener("keydown", key, { signal });
  return { sync, stop: () => stop() };
}

/** Follows a drag from `down`: `move` gets the way since then once it is a drag, `end` runs at the release of one. Returns what ends it early. */
export function followPointer(down: PointerEvent, box: HTMLElement, move: (x: number) => void, end: () => void) {
  const gone = new AbortController();
  let moved = false;
  window.addEventListener("pointermove", (event) => {
    const x = event.clientX - down.clientX;
    if (!moved && down.pointerId) { // a key replays a drag without a pointer, and its steps may be short
      if (Math.abs(x) < 4) return;
      box.setPointerCapture(down.pointerId); // not at the press: the button under the pointer would get no click
    }
    moved = true;
    move(x);
  }, { signal: gone.signal });
  window.addEventListener("pointerup", () => {
    gone.abort();
    if (moved) end();
  }, { signal: gone.signal });
  return gone;
}
