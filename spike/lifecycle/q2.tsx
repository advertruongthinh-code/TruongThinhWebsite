// Vanilla dock driven by the real src/admin/dock-tools.js (same calls as editor.js), then its JSON loaded in DockviewReact.
import "./app.css";
import { createDockview, DockviewReact, themeLight } from "dockview-react";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { dockOptions, EDGE_SIZE, setupDockTools } from "../../src/admin/dock-tools.js";

const w = window as any;
const PANELS: Record<string, string> = { preview: "Bài", accounts: "Tài khoản", content: "Nội dung", media: "Media", props: "Thuộc tính", drafts: "Nháp", missing: "Còn thiếu", log: "Nhật ký" };
const EDGE = { left: ["content", "media"], right: ["props", "drafts"], bottom: ["missing", "log"] } as const;

w.makeSaved = async () => {
  const host = document.createElement("div");
  host.style.cssText = "position:absolute;inset:0";
  document.body.append(host);
  let tools: any;
  const dock = createDockview(host, { theme: themeLight, createComponent: () => ({ element: document.createElement("div"), init() {} }), createRightHeaderActionComponent: (group: any) => tools.headerActions(group), ...dockOptions({ icons: {} }) } as any);
  tools = setupDockTools(dock, host, { isWorkspace: (p: any) => ["preview", "accounts"].includes(p.api.component) } as any);
  const add = (id: string, position?: any) => dock.addPanel({ id, component: id, title: PANELS[id], position });
  add("preview"); add("accounts", { referencePanel: "preview" });
  for (const [side, ids] of Object.entries(EDGE)) {
    const group = tools.ensureEdge(side, { size: (EDGE_SIZE as any)[side] });
    for (const id of ids) add(id, { referenceGroup: group.id });
    if (side === "bottom") group.api.collapse();
  }
  tools.start();
  dock.getPanel("accounts")!.api.updateParameters({ pinned: true }); // what setPinned() does
  await new Promise((done) => setTimeout(done, 600));
  const saved = JSON.stringify(dock.toJSON()); // editor.js writes this string to localStorage["tt-cms-layout"]
  dock.dispose(); host.remove();
  return saved;
};
const Panel = ({ api }: any) => <p>{api.id}</p>;
function ReactTab({ api, params }: any) {
  const [pinned, setPinned] = useState(Boolean(params.pinned));
  return <button className="react-tab" data-id={api.id} data-pinned={String(Boolean(params.pinned))} data-local={String(pinned)} onClick={() => setPinned(!pinned)}>{api.title}</button>;
}
const all = Object.fromEntries(Object.keys(PANELS).map((id) => [id, Panel]));
w.mountReact = (withTab: boolean) => createRoot(document.getElementById("root")!).render(<div style={{ height: "100%" }}>
  <DockviewReact theme={themeLight} components={all} {...(withTab ? { tabComponents: { tab: ReactTab } } : {})} onReady={({ api }) => { w.dock = api; }} /></div>);
