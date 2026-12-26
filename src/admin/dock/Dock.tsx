import { Fragment, useEffect, useId, useRef, useState, type CSSProperties, type DragEvent, type KeyboardEvent, type PointerEvent, type Ref } from "react";
import { createPortal } from "react-dom";
import type { DockviewPanelApi, IDockviewPanel } from "dockview";
import { signOut } from "../app/account.ts";
import { DOCK_KEYS } from "../app/keymap.ts";
import { editors } from "../app/presence.ts";
import { STATUS, SYNC, useApp } from "../app/store.ts";
import { Button } from "../ui/Button.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Menu, openAtPointer } from "../ui/Menu.tsx";
import { closeTab, dragIcon, dropOn, focusPanel, isShown, maximize, mayClose, openEdge, panelAt, pressTab, pull, useDock, type Part } from "./controller.ts";
import { EdgeClose, EdgeTitle } from "./EdgeHeader.tsx";
import { EdgePeek, usePeekCard, type Peeks } from "./EdgePeek.tsx";
import { EDGE_NAMES, panelOf, type Edge } from "./panels.ts";
import { tabMenu } from "./tab-menu.ts";
import { Watermark } from "./Watermark.tsx";

const SIDES = ["left", "right"] as const;

// The frame around the two docks (cms-layout R4, R5): strips at the sides, the places to drop a tab at an empty edge, the tab menu.
// controller.ts fills .dock-outer and sets data-left, data-right and data-bottom of <main>.
export function Dock({ ref, hidden, peeks }: { ref: Ref<HTMLElement>; hidden: boolean; peeks: Peeks }) {
  const dock = useDock();
  const [menu, setMenu] = useState<{ panel: IDockviewPanel; at: { x: number; y: number } } | null>(null);
  const pressed = useRef<IDockviewPanel | undefined>(undefined);

  const isEdgeTab = (panel: IDockviewPanel | undefined): panel is IDockviewPanel => panel !== undefined && panelOf(panel.api.component)?.kind === "edge";
  // A press on the open tab of the bottom edge closes the edge; Dockview has chosen another tab by the time the click arrives.
  const onPointerDownCapture = (event: PointerEvent) => {
    const panel = event.button === 0 && inHeader(event.target) ? panelAt(event.target) : undefined;
    pressed.current = isEdgeTab(panel) && isShown(panel) ? panel : undefined;
  };
  const onClick = (event: { target: EventTarget }) => {
    if (pressed.current && inHeader(event.target) && pressed.current === panelAt(event.target)) pressTab(pressed.current.id);
    pressed.current = undefined;
  };
  const onKeyDownCapture = (event: KeyboardEvent) => {
    const panel = inHeader(event.target) ? panelAt(event.target) : undefined;
    if (!panel) return;
    const enters = (event.key === "Enter" || event.key === " ") && isEdgeTab(panel) && isShown(panel);
    // Dockview closes any tab on Delete (cms-ui-system R11).
    if (!enters && !((event.key === "Delete" || event.key === "Backspace") && !mayClose(panel))) return;
    event.preventDefault();
    event.stopPropagation();
    if (enters) pressTab(panel.id);
  };

  return (
    <main className="dock" id="dock" ref={ref} hidden={hidden} onPointerDownCapture={onPointerDownCapture} onClick={onClick} onKeyDownCapture={onKeyDownCapture}
      onContextMenu={(event) => {
        const panel = panelAt(event.target);
        if (!panel) return;
        event.preventDefault();
        if (tabMenu(panel).length) openAtPointer(event, (at) => setMenu({ panel, at }));
      }}>
      <Strip edge="left" peeks={peeks} />
      <div className="dock-outer" />
      <Strip edge="right" peeks={peeks} />
      {SIDES.map((edge) => dock?.edges[edge].state === "off" && dock.groups[edge].length > 0 && <HotZone key={edge} edge={edge} />)}
      {dock?.drops.filter((edge) => !dock.groups[edge].length || dock.edges[edge].state === "off").map((edge) => <DropBand key={edge} edge={edge} />)}
      {dock?.parts.map((part) => createPortal(<PartView part={part} peeks={peeks} />, part.element, part.key))}
      {menu && <Menu label={`Tab ${menu.panel.title}`} items={tabMenu(menu.panel)} at={menu.at} onClose={() => setMenu(null)} />}
    </main>
  );
}
const inHeader = (target: EventTarget) => (target as Element).closest(".dv-tab") !== null;

function PartView({ part, peeks }: { part: Part; peeks: Peeks }) {
  const dock = useDock()!;
  if (part.kind === "tab") return panelOf(part.panel.component) && <Tab panel={part.panel} />; // the outer dock has a hidden tab for the workspace
  if (part.kind === "title") return <EdgeTitle group={part.group} />;
  if (part.kind === "close") return <EdgeClose group={part.group} />;
  if (part.kind === "watermark") return <Watermark />;
  if (part.kind === "bottom") return dock.edges.bottom.state === "off" ? <HotZone edge="bottom" /> : <Strip edge="bottom" peeks={peeks} />;
  if (part.kind !== "maximize" || (!dock.split && !dock.maximized)) return null;
  return <Button kind="ghost" size="s" icon={dock.maximized ? "minimize" : "maximize"} iconOnly label={dock.maximized ? "Hiện lại bố cục" : "Phóng to group"} keys={DOCK_KEYS.maximize} onClick={() => maximize(part.group.activePanel)} />;
}

// A tab of the workspace or of the bottom edge (cms-ui-system R10). The record's tab also tells its status, that it has unsaved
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

