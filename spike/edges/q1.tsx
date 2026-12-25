import "dockview-react/dist/styles/dockview.css";
import { DockviewReact, themeLight } from "dockview-react";
import { createRoot } from "react-dom/client";
import { Text } from "./panel";
createRoot(document.getElementById("root")!).render(<div style={{ height: "100%" }}><DockviewReact theme={themeLight} components={{ text: Text }} onReady={({ api }) => {
  (window as any).dock = api;
  api.addPanel({ id: "ws", component: "text" });
  api.addPanel({ id: "ws2", component: "text", position: { direction: "right" } });
  for (const [side, renderer] of [["left", "onlyWhenVisible"], ["right", "always"]] as const) {
    api.addEdgeGroup(side, { id: `edge-${side}`, initialSize: 280, minimumSize: 200, maximumSize: 560 });
    api.addPanel({ id: side, component: "text", renderer, position: { referenceGroup: `edge-${side}` } });
  }
}} /></div>);
