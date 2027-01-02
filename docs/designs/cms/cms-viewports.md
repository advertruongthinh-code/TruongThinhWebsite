---
title: CMS canvas xem thử và profile màn hình
status: live
source:
  - src/admin/canvas/**
  - src/admin/panels/Viewport.tsx
  - src/worker/commands/viewport-profiles-set.ts
  - src/admin/panels/settings/Profiles.tsx
  - src/cms/viewport-profiles.ts
tests:
  - tests/admin/editor.e2e.mjs
  - tests/admin/preview-parity.test.mjs
  - tests/admin/canvas-geometry.test.mjs
  - tests/admin/canvas-views.test.mjs
  - tests/admin/page-map.test.mjs
  - tests/worker/viewport-profiles.test.mjs
updated: 2027-01-02
---

# CMS canvas xem thử và profile màn hình

## Mục đích

Người dùng đổi nội dung (bất kỳ loại nào) và thấy ngay kết quả trên nhiều cỡ trình duyệt, loại thiết bị và hướng màn
hình (owner 2026-12-14). Vùng xem thử của một bản ghi là một canvas duy nhất như công cụ thiết kế giao diện: các viewport
là khung đặt trên canvas, kéo, zoom, pan, chọn nhiều được. Nguồn HTML của khung xem thử giữ ở
[editor R3](cms-editor.md#r3-xem-trước); spec này thay phần sáu mốc bề rộng cố định, nhịp dựng lại và toolbar của mục đó.
Sửa nội dung trên khung xem thử theo [editor R4](cms-editor.md#r4-soạn-bài-news-và-công-trình) và
[editor R5](cms-editor.md#r5-soạn-chữ), giữ nguyên như hai mục đó. Spec này không thêm luật, phím hay nút cho sửa chữ tại
chỗ (owner 2026-12-14 để việc mới về sửa chữ tại chỗ sang đợt sau); spec chỉ nói chuột và phím đi tới đâu (R10). Panel và group của Dockview
thuộc [bố cục CMS](cms-layout.md). Phím của canvas nằm trong [bảng phím](cms-keymap.md#r2-bảng-phím). Mockup:
[Mockup CMS mới](https://claude.ai/artifact/BptRPvyAKD48jRkpevs1kv), các màn Editor, News, công trình, trang chuẩn, dữ
liệu chung và Quản lý profile màn hình.

Đơn vị canvas: 1 px CSS của viewport ở zoom 100%. Số đo "px màn hình" là px trên màn hình ở zoom đang dùng.

## Hành vi

### R1. Canvas và viewport

Mỗi bản ghi đang mở có một canvas. Mỗi viewport là một khung xem thử cùng origin, có bề rộng và bề cao của một profile
(R8), đặt tại một tọa độ trên canvas, phía trên có nhãn tên profile và kích thước. Viewport chính (R4) có viền và nhãn
màu nhấn.

- Trang trong khung rộng đúng số ghi trên nhãn: khung ẩn thanh cuộn của trình duyệt, vì trên PC nó lấy mất 15px bề rộng,
  còn điện thoại và tablet thật thì không.
- Một bản ghi có tối đa 4 viewport, kể cả viewport đang mở thành panel riêng (R7), vì mỗi viewport chạy đủ CSS, JS và
  chuyển động của site. Số này ghi ở một chỗ, hàm kiểm của `src/cms/viewport-profiles.ts`.
- Chỉ panel đang hiện mới giữ khung xem thử. Panel Bài hay Viewport riêng bị che (tab khác đang chọn) thì bỏ khung; hiện
  lại thì dựng lại khung và cuộn về vị trí đã giữ.
- Viewport nằm ngoài vùng nhìn của canvas thì khung có `display: none` và không cập nhật, cho tới khi vào lại vùng nhìn; trang
  bên trong và vị trí cuộn còn nguyên. Khung vẫn hiện mà ở ngoài vùng nhìn thì tốn CPU gần bằng khung đang thấy.
- Nhãn hẹp dưới 260px thì chỉ còn icon của câu "Chưa giống máy thật", dưới 150px thì ẩn cả kích thước.
- Viewport của nhóm Điện thoại và Tablet có nhãn "Chưa giống máy thật". Lý do nằm trong tooltip của icon thông tin cạnh
  nhãn ([design system R8](cms-ui-system.md#r8-thành-phần-dùng-chung), dòng "Chữ giải thích"): khung trên máy tính không
  giả lập được cảm ứng và `(hover: none)`, nên site chạy nhánh của chuột.

```gherkin
Given canvas có 3 viewport và 1 viewport đang mở thành panel riêng
When người dùng bấm "Thêm viewport"
Then không viewport nào được thêm và nút ghi lý do "Tối đa 4 viewport"
```

### R2. Mọi viewport cập nhật theo nội dung

Người dùng sửa ở viewport chính hoặc ở panel Thuộc tính. Mọi viewport cập nhật từ cùng một lần dựng, không có renderer
thứ hai. Nhịp cập nhật:

- Mọi viewport cập nhật 300 ms sau phím cuối.
- Đổi chữ, thuộc tính hoặc ảnh thì chỉ các phần tử đã đổi được ghi vào trang đang mở; trang không tải lại và không mất vị trí
  cuộn. Đổi cấu trúc (thêm, bớt, sắp lại khối), đổi VI/EN hoặc đổi bản ghi thì khung tải lại, vì script của site phải chạy lại.
- Từ lúc hết nhịp chờ tới lúc viewport chính hiện chữ mới dưới 100 ms trên PC. Đo ở spike B0 với 4 viewport, 30 lần: chậm nhất
  42 ms; khi giả lập CPU chậm 4 lần, trung vị 94 ms và 7 tới 8 trên 30 lần vượt 100 ms. Tải lại khung như hiện nay thì không đạt.
- Đang sửa chữ tại chỗ thì khung đang sửa không cập nhật, như [editor R3](cms-editor.md#r3-xem-trước) đã ghi; các viewport
  khác vẫn theo nhịp trên.
- Bộ gõ tiếng Việt đang ghép chữ thì chưa dựng; dựng sau khi ghép xong (`compositionend`).
- Mỗi lần dựng có số thứ tự; kết quả về sau một lần dựng mới hơn thì bỏ.
- Dòng báo của xem trước (giữ bản cũ, chưa dựng được, link bị chặn) nằm đè lên mép trên canvas; nó hiện hay mất thì các
  viewport đứng yên.

Xem thử áp dụng cho mọi loại nội dung: News, công trình, card quảng cáo, trang chuẩn, dữ liệu chung. Loại không có trang
riêng (media, logo khách hàng) xem thử trên trang đang dùng nó.

```gherkin
Given canvas có viewport điện thoại và viewport máy tính
When người dùng gõ thêm chữ vào ô Tên card ở panel Thuộc tính
Then cả hai viewport hiện tên mới 300 ms sau phím cuối và không khung nào tải lại
```

### R3. Kéo viewport, đường gióng, zoom và pan

Kéo nhãn của một viewport để đổi chỗ; kéo trong khung là kéo trong trang (R10). Nếu viewport đang
kéo nằm trong vùng chọn thì cả vùng chọn đi theo. Khi kéo, mép trái, tâm và mép phải (cũng như mép trên, tâm và mép
dưới) của viewport đang kéo bắt dính vào các đường tương ứng của viewport không đi theo, trong khoảng 10 px màn hình, và
hiện đường gióng; giữ Alt khi kéo thì tắt bắt dính (owner 2026-12-14).

Lăn chuột trên nền canvas để pan; Ctrl+lăn chuột ở bất kỳ đâu trên canvas để zoom quanh con trỏ (R10). Kéo nền canvas là
chọn (R4), không pan. Pan bằng một trong ba cách: giữ Space rồi kéo, kéo bằng chuột giữa, hoặc kéo khi đang ở công cụ
kéo canvas. Canvas đi đúng bằng quãng đường của con trỏ, ở mọi mức zoom của trình duyệt. Zoom từ 8% tới 150%. Khi canvas có focus, mũi tên dời vùng nhìn mỗi lần 60 px, theo hướng của mũi tên.

```gherkin
Given hai viewport trên canvas, mép trên lệch nhau 6 px màn hình
When người dùng kéo nhãn của một viewport ngang qua viewport kia và thả
Then hai mép trên thẳng hàng và đường gióng ngang hiện trong lúc kéo
When người dùng giữ Alt và kéo lại
Then không có bắt dính và không có đường gióng
```

### R4. Chọn nhiều viewport

Ba công cụ ở đầu thanh công cụ của canvas (R5): chọn bằng khung (mặc định), chọn bằng lasso, kéo canvas. Với hai công cụ
chọn, kéo trên nền canvas vẽ vùng chọn; vùng chọn thay vùng cũ, giữ Shift thì thêm vào vùng cũ. Kiểu chọn theo hướng vẽ
(owner 2026-12-14, theo cách của AutoCAD):

| Vùng vẽ | Chọn viewport |
| --- | --- |
| Khung kéo từ trái sang phải; lasso vẽ theo chiều kim đồng hồ | Nằm trọn trong vùng |
| Khung kéo từ phải sang trái; lasso vẽ ngược chiều kim đồng hồ | Nằm trọn hoặc chạm vùng (chọn cắt ngang) |

Lasso lấy một điểm mỗi 4 px màn hình; chọn cắt ngang kiểm góc viewport nằm trong lasso, điểm lasso nằm trong viewport và
cạnh lasso cắt cạnh viewport. Hai kiểu có hình khác nhau trong lúc vẽ (nét liền hoặc nét đứt, theo dòng "Vùng chọn trên
canvas" của [design system R8](cms-ui-system.md#r8-thành-phần-dùng-chung)). Bấm một viewport, ở nhãn hay ở khung, thì chỉ
chọn nó; Shift+bấm nhãn thêm hoặc bớt nó khỏi vùng chọn. Ctrl+A chọn mọi viewport; Esc bỏ chọn khi không có thứ gì đang nổi; bấm nền trống không
giữ Shift cũng bỏ chọn. Khung nào cũng nhận chuột (R10), nên bấm vào khung không bỏ được viewport khỏi vùng chọn.
Viewport bấm hoặc thêm vào vùng chọn sau cùng là viewport chính. Vùng chọn trống thì không có viewport
chính: lăn chuột ở đâu cũng là pan, bấm vào khung nào thì chọn viewport đó và cú bấm có tác dụng ngay (owner 2026-12-27). Mở một bài thì viewport cuối được
chọn sẵn để sửa ngay.

```gherkin
Given canvas có viewport điện thoại và tablet nằm cạnh nhau
When người dùng kéo khung từ trái sang phải bao trọn điện thoại và chạm một nửa tablet
Then chỉ viewport điện thoại được chọn
When người dùng kéo khung cùng chỗ đó nhưng từ phải sang trái
Then cả hai viewport được chọn và thanh viewport ghi "2 viewport"
```

### R5. Một thanh công cụ, minimap và bản đồ trang

Owner 2026-12-28: "map cuộn sẽ thược editor figma, có thể expand / collapse đc, mini map của editor figma nên bố trí lại vị trí, thiết kế lại hành vi".

**Thanh công cụ.** Giữa mép dưới canvas có một thanh duy nhất, trái sang phải: ba công cụ của R4; zoom ra, mức zoom, zoom
vào, vừa khung; nút "Bản đồ trang", nút "Minimap"; nút "?". Bấm mức zoom thì về 100%. "Vừa khung" đặt zoom và pan để thấy mọi
viewport. "Vừa vùng chọn" làm vậy với vùng chọn, chỉ có phím Shift+2. Panel bài hẹp dưới 560px thì không có
minimap, bản đồ trang và hai nút của chúng; ba công cụ, zoom và "?" vẫn còn, vì zoom trình duyệt 125% đã đủ làm panel hẹp như vậy. Bấm vào thanh không chọn và không pan canvas.

**Minimap** ở góc dưới bên trái, vẽ vị trí các viewport và khung vùng đang nhìn.

- Tự hiện khi có viewport không nằm trọn trong vùng nhìn, tự ẩn khi thấy hết.
- Phím M hoặc nút "Minimap" đảo điều đang thấy và giữ như vậy cho mọi canvas tới khi tải lại CMS; tải lại thì về tự động.
- Bấm ô của một viewport thì chọn nó và đưa nó vào giữa vùng nhìn, zoom giữ nguyên. Kéo, hoặc bấm chỗ trống, thì canvas pan để
  chỗ đó ở giữa vùng nhìn.
- Tỷ lệ của minimap lấy theo các viewport (chừa 15% lề), không đổi khi canvas pan hay zoom;
  chỉ đổi khi thêm, bỏ hoặc dời viewport (owner 2026-12-14).

**Bản đồ trang** là cột rộng 88px ở mép phải canvas, vẽ cả trang web thu nhỏ; canvas nhường chỗ cho nó.

- Chỉ nút "Bản đồ trang" trên thanh ẩn và hiện nó. Ẩn thì không còn dải nào ở mép canvas (owner 2026-12-28: "ẩn map cuộn là minimize luôn").
  Lần đầu dùng thì bản đồ hiện (agent đề xuất). Lựa chọn lưu theo người, dùng chung cho mọi trang.
- Trang của card (lưới ảnh masonry) và lúc sửa Menu không có bản đồ và không có nút của nó (owner 2026-12-28: "trang có masonry ko giữ
  bản đồ trang!").
- Trang trên bản đồ là trang của viewport đang thấy được bấm gần nhất (bấm trong trang hoặc bấm nhãn, ở canvas này hoặc ở panel
  Viewport riêng của bản ghi), kể cả khi đã bỏ chọn; chưa bấm viewport nào thì là viewport đầu tiên đang thấy. Đầu bản đồ ghi
  tên viewport đó. Bản đồ vẽ từ chính trang đang mở ở đó (màu nền, ảnh đã tải, mỗi dòng chữ một vạch), không mở thêm khung, và vẽ
  lại sau khi nội dung đổi. Phần đứng yên trên màn hình (thanh menu, nút nổi) không vẽ.
- Bản đồ chỉ cuộn viewport: không chọn đối tượng, không đưa con trỏ vào ô nhập nào. Ô sáng là phần đang thấy. Bấm ngoài ô sáng thì
  trang cuộn để chỗ đó vào giữa; kéo thì trang đi theo. Trang dài hơn bản đồ thì bản đồ trôi theo khi trang cuộn. Khi cuộn, không ô
  nào ở Thuộc tính được tô sáng (owner 2026-12-28: "không tô sáng").
- Là một `scrollbar` với bàn phím: mũi tên, Page Up, Page Down, Home, End. Trình đọc màn hình đọc tên các chỗ chưa lưu ở mô tả.
- Vạch đỏ, dày hơn: chỗ có lỗi phải sửa mới lưu được. Vạch vàng: chỗ còn thiếu để đăng, slot đang hiện chữ mẫu, và chỗ khác với bản
  đã lưu. Rê vạch thì hiện tên chỗ kèm lý do. Chỗ không nằm trên trang (link, tiêu đề SEO) không có vạch. Chỉ bản ghi đang làm có vạch.
- Trang đang tải lại thì bản đồ trống nhưng giữ chỗ, nên canvas không dịch. Viewport đang được vẽ mà mất đi thì bản đồ chuyển sang
  viewport khác của bản ghi đang thấy; không còn viewport nào thì bản đồ trống.

```gherkin
Given canvas đang zoom 100%, viewport Laptop nằm một phần ngoài vùng nhìn
Then minimap hiện ở góc dưới bên trái
When người dùng lăn chuột trên nền canvas để pan sang phải
Then các ô viewport trên minimap đứng yên và chỉ khung vùng nhìn dời sang phải
When người dùng bấm ô của Tablet trên minimap
Then Tablet được chọn và nằm giữa vùng nhìn
When người dùng bấm "Vừa khung"
Then minimap tự ẩn

Given Bản đồ trang đang hiện ở trang Nhà ở
When người dùng bấm giữa bản đồ
Then viewport đang chọn cuộn tới giữa trang, chỗ đang chọn không đổi
When người dùng bấm nút "Bản đồ trang" rồi mở trang Kinh doanh
Then không có bản đồ và không có dải nào ở mép canvas
```

### R6. Tự xếp

Nút "Tự xếp" trên thanh viewport mở menu hai kiểu (owner 2026-12-14):

- Xếp ngang theo nhóm thiết bị: mỗi nhóm thiết bị (Điện thoại, Tablet, Máy tính) là một hàng, các hàng xếp từ trên xuống
  theo thứ tự nhóm đó; trong hàng, viewport xếp từ trái sang phải theo đường chéo màn hình tăng dần.
- Xếp dọc theo nhóm thiết bị: mỗi nhóm là một cột, các cột từ trái sang phải; trong cột, viewport xếp từ trên xuống theo
  đường chéo tăng dần.

Đường chéo tính từ rộng và cao của viewport; viewport đã xoay giữ đường chéo cũ. Viewport cách nhau 120 đơn vị canvas,
các nhóm cách nhau 320. Nhóm không có viewport thì bỏ, không chừa chỗ. Viewport "Tùy chỉnh" (R8) vào nhóm theo bề rộng:
dưới 600 là Điện thoại, dưới 1200 là Tablet, còn lại là Máy tính. Xếp xong canvas tự vừa khung.

```gherkin
Given canvas có bốn viewport: iPhone SE, Điện thoại, Tablet, Laptop
When người dùng chọn "Xếp ngang theo nhóm thiết bị"
Then hai viewport điện thoại nằm một hàng, iPhone SE trước vì đường chéo nhỏ hơn
And Tablet một hàng bên dưới, Laptop một hàng dưới cùng
```

### R7. Thanh viewport và mở viewport thành panel riêng

Thanh viewport ở đầu canvas theo kiểu thanh thiết bị của Chrome DevTools (owner 2026-12-14), chia nhóm bằng vạch:

| Nhóm | Thao tác | Tác động lên |
| --- | --- | --- |
| Vùng chọn | Chọn profile (menu chia nhóm), rộng x cao, xoay ngang hoặc dọc, mở thành panel, bỏ | Xoay, đổi profile, bỏ: mọi viewport trong vùng chọn. Mở thành panel: viewport chính |
| Cả canvas | Thêm viewport, Tự xếp (R6) | Mọi viewport |
| Ngữ cảnh | Chỉ hiện khi có chỗ đang chọn trong viewport chính: Cắt ảnh, Đổi media, Gỡ khỏi khung khi đang chọn khung ảnh, video thì không có Cắt ảnh ([editor R4](cms-editor.md#r4-soạn-bài-news-và-công-trình)); công tắc "Có trích dẫn" khi đang chọn khối trích dẫn | Viewport chính |
| Cả bản ghi, canh phải | Tiếng Việt/English, Chế độ sửa/Chế độ xem, Mở trên staging ([editor R3](cms-editor.md#r3-xem-trước)) | Mọi viewport của bản ghi, kể cả viewport ở panel Viewport riêng |

- Chọn một viewport thì nút profile ghi tên profile và hiện rộng x cao; chọn từ hai thì ghi "n viewport" và ẩn rộng x
  cao; vùng chọn trống thì ghi "Chưa chọn viewport" và các nút của nhóm Vùng chọn mờ đi. Điều hướng không nằm trên
  thanh này (R5).
- Nhóm Ngữ cảnh nằm giữa nhóm Cả canvas và nhóm Cả bản ghi, nên hiện hay ẩn không đẩy nút nào khác. Ảnh hoặc video vừa bấm trên trang
  còn được chọn sau khi đóng khung cắt, tới khi chọn chỗ khác.
  "Cắt ảnh" mở lại khung cắt (ảnh đã cuộn khỏi màn hình thì trang cuộn về ảnh), bấm lần nữa thì đóng. "Đổi media" mở thư
  viện ở vùng trên của Thuộc tính; bấm một ảnh thì ảnh đó thay đúng chỗ ấy, trong khối và trong danh sách media, layout giữ nguyên.
  Khung một media rộng hết trang nhận cả ảnh lẫn video 16:9, nên ở đó đổi được qua lại giữa hai loại; khung khác chỉ có ảnh để chọn.
  "Gỡ khỏi khung" bỏ ảnh khỏi danh sách media của bài; layout hết khớp số media thì mở phần Layout ở Thuộc tính, nơi ghi lý do.
  Đổi xong thì nút đầu ở dòng của ảnh đó có focus; gỡ xong thì canvas hoặc panel dưới thanh nút có focus.
  Hai nút này mờ khi các khối chưa theo kịp danh sách media.
  Ở trang chuẩn, "Đổi media" mở thư viện ngay tại ô của ảnh đó trong Thuộc tính, "Gỡ khỏi khung" để slot hiện ảnh mẫu (editor R6).
  Ở trang card, hai nút này đổi và gỡ media của card ([editor media R6](cms-editor-media.md#r6-card)).
- Ngôn ngữ và chế độ áp cho cả bản ghi, giữ trong bộ nhớ, không lưu; mở bản ghi thì là Tiếng Việt và Chế độ sửa. Hai
  chế độ làm đúng như editor R3.
- Canvas luôn giữ ít nhất một viewport: lệnh bỏ không chạy nếu sau đó canvas trống.

"Mở thành panel" đưa trang của viewport chính sang một panel "Viewport riêng" của
[bố cục CMS R2](cms-layout.md#r2-panel-chính); viewport cuối cùng trên canvas cũng mở được. Trên canvas viewport đó còn khung
giữ chỗ (owner 2026-12-27): cùng vị trí, cỡ và nhãn, viền đứt, chữ "Đang mở ở panel riêng" và nút "Đưa về đây" (bấm xong thì canvas có focus); khung quá nhỏ thì
chỉ còn icon. Khung giữ chỗ vẫn tính vào giới hạn 4 (R1), vẫn chọn, dời, xoay, đổi profile, tự xếp được và panel đổi theo; bỏ nó thì
panel đóng theo. Bấm đúp nó, hoặc "Mở thành panel" lần nữa, thì tới panel. Bấm nút hoặc đóng panel thì trang hiện lại ở chỗ của khung. Panel gắn với bản ghi, không gắn với tab: panel trỏ tới viewport
theo `{ bản ghi, id }` (R9); đóng tab cuối của bản ghi thì các panel Viewport riêng của bản ghi đó đóng theo; không còn
viewport đó thì panel đóng.

- Panel có thanh viewport của riêng nó: nhóm Vùng chọn chỉ tác động lên viewport đó, nút "Đưa về canvas" thay "Mở thành
  panel" và nút bỏ; không có nhóm Cả canvas. Nhóm Ngữ cảnh hiện ở thanh của viewport có ảnh vừa bấm.
- Panel zoom và pan được như canvas (owner 2026-12-27): Ctrl+lăn zoom quanh con trỏ, chuột giữa hoặc giữ Space rồi kéo để dời, hoặc bấm mũi tên khi panel có focus; lăn
  thường trên trang thì trang cuộn. Góc dưới phải có hàng nút của R5 (zoom ra, mức zoom, zoom vào, vừa khung), không có minimap.
- Mở ra ở "Vừa khung", không quá 100%, và đổi cỡ panel thì vẫn vừa. Tự zoom hoặc dời thì panel giữ đúng chỗ đó tới khi bấm "Vừa khung";
  mức zoom của panel không lưu và không đổi theo canvas.
- Viewport về canvas thì được chọn.
- Khung cắt ảnh mở ngay trong panel; thanh nút của khung luôn nằm trọn trong panel.

```gherkin
Given viewport "Tablet" 768 x 1024 và "Laptop" đang trong vùng chọn
When người dùng bấm nút xoay
Then cả hai viewport đổi chỗ rộng và cao
When người dùng bấm nhãn "Laptop" rồi bấm "Mở thành panel"
Then workspace có thêm tab "Viewport: Laptop", chung tab group với tab của bài ([bố cục R9](cms-layout.md#r9-tab-group)), ở chỗ của Laptop trên canvas có khung ghi "Đang mở ở panel riêng"
When người dùng dời khung đó rồi bấm "Đưa về đây"
Then panel đóng và trang của Laptop hiện ở chỗ mới dời
```

```gherkin
Given panel "Viewport: Laptop" đang ở "Vừa khung"
When người dùng giữ Ctrl và lăn chuột trên trang
Then trang lớn lên quanh con trỏ, canvas không đổi
When người dùng kéo bằng chuột giữa rồi bấm "Vừa khung"
Then trang dời theo con trỏ, rồi hiện lại trọn trong panel
```

### R8. Cỡ màn hình

Profile gồm tên, nhóm (Điện thoại, Tablet, Máy tính), bề rộng, bề cao và cờ "Mở sẵn". Chỉ vai trò owner
([CMS R2](cms.md#r2-tài-khoản-và-vai-trò)) thêm, sửa, xóa; nhân viên chỉ chọn. Danh sách quản lý trong panel Cài đặt
dưới dạng bảng dữ liệu: sắp xếp theo cột, tìm theo tên, lọc theo nhóm, sửa theo từng dòng (owner 2026-12-14). Profile có
"Mở sẵn" tự thành viewport khi người dùng mở một bản ghi mà chưa có bố cục canvas cho loại nội dung đó (R9); nhiều nhất 4
profile mở sẵn. Xóa một profile đang được viewport dùng thì viewport đó giữ bề rộng và bề cao đã lưu, nhãn đổi thành
"Tùy chỉnh". Bề rộng và bề cao nhận từ 240 tới 3840 px.

Có code: `src/admin/panels/settings/Profiles.tsx`, `viewport-profiles-set.ts`; các luật kiểm ở một hàm mà trình duyệt và server
dùng chung (`src/cms/viewport-profiles.ts`). Chi tiết (agent đề xuất):

- Chưa ai lưu thì danh sách là bảng gốc trong `src/cms/viewport-profiles.ts`. Danh sách có nhiều nhất 40 profile, tên từ 1
  tới 40 ký tự, và luôn còn ít nhất một profile mở sẵn để canvas mới có viewport.
- Sửa trong bảng chưa đổi gì cho tới khi bấm "Lưu danh sách"; nút này gửi cả danh sách. Danh sách sai thì bảng ghi lý do và
  nút không bấm được. Dòng đang sửa giữ chỗ cho tới khi bấm "Xong".
- Lưu xong thì mọi canvas đang mở đổi theo ngay: viewport lấy bề rộng và bề cao mới của profile, giữ chiều xoay. Người khác
  thấy danh sách mới khi mở lại CMS.

```gherkin
Given nhân viên mở panel Cài đặt, phần Cỡ màn hình
When trang hiện xong
Then bảng profile không có nút thêm, sửa hay xóa
Given owner đã đánh dấu 4 profile "Mở sẵn"
When owner đánh dấu profile thứ năm
Then bảng ghi "Tối đa 4 profile mở sẵn", không lưu được, và server cũng từ chối danh sách đó
```

### R9. Bố cục canvas lưu theo người

Mỗi người có một bố cục canvas đã lưu cho mỗi loại nội dung, trong khóa `canvas` của bố cục
([bố cục CMS R14](cms-layout.md#r14-bố-cục-mặc-định-và-lưu)). Bố cục gồm các viewport (mỗi viewport có `id`, profile, bề
rộng, bề cao, xoay, vị trí), zoom, pan và công cụ đang dùng. Vùng chọn không lưu.

- Mỗi bản ghi đang mở giữ trạng thái canvas riêng trong bộ nhớ; kéo viewport ở bản ghi này không dời viewport ở bản ghi
  kia.
- Hai tab của cùng một bản ghi ("Chia phải", "Chia dưới" của [bố cục CMS R10](cms-layout.md#r10-menu-chuột-phải)) dùng
  chung một canvas: cùng các viewport, cùng vùng chọn và viewport chính; mỗi tab chỉ giữ zoom và pan riêng; tab mới chia mở ở "Vừa khung". Giới hạn 4
  tính theo bản ghi, không theo tab; hai tab cùng hiện thì mỗi viewport có hai khung (R1).
- Viewport đang ở panel Viewport riêng lưu như viewport trên canvas, ở chỗ cũ trên canvas. Tải lại CMS thì panel Viewport
  riêng không mở lại; viewport của nó ở trên canvas.
- Mở một bản ghi thì canvas bắt đầu từ bố cục đã lưu của loại nội dung đó, cả khi bản ghi vừa mở rồi đóng trong phiên này. Còn tab
  của nó thì canvas giữ nguyên.
- Thay đổi sau cùng ở bất kỳ tab nào của loại đó ghi đè bố cục đã lưu của loại đó.

```gherkin
Given người dùng xếp ba viewport và zoom 30% trên card "A"
When người dùng mở card "B"
Then canvas của card "B" có ba viewport ở cùng vị trí và zoom 30%
When người dùng kéo một viewport ở card "B"
Then canvas của card "A" không đổi
```

### R10. Chuột và phím trong viewport

Mọi viewport nhận chuột như một trang thật (owner 2026-12-27).

- Bấm vào trang của một viewport thì viewport đó thành viewport chính và chính cú bấm đó có tác dụng: ở chế độ sửa thì chọn
  chữ, mở khung cắt của ảnh (editor R4, R5, R6), ở chế độ xem thì như khách bấm. Chỉ chữ và ảnh của bản ghi đang mở có tác dụng.
  Kéo trong khung là kéo trong trang. Không trang nào cuộn theo cú bấm đó: chỗ vừa bấm ở nguyên dưới con trỏ, các viewport
  khác giữ chỗ cuộn của mình ([editor R11](cms-editor.md#r11-nhảy-hai-chiều-và-một-cửa-vào), owner 2026-12-28).
- Kéo nhãn phía trên một viewport thì dời viewport đó.
- Lăn chuột trên viewport chính thì cuộn trang của nó; trên nền canvas hoặc trên viewport khác thì pan. Ctrl+lăn chuột ở bất kỳ đâu trên
  canvas, kể cả trên viewport chính, thì zoom canvas quanh con trỏ; chụm hai ngón
  trên touchpad cũng vậy. Khung bắt Ctrl+lăn, chặn trình duyệt zoom trang rồi chuyển lên canvas.
- Chuột giữa luôn là của canvas, kể cả trên một viewport và khi khung cắt ảnh đang mở: giữ và kéo thì pan. Trong lúc
  kéo, trang không cuộn, không kéo thứ gì của nó và không mở link (owner 2026-12-27).
- Đang kéo viewport, pan, vẽ vùng chọn hoặc kéo tab của Dockview, hoặc đang ở công cụ kéo canvas, thì không khung nào nhận chuột,
  để con trỏ không rơi vào trang bên trong.
- Viewport trong panel Viewport riêng (R7) nhận chuột và phím như viewport chính; chuột giữa, Space và Ctrl+lăn ở đó là của panel.
- Giữ Space trong khung khi focus không ở chỗ gõ chữ thì vẫn là kéo canvas (R3), không cuộn trang.
- Phím khi focus ở trong khung đi vào trang; không ở ô gõ chữ thì phím một chữ, một ký hiệu chuyển lên CMS ([bảng phím R1](cms-keymap.md#r1-luật-chung)); phím kèm Ctrl hoặc Alt chỉ chuyển lên CMS khi khớp một dòng của bảng phím
  ([bảng phím R1](cms-keymap.md#r1-luật-chung)). Phím một chữ của canvas chạy cả khi focus ở trong khung, trừ ở ô gõ chữ (owner 2026-12-28).
- Esc khi focus ở trong khung: đang sửa chữ tại chỗ thì theo editor R5; không thì focus về canvas.

```gherkin
Given canvas có viewport chính "Laptop" và viewport "Điện thoại"
When người dùng lăn chuột trên khung "Laptop"
Then trang trong "Laptop" cuộn và canvas không pan
When người dùng bấm một ảnh trong "Điện thoại"
Then "Điện thoại" thành viewport chính và khung cắt mở trên ảnh đó
When người dùng nhấn Esc, bấm một chỗ trống của trang trong "Điện thoại" rồi gõ "r"
Then viewport "Điện thoại" xoay
When người dùng nhấn Esc
Then focus ở canvas
When người dùng bấm nền trống rồi lăn chuột trên khung "Điện thoại"
Then không viewport nào được chọn, canvas pan và trang bên trong không cuộn
```

## Giao diện và dữ liệu

| Loại | Tên | Vai trò |
| --- | --- | --- |
| Data | khóa `viewport-profiles` trong bảng `settings` | Mảng `{ id, name, group, width, height, open }` (R8) |
| Lệnh | `viewport-profiles-set`; trường `profiles` của `whoami` | Ghi chỉ owner, thay cả danh sách, kiểm khoảng 240 tới 3840 và tối đa 4 mở sẵn; đọc cho mọi người, `null` khi chưa ai lưu (R8) |
| Data | khóa `canvas` trong `account_prefs.workspace` | `{ <loại nội dung>: { views: [{ id, profile, width, height, rotated, x, y }], camera, tool } }`; `camera` là `{ zoom, pan }`, `null` khi đang "Vừa khung"; `profile` giữ `id` của profile đã bị xóa (R8, R9) |
| File | `src/admin/canvas/` | Canvas đang chạy; từng file ở [README](../../../src/admin/canvas/README.md) |
| Data | khóa `pageMap` trong `account_prefs.workspace` | Bản đồ trang đang hiện hay ẩn, mặc định hiện (R5) |
| DOM | canvas, khung viewport, vùng chọn, đường gióng, thanh công cụ, minimap, bản đồ trang | R1, R3, R4, R5, R10 |

## UI

Theo [design system R8](cms-ui-system.md#r8-thành-phần-dùng-chung): dòng "Toolbar canvas" cho thanh viewport, thanh công cụ,
minimap và bản đồ trang, dòng "Vùng chọn trên canvas" cho vùng chọn và viewport chính, dòng "Bảng dữ liệu" cho bảng profile.

## Kiểm tra

| R | Test hoặc command |
| --- | --- |
| R1, R2 | `tests/admin/preview-parity.test.mjs` (HTML); `tests/admin/editor.e2e.mjs`: ba khung mở sẵn tải mỗi khung một lần, gõ chữ thì cả ba đổi mà không tải lại, đổi VI/EN tải lại mỗi khung một lần, khung ra ngoài vùng nhìn rồi trở lại vẫn là trang cũ, viewport thứ năm bị từ chối, tab bị che thì bỏ khung. Cần: kết quả dựng cũ bị bỏ |
| R3, R4, R5, R6 | `tests/admin/canvas-geometry.test.mjs` (bắt dính, khung trái sang phải và ngược lại, lasso hai chiều, tự xếp hai kiểu, vừa khung, tỷ lệ minimap); `tests/admin/canvas-views.test.mjs` (vùng chọn, viewport chính, zoom quanh con trỏ); `tests/admin/editor.e2e.mjs`: kéo có và không giữ Alt, kéo cả vùng chọn, vẽ khung hai chiều, lasso, bấm và kéo trên minimap, minimap tự ẩn và phím M; `tests/admin/page-map.test.mjs` (bản đồ trang: cỡ, bấm, kéo, trang nào có), `tests/admin/editor.e2e.mjs`: cuộn bằng bản đồ mà không chọn gì, vạch chưa lưu, nút ẩn giữ qua trang khác, card và Menu không có |
| R7 | `tests/admin/canvas-views.test.mjs` (xoay, đổi profile, bỏ; luôn còn một viewport; ra panel vẫn giữ chỗ), `tests/cms/page-model.test.mjs` (thay ảnh ở một chỗ), `tests/admin/editor.e2e.mjs` (xoay, thêm, bỏ, VI/EN, hai chế độ; nhóm Ngữ cảnh của ảnh, của video và của khối trích dẫn, thanh không xê dịch; mở thành panel, dời khung giữ chỗ rồi đưa về, mở cả viewport cuối, zoom và dời trong panel, cắt ảnh trong panel, đóng tab bài thì panel đóng theo) |
| R8 | `tests/worker/viewport-profiles.test.mjs` (quyền owner, khoảng kích thước, giới hạn mở sẵn, danh sách sai dạng), `tests/admin/canvas-views.test.mjs` (viewport theo cỡ mới, profile bị xóa), `tests/admin/editor.e2e.mjs` (thêm, sửa, xóa, xếp, tìm, lọc, lưu; nhân viên chỉ xem) |
| R9 | `tests/admin/canvas-views.test.mjs` (lưu và đọc lại, bỏ dữ liệu hỏng), `tests/admin/editor.e2e.mjs` (bản ghi thứ hai cùng loại có bố cục đã lưu, đổi ở bản ghi này không đổi bản ghi kia; "Chia phải" thì hai tab cùng viewport, cùng vùng chọn, zoom riêng); cần e2e tải lại khi có panel Viewport riêng thì viewport về canvas |
| R10 | `tests/admin/editor.e2e.mjs`: lăn trên viewport chính cuộn trang, lăn trên viewport khác thì pan, Ctrl+lăn thì zoom, bấm trong viewport khác chọn nó và mở khung cắt của ảnh vừa bấm, kéo trong khung không dời viewport, bấm nền trống thì bỏ chọn và lăn trên khung nào cũng là pan, chuột giữa kéo canvas mà trang không cuộn và không mở link, cũng khi trình duyệt zoom 80%, phím một chữ chạy từ trong khung mà ở ô gõ chữ thì không, Esc trả focus về canvas; cần Ctrl+C trong khung giữ hành vi gốc |

## Gate còn mở

- Thử tay trên Chrome thật khi làm canvas: Ctrl+lăn trong khung không làm trình duyệt zoom cả trang. Trình duyệt chạy tự động
  không tạo được zoom thật nên spike B0 không chứng minh được.
- [Editor R5](cms-editor.md#r5-soạn-chữ) đặt nút định dạng chữ trên toolbar của [dock R6](cms-dock.md#r6-toolbar-trong-panel-xem-trước),
  mà thanh viewport (R7) thay. Chỗ mới của các nút đó quyết ở đợt sửa chữ tại chỗ (owner 2026-12-14 để đợt sau); tới lúc
  đó thanh viewport không có nút định dạng. Đợt đó đã làm 2027-01-02: các nút ở cụm Ngữ cảnh của thanh viewport.

## Chú thích thuật ngữ

- **Canvas**: mặt phẳng rộng chứa các viewport, kéo, zoom và pan được.
- **Viewport**: khung xem thử trang ở một cỡ màn hình.
- **Khung giữ chỗ**: chỗ trên canvas của một viewport đang mở ở panel riêng.
- **Viewport chính**: viewport bấm hoặc thêm vào vùng chọn sau cùng; thanh viewport tác động lên nó và lăn chuột trên nó thì trang cuộn.
- **Vùng chọn**: tập các viewport đang được chọn.
- **Đơn vị canvas**: 1 px CSS của viewport ở zoom 100%.
- **Cỡ màn hình**: bộ tên, nhóm, rộng, cao mô tả một loại thiết bị.
- **Đường gióng**: đường hiện ra khi mép hoặc tâm của hai viewport thẳng hàng.
- **Pan**: dời vùng nhìn trên canvas.
- **Minimap**: hình thu nhỏ của cả canvas, cho biết đang nhìn ở đâu.
- **Lasso**: vùng chọn vẽ tự do bằng con trỏ.
- **Chọn cắt ngang**: kiểu chọn lấy cả viewport chỉ chạm vào vùng vẽ, không cần nằm trọn.
- **Đường chéo màn hình**: căn bậc hai của rộng bình phương cộng cao bình phương, dùng để so cỡ màn hình.
- **Spike B0**: bước thử kỹ thuật của plan chuyển CMS sang React (#1304), không gộp code; code ở nhánh `claude/cms-b0-spike`.
