---
title: CMS editor, media và khung crop
status: planned
source:
  - src/admin/media/**
  - src/admin/canvas/CropFrame.tsx
  - src/admin/canvas/photo.ts
  - src/admin/panels/props/CardProps.tsx
  - src/admin/panels/props/CardTab.tsx
  - src/admin/panels/props/media-parts.tsx
  - src/cms/card-model.ts
  - src/cms/crop.ts
  - src/cms/place-names.ts
  - src/cms/replace-media.ts
  - src/search/media-index.mjs
  - src/search/query.mjs
  - src/worker/commands/media-search.ts
  - scripts/cms/index-media.mjs
  - scripts/cms/measure-media.mjs
  - .github/workflows/cms-media-index.yml
tests:
  - tests/admin/editor.e2e.mjs
  - tests/admin/content-tree.test.mjs
  - tests/admin/media-library.test.mjs
  - tests/admin/media-search.test.mjs
  - tests/cms/card-model.test.mjs
  - tests/cms/crop.test.mjs
  - tests/cms/index-media.test.mjs
  - tests/cms/place-names.test.mjs
  - tests/cms/replace-media.test.mjs
  - tests/worker/media-search.test.mjs
updated: 2027-01-02
---

# CMS editor: media và khung crop

## Mục đích

Phần media của [editor](cms-editor.md): thư viện, upload ảnh và video, trạng thái xử lý, khung crop có vùng an toàn,
Card và card công trình. Luật dữ liệu của media, biến thể và giới hạn file thuộc
[nội dung CMS R3, R4](cms-content.md#r3-media) và [dữ liệu CMS R5](cms-data.md#r5-media-crop-và-biến-thể); tỷ lệ khung
của từng chỗ thuộc [layout-library R7](../site/layout-library.md#r7-khung-ảnh-cố-định-từng-khối). Spec này chỉ định giao diện
và thứ tự gọi lệnh. Đã có code: Card (R6) và card của công trình (R7); khung crop (R4) cho ảnh trong khối của bài News, công trình và cho ảnh của card; panel Thư viện media (R1, R2, R8); upload video (R3). Chưa có: đặt video vào card công trình.

## Hành vi

### R1. Thư viện media

Panel Thư viện media ở mép trái ([bố cục R3](cms-layout.md#r3-panel-phụ-và-mép-của-nó)) để quản lý media đang có trên site: tìm, sửa nhanh, tới đúng trang và đúng vị trí đang dùng.

Panel Thư viện media là lưới mọi bản ghi media, đọc bằng lệnh `media-list`, tải thêm khi cuộn tới cuối. Mỗi ô có ảnh nhỏ (video
hiện poster và thời lượng), tên, số chỗ đang dùng (đếm từng vị trí: một bài đặt ảnh ở hai chỗ là hai) và nhãn trạng thái (R8). Ô tìm
nhận chữ hoặc một ảnh (R9); bộ lọc: Tất cả, Ảnh, Video, Đang dùng, Chưa dùng, Thiếu alt, Có lỗi; ô "Theo trang" chọn một trang hoặc một nhóm trong cây của panel Nội dung. Mọi bộ lọc chạy trên cả thư viện. Bấm một ô mở chi tiết ở đầu panel:
ảnh lớn hoặc trình phát video, kích thước gốc, dung lượng, chỗ đang dùng, alt VI và EN, tag, nút "Đưa vào thùng rác".

Chỗ đang dùng xếp theo cây của panel Nội dung: mỗi bản ghi một nhóm, tên nhóm là đường trong cây ("Trang chủ", "Công trình › Nhà ở › Căn hộ
gỗ sồi"), dưới nó mỗi vị trí một dòng (section, khối, card ngoài danh sách hoặc Ảnh bìa). Bấm một dòng thì mở đúng bản ghi và tới đúng ảnh
([editor R11](cms-editor.md#r11-nhảy-hai-chiều-và-một-cửa-vào)); nháp của mình đã đổi ảnh ở đó thì vẫn mở đúng khung và báo "Ảnh ở đây đã đổi trong nháp."
Bản ghi có nháp có nhãn "Có nháp". Video dùng ảnh làm ảnh bìa và bản ghi trong thùng rác vẫn có trong danh sách, ghi rõ, không bấm được.

Mỗi vị trí có nút "Thay ở chỗ này"; khi có từ hai vị trí thì đầu danh sách có thêm "Thay ở mọi chỗ đang dùng (n)". Bấm thì lưới hiện cả thư viện để
chọn media mới, thanh trên ghi đang thay media nào, nút "Thôi" đưa lưới, ô tìm và con trỏ bàn phím về như trước. Chọn xong thì mỗi bản ghi có một nháp mới, chưa
lưu gì, và một thông báo ghi số bản ghi đã đổi. Vùng cắt mới là vùng lớn nhất ở giữa khung. Media không thay vào được thì ô mờ đi và ghi lý do:
"Đang thay ảnh này", "Đã có trong card …", "Đang dùng ở …" (một ảnh không ở hai công trình, [nội dung CMS](cms-content.md)), "Không vừa khung ở đây" (video ở khung không nhận video, SVG).
Một bản ghi chưa đọc được hoặc đang có hai bản khác nhau thì không bản ghi nào đổi, thông báo nêu tên bản ghi đó. Ảnh trong card của công trình đi theo ảnh của trang
nên không có nút riêng; logo khách hàng và bản ghi trong thùng rác cũng không có. Các chỗ đang dùng mà không thể chung một ảnh (ảnh mẫu ở nhiều công trình) thì chỉ có nút từng chỗ.

Thanh trên của panel đứng yên, chỉ phần dưới nó cuộn, nên ô đang có focus không bị che. Nút vừa bấm mà biến mất thì focus về chi tiết hoặc ô tìm; kết quả tìm rỗng và lỗi tải được trình đọc màn hình đọc lên.

Ảnh nhỏ trong mọi danh sách là bản 480px (`media-file` có `small`): lưới ảnh gốc 1.500 tới 3.000px làm panel giật khi đổi cỡ.
Media chưa có bản đó thì ô để trống, lưới không tải ảnh gốc. Thanh "Cỡ ảnh nhỏ" đổi cỡ ô từ 72 tới 240px, nhớ theo tài khoản cùng bố cục. Lưới chỉ vẽ ô
gần vùng nhìn: với 600 media, kéo mép trái từ 280 tới 560px thì 95% khung hình dưới 33 ms và không khung nào quá 100 ms.
Chi tiết đang mở ở lại khi ô tìm, bộ lọc hay ảnh vừa tải lên làm danh sách đổi, vì chữ đang gõ trong đó chưa lưu.

Ô tag nhận nhiều tag cách nhau bằng dấu phẩy, tối đa 20 tag, mỗi tag 40 ký tự. Sửa alt hay tag rồi bấm "Lưu alt" gọi `update-media`; vì alt mới được ghi vào mọi bản ghi đang dùng media, nút ghi rõ
"Lưu alt cho n chỗ dùng". Media thiếu alt VI hoặc alt EN là bản ghi `draft`: đặt được vào nội dung nhưng bản ghi dùng nó
không lên `published` cho tới khi alt đủ, và tab Còn thiếu của bản ghi đó nêu tên media. Media đang được dùng thì không lưu được khi còn trống một alt
(409 `in-use`); media dùng ở hơn 37 bản ghi thì alt không đổi được một lần (409 `too-many-uses`), và CMS nói rõ lý do đó.

Kéo một ảnh từ panel Thư viện media thả vào Xem trước, ở viewport nào cũng được: thả lên một ảnh của bài hay một ô ảnh của
trang chuẩn là đổi ảnh đó, thả lên video của bài thì ảnh thay video (ảnh nhận được có viền nét đứt, vùng crop là vùng lớn nhất ở giữa); thả trúng chữ nằm trên ảnh của card cũng là thả lên ảnh đó; ảnh đã có ở khung khác của bài thì hai ảnh đổi chỗ cho nhau; thả vào nhóm ảnh của trang ở Asset là thêm vào cuối
danh sách, thả vào card là thêm media cho card. Ảnh đang được chỗ khác dùng ghi "Đang dùng" ở lưới chọn ảnh. Còn nơi dùng thì nút "Đưa vào thùng rác" tắt và có câu "Gỡ media khỏi các
chỗ này trước khi xóa."; nơi dùng vừa thêm ở chỗ khác thì lệnh `trash` trả 409 `in-use` và editor báo cùng ý đó.

Chưa kéo được video và SVG. Đang kéo một
ảnh thì mọi chỗ nhận ảnh ở Thuộc tính có viền: ô ảnh của trang chuẩn và ảnh hero (thả là đổi ảnh), nhóm ảnh của trang ở Asset (thêm
vào cuối), ô "Đổi media" đang mở (thay ảnh đang chọn), nhóm ảnh của card quảng cáo ở Asset (thêm; ảnh card đã có thì không nhận). Không dùng chuột
kéo được thì chọn cùng ảnh đó bằng nút "Đổi ảnh", "Thêm media" ngay ở trường.

Chỉ kéo được từ chính ảnh trong ô, không từ dòng chữ dưới ảnh; theo con trỏ là ảnh nhỏ đó. Thả trúng thì ảnh trượt vào khung nhận nó, thả
trượt hay nhấn Esc thì ảnh trượt về ô cũ và không có gì đổi. Bật giảm chuyển động thì không trượt.

```gherkin
Given một ảnh đang được 3 bản ghi dùng
When sửa alt VI trong chi tiết media
Then nút ghi "Lưu alt cho 3 chỗ dùng"; bấm thì cả ba bản ghi nhận alt mới ở lần dựng sau
And chi tiết liệt kê đủ ba nơi dùng, nút "Đưa vào thùng rác" tắt

Given một ảnh ở section "Dịch vụ" của Trang chủ và ở ảnh hero của trang Kinh doanh
When người dùng mở ảnh đó trong Media
Then có hai chỗ dùng, ở "Trang chủ" và "Kinh doanh › Ảnh hero"
When người dùng bấm chỗ ở Trang chủ
Then Trang chủ mở, trang cuộn tới ảnh đó và viền nó
```

### R2. Upload ảnh

Nút "Chọn từ máy" hoặc thả file từ máy vào panel Thư viện media mở hàng chờ upload. Trước khi gửi, trình duyệt kiểm từng file: loại
JPEG, PNG, WebP, AVIF; tối đa 25 MB; đọc `width`, `height` bằng `createImageBitmap` (đã xoay theo EXIF). File sai loại
hay quá cỡ ở lại hàng chờ với lý do bằng chữ, không gửi. Mỗi file có ô alt VI (bắt buộc để bấm "Tải lên") và alt EN
(để trống được, khi đó media là `draft` theo R1). `slugBase` là slug của bản ghi đang mở, hoặc `thu-vien` khi không mở
bản ghi nào; tên file gốc của người dùng không dùng làm tên.

Hàng chờ gửi lần lượt từng file bằng `upload-media` (thân là byte file), ghi "Đang chờ" hay "Đang gửi" ở từng file (chưa có phần trăm);
Thả file ra ngoài panel thì không có gì xảy ra: trang CMS không bị thay bằng file đó.
429 thì chờ rồi tự gửi tiếp; lỗi mạng hay 5xx thì file ghi "Lỗi, thử lại" kèm nút. Đóng trình duyệt giữa chừng thì file chưa gửi xong
phải chọn lại. File gửi xong vào lưới với nhãn "Đang xử lý" và dùng được ngay trong nội dung
([editor R3](cms-editor.md#r3-xem-trước): preview dùng bản gốc).

Logo khách hàng là file SVG, tải lên ở hộp thoại "Thêm logo khách hàng" của panel Nội dung (`src/admin/panels/LogoCreate.tsx`), không qua hàng chờ: trình duyệt chỉ kiểm phần mở rộng và cỡ, Worker chạy `isSafeSvg`; 400 thì ghi "File SVG
có phần không nhận được (script, link ngoài, dữ liệu riêng của phần mềm vẽ) hoặc thiếu viewBox. Xuất lại dạng Plain SVG."

```gherkin
Given người soạn thả 3 file: một JPEG 4 MB, một HEIC, một PNG 30 MB
When hàng chờ mở
Then file HEIC ghi "Chưa nhận HEIC, đổi sang JPEG", file PNG ghi "Quá 25 MB", chỉ file JPEG có ô alt và gửi được
```

### R3. Upload video

Video là MP4 tối đa 95 MB. Trình duyệt nạp file vào một thẻ `<video>` ẩn để đọc `duration`, bề rộng, bề cao; file
không đọc được thì ghi "Không đọc được video này, xuất lại dạng MP4 (H.264)"; dài quá 10 phút thì ghi lý do và không gửi. Mỗi video cần một ảnh poster cùng tỷ lệ:

1. Hàng chờ hiện video kèm thanh kéo thời gian; khung hình ở giây 0,5 được chọn sẵn làm poster, người soạn kéo để
   chọn khung khác.
2. Bấm "Tải lên": trình duyệt vẽ khung đã chọn ra canvas ở kích thước gốc của video, xuất JPEG chất lượng 0,9, gửi
   bằng `upload-media` như một ảnh (alt của video dùng cho poster), nhận `posterId`.
3. Gửi video bằng `upload-media` kèm `duration`, `posterId`.

Bước 3 lỗi thì poster đã gửi nằm lại trong thư viện ở trạng thái chưa dùng; bấm "Tải lên" lại thì dùng đúng poster đó, không gửi thêm. Video hiện
"Đang xử lý" tới khi thang chất lượng xong (tới 90 phút); trong lúc đó preview phát bản gốc qua `media-file`. Video chỉ
đặt được vào chỗ nhận video ([nội dung CMS R5](cms-content.md#r5-layout-khóa-theo-số-media)), khung 16:9, không crop. Trong bài News và công trình đó là khối một media rộng hết trang: nhóm "Ảnh trong bài" của Asset thêm video như ảnh
(chỉ video 16:9 có trong danh sách chọn), danh sách ghi "Video: " trước tên; video rơi vào khung khác thì tab báo và chưa lưu được tới khi đổi
thứ tự hoặc layout.

```gherkin
Given người soạn chọn một MP4 quay dọc 60 MB
When kéo thanh thời gian tới giây thứ 3 rồi bấm "Tải lên"
Then thư viện có một ảnh poster dọc cùng tỷ lệ và một video trỏ tới poster đó, cả hai ghi "Đang xử lý"
```

### R4. Khung crop

Bấm một khung media trên preview mở khung crop phủ lên đúng vị trí khung đó. Khung giữ tỷ lệ đang chọn; ảnh luôn phủ
kín khung, không méo, không vùng trống. Khung hẹp hơn 360 px trên màn hình thì canvas zoom lại gần, đóng khung thì canvas
về chỗ cũ. Phóng tối đa 8 lần. Cắt một ảnh có trước CMS lần đầu thì các viewport tải lại một lần, vì ảnh đổi sang bản gốc.

Đã có code cho ảnh trong khối có tỷ lệ của bài News và công trình (`src/cms/crop.ts`, `src/admin/canvas/CropFrame.tsx`),
kèm cảnh báo mờ của R5; cho ảnh của trang chuẩn: bấm ảnh trên trang, tỷ lệ là của slot
([editor R6](cms-editor.md#r6-trang-chuẩn)). Khung trên trang thường khác tỷ lệ của slot và khác nhau theo cỡ màn hình, nên khung cắt
trùm ra ngoài khung trên trang và nét đứt ghi phần viewport đang bấm cho thấy; và cho ảnh của card quảng cáo, card công trình: nút "Cắt ảnh" dưới mỗi ảnh ở panel Thuộc tính mở
khung giữa canvas, vì ảnh đó không có chỗ cố định trên trang đang xem, và ảnh của Dải công trình trang chủ cũng vậy, khung 5:7; đóng khung thì focus về nút. Điểm giữ của khối phủ đặt
ở panel Thuộc tính trên ảnh nguyên khung (bấm, kéo, hoặc hai thanh trượt), và các viewport cập nhật theo: ảnh của khối
`hero-project` khi chọn khối đó, ảnh bìa ở nút "Điểm giữ của ảnh bìa" (dùng cho thẻ công trình và tin), ảnh hero ở bản
ghi của nó. Chưa có: vùng tô mờ theo mốc của khối phủ (R5); hiện xem phần bị cắt ngay trên các viewport.

| Thao tác | Kết quả |
| --- | --- |
| Kéo ảnh | Dời vùng crop; dừng ở mép ảnh |
| Lăn chuột, thanh trượt, phím `+` `-` | Phóng đều hai chiều quanh con trỏ; nhỏ nhất là vừa phủ kín khung |
| Phím mũi tên | Dời 1% mỗi lần bấm, giữ Shift là 10% |
| Chip tỷ lệ | Chỉ các tỷ lệ chỗ đó cho phép theo layout-library R7; đổi tỷ lệ giữ tâm vùng crop |
| "Đặt lại" | Về vùng lớn nhất ở giữa ảnh với tỷ lệ đang chọn |
| "Chỉ ô ảnh" | Bật thì ẩn phần ảnh mờ và nền tối: trang giữ nguyên, chỉ còn ô ảnh có viền nhấn, và chỉ hiện phần ảnh nằm trong viewport, không vẽ gì ra ngoài trang (owner 2026-12-28). Ở trang chuẩn thì cắt theo đúng khung nét đứt của ô (owner 2027-01-02). Đăng xuất thì lựa chọn này mất. Trình duyệt nhớ lựa chọn cho lần cắt sau (owner 2026-12-27) |
| "Xong", Enter | Ghi `crop` vào nháp; Esc bỏ thay đổi. Chuyển Sửa sang Xem cũng bỏ thay đổi chưa Xong, đóng khung cắt, thư viện "Đổi media" và ô đang gõ; chữ đã gõ thì đã ở nháp nên còn |

Ảnh của trang chuẩn cũng mở khung cắt bằng nút ở dòng của nó trong Thuộc tính, trên viewport chính. Trang đang tải lại (như ngay sau khi đổi ảnh)
thì khung mở khi trang xong, trừ khi focus đã rời nút. Đóng khung thì nút vừa mở khung có focus lại;
khung mở bằng cú bấm trên trang thì canvas, hoặc panel của viewport đó, có focus.

`crop` lưu là bốn số nguyên `[x, y, w, h]` tính bằng pixel của bản gốc. Luật riêng: `media-pair` bằng nhau đổi tỷ lệ
một ảnh thì ảnh kia đổi theo; mỗi ảnh của `media-carousel` chọn tỷ lệ riêng; khối phủ (`hero-project`, ảnh hero, thẻ
`project-slider`, ảnh bìa) không có khung tỷ lệ mà chỉ có một điểm giữ kéo được trên ảnh. Ngoại lệ: Dải công trình trang chủ có khung cắt 5:7 cho ảnh chọn riêng của từng thẻ. Ảnh của `hero-project` có thêm chuyển động trên điện thoại như ảnh hero của trang chuẩn: lùi ra, hoặc lia từ điểm giữ về một phía. Chỗ đặt còn `legacySrc`
(ảnh cắt sẵn từ trước CMS) thì khung crop hiện nhãn "Ảnh cắt cũ"; mở khung crop và bấm "Xong" là đổi sang media gốc với vùng crop mới.

```gherkin
Given một ảnh 1200 × 1200 đặt trong media-text, chip 3:4 đang chọn
When mở khung crop và phóng tối đa ra
Then vùng crop là 900 × 1200 ở giữa ảnh, không thanh trống
When chọn chip 2:3 rồi bấm Xong
Then nháp ghi crop có tỷ lệ 2:3 nằm trọn trong ảnh, preview dựng lại khung đó
```

### R5. Vùng an toàn và cảnh báo mờ

Khung crop tô mờ phần có thể bị cắt trên site (owner 2026-11-15): khối phủ có sáu nút mốc 384, 768, 1024, 1280, 1440,
1920, bấm mốc nào thì phần nằm ngoài khung của mốc đó tô mờ, mặc định hiện phần chung của cả sáu mốc; card masonry tô
mờ 5% đáy khung. Khi bề rộng vùng crop nhỏ hơn bề rộng khung ở mốc 1920 của chỗ đó (bảng layout-library R7), khung ghi
"Ảnh có thể mờ trên màn hình rộng" kèm hai con số; đây là cảnh báo, vẫn lưu được.

Khối phủ có số đo ở layout-library R7 là `hero-project`: sáu nút nằm dưới ảnh của ô Điểm giữ trong panel Thuộc tính, nút "Mọi màn hình" về phần chung;
vùng rõ đi theo điểm giữ. Ảnh bìa và ảnh hero trang chuẩn chưa có số đo khung nên chưa tô.

```gherkin
Given đang crop ảnh hero-project, mốc mặc định
When bấm mốc 384
Then phần ảnh ngoài khung 461 × 1013 tô mờ, phần trong khung rõ
```

### R6. Card

Card mở từ panel Nội dung hoặc bấm card trên preview lưới. Chữ và ảnh bấm trên trang thì sửa ở vùng trên của Thuộc tính; sản phẩm, tag và khung ở vùng "Chung của trang"; danh sách ảnh ở Asset ([editor R4](cms-editor.md)). Các mục, theo thứ tự làm:

1. Tên VI, EN và mô tả VI, EN. Mô tả là chữ thuần nhiều dòng theo [nội dung CMS R8](cms-content.md#r8-soạn-chữ): ô
   nhập không có nút trình bày, dòng bắt đầu bằng "• " hiện thành danh sách ở preview.
2. Sản phẩm: thêm theo cụm của [taxonomy](../site/advertising-taxonomy.md), bỏ, đặt sản phẩm chính; cụm theo sản phẩm chính. Card
   luôn còn ít nhất một sản phẩm.
3. Tag: chọn trong tag của các sản phẩm vừa gắn và tag công dụng; không gõ tự do, vì tag ngoài danh sách của site làm
   lần dựng dừng. Tag nhóm và tag dáng khung do hệ thống tự gắn theo sản phẩm chính và khung card, không hiện ở đây.
4. Khung card: chọn một trong 8 tỷ lệ 3:2, 2:3, 1:1, 4:3, 3:4, 4:5, 16:9, 2:1; đổi khung thì mọi media của card về
   vùng crop lớn nhất ở giữa với tỷ lệ mới. Vùng crop là bội số nguyên của tỷ lệ, vì mọi media của card phải bằng tỷ
   lệ nhau đúng từng pixel. Media thêm sau vào card nhận khung đang dùng; media đầu tiên nhận khung gần dáng ảnh nhất.
5. Media: thêm từ thư viện hoặc upload, kéo thả thứ tự, gỡ, chọn ảnh bìa, alt VI và EN riêng từng media; nút "Cắt ảnh"
   mở khung crop với tỷ lệ của khung card và dải mờ 5% đáy. Media đầu tiên thêm vào card trống tự là ảnh bìa; gỡ ảnh bìa
   thì card chờ chọn ảnh bìa khác. Alt là của media chứ không của card, nên không nằm trong nháp: sửa alt thì hiện nút
   "Lưu alt cho n chỗ dùng" như R1, bấm là lưu ngay cho mọi chỗ dùng ảnh.

Trên trang của card ở chế độ sửa (owner 2026-12-27): bấm ảnh đang hiện thì mở khung cắt ngay trên ảnh đó, thanh viewport có Đổi media
và Gỡ khỏi khung. Đổi media mở thư viện ở vùng trên của Thuộc tính; ảnh mới nhận khung của card, thay ảnh bìa thì thành ảnh bìa.
Kéo một ảnh từ thư viện thả vào ảnh đang hiện cũng thay nó; video và ảnh card đã có thì không nhận. Ảnh đổi thì trang tải lại và ở đúng
ảnh vừa đổi. Chữ sửa theo [editor R5](cms-editor.md#r5-soạn-chữ).

Video thêm được vào card như ảnh. Video không cắt nên phải đúng từng pixel một trong 8 khung: danh sách chọn chỉ có video cùng khung card
(card trống: khung nào trong 8 cũng được, card theo khung của video), và khung card khóa tới khi gỡ video. Video dọc 9:16 không có khung card nên không
hiện. Ảnh đại diện của card có bìa là video lấy từ poster của video.

Đã có code: mọi mục trên, trừ upload (R2).

Panel Chỗ cần sửa nêu: chưa có media, chưa chọn bìa, chưa chọn tag, các media chưa cùng khung, hai media trùng alt cùng ngôn ngữ, thiếu tên hoặc mô tả. Preview lưới
dựng lại sau mỗi thay đổi với catalog vá từ nháp; số đếm chip và thứ tự xếp sẵn của điện thoại chỉ đổi ở lần dựng thật.

```gherkin
Given card có hai ảnh cùng alt VI
When mở panel Chỗ cần sửa
Then có dòng "Hai media trùng mô tả ảnh" nêu tên hai media; Lưu giữ card ở Chưa đăng
```

### R7. Card công trình

Phần "Card ngoài danh sách" ở vùng "Chung của trang" của một công trình: chọn khung card trong 8 tỷ lệ, rồi chọn từ 2 media trở lên trong danh sách media của
chính trang đó (không upload riêng cho card), kéo thả thứ tự, chọn ảnh bìa (media đầu tiên), crop từng media theo khung card (mặc định cắt giữa; nút "Cắt ảnh" mở khung crop, chỉ có ở ảnh còn trong media của trang). Alt lấy
từ media của trang, không sửa ở đây. Ảnh cắt sẵn từ trước khi có CMS chỉ hợp khung cũ: đổi khung thì ảnh đó được gỡ khỏi card, và
phần này nói trước điều đó. Gỡ một ảnh ở Asset khi card còn dùng thì Thuộc tính ghi "Card đang
dùng media này" và lệnh lưu trả 400 `card-foreign`; người soạn bỏ nó khỏi card trước.

```gherkin
Given trang công trình có 6 media, card chưa có media nào
When chọn 1 media cho card rồi Lưu
Then bản ghi giữ Chưa đăng, panel Chỗ cần sửa ghi "Card công trình cần ít nhất 2 media"
```

### R8. Trạng thái xử lý

| Nhãn | Khi nào | Người soạn làm được gì |
| --- | --- | --- |
| Đang xử lý | Có biến thể `pending` | Dùng media bình thường; bản ghi dùng nó chờ biến thể xong mới lên staging |
| Không có nhãn | Mọi biến thể đang dùng đã `ready` | Không cần làm gì |
| Lỗi | Có biến thể `error` | Bấm "Thử lại" (lệnh `retry-variant`); lý do ghi ở chi tiết media |

Editor hỏi lại trạng thái bằng `media-list` hoặc `get` mỗi 20 giây, chỉ khi tab đang mở và còn media "Đang xử lý".
Lý do lỗi hiện bằng chữ: `timeout` là "Xử lý quá lâu", `size` là "Kích thước file không khớp, tải lại file".

```gherkin
Given một ảnh vừa upload đang "Đang xử lý"
When job biến thể xong và editor hỏi lại
Then nhãn mất mà không cần tải lại trang, preview bỏ chữ "bản xem trước" ở khung dùng ảnh đó
```

### R9. Tìm media theo nghĩa

Owner duyệt 2026-12-27, sau bản đầu của CMS. Tìm trên mọi media, kể cả chưa dùng ở đâu; bộ lọc và "Theo trang" (R1) áp lên kết quả.

- Ô tìm nhận câu mô tả, chữ không dấu, gõ sai một từ, và một ảnh: dán, thả vào ô, hoặc nút "Tìm bằng ảnh". Ảnh thay cho chữ, gõ chữ thì bỏ ảnh; thả ảnh ở chỗ khác của panel vẫn là tải lên.
- Kết quả theo chữ hiện trước, không chờ AI: khớp id, alt VI, alt EN hoặc tag, cùng cách so với [tìm kiếm Advertising R2](../site/advertising-search.md#r2-lớp-từ-khóa) (bỏ dấu, Telex, VNI, đồng nghĩa, sai một từ), gần nhất đứng trước. Gõ đúng một id thì chỉ ra media đó. Kết quả theo nghĩa nối sau, gần nhất trước.
- AI chỉ được gọi khi nhấn Enter hoặc ngừng gõ 0,8 giây, với câu từ 3 ký tự. Hạn mức riêng 60 lần mỗi phút mỗi tài khoản, không tính vào hạn mức của Lưu và nháp. Tìm xong thì có một dòng ghi số media. AI lỗi thì còn kết quả theo chữ và một dòng báo; nhấn Enter để hỏi lại.
- `media-search` chỉ nhận POST và không ghi câu tìm, ảnh hay lỗi của model vào đâu; câu tìm của panel Thư viện media cũng không nằm trong địa chỉ của lệnh nào, vì log của Worker ghi địa chỉ. Vector của câu chữ giữ trong bộ nhớ tối đa 5 phút ([R4 của tìm kiếm Advertising](../site/advertising-search.md#r4-không-lưu-vết)). Ảnh được thu nhỏ và bỏ EXIF ở máy trước khi gửi.
- Kết quả theo nghĩa là các ảnh có điểm nổi hẳn so với phần còn lại của thư viện: trên trung bình hai độ lệch chuẩn (`media-index.mjs:nearMedia`). Không có ngưỡng điểm cố định, vì mỗi câu có mức điểm riêng: đo trên 552 ảnh ngày 2026-12-28, ảnh gần nhất của "bếp chữ L màu trắng" có điểm thấp hơn ảnh thứ 40 của "phòng ngủ".
- Với câu chữ, phần chung của mọi câu (trung bình vector của các câu mẫu trong `scripts/cms/sample-sentences.mjs`) được trừ ra trước, nếu không thì vài ảnh luôn đứng đầu dù câu hỏi là gì. Phần này do `index-media.mjs` tính một lần và nằm trong file chỉ mục; thiếu nó thì vẫn tìm được, kém đúng hơn. `measure-media.mjs` in kết quả của các câu mẫu để kiểm lại.
- Câu tả thứ không có trong thư viện vẫn có thể ra vài ảnh gần nhất.

Chỉ mục:

- Mỗi ảnh của thư viện có một vector, tính từ chính ảnh (không kèm alt), cùng model và cỡ với [tìm kiếm Advertising](../site/advertising-search.md#r1-chỉ-mục-vector-lúc-deploy). Video tìm theo ảnh poster của nó. Logo SVG không có vector: tìm bằng chữ.
- `scripts/cms/index-media.mjs` đọc danh sách ảnh qua `snapshot?part=media` ([dữ liệu CMS R2](cms-data.md#r2-bản-chụp)), chỉ gửi model những ảnh chưa có vector, bỏ vector của ảnh đã vào thùng rác, rồi ghi lại chỉ mục. Ảnh chưa xử lý xong hoặc model không nhận thì lần chạy sau làm tiếp. Workflow `cms-media-index.yml` chạy script này mỗi đêm, sau mỗi lần `cms-variants.yml` xử lý ảnh, và chạy tay; mỗi lúc một lượt.
- Lưu và tải lên không chờ việc này.
- Chỉ mục là một file `search/media-index.bin` ở bucket public. File không ghi tên media nào: mỗi vector chỉ kèm 16 ký tự đầu của mã băm ảnh gốc, không đủ để tính ra địa chỉ file của ảnh chưa đăng. Vector vẫn mang nghĩa của ảnh: ai tải file và chạy cùng model thì đoán được đại ý (như "biển hiệu tiệm bánh"), không xem được ảnh. Log của workflow cũng không ghi địa chỉ ảnh nào.

```gherkin
Given thư viện có một ảnh chưa có vector và một ảnh đã có
When workflow CMS media index chạy
Then chỉ ảnh chưa có được gửi cho model, và chỉ mục có đủ hai ảnh

Given một ảnh chụp tiệm bánh có alt "Bảng hiệu Hoàng Kim", chưa dùng ở đâu
When người dùng gõ "tiem banh" rồi nhấn Enter
Then ảnh đó có trong kết quả
When dịch vụ AI lỗi và người dùng gõ "hoang kim"
Then ảnh đó vẫn có trong kết quả và có dòng báo tìm theo nghĩa đang lỗi
```

## Giao diện và dữ liệu

| Loại | Tên | Vai trò |
| --- | --- | --- |
| File | `src/admin/media/` (thư viện, chi tiết, hàng chờ upload) | R1, R2, R8 |
| Lệnh | `media-list`, `media-search`, `upload-media`, `update-media`, `media-file`, `trash`, `retry-variant` | [Dữ liệu CMS R7](cms-data.md#r7-bảng-lệnh-admin) |
| Data | Chỗ đặt `{ mediaId, crop }`; `legacySrc` | [Dữ liệu CMS R5](cms-data.md#r5-media-crop-và-biến-thể) |
| API trình duyệt | `createImageBitmap`, `HTMLVideoElement`, canvas `toBlob` | Đọc kích thước, chụp poster (R2, R3) |

## UI

Theo [editor](cms-editor.md#ui). Khung crop: nền tối 60% quanh khung (không có khi bật "Chỉ ô ảnh"), viền khung màu nhấn, lưới ba phần
mờ khi đang kéo; chip tỷ lệ và nút mốc là nút chữ; mọi thao tác chuột có phím tương đương (R4).

## Kiểm tra

| R | Test hoặc command |
| --- | --- |
| R1, R8 | `tests/admin/media-library.test.mjs`: nhãn, ghép danh sách khi hỏi lại; `tests/worker/media.test.mjs`: nơi dùng trong `get`, tìm bằng câu dài; `tests/admin/editor.e2e.mjs`: lọc, tìm, sửa alt, nơi dùng mở đúng bản ghi, thùng rác; cần: e2e đổi nhãn khi biến thể xong |
| R2 | `tests/admin/media-library.test.mjs`: file sai loại, quá cỡ, 429; `tests/admin/editor.e2e.mjs`: hàng chờ, tải lên |
| R3 | `node --test tests/admin/media-library.test.mjs` (loại, cỡ); `tests/admin/editor.e2e.mjs` (chọn khung làm poster, file hỏng, đặt vào bài và phát ở preview); `tests/cms/video-ref.test.mjs` (từ media tới bản dựng, khung sai bị từ chối) |
| R4 | `tests/cms/crop.test.mjs`: phủ kín, dừng ở mép ảnh, phóng quanh con trỏ, đổi tỷ lệ giữ tâm, số nguyên trong ảnh; `tests/cms/ratios.test.mjs`: tỷ lệ của slot; `tests/admin/editor.e2e.mjs`: bấm ảnh, bấm ảnh trang chuẩn ở viewport chưa chọn rồi cắt, đổi, gỡ, đổi tỷ lệ, "Chỉ ô ảnh" và nhớ cho lần sau, phím, lăn chuột, hai ảnh của cặp cùng tỷ lệ, Esc không ghi, cắt lần sau không tải lại, kéo điểm giữ của ảnh đầu bài và ảnh bìa rồi lưu; `tests/cms/page-model.test.mjs` (`setPhoto`), `tests/cms/contract.test.mjs` (điểm giữ ngoài ảnh không đăng được) |
| R5 | `tests/cms/ratios.test.mjs` (`keptPart`: phần còn thấy theo mốc và điểm giữ); `tests/admin/editor.e2e.mjs` (bấm mốc 384) |
| R6 | `tests/cms/card-model.test.mjs`: vùng crop đúng tỷ lệ từng pixel, đổi khung, card mới dùng media thư viện dựng được site, lưu card giữ nguồn và chữ riêng của từng media, lời báo thiếu, nêu tên hai media trùng alt, cắt một media thì bản chép của ảnh bìa theo; `tests/cms/video-ref.test.mjs`: video trong card; `tests/admin/editor.e2e.mjs`: tạo card, điền từ thư viện, cắt ảnh, lưu, sửa alt, card có video |
| R7 | `tests/admin/editor.e2e.mjs` (đổi khung, card dưới 2 media, đặt bìa, cắt ảnh, lưu, gỡ media card đang dùng khỏi bài); `tests/cms/card-model.test.mjs` (card công trình qua hợp đồng); `tests/cms/card-ref.test.mjs` (400 `card-foreign`) |
| R9 | `tests/cms/index-media.test.mjs`: chỉ ảnh thiếu vector tới model, ảnh lỗi không chặn ảnh khác, chạy dở vẫn giữ phần đã tính, file và log không có tên hay địa chỉ media; `tests/worker/snapshot.test.mjs`: danh sách ảnh; `tests/worker/media-search.test.mjs`: thứ tự, video theo ảnh bìa, hạn mức riêng, lỗi model không để lại gì; `tests/admin/media-search.test.mjs`: khớp chữ; `tests/admin/editor.e2e.mjs`: tìm bằng câu, bằng ảnh, khi AI lỗi, lọc trong kết quả |

## Gate còn mở

- File MOV, HEIC và video trên 95 MB chưa nhận; cần đường upload chia phần, sau bản đầu.
- Safari trên iPhone tự đổi ảnh HEIC sang JPEG khi chọn từ thư viện ảnh (suy luận, chưa thử); editor chỉ hỗ trợ máy
  tính nên chưa kiểm.
