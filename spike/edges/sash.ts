// R15 drag-to-hide on Dockview's OWN sash: constraints are relaxed in the capture phase of pointerdown, Dockview moves the
// sash, and we only read sizes. Spring back, keys and the hot zone replay pointer events into the same live drag.
import type { DockviewApi } from "dockview-react";

type Side = { view: HTMLElement; groups: any[]; min: number; before: boolean; hideable: boolean; armed: boolean };
type Options = { min: (groups: any[], wide: boolean) => number; hideable?: (groups: any[]) => boolean; hide: (groups: any[], neighbours: any[], wide: boolean, pointer: PointerEvent) => void; settled?: () => void };

export const root = (api: DockviewApi) => (api.groups[0] as any).element.closest(".dv-shell") as HTMLElement;
const sent = new WeakSet<Event>();
const send = (target: EventTarget, type: string, x: number, y: number) => {
  const event = new PointerEvent(type, { bubbles: true, clientX: x, clientY: y, button: 0 });
  sent.add(event);
  target.dispatchEvent(event);
};

export function dragToHide(api: DockviewApi, { min, hideable = () => true, hide, settled = () => {} }: Options) {
  document.addEventListener("pointerdown", (down) => {
    const sash = down.target as HTMLElement;
    if (!sash.classList?.contains("dv-sash") || sash.closest(".dv-shell") !== root(api)) return;
    const split = sash.parentElement!.parentElement!, wide = split.classList.contains("dv-horizontal");
    const views = [...split.querySelector(":scope > .dv-view-container")!.children] as HTMLElement[];
    const at = [...sash.parentElement!.children].indexOf(sash);
    const size = (view: HTMLElement) => (wide ? view.offsetWidth : view.offsetHeight);
    const inside = (view: HTMLElement) => api.groups.filter((g: any) => view.contains(g.element)) as any[];
    const limit = (groups: any[], low: number, high: number) => groups.forEach((g) => g.api.setConstraints(wide ? { minimumWidth: low, maximumWidth: high } : { minimumHeight: low, maximumHeight: high }));
    const sides: Side[] = [views[at], views[at + 1]].map((view, i) => ({ view, groups: inside(view), min: min(inside(view), wide), before: i === 0, hideable: hideable(inside(view)), armed: false }));
    const others = views.filter((view) => !sides.some((s) => s.view === view));
    others.forEach((view) => limit(inside(view), size(view), size(view)));
    sides.forEach((s) => limit(s.groups, s.hideable ? 0 : s.min, Infinity));

    const paint = () => sides.forEach((s) => {
      const now = size(s.view), under = now < s.min;
      s.armed = s.hideable && now <= s.min * 0.4 + (s.armed ? 20 : 0);
      s.view.classList.toggle("tt-under", under); s.view.classList.toggle("tt-armed", s.armed);
      s.view.classList.toggle("tt-before", s.before); s.view.classList.toggle("tt-wide", wide);
      const fade = String(Math.max(0.1, 1 - 1.1 * (1 - now / s.min))), cut = `${s.min - now}px`;
      s.view.style.setProperty("--min", `${s.min}px`); s.view.style.setProperty("--fade", fade);
      // panels with renderer "always" live outside the view, so they need their own clip
      for (const g of s.groups) for (const p of g.panels) {
        const overlay = p.view.content.element.closest(".dv-render-overlay") as HTMLElement | null;
        if (!overlay) continue;
        overlay.classList.toggle("tt-under-overlay", under);
        overlay.style.setProperty("--fade", fade);
        overlay.style.setProperty("--clip", wide ? (s.before ? `inset(0 0 0 ${cut})` : `inset(0 ${cut} 0 0)`) : s.before ? `inset(${cut} 0 0 0)` : `inset(0 0 ${cut} 0)`);
      }
      sash.classList.toggle("tt-armed-sash", sides.some((x) => x.armed));
    });
    const guard = (event: PointerEvent) => { if (settling && !sent.has(event)) event.stopImmediatePropagation(); };
    let settling = false;
    const finish = (x: number, y: number) => {
      send(document, "pointerup", x, y);
      removeEventListener("pointermove", guard, true); removeEventListener("pointermove", paint);
      sides.forEach((s) => { limit(s.groups, s.min, Infinity); s.armed = false; });
      others.forEach((view) => limit(inside(view), min(inside(view), wide), Infinity));
      paint();
    };
    const up = (event: PointerEvent) => {
      if (sent.has(event)) return;
      event.stopImmediatePropagation(); // Dockview must not end the drag yet
      if (settling) return;
      settling = true;
      removeEventListener("pointerup", up, true); removeEventListener("pointercancel", up, true);
      const armed = sides.find((s) => s.armed), short = sides.find((s) => size(s.view) < s.min);
      const along = (delta: number) => (wide ? [down.clientX + delta, down.clientY] : [down.clientX, down.clientY + delta]) as [number, number];
      if (armed) { // back to the size before the drag first, so reopening restores it
        send(document, "pointermove", down.clientX, down.clientY);
        finish(down.clientX, down.clientY);
        settled(); // pinned edges must not take the room that hiding frees
        hide(armed.groups, sides.find((s) => s !== armed)!.groups, wide, event);
        return settled();
      }
      const from = wide ? event.clientX - down.clientX : event.clientY - down.clientY;
      if (!short) { finish(...along(from)); return settled(); }
      const start = size(short.view), sign = short.before ? 1 : -1, t0 = performance.now();
      // the sash stops at the end of the dock while the pointer goes on, so measure the way back from the real size
      const base = (wide ? sash.getBoundingClientRect().x + sash.offsetWidth / 2 - down.clientX : sash.getBoundingClientRect().y + sash.offsetHeight / 2 - down.clientY) + grip;
      const time = matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 180;
      const step = () => {
        const t = time ? Math.min(1, (performance.now() - t0) / time) : 1, delta = base + sign * (short.min - start) * (1 - (1 - t) ** 3);
        send(document, "pointermove", ...along(delta));
        if (t < 1) return void requestAnimationFrame(step);
        finish(...along(delta)); settled();
      };
      step();
    };
    const box = sash.getBoundingClientRect(), grip = wide ? down.clientX - (box.x + box.width / 2) : down.clientY - (box.y + box.height / 2);
    addEventListener("pointermove", guard, true);
    addEventListener("pointermove", paint); // window bubbles after document, where Dockview resizes
    addEventListener("pointerup", up, true); addEventListener("pointercancel", up, true);
  }, true);
}

/** 12px strip on the dock's edge while that edge is off: click opens, drag opens at the dragged size. */
export function hotZone(host: HTMLElement, side: "left" | "right" | "bottom", open: () => void, sashOf: () => HTMLElement) {
  const zone = document.createElement("div");
  zone.className = `tt-zone tt-zone-${side}`; zone.title = "Kéo để đổi cỡ, bấm để mở";
  host.append(zone);
  zone.addEventListener("pointerdown", (down) => {
    zone.setPointerCapture(down.pointerId);
    const move = (event: PointerEvent) => {
      if (Math.hypot(event.clientX - down.clientX, event.clientY - down.clientY) < 4) return;
      stop();
      zone.releasePointerCapture(down.pointerId);
      open(); // at its last size; the live drag then pulls the sash to the pointer
      const box = sashOf().getBoundingClientRect();
      send(sashOf(), "pointerdown", box.x + box.width / 2, box.y + box.height / 2);
      send(document, "pointermove", event.clientX, event.clientY);
    };
    const click = () => { stop(); open(); };
    const stop = () => { zone.removeEventListener("pointermove", move); zone.removeEventListener("pointerup", click); };
    zone.addEventListener("pointermove", move); zone.addEventListener("pointerup", click);
  });
  return zone;
}
