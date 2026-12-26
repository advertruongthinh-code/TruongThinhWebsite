import { Fragment, useEffect, useId, useRef, useState, type DragEvent, type KeyboardEvent, type Ref } from "react";
import { createPortal } from "react-dom";
import type { DockviewPanelApi, IDockviewPanel } from "dockview";
import { signOut } from "../app/account.ts";
import { DOCK_KEYS } from "../app/keymap.ts";
import { editors } from "../app/presence.ts";
import { STATUS, SYNC, useApp } from "../app/store.ts";
import { Button } from "../ui/Button.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Menu, openAtPointer } from "../ui/Menu.tsx";
import { closeTab, dragIcon, dropOn, focusPanel, maximize, mayClose, openEdge, panelAt, roomOf, slide, useDock, type EdgeGroup, type Part } from "./controller.ts";
import { EdgePeek, usePeekCard, type Peeks } from "./EdgePeek.tsx";
import { EDGE_NAMES, panelOf, type Edge } from "./panels.ts";
import { tabMenu } from "./tab-menu.ts";
import { Watermark } from "./Watermark.tsx";

// The frame around the two docks (cms-layout R4, R5): the strip of the left edge, the places to drop a tab at an empty edge, the tab
// menu. controller.ts fills .dock-outer and sets data-left of <main>.
export function Dock({ ref, hidden, peeks }: { ref: Ref<HTMLElement>; hidden: boolean; peeks: Peeks }) {
  const dock = useDock();
  const [menu, setMenu] = useState<{ panel: IDockviewPanel; at: { x: number; y: number } } | null>(null);
  // Dockview closes any tab on Delete (cms-ui-system R11).
  const onKeyDownCapture = (event: KeyboardEvent) => {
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
        if (tabMenu(panel).length) openAtPointer(event, (at) => setMenu({ panel, at }));
      }}>
      <div className="dock-strip">
        <LeftTabs groups={dock?.groups.left ?? []} folded peeks={peeks} />
        <div className="dock-foot"><Foot /></div>
      </div>
      <div className="dock-outer" />
      {left !== "open" && dock !== null && dock.groups.left.length > 0 && <HotZone off={left === "off"} />}
      {dock?.drops.filter((edge) => !dock.groups[edge].length || dock.edges[edge].state === "off").map((edge) => <DropBand key={edge} edge={edge} />)}
      {dock?.parts.map((part) => createPortal(<PartView part={part} />, part.element, part.key))}
      {menu && <Menu label={`Tab ${menu.panel.title}`} items={tabMenu(menu.panel)} at={menu.at} onClose={() => setMenu(null)} />}
    </main>
  );
}
const inHeader = (target: EventTarget) => (target as Element).closest(".dv-tab") !== null;

function PartView({ part }: { part: Part }) {
  const dock = useDock()!;
  if (part.kind === "tab") return panelOf(part.panel.component) && <Tab panel={part.panel} />; // the outer dock has a hidden tab for the workspace
  if (part.kind === "head") return <LeftTabs groups={dock.groups.left.filter(({ id }) => id === part.group.id)} folded={false} />;
  if (part.kind === "foot") return <Foot rows />;
  if (part.kind === "watermark") return <Watermark />;
  if (part.kind !== "maximize" || (!dock.split && !dock.maximized)) return null;
  return <Button kind="ghost" size="s" icon={dock.maximized ? "minimize" : "maximize"} iconOnly label={dock.maximized ? "Hiện lại bố cục" : "Phóng to group"} keys={DOCK_KEYS.maximize} onClick={() => maximize(part.group.activePanel)} />;
}

// A tab of the workspace, or of the right or the bottom edge (cms-ui-system R10). The record's tab also tells its status, that it has unsaved
// changes and who else edits it.
function Tab({ panel }: { panel: DockviewPanelApi }) {
  const { status, changes, sync, presence, at } = useApp();
  const node = useRef<HTMLDivElement>(null);
  const { id, icon, kind } = panelOf(panel.component)!;
  const pinned = Boolean(panel.getParameters().pinned);
  const isRecord = id === "record";
  const unsaved = isRecord && changes > 0;
  const others = isRecord ? editors(presence, at) : "";
  const more = isRecord ? [STATUS[status], unsaved && sync && SYNC[sync], unsaved && `Chưa lưu ${changes} thay đổi`, others].filter(Boolean).join(", ") : "";
  // Dockview names the tab after its title only.
  useEffect(() => { node.current!.closest(".dv-tab")?.setAttribute("aria-description", more); }, [more]);
  return (
    <div ref={node} className="dock-tab" data-pinned={pinned || undefined} data-unsaved={unsaved ? sync ?? "waiting" : undefined} data-others={others ? true : undefined} data-tip={[panel.title, more].filter(Boolean).join(" · ")}>
      <span className="dock-tab__icon"><Icon name={others ? "triangle-alert" : icon} />{isRecord && status && <i data-status={status} />}</span>
      {!pinned && <span className="dock-tab__name">{panel.title}</span>}
      {kind === "main" && !pinned && (
        <span className="dock-tab__end">
          <button type="button" tabIndex={-1} aria-label={`Đóng ${panel.title}`} data-tip="Đóng tab" onPointerDown={(event) => event.preventDefault()}
            onClick={(event) => { event.stopPropagation(); closeTab(panelAt(event.target)!); }}><Icon name="x" /></button>
        </span>
      )}
    </div>
  );
}

