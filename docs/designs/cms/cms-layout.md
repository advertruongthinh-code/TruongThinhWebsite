---
title: CMS bố cục
status: live
source:
  - src/admin/dock/**
tests:
  - tests/admin/editor.e2e.mjs
  - tests/admin/dock-model.test.mjs
updated: 2027-01-02
---

# CMS bố cục

## Mục đích

Owner 2026-12-14 yêu cầu bố cục CMS có đủ các tính năng sau của [Dockview](https://dockview.dev):

- nhóm mép (edge group);
- cửa sổ rời;
- dock vào mép: chỉ một số panel, mỗi panel chỉ một số mép (gói trả phí, tự làm);
- mép tự ẩn (gói trả phí, tự làm): nay thay bằng ba bậc của mép trái và nút ẩn của mép phải, như claude.ai (R5, owner 2026-12-26);
- phóng to group, chỉ group workspace;
- tràn tab nâng cao (gói trả phí, tự làm);
- tab ghim, chỉ group workspace (gói trả phí, tự làm);
- watermark;
- lịch sử bố cục (gói trả phí, tự làm);
- tab group;
- menu chuột phải;
- sắp lại tab có chuyển động;
- chia mép phải trên dưới (R15, owner 2026-12-26) và kéo vạch chia để ẩn, như claude.ai (R15, owner
  2026-12-25).

CMS chỉ có mép trái và mép phải (owner 2026-12-26): "các thông tin liên quan tới main work space thường nằm bên phải, các thông tin
liên quan tới toàn cục CMS (có tính chất scope global hơn) nên nằm bên trái". Khi hai yêu cầu đá nhau thì chỗ cho workspace được
ưu tiên.

Phần thuộc gói trả phí `dockview-enterprise` tự làm trên API miễn phí của `dockview`, không mua gói (owner 2026-12-14).

Spec này giữ panel, group và hành vi của dock. Giao diện từng phần của Dockview ở
[design system R10](cms-ui-system.md#r10-tùy-biến-từng-phần-của-dockview); phím ở
[bảng phím](cms-keymap.md#r2-bảng-phím); canvas trong panel Bài ở [canvas xem thử](cms-viewports.md); cách lưu bố cục ở
[tài khoản R4](cms-account.md#r4-cài-đặt-và-bố-cục). R1 tới R6 và R11 của spec này thay
[dock R1 tới R4](cms-dock.md#r1-ghim-tab). Các ngưỡng tự thu của [dock R3](cms-dock.md#r3-mở-thu-và-đổi-cỡ-nhóm-mép) đọc
như sau: 170px và 120px không còn là ngưỡng tự thu; cỡ tối thiểu của mép ở R5, kéo để ẩn ở R15. Hai câu "dải icon trái
luôn còn" và "Ctrl+B thu mép trái, không ẩn dải icon" của [dock R2](cms-dock.md#r2-workspace-và-nhóm-mép) thôi hiệu lực
(R1). Câu "Không chia trong mép" của dock R2 thôi hiệu lực với mép phải; mép trái không chia (R15, owner 2026-12-26). Toolbar xem trước của [dock R6](cms-dock.md#r6-toolbar-trong-panel-xem-trước) do
[thanh viewport](cms-viewports.md#r7-thanh-viewport-và-mở-viewport-thành-panel-riêng) thay, trừ nút định dạng chữ của
editor R5: chỗ của chúng quyết ở đợt sửa chữ tại chỗ ([canvas xem thử, Gate còn mở](cms-viewports.md#gate-còn-mở)).

[Dock R5](cms-dock.md#r5-tab-bản-ghi-trong-workspace) (tab bản ghi) vẫn có hiệu lực, đọc như sau với bố cục mới: "Chia
phải", "Chia dưới" nằm trong mục "Chuyển tới" (R10); các tab của cùng một bản ghi dùng chung một canvas
([canvas R9](cms-viewports.md#r9-bố-cục-canvas-lưu-theo-người)) và một nháp; panel "Còn thiếu" nay là "Kiểm tra
hiển thị"; không có thanh đáy (owner 2026-12-14 hoãn thanh trạng thái).

## Hành vi

### R1. Ba loại group

Dock có ba loại group. Mọi luật bên dưới đọc loại group từ đây.

| Loại group | Ở đâu | Chứa | Chia | Phóng to | Ghim tab | Tab group | Ra cửa sổ rời | Thu thành dải, tắt hẳn |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Group workspace | Vùng giữa | Panel chính (R2) | Có, thành nhiều group | Có | Có | Có | Có | Không |
| Nhóm mép | Mép trái, phải | Panel phụ (R3) | Mép phải: có, tới 2 nhóm mép trên dưới (R15); mép trái: không, một nhóm mép. Mỗi nhóm mép mỗi lúc hiện một panel | Không | Không | Không | Không | Mép trái: cả hai; mép phải: chỉ tắt hẳn. Theo cả mép, không theo từng nhóm (R5) |
| Cửa sổ rời | Cửa sổ trình duyệt riêng | Một panel chính có `popout` (R12) | Không | Không | Không | Không | Đang là cửa sổ rời | Không |

Không có mép trên và mép dưới (owner 2026-12-26): thanh trên là khung cố định. Nút Cài đặt và nút Đăng
xuất ở đáy mép trái ([editor R1](cms-editor.md#r1-khung-làm-việc)) ẩn theo khi mép trái tắt hẳn, như nút tài
khoản của claude.ai; lúc đó Cài đặt mở bằng phím, Đăng xuất hiện lại khi mép trái mở hoặc về dải (agent đề xuất). Group
workspace nhỏ nhất 320 x
200 px; kéo đường chia không cho nhỏ hơn. Đóng tab cuối của một group workspace thì group đó gộp vào group bên cạnh.

```gherkin
Given workspace có hai group, group phải chỉ còn một tab
When người dùng đóng tab đó
Then workspace còn một group và mép trái, phải không đổi
```

### R2. Panel chính

Panel chính chỉ nằm trong group workspace hoặc cửa sổ rời. `panels.ts` là bảng duy nhất mô tả panel; bảng dưới là các
dòng `kind: 'main'` của nó. Cột Số bản là trường `single`, cột Ra cửa sổ rời là trường `popout`, cột Làm mới là trường
`reload` (R10).

| Panel | id | Nội dung | Số bản | Ra cửa sổ rời | Làm mới |
| --- | --- | --- | --- | --- | --- |
| Bài | `record` | Một bản ghi (bài, card, trang chuẩn, dữ liệu chung) với canvas các viewport ([canvas xem thử](cms-viewports.md)) | Một tab mỗi bản ghi, trừ khi chia (R10) | Có | Tải lại các khung xem thử; nháp giữ nguyên |
| Viewport riêng | `viewport` | Một viewport của canvas mở ra riêng ([canvas R7](cms-viewports.md#r7-thanh-viewport-và-mở-viewport-thành-panel-riêng)) | Nhiều | Như Bài | Tải lại khung xem thử |
| So với site chính | `compare` | Bảng thay đổi chờ phát hành, nút Phát hành, quay về bản trước ([editor vận hành R2, R3](cms-editor-ops.md#r2-phát-hành-lên-site-chính)) | Một | Không | Tải lại danh sách thay đổi |
| Cài đặt | `settings` | Cá nhân, Tài khoản, Phím tắt, Cỡ màn hình ([tài khoản R4](cms-account.md#r4-cài-đặt-và-bố-cục)) | Một | Không | Không |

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

### R3. Panel phụ và mép của nó

Panel phụ chỉ nằm trong nhóm mép, và mỗi panel có một mép cố định (owner 2026-12-26): cột Mép là trường `edge`; cột Thẻ nổi là
trường `peek` (R5). Panel phụ không có nút đóng và không có lệnh đóng.

| Panel | id | Nội dung | Mép | Lúc đầu | Thẻ nổi |
| --- | --- | --- | --- | --- | --- |
| Nội dung | `content` | Bản ghi theo cây của site | Trái | Panel đang hiện của mép trái; mép ở dải icon (owner 2026-12-27) | Có |
| Media | `media` | Thư viện media: lưới, upload, chi tiết, chỗ đang dùng; kéo ảnh vào trang hay Thuộc tính ([media](cms-editor-media.md)) | Trái | Sau Nội dung | Không |
| Chưa lưu | `drafts` | Thay đổi chưa lưu của mình | Trái | Sau Media | Có |
| Trạng thái | `status` | Staging và site chính đang ở bản nào, lần dựng gần nhất | Trái | Sau Chưa lưu | Không |
| Nhật ký | `log` | Ai làm gì, lúc nào | Trái | Sau Trạng thái | Không |
| Thùng rác | `trash` | Bản ghi đã xóa trong 30 ngày | Trái | Sau Nhật ký | Có |
| Asset | `asset` | Ảnh và video của trang đang mở ([editor R4](cms-editor.md)) | Phải | Một mình ở nhóm trên của mép phải (R14); mép mở khi có bài trên màn hình (R5) | Không |
| Thuộc tính | `props` | Chỗ đang chọn và những gì chung của trang | Phải | Panel đang hiện của nhóm dưới | Không |
| Chỗ cần sửa | `checks` | Chỗ còn thiếu và lỗi theo viewport của bản ghi đang mở | Phải | Sau Thuộc tính | Không |

Mép trái giữ thứ của cả CMS, mép phải giữ thứ của bài đang mở. Media chỉ có một panel, ở mép trái
(owner 2026-12-28). Thứ tự trong bảng là thứ tự lúc đầu trong mép; người dùng
kéo để đổi (R4). Ở mép trái mỗi panel là một dòng icon kèm chữ, hoặc một icon khi mép ở dải; ở mép phải là tab icon kèm chữ, theo
[design system R10](cms-ui-system.md#r10-tùy-biến-từng-phần-của-dockview).

```gherkin
Given bố cục mặc định, một bài đang mở
When người dùng nhìn hai mép
Then mép trái là dải sáu icon từ "Nội dung" tới "Thùng rác", mép phải có nhóm trên với tab "Asset", nhóm dưới với tab "Thuộc tính" và "Chỗ cần sửa"
```

### R4. Kéo thả và dock vào mép

- Panel chính thả được vào group workspace: thả lên dãy tab hoặc vùng giữa của group thì thành tab; thả vào một nửa của
  group (trên, dưới, trái, phải) thì group chia đôi ở đó và tab nằm ở nửa mới (owner 2026-12-15, theo claude.ai).
- Mỗi vạch chia mang tên hai vùng hai bên: "Đổi cỡ" rồi tên các tab bên này, "và", tên các tab bên kia, ví dụ "Đổi cỡ
  Nội dung và Bảng hiệu A, Media"; phía mép dùng tên panel đang hiện (owner 2026-12-15, theo claude.ai).
- Panel phụ chỉ thả được trong mép của nó (owner 2026-12-26). Kéo dòng, icon hoặc tab trong mép thì đổi thứ tự. Thả tab của mép
  phải vào nửa trên hoặc nửa dưới của nhóm mép thì mép chia theo R15.
- "Một nửa" bắt đầu từ 30% bề rộng hoặc bề cao tính từ mỗi cạnh của group; phần ở giữa là vùng giữa (agent đề xuất).
- Panel phụ không thả được vào workspace; panel chính không thả được vào mép.
- Trong lúc kéo, chỉ chỗ dưới con trỏ sáng lên, và chỉ khi nó nhận được panel đang kéo; hình theo dòng "Chỗ thả khi kéo tab" của
  [design system R10](cms-ui-system.md#r10-tùy-biến-từng-phần-của-dockview). Thả ở chỗ không hợp lệ hoặc bấm Esc thì panel về chỗ cũ.
- Mục "Chuyển tới" của menu chuột phải (R10) làm cùng việc mà không cần kéo. Menu cũng chỉ liệt kê chỗ hợp lệ.
- Tab đang kéo trượt trong dãy theo con trỏ, các tab khác nhường chỗ; ra khỏi dãy thì nó thành thẻ nhỏ theo con trỏ (owner
  2026-12-26: "Chính tab trượt theo chuột"). Tab ghim giữ chỗ đầu dãy: tab khác không vào trước nó được. Hình và nhịp theo dòng
  "Sắp lại tab", "Tab đang kéo" của [design system R10](cms-ui-system.md#r10-tùy-biến-từng-phần-của-dockview); người dùng bật giảm
  chuyển động thì các tab đổi chỗ tức thì ([design system R11](cms-ui-system.md#r11-trạng-thái-focus-và-chuyển-động)).
- Dãy tab dài hơn chỗ của nó: đưa tab đang kéo tới gần một đầu dãy (32px) thì dãy tự cuộn về phía đó, càng sát đầu càng nhanh,
  từ 120 tới 900px mỗi giây (agent đề xuất). Bấm Esc thì dãy cuộn về chỗ lúc bắt đầu kéo.

```gherkin
Given bố cục mặc định
When người dùng kéo dòng "Chưa lưu" sang mép phải rồi thả
Then trong lúc kéo mép phải không sáng và "Chưa lưu" về lại mép trái
When người dùng kéo dòng "Chưa lưu" lên đầu mép trái
Then mép trái có "Chưa lưu" đứng trước "Nội dung"
When người dùng kéo dòng "Media" vào giữa workspace
Then không chỗ nào trong workspace sáng và "Media" về lại chỗ cũ
```

### R5. Ba trạng thái của mép

Mép trái có ba bậc như sidebar của claude.ai: mở, dải icon, tắt hẳn (owner 2026-12-26: "claude.ai có 3 bậc: show hết, show
icon, ẩn hết"). Mép phải có dãy tab ở đầu và chỉ có hai trạng thái: mở hoặc ẩn hẳn (owner 2026-12-26: "Tab ở đầu,
thu là ẩn hẳn"). Không có nút ghim, không có lệnh tự ẩn, không có panel trượt.

| Trạng thái | Mép nào | Vào bằng | Trông thế nào |
| --- | --- | --- | --- |
| Mở | Trái, phải | Nút của mép ở thanh trên, phím của mép, bấm icon ở dải, vùng mép trái | Mép trái: mỗi panel một dòng icon và chữ ở đầu nhóm mép, đáy có Cài đặt, Đăng xuất. Mép phải: dãy tab icon và chữ. Panel đẩy workspace hẹp lại; kéo vạch chia để đổi cỡ |
| Thu về dải | Trái | Nút, phím của mép, kéo vạch chia khi con trỏ cách cạnh cửa sổ 21px tới 99px | Dải icon 52px, đáy có Cài đặt, Đăng xuất |
| Tắt hẳn | Trái, phải | Trái: kéo vạch chia khi con trỏ cách cạnh cửa sổ 20px trở xuống, phím của mép. Phải: nút, phím của mép, kéo để ẩn (R15), không có bài trên màn hình | Rộng 0. Mép trái còn một vùng mép mảnh; mép phải chỉ còn nút của nó ở thanh trên |

- Thanh trên có một nút cho mỗi mép (owner 2026-12-26: "Một nút ở thanh trên"): mép trái ở đầu thanh, mép phải ở cuối thanh. Nút ghi
  "Mở mép trái", "Thu mép trái", "Mở mép phải", "Ẩn mép phải", và làm như phím của mép.
- Cỡ của mép khi mở: mép trái từ 200px, mép phải từ 280px, cả hai tới 560px. Hai mức 200px và 280px là số đo của sidebar và panel
  bên trên claude.ai; mức 560px (agent đề xuất).
- Kéo vạch chia của mép trái thì mép đổi bậc ngay dưới con trỏ: từ 100px trở lên thì mở và rộng bằng khoảng cách từ con trỏ tới
  cạnh cửa sổ, ít nhất 200px; 21px tới 99px là dải icon; 20px trở xuống là tắt hẳn. Kéo ngược ra thì mép hiện lại theo cùng các mốc.
  Không có lớp đỏ và viên "Ẩn"; đang ở bậc nào lúc thả thì giữ bậc đó. Phím, chuột phải hoặc cửa sổ đổi cỡ giữa lúc kéo thì mép về như
  trước lần kéo.
- Phím của mép ([bảng phím](cms-keymap.md#r2-bảng-phím)) và nút của mép đổi giữa Mở và trạng thái thu người dùng chọn lần cuối cho
  mép đó. Mép trái nhớ dải hoặc tắt hẳn, lúc đầu là dải; mép phải luôn là tắt hẳn. Lựa chọn lưu cùng bố cục (R14). Mở lại thì mép về
  cỡ trước lần thu, với đúng các nhóm mép và cỡ của chúng (R15).
- Ctrl+\ tác động cả hai mép (owner 2026-12-27): còn mép nào mở hay ở dải thì cả hai ẩn hẳn; đang ẩn cả hai thì mỗi mép về đúng trạng
  thái lúc bị phím này ẩn, kể cả sau khi tải lại. Mép mà người dùng đã tự ẩn trước khi bấm thì vẫn ẩn; cả hai đều do người dùng tự ẩn từng cái thì cả hai mở
  (agent đề xuất). Mép phải vẫn chỉ hiện khi có bài và đủ chỗ. Mỗi lần bấm là một bước của lịch sử bố cục (R11).
- Bấm dòng, icon hoặc tab của một panel thì hiện panel đó và mở mép; bấm panel đang hiện thì không thu mép (owner 2026-12-26).
- Vùng mép của mép trái: ở dải nó nằm trên vạch giữa dải và workspace, ở tắt hẳn nó nằm sát cạnh cửa sổ. Rê thì hiện tooltip "Kéo
  để đổi cỡ, bấm để mở"; bấm thì mở về cỡ cũ, kéo thì mép theo con trỏ như trên.
- Rê hoặc focus icon ở dải thì hiện tooltip tên panel và phím của mép.
- Khi mép trái thu về dải, panel có `peek: true` (R3) hiện thẻ nổi thay cho tooltip: thẻ nằm cạnh dải, đè lên workspace, không đẩy bố cục. Đầu thẻ
  là tên panel và phím của mép; dưới là tối đa 8 dòng đầu đang hiện trong panel, đọc từ dữ liệu của chính panel (agent đề xuất); không có dòng
  nào thì là một câu trạng thái, ví dụ "Không có gì chưa lưu". Bấm một dòng thì làm như bấm dòng
  đó trong panel. Thẻ đóng khi chuột rời cả icon lẫn thẻ, khi nhấn Esc hoặc bấm ra ngoài; mỗi lúc chỉ một thẻ.
- Thẻ nổi mở sau 500 ms như tooltip. Đang có thẻ mở thì đổi sang icon khác hoặc đóng sau 200 ms, nên chuột lướt qua các icon hay đi
  chéo vào thẻ không làm thẻ nhấp nháy. Có menu đang mở thì thẻ không mở. Bằng phím: focus vào icon thì thẻ mở, Tab đi từ icon vào các
  dòng, Esc đóng thẻ và trả focus về icon; icon nhận focus vì mép vừa thu thì không mở thẻ (agent đề xuất).
- Chọn panel phụ ở chuyển tab nhanh (R7) thì mép của nó mở.
- Luật "mở một mép mà workspace quá hẹp thì mép bên kia tự thu" của dock R3 đưa mép trái về dải, mép phải về tắt hẳn. Mép phải tắt
  hẳn vì vậy tự hiện lại khi đủ chỗ.

Mép phải chỉ hiện khi có bài trên màn hình (owner 2026-12-26: "ẩn"):

- Có bài trên màn hình là có ít nhất một group workspace đang hiện tab Bài hoặc Viewport riêng; khi một group phóng to (R8) thì chỉ
  tính group đó. Bài đang làm là bài được chọn gần nhất trong các bài còn trên màn hình.
- Mép phải hiện khi có bài trên màn hình, người dùng đang chọn mở (lúc đầu là mở) và workspace còn ít nhất 320px. Thiếu một điều thì
  mép ẩn hẳn, workspace lấy chỗ đó.
- Mép phải hiện thông tin của bài đang làm; nút Lưu, Hoàn tác và phím của chúng cũng tác động bài đó. Bấm sang một tab đặt cạnh bài
  thì vẫn là bài đó.
- Tự ẩn, tự hiện không đổi lựa chọn của người dùng, cỡ và cách chia, và không tạo bước ở lịch sử bố cục (R11). Người dùng đã ẩn mép
  phải thì mở bài khác cũng không tự bật lại.
- Không có bài trên màn hình: nút của mép phải mờ đi, giữ chỗ, vẫn focus được, tooltip ghi "Mở một bài để dùng mép phải"; bấm nút
  hoặc phím của mép không làm gì. Chuyển tab nhanh (R7) vẫn liệt kê panel của mép phải khi còn tab bài ở phía sau; chọn thì tab bài đó ra trước.
- Lưu mà còn thiếu nội dung hoặc bị từ chối thì CMS chọn tab của bài đó rồi mở mép phải ở chỗ cần sửa, kể cả khi người dùng đã ẩn mép.
- Con trỏ bàn phím đang ở mép phải lúc mép tự ẩn thì chuyển về tab vừa chọn.
- Mép thu về dải hay tắt hẳn không dựng lại panel: chữ đang gõ, vị trí cuộn và khung xem thử còn nguyên. Lúc đó panel
  không nhận focus (`inert`).

```gherkin
Given mép trái mở rộng 280px, trạng thái thu chọn lần cuối là dải
When người dùng kéo vạch chia của mép trái tới khi con trỏ cách cạnh cửa sổ 60px
Then mép trái thành dải icon ngay trong lúc kéo
When người dùng kéo tiếp tới sát cạnh cửa sổ rồi thả
Then mép trái tắt hẳn, chỉ còn vùng mép, và workspace rộng ra
When người dùng nhấn Ctrl+B hai lần
Then mép trái mở lại rộng 280px rồi tắt hẳn
When người dùng bấm vùng mép trái rồi bấm "Thu mép trái" ở thanh trên
Then mép trái mở rồi tắt hẳn, vì đó là trạng thái thu chọn lần cuối
Given mép trái đang ở dải
When người dùng rê chuột lên icon "Nội dung"
Then một thẻ nổi liệt kê các dòng đầu của Nội dung hiện cạnh dải và bề rộng workspace không đổi
Given mép phải đang mở
When người dùng bấm "Ẩn mép phải" ở thanh trên
Then mép phải ẩn hẳn, workspace rộng tới cạnh cửa sổ và nút ghi "Mở mép phải"
When người dùng mở một bài khác
Then mép phải vẫn ẩn
Given mép trái ở dải icon, mép phải đang mở
When người dùng nhấn Ctrl+\
Then cả hai mép ẩn hẳn, workspace rộng bằng cửa sổ
When người dùng tải lại trang rồi nhấn Ctrl+\
Then mép trái về dải icon và mép phải mở lại
```

```gherkin
Given cửa sổ rộng 1440px, tab "Bảng hiệu A" đang chọn, hai mép đang mở
When người dùng chuyển sang tab "Cài đặt"
Then mép phải ẩn hẳn, workspace rộng thêm 320px và nút mép phải mờ đi
When người dùng quay lại tab "Bảng hiệu A"
Then mép phải hiện lại rộng 320px với đúng panel trước đó
Given workspace chia đôi, bên trái là bài "Bảng hiệu A", bên phải là Cài đặt
When người dùng bấm vào group Cài đặt
Then mép phải vẫn hiện Thuộc tính của "Bảng hiệu A" và Ctrl+S lưu bài đó
When người dùng phóng to group Cài đặt
Then mép phải ẩn; trả group về cỡ cũ thì mép hiện lại
Given cửa sổ rộng 900px, đang ở tab "Cài đặt", mép trái mở 280px
When người dùng quay lại tab "Bảng hiệu A"
Then mép phải vẫn ẩn vì không đủ chỗ
When người dùng kéo cửa sổ rộng ra 1440px
Then mép phải hiện lại
```

### R6. Tab ghim

Chỉ tab của group workspace ghim được; tab ở mép và tab ở cửa sổ rời không ghim được (owner 2026-12-14: tab ghim không
cho nhóm mép).

- Ghim bằng mục "Ghim tab" của menu chuột phải hoặc phím ghim tab của [bảng phím](cms-keymap.md#r2-bảng-phím). Bỏ ghim
  bằng cùng mục (lúc đó ghi "Bỏ ghim tab") hoặc cùng phím. Tab ghim không có nút đóng.
- Tab ghim đứng đầu group, trước mọi tab thường. Kéo tab thường lên trước các tab ghim thì nó bị đẩy về sau tab ghim
  cuối.
- Ghim một tab tạm thì nó thành tab giữ.
- Tab ghim không bị đóng bởi phím đóng tab, "Đóng các tab khác" hay "Đóng tất cả"; muốn đóng
  thì bỏ ghim trước.
- Ghim tab trang có tab Viewport là ghim cả tab group (R9): nhóm vào phần ghim và thu lại, tab trang còn icon, mũi tên và "+n". Mở nhóm ra
  thì các tab Viewport đứng ngay sau nó, không dính đầu hàng và đóng được như thường. Tab Viewport không ghim riêng. "Đóng các tab khác",
  "Đóng tất cả" chừa cả nhóm ghim (agent đề xuất).
- Tab ghim đưa ra cửa sổ rời thì thôi ghim.
- Trạng thái ghim nằm trong `params.pinned` của panel (R14).

```gherkin
Given group workspace có ba tab "A", "B", "C", tab "C" đang chọn
When người dùng ghim tab "C" rồi chọn "Đóng tất cả" ở menu chuột phải của tab "A"
Then group chỉ còn tab ghim "C", đứng đầu group
```

### R7. Tràn tab và chuyển tab nhanh

Hai đường tới một tab bị khuất, cùng một danh sách tab có ô tìm (owner 2026-12-14):

- Tràn tab: khi dãy tab ngang của một group không đủ chỗ (group workspace), tab thừa bị ẩn và một
  nút mũi tên hiện ngay sau tab cuối. Bấm nút mở danh sách chỉ các tab của group đó, theo thứ tự trên dãy tab; đầu danh
  sách là ô tìm có focus sẵn, gõ thì lọc theo tên tab (owner 2026-12-14). Bấm một dòng thì tới tab đó; bấm nút đóng của
  dòng thì đóng tab mà danh sách vẫn mở. Dòng của panel phụ và tab ghim không có nút đóng.
- Chuyển tab nhanh: phím chuyển tab nhanh của [bảng phím](cms-keymap.md#r2-bảng-phím) mở cùng danh sách đó nhưng gồm mọi
  tab của mọi group (workspace, mép, cửa sổ rời), tab mới dùng đứng trước. Mũi tên và Enter để chọn, Esc để đóng. Chọn tab
  của panel phụ thì mép đó mở (R5). Đây là đường tới mọi tab bằng bàn phím, vì module đi bằng phím
  của Dockview thuộc gói trả phí.
- Danh sách mở trong cửa sổ chính; cửa sổ rời không có phím này ([bảng phím R1](cms-keymap.md#r1-luật-chung)). Phím khác bấm trong cửa sổ rời và trong khung xem thử đi theo
  [bảng phím R1](cms-keymap.md#r1-luật-chung).

[CẦN LÀM RÕ: chọn ở chuyển tab nhanh một tab đang ở cửa sổ rời có đưa được cửa sổ đó lên trước không; trình duyệt chạy ẩn
không chứng minh được, cần thử tay trên Chrome thật.]

```gherkin
Given group workspace có mười hai tab và dãy tab chỉ đủ chỗ cho năm
When người dùng bấm nút mũi tên sau tab cuối và gõ "bảng"
Then danh sách chỉ còn các tab của group đó có chữ "bảng" trong tên
When người dùng nhấn Esc rồi nhấn phím chuyển tab nhanh, gõ "Nhật ký" và Enter
Then mép trái mở và panel Nhật ký được chọn
```

### R8. Phóng to group

Chỉ group workspace phóng to được; nhóm mép và cửa sổ rời không có lệnh này.

- Phóng to bằng nút phóng to ở bên phải dãy tab, mục "Phóng to group" của menu chuột phải hoặc phím phóng to group của
  [bảng phím](cms-keymap.md#r2-bảng-phím). Bấm đúp tab không phóng to, vì bấm đúp tab tạm là giữ tab
  ([dock R5](cms-dock.md#r5-tab-bản-ghi-trong-workspace)).
- Group phóng to phủ hết vùng workspace; các mép giữ nguyên, trừ mép phải khi group đó không hiện bài (R5). Cùng nút, mục (lúc đó ghi "Hiện lại bố cục") hoặc phím
  thì trả group về cỡ cũ. Esc cũng trả về, như Expand của claude.ai (owner 2026-12-15, theo claude.ai), khi không còn thứ
  nổi nào để đóng, focus không ở ô nhập và canvas không còn vùng chọn để bỏ ([bảng phím R1](cms-keymap.md#r1-luật-chung)).
- Lúc một group đang phóng to, cạnh nút "Hiện lại bố cục" có thêm số group đang ẩn, ví dụ "+2" (owner 2026-12-27). Bấm số thì mở danh sách,
  mỗi dòng một group với tên các tab của nó; chọn một dòng thì group đó phóng to thay, tab đang chọn của nó nhận focus.
- Mở một tab vào group workspace khác, hoặc kéo tab ra khỏi group đang phóng to, thì group thôi phóng to.

```gherkin
Given workspace có hai group, mép trái mở
When người dùng chọn "Phóng to group" ở menu chuột phải của một tab group phải
Then group phải phủ hết vùng workspace, mép trái vẫn mở và nút phóng to ghi "Hiện lại bố cục"
When người dùng nhấn Esc khi focus ở tab đó
Then workspace hiện lại hai group như trước
Given group phải đang phóng to với một tab Bài, canvas của nó có focus và có hai viewport trong vùng chọn
When người dùng nhấn Esc hai lần
Then lần đầu bỏ vùng chọn và group vẫn phóng to, lần hai workspace hiện lại hai group
Given workspace có ba group, group có tab "Cài đặt" đang phóng to
When người dùng bấm "+2" rồi chọn dòng của group có tab "Trang chủ"
Then group đó phủ hết vùng workspace và nút số vẫn ghi "+2"
```

### R9. Tab group

Một tab group là tab trang và các tab Viewport riêng của cùng trang đó trong một hàng tab; CMS tự nhóm, người dùng không tự tạo nhóm
(owner 2026-12-28: "dùng color code cho các tab header cùng nhóm", "trong nhóm tab editor figma được xem là tab root, luôn xếp vị trí
đầu tiên"). Chỉ có ở group workspace.

**Thu, mở**

- Tab trang là tab gốc, luôn đứng đầu nhóm và có mũi tên ở đầu. Bấm mũi tên thì nhóm thu hoặc mở; bấm phần còn lại thì chọn tab.
  Bàn phím: mục "Thu nhóm tab", "Mở nhóm tab" của menu tab gốc (R10, agent đề xuất).
- Thu: các tab Viewport trượt vào sau tab gốc, tab gốc ghi "+n" (n là số tab đang ẩn). Đang chọn một tab bị ẩn thì tab gốc được chọn.
  Phím mũi tên trên dãy tab bỏ qua tab đang ẩn.
- Mở lại khi người dùng chọn một tab đang ẩn (chuyển tab nhanh, "Mở thành panel") hoặc đưa một tab Viewport về hàng.

**Màu**

- Cả nền tab nhuốm màu của nhóm theo [design system R10](cms-ui-system.md#r10-tùy-biến-từng-phần-của-dockview). CMS lấy màu đầu tiên
  trong sáu màu của [design system R9](cms-ui-system.md#r9-theme-dockview) mà chưa trang nào đang mở dùng; đủ sáu thì quay lại màu đầu.
  Đổi bằng mục "Màu" ở menu của tab gốc.
- Trang chưa có tab Viewport thì tab không màu. Tab Viewport đã tách sang hàng khác vẫn giữ màu.
- Tooltip và câu mô tả của tab Viewport ghi tên trang của nó, vì hai trang có thể cùng có "Viewport: Laptop" (agent đề xuất).

**Chỗ đứng**

- Mỗi trang nhớ thứ tự các tab Viewport theo cỡ màn hình, không theo id của viewport: bố cục canvas lưu theo loại nội dung nên id của
  trang này có thể là của trang khác. Tab mở lần đầu xếp cuối.
- Tab Viewport thả ở bất kỳ chỗ nào trên hàng có nhóm của nó, hoặc về từ cửa sổ riêng, thì trượt về đúng chỗ đã nhớ. Kéo nó trong đoạn
  của nhóm, hoặc "Sang trái", "Sang phải", thì đổi thứ tự được nhớ.
- Không tab nào đứng trước tab gốc trong nhóm. Tab khác thả vào giữa nhóm thì đứng ngay sau nhóm. "Sang trái", "Sang phải" ở tab gốc và
  tab ngoài nhóm đi qua cả một nhóm.
- Các tab Viewport ở hàng không có tab gốc vẫn đứng liền nhau và cùng màu, không có mũi tên. Tab gốc tới hàng đó thì đứng đầu.
- Kéo tab gốc trong hàng của nó thì cả nhóm đổi chỗ. Sang hàng khác: nhóm đang thu thì cả nhóm đi cùng, đang mở thì chỉ tab gốc đi.
  "Mở thành cửa sổ riêng" ở tab gốc thì nhóm mở ra và chỉ tab gốc đi, vì mỗi cửa sổ rời chứa một panel (R12).
- "Chia phải" cho hai tab gốc của một trang: mỗi hàng nhóm theo tab gốc của hàng đó, cùng màu, thu và mở cùng lúc. Hai tab gốc về cùng
  một hàng thì còn một, là tab đã ở sẵn hàng đó.

**Đóng**

- Đóng tab gốc cuối cùng của trang thì mọi tab Viewport của trang đóng theo, kể cả ở hàng hay cửa sổ khác; nháp vẫn giữ. Đóng một tab
  Viewport thì viewport hiện lại trên canvas ([canvas R7](cms-viewports.md#r7-thanh-viewport-và-mở-viewport-thành-panel-riêng)).

Màu, thứ tự và trạng thái thu lưu cùng bố cục cho các trang đang mở (R14).

```gherkin
Given trang "Trang chủ" có hai tab Viewport "Laptop", "Điện thoại" trên cùng hàng
When người dùng đưa "Laptop" sang group phải, rồi kéo nó về thả ở cuối hàng cũ
Then thứ tự là "Trang chủ", "Laptop", "Điện thoại"
When người dùng bấm mũi tên ở đầu tab "Trang chủ"
Then hàng còn "Trang chủ +2"
```

### R10. Menu chuột phải

Mọi menu chuột phải của dock dùng component menu chung của CMS, không dùng menu của Dockview. Danh sách mục theo `kind`
của panel đọc từ `panels.ts`.

Dấu "·" là vạch chia giữa hai cụm; "›" là mục có menu con; chữ trong ngoặc là chữ tắt của mục (L, R: agent đề xuất).

| Chỗ bấm | Mục |
| --- | --- |
| Tab của group workspace | Đóng tab, Đóng các tab khác, Đóng tất cả · Làm mới (L) · Ghim tab (không có ở tab Viewport), Phóng to group · Thu nhóm tab hoặc Mở nhóm tab, Màu › (chỉ tab trang có tab Viewport) · Sắp lại › (Sang trái, Sang phải), Chuyển tới › (Trái, Phải, Trên, Dưới, Chia phải, Chia dưới, từng group workspace khác), Mở thành cửa sổ riêng (R) |
| Tab ở mép phải | Chuyển tới › (Trên, Dưới khi mép chia được; Group của panel kia khi mép đã chia) |
| Dòng hoặc icon ở mép trái | Không có mục nào |

Menu tab theo menu tab của panel bên trên claude.ai (owner 2026-12-15, theo claude.ai):

- "Đóng các tab khác" ở một tab Viewport giữ tab đó và tab trang của nó; ở tab trang thì giữ cả tab group (R9).
- "Làm mới" chạy việc ở cột Làm mới của R2.
- "Trái", "Phải", "Trên", "Dưới" chuyển tab sang group mới ở phía đó, như kéo tab vào nửa đó của group (R4). "Chia
  phải", "Chia dưới" mở thêm tab của cùng bản ghi ở group mới bên phải hoặc bên dưới, theo
  [dock R5](cms-dock.md#r5-tab-bản-ghi-trong-workspace).
- Mục không áp dụng được cho chỗ bấm này thì không có trong menu, không làm mờ: ví dụ "Sang trái" ở tab đầu, "Làm mới" và
  "Mở thành cửa sổ riêng" ở tab Cài đặt, "Chia phải" ở tab không phải Bài. Menu không còn mục nào thì không mở.
- Mục ghi bên phải chữ tắt của nó, hoặc phím lấy từ [bảng phím](cms-keymap.md#r2-bảng-phím); khi menu mở, nhấn chữ hoặc
  phím đó thì chạy mục ([bảng phím R1](cms-keymap.md#r1-luật-chung)).
- Mọi lớp nổi của CMS (menu, popover, danh sách tab, thẻ nổi của dải) đóng khi người dùng bấm vào một khung xem thử: trang cha
  không nhận cú bấm đó, nên CMS đóng lớp nổi khi cửa sổ mất focus vào một khung.

```gherkin
Given bố cục mặc định, workspace có tab "Cài đặt" đứng đầu group
When người dùng chuột phải tab "Cài đặt"
Then menu không có "Làm mới", "Sang trái" và "Mở thành cửa sổ riêng"
When người dùng chuột phải tab "Thuộc tính" ở mép phải
Then menu chỉ có "Chuyển tới", không có "Phóng to group" và "Ghim tab"
When người dùng chuột phải một tab Bài rồi nhấn L
Then menu đóng và các khung xem thử của tab đó tải lại
```

### R11. Lịch sử bố cục

- Mỗi thay đổi bố cục là một bước: thêm, đóng, di chuyển, sắp lại, ghim tab, chia, ẩn một nhóm mép (R15), mở, thu về dải hoặc tắt hẳn một mép,
  kéo đổi cỡ, đổi thứ tự tab trong tab group, áp "Bố cục mặc định" hoặc một bố cục có tên.
- Thay đổi cách nhau dưới 400 ms gộp thành một bước. Giữ tối đa 25 bước.
- Không tạo bước: đổi tab hoặc group đang chọn, mép phải tự ẩn, tự hiện (R5), đổi tên tab, thu, mở hoặc đổi màu một tab group, phóng to, mở hoặc đóng thẻ nổi của dải, mở hoặc đưa về cửa
  sổ rời, đổi cỡ cửa sổ. Vì vậy ghim mà tab mất khi đưa ra cửa sổ rời (R6) không về khi hoàn tác.
- Hoàn tác và làm lại bố cục chỉ qua phím của [bảng phím](cms-keymap.md#r2-bảng-phím); khác hoàn tác nội dung.
- Hoàn tác không mở cửa sổ rời. Bước bị lùi có trước lúc tách thì cửa sổ rời đóng và panel về chỗ cũ (R12).
- Hoàn tác không dựng lại panel đang mở: chữ đang gõ, vị trí cuộn và khung xem thử giữ nguyên. Chỉ hoàn tác việc đóng tab
  mới dựng lại panel; panel đó lấy lại vị trí cuộn, ô tìm và chỗ đang chọn từ store theo id panel, khung xem thử tải lại và
  cuộn về chỗ cũ như [canvas R1](cms-viewports.md#r1-canvas-và-viewport).
- Lịch sử nằm trong bộ nhớ của trang; tải lại CMS thì lịch sử trống.

```gherkin
Given bố cục mặc định
When người dùng kéo "Chưa lưu" lên đầu mép trái, rồi kéo vạch chia của mép phải tới khi mép phải tắt hẳn
And nhấn phím hoàn tác bố cục hai lần
Then "Chưa lưu" về chỗ cũ và mép phải mở với cỡ như trước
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
- Tab Bài tách ra thì thành tab giữ, nên bài mở sau không thay nó. Bấm vào cửa sổ rời thì bài ở đó là bài đang làm: mép phải
  của cửa sổ chính theo nó. Bấm vào khung xem thử hay tab của một bài ở cửa sổ chính thì bài đó là bài đang làm, kể cả tab
  đang mở sẵn ở trước.
- Tách ra và đưa về không là bước của lịch sử bố cục (R11). Hoàn tác, làm lại bố cục thì
  đưa mọi cửa sổ rời về trước. Tab Viewport thì về đúng chỗ trong tab group của nó (R9).
- Hộp thoại chọn bản để giữ hiện ở cửa sổ chính; dải đầu của cửa sổ rời báo điều đó. Trang chặn
  ([tài khoản R3](cms-account.md#r3-một-nơi-sửa-một-lúc)) hiện ở mọi cửa sổ.
- Cửa sổ rời đổi theme cùng lúc với cửa sổ chính. Đưa panel ra và đưa về thì khung xem thử tải lại một lần mỗi chiều; chữ
  đang gõ ở phần ngoài khung giữ nguyên.
- Tải lại (F5) cửa sổ rời thì như đóng nó: panel về chỗ cũ.

```gherkin
Given cửa sổ rời đã được phép, bài "Bảng hiệu A" đang mở ở group workspace
When người dùng chuột phải tab "Bảng hiệu A", chọn "Mở thành cửa sổ riêng"
Then một cửa sổ mới hiện bài đó và group workspace không còn tab đó
When người dùng đóng cửa sổ đó
Then tab "Bảng hiệu A" về lại group workspace cũ
```

### R13. Watermark

Luật gốc ở [tài khoản R4](cms-account.md#r4-cài-đặt-và-bố-cục): workspace trống hiện dấu logo và câu "Chọn một trang
ở panel Nội dung để mở"; tải lại vẫn trống. Spec này thêm:

- Bên dưới câu đó là danh sách các panel mở được, như panel bên trống của claude.ai (owner 2026-12-15, theo claude.ai):
  Nội dung, Thư viện media, Chưa lưu, Cài đặt, rồi Tạo bài mới, Chuyển tab nhanh và Bảng phím tắt (các dòng: agent đề xuất). Tên panel lấy từ `panels.ts`; phím lấy từ
  [bảng phím](cms-keymap.md#r2-bảng-phím) nếu lệnh có phím, không viết lại ở chỗ khác. Bấm một dòng thì mở panel đó (panel
  phụ: mở mép của nó) hoặc chạy lệnh đó.
- Không có dòng mẹo đổi theo nhịp.
- Lần đầu dùng CMS, tab Bài mở sẵn nhận Trang chủ khi bài nạp xong và ở yên chỗ của nó: panel mà người dùng mở trong lúc chờ
  vẫn ở trước.

```gherkin
Given workspace có một tab
When người dùng đóng tab đó
Then giữa workspace có dấu logo, câu "Chọn một trang ở panel Nội dung để mở" và dòng "Cài đặt" kèm phím Ctrl+,
When người dùng bấm dòng "Media"
Then mép trái mở ở panel Thư viện media
```

### R14. Bố cục mặc định và lưu

Bố cục mặc định dựng từ `panels.ts`: workspace một group (trống, trừ lần đầu dùng CMS); mép trái một nhóm mép, mép phải hai nhóm, trên là Asset, dưới là Thuộc tính và Chỗ cần sửa (owner 2026-12-28); mỗi panel phụ ở mép của nó,
theo thứ tự và trạng thái cột Lúc đầu của R3, nên mép trái bắt đầu ở dải icon (owner 2026-12-27); bố cục đã lưu không đổi; trạng thái thu chọn lần cuối của mép trái là dải, của mép phải là tắt hẳn (R5); mép trái mở rộng 280 px, mép phải 320 px (owner 2026-12-26); cửa sổ hẹp theo [dock R3](cms-dock.md#r3-mở-thu-và-đổi-cỡ-nhóm-mép).

Lưu theo [tài khoản R4](cms-account.md#r4-cài-đặt-và-bố-cục): bố cục đang dùng lưu trên server trong
`account_prefs.workspace`, tự lưu sau thay đổi cuối; bố cục cũ trong `localStorage` không chuyển. Dạng lưu:

| Khóa | Nội dung |
| --- | --- |
| `v` | Số dạng lưu; chỉ đổi khi dạng lưu đổi, thêm bớt panel không đổi `v` |
| `dockview` | Bản major.minor của Dockview đã ghi `layout` |
| `layout` | `{ outer, inner }`: `toJSON()` của hai dock (mục Cách dựng). `outer` có các nhóm mép và cỡ của chúng (R15); `inner` là workspace, kèm `params.pinned` của từng panel (R6). Tab group của Dockview trong đó không được đọc lại: CMS dựng theo R9, nên bố cục cũ có nhóm tự tạo thì mất nhóm, còn tab |
| `edges` | Trạng thái của từng mép (mở, dải, tắt hẳn) và trạng thái thu chọn lần cuối (R5); `before` là trạng thái lúc Ctrl+\ ẩn cả hai mép. Mép phải lưu lựa chọn của người dùng, không lưu việc tự ẩn (R5); đã lưu là dải thì đọc thành tắt hẳn |
| `canvas` | Bố cục canvas theo loại nội dung ([canvas R9](cms-viewports.md#r9-bố-cục-canvas-lưu-theo-người)) |
| `tabs` | `{ "<loại>:<id>": { color, order, folded } }` của các trang đang mở (R9): màu, thứ tự tab Viewport theo cỡ màn hình, đang thu hay không. Màu lạ, trang không còn mở thì bỏ; bố cục có tên không giữ và không đổi |
| `tree` | Các nhánh đang mở của panel Nội dung ([editor R2](cms-editor.md#r2-panel-nội-dung)); bố cục có tên không giữ và không đổi |
| `pageMap` | Bản đồ trang cạnh canvas đang hiện hay ẩn, mặc định hiện; bố cục có tên không giữ và không đổi |
| `thumb` | Cỡ ảnh nhỏ ở panel Thư viện media, 72 tới 240px, mặc định 120; bố cục có tên không giữ và không đổi |

- Trước khi lưu, panel đang ở cửa sổ rời được ghi vào group cũ của nó, nên tải lại hay lỗi trang vẫn còn tab đó.
- Đọc bố cục: panel lạ thì bỏ, kể cả id panel của bản cũ; panel Viewport riêng thì bỏ, viewport của nó ở trên canvas
  ([canvas R9](cms-viewports.md#r9-bố-cục-canvas-lưu-theo-người)); panel phụ thiếu thì về cuối mép của nó, riêng Asset của bố cục lưu trước CMS 0.09 thì vào một nhóm mới ở trên, hoặc đứng đầu nhóm trên khi mép phải đã chia đôi; panel chính thiếu thì không
  mở; panel phụ ở mép không phải của nó thì về cuối mép của nó theo thứ tự ở R3, panel chính ở mép thì về group workspace; mép
  có nhiều nhóm mép hơn mức tối đa của R15 thì các nhóm thừa gộp vào nhóm đứng trước chúng; mép dưới của bản cũ bị bỏ qua. Thứ tự
  người dùng đã xếp trong một mép được giữ.
- Đọc bố cục, kể cả Mặc định, khi có bài trên màn hình (R5) mà mép trái và mép phải đang mở để lại cho workspace dưới 320px thì mép phải tắt hẳn; vẫn chưa đủ
  thì mép trái về dải. Cỡ và trạng thái thu chọn lần cuối của mép giữ nguyên (agent đề xuất).
- Khác bản major.minor của Dockview thì `layout` về Mặc định; `edges` và `canvas` giữ nguyên.
- Bố cục có tên giữ cả `edges`, vì đó là một phần của khung.
- Server từ chối lần lưu, hoặc dạng lưu vượt giới hạn của [tài khoản R4](cms-account.md#r4-cài-đặt-và-bố-cục), thì CMS
  giữ bố cục đã lưu được lần cuối, hiện một thông báo không chặn thao tác, và không gửi thân vượt giới hạn.

```gherkin
Given bố cục đã lưu có mép trái chia hai nhóm và "Thùng rác" ở mép dưới đang mở
When người dùng mở CMS
Then mép trái một cột có đủ sáu dòng, không có mép dưới, các tab của workspace còn nguyên
```

### R15. Chia mép phải và kéo để ẩn

Mép phải chia được thành hai nhóm mép trên dưới, để thấy cả Asset và Thuộc tính, hoặc cả Thuộc tính và Chỗ cần sửa; mép trái là một cột, không chia (owner
2026-12-26). Mọi vạch chia kéo được để ẩn, như panel của claude.ai (owner 2026-12-25); vạch của mép trái theo R5. Panel phụ vẫn chỉ vào mép, panel chính vẫn không vào mép (R4).

Chia mép:

- Thả tab của một panel phụ vào một nửa của nhóm mép thì nhóm đó chia đôi và tab nằm ở nửa mới, như chia workspace ở
  R4. Chỉ có nửa trên và nửa dưới. Thả tab vào giữa hoặc dãy tab của nhóm kia thì hai nhóm gộp lại.
- Tối đa 2 nhóm mép, mỗi nhóm cao tối thiểu 120px (agent đề xuất). Mép đã đủ 2 nhóm, hoặc thấp hơn 240px, thì hai nửa không sáng khi
  kéo.
- Mỗi nhóm mép có dãy tab và đầu panel riêng. Nhóm mép mất tab cuối vì tab bị kéo đi thì nhóm đó mất, nhóm bên cạnh
  chiếm chỗ. Mép chỉ còn một nhóm thì trở lại một dãy tab như trước.
- Vạch chia giữa hai nhóm mép đổi cỡ hai nhóm, mang tên theo R4, ví dụ "Đổi cỡ Thuộc tính và Chỗ cần sửa".
- Tắt hẳn, nút và phím của mép (R5) tính theo cả mép, không theo từng nhóm; mở lại thì vẫn chia như cũ.

Kéo để ẩn:

- Áp cho vạch chia giữa workspace và mép phải, giữa hai nhóm mép, và giữa hai group workspace; vạch giữa mép trái và workspace theo R5. Cách trượt và mờ dưới đây là số đo
  trên claude.ai ngày 2026-12-25; mốc sắp ẩn theo mockup PrintWork (owner 2026-12-26).
- Vạch chia luôn theo con trỏ, kể cả khi vùng đang kéo nhỏ hơn cỡ tối thiểu. Từ đó nội dung của vùng giữ cỡ tối thiểu, bám
  vào vạch chia, trượt khuất sau cạnh bên kia và mờ dần: độ đậm bằng `1 - 1,1 x (1 - cỡ / cỡ tối thiểu)`, không dưới 0,1.
- Vùng còn nửa cỡ tối thiểu trở xuống thì vào trạng thái sắp ẩn, kéo lại quá mốc đó thì hết. Vào và ra cùng một mốc.
- Thả khi vùng nhỏ hơn cỡ tối thiểu mà chưa sắp ẩn: vùng bật về cỡ tối thiểu trong 180 ms; người dùng bật giảm chuyển động
  thì về ngay.
- Thả trong trạng thái sắp ẩn:
  - ở vạch giữa workspace và mép phải: mép tắt hẳn (R5); mở lại thì về đúng các nhóm và cỡ cũ;
  - ở vạch giữa hai nhóm mép: nhóm sắp ẩn mất, các tab của nó nối vào sau các tab của nhóm bên kia vạch, không tab nào
    bị đóng; nhóm bên kia giữ panel đang hiện và chiếm chỗ (agent đề xuất thứ tự nối);
  - ở vạch giữa hai group workspace: làm như giữa hai nhóm mép, tab của group bị ẩn sang group bên kia.
- Đang kéo mà người dùng nhấn phím, bấm chuột phải, hoặc cửa sổ đổi cỡ thì lần kéo bị bỏ: vạch về chỗ trước lần kéo, không vùng
  nào ẩn, rồi lệnh của phím mới chạy. Đang bật về mà có phím hoặc cú bấm mới thì vùng về ngay cỡ tối thiểu trước (agent đề xuất).
- Phím (agent đề xuất): focus vào vạch chia, Mũi tên đổi cỡ và dừng ở cỡ tối thiểu, không ẩn. Shift+Mũi tên về phía một
  vùng thì ẩn ngay vùng đó, như thả trong trạng thái sắp ẩn; Shift+Mũi tên về phía workspace không làm gì. Ví dụ: ở vạch
  giữa mép trái và workspace, Shift+Mũi tên trái thu mép trái về dải; ở vạch giữa hai nhóm xếp chồng, Shift+Mũi tên lên ẩn
  nhóm trên. Sau đó focus về tab đang hiện của nhóm nhận tab, hoặc về group workspace đang chọn khi mép đã thu.
- Giao diện của trạng thái sắp ẩn ở [design system R10](cms-ui-system.md#r10-tùy-biến-từng-phần-của-dockview).

```gherkin
Given bố cục mặc định, cửa sổ cao 900px, một bài đang mở
When người dùng kéo tab "Chỗ cần sửa" vào nửa dưới của mép phải rồi thả
Then mép phải có hai nhóm xếp chồng, nhóm dưới chỉ có "Chỗ cần sửa"
When người dùng kéo vạch chia giữa hai nhóm xuống tới khi nhóm dưới còn cao 80px
Then vạch theo con trỏ, nội dung nhóm dưới mờ đi và chưa có viên "Ẩn"
When người dùng thả
Then nhóm dưới bật về cao 120px
When người dùng kéo lại tới khi nhóm dưới còn cao 50px
Then vạch ở trạng thái sắp ẩn
When người dùng thả
Then mép phải còn một nhóm có tab "Thuộc tính" và "Chỗ cần sửa"
When người dùng focus vạch chia giữa mép trái và workspace rồi nhấn Shift+Mũi tên trái
Then mép trái thu về dải và focus về group workspace đang chọn
```

## Giao diện và dữ liệu

| Loại | Tên | Vai trò |
| --- | --- | --- |
| File | `src/admin/dock/panels.ts` | Bảng panel duy nhất: `{ id, kind: 'main' \| 'edge', edge, popout, single, reload, peek, icon, title }` (R2, R3). Luật thả, menu chuột phải, dòng và icon ở mép trái, thẻ nổi, danh sách tab, watermark và bố cục mặc định đọc từ bảng này |
| File | `src/admin/dock/sash.ts` | Kéo để ẩn, tên và phím của vạch chia (R4, R15); theo con trỏ khi kéo mép trái (R5) |
| File | `src/admin/dock/popout.ts` | Mở, đưa về và đồng bộ theme cửa sổ rời (R12) |
| File | `src/admin/dock/rules.ts` | Phần quyết định không cần DOM: cỡ tối thiểu, chỗ thả và nửa được phép (R4, R15), đổi trạng thái mép và các mốc kéo mép trái (R5), ngưỡng và độ mờ khi kéo để ẩn (R15), thứ tự và việc đóng tab ghim (R6) |
| File | `src/admin/dock/history.ts` | Các bước của lịch sử bố cục, nhận bản chụp bố cục (R11) |
| File | `src/admin/dock/controller.ts` | Nối `rules.ts`, `history.ts`, `layout.ts` vào hai dock: luật thả (R4), ba trạng thái của mép và mép phải theo bài trên màn hình (R5), chia mép và kéo để ẩn (R15), tab ghim (R6), phóng to chỉ cho group workspace (R8), lịch sử bố cục (R11). Nhận bố cục đã lưu từ người gọi và báo bố cục mới sau mỗi thay đổi (R14); `src/admin/app/prefs.ts` gửi lên server |
| Component | `src/admin/dock/Dock.tsx` | Khung quanh hai dock: dòng, dải icon và đáy của mép trái, vùng mép trái, tab, menu chuột phải (R4, R5, R10) |
| File | `src/admin/dock/layout.ts` | Bố cục mặc định, đọc và ghi dạng lưu, khung của bố cục có tên (R14) |
| File | `src/admin/dock/tab-menu.ts` | Mục menu chuột phải theo chỗ bấm và `kind`, bỏ mục không áp dụng được (R10) |
| Component | `src/admin/dock/TabList.tsx` | Một danh sách tab có ô tìm, vẽ bằng `ui/Menu.tsx`; phạm vi một group (tràn tab) hoặc mọi group (chuyển tab nhanh); thứ tự trên dãy tab hoặc mới dùng trước (R7) |
| Component | `src/admin/dock/EdgePeek.tsx` | Thẻ nổi của dải cho panel có `peek: true` (R5); dòng của thẻ do từng panel đưa ra, `src/admin/app/Editor.tsx` nối theo id panel |
| Component | `src/admin/dock/EdgeToggle.tsx` | Nút của một mép ở thanh trên (R5) |
| Component | `src/admin/dock/Watermark.tsx` | Watermark (R13) |
| File | `src/admin/dock/PopoutBar.tsx` | Dải đầu của cửa sổ rời (R12); trang của cửa sổ là khung trống `/admin/preview.html` của xem trước |
| Data | `layout`, `edges` của `account_prefs.workspace` | Dạng lưu (R14) |

### Cách dựng

Kết quả spike B0 ngày 2026-12-25 trên `dockview-react` 8.11.1, bản miễn phí, Chromium. Chỉ ghi chỗ phải làm khác mặc định
của thư viện:

- Hai dock lồng nhau. Mép có sẵn của Dockview (`addEdgeGroup`) không chia được thành nhiều nhóm, nên dock ngoài giữ các nhóm
  mép như group thường, quanh một group giữa có `locked = "no-drop-target"`, ẩn đầu group và `renderer: "always"`. Group giữa
  chứa dock trong là workspace. Kéo giữa workspace và mép vì vậy luôn bị từ chối (R4), phóng to và watermark chỉ ở workspace
  (R8, R13).
- Dòng và dải icon của mép trái tự dựng: các dòng vẽ vào đầu nhóm mép, dãy tab của Dockview ở đó bị ẩn. Vạch chia của mép trái không để Dockview kéo: CMS tự đặt
  cỡ và bậc theo con trỏ (R5). Mép đang mở có cỡ tối thiểu bằng cỡ tối đa để cửa sổ đổi cỡ không kéo giãn nó; đặt lại sau mỗi lần nạp
  bố cục.
- Mọi panel dùng `renderer: "always"`, và mọi lần nạp bố cục gọi `fromJSON(json, { reuseExistingPanels: true })`. Thiếu một
  trong hai thì hoàn tác tải lại khung xem thử.
- Kéo để ẩn (R15) dùng chính vạch chia của Dockview: lúc nhấn chuột thì bỏ cỡ tối thiểu, đọc cỡ theo từng nhịp chuột, lúc thả
  thì trả cỡ tối thiểu. Phần bật về và phần đổi cỡ bằng phím phát lại sự kiện chuột vào vạch, nên phải chạy lại e2e này mỗi
  khi nâng Dockview.
- Lịch sử bố cục (R11) không chỉ nghe `onDidLayoutChange`, vì sự kiện này không báo khi kéo cỡ mép hay thu mép.
- Cửa sổ rời (R12) mở bằng `window.open` và chuyển chính phần tử của panel sang cửa sổ đó, React vẽ tiếp qua portal; không dùng `addPopoutGroup`: với hàm
  đó, hoàn tác bố cục đóng cửa sổ. Lúc mở, CMS đặt `TTPreview` và `TTDrop` của nó lên cửa sổ rời, để khung xem thử ở đó hỏi
  `window.parent` như ở cửa sổ chính.
- Dock workspace lấy cỡ từ group quanh nó ngay khi group đổi cỡ. Bộ theo dõi cỡ của Dockview không tắt được và báo trễ một
  khung hình, nên CMS đặt lại cỡ đúng ngay sau nó, trước khi khung đó được vẽ; thiếu bước này thì kéo nhanh một mép làm hở nền cạnh
  workspace (owner báo 2026-12-26).
- Kéo tab (R4) không dùng kéo thả của Dockview (`disableDnd`): với kéo thả HTML5, hệ điều hành vẽ ảnh kéo nên tab không trượt trong
  dãy được. CMS nghe `pointermove`, đo mọi chỗ thả hợp lệ một lần lúc bắt đầu, không đổi và không lưu bố cục trong lúc kéo; lúc thả
  mới gọi `moveTo`. Chỉ chuột và bút kéo được (CMS chỉ mở trên máy tính).

## UI

Mọi phần nhìn thấy của dock (dãy tab, tab ghim, màu và mũi tên của tab group, nút tràn tab, danh sách tab, dòng và dải icon của mép trái, nút của mép ở
thanh trên, thẻ nổi của dải, vùng mép trái, trạng thái sắp ẩn, vùng thả, menu chuột phải, watermark, cửa sổ rời) theo
[design system R10](cms-ui-system.md#r10-tùy-biến-từng-phần-của-dockview); spec này không giữ luật giao diện.

## Kiểm tra

| R | Test hoặc command |
| --- | --- |
| R1, R2, R3 | `tests/admin/dock-model.test.mjs` (bảng `panels.ts`: panel phụ có `edge` là `left` hoặc `right`, panel chính có `edge` là `null`, không id nào trùng); `tests/admin/editor.e2e.mjs`: đóng tab cuối của một group, mở lại panel một bản đã có tab |
| R4 | `tests/admin/dock-model.test.mjs` (luật thả, mỗi panel một mép); `tests/admin/editor.e2e.mjs` (kéo "Chưa lưu" sang mép phải, panel phụ vào workspace, Bài vào mép đều không nhận và chỉ chỗ hợp lệ sáng, đổi thứ tự trong mép trái, Esc khi đang kéo, "Chuyển tới", tên vạch chia, dãy tự cuộn khi giữ tab ở đầu dãy và Esc trả lại chỗ cuộn) |
| R5 | `tests/admin/dock-model.test.mjs` (phím của mép nhớ trạng thái thu chọn lần cuối, mốc 20px và 100px, mép phải không có dải, Ctrl+\ ẩn rồi trả cả hai mép); `tests/admin/editor.e2e.mjs` (lần đầu mép trái ở dải, Ctrl+\ qua một lần tải lại, ba bậc của mép trái ngay trong lúc kéo, phím của mép nhớ trạng thái thu, bấm và kéo vùng mép, bấm dòng của panel đang hiện không thu mép, nút ở thanh trên, cửa sổ 768px; mép phải ẩn khi không có bài trên màn hình và về lại cùng bài, giữ lựa chọn ẩn của người dùng, theo group phóng to, chờ khi không đủ chỗ, tự mở khi lưu còn thiếu; thẻ nổi: các dòng đầu, bề rộng workspace không đổi, bấm một dòng, chuột lướt qua, rời ra, Esc, bấm ra ngoài, đi bằng phím); `tests/admin/keymap.test.mjs` (Esc đóng thẻ trước khi trả group phóng to) |
| R6 | `tests/admin/dock-model.test.mjs` (thứ tự và việc đóng tab ghim); `tests/admin/editor.e2e.mjs` (ghim, Delete không đóng tab ghim, menu tab mép không có "Ghim tab", "Đóng các tab khác" bỏ qua tab ghim, tab ghim giữ kiểu ghim sau khi tải lại); cần thêm: tab cửa sổ rời không ghim được |
| R7 | `tests/admin/editor.e2e.mjs` (nút tràn tab chỉ liệt kê tab của group và lọc theo ô tìm, đóng một dòng thì danh sách vẫn mở, hết tràn thì hết nút, phím chuyển tab nhanh tới panel phụ, tab mới dùng đứng trước) |
| R8 | `tests/admin/editor.e2e.mjs` (phóng to, mép giữ nguyên, Esc đóng menu rồi mới trả group về; số group đang ẩn, chọn một group ở danh sách bằng chuột và phím) |
| R9, R10 | `tests/admin/editor.e2e.mjs` (menu của tab mép phải chỉ có "Chuyển tới", chia và gộp bằng menu; tab group: thu bằng mũi tên khi đang chọn tab Viewport, mở bằng chuyển tab nhanh, tách rồi về đúng chỗ, kéo đổi thứ tự và hoàn tác, đóng tab trang, kéo tab trang khi mở và khi thu, ghim, đổi màu; phím dời tab; menu của tab đầu không có "Sang trái"); `tests/admin/dock-model.test.mjs` (thứ tự của một hàng, từng ô khi dời, thứ tự được nhớ, màu của trang mới, đọc mục `tabs` hỏng); "Chia phải" mở thêm tab cùng bản ghi, "Làm mới" chỉ tải lại khung của tab đó, "Đóng tab" ở tab cuối của group; cần e2e bấm vào khung xem thử thì menu đóng |
| R11 | `tests/admin/dock-model.test.mjs` (gộp dưới 400 ms, 25 bước, việc không tạo bước); `tests/admin/editor.e2e.mjs` (thu mép và chuyển panel là một bước, hoàn tác giữ chữ, vùng chọn, vị trí cuộn và không tải lại khung xem thử, cửa sổ đổi cỡ lúc vạch đang bật về vẫn giữ bước đó) |
| R12 | `tests/admin/editor.e2e.mjs` (tách tab Bài: xem thử, sửa, hoàn tác nội dung, menu, zoom, bấm tab ở cửa sổ chính thì làm tiếp bài ở đó; đóng, F5, nút đưa về, hoàn tác bố cục và tải lại CMS đều trả tab về chỗ cũ; bài khác không thay tab đã tách; trình duyệt chặn cửa sổ), `tests/admin/dock-model.test.mjs` (chỗ cũ trong bố cục lưu) |
| R13 | `tests/admin/editor.e2e.mjs` (đóng hết tab thì thấy watermark, tải lại vẫn trống, bấm một dòng thì panel mở, "Tạo bài mới" mở hộp thoại tạo bài News); `tests/admin/accounts.e2e.mjs` (Trang chủ nạp xong sau thì Cài đặt vẫn ở trước) |
| R14 | `tests/admin/dock-model.test.mjs` (bố cục mặc định, từng luật đọc, dữ liệu hỏng, ghi panel ở cửa sổ rời, giới hạn độ dài, khung của bố cục có tên); `tests/admin/editor.e2e.mjs` (giữ sau khi tải lại, panel ở mép không phải của nó về đúng mép, dữ liệu hỏng, `prefs-set` trả lỗi thì bố cục trên màn hình không đổi) |
| R15 | `tests/admin/dock-model.test.mjs` (nửa được phép, tối đa 2 nhóm, ngưỡng sắp ẩn, độ mờ); `tests/admin/editor.e2e.mjs` kéo bằng chuột thật: chia mép phải, mốc nửa cỡ tối thiểu, lớp đỏ theo vùng, workspace và panel trong nó lấp đầy chỗ ở từng khung hình được vẽ, bật về cỡ tối thiểu, gộp tab khi ẩn một nhóm, mũi tên và Shift+Mũi tên trên vạch, giảm chuyển động. Chạy lại cả file này mỗi khi nâng Dockview |

## Gate còn mở

- Dòng CẦN LÀM RÕ ở R7 đóng bằng một lần thử tay trên Chrome, khi làm cửa sổ rời.
- Watermark (R13) mới có các dòng Nội dung, Thư viện media, Chưa lưu, So với site chính, Cài đặt, Tạo bài mới (tạo bài News), Chuyển tab nhanh, Bảng phím tắt; dòng khác thêm cùng thứ nó mở.

## Chú thích thuật ngữ

- **Group**: một khung chứa các tab trong Dockview.
- **Group workspace**: group ở vùng giữa, chứa panel chính, chia được thành nhiều group.
- **Mép**: vùng bám cạnh trái hoặc phải của cửa sổ, chứa một hoặc vài nhóm mép; mép trái thu được thành dải icon,
  mép nào cũng tắt hẳn được.
- **Nhóm mép (edge group)**: group nằm trong một mép, có dãy tab riêng; mép phải có tới 2 nhóm, mép trái có một.
- **Bài đang làm**: bài được chọn gần nhất trong các bài còn trên màn hình; mép phải hiện thông tin của bài này (R5).
- **Sắp ẩn**: trạng thái của vạch chia khi kéo một vùng còn nửa cỡ tối thiểu trở xuống; thả lúc đó thì vùng ẩn.
- **Dải icon**: dạng thu của mép trái, một cột icon; mỗi icon là một panel phụ.
- **Panel chính**: panel chỉ nằm trong group workspace hoặc cửa sổ rời.
- **Panel phụ**: panel chỉ nằm trong nhóm mép.
- **Mép tắt hẳn**: mép rộng 0; mở lại bằng nút ở thanh trên, phím của mép, hoặc vùng mép với mép trái.
- **Vùng mép**: dải mảnh để bấm hoặc kéo mép trái ra khi nó ở dải hoặc tắt hẳn.
- **Thẻ nổi của dải**: thẻ hiện cạnh dải khi rê lên icon của panel danh sách, đè lên workspace, liệt kê các dòng đầu.
- **Tab ghim**: tab giữ đầu group, không bị đóng nhầm.
- **Tab tạm**: tab mở bằng một lần bấm, bị thay khi mở bản ghi khác.
- **Tab giữ**: tab không bị thay khi mở bản ghi khác.
- **Tab group**: tab trang và các tab Viewport riêng của trang đó trong một hàng, cùng màu, thu gọn được.
- **Tab gốc**: tab trang của một tab group, luôn đứng đầu nhóm.
- **Tràn tab**: các tab không đủ chỗ trên dãy tab, mở được qua nút mũi tên.
- **Chuyển tab nhanh**: danh sách tìm mọi tab của mọi group bằng bàn phím.
- **Cửa sổ rời (popout)**: cửa sổ trình duyệt riêng chứa một panel tách khỏi cửa sổ chính.
- **Bố cục có tên**: khung bố cục người dùng lưu dưới một tên trong Cài đặt để áp lại sau ([tài khoản R4](cms-account.md#r4-cài-đặt-và-bố-cục)).
- **Watermark**: nội dung hiện ở workspace khi không có tab nào.
- **Dock ngoài, dock trong**: hai dock Dockview lồng nhau; dock ngoài chứa các mép, dock trong là workspace.
- **Spike B0**: bước thử kỹ thuật của plan chuyển CMS sang React (#1304), không gộp code; code ở nhánh `claude/cms-b0-spike`.
