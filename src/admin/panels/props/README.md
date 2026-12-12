# Panel Thuộc tính của editor

## Overview

Panel Thuộc tính của bài News và trang dự án trong editor CMS, gồm các tab Thông tin, Media của bài và Layout. Mọi chỉnh sửa đi qua phiên nháp (`../../drafts.js`), tab chỉ đọc lại từ đó. Spec sở hữu: [cms-editor.md](../../../../docs/designs/cms/cms-editor.md).

## Interface

- `page.js:mountPageProps(root, { missingRoot, onCount, reveal })`: dựng panel vào `root`; danh sách Còn thiếu vẽ vào `missingRoot`, `onCount` nhận số mục còn thiếu, `reveal` mở lại panel.

## Invariants

- Logic bố cục và media của trang nằm ở `src/cms/page-model.mjs`; file này chỉ vẽ giao diện và gọi phiên nháp.
- Chữ đi vào DOM qua `h()` của `../../dom.js`, không dùng `innerHTML`.

## Side Effects

- Ghi vào phiên nháp của editor (lưu `localStorage` do `src/cms/draft-session.mjs` làm) và gọi admin API qua `../../api.js`.

## Verification

- Run: `node --test tests/admin/*.test.mjs`; luồng giao diện được phủ bởi `tests/admin/editor.e2e.mjs` (chạy riêng bằng `node`, cần `node scripts/cms/build-admin.mjs` và server preview trước).

## Chú thích thuật ngữ

- **Phiên nháp**: bản nháp chưa lưu của bản ghi đang mở, giữ trong trình duyệt và có undo.
- **Còn thiếu**: danh sách trường bắt buộc chưa điền (ví dụ bản EN) của bài đang mở.
