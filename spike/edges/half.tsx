// R4: how far into a group a drop counts as "a half", set with `dropOverlayModel`.
import "dockview-react/dist/styles/dockview.css";
import { DockviewReact, themeLight } from "dockview-react";
import { createRoot } from "react-dom/client";
const value = Number(new URLSearchParams(location.search).get("size") ?? 0);
const Box = () => <div>box</div>;
createRoot(document.getElementById("root")!).render(<div style={{ height: "100%" }}><DockviewReact theme={themeLight} components={{ box: Box }}
  dropOverlayModel={value ? () => ({ activationSize: { type: "percentage", value }, size: { type: "percentage", value: 50 } }) : undefined}
  onReady={({ api }) => {
    api.addPanel({ id: "a", component: "box" });
    api.addPanel({ id: "b", component: "box" });
    api.addPanel({ id: "c", component: "box", position: { direction: "right" } });
    api.onWillShowOverlay((event) => { if (event.kind === "content") (window as any).last = event.position; });
  }} /></div>);