// The strip of an edge (R5): icons at the sides, names at the bottom while that edge is closed. One cluster per edge group.
function Strip({ edge, peeks }: { edge: Edge; peeks: Peeks }) {
  const dock = useDock();
  const folded = dock?.edges[edge].state === "strip";
  const { card, closed, onIcon, onCard } = usePeekCard(folded);
  const cardId = useId();
  const [mark, setMark] = useState<{ group: string; index: number } | null>(null);
  const side = edge !== "bottom";
  const groups = dock?.groups[edge] ?? [];
  const takes = dock?.drops.includes(edge) ?? false;
  const hasCard = (id: string) => folded && panelOf(id)!.peek && id in peeks;

  const over = (event: DragEvent) => {
    if (!takes || !groups.length) return;
    event.preventDefault();
    const tab = (event.target as Element).closest<HTMLElement>("[data-tab-panel-id]");
    const group = groups.find(({ tabs }) => tabs.some(({ id }) => id === tab?.dataset.tabPanelId)) ?? groups.at(-1)!;
    let index = group.tabs.length;
    if (tab) {
      const box = tab.getBoundingClientRect();
      const past = side ? event.clientY > box.top + box.height / 2 : event.clientX > box.left + box.width / 2;
      index = group.tabs.findIndex(({ id }) => id === tab.dataset.tabPanelId) + (past ? 1 : 0);
    }
    if (mark?.group !== group.id || mark.index !== index) setMark({ group: group.id, index });
  };
  const keys = (event: KeyboardEvent<HTMLElement>) => {
    const tabs = [...event.currentTarget.children] as HTMLElement[];
    const now = tabs.indexOf(event.target as HTMLElement);
    const to = { [side ? "ArrowUp" : "ArrowLeft"]: now - 1, [side ? "ArrowDown" : "ArrowRight"]: now + 1, Home: 0, End: tabs.length - 1 }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    tabs[Math.min(tabs.length - 1, Math.max(0, to))].focus();
  };

  return (
    <div className={`dock-strip dock-strip--${edge}`} data-takes={takes || undefined} onDragOver={over} onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node)) setMark(null); }}
      onDrop={(event) => { if (!mark) return; event.preventDefault(); setMark(null); dropOn(edge, mark.group, mark.index); }}>
      {groups.map((group, at) => {
        // Tab stops at the icon whose card is open, so that it goes on into the card.
        const stop = group.tabs.find(({ id }) => id === card)?.id ?? group.active ?? group.tabs[0].id;
        return <Fragment key={group.id}>
          <div role="tablist" aria-orientation={side ? "vertical" : "horizontal"} aria-label={EDGE_NAMES[edge] + (groups.length > 1 ? `, nhóm ${at + 1}` : "")} onKeyDown={keys}>
            {group.tabs.map(({ id, title }, index) => {
              const shown = dock!.edges[edge].state === "open" && group.active === id;
              return (
                <button key={id} type="button" role="tab" aria-selected={shown} aria-label={title} tabIndex={stop === id ? 0 : -1} draggable data-tab-panel-id={id}
                  data-tip={hasCard(id) ? undefined : title} data-tip-keys={DOCK_KEYS[edge]} data-mark={mark?.group !== group.id ? undefined : mark.index === index ? "before" : mark.index === index + 1 && index === group.tabs.length - 1 ? "after" : undefined}
                  aria-details={card === id ? cardId : undefined} {...(hasCard(id) && onIcon(id))}
                  onDragStart={(event) => dragIcon(id, event.dataTransfer)} onClick={() => pressTab(id)}>
                  {side ? <Icon name={panelOf(id)!.icon} /> : title}
                </button>
              );
            })}
          </div>
          {group.tabs.map(({ id, title }) => folded && card === id && <EdgePeek key={id} id={cardId} edge={edge} panel={id} title={title} usePeek={peeks[id]} onClose={closed} {...onCard} />)}
        </Fragment>;
      })}
      {edge === "left" && <Foot />}
    </div>
  );
}

// Foot of the left strip (cms-account R1): Cài đặt, and Đăng xuất, whose tooltip says who is signed in.
function Foot() {
  const { user } = useApp();
  if (!user) return null;
  return (
    <div className="dock-foot">
      <button type="button" className="dock-settings" aria-label="Cài đặt" data-tip="Cài đặt" data-tip-keys={DOCK_KEYS.settings} onClick={() => focusPanel("settings")}><Icon name="settings" /></button>
      <button type="button" className="dock-sign-out" aria-label="Đăng xuất" data-tip={`Đăng xuất (${user.email})`} onClick={signOut}><Icon name="log-out" /></button>
    </div>
  );
}

// An edge that is off (R5): a press opens it, a drag opens it at the dragged size.
const HotZone = ({ edge }: { edge: Edge }) => (
  <button type="button" className={`dock-zone dock-zone--${edge}`} data-edge={edge} aria-label={`Mở ${EDGE_NAMES[edge].toLowerCase()}`} data-tip="Kéo để đổi cỡ, bấm để mở" data-tip-keys={DOCK_KEYS[edge]}
    onPointerDown={(event) => event.button === 0 && pull(edge, event.nativeEvent)} onClick={() => openEdge(edge)} />
);

// Where a tab may go at an edge that shows nothing (R4).
function DropBand({ edge }: { edge: Edge }) {
  const [over, setOver] = useState(false);
  return (
    <div className={`dock-band dock-band--${edge}`} style={{ "--over": over ? 1 : 0 } as CSSProperties} onDragOver={(event) => { event.preventDefault(); setOver(true); }}
      onDragLeave={() => setOver(false)} onDrop={(event) => { event.preventDefault(); dropOn(edge); }} />
  );
}
