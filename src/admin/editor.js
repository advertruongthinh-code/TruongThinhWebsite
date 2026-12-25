// The dock as it was before React (cms-editor R1, cms-dock R1 to R4): icons, default layout, the saved layout and the account
// button, on createDockview and dock-tools.js. Step D2 replaces the dock and deletes this file with dock-tools.js.
import { createDockview, themeDark, themeLight } from "dockview";
import { panelHost, panelTitles } from "./app/panel-hosts.ts";
import { dockOptions, EDGE_SIZE, edgeOf, icon, setupDockTools } from "./dock-tools.js";
import { h } from "./dom.js";

const LAYOUT_KEY = "tt-cms-layout";
// cms-dock R2: the workspace holds the preview and Tài khoản; every other panel lives in an edge group, by default here.
const WORKSPACE = new Set(["preview", "accounts"]);
const HOME_EDGE = { content: "left", media: "left", props: "right", drafts: "right", missing: "bottom", status: "bottom", log: "bottom", trash: "bottom" };
// Icons of the edge tabs (16px, stroked in currentColor).
const S = 'fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"';
const ICONS = {
  content: `<path ${S} d="M3 2.5h7l3 3v8H3zM10 2.5v3h3M5.5 8h5M5.5 10.5h5"/>`,
  media: `<rect ${S} x="2" y="3" width="12" height="10" rx="1.5"/><circle ${S} cx="6" cy="6.5" r="1.2"/><path ${S} d="M2.5 12l3.5-3.5 2.5 2.5 2-2 3 3"/>`,
  props: `<path ${S} d="M2.5 4.5h6M11.5 4.5h2M2.5 11.5h2M7.5 11.5h6"/><circle ${S} cx="10" cy="4.5" r="1.5"/><circle ${S} cx="6" cy="11.5" r="1.5"/>`,
  drafts: `<path ${S} d="M10.5 2.5l3 3L6 13H3v-3z M9 4l3 3"/>`,
  missing: `<circle ${S} cx="8" cy="8" r="5.5"/><path ${S} d="M8 5v3.5M8 10.8v.2"/>`,
  status: `<path ${S} d="M1.5 8h3l2-4.5 3 9 2-4.5h3"/>`,
  log: `<circle ${S} cx="8" cy="8" r="5.5"/><path ${S} d="M8 4.8V8l2.2 1.4"/>`,
  trash: `<path ${S} d="M2.5 4.5h11M6 4.5V3h4v1.5M4 4.5l.7 9h6.6l.7-9"/>`,
};
const ACCOUNT_ICON = '<circle cx="8" cy="8" r="7" fill="none" stroke="currentColor" stroke-width="1.2"/><circle cx="8" cy="6.3" r="2.4" fill="none" stroke="currentColor" stroke-width="1.2"/><path d="M3.6 12.8c1-1.8 2.6-2.7 4.4-2.7s3.4.9 4.4 2.7" fill="none" stroke="currentColor" stroke-width="1.2"/>';

let dock;
let tools;
let titles; // panels of the signed-in account: id -> title

