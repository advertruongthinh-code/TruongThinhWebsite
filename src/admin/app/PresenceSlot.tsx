import { useEffect, useId, useLayoutEffect, useRef, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import { Icon } from "../ui/Icon.tsx";
import { notice } from "./presence.ts";
import { useApp, useEditing } from "./store.ts";

// The place of the top bar that tells of other editors and of a newer version (cms-presence R3). It always keeps its width; the popover
// lies over the page.
export function PresenceSlot() {
  const { text, spoken, lines } = notice(useApp());
  const slot = useRef<HTMLDivElement>(null);
  const body = <><Icon name="triangle-alert" /><span className="presence__text">{text}</span></>;
  return (
    <div className="topbar__presence" id="presence" ref={slot} tabIndex={-1}>
      <span className="presence__spoken" role="status">{spoken}</span>
      {lines.length > 0 ? <Others slot={slot} text={text} lines={lines}>{body}</Others> : text && <span className="presence" data-tip={text}>{body}</span>}
    </div>
  );
}

function Others({ slot, text, lines, children }: { slot: RefObject<HTMLDivElement | null>; text: string; lines: string[]; children: ReactNode }) {
  const id = useId();
  const list = useRef<HTMLUListElement>(null);
  const close = () => list.current?.hidePopover();
  useEffect(() => {
    window.addEventListener("blur", close); // a press inside the preview iframe only reaches this window as a blur
    return () => window.removeEventListener("blur", close);
  }, []);
  // The others left while the button had the focus: the slot keeps it. This runs before the button is taken out of the page.
  useLayoutEffect(() => () => { if (slot.current?.contains(document.activeElement)) slot.current.focus(); }, []);
  const keys = (event: KeyboardEvent) => {
    if (event.key !== "Escape" || !list.current?.matches(":popover-open")) return;
    event.preventDefault(); // the topmost floating thing closes first (cms-keymap R1)
    event.stopPropagation();
    close();
  };
  return (
    <>
      <button type="button" className="presence" popoverTarget={id} aria-label={text} data-tip={text} onKeyDown={keys}>{children}</button>
      <ul className="ui-menu presence__list" id={id} ref={list} popover="auto" aria-label="Người khác đang sửa và bản lưu mới hơn" onKeyDown={keys}
        onBeforeToggle={({ currentTarget }) => { currentTarget.style.right = `${innerWidth - slot.current!.getBoundingClientRect().right}px`; }}>
        {lines.map((line) => <li key={line}>{line}</li>)}
      </ul>
    </>
  );
}

/** The mark on the row of an open record. It reads the store by itself, so an answer never draws the list again. */
export function EditingMark({ at }: { at: string }) {
  const text = useEditing(at);
  return text && <span className="row__mark" role="img" aria-label={text} data-tip={text}><Icon name="triangle-alert" /></span>;
}
