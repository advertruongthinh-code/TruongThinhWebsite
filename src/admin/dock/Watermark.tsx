import { DOCK_KEYS } from "../app/keymap.ts";
import { state } from "../state.js";
import { focusPanel } from "./controller.ts";
import { panelOf } from "./panels.ts";

// Rows of the empty workspace (cms-layout R13). Media, Chuyển tab nhanh and Bảng phím tắt join with the thing they open.
const panel = (id: string, keys?: string) => ({ title: panelOf(id)!.title, keys, run: () => focusPanel(id) });
const ROWS = [panel("content"), panel("drafts"), panel("settings", DOCK_KEYS.settings), { title: "Tạo bài mới", keys: undefined, run: () => state.dispatchEvent(new Event("create")) }];

export const Watermark = () => (
  <div className="dock-watermark__body">
    {/* The mark is a file of the site copy: a url() in the stylesheet would stop the build. */}
    <span className="dock-watermark__mark" style={{ maskImage: "url(/assets/brand/favicon-black.svg)" }} />
    <p>Chọn một trang ở panel Nội dung để mở</p>
    <ul>
      {ROWS.map(({ title, keys, run }) => (
        <li key={title}><button type="button" onClick={run}>{title}{keys && <kbd>{keys}</kbd>}</button></li>
      ))}
    </ul>
  </div>
);
