import { DOCK_KEYS } from "../app/keymap.ts";
import { store } from "../app/store.ts";
import { state } from "../state.js";
import { focusPanel } from "./controller.ts";
import { panelOf } from "./panels.ts";

// Rows of the empty workspace (cms-layout R13).
const panel = (id: string, keys?: string) => ({ title: panelOf(id)!.title, keys, run: () => focusPanel(id) });
const ROWS = [panel("content"), panel("media-manager"), panel("drafts"), panel("compare"), panel("settings", DOCK_KEYS.settings), { title: "Tạo bài mới", keys: undefined, run: () => state.dispatchEvent(new Event("create")) },
  { title: "Chuyển tab nhanh", keys: DOCK_KEYS.tabs, run: () => store.set({ finding: true }) },
  { title: "Bảng phím tắt", keys: DOCK_KEYS.shortcuts, run: () => store.set({ shortcuts: true }) }];

export const Watermark = () => (
  <div className="dock-watermark__body">
    {/* As on the site: the brand's colours on a light ground, white on a dark one. The file asks for the colour scheme itself. */}
    <img className="dock-watermark__mark" src="/assets/brand/truong-thinh-mark-color.svg" alt="" />
    <p>Chọn một trang ở panel Nội dung để mở</p>
    <ul>
      {ROWS.map(({ title, keys, run }) => (
        <li key={title}><button type="button" onClick={run}>{title}{keys && <kbd>{keys}</kbd>}</button></li>
      ))}
    </ul>
  </div>
);
