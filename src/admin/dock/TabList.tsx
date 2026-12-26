import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import type { DockviewGroupPanel, IDockviewPanel } from "dockview";
import { fold } from "../panels/content-records.ts";
import { Button } from "../ui/Button.tsx";
import { Icon } from "../ui/Icon.tsx";
import { place } from "../ui/place.ts";
import { closeTab, goTo, mayClose } from "./controller.ts";
import { panelOf } from "./panels.ts";

const BUTTON = 32; // the overflow button and the gap before it (dockview-theme.css)

// Tabs with a search field (cms-layout R7). `at` is the overflow button it hangs from; without it, it is the quick switch in the middle of
// the window. Mounted means open. The focus stays in the field, and the arrows move the choice.
export function TabList({ label, tabs, at, onClose }: { label: string; tabs: readonly IDockviewPanel[]; at?: HTMLElement; onClose: () => void }) {
  const node = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const id = useId();
  const [query, setQuery] = useState("");
  const [cursor, setCursor] = useState(() => (at ? Math.max(0, tabs.findIndex((tab) => tab.group.activePanel === tab)) : 0));
  const shown = tabs.filter(({ title }) => fold(title!).includes(fold(query.trim())));
  const now = Math.min(cursor, shown.length - 1);
  const close = () => node.current?.hidePopover();

  useLayoutEffect(() => {
    node.current!.showPopover();
    field.current!.focus();
    if (!at) return;
    const { right, top, bottom } = at.getBoundingClientRect();
    place(node.current!, { left: right - node.current!.offsetWidth, right, top, bottom }, "below");
  }, []);
  useEffect(() => {
    const gone = new AbortController();
    // A press inside the preview iframe only reaches this window as a blur (cms-layout R10).
    for (const type of ["blur", "resize"]) window.addEventListener(type, close, { signal: gone.signal });
    return () => gone.abort();
  }, []);
  useEffect(() => { node.current!.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" }); }, [now]); // braces: Chrome returns a promise, which is no cleanup

  const pick = (tab: IDockviewPanel) => {
    close(); // first: it gives the focus back, and the tab takes it from there
    goTo(tab);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Tab") return close(); // the focus is back at the opener, and Tab goes on from there
    const run = {
      ArrowDown: () => setCursor((now + 1) % shown.length),
      ArrowUp: () => setCursor((now + shown.length - 1) % shown.length),
      Enter: () => !event.repeat && pick(shown[now]),
    }[event.key];
    if (!run) return;
    event.preventDefault();
    if (shown.length) run();
  };

  return (
    <div ref={node} className="ui-menu dock-list" data-find={!at || undefined} popover="auto" role="dialog" aria-label={label} onKeyDown={onKeyDown}
      onToggle={({ newState }) => newState === "closed" && onClose()}>
      <header>
        <input ref={field} type="text" role="combobox" aria-label="Tìm tab" placeholder="Tìm tab" aria-expanded aria-controls={id} aria-activedescendant={shown.length ? `${id}-${now}` : undefined} autoComplete="off" spellCheck={false}
          value={query} onChange={({ target }) => { setQuery(target.value); setCursor(0); }} />
        {!at && <Button kind="ghost" size="s" icon="x" iconOnly label="Đóng" keys="Esc" tabIndex={-1} onClick={close} />}
      </header>
      {!at && shown.length > 0 && <p id={`${id}-name`}>Mới dùng</p>}
      <div id={id} role="listbox" aria-label={label}>
        {shown.map((tab, index) => (
          <div key={tab.id} className="dock-list__row" role="presentation" data-now={index === now || undefined} data-active={(at && tab.group.activePanel === tab) || undefined} onPointerMove={() => index !== now && setCursor(index)}>
            <div id={`${id}-${index}`} role="option" aria-selected={index === now} title={tab.title} onClick={() => pick(tab)}><Icon name={panelOf(tab.api.component)!.icon} /><span>{tab.title}</span></div>
            {/* For the pointer only: an option holds no button, and the keyboard closes a tab with Delete on the tab itself. */}
            {at && mayClose(tab) && <button type="button" tabIndex={-1} aria-hidden="true" data-tip="Đóng tab" onPointerDown={(event) => event.preventDefault()} onClick={() => closeTab(tab)}><Icon name="x" /></button>}
          </div>
        ))}
      </div>
      <p role="status">{shown.length ? "" : "Không có tab nào khớp"}</p>
      {!at && <footer aria-hidden="true"><span>Đóng <kbd>Esc</kbd></span><span>Chọn <kbd>↑</kbd><kbd>↓</kbd></span><span>Mở <kbd>Enter</kbd></span></footer>}
    </div>
  );
}

// The button after the last tab of a row that is too short for its tabs. Drawn again after every change of the dock, which measures the row again.
export function MoreTabs({ group }: { group: DockviewGroupPanel }) {
  const [over, setOver] = useState(false);
  const [at, setAt] = useState<HTMLElement | null>(null);
  const wasOpen = useRef(false);
  const shows = over || at !== null; // closing tabs in its list may give the row room again, and the list stays
  useEffect(() => {
    const row = group.element.querySelector<HTMLElement>(".dv-tabs-container")!;
    const items = [...row.querySelectorAll("[data-tab-panel-id], [data-tab-group]")];
    const measure = () => {
      if (row.closest(".is-dragging")) return; // a dragged tab widens the row for a while
      const wide = items.map((item) => item.getBoundingClientRect().width).filter(Boolean).reduce((sum, width) => sum + width + 4, 0); // 4: the margins
      setOver(wide > row.clientWidth + (shows ? BUTTON : 0) + 1);
    };
    const sizes = new ResizeObserver(measure);
    for (const item of [row, ...items]) sizes.observe(item);
    return () => sizes.disconnect();
  });
  if (!shows) return null;
  return (
    <>
      <Button kind="ghost" size="s" icon="chevron-down" iconOnly label="Các tab của nhóm này" aria-haspopup="dialog" aria-expanded={at !== null}
        onPointerDown={() => { wasOpen.current = at !== null; }}
        // As in MenuButton: a press while the list is open only closes it; detail 0 is the keyboard.
        onClick={({ currentTarget, detail }) => { if (detail === 0 || !wasOpen.current) setAt(currentTarget); }} />
      {at && <TabList label="Các tab của nhóm này" tabs={group.panels} at={at} onClose={() => setAt(null)} />}
    </>
  );
}