// The panels of the left edge (R5): icons on its strip, rows with icon and name at the head of an open group. One list per group.
function LeftTabs({ groups, folded, peeks }: { groups: EdgeGroup[]; folded: boolean; peeks?: Peeks }) {
  const dock = useDock();
  const { card, closed, onIcon, onCard } = usePeekCard(folded);
  const cardId = useId();
  const [mark, setMark] = useState<{ group: string; index: number } | null>(null);
  const takes = dock?.drops.includes("left") ?? false;
  const many = (dock?.groups.left.length ?? 0) > 1;
  const hasCard = (id: string) => folded && panelOf(id)!.peek && peeks !== undefined && id in peeks;

  const over = (event: DragEvent) => {
    if (!takes || !groups.length) return;
    event.preventDefault();
    const tab = (event.target as Element).closest<HTMLElement>("[data-tab-panel-id]");
    const group = groups.find(({ tabs }) => tabs.some(({ id }) => id === tab?.dataset.tabPanelId)) ?? groups.at(-1)!;
    let index = group.tabs.length;
    if (tab) {
      const box = tab.getBoundingClientRect();
      index = group.tabs.findIndex(({ id }) => id === tab.dataset.tabPanelId) + (event.clientY > box.top + box.height / 2 ? 1 : 0);
    }
    if (mark?.group !== group.id || mark.index !== index) setMark({ group: group.id, index });
  };
  const keys = (event: KeyboardEvent<HTMLElement>) => {
    const tabs = [...event.currentTarget.children] as HTMLElement[];
    const now = tabs.indexOf(event.target as HTMLElement);
    const to = { ArrowUp: now - 1, ArrowDown: now + 1, Home: 0, End: tabs.length - 1 }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    tabs[Math.min(tabs.length - 1, Math.max(0, to))].focus();
  };

  return (
    <div className="dock-tabs" onDragOver={over} onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node)) setMark(null); }}
      onDrop={(event) => { if (!mark) return; event.preventDefault(); setMark(null); dropOn("left", mark.group, mark.index); }}>
      {groups.map((group) => {
        // Tab stops at the icon whose card is open, so that it goes on into the card.
        const stop = group.tabs.find(({ id }) => id === card)?.id ?? group.active ?? group.tabs[0].id;
        return <Fragment key={group.id}>
          <div role="tablist" aria-orientation="vertical" aria-label={EDGE_NAMES.left + (many ? `, nhóm ${dock!.groups.left.findIndex(({ id }) => id === group.id) + 1}` : "")} onKeyDown={keys}>
            {group.tabs.map(({ id, title }, index) => (
              <button key={id} type="button" role="tab" aria-selected={!folded && group.active === id} aria-label={title} tabIndex={stop === id ? 0 : -1} draggable data-tab-panel-id={id}
                data-tip={folded && !hasCard(id) ? title : undefined} data-tip-keys={DOCK_KEYS.left} data-mark={mark?.group !== group.id ? undefined : mark.index === index ? "before" : mark.index === index + 1 && index === group.tabs.length - 1 ? "after" : undefined}
                aria-details={card === id ? cardId : undefined} {...(hasCard(id) && onIcon(id))}
                onDragStart={(event) => dragIcon(id, event.dataTransfer)} onClick={() => focusPanel(id)}>
                <Icon name={panelOf(id)!.icon} />{!folded && <span>{title}</span>}
              </button>
            ))}
          </div>
          {group.tabs.map(({ id, title }) => hasCard(id) && card === id && <EdgePeek key={id} id={cardId} panel={id} title={title} usePeek={peeks![id]} onClose={closed} {...onCard} />)}
        </Fragment>;
      })}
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

// Where a tab may go at an edge that shows nothing (R4).
function DropBand({ edge }: { edge: Edge }) {
  const [over, setOver] = useState(false);
  return (
    <div className="dock-room" data-edge={edge} data-over={over || undefined} style={roomOf(edge)}>
      <div className="dock-band" onDragOver={(event) => { event.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)} onDrop={(event) => { event.preventDefault(); dropOn(edge); }}><span><Icon name={`panel-${edge}`} /></span></div>
    </div>
  );
}
