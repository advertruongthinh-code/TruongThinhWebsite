import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import { ariaKeys, Button, type ButtonProps } from "./Button.tsx";
import { Icon } from "./Icon.tsx";
import { place, pointBox, windowOf } from "./place.ts";

const PRESS = new Set(["Enter", " "]);
const HOVER = 200; // rest on an item this long before a submenu opens or closes: the pointer may cut a corner on its way into one

// One row. `keys` is the letter ("L") or shortcut ("Ctrl+W") on its right, which runs it while the menu is open. null is a separator.
// `checked` marks the choice of now among a few. Entries with a `swatch`, a colour, are a row of dots.
// An entry that does not apply is left out of the list, never greyed (cms-layout R10); the caller opens no menu without entries.
export type MenuEntry = { label: string; keys?: string; checked?: boolean; swatch?: string } & ({ run: () => void } | { items: MenuEntry[] }) | null;
type Point = { x: number; y: number };
/** What a submenu asks of its parent. */
type Parent = { stay: () => void; back: () => void; closeAll: () => void; enter: boolean };

function pressed(keys: string, event: KeyboardEvent) {
  const parts = keys.split("+");
  const key = parts.pop()!;
  // Letters go by the place of the key: a Vietnamese input method changes `key` (cms-keymap R1).
  return (/^[A-Z]$/.test(key) ? event.code === `Key${key}` : event.key === key)
    && parts.includes("Ctrl") === (event.ctrlKey || event.metaKey) && parts.includes("Alt") === event.altKey && parts.includes("Shift") === event.shiftKey;
}

