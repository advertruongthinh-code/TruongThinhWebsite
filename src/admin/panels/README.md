# Panel của editor CMS

## Overview

Các panel dock của editor: Nội dung, Nháp và Xem trước. `src/admin/editor.js` gắn chúng vào dock. Spec sở hữu: [cms-editor.md](../../../docs/designs/cms/cms-editor.md) (dock: [cms-dock.md](../../../docs/designs/cms/cms-dock.md)).

## Interface

- `content.js:mountContent(root, { open })`: danh sách bản ghi theo nhóm (lệnh `list`), tìm kiếm, lọc, menu chuột phải, hộp thoại tạo mới và kéo để sắp xếp (lệnh `reorder`); `content.js:nameOf(type, item)` trả tên hiển thị.
- `drafts.js:mountDrafts(root, { open })`: panel Nháp, liệt kê bản nháp trên máy này, có "Mở" và "Bỏ nháp".
- `preview.js:mountPreview(root)`: panel Xem trước, vẽ trang đang mở trong iframe, HTML do `src/cms/preview-data.mjs` dựng.
- Thư mục con: [./props/README.md](./props/README.md) - panel Thuộc tính của bài News và dự án.

## Invariants

- Panel nhận callback `open` từ editor, không tự điều hướng.
- Chữ đi vào DOM qua `h()` của `../dom.js`, không dùng `innerHTML`.
- Mọi lệnh gọi lên server đi qua `call` của `../api.js`.

## Side Effects

- Gọi admin API (`/api/admin/<lệnh>`); `drafts.js` đọc `localStorage` qua phiên nháp.

## Verification

- Run: `node --test tests/admin/*.test.mjs`; luồng giao diện được phủ bởi `tests/admin/editor.e2e.mjs` (chạy riêng bằng `node`, cần `node scripts/cms/build-admin.mjs` và server preview trước).

## Chú thích thuật ngữ

- **Dock**: bố cục các panel kéo thả, dựng bằng thư viện Dockview.
- **iframe xem trước**: khung nhúng hiển thị trang như bản dựng thật.
