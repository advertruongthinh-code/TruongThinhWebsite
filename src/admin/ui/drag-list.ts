// Dragging a row of a list by its handle (cms-ui-system R7), with the motion of a dragged tab: the row follows the pointer and the others
// make room. The list gets its new order once the row lies in its place, so what is on screen does not jump, whatever its keys are.
import type { PointerEvent } from "react";
import { flushSync } from "react-dom";
import { slotAt } from "../dock/rules.ts";
import { clamp, MOVE, paceAt, still } from "./motion.ts";

let settle: (() => void) | null = null; // ends the way of the row dragged last, at once

/** Follows the pointer from `down` on the handle of `row`, one of the `rows` under each other that may change places. `drop` gets its new
    place, counted from 0. */
export function dragRow(down: PointerEvent, row: HTMLElement, rows: HTMLElement[], drop: (to: number) => void) {
  if (down.button) return;
  settle?.();
  const { pointerId, clientY } = down;
  const own = rows.indexOf(row);
  const boxes = rows.map((one) => one.getBoundingClientRect());
  const { top, height } = boxes[own];
  const gap = rows.length > 1 ? boxes[1].top - boxes[0].bottom : 0;
  const others = rows.toSpliced(own, 1);
  const sizes = boxes.toSpliced(own, 1).map((box) => box.height);
  const startOf = (slot: number) => sizes.slice(0, slot).reduce((sum, size) => sum + size + gap, boxes[0].top - top); // from where the row lies
  const list = listOf(row);
  const scrolled = list.scrollTop;
  const live = new AbortController();
  const { signal } = live;
  let [y, to, was] = [clientY, own, performance.now()];

  const part = (slot: number) => others.forEach((one, at) => {
    const way = (at >= slot ? height + gap : 0) - (at >= own ? height + gap : 0);
    one.style.translate = way ? `0 ${way}px` : "";
  });
  const move = () => {
    const way = clamp(y - clientY + list.scrollTop - scrolled, startOf(0), startOf(others.length));
    row.style.translate = `0 ${way}px`;
    const slot = slotAt(way - startOf(0), sizes, gap);
    if (slot !== to) part(to = slot);
  };
  const pull = (time: number) => {
    if (signal.aborted) return;
    const { top: low, bottom: high } = list.getBoundingClientRect();
    const pace = paceAt(y, low, high);
    if (pace) {
      list.scrollTop += Math.sign(pace) * Math.ceil((Math.abs(pace) * clamp(time - was, 0, 50)) / 1000); // a browser scrolls by whole px
      move();
    }
    was = time;
    requestAnimationFrame(pull);
  };
  const end = (slot: number) => {
    live.abort();
    part(slot);
    const goal = `0 ${startOf(slot)}px`;
    const glide = row.animate({ translate: [row.style.translate || "0 0", goal] }, { ...MOVE, duration: still() ? 0 : MOVE.duration });
    row.style.translate = goal;
    const gone = new AbortController();
    const done = () => {
      if (settle !== done) return;
      settle = null;
      gone.abort();
      glide.cancel();
      row.parentElement?.classList.remove("is-sorting"); // first: the others are there already
      delete row.dataset.lifted;
      for (const one of rows) one.style.translate = "";
      if (slot !== own) flushSync(() => drop(slot));
    };
    settle = done;
    for (const type of ["pointerdown", "keydown"]) window.addEventListener(type, done, { capture: true, signal: gone.signal }); // the next act finds the new order
    glide.finished.then(done, () => {});
  };

  down.currentTarget.setPointerCapture(pointerId); // also over a page, and outside the window
  row.dataset.lifted = "";
  row.parentElement!.classList.add("is-sorting");
  const on = (type: string, run: (event: Event) => void) => window.addEventListener(type, run, { capture: true, signal });
  on("pointermove", (event) => {
    if ((event as globalThis.PointerEvent).pointerId !== pointerId) return;
    y = (event as globalThis.PointerEvent).clientY;
    move();
  });
  on("pointerup", (event) => { if ((event as globalThis.PointerEvent).pointerId === pointerId) end(to); });
  for (const type of ["pointercancel", "contextmenu", "blur"]) on(type, ({ target }) => { if (type !== "blur" || target === window) end(own); }); // a field that loses the focus tells it too
  on("keydown", (event) => {
    if ((event as KeyboardEvent).key !== "Escape") return;
    event.stopPropagation(); // it takes nothing else back
    end(own);
  });
  requestAnimationFrame(pull);
}

const listOf = (node: HTMLElement): Element => {
  for (let at = node.parentElement; at; at = at.parentElement) if (at.scrollHeight > at.clientHeight && getComputedStyle(at).overflowY !== "visible") return at;
  return document.scrollingElement!;
};