// Builds the dock in `root` and returns the function that takes it down; the panels keep their host elements.
export function startDock(root, { user, onHistoryChange }) {
  titles = panelTitles(user.role);
  // The round account button at the foot of the left edge strip (cms-editor R1): everyone sees who is signed in; the owner
  // opens the Tài khoản tab in the workspace.
  const accountButton = h("button", {
    type: "button",
    className: "dock-account",
    title: user.email,
    "aria-label": `Tài khoản: ${user.email}`,
    onclick: () => titles.accounts && focusPanel("accounts"),
  });
  accountButton.append(icon(ACCOUNT_ICON));

  dock = createDockview(root, {
    theme: themeLight,
    createComponent: ({ name }) => ({ element: panelHost(name), init() {} }),
    createRightHeaderActionComponent: (group) => tools.headerActions(group),
    ...dockOptions({ icons: ICONS }),
  });
  tools = setupDockTools(dock, root, {
    isWorkspace: (panel) => WORKSPACE.has(panel.api.component),
    edgeFooter: (group) => (edgeOf(group) === "left" ? accountButton : null),
    onHistoryChange,
  });

  // A saved layout falls back to the default when it comes from the editor before the edge groups (cms-dock R2), places a
  // panel on the wrong side of the workspace/edge line, or has a panel this account may not see.
  try {
    const saved = JSON.parse(localStorage.getItem(LAYOUT_KEY));
    const inGrid = Object.values(saved?.panels ?? {}).map((panel) => panel.contentComponent);
    const edges = Object.values(saved?.edgeGroups ?? {}).flatMap((edge) => edge.group?.views ?? []).map((view) => saved.panels[view]?.contentComponent);
    if (!saved?.edgeGroups?.left || !inGrid.includes("content") || inGrid.some((id) => !Object.hasOwn(titles, id))) throw new Error("layout of another editor");
    if (edges.some((id) => WORKSPACE.has(id)) || inGrid.filter((id) => !edges.includes(id)).some((id) => !WORKSPACE.has(id))) throw new Error("panel on the wrong side");
    dock.fromJSON(saved);
  } catch {
    resetLayout();
  }
  tools.onLayoutChange(() => localStorage.setItem(LAYOUT_KEY, JSON.stringify(dock.toJSON())));
  tools.start();

  return () => {
    tools.dispose();
    dock.dispose();
    root.replaceChildren();
  };
}

export const setDockTheme = (scheme) => dock.updateOptions({ theme: scheme === "dark" ? themeDark : themeLight });
export const setPanelTitle = (id, title) => dock.getPanel(id)?.api.setTitle(title);
export const undoLayout = () => tools.undo();
export const redoLayout = () => tools.redo();
export const pinTab = () => tools.pinActive();
export const tabMenu = { isOpen: () => tools.menu.isOpen(), close: () => tools.menu.close() };

const addPanel = (id, position) => dock.addPanel({ id, component: id, title: titles[id], position });

// Default layout (cms-editor R1, cms-dock R2, R3): the workspace holds the preview; Nội dung and Media on the left edge,
// Thuộc tính and Nháp on the right, the four others on the bottom edge, collapsed. Under 1024px the side edges start
// collapsed so the workspace keeps the window.
export function resetLayout() {
  const narrow = innerWidth < 1024;
  dock.clear();
  addPanel("preview");
  for (const position of ["left", "right", "bottom"]) {
    const group = tools.ensureEdge(position, { size: EDGE_SIZE[position] });
    group.api.setSize(position === "bottom" ? { height: EDGE_SIZE[position] } : { width: EDGE_SIZE[position] });
    for (const id of Object.keys(HOME_EDGE).filter((key) => HOME_EDGE[key] === position)) addPanel(id, { referenceGroup: group.id });
    group.panels[0]?.api.setActive();
    if (position === "bottom" || narrow) group.api.collapse();
    else group.api.expand();
  }
  dock.getPanel("preview").api.setActive();
}

// Opens a panel from the Bảng menu or the account button: an edge panel comes back to its edge and opens it, a workspace
// panel becomes a tab of the active workspace group.
export function focusPanel(id) {
  let panel = dock.getPanel(id);
  if (!panel) {
    const workspace = dock.activeGroup?.api.location.type === "grid" ? dock.activeGroup : dock.groups.find((group) => group.api.location.type === "grid");
    panel = WORKSPACE.has(id)
      ? addPanel(id, workspace && { referenceGroup: workspace.id })
      : addPanel(id, { referenceGroup: tools.ensureEdge(HOME_EDGE[id], { size: EDGE_SIZE[HOME_EDGE[id]], collapsed: true }).id });
  }
  tools.reveal(panel);
}
