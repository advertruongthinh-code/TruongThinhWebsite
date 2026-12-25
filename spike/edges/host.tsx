// Recommended shape: the OUTER Dockview holds the edge groups as ordinary grid groups around one locked "centre" group,
// and the centre panel hosts the INNER Dockview (workspace). Free modules only.
import "dockview-react/dist/styles/dockview.css";
import "./host.css";
import { DockviewReact, themeLight, type DockviewApi } from "dockview-react";
import { createRoot } from "react-dom/client";
import { Text } from "./panel";
import { dragToHide, hotZone } from "./sash";
const w = window as any;

const Workspace = () => <DockviewReact theme={themeLight} dndEdges={false} components={{ text: Text }} onReady={({ api }) => {
  w.inner = api;
  api.addPanel({ id: "m1", component: "text", renderer: "always", minimumWidth: 320, minimumHeight: 200 });
  api.addPanel({ id: "m2", component: "text", renderer: "always", minimumWidth: 320, minimumHeight: 200, position: { referencePanel: "m1", direction: "right" } });
  dragToHide(api, { min: (_, wide) => (wide ? 320 : 200), hide: (groups, [to]) => groups.forEach((g) => mergeInto(g, to)) });
}} />;
const mergeInto = (from: any, to: any) => { const keep = to.activePanel; [...from.panels].forEach((p: any) => p.api.moveTo({ group: to, skipSetActive: true })); keep?.api.setActive(); };

export const edgeOf = (api: DockviewApi, group: any): "left" | "right" | "bottom" | "centre" => {
  if (group.panels.some((p: any) => p.id === "centre")) return "centre";
  const box = group.element.getBoundingClientRect(), mid = api.getPanel("centre")!.group.element.getBoundingClientRect();
  return box.right <= mid.left + 1 ? "left" : box.left >= mid.right - 1 ? "right" : "bottom";
};
w.edgeOf = edgeOf;
const RAIL = 44;

createRoot(document.getElementById("root")!).render(<div id="frame" style={{ height: "100%", position: "relative", display: "flex" }}><div id="rail" style={{ width: 0, background: "#eee" }} /><div style={{ flex: 1, minWidth: 0 }}><DockviewReact theme={themeLight} dndEdges={false}
  components={{ text: Text, workspace: Workspace }} onReady={({ api }) => {
    w.dock = api;
    api.addPanel({ id: "centre", component: "workspace", renderer: "always" });
    const centre = api.getPanel("centre")!.group;
    centre.header.hidden = true;
    centre.locked = "no-drop-target";
    const add = (id: string, position: any, size: any = {}) => api.addPanel({ id, component: "text", position, ...size });
    add("bot1", { referenceGroup: centre, direction: "below" }, { initialHeight: 200 });
    add("bot2", { referencePanel: "bot1" });
    add("l1", { direction: "left" }, { initialWidth: 280 });
    for (const id of ["l2", "l3", "l4"]) add(id, { referencePanel: "l1" });
    add("rt1", { direction: "right" }, { initialWidth: 380 });
    // left splits only top/bottom, bottom only left/right, at most 3 groups; the right edge never splits
    api.onWillShowOverlay((event: any) => {
      if (event.position === "center" || !event.group) return;
      const edge = edgeOf(api, event.group), count = api.groups.filter((g) => edgeOf(api, g) === edge).length;
      const ok = count < 3 && (edge === "left" ? ["top", "bottom"] : edge === "bottom" ? ["left", "right"] : []).includes(event.position);
      if (!ok) event.preventDefault();
    });
    const edge = (name: string) => api.groups.filter((g) => edgeOf(api, g) === name);
    // An open edge is pinned (min = max) so window resizes and other sashes leave it alone.
    const lock = () => {
      api.getPanel("centre")!.group.api.setConstraints({ minimumWidth: 320, minimumHeight: 200 });
      for (const g of api.groups) {
        const name = edgeOf(api, g), { offsetWidth: x, offsetHeight: y } = g.element;
        if (!g.api.isVisible) { g.api.setConstraints(name === "bottom" ? { minimumWidth: 170 } : { minimumHeight: 120 }); continue; }
        if (name === "bottom") g.api.setConstraints({ minimumHeight: y, maximumHeight: y, minimumWidth: 170 });
        else if (name !== "centre") g.api.setConstraints({ minimumWidth: x, maximumWidth: x, minimumHeight: 120 });
      }
    };
    const rail = document.getElementById("rail")!;
    w.setEdge = (name: string, state: "open" | "strip" | "off") => {
      if (name === "left") rail.style.width = state === "strip" ? `${RAIL}px` : "0";
      // show in the reverse order of hiding: each hidden group handed its room on, so this is what restores the stack's sizes
      const groups = edge(name).sort((a, b) => (a.element.compareDocumentPosition(b.element) & 4 ? -1 : 1));
      (state === "open" ? groups.reverse() : groups).forEach((g) => g.api.setVisible(state === "open"));
      if (state !== "off") document.querySelector(`.tt-zone-${name}`)?.remove();
      else hotZone(document.getElementById("frame")!, name as any, () => w.setEdge(name, "open"), () => sashOf(name));
    };
    const sashOf = (name: string) => {
      let view = edge(name)[0].element.closest(".dv-view") as HTMLElement;
      const vertical = name === "bottom";
      while (view.parentElement!.parentElement!.classList.contains(vertical ? "dv-horizontal" : "dv-vertical")) view = view.parentElement!.closest(".dv-view") as HTMLElement;
      const index = [...view.parentElement!.children].indexOf(view) - (name === "left" ? 0 : 1);
      return view.parentElement!.parentElement!.querySelector(":scope > .dv-sash-container")!.children[index] as HTMLElement;
    };
    Object.assign(w, { edge, lock, sashOf });
    dragToHide(api, {
      min: (groups, wide) => ({ left: wide ? 200 : 120, right: 280, bottom: wide ? 170 : 120, centre: wide ? 320 : 200 })[edgeOf(api, groups.find((g) => edgeOf(api, g) === "centre") ?? groups[0])],
      hideable: (groups) => groups.every((g) => edgeOf(api, g) !== "centre"),
      hide: (groups, [to], wide, pointer) => {
        const name = edgeOf(api, groups[0]);
        if (edgeOf(api, to) === name) return groups.forEach((g) => mergeInto(g, to));
        const gap = name === "left" ? pointer.clientX : name === "right" ? innerWidth - pointer.clientX : innerHeight - pointer.clientY;
        w.setEdge(name, gap <= 20 ? "off" : "strip");
      },
      settled: lock,
    });
    // adding a column takes room from its neighbours, so pin every edge once all exist; pinning is also how to size an edge
    const pin = (name: string, px: number) => edge(name).forEach((g) => g.api.setConstraints(name === "bottom" ? { minimumHeight: px, maximumHeight: px } : { minimumWidth: px, maximumWidth: px }));
    pin("left", 280); pin("right", 380); pin("bottom", 200); lock();
    w.pin = pin;
  }} /></div></div>);
