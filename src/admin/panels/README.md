# Panel của editor CMS

## Overview

Các panel dock của editor: Nội dung, Nháp, Bài (khung xem trước) và Kiểm tra hiển thị. `src/admin/app/panel-hosts.ts` dựng mỗi panel một lần vào phần tử chứa của nó, dock chỉ mượn phần tử đó. Spec sở hữu: [cms-editor.md](../../../docs/designs/cms/cms-editor.md) (dock: [cms-layout.md](../../../docs/designs/cms/cms-layout.md)).

## Interface

- `content.js:mountContent(root, { open, toast })`: danh sách bản ghi theo nhóm (lệnh `list`), tìm kiếm, lọc, menu chuột phải, hộp thoại tạo mới và kéo để sắp xếp (lệnh `reorder`); trả `{ row, menu }` cho bảng phím (`../app/keymap.ts`); `content.js:nameOf(type, item)` trả tên hiển thị.
- `drafts.js:mountDrafts(root, { open })`: panel Nháp, liệt kê bản nháp trên máy này, có "Mở" và "Bỏ nháp".
- `preview.js:mountPreview(root)`: panel Bài, vẽ trang đang mở trong iframe, HTML do `src/cms/preview-data.ts` dựng. Tab bị đóng thì iframe bỏ `src`; mở lại thì dựng lại, tải đúng một lần.
- `Checks.tsx:Checks({ reveal })`: panel Kiểm tra hiển thị (React), chỗ còn thiếu của bài đang mở; bấm một mục thì chọn khối hoặc tới đúng ô. Dữ liệu ở `props/page.ts`.
- Thư mục con: [./props/README.md](./props/README.md) - panel Thuộc tính của bài News và dự án.

## Invariants

- Panel nhận callback `open`, `toast` từ editor, không tự điều hướng.
- Chữ đi vào DOM qua `h()` của `../dom.js`, không dùng `innerHTML`.
- Mọi lệnh gọi lên server đi qua `call` của `../api.js`.

## Side Effects

- Gọi admin API (`/api/admin/<lệnh>`); `drafts.js` đọc `localStorage` qua phiên nháp.

## Verification

- Run: `node --test tests/admin/*.test.mjs`; luồng giao diện được phủ bởi `tests/admin/editor.e2e.mjs` (chạy riêng bằng `node`, cần `pnpm cms:build` trước; test tự chạy Worker local).
