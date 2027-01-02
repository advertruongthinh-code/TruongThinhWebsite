# Panel Thuộc tính của editor

## Overview

Panel Thuộc tính của editor CMS, hai vùng chia bằng `../../ui/Split.tsx`: trên là chỗ đang chọn trên trang, dưới là những gì chung của trang (phân loại, link, tiêu đề Google, ảnh bìa, layout, sản phẩm, tag) trong các phần `../../ui/Fold.tsx`. Menu và Liên hệ mỗi loại là một biểu mẫu, không chia. Mọi chỉnh sửa đi qua phiên nháp (`../../drafts.js`), các ô chỉ đọc lại từ đó. Spec sở hữu: [cms-editor.md](../../../../docs/designs/cms/cms-editor.md).

## Interface

- `PageProps.tsx:PageProps`: panel, hai vùng của bài News và trang dự án, việc viền và cuộn tới ô đang chọn. `LayoutTab.tsx`: phần Layout; `CardTab.tsx:CardTab`: phần "Card ngoài danh sách" của trang dự án, card lấy media của chính bài.
- `media-parts.tsx`: `Picker`, `Tiles`, `Row` và `pick` (đưa media đã chọn vào nháp, video thì kèm poster), dùng chung với `../Asset.tsx` và card.
- `CardProps.tsx:CardPicked`, `CardShared`: hai vùng của card quảng cáo; `ProductOptions`: danh sách sản phẩm theo cụm cho một ô chọn; `PhotoActions`: nút bìa và "Cắt ảnh" dưới một ảnh của card, dùng chung với `CardTab.tsx`.
- `SiteProps.tsx:MenuProps`, `ContactProps`, `HomeProjectsProps`: ô sửa của dữ liệu chung; dải công trình có năm dòng, mở một dòng thì chọn công trình, chọn ảnh, cắt ảnh. `usePublished`: công trình và tin đã đăng.
- `TextTools.tsx`: thanh nút chữ theo kiểu chữ; `TextPair` đặt nó trên hai ô VI, EN. `words.ts`: đọc và gõ vào ô đang sửa, ở panel hay trên trang (`useTyping`).
- `StandardProps.tsx:SlotPicked`: slot đang chọn của một trang chuẩn; `Samples`: số chỗ còn dùng chữ hoặc ảnh mẫu.
- `FocalPoint.tsx:FocalPoint`: chọn điểm giữ của một ảnh phủ, dùng cho ảnh đầu bài, ảnh bìa và ảnh hero; `Slider`: thanh trượt phần trăm.
- `SlideProps.tsx:SlideProps`, `LogoProps`: ô sửa của một ảnh hero và một logo khách hàng, kèm nút gỡ (`../../app/record.ts:trashRecord`). `HeroPhoto`: điểm giữ và chuyển động trên điện thoại, dùng cho ảnh hero của trang chuẩn và của trang công trình.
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
