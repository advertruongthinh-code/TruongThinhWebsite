# Panel Thư viện media của editor

## Overview

Thư viện media: xem, lọc, tải ảnh và video lên, sửa mô tả ảnh, xem nơi dùng, đưa vào thùng rác. Là panel của mép trái. Spec sở hữu: [cms-editor-media.md](../../../docs/designs/cms/cms-editor-media.md) (R1, R2, R3, R8, R9).

## Interface

- `MediaManager.tsx:MediaManager`: cả panel; nhận file thả vào bất kỳ chỗ nào trong panel.
- `search.ts:useSearch(ask)`: ô tìm; `ask` là chữ hoặc một ảnh, trả `ids` tìm thấy theo thứ tự (`null` là cả thư viện), `busy`, `problem` và `now()` (Enter). `matches(text, words)`: phần khớp chữ, dùng `src/search/keywords.mjs`.
- `library.ts:useLibrary(ids, filter, within, wanted, on)`: danh sách từ `media-list` theo các id của ô tìm, bộ lọc và trang (`within`), tải thêm theo `next`, tự hỏi lại mỗi 20 giây khi còn media đang xử lý và panel đang hiện. `FILTERS`: bộ lọc mà server nhận và chữ của nó. `labelsOf(item)`: nhãn "Đang xử lý", "Lỗi" (kèm lý do), "Thiếu alt". `merged`, `refreshed`: ghép trang đầu vừa đọc lại vào danh sách đã tải.
- `Queue.tsx:useQueue(onSent)`, `Queue`: hàng chờ tải lên, gửi lần lượt từng file.
- `upload.ts:refusalOf(file)`, `slugBaseOf(id)`, `send(file, words, { at })`: kiểm file trước khi gửi, phần đầu của id mới, và gửi một file (chờ rồi gửi lại khi 429). Video gửi hai lần: khung hình ở giây `at` thành ảnh bìa trước, rồi tới file video; file video lỗi thì lần gửi lại dùng đúng ảnh bìa đã gửi.
- `Detail.tsx:Detail`: chi tiết một media và các chỗ đang dùng, theo cây của `../panels/content-tree.ts:whereabouts`; ô mô tả là `Alt` của `../panels/props/CardProps.tsx`.
- `replace.ts`: "Thay ở chỗ này" và "Thay ở mọi chỗ đang dùng": `startSwap` đọc đủ các bản ghi rồi mới cho chọn, `refusalOf` là lý do một media không thay vào được, `finishSwap` ghi vào nháp của từng bản ghi, `endSwap` thả các bản ghi. Chỗ nào thay được là `isOpen`, `mayShareAll`.
- `drop.ts`: ô cho kéo ảnh đi (`givesPhoto`: chỉ kéo từ chính ảnh, thả xong ảnh trượt vào khung hoặc về ô cũ), ô nhận ảnh (`takesPhoto`), đổi ảnh hoặc video ở một chỗ của trang (`replacePhoto`); `keepPage(win)` giữ cửa sổ khi thả file nhầm chỗ; `window.TTDrop` là cửa để `../overlay.js` hỏi ảnh dưới con trỏ có nhận được không.

## Invariants

- Tên file của người dùng không vào id hay dữ liệu gửi lên server.
- Ô của lưới chỉ dùng bản 480px, không bao giờ tải ảnh gốc.
- Panel được dựng một lần, nên chuyển panel hay thu mép thì hàng chờ vẫn gửi tiếp; đóng trang thì mất.
- Bộ lọc chạy ở server; còn trang sau thì lưới tự tải tiếp khi cuối danh sách hiện ra.
- Thay media: mọi bản ghi cùng đổi trong nháp hoặc không bản ghi nào đổi; không lưu gì lên server.
- Media đang có chỗ dùng thì nút thùng rác tắt; server vẫn kiểm lại (409 `in-use`).

## Side Effects

- Gọi `media-list`, `media-search`, `upload-media`, `update-media`, `retry-variant`, `get`, `trash`.

## Verification

- Run: `node --test tests/admin/media-library.test.mjs`; luồng giao diện ở `tests/admin/editor.e2e.mjs`.
