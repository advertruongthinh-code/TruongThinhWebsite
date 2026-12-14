---
title: CMS bố cục
status: planned
source:
  - src/admin/dock/**
  - src/admin/popout.html
tests:
  - tests/admin/editor.e2e.mjs
updated: 2026-12-14
---

# CMS bố cục

## Mục đích

Owner 2026-12-14 yêu cầu bố cục CMS có đủ các tính năng sau của [Dockview](https://dockview.dev):

- nhóm mép (edge group);
- cửa sổ rời;
- dock vào mép: chỉ một số panel, mỗi panel chỉ một số mép (gói trả phí, tự làm);
- mép tự ẩn (gói trả phí, tự làm);
- phóng to group, chỉ group workspace;
- tràn tab nâng cao (gói trả phí, tự làm);
- tab ghim, chỉ group workspace (gói trả phí, tự làm);
- watermark;
- lịch sử bố cục (gói trả phí, tự làm);
- tab group;
- menu chuột phải;
- sắp lại tab có chuyển động.

Phần thuộc gói trả phí `dockview-enterprise` tự làm trên API miễn phí của `dockview`, không mua gói (owner 2026-12-14).

Spec này giữ panel, group và hành vi của dock. Giao diện từng phần của Dockview ở
[design system R10](cms-ui-system.md#r10-tùy-biến-từng-phần-của-dockview); phím ở
[bảng phím](cms-keymap.md#r2-bảng-phím); canvas trong panel Bài ở [canvas xem thử](cms-viewports.md); cách lưu bố cục ở
[tài khoản R4](cms-account.md#r4-cài-đặt-và-bố-cục). Khi code xong, R1 tới R6 và R11 của spec này thay
[dock R1 tới R4](cms-dock.md#r1-ghim-tab); các ngưỡng tự thu của [dock R3](cms-dock.md#r3-mở-thu-và-đổi-cỡ-nhóm-mép) giữ
nguyên. Toolbar xem trước của [dock R6](cms-dock.md#r6-toolbar-trong-panel-xem-trước) do
[thanh viewport](cms-viewports.md#r7-thanh-viewport-và-mở-viewport-thành-panel-riêng) thay, trừ nút định dạng chữ của
editor R5: chỗ của chúng quyết ở đợt sửa chữ tại chỗ ([canvas xem thử, Gate còn mở](cms-viewports.md#gate-còn-mở)).

[Dock R5](cms-dock.md#r5-tab-bản-ghi-trong-workspace) (tab bản ghi) vẫn có hiệu lực, đọc như sau với bố cục mới: "Chia
phải", "Chia dưới" nằm trong mục "Chuyển tới" (R10); các tab của cùng một bản ghi dùng chung một canvas
([canvas R9](cms-viewports.md#r9-bố-cục-canvas-lưu-theo-người)) và một nháp; panel "Còn thiếu" nay là "Kiểm tra
hiển thị"; không có thanh đáy (owner 2026-12-14 hoãn thanh trạng thái).

## Hành vi

### R1. Ba loại group

Dock có ba loại group. Mọi luật bên dưới đọc loại group từ đây.

| Loại group | Ở đâu | Chứa | Chia | Phóng to | Ghim tab | Tab group | Ra cửa sổ rời | Tự ẩn |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Group workspace | Vùng giữa | Panel chính (R2) | Có, thành nhiều group | Có | Có | Có | Có | Không |
| Nhóm mép | Mép trái, phải, dưới | Panel phụ (R3) | Không: mỗi mép một dãy tab, mỗi lúc hiện một panel | Không | Không | Không | Không | Có |
| Cửa sổ rời | Cửa sổ trình duyệt riêng | Một panel chính có `popout` (R12) | Không | Không | Không | Không | Đang là cửa sổ rời | Không |

Không có mép trên: thanh trên là khung cố định. Nhóm mép không có panel thì không chiếm chỗ. Dải icon mép trái luôn
còn vì có nút Cài đặt và nút Đăng xuất ([editor R1](cms-editor.md#r1-khung-làm-việc)). Group workspace nhỏ nhất 320 x
200 px; kéo đường chia không cho nhỏ hơn. Đóng tab cuối của một group workspace thì group đó gộp vào group bên cạnh.

```gherkin
Given workspace có hai group, group phải chỉ còn một tab
When người dùng đóng tab đó
Then workspace còn một group và mép trái, phải, dưới không đổi
```

### R2. Panel chính

Panel chính chỉ nằm trong group workspace hoặc cửa sổ rời. `panels.ts` là bảng duy nhất mô tả panel; bảng dưới là các
dòng `kind: 'main'` của nó. Cột Số bản là trường `single`, cột Ra cửa sổ rời là trường `popout`.

| Panel | id | Nội dung | Số bản | Ra cửa sổ rời |
| --- | --- | --- | --- | --- |
| Bài | `record` | Một bản ghi (bài, card, trang chuẩn, dữ liệu chung) với canvas các viewport ([canvas xem thử](cms-viewports.md)) | Một tab mỗi bản ghi, trừ khi chia (R10) | Có, khi spike B0 xác nhận khung xem thử trong cửa sổ rời lấy được dữ liệu xem thử |
| Viewport riêng | `viewport` | Một viewport tách khỏi canvas của bản ghi ([canvas R7](cms-viewports.md#r7-thanh-viewport-và-mở-viewport-thành-panel-riêng)) | Nhiều | Như Bài |
| Media | `media-manager` | Lưới toàn bộ media, upload, chi tiết ([media](cms-editor-media.md)) | Một | Có |
| So sánh | `compare` | Thay đổi chờ phát hành, nút Phát hành, quay về bản trước; chỉ có khi lệnh Phát hành của [editor vận hành R2](cms-editor-ops.md#r2-phát-hành-lên-site-chính) đã có code | Một | Không |
| Cài đặt | `settings` | Cá nhân, Tài khoản, Phím tắt, Profile màn hình ([tài khoản R4](cms-account.md#r4-cài-đặt-và-bố-cục)) | Một | Không |

[CẦN LÀM RÕ: khung xem thử lấy dữ liệu qua `window.TTPreview` của trang cha; trong cửa sổ rời trang cha đổi và khung tải
lại. Spike B0 thử đọc qua `window.opener`; chưa qua thì Bài và Viewport riêng có `popout: false`.]

- Tên tab của Bài là tên bản ghi. Tab tạm, tab giữ, chấm chưa lưu và việc mở lại bản ghi đã có tab theo
  [dock R5](cms-dock.md#r5-tab-bản-ghi-trong-workspace).
- Viewport riêng chỉ mở từ canvas ("Mở thành panel"); tên tab là "Viewport: " và tên profile. Vòng đời của nó ở
  [canvas R7](cms-viewports.md#r7-thanh-viewport-và-mở-viewport-thành-panel-riêng).
- Panel một bản đã mở thì lệnh mở chỉ chọn tab đó. Panel mới mở vào group workspace đang chọn.

```gherkin
Given Cài đặt đang mở ở group trái của workspace
When người dùng chọn group phải rồi bấm nút Cài đặt
Then group trái có tab "Cài đặt" được chọn và group phải không thêm tab nào
```

### R3. Panel phụ và mép được phép

Panel phụ chỉ nằm trong nhóm mép, chỉ ở các mép trong cột Mép được phép (trường `edges`); cột Mép mặc định là trường
`homeEdge`. Panel phụ không có nút đóng và không có lệnh đóng.

| Panel | id | Nội dung | Mép được phép | Mép mặc định | Lúc đầu |
| --- | --- | --- | --- | --- | --- |
| Nội dung | `content` | Danh sách bản ghi theo nhóm nội dung | Trái, phải | Trái | Panel đang hiện của mép trái; mép mở |
| Media chọn nhanh | `media-picker` | Lưới nhỏ để kéo ảnh vào trường ảnh của Thuộc tính | Trái, phải, dưới | Trái | Sau Nội dung |
| Thuộc tính | `props` | Trường của bản ghi hoặc chỗ đang chọn | Phải, trái | Phải | Panel đang hiện của mép phải; mép mở |
| Nháp | `drafts` | Thay đổi chưa lưu của mình | Phải, trái | Phải | Sau Thuộc tính |
| Kiểm tra hiển thị | `checks` | Chỗ còn thiếu và lỗi theo viewport của bản ghi đang mở | Dưới, phải | Dưới | Panel đang hiện của mép dưới; mép thu |
| Trạng thái | `status` | Staging và site chính đang ở bản nào, lần dựng gần nhất | Dưới | Dưới | Sau Kiểm tra hiển thị |
| Nhật ký | `log` | Ai làm gì, lúc nào | Dưới | Dưới | Sau Trạng thái |
| Thùng rác | `trash` | Bản ghi đã xóa trong 30 ngày | Dưới, trái | Dưới | Sau Nhật ký |

Media có hai panel: Media ở workspace để quản lý (R2), Media chọn nhanh ở mép để kéo ảnh vào bản ghi (owner chọn phương
án A, 2026-12-14). Thứ tự trong cột Lúc đầu là thứ tự tab trong mép. Tab ở mép trái, phải là icon; tab ở mép dưới là
icon kèm chữ; kéo một panel giữa mép bên và mép dưới thì tab đổi dạng theo
[design system R10](cms-ui-system.md#r10-tùy-biến-từng-phần-của-dockview).

```gherkin
Given bố cục mặc định
When người dùng mở menu chuột phải của icon "Nháp" ở mép phải, chọn "Chuyển tới"
Then menu con chỉ có "Mép trái"
```

### R4. Kéo thả và dock vào mép

- Panel chính thả được vào group workspace: vào giữa group thì thành tab, ra cạnh group thì chia thành group mới.
- Panel phụ thả được vào dãy tab của một mép có trong `edges` của nó. Mép đang trống mà được phép thì hiện vùng thả dọc
  theo cạnh cửa sổ trong lúc kéo. Kéo trong cùng mép thì đổi thứ tự tab.
- Panel phụ không thả được vào workspace; panel chính không thả được vào mép.
- Trong lúc kéo, chỉ chỗ thả hợp lệ với panel đang kéo sáng lên. Thả ở chỗ không hợp lệ thì panel về chỗ cũ.
- Mục "Chuyển tới" của menu chuột phải (R10) làm cùng việc mà không cần kéo, và cũng chỉ liệt kê chỗ hợp lệ.
- Tab đổi chỗ trong dãy tab có chuyển động theo dòng "Sắp lại tab" của
  [design system R10](cms-ui-system.md#r10-tùy-biến-từng-phần-của-dockview); người dùng bật giảm chuyển động thì đổi chỗ
  tức thì ([design system R11](cms-ui-system.md#r11-trạng-thái-focus-và-chuyển-động)).

```gherkin
Given bố cục mặc định
When người dùng kéo tab "Nháp" về phía mép dưới rồi thả
Then trong lúc kéo mép dưới không sáng và "Nháp" về lại mép phải
When người dùng kéo tab "Nháp" sang mép trái
Then mép trái có thêm tab icon "Nháp" và mép phải còn "Thuộc tính"
When người dùng kéo tab "Media chọn nhanh" vào giữa workspace
Then không chỗ nào trong workspace sáng và "Media chọn nhanh" về lại mép cũ
```

### R5. Mép tự ẩn

Mỗi mép có một cờ tự ẩn (`autoHide`), lưu cùng bố cục. Mặc định không mép nào tự ẩn: bấm tab ở dải thì panel mở và đẩy
workspace hẹp lại, bấm lại thì thu, theo các ngưỡng của [dock R3](cms-dock.md#r3-mở-thu-và-đổi-cỡ-nhóm-mép).

- Không có nút ghim ở đầu panel mép (owner 2026-12-14). Bật tắt tự ẩn bằng mục có dấu chọn "Tự ẩn mép này" trong menu
  chuột phải của dải icon mép đó (owner 2026-12-15); mép dưới dùng menu chuột phải của dãy tab của nó. Không có phím riêng cho lệnh này.
- Mép tự ẩn giữ ở dạng thu. Bấm tab, phím thu hoặc mở mép, hoặc chọn panel đó ở chuyển tab nhanh thì panel trượt ra đè
  lên workspace; workspace không đổi bề rộng. Bấm ra ngoài panel, bấm lại tab hoặc Esc thì panel thu về.
- Mỗi lúc chỉ một panel trượt đang mở; mở panel trượt của mép khác thì panel đang mở thu về.
- Kéo đổi cỡ panel trượt thì đổi cỡ của mép đó; cỡ dùng chung khi tắt tự ẩn.
- Bật tự ẩn thì mép thu về dải ngay. Tắt tự ẩn thì mép giữ dạng thu; bấm tab lần sau thì mở và đẩy workspace.
- Luật "mở một mép mà workspace quá hẹp thì mép bên kia tự thu" của dock R3 chỉ tính các mép không tự ẩn.
- Hoàn tác bố cục đưa cờ tự ẩn về như trước (R11).

[CẦN LÀM RÕ: panel trượt làm được chỉ bằng CSS (đổi vị trí phần tử mép sang lớp nổi) hay phải dời phần tử mép; spike B0
thử, và kiểm panel có bị dựng lại khi dời không.]

```gherkin
Given mép trái không tự ẩn và đang mở
When người dùng chuột phải dải icon mép trái, chọn "Tự ẩn mép này"
Then mép trái thu về dải và mục đó có dấu chọn khi mở lại menu
When người dùng bấm icon "Nội dung"
Then panel Nội dung trượt ra đè lên workspace và bề rộng workspace không đổi
When người dùng bấm vào workspace
Then panel Nội dung thu về dải
```

### R6. Tab ghim

Chỉ tab của group workspace ghim được; tab ở mép và tab ở cửa sổ rời không ghim được (owner 2026-12-14: tab ghim không
cho nhóm mép).

- Ghim bằng mục "Ghim tab" của menu chuột phải hoặc phím ghim tab của [bảng phím](cms-keymap.md#r2-bảng-phím). Bỏ ghim
  bằng cùng mục (lúc đó ghi "Bỏ ghim tab") hoặc cùng phím. Tab ghim không có nút đóng.
- Tab ghim đứng đầu group, trước mọi tab thường. Kéo tab thường lên trước các tab ghim thì nó bị đẩy về sau tab ghim
  cuối.
- Ghim một tab tạm thì nó thành tab giữ.
- Tab ghim không bị đóng bởi phím đóng tab, "Đóng các tab khác", "Đóng các tab bên phải" hay "Đóng tất cả"; muốn đóng
  thì bỏ ghim trước.
- Tab ghim không nằm trong tab group (R9): ghim một tab thì tab đó rời tab group.
- Tab ghim đưa ra cửa sổ rời thì thôi ghim.
- Trạng thái ghim nằm trong `params.pinned` của panel (R14).

```gherkin
Given group workspace có ba tab "A", "B", "C", tab "C" đang chọn
When người dùng ghim tab "C" rồi chọn "Đóng tất cả" ở menu chuột phải của tab "A"
Then group chỉ còn tab ghim "C", đứng đầu group
```

### R7. Tràn tab và chuyển tab nhanh

Hai đường tới một tab bị khuất, cùng một danh sách tab có ô tìm (owner 2026-12-14):

- Tràn tab: khi dãy tab ngang của một group không đủ chỗ (group workspace, mép dưới), tab thừa bị ẩn và một
  nút mũi tên hiện ngay sau tab cuối. Bấm nút mở danh sách chỉ các tab của group đó, theo thứ tự trên dãy tab; đầu danh
  sách là ô tìm có focus sẵn, gõ thì lọc theo tên tab (owner 2026-12-14). Bấm một dòng thì tới tab đó; bấm nút đóng của
  dòng thì đóng tab mà danh sách vẫn mở. Dòng của panel phụ và tab ghim không có nút đóng.
- Chuyển tab nhanh: phím chuyển tab nhanh của [bảng phím](cms-keymap.md#r2-bảng-phím) mở cùng danh sách đó nhưng gồm mọi
  tab của mọi group (workspace, mép, cửa sổ rời), tab mới dùng đứng trước. Mũi tên và Enter để chọn, Esc để đóng. Chọn tab
  của panel phụ thì mép đó mở (mép tự ẩn: panel trượt ra). Đây là đường tới mọi tab bằng bàn phím, vì module đi bằng phím
  của Dockview thuộc gói trả phí.
- Danh sách mở trong cửa sổ có focus lúc bấm phím hoặc nút. Phím bấm trong cửa sổ rời và trong khung xem thử đi theo
  [bảng phím R1](cms-keymap.md#r1-luật-chung).

[CẦN LÀM RÕ: chọn ở chuyển tab nhanh một tab đang ở cửa sổ rời có đưa được cửa sổ đó lên trước không; spike B0 thử.]

```gherkin
Given group workspace có mười hai tab và dãy tab chỉ đủ chỗ cho năm
When người dùng bấm nút mũi tên sau tab cuối và gõ "bảng"
Then danh sách chỉ còn các tab của group đó có chữ "bảng" trong tên
When người dùng nhấn Esc rồi nhấn phím chuyển tab nhanh, gõ "Nhật ký" và Enter
Then mép dưới mở và panel Nhật ký được chọn
```

### R8. Phóng to group

Chỉ group workspace phóng to được; nhóm mép và cửa sổ rời không có lệnh này.

- Phóng to bằng nút phóng to ở bên phải dãy tab, mục "Phóng to group" của menu chuột phải hoặc phím phóng to group của
  [bảng phím](cms-keymap.md#r2-bảng-phím). Bấm đúp tab không phóng to, vì bấm đúp tab tạm là giữ tab
  ([dock R5](cms-dock.md#r5-tab-bản-ghi-trong-workspace)).
- Group phóng to phủ hết vùng workspace; các mép giữ nguyên. Cùng nút, mục (lúc đó ghi "Trả group về cỡ cũ") hoặc phím
  thì trả group về cỡ cũ. Esc không trả về.
- Mở một tab vào group workspace khác, hoặc kéo tab ra khỏi group đang phóng to, thì group thôi phóng to.

```gherkin
Given workspace có hai group, mép trái mở
When người dùng chọn "Phóng to group" ở menu chuột phải của một tab group phải
Then group phải phủ hết vùng workspace và mép trái vẫn mở
When người dùng nhấn Esc
Then group phải vẫn phóng to
```

### R9. Tab group

Người dùng tự gom tab, tự đặt tên và màu (owner chọn phương án A, 2026-12-14). Chỉ có ở group workspace.

- Mục "Thêm vào nhóm tab" của menu chuột phải mở menu con: "Nhóm mới", các tab group đang có trong group đó (nhóm hiện
  tại có dấu chọn), và "Bỏ khỏi nhóm" khi tab đang trong một tab group.
- "Nhóm mới" tạo một chip trước tab, tên mặc định "Nhóm" kèm số thứ tự, ô tên có focus sẵn để đổi; màu là màu đầu tiên
  chưa dùng ở group đó trong sáu màu của [design system R9](cms-ui-system.md#r9-theme-dockview); đủ sáu màu rồi thì quay
  lại từ màu đầu.
- Bấm chip thì thu hoặc mở các tab của tab group. Menu chuột phải của chip: Đổi tên, Màu (sáu màu), Bỏ nhóm (tab còn
  lại), Đóng các tab trong nhóm.
- Kéo một tab sang group khác hoặc đưa tab ra cửa sổ rời thì tab rời tab group. Tab group không còn tab thì mất.
- Tab ghim không vào tab group (R6).
- Tab group lưu cùng bố cục (R14).

[CẦN LÀM RÕ: bản miễn phí của Dockview cho kéo tab vào, ra một tab group trong cùng group thế nào; spike B0 thử.]

```gherkin
Given group workspace có tab "A", "B", "C"
When người dùng chuột phải tab "A", chọn "Thêm vào nhóm tab" rồi "Nhóm mới", gõ "Công trình"
And chuột phải tab "B", chọn "Thêm vào nhóm tab" rồi "Công trình"
Then chip "Công trình" đứng trước "A" và "B"
When người dùng bấm chip "Công trình"
Then "A" và "B" ẩn, dãy tab còn chip và "C"
```

### R10. Menu chuột phải

Mọi menu chuột phải của dock dùng component menu chung của CMS, không dùng menu của Dockview. Danh sách mục theo `kind`
của panel đọc từ `panels.ts`.

| Chỗ bấm | Mục |
| --- | --- |
| Tab của group workspace | Cụm đóng: Đóng tab, Đóng các tab khác, Đóng các tab bên phải, Đóng tất cả. Cụm thao tác: Ghim tab, Phóng to group, Thêm vào nhóm tab. Cụm chuyển chỗ: Sắp lại (Sang trái, Sang phải), Chuyển tới (Chia phải, Chia dưới, Group mới bên phải, Group mới bên dưới, từng group workspace khác), Mở thành cửa sổ riêng |
| Tab của cửa sổ rời | Đóng tab, Đưa về cửa sổ chính |
| Icon ở dải mép trái, phải, hoặc tab ở mép dưới | Chuyển tới (các mép được phép khác của panel đó), Tự ẩn mép này |
| Chỗ trống của dải icon mép hoặc dãy tab mép dưới | Tự ẩn mép này |
| Chip của tab group | Đổi tên, Màu, Bỏ nhóm, Đóng các tab trong nhóm |

- "Chia phải", "Chia dưới" mở thêm tab của cùng bản ghi ở group mới bên phải hoặc bên dưới, theo
  [dock R5](cms-dock.md#r5-tab-bản-ghi-trong-workspace); "Group mới bên phải", "Group mới bên dưới" chuyển tab sang group
  mới. Hai mục chia chỉ có ở tab Bài.
- Mục không bao giờ dùng được ở một loại chỗ bấm thì không có trong menu đó: menu của mép không có Đóng, Ghim, Phóng to,
  Thêm vào nhóm tab, Mở thành cửa sổ riêng.
- Mục tạm thời không dùng được thì làm mờ, không ẩn, để vị trí các mục không đổi. Ví dụ: "Mở thành cửa sổ riêng" ở tab
  có `popout: false`; "Sang trái" ở tab đầu.
- Mục có phím thì ghi phím bên phải, lấy từ [bảng phím](cms-keymap.md#r2-bảng-phím).
- Mọi lớp nổi của CMS (menu, popover, danh sách tab, panel trượt) đóng khi người dùng bấm vào một khung xem thử: trang cha
  không nhận cú bấm đó, nên CMS đóng lớp nổi khi cửa sổ mất focus vào một khung.

```gherkin
Given bố cục mặc định, workspace có tab "Cài đặt"
When người dùng chuột phải tab "Cài đặt"
Then menu có "Mở thành cửa sổ riêng" làm mờ
When người dùng chuột phải icon "Thuộc tính" ở mép phải
Then menu chỉ có "Chuyển tới" và "Tự ẩn mép này", không có "Phóng to group" và "Ghim tab"
```

### R11. Lịch sử bố cục

- Mỗi thay đổi bố cục là một bước: thêm, đóng, di chuyển, sắp lại, ghim tab, chia, thu hoặc mở mép, kéo đổi cỡ, bật tắt
  tự ẩn, tạo, sửa, bỏ tab group, áp "Bố cục mặc định" hoặc một bố cục có tên.
- Thay đổi cách nhau dưới 400 ms gộp thành một bước. Giữ tối đa 25 bước.
- Không tạo bước: đổi tab hoặc group đang chọn, phóng to, mở hoặc đóng panel trượt của mép tự ẩn, mở hoặc đưa về cửa
  sổ rời, đổi cỡ cửa sổ. Vì vậy ghim và tab group mà tab mất khi đưa ra cửa sổ rời (R6, R9) không về khi hoàn tác.
- Hoàn tác và làm lại bố cục chỉ qua phím của [bảng phím](cms-keymap.md#r2-bảng-phím); khác hoàn tác nội dung.
- Hoàn tác không mở hay đóng cửa sổ rời; panel đang ở cửa sổ rời đứng yên.
- Hoàn tác có thể dựng lại panel. Panel lấy lại vị trí cuộn, ô tìm và chỗ đang chọn từ store theo id panel; khung xem
  thử dựng lại và cuộn về chỗ cũ như [canvas R1](cms-viewports.md#r1-canvas-và-viewport).
- Lịch sử nằm trong bộ nhớ của trang; tải lại CMS thì lịch sử trống.

[CẦN LÀM RÕ: `fromJSON` của Dockview có để yên panel đang ở cửa sổ rời khi hoàn tác không; spike B0 thử.]

```gherkin
Given bố cục mặc định
When người dùng kéo "Nháp" sang mép trái, rồi bật "Tự ẩn mép này" cho mép phải
And nhấn phím hoàn tác bố cục hai lần
Then "Nháp" về mép phải và mép phải hết tự ẩn như trước
```

### R12. Cửa sổ rời

Luật gốc ở [tài khoản R4](cms-account.md#r4-cài-đặt-và-bố-cục): panel chính tách ra cửa sổ trình duyệt riêng, đóng cửa
sổ hoặc tải lại CMS thì panel về chỗ cũ. Spec này thêm:

- Chỉ panel có `popout: true` (R2). Mở bằng mục "Mở thành cửa sổ riêng" của menu chuột phải; mỗi lần mở là một cửa sổ
  mới. Cửa sổ rời là một trang trống cùng origin, chứa đúng một panel: không thả thêm tab vào, không tràn tab, không tab
  ghim, không tab group, không phóng to, không mép.
- Đầu cửa sổ rời có tên panel và nút "Đưa về cửa sổ chính".
- Panel về chỗ cũ khi đóng cửa sổ rời, bấm "Đưa về cửa sổ chính" hoặc tải lại CMS; chỗ cũ không còn thì về group
  workspace đang chọn. Bố cục lưu server ghi panel ở chỗ cũ (R14).
- Cửa sổ rời dùng cùng mã phiên với cửa sổ chính ([tài khoản R3](cms-account.md#r3-một-nơi-sửa-một-lúc)) và có bộ nghe
  phím riêng ([bảng phím R1](cms-keymap.md#r1-luật-chung)).
- Trình duyệt chặn cửa sổ mới thì panel ở yên và CMS báo cần cho phép cửa sổ bật lên.

[CẦN LÀM RÕ: cửa sổ rời có nhận stylesheet và đổi theme theo cửa sổ chính không; spike B0 thử.]

```gherkin
Given cửa sổ rời đã được phép, panel Media đang mở ở group workspace
When người dùng chuột phải tab "Media", chọn "Mở thành cửa sổ riêng"
Then một cửa sổ mới hiện panel Media và group workspace không còn tab đó
When người dùng đóng cửa sổ đó
Then tab "Media" về lại group workspace cũ
```

### R13. Watermark

Luật gốc ở [tài khoản R4](cms-account.md#r4-cài-đặt-và-bố-cục): workspace trống hiện dấu logo mờ và câu "Chọn một trang
ở panel Nội dung để mở"; tải lại vẫn trống. Spec này thêm:

- Bên dưới câu đó là một dòng mẹo, rồi các lệnh hay dùng: Tạo bài mới, Mở Media, Mở Cài đặt.
- Dòng mẹo đổi mỗi 8 giây, xen giữa câu hướng dẫn và mẹo của các lệnh dùng được khi workspace trống, lấy từ
  [bảng phím](cms-keymap.md#r2-bảng-phím) theo vùng của lệnh. Tên lệnh và phím lấy từ bảng phím, không viết lại ở chỗ
  khác.
- Người dùng bật giảm chuyển động thì dòng mẹo không đổi.

```gherkin
Given workspace có một tab
When người dùng đóng tab đó
Then giữa workspace có dấu logo và câu "Chọn một trang ở panel Nội dung để mở"
When 8 giây trôi qua
Then dòng mẹo đổi sang một lệnh của bảng phím kèm phím của lệnh đó
```

### R14. Bố cục mặc định và lưu

Bố cục mặc định dựng từ `panels.ts`: workspace một group (trống, trừ lần đầu dùng CMS); mỗi panel phụ ở mép mặc định,
theo thứ tự và trạng thái cột Lúc đầu của R3; không mép nào tự ẩn; mép trái mở rộng 280 px, mép phải 380 px; cửa sổ hẹp theo [dock R3](cms-dock.md#r3-mở-thu-và-đổi-cỡ-nhóm-mép).

Lưu theo [tài khoản R4](cms-account.md#r4-cài-đặt-và-bố-cục): bố cục đang dùng lưu trên server trong
`account_prefs.workspace`, tự lưu sau thay đổi cuối; bố cục cũ trong `localStorage` không chuyển. Dạng lưu:

| Khóa | Nội dung |
| --- | --- |
| `v` | Số dạng lưu; chỉ đổi khi dạng lưu đổi, thêm bớt panel không đổi `v` |
| `dockview` | Bản major.minor của Dockview đã ghi `layout` |
| `layout` | `toJSON()` của Dockview, kèm `params.pinned` của từng panel (R6) và tab group (R9) |
| `edges` | Cờ tự ẩn của từng mép (R5) |
| `canvas` | Bố cục canvas theo loại nội dung ([canvas R9](cms-viewports.md#r9-bố-cục-canvas-lưu-theo-người)) |

- Trước khi lưu, panel đang ở cửa sổ rời được ghi vào group cũ của nó, nên tải lại hay lỗi trang vẫn còn tab đó.
- Đọc bố cục: panel lạ thì bỏ, kể cả id panel của bản cũ; panel Viewport riêng thì bỏ, viewport của nó ở trên canvas
  ([canvas R9](cms-viewports.md#r9-bố-cục-canvas-lưu-theo-người)); panel phụ thiếu về mép mặc định; panel chính thiếu thì không
  mở; panel phụ ở mép không được phép, hoặc panel chính ở mép, thì về mép mặc định hoặc group workspace.
- Khác bản major.minor của Dockview thì `layout` về Mặc định; `edges` và `canvas` giữ nguyên.
- Bố cục có tên giữ cả `edges`, vì đó là một phần của khung.
- Server từ chối lần lưu, hoặc dạng lưu vượt giới hạn của [tài khoản R4](cms-account.md#r4-cài-đặt-và-bố-cục), thì CMS
  giữ bố cục đã lưu được lần cuối, hiện một thông báo không chặn thao tác, và không gửi thân vượt giới hạn.

```gherkin
Given bố cục đã lưu có panel "Nháp" ở mép dưới
When người dùng mở CMS
Then "Nháp" nằm ở mép phải, các panel khác giữ chỗ đã lưu
```

## Giao diện và dữ liệu

| Loại | Tên | Vai trò |
| --- | --- | --- |
| File | `src/admin/dock/panels.ts` | Bảng panel duy nhất: `{ id, kind: 'main' \| 'edge', edges, homeEdge, popout, single, icon, title }` (R2, R3). Luật thả, menu chuột phải, dải icon mép, danh sách tab và bố cục mặc định đọc từ bảng này |
| File | `src/admin/dock/controller.ts` | Luật thả theo `kind` và `edges` (R4), cờ tự ẩn của mép (R5), tab ghim (R6), phóng to chỉ cho group workspace (R8), lịch sử bố cục (R11), cửa sổ rời (R12) |
| File | `src/admin/dock/layout.ts` | Bố cục mặc định, đọc và ghi dạng lưu (R14) |
| File | `src/admin/dock/tab-menu.ts` | Mục menu chuột phải theo chỗ bấm và `kind` (R10) |
| Component | `src/admin/dock/TabList.tsx` | Một danh sách tab có ô tìm, vẽ bằng `ui/Menu.tsx`; phạm vi một group (tràn tab) hoặc mọi group (chuyển tab nhanh); thứ tự trên dãy tab hoặc mới dùng trước (R7) |
| Component | `src/admin/dock/EdgePeek.tsx` | Panel trượt của mép tự ẩn (R5) |
| Component | `src/admin/dock/EdgeHeader.tsx` | Đầu panel mép: tên panel, nút riêng của panel, không nút ghim (R5) |
| Component | `src/admin/dock/Watermark.tsx` | Watermark (R13) |
| File | `src/admin/popout.html`, `src/admin/dock/PopoutBar.tsx` | Trang của cửa sổ rời và dải đầu của nó (R12) |
| Data | `layout`, `edges` của `account_prefs.workspace` | Dạng lưu (R14) |

## UI

Mọi phần nhìn thấy của dock (dãy tab, tab ghim, chip tab group, nút tràn tab, danh sách tab, dải icon mép, đầu panel
mép, panel trượt, vùng thả, menu chuột phải, watermark, cửa sổ rời) theo
[design system R10](cms-ui-system.md#r10-tùy-biến-từng-phần-của-dockview); spec này không giữ luật giao diện.

## Kiểm tra

| R | Test hoặc command |
| --- | --- |
| R1, R2, R3 | chưa có test; cần test đơn vị cho `panels.ts` (mỗi panel phụ có `homeEdge` nằm trong `edges`, panel chính không có `edges`, không id nào trùng), e2e gộp group khi đóng tab cuối, mở lại panel một bản đã có tab |
| R4 | `tests/admin/editor.e2e.mjs` có ca chặn thả giữa workspace và mép của `dock-tools.js`; cần thêm test đơn vị luật thả theo `edges` và e2e kéo "Nháp" về mép dưới không nhận |
| R5 | chưa có test; cần e2e bật tự ẩn qua menu dải icon, panel trượt không đổi bề rộng workspace, Esc thu, hoàn tác cờ tự ẩn |
| R6 | `tests/admin/editor.e2e.mjs` có ca ghim của `dock-tools.js`; cần thêm: ghim ở tab mép và tab cửa sổ rời bị từ chối, "Đóng tất cả" bỏ qua tab ghim |
| R7 | chưa có test; cần e2e nút tràn tab chỉ liệt kê tab của group và lọc theo ô tìm, phím chuyển tab nhanh tới panel phụ |
| R8, R9, R10 | chưa có test; cần e2e phóng to và Esc không trả về, tạo và thu tab group, menu của tab mép không có "Phóng to group", "Ghim tab", "Chia phải" mở thêm tab cùng bản ghi, bấm vào khung xem thử thì menu đóng |
| R11 | `tests/admin/editor.e2e.mjs` có ca hoàn tác bố cục; cần thêm: gộp dưới 400 ms, 25 bước, bật tắt tự ẩn là một bước, hoàn tác giữ vị trí cuộn của khung xem thử |
| R12 | chưa có test; cần e2e mở cửa sổ rời rồi đóng thì tab về chỗ cũ, mở cửa sổ rời rồi tải lại thì tab ở group cũ, kéo tab khác vào cửa sổ rời không nhận |
| R13 | chưa có test; cần e2e đóng hết tab workspace thì thấy watermark có câu hướng dẫn, đồng hồ giả cho nhịp 8 giây |
| R14 | chưa có test; cần e2e bố cục có panel ở mép không được phép về mép mặc định, bố cục giữ sau khi tải lại, `prefs-set` trả lỗi thì bố cục đang dùng không đổi |

## Gate còn mở

- Các dòng CẦN LÀM RÕ ở R2, R5, R7, R9, R11, R12 chờ spike B0 của plan #1304; kết quả ghi vào spec này trước khi làm phần
  đó.
- Chưa có code: mọi luật của spec này. Đóng theo các bước bố cục của card #1510 (bảng panel, mép tự ẩn, danh sách tab,
  tab group, cửa sổ rời).

## Chú thích thuật ngữ

- **Group**: một khung chứa các tab trong Dockview.
- **Group workspace**: group ở vùng giữa, chứa panel chính, chia được thành nhiều group.
- **Nhóm mép (edge group)**: group bám mép trái, phải hoặc dưới, thu được thành dải icon hoặc dãy tab.
- **Dải icon**: cột icon của mép trái hoặc mép phải khi mép thu; mỗi icon là một panel phụ.
- **Panel chính**: panel chỉ nằm trong group workspace hoặc cửa sổ rời.
- **Panel phụ**: panel chỉ nằm trong nhóm mép.
- **Mép tự ẩn**: mép có cờ tự ẩn; panel trượt ra đè lên workspace thay vì đẩy workspace.
- **Panel trượt**: panel của mép tự ẩn khi đang mở đè lên workspace.
- **Tab ghim**: tab giữ đầu group, không bị đóng nhầm.
- **Tab tạm**: tab mở bằng một lần bấm, bị thay khi mở bản ghi khác.
- **Tab giữ**: tab không bị thay khi mở bản ghi khác.
- **Tab group**: các tab trong một group gom sau một chip có tên và màu, thu gọn được.
- **Tràn tab**: các tab không đủ chỗ trên dãy tab, mở được qua nút mũi tên.
- **Chuyển tab nhanh**: danh sách tìm mọi tab của mọi group bằng bàn phím.
- **Cửa sổ rời (popout)**: cửa sổ trình duyệt riêng chứa một panel tách khỏi cửa sổ chính.
- **Bố cục có tên**: khung bố cục người dùng lưu dưới một tên trong Cài đặt để áp lại sau ([tài khoản R4](cms-account.md#r4-cài-đặt-và-bố-cục)).
- **Watermark**: nội dung hiện ở workspace khi không có tab nào.
- **Spike B0**: bước thử kỹ thuật của plan chuyển CMS sang React (#1304), không gộp code.
