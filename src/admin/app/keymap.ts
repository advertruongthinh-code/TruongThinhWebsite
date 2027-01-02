// Every shortcut of the editor in one table, and the one keydown listener that reads it. Keys on a dock tab, a strip icon or
// a sash stay in ../dock/; the preview iframe hands its Ctrl and Alt keys over (overlay.js).
/** Where a key works (cms-keymap R1), in the order that decides between two rows of the same key. */
export const ZONES = ["float", "canvas", "shown", "tab", "list", "record", "workspace", "always"] as const;
export const KEY_GROUPS = ["Chung", "Soạn", "Bố cục", "Canvas"] as const;
export type Key = {
  id: string;
  group: (typeof KEY_GROUPS)[number];
  when: (typeof ZONES)[number];
  keys: string[]; // "Ctrl" is also Cmd; modifiers in the order Ctrl, Alt, Shift
  /** What the table of shortcuts writes for `keys`, where they hold spellings of one key or the row is a use of the pointer. */
  shown?: string[];
  label: string;
  enabled: (event: KeyboardEvent) => boolean;
  run: ((event: KeyboardEvent) => void) | null; // null: the browser does it
};
type Closable = { isOpen: () => boolean; close: () => void };

const typing = (event: KeyboardEvent) => (event.target as Partial<Element> | null)?.matches?.("input:not([type=radio], [type=checkbox], [type=range]), select, textarea, [contenteditable]") ?? false;
const always = () => true;
const onTab = (event: KeyboardEvent) => Boolean((event.target as Partial<Element> | null)?.closest?.(".dv-tab"));
// Keys that a button or a menu item shows too.
export const KEYS = { save: "Ctrl+S", undo: "Ctrl+Z", undoLayout: "Ctrl+Alt+Z", redoLayout: "Ctrl+Alt+Y" };

/** Keys of the preview canvas (cms-keymap R2), which its buttons and menus show too. */
export const CANVAS_KEYS = {
  zoomIn: "+", zoomOut: "-", fit: "Shift+1", fitPicked: "Shift+2", full: "Shift+0", rows: "Shift+H", columns: "Shift+V", next: "]", previous: "[", rotate: "R", add: "N",
  minimap: "M", frame: "V", lasso: "L", hand: "H", all: "Ctrl+A", remove: "Delete", open: "Enter", none: "Esc",
} as const;
export type CanvasCommands = Record<keyof typeof CANVAS_KEYS, () => void>;
const CANVAS_LABELS: Record<keyof typeof CANVAS_KEYS, string> = {
  zoomIn: "Zoom vào", zoomOut: "Zoom ra", fit: "Vừa khung", fitPicked: "Vừa vùng chọn", full: "Zoom 100%", rows: "Xếp ngang theo nhóm thiết bị", columns: "Xếp dọc theo nhóm thiết bị",
  next: "Viewport kế tiếp", previous: "Viewport trước", rotate: "Xoay các viewport trong vùng chọn", add: "Thêm viewport", minimap: "Ẩn hoặc hiện minimap",
  frame: "Công cụ chọn bằng khung", lasso: "Công cụ chọn bằng lasso", hand: "Công cụ kéo canvas", all: "Chọn mọi viewport", remove: "Bỏ các viewport trong vùng chọn", open: "Mở viewport chính thành panel", none: "Bỏ chọn",
};
const onCanvas = (event: KeyboardEvent) => (event.target as Partial<Element> | null)?.matches?.(".canvas") ?? false;
// These take away, open or pick, and mean something else on a button, a tab or a page: they wait for the focus of the canvas itself.
const FOCUSED: (keyof typeof CANVAS_KEYS)[] = ["all", "remove", "open", "none"];
const hasOwnKeys = (event: KeyboardEvent) => Boolean((event.target as Partial<Element> | null)?.closest?.("[popover], .crop"));

/** Keys of dock commands that tooltips, tab menus and the empty workspace show too. */
export const DOCK_KEYS = { tabs: "Ctrl+P", left: "Ctrl+B", right: "Ctrl+Alt+B", edges: "Ctrl+\\", settings: "Ctrl+,", shortcuts: "Ctrl+/", pin: "Ctrl+Shift+Enter", maximize: "Ctrl+Alt+M", close: "Ctrl+Alt+W" } as const;

