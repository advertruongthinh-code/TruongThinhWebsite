import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { Icon } from "./Icon.tsx";
import { place } from "./place.ts";

const DELAY = 500; // R8
const GRACE = 120; // the pointer may cross the gap onto the tooltip (WCAG 1.4.13)
type Tip = { anchor: HTMLElement; text: string; keys?: string };

// The one tooltip of the page: it shows `data-tip` (and `data-tip-keys`) of whatever element the pointer rests on or the keyboard focuses,
// so React parts and the plain JavaScript dock use the same one. It never names an element: the element does that itself (aria-label).
export function Tooltips() {
  const [tip, setTip] = useState<Tip | null>(null);
  const node = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (!tip) return;
    node.current!.showPopover();
    place(node.current!, tip.anchor.getBoundingClientRect(), "centre", 6);
    return () => node.current?.hidePopover();
  }, [tip]);

  useEffect(() => {
    let over: HTMLElement | null = null; // the anchor under the pointer: leaving it is what lets it show its tooltip again
    let shown = false;
    let timer: ReturnType<typeof setTimeout>;
    const gone = new AbortController();
    const listen = <K extends keyof DocumentEventMap>(type: K, run: (event: DocumentEventMap[K]) => void) =>
      document.addEventListener(type, run, { capture: true, signal: gone.signal });
    const anchorOf = (event: Event) => (event.target instanceof Element ? event.target.closest<HTMLElement>("[data-tip]") : null);
    const hide = () => {
      clearTimeout(timer);
      shown = false;
      setTip(null);
    };
    const show = (anchor: HTMLElement, delay = shown ? 0 : DELAY) => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        const { tip: text = "", tipKeys: keys } = anchor.dataset;
        // Text the element already shows needs no tooltip, unless there is a shortcut to tell.
        if (!anchor.checkVisibility() || (!keys && anchor.innerText.trim() === text)) return hide();
        shown = true;
        setTip({ anchor, text, keys });
      }, delay);
    };
    const leave = () => {
      over = null;
      clearTimeout(timer);
      timer = setTimeout(hide, GRACE);
    };
    listen("pointerover", (event) => {
      if (event.pointerType === "touch") return;
      if (node.current!.contains(event.target as Node)) return clearTimeout(timer);
      const anchor = anchorOf(event);
      if (anchor === over) return;
      if (!anchor) return leave();
      over = anchor;
      show(anchor);
    });
    listen("pointerout", (event) => { if (!event.relatedTarget) leave(); }); // into the preview iframe or out of the window
    listen("focusin", (event) => {
      const anchor = anchorOf(event);
      if (anchor?.matches(":focus-visible")) show(anchor);
    });
    listen("focusout", hide);
    listen("pointerdown", hide);
    listen("scroll", hide);
    // A help button has nothing else to do, so a press or Enter answers at once.
    listen("click", (event) => {
      const anchor = anchorOf(event);
      if (anchor?.matches(".ui-help")) show(anchor, 0);
    });
    listen("keydown", (event) => {
      if (event.key !== "Escape" || !shown) return;
      event.preventDefault(); // the topmost floating thing closes first (cms-keymap R1): not also the menu or dialog below
      event.stopPropagation();
      hide();
    });
    return () => {
      gone.abort();
      clearTimeout(timer);
    };
  }, []);

  return (
    <div ref={node} className="ui-tip" popover="manual" role="tooltip">
      {tip?.text}{tip?.keys && <kbd>{tip.keys}</kbd>}
    </div>
  );
}

// The only form help text takes (R8): an icon beside the thing it explains. `about` names that thing for screen readers.
export function Help({ about, children }: { about: string; children: string }) {
  const id = useId();
  return (
    <>
      <button type="button" className="ui-help" aria-label={`Giải thích: ${about}`} aria-describedby={id} data-tip={children}><Icon name="info" /></button>
      <span id={id} hidden>{children}</span>
    </>
  );
}