// Mounted means open. The browser's popover closes it on Esc or a press outside and gives the focus back to where it was; every way
// out ends in `onClose`, which takes it off the page.
export function Menu({ label, items, at, onClose, parent }: { label: string; items: MenuEntry[]; at: HTMLElement | Point; onClose: () => void; parent?: Parent }) {
  const node = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [sub, setSub] = useState<{ index: number; row: HTMLElement; enter: boolean } | null>(null);
  const opened = useRef(0); // the key of the open submenu: opening it again, now to enter it, mounts it again and moves the focus
  const rows = () => [...node.current!.querySelectorAll<HTMLElement>(":scope > button")];
  const closeAll = parent?.closeAll ?? (() => node.current?.hidePopover());

  useLayoutEffect(() => {
    const menu = node.current!;
    const byKeyboard = menu.ownerDocument.activeElement?.matches(":focus-visible");
    if (!menu.matches(":popover-open")) menu.showPopover();
    const anchored = "ownerDocument" in at; // not instanceof: each window has an HTMLElement of its own
    place(menu, anchored ? at.getBoundingClientRect() : pointBox(at.x, at.y), parent ? "beside" : "below", anchored ? 4 : 0);
    if (parent ? parent.enter : byKeyboard) rows()[0].focus();
    else if (!parent) menu.focus();
  }, [at]); // the browser says late that a menu has closed: one asked for before that takes over this node

  useEffect(() => {
    if (parent) return;
    const gone = new AbortController();
    // A press inside the preview iframe only reaches this window as a blur (cms-layout R10).
    for (const type of ["blur", "resize"]) windowOf(node.current!).addEventListener(type, closeAll, { signal: gone.signal });
    return () => gone.abort();
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);

  const openSub = (index: number, enter: boolean) => {
    clearTimeout(timer.current);
    opened.current += 1;
    setSub({ index, row: rows()[items.slice(0, index).filter(Boolean).length], enter });
  };
  const choose = (index: number, byKeyboard: boolean) => {
    const entry = items[index]!;
    if ("items" in entry) return openSub(index, byKeyboard);
    closeAll(); // first, so that `run` finds the focus back in place and may move it
    entry.run();
  };
  const hover = (index: number, row: HTMLElement) => {
    const text = row.querySelector(".ui-menu__label");
    row.title = text && text.scrollWidth > text.clientWidth ? items[index]!.label : ""; // only a label that is cut (R3)
    clearTimeout(timer.current);
    timer.current = setTimeout(() => ("items" in items[index]! ? sub?.index !== index && openSub(index, false) : setSub(null)), HOVER);
  };

  const onKeyDown = (event: KeyboardEvent) => {
    const all = rows();
    const now = all.indexOf(node.current!.ownerDocument.activeElement as HTMLElement);
    const entry = items.filter(Boolean)[now];
    const back = sub ? () => setSub(null) : parent?.back; // a submenu opened by hover closes before the menu that has the focus
    const step = (index: number) => all[(index + all.length) % all.length].focus();
    const dots = Boolean(entry?.swatch);
    const keys: Record<string, (() => void) | false | null | undefined> = {
      ArrowDown: () => step(now + 1),
      ArrowUp: () => step(now < 0 ? -1 : now - 1),
      Home: () => step(0),
      End: () => step(-1),
      ArrowRight: dots ? () => step(now + 1) : entry && "items" in entry && (() => openSub(items.indexOf(entry), true)),
      ArrowLeft: dots && now > 0 ? () => step(now - 1) : back,
      Escape: back ?? closeAll,
    };
    const shortcut = items.findIndex((item) => item?.keys && pressed(item.keys, event));
    const run = shortcut >= 0 ? () => choose(shortcut, true) : keys[event.key];
    if (event.repeat && (shortcut >= 0 || PRESS.has(event.key))) { // still the press that opened the menu
      event.preventDefault();
      return event.stopPropagation();
    }
    if (event.key === "Tab") closeAll(); // the focus is back at the opener, and Tab goes on from there
    if (!run) return;
    event.preventDefault();
    event.stopPropagation();
    run();
  };

  return (
    <div ref={node} className="ui-menu" data-swatches={items.some((entry) => entry?.swatch) || undefined} popover="auto" role="menu" aria-label={label} tabIndex={-1} onKeyDown={onKeyDown}
      onPointerEnter={parent?.stay} onToggle={(event) => event.target === node.current && event.newState === "closed" && onClose()}>
      {items.map((entry, index) => {
        if (!entry) return <hr key={index} aria-hidden="true" />;
        const more = "items" in entry;
        const open = more && sub?.index === index;
        return [
          <button key={index} type="button" role={entry.checked === undefined ? "menuitem" : "menuitemradio"} aria-checked={entry.checked} tabIndex={-1} aria-label={entry.swatch && entry.label} data-tip={entry.swatch && entry.label} aria-keyshortcuts={ariaKeys(entry.keys)} aria-haspopup={more ? "menu" : undefined} aria-expanded={more ? open : undefined}
            onClick={(event) => choose(index, event.detail === 0)} onPointerEnter={(event) => hover(index, event.currentTarget)}
            // One item at a time is current: the arrows go on from where the pointer is.
            onPointerMove={({ currentTarget }) => currentTarget.matches(":focus") || currentTarget.focus({ preventScroll: true })}>
            {entry.swatch ? <i style={{ background: entry.swatch }} /> : <span className="ui-menu__label">{entry.label}</span>}
            {entry.checked && !entry.swatch && <Icon name="check" />}
            {entry.keys && <span className="ui-menu__keys" aria-hidden="true">{entry.keys}</span>}
            {more && <Icon name="chevron-right" />}
          </button>,
          open && <Menu key={`sub-${opened.current}`} label={entry.label} items={entry.items} at={sub.row} onClose={() => setSub(null)}
            parent={{ enter: sub.enter, closeAll, stay: () => clearTimeout(timer.current), back: () => { sub.row.focus(); setSub(null); } }} />,
        ];
      })}
    </div>
  );
}

// A button and its menu. A press while the menu is open only closes it: the browser has already done so when the click arrives.
export function MenuButton({ items, ...button }: ButtonProps & { items: MenuEntry[] }) {
  const [at, setAt] = useState<HTMLElement | null>(null);
  const wasOpen = useRef(false);
  return (
    <>
      <Button caret {...button} aria-haspopup="menu" aria-expanded={at !== null}
        onPointerDown={() => { wasOpen.current = at !== null; }}
        // detail 0 is the keyboard: no press on the button came before this click.
        onClick={({ currentTarget, detail }) => { if (detail === 0 || !wasOpen.current) setAt(currentTarget); }}
        onKeyDown={(event) => {
          if (event.repeat && PRESS.has(event.key)) event.preventDefault(); // the press that ran an item does not open the menu again
          if (event.key !== "ArrowDown" || button.busy) return;
          event.preventDefault();
          setAt(event.currentTarget);
        }} />
      {at && <Menu label={button.label} items={items} at={at} onClose={() => setAt(null)} />}
    </>
  );
}

// For onContextMenu: opens at the pointer, or at the focused element for the menu key. macOS and Linux send the event while the button is
// still down, and its release would close a menu that opened before it.
export function openAtPointer(event: MouseEvent, open: (at: Point) => void) {
  event.preventDefault();
  const at = { x: event.clientX, y: event.clientY };
  if (event.buttons) addEventListener("pointerup", () => setTimeout(open, 0, at), { once: true });
  else open(at);
}
