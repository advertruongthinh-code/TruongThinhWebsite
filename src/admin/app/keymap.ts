// Every shortcut of the editor in one table, and the one keydown listener that reads it. Keys on a dock tab, a strip icon or
// a sash stay in ../dock/; the preview iframe hands its Ctrl and Alt keys over (overlay.js).
export type Key = {
  id: string;
  keys: string[]; // "Ctrl" is also Cmd; modifiers in the order Ctrl, Alt, Shift
  label: string;
  enabled: (event: KeyboardEvent) => boolean;
  run: ((event: KeyboardEvent) => void) | null; // null: the browser does it
};
type Closable = { isOpen: () => boolean; close: () => void };

const typing = (event: KeyboardEvent) => (event.target as Partial<Element> | null)?.matches?.("input:not([type=radio]), textarea") ?? false;
const always = () => true;
const onTab = (event: KeyboardEvent) => Boolean((event.target as Partial<Element> | null)?.closest?.(".dv-tab"));
// Keys that a button or a menu item shows too.
export const KEYS = { save: "Ctrl+S", undo: "Ctrl+Z", undoLayout: "Ctrl+Alt+Z", redoLayout: "Ctrl+Alt+Y" };

/** Keys of the preview canvas (cms-keymap R2), which its buttons and menus show too. They run while the canvas itself has the focus. */
export const CANVAS_KEYS = {
  zoomIn: "+", zoomOut: "-", fit: "Shift+1", fitPicked: "Shift+2", full: "Shift+0", rows: "Shift+H", columns: "Shift+V", next: "]", previous: "[", rotate: "R", add: "N",
  nav: "M", frame: "V", lasso: "L", hand: "H", all: "Ctrl+A", remove: "Delete", open: "Enter", none: "Esc",
} as const;
export type CanvasCommands = Record<keyof typeof CANVAS_KEYS, () => void>;
const CANVAS_LABELS: Record<keyof typeof CANVAS_KEYS, string> = {
  zoomIn: "Zoom vào", zoomOut: "Zoom ra", fit: "Vừa khung", fitPicked: "Vừa vùng chọn", full: "Zoom 100%", rows: "Xếp ngang theo nhóm thiết bị", columns: "Xếp dọc theo nhóm thiết bị",
  next: "Viewport kế tiếp", previous: "Viewport trước", rotate: "Xoay các viewport trong vùng chọn", add: "Thêm viewport", nav: "Ẩn hoặc hiện cụm điều hướng và minimap",
  frame: "Công cụ chọn bằng khung", lasso: "Công cụ chọn bằng lasso", hand: "Công cụ kéo canvas", all: "Chọn mọi viewport", remove: "Bỏ các viewport trong vùng chọn", open: "Mở viewport chính thành panel", none: "Bỏ chọn",
};
const onCanvas = (event: KeyboardEvent) => (event.target as Partial<Element> | null)?.matches?.(".canvas") ?? false;

/** Keys of dock commands that tooltips, tab menus and the empty workspace show too. */
export const DOCK_KEYS = { tabs: "Ctrl+P", left: "Ctrl+B", right: "Ctrl+Alt+B", settings: "Ctrl+,", pin: "Ctrl+Shift+Enter", maximize: "Ctrl+Alt+M" } as const;

