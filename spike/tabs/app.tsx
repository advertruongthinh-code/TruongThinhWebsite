import "dockview-react/dist/styles/dockview.css";
import "./theme.css";
import { DockviewReact, type DockviewApi, type IDockviewGroupPanel, type IDockviewPanel, type IDockviewPanelProps } from "dockview-react";
import { useEffect, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { flushSync } from "react-dom";
import { blockDrops, keepPinnedFirst, keyboardSashes, tabKeys, useHiddenTabs } from "./dock-extras";

const W = window as any;
W.log = []; W.mounts = {};
export const EDGES: Record<string, string[]> = { content: ["left", "right"], "media-picker": ["left", "right", "bottom"], props: ["right", "left"], drafts: ["right", "left"], checks: ["bottom", "right"], log: ["bottom"] };
const X = () => <svg viewBox="0 0 24 24" aria-hidden><path d="M18 6 6 18M6 6l12 12" /></svg>;
const Doc = () => <svg viewBox="0 0 24 24" aria-hidden><path d="M6 3h9l4 4v14H6z" /></svg>;
const Down = () => <svg viewBox="0 0 24 24" aria-hidden><path d="m6 9 6 6 6-6" /></svg>;
const Max = () => <svg viewBox="0 0 24 24" aria-hidden><path d="M4 9V4h5M20 15v5h-5" /></svg>;

const Body = ({ api }: IDockviewPanelProps) => {
  useEffect(() => { W.mounts[api.id] = (W.mounts[api.id] ?? 0) + 1; }, []);
  return <input aria-label={`field ${api.id}`} />;
};
const TabView = ({ api, params }: any) => {
  const [pinned, setPinned] = useState(!!params.pinned);
  useEffect(() => { const s = api.onDidParametersChange((p: any) => setPinned(!!p?.pinned)); return () => s.dispose(); }, [api]);
  return <div className={"dock-tab" + (pinned ? " dock-tab--pinned" : "")} title={api.title}><Doc /><span className="dock-name">{api.title}</span>
    {!pinned && !EDGES[api.id] && <button className="dock-close" tabIndex={-1} aria-label={`Đóng ${api.title}`} onPointerDown={(e) => e.preventDefault()} onClick={() => api.close()}><X /></button>}</div>;
};
const Overflow = ({ group, panels }: { group: IDockviewGroupPanel; panels: IDockviewPanel[] }) => {
  const hidden = useHiddenTabs(group, panels);
  const [open, setOpen] = useState(false);
  if (!hidden.length) return null;
  return <><button className="dock-btn dock-more" aria-label="Tab khác" aria-expanded={open} onClick={() => setOpen(!open)}><Down /></button>
    {open && <div className="dock-list" role="menu">{hidden.map((id) => <button key={id} role="menuitem" data-id={id} onClick={() => { group.panels.find((p) => p.id === id)?.api.setActive(); setOpen(false); }}>{id}</button>)}</div>}</>;
};
const Maximize = ({ containerApi, activePanel, location }: any) => {
  const [on, setOn] = useState(false);
  useEffect(() => { const s = containerApi.onDidMaximizedGroupChange(() => setOn(containerApi.hasMaximizedGroup())); return () => s.dispose(); }, []);
  if (location?.type !== "grid") return null;
  return <button className="dock-btn dock-max" aria-label={on ? "Hiện lại bố cục" : "Phóng to group"} onClick={() => (on ? containerApi.exitMaximizedGroup() : activePanel?.api.maximize())}><Max /></button>;
};
const Watermark = () => <div className="dock-watermark">Chọn một trang ở panel Nội dung để mở</div>;
export const theme = (dark: boolean, tabAnimation = "smooth") => ({ name: dark ? "tt-dark" : "tt-light", className: "dockview-theme-tt", colorScheme: dark ? "dark" : "light", tabAnimation, tabGroupIndicator: "none", edgeGroupCollapsedSize: 52, dndOverlayBorder: "1px dashed var(--dv-drag-over-border-color)" }) as any;
export const COLORS = ["grey", "blue", "green", "yellow", "red", "purple"].map((id) => ({ id, value: `var(--dv-tab-group-color-${id})`, label: id }));

// flags: anim ("smooth" | "default"), bare (library default tab, no actions), extras (hand-built parts), props (raw serialisable options), empty (no panels), tabs (workspace tab count)
let root: Root | undefined;
W.mount = (flags: any = {}) => {
  root?.unmount();
  W.log = []; W.mounts = {};
  root = createRoot(document.getElementById("root")!);
  const App = () => {
    const [dark, setDark] = useState(false);
    W.setDark = (next: boolean) => { document.documentElement.dataset.theme = next ? "dark" : "light"; flushSync(() => setDark(next)); };
    const [t, setT] = useState(() => theme(false, flags.anim));
    useEffect(() => setT(theme(dark, flags.anim)), [dark]);
    return <div style={{ height: "100%" }}><DockviewReact theme={t} disableFloatingGroups components={{ body: Body }}
      {...(flags.bare ? {} : { defaultTabComponent: TabView, disableTabsOverflowList: true, leftHeaderActionsComponent: Overflow as any, rightHeaderActionsComponent: Maximize, watermarkComponent: Watermark, tabGroupColors: COLORS })}
      {...(flags.menu ? { getTabContextMenuItems: () => ["close", "maximize", "pin", "popout"] as any, getTabGroupChipContextMenuItems: () => ["rename", "colorPicker", "collapse", "close"] as any } : {})}
      {...(flags.props ?? {})} onReady={({ api }) => ready(api, flags)} /></div>;
  };
  flushSync(() => root!.render(<App />));
};
function ready(api: DockviewApi, flags: any) {
  W.dock = api;
  api.onWillShowOverlay((e) => { const d = e.getData(); W.log.push(["overlay", e.kind, e.position, e.group?.id, d?.panelId]); });
  api.onWillDrop((e) => W.log.push(["willDrop", e.kind, e.position, e.group?.id, e.getData()?.panelId]));
  if (flags.extras) { blockDrops(api, (id) => EDGES[id]); keepPinnedFirst(api); keyboardSashes(api); tabKeys(api, (id) => !!EDGES[id]); }
  if (flags.empty) return;
  for (let i = 0; i < (flags.tabs ?? 4); i++) api.addPanel({ id: "ABCDEFGHIJKLMNOP"[i], title: `Bài ${"ABCDEFGHIJKLMNOP"[i]} dài`, component: "body", params: {} });
  if (flags.split) api.addPanel({ id: "Z", title: "Bài Z", component: "body", position: { referencePanel: "A", direction: "right" } });
  if (flags.edges !== false) {
    for (const [position, size, ids] of [["left", 240, ["content", "media-picker"]], ["right", 260, ["props", "drafts"]], ["bottom", 160, ["checks", "log"]]] as const) {
      api.addEdgeGroup(position, { id: `edge-${position}`, initialSize: size, minimumSize: 120 });
      for (const id of ids) api.addPanel({ id, title: id, component: "body", position: { referenceGroup: `edge-${position}` } });
    }
  }
  api.getPanel("A")?.api.setActive();
}
W.mount(W.flags ?? {});
