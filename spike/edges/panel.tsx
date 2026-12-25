// Stateful test panel: input text, scroll position, iframe load count and React mounts are what a rebuild would lose.
import { useEffect } from "react";
const w = window as any;
w.mounts = {}; w.unmounts = {}; w.loads = {};
const add = (map: any, id: string) => { map[id] = (map[id] ?? 0) + 1; };
export const Text = ({ api }: any) => {
  const id = api.id;
  useEffect(() => { add(w.mounts, id); return () => add(w.unmounts, id); }, [id]);
  return <div data-panel={id} style={{ height: "100%", display: "flex", flexDirection: "column", background: "#fff" }}>
    <input aria-label={id} />
    <div data-scroll style={{ flex: 1, minHeight: 0, overflow: "auto" }}><div style={{ height: 3000 }}>{id}</div></div>
    <iframe title={id} srcDoc="<p>frame" style={{ height: 40, width: "100%", border: 0 }} onLoad={() => add(w.loads, id)} />
  </div>;
};
w.fill = (id: string) => { const root = document.querySelector(`[data-panel="${id}"]`)!; (root.querySelector("input") as any).value = "typed"; root.querySelector("[data-scroll]")!.scrollTop = 500; };
w.look = (id: string) => {
  const root = document.querySelector(`[data-panel="${id}"]`);
  return { inDom: !!root, text: (root?.querySelector("input") as any)?.value, scroll: root?.querySelector("[data-scroll]")?.scrollTop, loads: w.loads[id], mounts: w.mounts[id], unmounts: w.unmounts[id] ?? 0, width: root ? Math.round(root.getBoundingClientRect().width) : null };
};
