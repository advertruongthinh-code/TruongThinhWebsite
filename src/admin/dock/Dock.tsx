import { useEffect, useId, useRef, useState, type KeyboardEvent, type Ref } from "react";
import { createPortal } from "react-dom";
import type { DockviewPanelApi } from "dockview";
import { signOut } from "../app/account.ts";
import { DOCK_KEYS } from "../app/keymap.ts";
import { useRecord } from "../app/open-records.ts";
import { editors } from "../app/presence.ts";
import { STATUS, store, SYNC, useApp } from "../app/store.ts";
import { Button } from "../ui/Button.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Menu, MenuButton, openAtPointer, type MenuEntry } from "../ui/Menu.tsx";
import { walk } from "../ui/walk.ts";
import { closeTab, focusPanel, foldTabs, hiddenGroups, isKept, isPinned, maximize, maximizeInstead, mayClose, openEdge, panelAt, recordOf, slide, tabGroupOf, tabsByUse, useDock, type EdgeGroup, type Part } from "./controller.ts";
import { EdgePeek, usePeekCard, type Peeks } from "./EdgePeek.tsx";
import { EDGE_NAMES, panelOf } from "./panels.ts";
import { MoreTabs, TabList } from "./TabList.tsx";
import { PopoutBar } from "./PopoutBar.tsx";
import { tabMenu } from "./tab-menu.ts";
import { Watermark } from "./Watermark.tsx";

// The frame around the two docks (cms-layout R4, R5): the strip of the left edge and the menu of a tab. controller.ts fills .dock-outer and sets data-left of <main>.
export function Dock({ ref, hidden, peeks }: { ref: Ref<HTMLElement>; hidden: boolean; peeks: Peeks }) {
  const dock = useDock();
  const { finding } = useApp();
  const [menu, setMenu] = useState<{ label: string; items: () => MenuEntry[]; of: Element; at: { x: number; y: number } } | null>(null);
  // Dockview closes any tab on Delete, and its arrows stop at the tabs of a folded tab group (cms-ui-system R11).
  const onKeyDownCapture = (event: KeyboardEvent) => {
    const row = (event.target as Element).matches(".dv-tab") && !event.ctrlKey && !event.metaKey ? [...(event.target as Element).parentElement!.querySelectorAll<HTMLElement>(".dv-tab")] : [];
    const seen = row.filter((tab) => tab.checkVisibility());
    if (seen.length < row.length && walk(seen, event, "ArrowLeft", "ArrowRight")) return event.stopPropagation();
    if (event.key !== "Delete" && event.key !== "Backspace") return;
    const panel = inHeader(event.target) ? panelAt(event.target) : undefined;
    if (!panel || mayClose(panel)) return;
    event.preventDefault();
    event.stopPropagation();
  };
  const left = dock?.edges.left.state;

  return (
    <main className="dock" id="dock" ref={ref} hidden={hidden} onKeyDownCapture={onKeyDownCapture}
      onContextMenu={(event) => {
        const panel = panelAt(event.target);
        if (!panel) return;
        event.preventDefault();
        const of = (event.target as Element).closest("[data-tab-panel-id]")!;
        const items = () => tabMenu(panel);
        if (items().length) openAtPointer(event, (at) => {
          of.toggleAttribute("data-menu", true);
          setMenu({ label: `Tab ${panel.title}`, items, of, at });
        });
      }}>
      <div className="dock-strip">
        {dock && <LeftTabs group={dock.left} folded peeks={peeks} />}
        <div className="dock-foot"><Foot /></div>
      </div>
      <div className="dock-outer" />
      {dock && left !== "open" && <HotZone off={left === "off"} />}
      {dock?.parts.map((part) => createPortal(<PartView part={part} />, part.element, part.key))}
      {menu?.of.isConnected && <Menu label={menu.label} items={menu.items()} at={menu.at} onClose={() => { menu.of.removeAttribute("data-menu"); setMenu(null); }} />}
      {finding && dock && <TabList label="Chuyển tab nhanh" tabs={tabsByUse()} onClose={() => store.set({ finding: false })} />}
    </main>
  );
}
const inHeader = (target: EventTarget) => (target as Element).closest(".dv-tab") !== null;

