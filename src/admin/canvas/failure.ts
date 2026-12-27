// What the canvas says when the page of the open record does not build (cms-editor R3). The cause can be the network, another record of
// the page or the CMS itself, so it never sends the user to the open record alone. `again`: worth another try without a change.
import { MESSAGES } from "../api.js";
import { LoadError } from "../site-context.js";

export function failureOf(error: unknown): { note: string; again: boolean } {
  if (error instanceof LoadError) {
    if (error.cause === "session") return { note: MESSAGES.session, again: false };
    return { note: "Chưa tải được dữ liệu cho xem trước. CMS đang tự thử lại, bài đang sửa vẫn còn.", again: true };
  }
  const reason = String((error as Error)?.message ?? error);
  return { note: `Chưa dựng được xem trước (${reason}). Nếu panel Kiểm tra hiển thị không báo lỗi thì đây là lỗi của CMS, không phải của mục đang mở.`, again: false };
}
