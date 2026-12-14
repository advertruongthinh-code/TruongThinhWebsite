---
title: CMS phím tắt
status: planned
source:
  - src/admin/app/keymap.ts
tests:
  - tests/admin/editor.e2e.mjs
updated: 2026-12-14
---

# CMS phím tắt

## Mục đích

Một bộ phím tắt cho CMS, gom ở một bảng duy nhất (`app/keymap.ts`), cách tổ chức như VS Code: mỗi dòng là một lệnh, một
phím và vùng focus mà phím có tác dụng (owner 2026-11-28). Cùng một bảng dùng cho bộ xử lý phím, tooltip của nút, mẹo
trên watermark và phần Phím tắt trong Cài đặt. Khi code xong, bảng này thay bảng phím của
[tài khoản R6](cms-account.md#r6-phím-tắt). Hành vi của từng lệnh nằm ở spec của lệnh đó: canvas ở
[canvas xem thử](cms-viewports.md), dock ở [bố cục CMS](cms-layout.md); spec này chỉ giữ phím.

## Hành vi

### R1. Luật chung

- Nền tảng: Windows và macOS, trên Chrome và Edge. Phím dùng Ctrl trên Windows, Cmd trên macOS.
- Không lấy phím trình duyệt giữ cho mình: Ctrl+W, Ctrl+T, Ctrl+N, Ctrl+L, Ctrl+R, Ctrl+Tab, Ctrl+1 tới 9, Ctrl+PageUp,
  Ctrl+PageDown, Ctrl+Plus, Ctrl+Minus. Danh sách này kiểm bằng tay trên máy nhân viên, vì test trình duyệt tự động không
  chứng minh được trình duyệt có nhường phím hay không.
- Mỗi lệnh có một vùng focus trong tập cố định dưới đây. Phím chỉ bị CMS chặn khi có một dòng của bảng phím (R2) khớp
  phím đó và vùng của dòng đang đúng; không dòng nào khớp thì phím giữ hành vi gốc của trình duyệt (ví dụ Ctrl+C, Ctrl+V
  trong ô nhập hay trong khung). Hai dòng cùng khớp thì dòng có vùng đứng trước thắng.

| Vùng | Đúng khi |
| --- | --- |
| `nổi` | Có menu, popover, danh sách tab hoặc panel trượt đang mở |
| `nhập` | Focus ở một ô nhập |
| `khung` | Focus ở trong một khung xem thử |
| `canvas` | Chính canvas xem thử có focus |
| `bản ghi` | Có tab bản ghi đang chọn |
| `workspace` | Tab đang chọn ở group workspace |
| `danh sách` | Focus ở một danh sách kéo thả được |
| `mọi lúc` | Luôn đúng |

- Phím không kèm Ctrl hoặc Alt (kể cả Shift+phím, ký hiệu, Delete, Enter, Space) chỉ chạy ở vùng `canvas`; ở `nhập` và
  `khung` chúng đi vào ô nhập hoặc trang. Esc là ngoại lệ, theo dòng Esc cuối luật này.
- Hoàn tác và làm lại nội dung không chạy khi vùng `nhập` đúng: Ctrl+Z, Ctrl+Shift+Z, Ctrl+Y trong ô nhập là hoàn tác
  của chính ô đó.
- Focus ở trong khung xem thử: chỉ phím kèm Ctrl hoặc Alt khớp một dòng của bảng mới được chuyển lên cửa sổ chứa khung
  đó; Esc theo [canvas R10](cms-viewports.md#r10-chuột-và-phím-trong-viewport).
- Mỗi cửa sổ (cửa sổ chính và từng cửa sổ rời) có bộ nghe phím riêng, đọc cùng bảng phím. Thứ nổi mở bằng phím (danh sách
  tab, menu) hiện trong cửa sổ có focus lúc bấm phím.
- Phím Shift+số và phím ngoặc vuông so theo vị trí phím (`event.code`), không theo ký tự, vì ký tự đổi theo kiểu bàn phím
  và bộ gõ.
- Mọi nút có phím thì tooltip ghi phím trong ngoặc, ví dụ "Lưu (Ctrl+S)". Mục menu ghi phím ở bên phải.
- Esc luôn đóng thứ nổi trên cùng (menu, popover, danh sách tab, panel trượt của mép tự ẩn) trước khi làm việc khác.

```gherkin
Given focus đang ở ô Tên card trong panel Thuộc tính
When người dùng gõ chữ "r"
Then chữ "r" vào ô, viewport không xoay
Given canvas xem thử đang có focus
When người dùng gõ "r"
Then các viewport trong vùng chọn xoay ngang hoặc dọc
```

### R2. Bảng phím

Dòng ghi "chỉ để hiện" là thao tác chuột, có trong bảng để tooltip, Cài đặt và watermark đọc; bộ nghe phím bỏ qua. Dòng đó
vẫn ghi vùng, để watermark biết mẹo nào hợp lúc nào.

| Nhóm | Lệnh | Phím | Vùng |
| --- | --- | --- | --- |
| Chung | Chuyển tab nhanh | Ctrl+P | mọi lúc |
| Chung | Mở Cài đặt | Ctrl+, | mọi lúc |
| Chung | Đóng thứ đang nổi | Esc | nổi |
| Soạn | Lưu | Ctrl+S | bản ghi |
| Soạn | Hoàn tác nội dung | Ctrl+Z | bản ghi |
| Soạn | Làm lại nội dung | Ctrl+Shift+Z, Ctrl+Y | bản ghi |
| Soạn | Tìm trong panel Nội dung | Ctrl+Shift+E | mọi lúc |
| Soạn | Đổi thứ tự dòng đang chọn | Alt+Mũi tên lên, Alt+Mũi tên xuống | danh sách |
| Bố cục | Thu hoặc mở mép trái | Ctrl+B | mọi lúc |
| Bố cục | Thu hoặc mở mép phải | Ctrl+Alt+B | mọi lúc |
| Bố cục | Thu hoặc mở mép dưới | Ctrl+J | mọi lúc |
| Bố cục | Đóng tab đang chọn | Ctrl+Alt+W | workspace |
| Bố cục | Ghim, bỏ ghim tab | Ctrl+Shift+Enter | workspace |
| Bố cục | Phóng to group, trả group về cỡ cũ | Ctrl+Alt+M | workspace |
| Bố cục | Hoàn tác bố cục | Ctrl+Alt+Z | mọi lúc |
| Bố cục | Làm lại bố cục | Ctrl+Alt+Y | mọi lúc |
| Canvas | Zoom vào, zoom ra | +, - | canvas |
| Canvas | Zoom theo con trỏ | Ctrl+lăn chuột (chỉ để hiện) | canvas |
| Canvas | Vừa khung | Shift+1 | canvas |
| Canvas | Vừa vùng chọn | Shift+2 | canvas |
| Canvas | Zoom 100% | Shift+0 | canvas |
| Canvas | Xếp ngang theo nhóm thiết bị | Shift+H | canvas |
| Canvas | Xếp dọc theo nhóm thiết bị | Shift+V | canvas |
| Canvas | Viewport kế tiếp, viewport trước | ], [ | canvas |
| Canvas | Xoay các viewport trong vùng chọn | R | canvas |
| Canvas | Thêm viewport | N | canvas |
| Canvas | Ẩn hoặc hiện cụm điều hướng và minimap | M | canvas |
| Canvas | Công cụ chọn bằng khung | V | canvas |
| Canvas | Công cụ chọn bằng lasso | L | canvas |
| Canvas | Công cụ kéo canvas | H | canvas |
| Canvas | Kéo canvas tạm thời | Giữ Space (chỉ để hiện) | canvas |
| Canvas | Chọn mọi viewport | Ctrl+A | canvas |
| Canvas | Thêm hoặc bớt một viewport khỏi vùng chọn | Shift+bấm (chỉ để hiện) | canvas |
| Canvas | Bỏ các viewport trong vùng chọn | Delete | canvas |
| Canvas | Bỏ chọn | Esc | canvas |
| Canvas | Mở viewport chính thành panel | Enter | canvas |
| Canvas | Tắt bắt dính khi kéo | Giữ Alt (chỉ để hiện) | canvas |

[CẦN LÀM RÕ: trên macOS, Cmd+Option+M thu nhỏ mọi cửa sổ; phím phóng to group trên macOS cần thử trên máy thật.]

```gherkin
Given canvas có focus, không ô nhập nào có focus
When người dùng nhấn Shift+H
Then viewport được xếp ngang theo nhóm thiết bị như canvas R6
When người dùng nhấn Ctrl+A rồi Delete
Then không viewport nào bị bỏ, vì canvas luôn giữ ít nhất một viewport
```

## Giao diện và dữ liệu

| Loại | Tên | Vai trò |
| --- | --- | --- |
| File | `src/admin/app/keymap.ts` | Bảng `{ id, keys, label, when, run }`; `when` là một vùng của R1; một bộ nghe `keydown` mỗi cửa sổ |
| Component | phần Phím tắt trong Cài đặt | Bảng nhóm theo cột Nhóm, có ô tìm theo tên lệnh hoặc phím |

## UI

Theo [design system R8](cms-ui-system.md#r8-thành-phần-dùng-chung): phím trong khung theo dòng "Phím trong khung", tooltip
theo dòng "Tooltip", mục menu ghi phím theo dòng "Menu, popover".

## Kiểm tra

| R | Test hoặc command |
| --- | --- |
| R1 | chưa có test; cần e2e gõ phím một chữ khi focus ở ô nhập, ở khung xem thử và ở canvas; Ctrl+Z trong ô nhập chỉ hoàn tác ô đó; Ctrl+C trong khung không bị chặn; phím trong cửa sổ rời mở danh sách tab trong chính cửa sổ đó |
| R2 | chưa có test; cần test đơn vị bảng phím: hai dòng cùng phím thì vùng của chúng không cùng đúng một lúc, hoặc thứ tự vùng của R1 quyết dòng nào thắng; mọi `when` thuộc tập vùng của R1; phím không có dòng nào khớp thì bộ nghe không chặn |

## Gate còn mở

- Chưa thử trên máy của nhân viên, đóng trước khi chốt bảng phím ở bước bảng phím của plan #1304: Ctrl+Shift+E có trùng
  phím của trình duyệt đang dùng không; danh sách phím trình duyệt giữ ở R1; phím ngoặc vuông với bộ gõ Telex.
- Phím một chữ trên canvas chưa kiểm với trình đọc màn hình. Đóng cùng lượt thử trên máy nhân viên ở dòng trên.

## Chú thích thuật ngữ

- **Phím tắt**: tổ hợp phím chạy một lệnh mà không cần bấm chuột.
- **Focus**: phần đang nhận phím gõ, ví dụ một ô nhập hay canvas.
- **Vùng focus**: một trong các điều kiện cố định ở R1 mà mỗi phím gắn với.
- **Canvas xem thử**: mặt phẳng rộng chứa các viewport, kéo, zoom và pan được.
- **Viewport**: khung xem thử trang ở một cỡ màn hình.
- **Viewport chính**: viewport bấm hoặc thêm vào vùng chọn sau cùng; viewport duy nhất trên canvas nhận chuột như trang thật.
- **Group workspace**: group ở vùng giữa, chứa panel chính, chia được thành nhiều group.
