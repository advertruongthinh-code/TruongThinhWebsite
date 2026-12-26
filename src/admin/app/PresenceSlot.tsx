import { useEffect, useId, useRef } from "react";
import { Icon } from "../ui/Icon.tsx";
import { notice } from "./presence.ts";
import { useApp, useEditing } from "./store.ts";

// The place of the top bar that tells of other editors and of a newer version (cms-presence R3). It always keeps its width; the popover
// lies over the page.
export function PresenceSlot() {
  const { text, spoken, lines } = notice(useApp());
  const id = useId();
  const slot = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const close = () => list.current?.hidePopover();

  // A press inside the preview iframe only reaches this window as a blur.
  useEffect(() => {
    window.addEventListener("blur", close);
    return () => window.removeEventListener("blur", close);
  }, []);

  const body = <><Icon name="triangle-alert" /><span className="presence__text">{text}</span></>;
  return (
    <div className="topbar__presence" id="presence" ref={slot}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !list.current?.matches(":popover-open")) return;
        event.preventDefault(); // the topmost floating thing closes first (cms-keymap R1)
        event.stopPropagation();
        close();
      }}>
      <span className="presence__spoken" role="status">{spoken}</span>
      {lines.length > 0 ? <>
        <button type="button" className="presence" popoverTarget={id} aria-label={text} data-tip={text}>{body}</button>
        <ul className="ui-menu presence__list" id={id} ref={list} popover="auto" aria-label="Người khác đang sửa và bản lưu mới hơn"
          onBeforeToggle={({ currentTarget }) => { currentTarget.style.right = `${innerWidth - slot.current!.getBoundingClientRect().right}px`; }}>
          {lines.map((line) => <li key={line}>{line}</li>)}
        </ul>
      </> : text && <span className="presence" data-tip={text}>{body}</span>}
    </div>
  );
}

/** The mark on the row of an open record. It reads the store by itself, so an answer never draws the list again. */
export function EditingMark({ at }: { at: string }) {
  const text = useEditing(at);
  return text && <span className="row__mark" role="img" aria-label={text} data-tip={text}><Icon name="triangle-alert" /></span>;
}