// The first enabled entry wins, so the order of the Esc entries is the order things close in.
export function keymap(on: {
  dialogOpen: () => boolean;
  peek: Closable; // the card of a strip icon
  maximized: Closable;
  maximize: () => void;
  switchEdge: (edge: "left" | "right") => void;
  openSettings: () => void;
  save: () => void;
  undo: () => void;
  undoLayout: () => void;
  redoLayout: () => void;
  pinTab: () => void;
  findTab: () => void;
  moveTab: (target: EventTarget | null, step: 1 | -1) => void;
  rowMove: (target: EventTarget | null) => ((step: number) => void) | undefined; // what moves the focused row of the Nội dung panel
  canvas: CanvasCommands & { picked: () => boolean };
}): Key[] {
  return [
    { id: "dialog.close", keys: ["Esc"], label: "Đóng hộp thoại", enabled: on.dialogOpen, run: null }, // the browser closes a modal dialog
    { id: "peek.close", keys: ["Esc"], label: "Đóng thẻ nổi của dải", enabled: on.peek.isOpen, run: on.peek.close },
    ...(Object.keys(CANVAS_KEYS) as (keyof typeof CANVAS_KEYS)[]).map((name) => ({
      id: `canvas.${name}`, keys: name === "zoomIn" ? ["+", "Shift++", "="] : [CANVAS_KEYS[name]], label: CANVAS_LABELS[name],
      enabled: (event: KeyboardEvent) => onCanvas(event) && (name !== "none" || on.canvas.picked()), run: on.canvas[name],
    })),
    { id: "group.restore", keys: ["Esc"], label: "Trả group đang phóng to về cỡ cũ", enabled: (event) => !typing(event) && on.maximized.isOpen(), run: on.maximized.close },
    // Always taken, so the browser never offers to save the page; behind a dialog it does nothing.
    { id: "record.save", keys: [KEYS.save], label: "Lưu", enabled: always, run: () => { if (!on.dialogOpen()) on.save(); } },
    { id: "record.undo", keys: [KEYS.undo, "Ctrl+Shift+Z"], label: "Hoàn tác nội dung", enabled: (event) => !typing(event), run: on.undo },
    { id: "layout.undo", keys: [KEYS.undoLayout], label: "Hoàn tác bố cục", enabled: always, run: on.undoLayout },
    { id: "layout.redo", keys: [KEYS.redoLayout, "Ctrl+Alt+Shift+Z"], label: "Làm lại bố cục", enabled: always, run: on.redoLayout },
    { id: "edge.left", keys: [DOCK_KEYS.left], label: "Thu hoặc mở mép trái", enabled: always, run: () => on.switchEdge("left") },
    { id: "edge.right", keys: [DOCK_KEYS.right], label: "Thu hoặc mở mép phải", enabled: always, run: () => on.switchEdge("right") },
    { id: "settings.open", keys: [DOCK_KEYS.settings], label: "Mở Cài đặt", enabled: always, run: on.openSettings },
    { id: "group.maximize", keys: [DOCK_KEYS.maximize], label: "Phóng to group, trả group về cỡ cũ", enabled: always, run: on.maximize },
    { id: "tab.pin", keys: [DOCK_KEYS.pin], label: "Ghim, bỏ ghim tab", enabled: always, run: on.pinTab },
    { id: "tab.find", keys: [DOCK_KEYS.tabs], label: "Chuyển tab nhanh", enabled: always, run: () => { if (!on.dialogOpen()) on.findTab(); } }, // always taken: the browser would print
    { id: "tab.left", keys: ["Ctrl+Shift+ArrowLeft"], label: "Dời tab sang trái", enabled: onTab, run: ({ target }) => on.moveTab(target, -1) },
    { id: "tab.right", keys: ["Ctrl+Shift+ArrowRight"], label: "Dời tab sang phải", enabled: onTab, run: ({ target }) => on.moveTab(target, 1) },
    { id: "row.menu", keys: ["ContextMenu", "Shift+F10"], label: "Mở menu của dòng", enabled: always, run: null }, // the browser sends `contextmenu` to the row
    { id: "row.up", keys: ["Alt+ArrowUp", "Alt+Shift+ArrowUp"], label: "Đưa dòng lên", enabled: ({ target }) => Boolean(on.rowMove(target)), run: ({ target }) => on.rowMove(target)!(-1) },
    { id: "row.down", keys: ["Alt+ArrowDown", "Alt+Shift+ArrowDown"], label: "Đưa dòng xuống", enabled: ({ target }) => Boolean(on.rowMove(target)), run: ({ target }) => on.rowMove(target)!(1) },
  ];
}

// Shift with a digit, and the brackets, go by the place of the key: what they type changes with the keyboard and the input method (R1).
const PLACES: Record<string, string> = { BracketLeft: "[", BracketRight: "]" };
export function chordOf(event: KeyboardEvent) {
  const placed = event.shiftKey && /^Digit\d$/.test(event.code) ? event.code.slice(5) : PLACES[event.code];
  const name = placed ?? (event.key === "Escape" ? "Esc" : event.key.length === 1 ? event.key.toUpperCase() : event.key);
  return [(event.ctrlKey || event.metaKey) && "Ctrl", event.altKey && "Alt", event.shiftKey && "Shift", name].filter(Boolean).join("+");
}

export function handleKey(table: Key[], event: KeyboardEvent) {
  if (!event.key || event.isComposing || event.keyCode === 229) return; // no key: autofill; else it belongs to the input method (Telex, VNI)
  const chord = chordOf(event);
  const entry = table.find(({ keys, enabled }) => keys.includes(chord) && enabled(event));
  if (!entry?.run) return;
  event.preventDefault();
  entry.run(event);
}

export function listenKeys(table: Key[]) {
  const listener = (event: KeyboardEvent) => handleKey(table, event);
  document.addEventListener("keydown", listener);
  return () => document.removeEventListener("keydown", listener);
}
