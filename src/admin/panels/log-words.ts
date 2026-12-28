// The words of the Nhật ký panel (cms-editor-ops R5). No DOM and no React: tests read them in Node.
import { kindOf, nameOf } from "./content-records.ts";

/** A row of the `audit-log` command. `name`, `status`, `page`: of the record now, null once it is gone. */
export type LogRow = { seq: number; at: string; email: string; command: string; type: string | null; id: string | null; result: string; name: string | null; status: string | null; page: string | null };

export const COMMANDS: Record<string, string> = {
  save: "Lưu", create: "Tạo", trash: "Đưa vào thùng rác", restore: "Khôi phục", purge: "Xóa hẳn", reorder: "Xếp thứ tự",
  "upload-media": "Tải media lên", "update-media": "Sửa media", "retry-variant": "Xử lý lại media",
  release: "Phát hành", rollback: "Quay về bản trước", rebuild: "Dựng lại staging", "resume-publish": "Tiếp tục lên staging",
  "account-add": "Thêm tài khoản", "account-update": "Sửa tài khoản", "account-delete": "Xóa tài khoản", "account-signout": "Đăng xuất tài khoản", "access-synced": "Đồng bộ đăng nhập", "viewport-profiles-set": "Lưu profile màn hình",
  claim: "Chuyển nơi sửa", "draft-put": "Gửi nháp", "draft-delete": "Bỏ thay đổi", "prefs-set": "Lưu bố cục", presence: "Báo đang sửa", "media-search": "Tìm media",
};

const REASONS: Record<string, string> = {
  "not-found": "không tìm thấy mục này", version: "bản trên server mới hơn", stale: "trang đang xem bản cũ", changed: "mục vừa đổi ở nơi khác", moved: "CMS đang mở ở nơi khác",
  slug: "link đã có bài khác dùng", exists: "tên đã có", trashed: "mục đang ở thùng rác", "in-use": "đang được dùng", confirm: "tên gõ lại không khớp",
  "home-projects-min": "dải trang chủ cần ít nhất 3 công trình", "home-news-min": "khối News trang chủ cần ít nhất 3 bài", "pool-min": "nhóm Advertising thiếu khung ảnh", "last-slide": "ảnh hero cuối cùng của trang", "live-on-production": "site chính còn dùng",
  "release-running": "đang phát hành", role: "tài khoản không có quyền", access: "Cloudflare chưa đổi được", "last-owner": "owner cuối cùng", "too-large": "dữ liệu quá lớn", shape: "dữ liệu sai dạng", 429: "thao tác quá nhanh",
};
/** Why the server refused; "" when it did not. */
export function refusalOf({ result }: Pick<LogRow, "result">) {
  if (result === "ok") return "";
  if (result === "access-not-synced") return "chưa gỡ được khỏi đăng nhập";
  const [code, word = code] = result.split(" ");
  return REASONS[word] ?? `lỗi ${result}`;
}

/** What the command was about, or "" for one that is about no single thing. */
export function targetOf({ command, type, id, name, page }: LogRow) {
  if (!type || type === "variant") return "";
  return id && command !== "reorder" ? nameOf(type, { id, name, page }) : kindOf(type);
}