// The first enabled entry wins, so the order of the Esc entries is the order things close in.
export function keymap(on: {
  dialogOpen: () => boolean;
  peek: Closable; // the card of a strip icon
  maximized: Closable;
  maximize: () => void;
  switchEdge: (edge: "left" | "right") => void;
  switchEdges: () => void; // both
  openSettings: () => void;
  save: () => void;
  undo: () => void;
  redo: () => void;
  undoLayout: () => void;
  redoLayout: () => void;
  pinTab: () => void;
  closeTab: () => void;
  findTab: () => void;
  showKeys: () => void; // opens and closes the table of shortcuts
  findRecord: () => void; // the search field of the Nội dung panel
  stepArea: (step: 1 | -1) => void; // top bar, left edge, workspace, right edge
  moveTab: (target: EventTarget | null, step: 1 | -1) => void;
  rowMove: (target: EventTarget | null) => ((step: number) => void) | undefined; // what moves the focused row of the Nội dung panel
  rowStep: (target: EventTarget | null) => ((step: number) => void) | undefined; // what goes from the focused row to its neighbour
  rowTurn: (target: EventTarget | null) => ((into: boolean) => void) | undefined; // what goes into the branch of the focused row, or out of it
  canvas: CanvasCommands & { picked: () => boolean; shown: () => boolean }; // `shown`: the canvas of the record in hand is on screen
}): Key[] {
  const inDialog = (run: () => void) => () => { if (!on.dialogOpen()) run(); };
  const shownOnly = (id: string, group: Key["group"], label: string, shown: string): Key => ({ id, group, when: "canvas", keys: [], shown: [shown], label, enabled: () => false, run: null });
  const onRow = ({ target }: KeyboardEvent) => Boolean(on.rowStep(target));
  const movable = ({ target }: KeyboardEvent) => Boolean(on.rowMove(target));
  return [
    { id: "dialog.close", group: "Chung", when: "float", keys: ["Esc"], label: "Đóng hộp thoại", enabled: on.dialogOpen, run: null }, // the browser closes a modal dialog
    { id: "peek.close", group: "Chung", when: "float", keys: ["Esc"], label: "Đóng thẻ nổi của dải", enabled: on.peek.isOpen, run: on.peek.close },
    ...(Object.keys(CANVAS_KEYS) as (keyof typeof CANVAS_KEYS)[]).map((name): Key => ({
      id: `canvas.${name}`, group: "Canvas", when: FOCUSED.includes(name) ? "canvas" : "shown", keys: name === "zoomIn" ? ["+", "Shift++", "="] : [CANVAS_KEYS[name]], shown: [CANVAS_KEYS[name]], label: CANVAS_LABELS[name],
      enabled: (event: KeyboardEvent) => (FOCUSED.includes(name) ? onCanvas(event) && (name !== "none" || on.canvas.picked()) : !typing(event) && !hasOwnKeys(event) && !on.dialogOpen() && on.canvas.shown()),
      run: on.canvas[name],
    })),
    shownOnly("canvas.wheel", "Canvas", "Zoom theo con trỏ", "Ctrl+lăn chuột"),
    shownOnly("canvas.space", "Canvas", "Kéo canvas tạm thời", "Giữ Space"),
    shownOnly("canvas.arrows", "Canvas", "Dời vùng nhìn", "Mũi tên"),
    shownOnly("canvas.press", "Canvas", "Thêm hoặc bớt một viewport khỏi vùng chọn", "Shift+bấm"),
    shownOnly("canvas.alt", "Canvas", "Tắt bắt dính khi kéo", "Giữ Alt"),
    { id: "group.restore", group: "Bố cục", when: "workspace", keys: ["Esc"], label: "Trả group đang phóng to về cỡ cũ", enabled: (event) => !typing(event) && on.maximized.isOpen(), run: on.maximized.close },
    // Always taken, so the browser never offers to save the page; behind a dialog it does nothing.
    { id: "record.save", group: "Soạn", when: "record", keys: [KEYS.save], label: "Lưu", enabled: always, run: inDialog(on.save) },
    { id: "record.undo", group: "Soạn", when: "record", keys: [KEYS.undo], label: "Hoàn tác nội dung", enabled: (event) => !typing(event), run: on.undo },
    { id: "record.redo", group: "Soạn", when: "record", keys: ["Ctrl+Shift+Z", "Ctrl+Y"], label: "Làm lại nội dung", enabled: (event) => !typing(event), run: on.redo },
    // Of the text that is being typed (panels/props/words.ts): there Ctrl+B is not the key of the left edge.
    ...[["Đậm", "Ctrl+B"], ["Nghiêng", "Ctrl+I"], ["Gạch chân", "Ctrl+U"], ["Tới các nút chữ", "Alt+F10"]].map(([label, chord]): Key => ({ id: `text.${chord.at(-1)}`, group: "Soạn", when: "record", keys: [], shown: [chord], label: `${label}, khi đang gõ chữ ${chord === "Alt+F10" ? "ở Thuộc tính" : "nhận nó"}`, enabled: () => false, run: null })),
    { id: "record.find", group: "Soạn", when: "always", keys: ["Ctrl+Shift+E"], label: "Tìm trong panel Nội dung", enabled: always, run: inDialog(on.findRecord) },
    { id: "layout.undo", group: "Bố cục", when: "always", keys: [KEYS.undoLayout], label: "Hoàn tác bố cục", enabled: always, run: on.undoLayout },
    { id: "layout.redo", group: "Bố cục", when: "always", keys: [KEYS.redoLayout, "Ctrl+Alt+Shift+Z"], label: "Làm lại bố cục", enabled: always, run: on.redoLayout },
    { id: "edge.left", group: "Bố cục", when: "always", keys: [DOCK_KEYS.left], label: "Thu hoặc mở mép trái", enabled: always, run: () => on.switchEdge("left") },
    { id: "edge.right", group: "Bố cục", when: "always", keys: [DOCK_KEYS.right], label: "Thu hoặc mở mép phải", enabled: always, run: () => on.switchEdge("right") },
    { id: "edges", group: "Bố cục", when: "always", keys: [DOCK_KEYS.edges], label: "Ẩn cả hai mép, trả hai mép về như trước", enabled: always, run: on.switchEdges },
    { id: "settings.open", group: "Chung", when: "always", keys: [DOCK_KEYS.settings], label: "Mở Cài đặt", enabled: always, run: on.openSettings },
    { id: "keys.open", group: "Chung", when: "always", keys: [DOCK_KEYS.shortcuts], label: "Bảng phím tắt", enabled: always, run: on.showKeys },
    { id: "area.next", group: "Chung", when: "always", keys: ["F6"], label: "Sang vùng kế tiếp của CMS", enabled: always, run: inDialog(() => on.stepArea(1)) },
    { id: "area.previous", group: "Chung", when: "always", keys: ["Shift+F6"], label: "Về vùng trước", enabled: always, run: inDialog(() => on.stepArea(-1)) },
    { id: "group.maximize", group: "Bố cục", when: "workspace", keys: [DOCK_KEYS.maximize], label: "Phóng to group, trả group về cỡ cũ", enabled: always, run: on.maximize },
    { id: "tab.pin", group: "Bố cục", when: "workspace", keys: [DOCK_KEYS.pin], label: "Ghim, bỏ ghim tab", enabled: always, run: on.pinTab },
    { id: "tab.close", group: "Bố cục", when: "workspace", keys: [DOCK_KEYS.close], label: "Đóng tab đang chọn", enabled: always, run: inDialog(on.closeTab) },
    { id: "tab.delete", group: "Bố cục", when: "tab", keys: ["Delete", "Backspace"], label: "Đóng tab đang có focus", enabled: onTab, run: null }, // Dockview does it, ../dock/Dock.tsx says which tabs
    { id: "tab.find", group: "Chung", when: "always", keys: [DOCK_KEYS.tabs], label: "Chuyển tab nhanh", enabled: always, run: inDialog(on.findTab) }, // always taken: the browser would print
    { id: "tab.left", group: "Bố cục", when: "tab", keys: ["Ctrl+Shift+ArrowLeft"], label: "Dời tab sang trái", enabled: onTab, run: ({ target }) => on.moveTab(target, -1) },
    { id: "tab.right", group: "Bố cục", when: "tab", keys: ["Ctrl+Shift+ArrowRight"], label: "Dời tab sang phải", enabled: onTab, run: ({ target }) => on.moveTab(target, 1) },
    { id: "row.menu", group: "Soạn", when: "list", keys: ["ContextMenu", "Shift+F10"], label: "Mở menu của dòng", enabled: always, run: null }, // the browser sends `contextmenu` to the row
    { id: "row.next", group: "Soạn", when: "list", keys: ["ArrowDown"], label: "Dòng kế tiếp", enabled: onRow, run: ({ target }) => on.rowStep(target)!(1) },
    { id: "row.previous", group: "Soạn", when: "list", keys: ["ArrowUp"], label: "Dòng trước", enabled: onRow, run: ({ target }) => on.rowStep(target)!(-1) },
    { id: "row.first", group: "Soạn", when: "list", keys: ["Home"], label: "Dòng đầu", enabled: onRow, run: ({ target }) => on.rowStep(target)!(-Infinity) },
    { id: "row.last", group: "Soạn", when: "list", keys: ["End"], label: "Dòng cuối", enabled: onRow, run: ({ target }) => on.rowStep(target)!(Infinity) },
    { id: "row.into", group: "Soạn", when: "list", keys: ["ArrowRight"], label: "Mở nhánh, rồi vào dòng con", enabled: ({ target }) => Boolean(on.rowTurn(target)), run: ({ target }) => on.rowTurn(target)!(true) },
    { id: "row.out", group: "Soạn", when: "list", keys: ["ArrowLeft"], label: "Đóng nhánh, hoặc về dòng cha", enabled: ({ target }) => Boolean(on.rowTurn(target)), run: ({ target }) => on.rowTurn(target)!(false) },
    { id: "row.up", group: "Soạn", when: "list", keys: ["Alt+ArrowUp", "Alt+Shift+ArrowUp"], label: "Đưa dòng lên", enabled: movable, run: ({ target }) => on.rowMove(target)!(-1) },
    { id: "row.down", group: "Soạn", when: "list", keys: ["Alt+ArrowDown", "Alt+Shift+ArrowDown"], label: "Đưa dòng xuống", enabled: movable, run: ({ target }) => on.rowMove(target)!(1) },
  ];
}

