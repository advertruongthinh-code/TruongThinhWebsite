import { DOCK_KEYS } from "../app/keymap.ts";
import { focusPanel } from "./controller.ts";
import { panelOf } from "./panels.ts";

// Rows of the empty workspace (cms-layout R13). Media, Tạo bài mới, Chuyển tab nhanh and Bảng phím tắt join with the thing they open.
const ROWS: { id: string; keys?: string }[] = [{ id: "content" }, { id: "drafts" }, { id: "settings", keys: DOCK_KEYS.settings }];

export const Watermark = () => (
  <div className="dock-watermark__body">
    {/* The mark is a file of the site copy: a url() in the stylesheet would stop the build. */}
    <span className="dock-watermark__mark" style={{ maskImage: "url(/assets/brand/favicon-black.svg)" }} />
    <p>Chọn một trang ở panel Nội dung để mở</p>
    <ul>
      {ROWS.map(({ id, keys }) => (
        <li key={id}><button type="button" onClick={() => focusPanel(id)}>{panelOf(id)!.title}{keys && <kbd>{keys}</kbd>}</button></li>
      ))}
    </ul>
  </div>
);
