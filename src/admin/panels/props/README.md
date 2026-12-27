# Panel Thuộc tính của editor

## Overview

Panel Thuộc tính của editor CMS: bài News và trang dự án có các tab Thông tin, Media của bài và Layout, trang dự án thêm tab Card; card quảng cáo, trang chuẩn, ảnh hero, logo, Menu, Liên hệ và Dải công trình mỗi loại có một trang ô sửa. Mọi chỉnh sửa đi qua phiên nháp (`../../drafts.js`), tab chỉ đọc lại từ đó. Spec sở hữu: [cms-editor.md](../../../../docs/designs/cms/cms-editor.md).

## Interface

- `PageProps.tsx:PageProps`: panel, dải tab và tab Thông tin (kèm chữ của khối đang chọn). `MediaTab.tsx`, `LayoutTab.tsx`: hai tab kia; `Row`, `Picker` và `pick` (đưa media đã chọn vào nháp, video thì kèm poster) của `MediaTab.tsx` dùng chung với card; `takesPhoto(onPick, used)` là props cho một trường nhận ảnh kéo từ `Picker` không có `onPick`.
- `PageMap.tsx:PageMap`: bản đồ trang ở mép phải panel (vẽ ở `../../canvas/page-map.ts`), kèm vạch lỗi, chữ mẫu và chưa lưu.
- `CardTab.tsx:CardTab`: tab Card của trang dự án, card lấy media của chính bài.
- `CardProps.tsx:CardProps`: ô sửa của card quảng cáo; `ProductOptions`: danh sách sản phẩm theo cụm cho một ô chọn; `PhotoActions`: nút bìa và "Cắt ảnh" dưới một ảnh của card, dùng chung với `CardTab.tsx`.
- `SiteProps.tsx:MenuProps`, `ContactProps`, `HomeProjectsProps`: ô sửa của dữ liệu chung.
- `StandardProps.tsx:StandardProps`: ô sửa của bốn trang chuẩn, theo slot; section của slot đang chọn tự mở.
- `FocalPoint.tsx:FocalPoint`: chọn điểm giữ của một ảnh phủ, dùng cho ảnh đầu bài, ảnh bìa và ảnh hero; `Slider`: thanh trượt phần trăm.
- `SlideProps.tsx:SlideProps`, `LogoProps`: ô sửa của một ảnh hero và một logo khách hàng, kèm nút gỡ (`../../app/record.ts:trashRecord`).
- `page.ts:startPageProps({ onCount, reveal })`: nghe phiên nháp, kiểm bài sau mỗi thay đổi; `onCount` nhận số mục còn thiếu, `reveal` mở panel. Trả `{ show, showErrors, linkTaken, swap }` cho `../../app/record.ts`.
- `page.ts:fieldAt(view, place)`: `data-field` của ô ở một chỗ; `PageProps.tsx` viền ô có tên đó (`data-here`) và cuộn tới nó. `lookAt(field)`: ô vừa nhận focus thì trang tới chỗ của nó. Ô mới cần một chỗ trên trang thì đặt `data-field` là tên của nó.
- `page.ts:useView`, `setView`, `edit`, `inputOf`: bản chép của phiên nháp mà hai panel đọc, và cách sửa một giá trị.

## Invariants

- Logic bố cục và media của trang nằm ở `src/cms/page-model.ts`, của card ở `src/cms/card-model.ts`, của Menu và Liên hệ ở `src/cms/site-model.ts`; các file này chỉ vẽ giao diện và gọi phiên nháp.
- Phiên nháp sửa dữ liệu tại chỗ, nên React chỉ biết có thay đổi qua `setView`.
- Khi lưu xong, phiên nháp mở lại bản ghi rồi mới đặt lại chữ gõ thêm; `page.ts` chờ cả hai bước mới vẽ, nếu không ô đang gõ mất con trỏ.

## Side Effects

- Ghi vào phiên nháp của editor (lưu xuống máy và lên server do `../../app/draft-sync.ts` làm) và gọi admin API qua `../../api.js`.

## Verification

- Run: `node --test tests/admin/*.test.mjs`; luồng giao diện được phủ bởi `tests/admin/editor.e2e.mjs` (chạy riêng bằng `node`, cần `pnpm cms:build` trước; test tự chạy Worker local).
