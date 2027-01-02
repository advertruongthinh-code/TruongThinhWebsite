# Bộ phận giao diện dùng chung của CMS

## Overview

Token và các bộ phận nhỏ của giao diện admin. Dock và thanh trên dùng các bộ phận này; các panel cũ mới dùng `tokens.css` và phần nền của `ui.css`. Spec sở hữu: [cms-ui-system.md](../../../docs/designs/cms/cms-ui-system.md) (R1 tới R11).

## Interface

- `tokens.css`: mọi màu, cỡ chữ, khoảng cách, cỡ, bo góc, bóng. `ui.css`: kiểu của các bộ phận, vòng focus, thanh cuộn. `dockview-theme.css`: theme `dockview-theme-tt` của Dockview và mọi phần nhìn thấy của dock. `../editor.css` nạp ba file bằng `@import`.
- `icons.ts:ICONS`, `IconName`; `Icon.tsx:Icon({ name })`: icon Lucide, 16px, luôn ẩn với trình đọc màn hình.
- `Fold.tsx:Fold({ title, count, name, open, help, error, actions, children })`: một phần gập được của panel, trên `<details>`.
- `Split.tsx:Split({ keep, label, names, top, bottom })`: hai vùng của panel, vạch chia kéo hoặc dời bằng phím, nhớ chỗ trong máy theo khóa `keep`.
- `Button.tsx:Button({ label, short, kind, size, icon, iconOnly, keys, busy, caret, ...thuộc tính của <button> })`: `kind` là `primary`, `secondary` (mặc định), `ghost`, `danger`; `size` là `s`, `m` (mặc định), `l`; `label` luôn là tên cho trình đọc màn hình, `short` là chữ ngắn hiện trên nút khi tên quá dài.
- `Menu.tsx:MenuButton({ items, ...Button })`: nút và menu của nó. `Menu({ label, items, at, onClose })`: gắn vào trang là mở, `at` là phần tử hoặc `{ x, y }`. `MenuEntry` là `{ label, keys, run }`, `{ label, keys, items }` (menu con) hoặc `null` (vạch chia); `checked` thành mục chọn một trong vài, có dấu chọn; `swatch` (một màu CSS) thành ô tròn, các ô liền nhau xếp một hàng. `openAtPointer(event, open)`: dùng trong `onContextMenu`.
- `Tooltip.tsx:Tooltips()`: đặt một lần ở gốc trang; hiện `data-tip`, `data-tip-keys` của bất kỳ phần tử nào. `Help({ about, children })`: icon giải thích, dạng duy nhất của chữ hướng dẫn.
- `Segmented.tsx:Segmented({ label, options, value, onChange })`: nút chọn một trong vài, chỉ có icon; mỗi lựa chọn là `{ id, label, icon }`.
- `Confirm.tsx:Confirm({ text, stay, go, onGo, onClose })`: hộp hỏi trước việc khó lùi; Esc và nút `stay` (nhận focus đầu tiên) không làm gì.
- `DropConfirm.tsx`: hộp hỏi của "Bỏ thay đổi", dùng ở thanh trên và panel Chưa lưu.
- `Badge.tsx:Badge({ tone, icon, children })`: `tone` là `ok`, `warn`, `danger` hoặc bỏ trống.
- `Loading.tsx:Loading({ rows, className })`: khung xám của một danh sách đang tải; `className` là lưới của các ô ảnh, không có thì là các dòng.
- `More.tsx:More({ load })`: cuối một danh sách còn trang sau, gọi `load` khi cuộn tới.
- `Field.tsx:Field({ label, name, value, error, alert, help, type, rows, options, onInput })`: ô nhập có nhãn và dòng lỗi; `rows` thành ô nhiều dòng, `options` thành danh sách chọn, `help` là icon giải thích cạnh nhãn, `name` là `data-field`, `alert` cho trình đọc màn hình đọc lỗi ngay khi hiện. Nơi gọi giữ `value` và trả lại đúng chữ `onInput` vừa đưa; `value` khác chữ đó thì ô được tạo mới, để Ctrl+Z của trình duyệt không trộn chữ cũ.
- `walk.ts:walk(tabs, event, back, on)`: phím mũi tên, Home, End đi giữa các tab của một dãy; trả về phím đó có phải của nó không.
- `drag-list.ts:dragRow(down, row, rows, drop)`: kéo một dòng bằng tay kéo trong danh sách của nó; `drop` nhận chỗ mới khi dòng đã trượt vào chỗ. `motion.ts`: chuyển động và tốc độ tự cuộn dùng chung với `../dock/tab-drag.ts`.
- `place.ts:place`, `pointBox`: đặt lớp nổi cạnh phần tử neo, lật và giữ trong cửa sổ.

## Invariants

- Không `import` CSS trong file `.tsx`: esbuild sẽ sinh thêm một file trong output của admin.
- Nút icon kèm chữ mất chữ khi vùng chứa (phần tử có `container-type: inline-size`) dưới 96px. Thanh cần mốc khác viết trong CSS của nó: `@container (width < 900px) { .ui-btn--both { --pad: 0; --label: none; } }`.
- `data-tip` không thay tên: phần tử chỉ có icon phải có `aria-label`.
- Mục không áp dụng thì bỏ khỏi `items`, không có mục mờ; `items` trống thì không gắn `Menu`.
- Menu mở từ `contextmenu` phải đi qua `openAtPointer`: trên macOS và Linux sự kiện tới trước lúc nhả nút, mở ngay thì lần nhả đó đóng menu.

## Side Effects

- `Tooltips` nghe sự kiện chuột, focus, phím, cuộn của `document`; Esc khi tooltip đang mở không đi tiếp tới phím của editor.
- `Menu` giữ các phím nó xử lý và đóng khi cửa sổ mất focus hoặc đổi cỡ.

## Verification

- Run: `node --test tests/admin/tokens.test.mjs tests/admin/admin-colors.test.mjs`; `node tests/admin/ui-kit.e2e.mjs` (trang mẫu `tests/admin/ui-kit/page.tsx`, không cần build; `KIT_SHOTS=<thư mục>` để chụp mọi bộ phận ở hai giao diện).
