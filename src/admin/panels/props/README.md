# Panel Thuộc tính của editor

## Overview

Panel Thuộc tính của editor CMS: bài News và trang dự án có các tab Thông tin, Media của bài và Layout; card quảng cáo có một trang ô sửa. Mọi chỉnh sửa đi qua phiên nháp (`../../drafts.js`), tab chỉ đọc lại từ đó. Spec sở hữu: [cms-editor.md](../../../../docs/designs/cms/cms-editor.md).

## Interface

- `PageProps.tsx:PageProps`: panel, dải tab và tab Thông tin (kèm chữ của khối đang chọn). `MediaTab.tsx`, `LayoutTab.tsx`: hai tab kia; `Row` và `Picker` của `MediaTab.tsx` dùng chung với card.
- `CardProps.tsx:CardProps`: ô sửa của card quảng cáo; `ProductOptions`: danh sách sản phẩm theo cụm cho một ô chọn.
- `page.ts:startPageProps({ onCount, reveal })`: nghe phiên nháp, kiểm bài sau mỗi thay đổi; `onCount` nhận số mục còn thiếu, `reveal` mở panel. Trả `{ show, showErrors }` cho `../../app/record.ts`.
- `page.ts:useView`, `setView`, `edit`, `inputOf`: bản chép của phiên nháp mà hai panel đọc, và cách sửa một giá trị.

## Invariants

- Logic bố cục và media của trang nằm ở `src/cms/page-model.ts`, của card ở `src/cms/card-model.ts`; các file này chỉ vẽ giao diện và gọi phiên nháp.
- Phiên nháp sửa dữ liệu tại chỗ, nên React chỉ biết có thay đổi qua `setView`.
- Khi lưu xong, phiên nháp mở lại bản ghi rồi mới đặt lại chữ gõ thêm; `page.ts` chờ cả hai bước mới vẽ, nếu không ô đang gõ mất con trỏ.

## Side Effects

- Ghi vào phiên nháp của editor (lưu xuống máy và lên server do `../../app/draft-sync.ts` làm) và gọi admin API qua `../../api.js`.

## Verification

- Run: `node --test tests/admin/*.test.mjs`; luồng giao diện được phủ bởi `tests/admin/editor.e2e.mjs` (chạy riêng bằng `node`, cần `pnpm cms:build` trước; test tự chạy Worker local).
