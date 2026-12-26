import { useEffect, useLayoutEffect, useRef, useState, type FocusEvent, type PointerEvent } from "react";
import { DOCK_KEYS } from "../app/keymap.ts";
import { place } from "../ui/place.ts";
import type { Edge } from "./panels.ts";

/** What a panel puts on the card of its strip icon: its first rows, or what it says when it shows none. */
export interface Peek { rows: { text: string; current?: boolean; run: () => void }[]; empty: string }
/** By panel id: the hook that reads the panel's own data. A panel without one keeps its tooltip. */
export type Peeks = Record<string, () => Peek>;

const DELAY = 500; // as the tooltip it stands in for (cms-ui-system R8)
const REST = 200; // with a card open: the pointer may cross other icons on its way, and nothing opens or closes under it
const MOST = 8;

// Which icon of a strip has its card open (cms-layout R5). It opens after a rest on the icon and never while a menu is open.
export function usePeekCard(folded: boolean) {
  const [card, setCard] = useState<string | null>(null); // the panel
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const stay = () => clearTimeout(timer.current);
  const show = (next: typeof card) => {
    peekCard.close(); // while it is still in the page: the browser gives back a focus that was inside
    stay();
    setCard(next);
  };
  const close = () => show(null);
  const closed = (id: string) => setCard((now) => (now === id ? null : now)); // not the card that opened in its place
  const turn = (next: typeof card, wait: number) => {
    stay();
    if (next && next === card) return;
    timer.current = setTimeout(() => show(document.querySelector(".ui-menu:popover-open:not(.dock-peek)") ? null : next), wait);
  };
  useEffect(() => close, [folded]);

  const leave = () => turn(null, REST);
  const blur = ({ relatedTarget }: FocusEvent) => { if (!relatedTarget?.closest(".dock-peek")) leave(); };
  return {
    card,
    closed,
    onCard: { onPointerEnter: stay, onPointerLeave: leave, onBlur: blur },
    onIcon: (id: string) => ({
      onPointerEnter: ({ pointerType, buttons }: PointerEvent<HTMLElement>) => { if (pointerType !== "touch" && !buttons) turn(id, card ? REST : DELAY); },
      onPointerLeave: leave,
      onPointerDown: close,
      // The keyboard came here by itself: not a focus that an edge gives back as it folds, nor the one of a closed card, menu or dialog.
      onFocus: ({ currentTarget: icon, relatedTarget: from }: FocusEvent<HTMLElement>) => {
        if (from && !from.closest("[inert], .ui-menu, dialog") && icon.matches(":focus-visible")) turn(id, card ? REST : DELAY);
      },
      onBlur: blur,
    }),
  };
}

/** For the key table: Esc closes the card before anything under it (cms-keymap R1). */
export const peekCard = {
  isOpen: () => document.querySelector(".dock-peek") !== null,
  close: () => document.querySelector<HTMLElement>(".dock-peek")?.hidePopover(),
};

// The card itself, right after its icons in the page, so Tab goes from the icon into it. Mounted means open. The browser's popover closes it
// on a press outside, opens one at a time and gives the focus back.
export function EdgePeek({ id, edge, panel, title, usePeek, onClose, ...events }: { id: string; edge: Edge; panel: string; title: string; usePeek: () => Peek; onClose: (panel: string) => void } & ReturnType<typeof usePeekCard>["onCard"]) {
  const node = useRef<HTMLDivElement>(null);
  const { rows, empty } = usePeek();
  useLayoutEffect(() => node.current!.showPopover(), []);
  useLayoutEffect(() => {
    const box = node.current!.closest(".dock-strip")!;
    const at = box.querySelector(`[data-tab-panel-id="${panel}"]`)!.getBoundingClientRect(); // looked up each time: a layout change draws the icon anew
    const strip = box.getBoundingClientRect();
    if (edge === "bottom") place(node.current!, { left: at.left, right: at.right, top: strip.top, bottom: strip.bottom }, "below");
    else place(node.current!, { left: strip.left, right: strip.right, top: at.top, bottom: at.bottom }, "beside");
  });
  useEffect(() => {
    const gone = new AbortController();
    // A press inside the preview iframe only reaches this window as a blur (cms-layout R10).
    for (const type of ["blur", "resize"]) window.addEventListener(type, () => node.current!.hidePopover(), { signal: gone.signal });
    return () => {
      gone.abort();
      onClose(panel); // a layout change took the icon away from under the pointer: no pointerleave comes
    };
  }, []);

  return (
    <div ref={node} id={id} className="ui-menu dock-peek" popover="auto" role="group" aria-label={title} tabIndex={-1} onToggle={({ newState }) => newState === "closed" && onClose(panel)} {...events}>
      <header><h2>{title}</h2><kbd>{DOCK_KEYS[edge]}</kbd></header>
      {rows.length === 0 && <p>{empty}</p>}
      <ul>
        {rows.slice(0, MOST).map(({ text, current, run }, index) => (
          <li key={index}>
            <button type="button" title={text} aria-current={current || undefined} onClick={() => {
              node.current!.hidePopover(); // first, so that `run` finds the focus back in place and may move it
              run();
            }}>{text}</button>
          </li>
        ))}
      </ul>
    </div>
  );
}
