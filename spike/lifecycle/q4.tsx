// Q4 (and Q3, Q6 without Dockview's popout): own window. The panel leaves the dock, so fromJSON never sees it.
// One stable host element per panel id holds the React content; the dock slot and the window only borrow that element.
import "./app.css";
import { DockviewReact, themeDark, themeLight, type DockviewApi } from "dockview-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { createRoot } from "react-dom/client";

const w = window as any;
w.TTPreview = { html: () => "main-data" };
const stats: any = (w.stats = {});
const of = (id: string) => (stats[id] ??= { mounts: 0, loads: 0, clicks: 0 });

const hosts = new Map<string, HTMLElement>();
const host = (id: string) => {
  if (!hosts.has(id)) hosts.set(id, Object.assign(document.createElement("div"), { style: "height:100%" }));
  return hosts.get(id)!;
};
function Probe({ id }: { id: string }) {
  useEffect(() => { of(id).mounts++; }, []);
  const [clicks, setClicks] = useState(0);
  return <div className="probe" id={`probe-${id}`}><button onClick={() => { of(id).clicks++; setClicks(clicks + 1); }}>{clicks}</button><input aria-label={id} /><iframe src="/frame.html" title={id} onLoad={() => of(id).loads++} style={{ width: 200, height: 100 }} /></div>;
}
function Slot({ api }: any) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => { ref.current!.append(host(api.id)); }, []);
  return <div ref={ref} style={{ height: "100%" }} />;
}

let dock: DockviewApi;
type Out = { win: Window; state: any; groupId: string; index: number; timer: number };
const outs = new Map<string, Out>();
let changed = () => {};
const REUSE = { reuseExistingPanels: true };

// Takes a panel out of the dock; its group stays, hidden when empty, as the place to come back to.
function detach(id: string) {
  const panel = dock.getPanel(id)!, { group } = panel;
  const home = { state: panel.toJSON(), groupId: group.id, index: group.panels.indexOf(panel) };
  dock.removePanel(panel, { removeEmptyGroup: false });
  if (!group.panels.length) group.api.setVisible(false);
  return home;
}
async function popOut(id: string) {
  const win = window.open("/popout.html", `tt-${id}`, "width=700,height=500");
  if (!win) return false; // blocked: the panel has not moved
  await new Promise((done) => win.addEventListener("load", done, { once: true }));
  for (const node of document.querySelectorAll('link[rel="stylesheet"],style')) win.document.head.append(win.document.importNode(node, true));
  const head = win.document.createElement("header"), back = win.document.createElement("button");
  head.className = "own-head"; back.textContent = "Đưa về cửa sổ chính"; back.onclick = () => comeBack(id);
  head.append(dock.getPanel(id)!.title ?? id, back);
  win.document.title = id;
  const home = detach(id);
  win.document.body.append(head, host(id));
  win.addEventListener("pagehide", () => comeBack(id)); // user closed it, or pressed F5 in it
  outs.set(id, { win, ...home, timer: window.setInterval(() => win.closed && comeBack(id), 250) });
  syncTheme(); changed();
  return true;
}
function comeBack(id: string) {
  const out = outs.get(id);
  if (!out) return;
  outs.delete(id);
  clearInterval(out.timer);
  document.adoptNode(host(id));
  setTimeout(() => out.win.close()); // after pagehide, so F5 leaves no empty window behind
  const group = dock.getGroup(out.groupId) ?? (dock.activeGroup?.api.location.type === "grid" ? dock.activeGroup : dock.groups.find((g) => g.api.location.type === "grid"));
  group?.api.setVisible(true);
  dock.addPanel({ id, component: "slot", title: out.state.title, params: out.state.params, renderer: "always", position: group && { referenceGroup: group.id, index: group.id === out.groupId ? out.index : undefined } });
  changed();
}
// What is saved and what the history keeps: the layout with every popped-out panel at its home.
function layout() {
  const json: any = dock.toJSON();
  const leaves: any[] = [];
  const parents = new Map<any, any>();
  const walk = (node: any) => (node.type === "leaf" ? leaves.push(node) : node.data.forEach((child: any) => { parents.set(child, node); walk(child); }));
  walk(json.grid.root);
  for (const [id, { state, groupId, index }] of outs) {
    const leaf = leaves.find((l) => l.data.id === groupId) ?? leaves.find((l) => l.data.id === json.activeGroup) ?? leaves[0];
    if (!leaf) continue;
    json.panels[id] = state;
    leaf.data.views.splice(index, 0, id);
    leaf.data.activeView ??= id;
    if (leaf.visible !== false) continue;
    delete leaf.visible; // its neighbours grew over the hidden group: give the space back
    const others = parents.get(leaf).data.filter((node: any) => node !== leaf && node.visible !== false);
    const total = others.reduce((sum: number, node: any) => sum + node.size, 0);
    if (total > leaf.size) for (const node of others) node.size *= (total - leaf.size) / total;
  }
  return json;
}
function restore(json: any) {
  dock.fromJSON(json, REUSE);
  for (const [id, out] of outs) if (dock.getPanel(id)) Object.assign(out, detach(id));
}
function syncTheme() { for (const { win } of outs.values()) win.document.documentElement.dataset.theme = document.documentElement.dataset.theme ?? ""; }

function App() {
  const [, render] = useState(0), [theme, setTheme] = useState(themeLight);
  changed = () => queueMicrotask(() => render((n) => n + 1));
  w.setTheme = (dark: boolean) => { document.documentElement.dataset.theme = dark ? "dark" : "light"; setTheme(dark ? themeDark : themeLight); syncTheme(); };
  const ids = [...new Set([...(dock?.panels ?? []).map((p) => p.id), ...outs.keys()])];
  return <div style={{ height: "100%" }}>
    <DockviewReact theme={theme} components={{ slot: Slot }} onReady={({ api }) => {
      dock = w.dock = api;
      api.onDidAddPanel(changed); api.onDidRemovePanel(changed);
      const saved = localStorage.getItem("layout");
      if (saved) return api.fromJSON(JSON.parse(saved));
      const add = (id: string, position?: any) => api.addPanel({ id, title: id, component: "slot", renderer: "always", position });
      add("P"); add("Q", { referencePanel: "P" }); add("R", { referencePanel: "P", direction: "right" });
    }} />
    {ids.map((id) => createPortal(<Probe id={id} />, host(id), id))}
  </div>;
}
// Reloading or leaving the CMS closes its windows; the saved layout already has the panels at home.
addEventListener("pagehide", () => { const open = [...outs.values()]; outs.clear(); open.forEach(({ win }) => win.close()); });
Object.assign(w, { popOut, comeBack, layout, restore, outs });
createRoot(document.getElementById("root")!).render(<App />);
