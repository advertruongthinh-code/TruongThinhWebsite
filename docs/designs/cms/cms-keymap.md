---
title: CMS phím tắt
status: live
source:
  - src/admin/app/keymap.ts
  - src/admin/app/Shortcuts.tsx
tests:
  - tests/admin/editor.e2e.mjs
  - tests/admin/keymap.test.mjs
  - tests/cms/draft-session.test.mjs
updated: 2027-01-02
---

# CMS phím tắt

## Mục đích

Một bộ phím tắt cho CMS, gom ở một bảng duy nhất (`app/keymap.ts`), cách tổ chức như VS Code: mỗi dòng là một lệnh, một
phím và vùng focus mà phím có tác dụng (owner 2026-11-28). Cùng một bảng dùng cho bộ xử lý phím, tooltip của nút,
danh sách panel trên watermark, bảng phím tắt (R3) và phần Phím tắt trong Cài đặt. Khi code xong, bảng này thay bảng phím của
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
| `nổi` | Có menu, popover, danh sách tab, thẻ nổi của dải hoặc bảng phím tắt đang mở |
| `nhập` | Focus ở một ô nhập |
| `khung` | Focus ở trong một khung xem thử |
| `canvas` | Chính canvas xem thử có focus |
| `canvas đang hiện` | Canvas của bài đang làm có trên màn hình; focus không ở ô gõ chữ, không ở khung cắt ảnh, menu hay hộp thoại |
| `tab` | Focus ở một tab của dãy tab |
| `danh sách` | Focus ở một dòng của danh sách trong panel |
| `bản ghi` | Có tab bản ghi đang chọn |
| `workspace` | Tab đang chọn ở group workspace |
| `mọi lúc` | Luôn đúng |

- Phím không kèm Ctrl hoặc Alt (kể cả Shift+phím, ký hiệu, Delete, Backspace, Enter, Space, mũi tên) chỉ chạy ở vùng
  `canvas`, `canvas đang hiện`, `tab`, `danh sách` và trong menu đang mở; ở `nhập` chúng đi vào ô nhập. Esc, F6 và
  Shift+F6 là ngoại lệ: chạy ở mọi vùng.
- Phím một chữ, một ký hiệu và Shift+phím của canvas chạy từ mọi chỗ của CMS, trừ lúc đang gõ chữ (owner 2026-12-28): focus ở
  dòng của cây, ở một nút hay ở trong khung xem thử thì vẫn chạy. Phím bỏ viewport, mở panel, chọn hết và bỏ chọn (Delete, Enter,
  Ctrl+A, Esc) chỉ chạy khi chính canvas có focus, vì ở chỗ khác chúng có nghĩa riêng.
