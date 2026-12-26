# Panel Thuộc tính của editor

## Overview

Panel Thuộc tính của bài News và trang dự án trong editor CMS, gồm các tab Thông tin, Media của bài và Layout. Mọi chỉnh sửa đi qua phiên nháp (`../../drafts.js`), tab chỉ đọc lại từ đó. Spec sở hữu: [cms-editor.md](../../../../docs/designs/cms/cms-editor.md).

## Interface

- `page.js:mountPageProps(root, { missingRoot, onCount, reveal })`: dựng panel vào `root`; danh sách của panel Kiểm tra hiển thị vẽ vào `missingRoot`, `onCount` nhận số mục còn thiếu, `reveal` mở lại panel.

## Invariants

- Logic bố cục và media của trang nằm ở `src/cms/page-model.ts`; file này chỉ vẽ giao diện và gọi phiên nháp.
- Chữ đi vào DOM qua `h()` của `../../dom.js`, không dùng `innerHTML`.

## Side Effects

- Ghi vào phiên nháp của editor (lưu `localStorage` do `src/cms/draft-session.ts` làm) và gọi admin API qua `../../api.js`.

## Verification

- Run: `node --test tests/admin/*.test.mjs`; luồng giao diện được phủ bởi `tests/admin/editor.e2e.mjs` (chạy riêng bằng `node`, cần `pnpm cms:build` trước; test tự chạy Worker local).
