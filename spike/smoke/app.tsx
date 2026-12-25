import "dockview-react/dist/styles/dockview.css";
import { DockviewReact, themeLight } from "dockview-react";
import { createRoot } from "react-dom/client";
const Text = () => <input aria-label="field" />;
createRoot(document.getElementById("root")!).render(<div style={{ height: "100%" }}><DockviewReact theme={themeLight} components={{ text: Text }} onReady={({ api }) => {
  (window as any).dock = api;
  api.addPanel({ id: "a", component: "text" });
  api.addEdgeGroup("left", { id: "edge-left", initialSize: 240 });
  api.addPanel({ id: "b", component: "text", position: { referenceGroup: "edge-left" } });
}} /></div>);
