// Three columns: who gives room when the A|B sash moves by Dockview's sash, or by the size API an own separator would call.
import "dockview-react/dist/styles/dockview.css";
import { DockviewReact, themeLight } from "dockview-react";
import { createRoot } from "react-dom/client";
import { Text } from "./panel";
createRoot(document.getElementById("root")!).render(<div style={{ height: "100%" }}><DockviewReact theme={themeLight} components={{ text: Text }} onReady={({ api }) => {
  (window as any).dock = api;
  for (const id of ["A", "B", "C"]) api.addPanel({ id, component: "text", minimumWidth: 200, position: { direction: "right" } });
  api.addEdgeGroup("left", { id: "zero", initialSize: 240, minimumSize: 0 });
  api.addPanel({ id: "edge", component: "text", position: { referenceGroup: "zero" } });
}} /></div>);
