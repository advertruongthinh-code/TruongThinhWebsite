// The only table of CMS panels (cms-layout R2, R3): drop rules, menus, the left strip, the peek card, the tab lists, the watermark
// and the default layout all read it. Row order is the tab order of the default layout.
import type { IconName } from "../ui/icons.ts";

/** left: the whole CMS. right: the record on screen (R3). */
export type Edge = "left" | "right";
export const EDGES: readonly Edge[] = ["left", "right"];
export const EDGE_NAMES: Record<Edge, string> = { left: "Mép trái", right: "Mép phải" };

export interface Panel {
  id: string;
  /** main: workspace or its own window. edge: an edge group. */
  kind: "main" | "edge";
  /** The one edge of an edge panel. */
  edge: Edge | null;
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
  ({ id, kind: "main", edge: null, popout, single, reload, peek: false, icon, title });
const edge = (id: string, title: string, icon: IconName, side: Edge, peek = false): Panel =>
  ({ id, kind: "edge", edge: side, popout: false, single: true, reload: false, peek, icon, title });

// `compare` (So sánh) gets its row together with the release command (R2).
export const PANELS: readonly Panel[] = [
  main("record", "Bài", "file-text", { popout: true, single: false, reload: true }),
  main("viewport", "Viewport", "monitor", { popout: true, single: false, reload: true }),
  main("media-manager", "Media", "images", { popout: true, reload: true }),
  main("settings", "Cài đặt", "settings"),
  edge("content", "Nội dung", "list", "left", true),
  edge("media-picker", "Media chọn nhanh", "image", "left"),
  edge("drafts", "Nháp", "pencil", "left", true),
  edge("status", "Trạng thái", "activity", "left"),
  edge("log", "Nhật ký", "history", "left"),
  edge("trash", "Thùng rác", "trash-2", "left", true),
  edge("props", "Thuộc tính", "sliders-horizontal", "right"),
  edge("checks", "Kiểm tra hiển thị", "circle-alert", "right"),
];

/** The row of a panel type (Dockview's `contentComponent`); any value may come in. */
export const panelOf = (id: unknown): Panel | undefined => PANELS.find((panel) => panel.id === id);
/** A tab that shows a record: the right edge is only there with one on screen (R5). */
export const showsRecord = (id: unknown): boolean => id === "record" || id === "viewport";