// Shift with a digit, and the brackets, go by the place of the key: what they type changes with the keyboard and the input method (R1).
const PLACES: Record<string, string> = { BracketLeft: "[", BracketRight: "]" };
export function chordOf(event: KeyboardEvent) {
  const placed = event.shiftKey && /^Digit\d$/.test(event.code) ? event.code.slice(5) : PLACES[event.code];
  const name = placed ?? (event.key === "Escape" ? "Esc" : event.key.length === 1 ? event.key.toUpperCase() : event.key);
  return [(event.ctrlKey || event.metaKey) && "Ctrl", event.altKey && "Alt", event.shiftKey && "Shift", name].filter(Boolean).join("+");
}

/** A key as the CMS writes it. */
export const spelled = (chord: string) => chord.replace(/Arrow(Up|Down|Left|Right)$/, (_, way) => ({ Up: "↑", Down: "↓", Left: "←", Right: "→" })[way as "Up"]).replace("ContextMenu", "Phím menu");

export function handleKey(table: Key[], event: KeyboardEvent) {
  if (!event.key || event.isComposing || event.keyCode === 229) return; // no key: autofill; else it belongs to the input method (Telex, VNI)
  const chord = chordOf(event);
  const entry = table.find(({ keys, enabled }) => keys.includes(chord) && enabled(event));
  if (!entry?.run) return;
  event.preventDefault();
  entry.run(event);
}

/** Each window has a listener of its own (R1). */
export function listenKeys(table: Key[], document = globalThis.document) {
  const listener = (event: KeyboardEvent) => handleKey(table, event);
  document.addEventListener("keydown", listener);
  return () => document.removeEventListener("keydown", listener);
}
