// The only table of CMS panels (cms-layout R2, R3): drop rules, menus, the left strip, the peek card, the tab lists, the watermark
// and the default layout all read it. Row order is the tab order of the default layout.
import type { IconName } from "../ui/icons.ts";

export type Edge = "left" | "right" | "bottom";
export const EDGES: readonly Edge[] = ["left", "right", "bottom"];
export const EDGE_NAMES: Record<Edge, string> = { left: "Mép trái", right: "Mép phải", bottom: "Mép dưới" };

export interface Panel {
  id: string;
  /** main: workspace or its own window. edge: an edge group. */
  kind: "main" | "edge";
  /** Edges that take the panel; none for a main panel. */
  edges: readonly Edge[];
  homeEdge: Edge | null;
  /** May open as its own window (R12). */
  popout: boolean;
  /** One tab at most, whose panel id is the table id. */
  single: boolean;
  /** Has "Làm mới" in its tab menu (R10). */
  reload: boolean;
  /** Shows a peek card from the strip of the left edge (R5). */
  peek: boolean;
  /** Lucide icon name (cms-ui-system R7). */
  icon: IconName;
  title: string;
}

const main = (id: string, title: string, icon: IconName, { popout = false, single = true, reload = false } = {}): Panel =>
  ({ id, kind: "main", edges: [], homeEdge: null, popout, single, reload, peek: false, icon, title });
const edge = (id: string, title: string, icon: IconName, homeEdge: Edge, others: Edge[], peek: boolean): Panel =>
  ({ id, kind: "edge", edges: [homeEdge, ...others], homeEdge, popout: false, single: true, reload: false, peek, icon, title });

// `compare` (So sánh) gets its row together with the release command (R2).
export const PANELS: readonly Panel[] = [
  main("record", "Bài", "file-text", { popout: true, single: false, reload: true }),
  main("viewport", "Viewport", "monitor", { popout: true, single: false, reload: true }),
  main("media-manager", "Media", "images", { popout: true, reload: true }),
  main("settings", "Cài đặt", "settings"),
  edge("content", "Nội dung", "list", "left", ["right"], true),
  edge("media-picker", "Media chọn nhanh", "image", "left", ["right", "bottom"], false),
  edge("props", "Thuộc tính", "sliders-horizontal", "right", ["left"], false),
  edge("drafts", "Nháp", "pencil", "right", ["left"], true),
  edge("checks", "Kiểm tra hiển thị", "circle-alert", "bottom", ["right"], false),
  edge("status", "Trạng thái", "activity", "bottom", [], false),
  edge("log", "Nhật ký", "history", "bottom", [], false),
  edge("trash", "Thùng rác", "trash-2", "bottom", ["left"], true),
];

/** The row of a panel type (Dockview's `contentComponent`); any value may come in. */
export const panelOf = (id: unknown): Panel | undefined => PANELS.find((panel) => panel.id === id);