function PartView({ part }: { part: Part }) {
  const dock = useDock()!;
  if (part.kind === "tab") return panelOf(part.panel.component) && <Tab panel={part.panel} />; // the outer dock has a hidden tab for the workspace
  if (part.kind === "head") return part.group.id === dock.left.id && <LeftTabs group={dock.left} folded={false} />;
  if (part.kind === "list") return <MoreTabs group={part.group} />;
  if (part.kind === "foot") return <Foot rows />;
  if (part.kind === "watermark") return <Watermark />;
  if (part.kind === "popout") return <PopoutBar id={part.id} />;
  if (part.kind !== "maximize" || !part.group.api.isVisible || (!dock.split && !dock.maximized)) return null;
  const hidden = hiddenGroups();
  return (
    <>
      {hidden.length > 0 && <MenuButton kind="ghost" size="s" label={`+${hidden.length} group đang ẩn`} short={`+${hidden.length}`}
        items={hidden.map((group, index) => {
          const names = hidden.map(({ panels }) => panels.map(({ title }) => title).join(", "));
          return { label: names.filter((name) => name === names[index]).length > 1 ? `${names[index]} (${index + 1})` : names[index], run: () => maximizeInstead(group) };
        })} />}
      <Button kind="ghost" size="s" icon={dock.maximized ? "minimize" : "maximize"} iconOnly label={dock.maximized ? "Hiện lại bố cục" : "Phóng to group"} keys={DOCK_KEYS.maximize} onClick={() => maximize(part.group.activePanel)} />
    </>
  );
}

// A tab of the workspace or of the right edge (cms-ui-system R10). The record's tab also tells its status, that it has unsaved
// changes and who else edits it.
function Tab({ panel }: { panel: DockviewPanelApi }) {
  const node = useRef<HTMLDivElement>(null);
  const { id, icon, kind } = panelOf(panel.component)!;
  const tab = panel.group.panels.find((other) => other.id === panel.id); // not from the api of the panel: a loaded layout leaves its params empty
  const pinned = tab !== undefined && isPinned(tab);
  const { page, color, size, folded } = tab ? tabGroupOf(tab) : { page: "", color: undefined, size: 0, folded: false };
  const isRecord = id === "record";
  const at = (isRecord && tab && recordOf(tab)) || "";
  const { status, changes, sync } = useRecord(at);
  const { presence } = useApp();
  const unsaved = isRecord && changes > 0;
  const others = isRecord ? editors(presence, at) : "";
  const hidden = size > 0 && folded && `Nhóm tab đang thu, ${size} tab Viewport`;
  const more = isRecord ? [hidden, STATUS[status], unsaved && sync && SYNC[sync], unsaved && `Chưa lưu ${changes} thay đổi`, others].filter(Boolean).join(", ") : page; // colour is not the only word on whose viewport it is
  useEffect(() => { // every time: Dockview makes a new element for a tab that moves
    const slot = node.current!.closest<HTMLElement>(".dv-tab");
    slot?.setAttribute("aria-description", more); // Dockview names the tab after its title only
    if (size > 0) slot?.setAttribute("aria-expanded", String(!folded)); // the button inside a tab is out of a reader's sight
    else slot?.removeAttribute("aria-expanded");
    slot?.toggleAttribute("data-tone", color !== undefined);
    slot?.style.setProperty("--tone", color ? `var(--dv-tab-group-color-${color})` : "");
    // Pinned tabs stay at the start of a row that scrolls, side by side (cms-ui-system R10); 2 and 4: their margins.
    const before = pinned ? [...slot!.parentElement!.querySelectorAll<HTMLElement>(".dv-tab:has(> .dock-tab-slot > [data-pinned])")] : [];
    slot?.style.setProperty("left", pinned ? `${before.slice(0, before.indexOf(slot)).reduce((sum, { offsetWidth }) => sum + offsetWidth + 4, 2)}px` : "");
  });
  return (
    <div ref={node} className="dock-tab" data-pinned={pinned || undefined} data-temporary={(isRecord && tab && !isKept(tab)) || undefined} data-unsaved={unsaved ? sync ?? "waiting" : undefined} data-others={others ? true : undefined} data-tip={[panel.title, more].filter(Boolean).join(" · ")}>
      {size > 0 && (
        <button type="button" className="dock-tab__fold" tabIndex={-1} aria-expanded={!folded} aria-label={`Nhóm tab của ${panel.title}`} data-tip={folded ? "Mở nhóm tab" : "Thu nhóm tab"} onPointerDown={(event) => event.preventDefault()}
          onClick={(event) => { event.stopPropagation(); foldTabs(at); }}><Icon name="chevron-down" /></button>
      )}
      <span className="dock-tab__icon"><Icon name={others ? "triangle-alert" : icon} />{isRecord && status && <i data-status={status} />}</span>
      {!pinned && <span className="dock-tab__name">{panel.title}</span>}
      {size > 0 && folded && <span className="dock-tab__more">+{size}</span>}
      {kind === "main" && !pinned && (
        <span className="dock-tab__end">
          <button type="button" tabIndex={-1} aria-label={`Đóng ${panel.title}`} data-tip="Đóng tab" onPointerDown={(event) => event.preventDefault()}
            onClick={(event) => { event.stopPropagation(); closeTab(panelAt(event.target)!); }}><Icon name="x" /></button>
        </span>
      )}
    </div>
  );
}

