---
title: CMS dock
status: planned
source:
  - src/admin/panels/Record.tsx
tests:
  - tests/admin/editor.e2e.mjs
updated: 2027-01-02
---

# CMS dock

## Mục đích

[Bố cục CMS](cms-layout.md) đã thay R1 tới R4 và đã có code; bốn mục đó ở lại đây tới khi các spec khác thôi dẫn tới chúng.
Còn hiệu lực: tab bản ghi (R5, đọc theo [bố cục CMS](cms-layout.md#mục-đích)), đã có code; nút định dạng chữ của R6, chưa có code.

Owner 2026-11-28 (phỏng vấn, card trong frontmatter): CMS theo triết lý của một IDE, học VS Code, cả giao diện và cách
vận hành. Vùng giữa là workspace chứa trang đang sửa như tab code trong IDE; mọi panel khác nằm ở các nhóm mép như
sidebar và panel dưới của VS Code. Phím tắt, kể cả phím thu mở mép, theo [tài khoản CMS R6](cms-account.md#r6-phím-tắt) (owner 2026-11-29); tách panel chính ra cửa sổ riêng và bố cục có tên theo [tài khoản CMS R4](cms-account.md#r4-cài-đặt-và-bố-cục).

## Hành vi

### R1. Ghim tab

Chuột phải tab chọn "Ghim tab" (hoặc Ctrl+Shift+Enter với tab đang mở, [bảng phím](cms-account.md#r6-phím-tắt)). Tab ghim đứng đầu nhóm, nút đóng
thành biểu tượng ghim (bấm để bỏ ghim); tab thường kéo lên trước khối ghim bị đẩy về sau. Trạng thái nằm trong
`params.pinned` nên lưu cùng bố cục. Chỉ tab trong workspace ghim được; tab ở nhóm mép không có ghim.

### R2. Workspace và nhóm mép

Dock có đúng hai loại vùng (owner 2026-11-28):

| Vùng | Chứa | Chia, kéo |
| --- | --- | --- |
| Workspace (một vùng duy nhất ở giữa) | Panel chính: tab xem trước bản ghi ([R5](#r5-tab-bản-ghi-trong-workspace)) và Cài đặt | Chia thành nhiều nhóm con như Dockview: kéo tab ra cạnh một nhóm, hoặc chuột phải tab chọn "Chia phải", "Chia dưới" |
| Nhóm mép trái, phải | Panel phụ: Nội dung, Thư viện media, Chưa lưu, Tình trạng site, Nhật ký, Thùng rác ở mép trái; Asset, Thuộc tính, Chỗ cần sửa ở mép phải ([bố cục R3](cms-layout.md#r3-panel-phụ-và-mép-của-nó)); không có nút đóng và không có "Đóng tab" ở menu chuột phải (owner 2026-11-29) | Kéo để đổi thứ tự trong mép, không chuyển sang mép kia (owner 2026-12-26). Chỉ mép phải chia được, thành hai nhóm trên dưới ([bố cục R15](cms-layout.md#r15-chia-mép-phải-và-kéo-để-ẩn)) |

- Panel của nhóm mép không thả được vào workspace; tab của workspace không thả được vào nhóm mép. Khi kéo, chỉ những chỗ thả hợp lệ sáng lên.
- Nhóm mép rỗng không chiếm chỗ; dải icon trái luôn còn vì có nút bánh răng và nút Đăng xuất ([editor R1](cms-editor.md#r1-khung-làm-việc)); Ctrl+B thu mép trái, không ẩn dải icon.
- Nhóm con của workspace tối thiểu 320px rộng, 200px cao; kéo đường chia không cho nhỏ hơn. Đóng tab cuối của một nhóm con thì nhóm đó gộp vào nhóm bên cạnh.

```gherkin
Given bố cục mặc định ở cửa sổ 1440px
When kéo tab Media từ mép trái thả vào giữa workspace
Then không có chỗ thả nào sáng trong workspace và Media về lại mép trái
When kéo Media sang mép phải
Then không có chỗ thả nào sáng ở mép phải và Media về lại mép trái
```

### R3. Mở, thu và đổi cỡ nhóm mép

Bấm một tab ở dải mép thì panel mở ra và đẩy workspace hẹp lại, như sidebar của VS Code; bấm lại tab đang mở thì
nhóm thu về dải. Kiểu trượt đè lên lưới và nút "Tự ẩn" của bản trước bỏ (owner 2026-11-28 chọn đẩy).

| Ngưỡng | Giá trị |
| --- | --- |
| Mép trái, phải kéo hẹp dưới ngưỡng thì tự thu về dải | 170px |
| Mở lại nhóm đã tự thu | Về cỡ trước lần kéo hẹp |
| Cửa sổ hẹp hơn mốc này thì mép phải mở đầu ở dạng thu (lần đầu và Bố cục mặc định); mép trái luôn bắt đầu ở dải icon ([bố cục R14](cms-layout.md#r14-bố-cục-mặc-định-và-lưu)) | 1024px |
| Mở một mép mà nhóm con hẹp nhất của workspace sẽ dưới 320px | Mép bên kia tự thu |

```gherkin
Given cửa sổ 1440px, mép trái đang mở 280px
When kéo đường chia của mép trái còn 150px
Then mép trái thu về dải icon, workspace rộng ra
When bấm icon Nội dung
Then mép trái mở lại 280px và workspace hẹp lại, không panel nào đè lên workspace
Given cửa sổ 768px lần đầu
When trang tải xong
Then mép trái và mép phải chỉ là dải icon, workspace chiếm phần còn lại
When mở mép trái rồi mở mép phải
Then mép trái tự thu vì workspace sẽ dưới 320px
```

### R4. Lịch sử bố cục

Mỗi thay đổi bố cục (thêm, đóng, di chuyển, ghim, chia, thu, mở nhóm mép, kéo đổi cỡ) là một bước, gộp thay
đổi cách nhau dưới 400 ms, tối đa 25 bước; đổi tab hoặc nhóm đang chọn và đổi cỡ cửa sổ không tạo bước. Hoàn tác bố cục
(Ctrl+Alt+Z), làm lại bố cục (Ctrl+Alt+Y) chỉ qua phím vì menu Bảng bị bỏ (owner 2026-11-29); khác nút Hoàn tác trên thanh trên (hoàn tác nội dung).
"Bố cục mặc định" cũng là một bước nên hoàn tác được.

```gherkin
Given bố cục mặc định
When kéo Media lên đầu mép trái rồi chia workspace thành hai nhóm
Then Ctrl+Alt+Z hai lần đưa về bố cục mặc định
```

### R5. Tab bản ghi trong workspace

Mỗi tab xem trước là một bản ghi; tên tab là tên bản ghi (owner 2026-11-28, như tab file của VS Code).

- Bấm một lần một dòng ở panel Nội dung mở bản ghi ở tab tạm, tên nghiêng; bấm bản ghi khác thì tab tạm đổi sang bản ghi đó, không thêm tab. Bấm đúp dòng, bấm đúp tab tạm hoặc bắt đầu sửa thì tab tạm thành tab giữ (tên thẳng). Mỗi nhóm con có tối đa một tab tạm.
- Mở bản ghi đã có tab thì chọn tab đó, không mở tab thứ hai. Muốn xem cùng bản ghi ở hai nhóm thì chia tab bằng "Chia phải", "Chia dưới"; hai tab đó cùng một nháp, sửa ở nhóm này thì nhóm kia cập nhật ngay, và cùng các viewport, mỗi tab có zoom và pan riêng ([canvas R9](cms-viewports.md#r9-bố-cục-canvas-lưu-theo-người)). Cả hai là tab giữ. Kéo tab ra cạnh thì tab chuyển sang nhóm mới, không thêm tab.
- Panel Asset, Thuộc tính, Chỗ cần sửa theo bài đang làm: bài được chọn gần nhất trong các bài còn trên màn hình ([bố cục R5](cms-layout.md#r5-ba-trạng-thái-của-mép), owner 2026-12-26).
- Tab có thay đổi chưa lưu hiện chấm tròn thay dấu đóng (rê chuột lên chấm thì thành dấu đóng). Nút Lưu và Hoàn tác trên thanh trên tác động bài đang làm; không có "Lưu tất cả" vì mỗi lần lưu là lên staging. Ảnh hero, dải công trình và logo thuộc trang hiện chúng nên lưu cùng trang đó ([editor R8](cms-editor.md#r8-nháp-lưu-và-xung-đột)).
- Đóng tab chưa lưu không hỏi: nháp vẫn còn ([editor R8](cms-editor.md#r8-nháp-lưu-và-xung-đột)), mở lại bản ghi là thấy.
- Cài đặt mở từ nút bánh răng (hoặc Ctrl+,) và là tab giữ của workspace như tab bản ghi.
- Mỗi bản ghi có tab giữ phiên nháp và các bước hoàn tác riêng; chuyển qua lại giữa các tab không mất bước nào. Đóng tab cuối của bản ghi thì các bước đó hết. Mở trang thì chỉ tải bản ghi của tab đang hiện; tab khác tải khi được chọn.
- Danh sách tab, cách chia và tab đang chọn lưu cùng bố cục, theo tài khoản trên server ([tài khoản CMS R4](cms-account.md#r4-cài-đặt-và-bố-cục)); mở lại CMS thì về đúng như cũ. Tab của bản ghi đã bị xóa hẳn hoặc tài khoản không còn quyền thì không mở lại.

```gherkin
Given workspace có tab giữ "Trang chủ"
When bấm một lần bài News A rồi bấm một lần bài News B ở panel Nội dung
Then workspace có hai tab: "Trang chủ" và tab tạm nghiêng "B"
When gõ một chữ vào bài B
Then tab "B" thành tab giữ có chấm chưa lưu
When chuột phải tab "B" chọn "Chia phải" rồi zoom ở nhóm phải
Then hai nhóm cùng hiện bài B, nhóm trái giữ zoom cũ; sửa chữ của bài B thì cả hai nhóm cập nhật
When đóng tab "B" ở cả hai nhóm rồi tải lại trang
Then panel Chưa lưu còn bài B; workspace còn đúng một nhóm với tab "Trang chủ"
```

### R6. Toolbar trong panel xem trước

Điều khiển của panel xem trước nằm trên một toolbar hoạt động như một nhóm mép bên trong panel (owner 2026-11-28):
đậu được bốn mép của panel (trên, dưới, trái, phải; mặc định trên), kéo để đổi mép, có nút thu thành dải mỏng và bấm
lại để mở. Ở mép trái, phải nút chỉ có icon (rê chuột hiện tên); ở mép trên, dưới nút có icon kèm chữ. Mép đậu và
trạng thái thu dùng chung cho mọi tab xem trước, lưu cùng bố cục.

| Cụm | Nút |
| --- | --- |
| Cố định | Mốc cỡ (384, 768, 1024, 1280, 1440, 1920), Tiếng Việt/English, Chế độ sửa/Chế độ xem, zoom, Mở trên staging ([editor R3](cms-editor.md#r3-xem-trước)) |
| Ngữ cảnh: đang sửa chữ | Nút định dạng chỗ đó cho phép ([editor R5](cms-editor.md#r5-soạn-chữ)) |
| Ngữ cảnh: đang chọn khung ảnh hay video | Cắt ảnh, Đổi media, Gỡ khỏi khung ([canvas R7](cms-viewports.md#r7-thanh-viewport-và-mở-viewport-thành-panel-riêng)) |
| Ngữ cảnh: đang chọn khối trích dẫn | Công tắc "Có trích dẫn" |
| Ngữ cảnh: không chọn gì | Trống |

Zoom riêng từng nhóm, không zoom cả CMS: nút giảm, ô phần trăm, nút tăng, nút "Vừa khung"; Ctrl cộng lăn chuột trên
khung cũng zoom. Bước 25, 50, 75, 100, 125, 150, 200%. Mặc định và "Vừa khung" là cỡ vừa bề rộng panel (không quá
100%), như thu nhỏ tự động hiện nay; zoom lớn hơn khung thì khung cuộn ngang, dọc. Đổi mốc cỡ thì zoom về "Vừa khung".

```gherkin
Given đang xem bài News ở mốc 1440 trong nhóm rộng 900px
When bấm nút tăng zoom tới 100%
Then khung rộng 1440px, panel cuộn ngang được, ô ghi 100%
When bấm "Vừa khung"
Then ô ghi phần trăm vừa bề rộng nhóm và hết cuộn ngang
When kéo toolbar sang mép trái của panel
Then nút chỉ còn icon, mọi tab xem trước khác cũng có toolbar ở mép trái
When bôi một chữ trong khối paragraph
Then cụm ngữ cảnh hiện nút Đậm, Nghiêng, Chỉ số trên, Link, Xuống dòng, Không tách dòng, Danh sách và không có thanh nổi cạnh chữ
```

## Giao diện và dữ liệu

| Loại | Tên | Vai trò |
| --- | --- | --- |
| File | `src/admin/dock/` | Dock đang chạy, theo [bố cục CMS](cms-layout.md#giao-diện-và-dữ-liệu) |
| Data | `params.pinned`, `params.transient` của panel; các khóa ở [bố cục CMS R14](cms-layout.md#r14-bố-cục-mặc-định-và-lưu) trong `account_prefs.workspace` ([tài khoản CMS R4](cms-account.md#r4-cài-đặt-và-bố-cục)) | Lưu cùng bố cục (R1, R5, R6) |

## UI

Theo [design system R10](cms-ui-system.md#r10-tùy-biến-từng-phần-của-dockview).

## Kiểm tra

| R | Test hoặc command |
| --- | --- |
| R1 tới R4 | [bố cục CMS](cms-layout.md#kiểm-tra) |
| R5 | `tests/admin/editor.e2e.mjs` (tên, trạng thái, chưa lưu của tab bản ghi; tab tạm, tab giữ, hoàn tác riêng từng bài, hai bài đứng cạnh nhau, khôi phục sau tải lại; chia cùng bản ghi: cùng nháp, cùng viewport, zoom riêng) |
| R6 | cần: e2e zoom và Vừa khung, toolbar đổi mép, cụm ngữ cảnh theo chỗ chọn |

## Gate còn mở

- R5 không còn mốc cỡ và ngôn ngữ từng nhóm, không có thanh đáy; panel "Còn thiếu" thành "Chỗ cần sửa".
- R6 đã thay bằng [thanh viewport](cms-viewports.md#r7-thanh-viewport-và-mở-viewport-thành-panel-riêng).
