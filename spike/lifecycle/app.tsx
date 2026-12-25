import "./app.css";
import { DockviewReact, themeDark, themeLight, type DockviewApi } from "dockview-react";
import { useEffect, useLayoutEffect, useRef } from "react";
import { createRoot } from "react-dom/client";

const w = window as any;
w.TTPreview = { html: () => "main-data" };
export const stats: Record<string, { mounts: number; unmounts: number; loads: number; clicks: number }> = (w.stats = {});
const of = (id: string) => (stats[id] ??= { mounts: 0, unmounts: 0, loads: 0, clicks: 0 });

const query = new URLSearchParams(location.search), keep = query.has("store");
const store: Record<string, { text: string; top: number }> = {};
export function Probe({ api, id = api?.id }: any) {
  useEffect(() => { of(id).mounts++; return () => { of(id).unmounts++; }; }, []);
  // ?store=1: the per-id store that brings state back when a panel is really rebuilt (close, clear, another window).
  const root = useRef<HTMLDivElement>(null), kept = keep && (store[id] ??= { text: "", top: 0 });
  useLayoutEffect(() => { if (kept) root.current!.scrollTop = kept.top; }, []);
  return <div className="probe" id={`probe-${id}`} ref={root} onScroll={(e) => { if (kept && e.target === e.currentTarget) kept.top = e.currentTarget.scrollTop; }}>
    <button onClick={() => of(id).clicks++}>click</button><input aria-label={id} defaultValue={kept?.text} onInput={(e) => { if (kept) kept.text = e.currentTarget.value; }} />
    <iframe src="/frame.html" title={id} onLoad={() => of(id).loads++} style={{ width: 200, height: 100 }} />
    <div style={{ height: 3000 }} />
  </div>;
}

const renderer = (query.get("renderer") ?? "onlyWhenVisible") as any;
function build(api: DockviewApi) {
  const add = (id: string, position?: any) => api.addPanel({ id, title: id, component: "probe", renderer, position });
  add("P"); add("Q", { referencePanel: "P" }); add("R", { referencePanel: "P", direction: "right" });
  for (const [side, id] of [["left", "E"], ["right", "F"], ["bottom", "G"]] as const) {
    if (!api.getEdgeGroup(side)) api.addEdgeGroup(side, { id: `edge-${side}`, initialSize: 200 });
    add(id, { referenceGroup: `edge-${side}` });
  }
  api.getPanel("P")!.api.setActive();
}
w.build = build;
w.setTheme = (dark: boolean) => { document.documentElement.dataset.theme = dark ? "dark" : "light"; w.dock.updateOptions({ theme: dark ? themeDark : themeLight }); };
// Own code that makes every open popout follow the main window.
w.syncPopouts = () => w.dock.getPopouts().forEach(({ window: win }: any) => {
  win.document.documentElement.dataset.theme = document.documentElement.dataset.theme ?? "";
  const box = win.document.getElementById("dv-popout-window");
  box.classList.remove(themeDark.className, themeLight.className); box.classList.add((document.documentElement.dataset.theme === "dark" ? themeDark : themeLight).className);
});
createRoot(document.getElementById("root")!).render(<div style={{ height: "100%" }}><DockviewReact theme={themeLight} popoutUrl="/popout.html" components={{ probe: Probe }} onReady={({ api }) => { w.dock = api;
  const saved = localStorage.getItem("layout");
  if (saved) { api.onDidOpenPopoutWindowFail((e: any) => { w.popoutFail = e.reason; }); api.fromJSON(JSON.parse(saved)); w.restored = false; api.popoutRestorationPromise.then(() => { w.restored = true; }); } else build(api); }} /></div>);