// The panels of the left edge (R5): icons on its strip, rows with icon and name at the head of the open edge.
function LeftTabs({ group, folded, peeks }: { group: EdgeGroup; folded: boolean; peeks?: Peeks }) {
  const { card, closed, onIcon, onCard } = usePeekCard(folded);
  const cardId = useId();
  const hasCard = (id: string) => folded && panelOf(id)!.peek && peeks !== undefined && id in peeks;
  // Tab stops at the icon whose card is open, so that it goes on into the card.
  const stop = group.tabs.find(({ id }) => id === card)?.id ?? group.active;

  return (
    <div className="dock-tabs">
      <div role="tablist" aria-orientation="vertical" aria-label={EDGE_NAMES.left} onKeyDown={(event) => walk([...event.currentTarget.children] as HTMLElement[], event, "ArrowUp", "ArrowDown")}>
        {group.tabs.map(({ id, title }) => (
          <button key={id} type="button" role="tab" aria-selected={!folded && group.active === id} aria-label={title} tabIndex={stop === id ? 0 : -1} data-tab-panel-id={id}
            data-tip={folded && !hasCard(id) ? title : undefined} data-tip-keys={DOCK_KEYS.left}
            aria-details={card === id ? cardId : undefined} {...(hasCard(id) && onIcon(id))}
            onClick={() => focusPanel(id)}>
            <Icon name={panelOf(id)!.icon} />{!folded && <span>{title}</span>}
          </button>
        ))}
      </div>
      {group.tabs.map(({ id, title }) => hasCard(id) && card === id && <EdgePeek key={id} id={cardId} panel={id} title={title} usePeek={peeks![id]} onClose={closed} {...onCard} />)}
    </div>
  );
}

// The foot of the left edge (cms-account R1): Cài đặt, and Đăng xuất, whose tooltip says who is signed in.
function Foot({ rows = false }: { rows?: boolean }) {
  const { user } = useApp();
  if (!user) return null;
  return (
    <>
      <button type="button" className="dock-settings" aria-label="Cài đặt" data-tip={rows ? undefined : "Cài đặt"} data-tip-keys={DOCK_KEYS.settings} onClick={() => focusPanel("settings")}><Icon name="settings" />{rows && <span>Cài đặt</span>}</button>
      <button type="button" className="dock-sign-out" aria-label="Đăng xuất" data-tip={`Đăng xuất (${user.email})`} onClick={signOut}><Icon name="log-out" />{rows && <span>Đăng xuất</span>}</button>
    </>
  );
}

// The sash of a left edge that is not open (R5): a press opens it, a drag pulls it out.
const HotZone = ({ off }: { off: boolean }) => (
  <button type="button" className="dock-zone" data-edge="left" data-off={off || undefined} aria-label="Mở mép trái" data-tip="Kéo để đổi cỡ, bấm để mở" data-tip-keys={DOCK_KEYS.left}
    onPointerDown={(event) => event.button === 0 && slide(event.nativeEvent)} onClick={() => openEdge("left")} />
);