- Khi một menu đang mở, nhấn chữ tắt hoặc phím ghi bên phải một mục thì chạy mục đó
  ([bố cục CMS R10](cms-layout.md#r10-menu-chuột-phải)) (owner 2026-12-15, theo claude.ai). Menu có ô tìm (danh sách tab)
  thì chữ đi vào ô tìm, không chạy mục. Chữ tắt so theo vị trí phím (`event.code`).
- Danh sách trong panel dùng roving focus: Tab vào danh sách thì focus ở dòng đang chọn, mũi tên lên xuống đi giữa các
  dòng, Tab tiếp thì ra khỏi danh sách (owner 2026-12-15, theo claude.ai).
- Hoàn tác và làm lại nội dung không chạy khi vùng `nhập` đúng: Ctrl+Z, Ctrl+Shift+Z, Ctrl+Y trong ô nhập là hoàn tác
  của chính ô đó.
- Focus ở trong khung xem thử: phím kèm Ctrl hoặc Alt khớp một dòng của bảng, F6, Shift+F6, và khi không ở ô gõ chữ thì cả phím
  một chữ, một ký hiệu, được chuyển lên cửa sổ chứa khung đó; Esc theo [canvas R10](cms-viewports.md#r10-chuột-và-phím-trong-viewport).
- Mỗi cửa sổ (cửa sổ chính và từng cửa sổ rời) có bộ nghe phím riêng, đọc cùng bảng phím. Cửa sổ rời bỏ nhóm
  Bố cục và các dòng có vùng "mọi lúc", vì chúng làm việc ở cửa sổ chính. Menu mở bằng phím hiện trong cửa sổ có focus.
- Phím Shift+số và phím ngoặc vuông so theo vị trí phím (`event.code`), không theo ký tự, vì ký tự đổi theo kiểu bàn phím
  và bộ gõ.
- Mọi nút có phím thì tooltip ghi phím trong ngoặc, ví dụ "Lưu (Ctrl+S)". Mục menu ghi phím ở bên phải.
- Esc luôn đóng thứ nổi trên cùng (menu, popover, danh sách tab, thẻ nổi của dải, bảng phím tắt) trước khi làm việc
  khác. Không còn thứ nổi: focus ở ô nhập thì Esc thuộc ô nhập; canvas có focus và vùng chọn không trống thì bỏ chọn;
  còn lại, group đang phóng to thì trả về ([bố cục CMS R8](cms-layout.md#r8-phóng-to-group)).

```gherkin
Given focus đang ở ô Tên card trong panel Thuộc tính
When người dùng gõ chữ "r"
Then chữ "r" vào ô, viewport không xoay
Given focus đang ở một dòng của cây Nội dung, bài đang mở có canvas trên màn hình
When người dùng gõ "r"
Then các viewport trong vùng chọn xoay ngang hoặc dọc
When người dùng nhấn Delete
Then không viewport nào bị bỏ
```

### R2. Bảng phím

Dòng ghi "chỉ để hiện" là thao tác chuột, có trong bảng để tooltip, Cài đặt và bảng phím tắt đọc; bộ nghe phím bỏ qua.
Các dòng đánh dấu "mới" thêm theo claude.ai (owner 2026-12-15, theo claude.ai).

| Nhóm | Lệnh | Phím | Vùng |
| --- | --- | --- | --- |
| Chung | Chuyển tab nhanh | Ctrl+P | mọi lúc |
| Chung | Mở Cài đặt | Ctrl+, | mọi lúc |
| Chung | Đóng thứ đang nổi | Esc | nổi |
| Chung | Chạy mục của menu đang mở (mới) | Chữ tắt hoặc phím ghi bên phải mục | nổi |
| Chung | Bảng phím tắt (mới) | Ctrl+/ | mọi lúc |
| Chung | Vùng kế tiếp, vùng trước: thanh trên, mép trái, workspace, mép phải (mới) | F6, Shift+F6 | mọi lúc |
| Soạn | Lưu | Ctrl+S | bản ghi |
| Soạn | Hoàn tác nội dung | Ctrl+Z | bản ghi |
| Soạn | Làm lại nội dung | Ctrl+Shift+Z, Ctrl+Y | bản ghi |
| Soạn | Đậm, Nghiêng, Gạch chân, khi đang gõ chữ nhận dấu đó ([editor R5](cms-editor.md#r5-soạn-chữ)) | Ctrl+B, Ctrl+I, Ctrl+U | bản ghi |
| Soạn | Tìm trong panel Nội dung | Ctrl+Shift+E | mọi lúc |
| Soạn | Dòng kế tiếp, dòng trước (mới) | Mũi tên xuống, Mũi tên lên | danh sách |
| Soạn | Dòng đầu, dòng cuối | Home, End | danh sách |
| Soạn | Ở cây Nội dung: mở nhánh, rồi vào dòng con; đóng nhánh, hoặc về dòng cha | Mũi tên phải; Mũi tên trái | danh sách |
| Soạn | Đổi tên dòng đang chọn, ở danh sách có dòng đổi tên được (mới) | F2 | danh sách |
| Soạn | Đổi thứ tự dòng đang chọn, ở danh sách sắp lại được | Alt+Mũi tên lên, Alt+Mũi tên xuống; thêm Shift cũng được | danh sách |
| Soạn | Tới các nút chữ của ô đang gõ ở Thuộc tính | Alt+F10 | bản ghi |
| Bố cục | Thu hoặc mở mép trái | Ctrl+B | mọi lúc, trừ lúc đang gõ chữ nhận Đậm |
| Bố cục | Thu hoặc mở mép phải | Ctrl+Alt+B | mọi lúc |
| Bố cục | Ẩn cả hai mép, trả hai mép về như trước | Ctrl+\ | mọi lúc |
| Bố cục | Đóng tab đang có focus, trừ tab của mép và tab ghim (mới) | Delete, Backspace | tab |
| Bố cục | Dời tab sang trái, sang phải (mới) | Ctrl+Shift+Mũi tên trái, Ctrl+Shift+Mũi tên phải | tab |
| Bố cục | Đóng tab đang chọn | Ctrl+Alt+W | workspace |
| Bố cục | Ghim, bỏ ghim tab | Ctrl+Shift+Enter | workspace |
| Bố cục | Phóng to group, trả group về cỡ cũ | Ctrl+Alt+M | workspace |
| Bố cục | Trả group đang phóng to về cỡ cũ (mới) | Esc | workspace |
| Bố cục | Hoàn tác bố cục | Ctrl+Alt+Z | mọi lúc |
| Bố cục | Làm lại bố cục | Ctrl+Alt+Y | mọi lúc |
| Canvas | Zoom vào, zoom ra | +, - | canvas đang hiện |
| Canvas | Zoom theo con trỏ | Ctrl+lăn chuột (chỉ để hiện) | canvas |
| Canvas | Vừa khung | Shift+1 | canvas đang hiện |
| Canvas | Vừa vùng chọn | Shift+2 | canvas đang hiện |
| Canvas | Zoom 100% | Shift+0 | canvas đang hiện |
| Canvas | Xếp ngang theo nhóm thiết bị | Shift+H | canvas đang hiện |
| Canvas | Xếp dọc theo nhóm thiết bị | Shift+V | canvas đang hiện |
| Canvas | Viewport kế tiếp, viewport trước | ], [ | canvas đang hiện |
| Canvas | Xoay các viewport trong vùng chọn | R | canvas đang hiện |
| Canvas | Thêm viewport | N | canvas đang hiện |
| Canvas | Ẩn hoặc hiện minimap | M | canvas đang hiện |
| Canvas | Công cụ chọn bằng khung | V | canvas đang hiện |
| Canvas | Công cụ chọn bằng lasso | L | canvas đang hiện |
| Canvas | Công cụ kéo canvas | H | canvas đang hiện |
| Canvas | Kéo canvas tạm thời | Giữ Space (chỉ để hiện) | canvas |
| Canvas | Dời vùng nhìn | mũi tên (canvas hoặc panel Viewport riêng đang có focus) | canvas |
| Canvas | Chọn mọi viewport | Ctrl+A | canvas |
| Canvas | Thêm hoặc bớt một viewport khỏi vùng chọn | Shift+bấm (chỉ để hiện) | canvas |
| Canvas | Bỏ các viewport trong vùng chọn | Delete | canvas |
| Canvas | Bỏ chọn | Esc | canvas |
| Canvas | Mở viewport chính thành panel | Enter | canvas |
| Canvas | Tắt bắt dính khi kéo | Giữ Alt (chỉ để hiện) | canvas |

Hai phím thu hoặc mở mép làm theo [bố cục CMS R5](cms-layout.md#r5-ba-trạng-thái-của-mép): đổi giữa Mở và trạng thái thu
chọn lần cuối của mép đó; Ctrl+\ ẩn hẳn cả hai rồi trả từng mép về như trước (owner 2026-12-27). Ctrl+J là của Chrome (owner 2026-12-26 bỏ mép dưới). Lệnh ở vùng bản ghi tác động bài đang làm ([bố cục CMS
R5](cms-layout.md#r5-ba-trạng-thái-của-mép)).

[CẦN LÀM RÕ: trên macOS, Cmd+Option+M thu nhỏ mọi cửa sổ; phím phóng to group trên macOS cần thử trên máy thật.]

```gherkin
Given canvas có focus, không ô nhập nào có focus
When người dùng nhấn Shift+H
Then viewport được xếp ngang theo nhóm thiết bị như canvas R6
When người dùng nhấn Ctrl+A rồi Delete
Then không viewport nào bị bỏ, vì canvas luôn giữ ít nhất một viewport
```

### R3. Bảng phím tắt

Ctrl+/ mở bảng phím tắt như danh sách phím của claude.ai (owner 2026-12-15, theo claude.ai). Bảng liệt kê mọi dòng của
R2, nhóm theo cột Nhóm, dùng chung component với phần Phím tắt trong Cài đặt.

- Đầu bảng là ô tìm có focus sẵn, gõ thì lọc theo tên lệnh hoặc phím.
- Cạnh ô tìm là nút "Ghi phím". Bấm nút thì tổ hợp phím nhấn tiếp theo, kể cả Esc, không chạy lệnh mà thành bộ lọc:
  bảng chỉ còn các dòng có phím đó. Ghi xong một tổ hợp, hoặc bấm lại nút, thì thôi ghi.
- Lúc không ghi, Esc hoặc Ctrl+/ thì đóng bảng.
- Giao diện theo dòng "Bảng tìm nhanh" của [design system R8](cms-ui-system.md#r8-thành-phần-dùng-chung).

```gherkin
Given CMS đang mở, không thứ gì đang nổi
When người dùng nhấn Ctrl+/ rồi bấm "Ghi phím" và nhấn Ctrl+B
Then bảng chỉ còn dòng "Thu hoặc mở mép trái" và mép trái không đổi trạng thái
```

## Giao diện và dữ liệu

| Loại | Tên | Vai trò |
| --- | --- | --- |
| File | `src/admin/app/keymap.ts` | Bảng `{ id, group, when, keys, shown, label, enabled, run }`; `when` là một vùng của R1, `shown` là chữ hiện thay `keys`; một bộ nghe `keydown` mỗi cửa sổ |
| Component | `src/admin/app/Shortcuts.tsx`: phần Phím tắt trong Cài đặt và bảng phím tắt | Một component: bảng nhóm theo cột Nhóm, có ô tìm theo tên lệnh hoặc phím và nút "Ghi phím" (R3) |

## UI

Theo [design system R8](cms-ui-system.md#r8-thành-phần-dùng-chung): phím trong khung theo dòng "Phím trong khung", tooltip
theo dòng "Tooltip", mục menu ghi phím theo dòng "Menu, popover".

## Kiểm tra

| R | Test hoặc command |
| --- | --- |
| R1 | `tests/admin/keymap.test.mjs` (hai dòng cùng phím thì dòng có vùng đứng trước thắng; phím một chữ của canvas chạy từ mọi chỗ trừ ô gõ chữ, phím bỏ, mở và chọn thì đợi focus của canvas; bộ gõ; phím không khớp thì không chặn), `tests/admin/editor.e2e.mjs` (F6 đi vòng các vùng, từ trong khung xem thử; mũi tên đi giữa các dòng, một lần Tab ra khỏi danh sách; phím một chữ chạy từ trang, dòng của cây và nút, không chạy từ ô nhập, ô gõ chữ của trang, hộp thoại và khi canvas bị che); cần e2e chữ tắt của menu khi có cửa sổ rời |
| R2 | `tests/admin/keymap.test.mjs`, `tests/admin/editor.e2e.mjs`; hoàn tác và làm lại nội dung: `tests/cms/draft-session.test.mjs` |
| R3 | `tests/admin/editor.e2e.mjs` (Ctrl+/ mở và đóng bảng, tìm theo tên, "Ghi phím" lọc theo tổ hợp, kể cả Esc, mà không chạy lệnh) |

## Gate còn mở

- Có code cho mọi dòng của R2, trừ F2: chưa danh sách nào của CMS có dòng đổi tên được nên dòng đó chưa có trong bảng.
- Chưa thử trên máy của nhân viên, đóng trước khi chốt bảng phím ở bước bảng phím của plan #1304: Ctrl+Shift+E có trùng
  phím của trình duyệt đang dùng không; danh sách phím trình duyệt giữ ở R1; phím ngoặc vuông với bộ gõ Telex; F6 có bị
  trình duyệt giữ để chuyển tới thanh địa chỉ không; chữ tắt của menu với bộ gõ Telex.
- Phím một chữ của canvas chạy cả khi canvas không có focus (owner 2026-12-28) mà chưa tắt hay đổi được, nên chưa đạt WCAG 2.1.4; chưa kiểm với
  trình đọc màn hình, người dùng nhập bằng giọng nói có thể chạy nhầm. Đóng cùng lượt thử trên máy nhân viên ở dòng trên.

## Chú thích thuật ngữ

- **Phím tắt**: tổ hợp phím chạy một lệnh mà không cần bấm chuột.
- **Focus**: phần đang nhận phím gõ, ví dụ một ô nhập hay canvas.
- **Vùng focus**: một trong các điều kiện cố định ở R1 mà mỗi phím gắn với.
- **Canvas xem thử**: mặt phẳng rộng chứa các viewport, kéo, zoom và pan được.
- **Viewport**: khung xem thử trang ở một cỡ màn hình.
- **Viewport chính**: viewport bấm hoặc thêm vào vùng chọn sau cùng; thanh viewport tác động lên nó và lăn chuột trên nó thì trang cuộn.
- **Group workspace**: group ở vùng giữa, chứa panel chính, chia được thành nhiều group.
- **Chữ tắt**: một chữ ghi bên phải mục menu; nhấn chữ đó khi menu mở thì chạy mục.
- **Roving focus**: cả danh sách là một chỗ dừng của phím Tab; mũi tên dời focus giữa các dòng bên trong.
- **Bảng phím tắt**: bảng mở bằng Ctrl+/ liệt kê mọi phím, tìm được theo tên hoặc bằng cách nhấn phím.
