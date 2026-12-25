// Native edge group (left) and a second Dockview nested in the right edge.
import "dockview-react/dist/styles/dockview.css";
import { DockviewReact, themeLight } from "dockview-react";
import { createRoot } from "react-dom/client";
import { Text } from "./panel";
const w = window as any;
const Nested = () => <DockviewReact theme={themeLight} components={{ text: Text }} onReady={({ api }) => {
  w.inner = api;
  api.addPanel({ id: "r1", component: "text" });
  api.addPanel({ id: "r2", component: "text", position: { referencePanel: "r1", direction: "below" } });
  api.addPanel({ id: "r3", component: "text", position: { referencePanel: "r2", direction: "below" } });
}} />;
createRoot(document.getElementById("root")!).render(<div style={{ height: "100%" }}><DockviewReact theme={themeLight} components={{ text: Text, nested: Nested }} onReady={({ api }) => {
  w.dock = api;
  api.addPanel({ id: "ws", component: "text" });
  api.addEdgeGroup("left", { id: "left", initialSize: 280 });
  for (const id of ["a", "b"]) api.addPanel({ id, component: "text", position: { referenceGroup: "left" } });
  const right = api.addEdgeGroup("right", { id: "right", initialSize: 280 });
  api.addPanel({ id: "host", component: "nested", position: { referenceGroup: "right" } });
  api.getPanel("host")!.group.header.hidden = true;
  void right;
}} /></div>);
