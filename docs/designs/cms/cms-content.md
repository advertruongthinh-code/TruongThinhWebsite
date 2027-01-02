---
title: Nội dung CMS
status: live
source:
  - src/site/content/**
  - scripts/site/**
tests:
  - tests/site/blocks.test.mjs
updated: 2027-01-02
---

# Nội dung CMS

## Mục đích

Contract của những gì người soạn thêm, sửa, xóa trong CMS: kiểu nội dung và file chiếu, hai ngôn ngữ, media, card
masonry, layout khóa theo số media, trang chuẩn, menu và CTA, soạn chữ, tìm kiếm ngữ nghĩa. Nền tảng (quyền, trạng thái, lệnh admin, xuất
bản, xem trước) ở [CMS](cms.md). Validator dùng chung nằm ở bảng R1.

## Hành vi

### R1. Kiểu nội dung và file chiếu

Mỗi kiểu nội dung chiếu ra đúng một file JSON mà build tĩnh đang đọc; build không biết CMS tồn tại. Bản chụp xuất bản
là bộ file này, qua cùng validator với build (một module dùng chung, không viết lại luật trong Worker).

| Kiểu | File chiếu | Validator dùng chung |
| --- | --- | --- |
| `news` | `content/news.json` | `validateBlockPage`, `kindFieldErrors` (`scripts/site/blocks.mjs`, `block-pages.mjs`) |
| `project` | `content/projects.json` | như `news`, thêm card theo R4 |
| `hero-slide` | `content/hero-slides.json` | `validateHeroSlides` (`scripts/site/hero-slides.mjs`) |
| `home-projects` | `content/home-projects.json` | `validateHomeProjects` (`scripts/site/home-projects.mjs`): 3 tới 5 id, vì mọi dải công trình hiện 5 thẻ (owner 2026-12-19) |
| `menu` | `content/menu.json` (mở rộng theo R7) | `menuErrors` |
| `client-logo` | `content/client-logos.json` | `shapeErrors` (`src/cms/contract.ts`): media phải là SVG, không crop; SVG kiểm bằng `isSafeSvg` (`src/cms/svg.ts`); `name` là alt VI, `nameEn` là alt EN, thiếu `nameEn` thì chỉ lưu nháp (tên EN chính thức của đối tác, không có thì dịch loại hình giữ tên, ví dụ "Minh Đức Hospital"; owner 2026-11-29) |
| `advertising-card` | `content/advertising-cards.json` | `shapeErrors`, `fullErrors` (`src/cms/contract.ts`), `validateAdvertisingCardMedia` (`src/site/advertising-products/media-contract.mjs`) |
| `page-copy` | `content/page-copy.json` (chỉ có trong bản chụp, không commit) | `pageCopyErrors` (`src/cms/contract.ts`), `scripts/site/slots.mjs`: chữ và media theo slot trang chuẩn (R6) |
| `contact` | `content/contact.json` | `contactErrors` (`src/cms/contract.ts`): cách liên hệ và nút CTA (R7) |
| `ad-taxonomy` | `content/advertising-taxonomy.json` (chỉ có trong bản chụp, từ lần sửa đầu tiên trong CMS) | `changed` (`src/cms/taxonomy.ts`), `validateAdvertisingTaxonomy` (`src/site/advertising-products/media-contract.mjs`): cụm và sản phẩm quảng cáo ([phân loại R2](../site/advertising-taxonomy.md#r2-dữ-liệu-phân-loại-sửa-được)) |

`home-projects` lưu từ CMS phải đúng 5 id (owner 2026-12-28). `photos` của nó là ảnh chọn riêng theo id công trình; ảnh phải có trong công trình đó, không chọn thì thẻ hiện ảnh bìa.

Định danh: `id` khớp `^[a-z0-9][a-z0-9-]{0,79}$`, không đổi sau khi tạo. `slugVi`, `slugEn` kebab-case theo
[SEO media](../site/media-seo.md); đổi slug sau khi đăng thì bản dựng thêm redirect 301 từ slug cũ. Khóa slot của `page-copy` đặt lại bằng `data-slot` cố định, và `page-copy` có bốn bản ghi cố định, mỗi trang chuẩn một bản ghi ([editor R6](cms-editor.md#r6-trang-chuẩn)).

Thêm kiểu, trường, khối hay sửa luật kiểm làm đổi `contract` của bản dựng ([dữ liệu CMS R6](cms-data.md#r6-đường-dựng-trong-ci)):
nội dung soạn theo luật mới chưa dựng được bằng code cũ của site chính, tới khi code đó được phát hành.

```gherkin
Given bản chụp có một bài news thiếu cover.width
When chạy validator trước lần dựng
Then lần dựng không chạy, admin báo lần dựng hỏng, log của run nêu id bài và trường thiếu
```

### R2. Hai ngôn ngữ

Mọi trường chữ có cặp VI và EN (`title.vi`, `title.en` hoặc `altVi`, `altEn` như file chiếu hiện tại), và mọi thứ
lên site có đủ cả hai (owner 2026-11-29, đảo rule 2026-11-23). Trường chữ thiếu VI hoặc EN là trường bắt buộc còn thiếu
([CMS R4](cms.md#r4-phiên-bản-xung-đột-và-nhật-ký)): bản ghi lưu được dạng `draft`, không đăng được; bản đã `published` mà
sửa xóa EN thì `save` trả 400. `page-copy`, `menu`, `contact` không có `draft`, nên slot chữ của trang chuẩn có VI mà
trống EN (hay ngược lại) trả 400; slot trống cả hai vẫn hiện chữ giữ chỗ ([editor R6](cms-editor.md#r6-trang-chuẩn)).
Bản dựng không còn đường chỉ có VI: mỗi bài có cả trang VI và EN, bản EN không bao giờ lấy chữ VI thay; dữ liệu thiếu EN
(file sửa tay) làm lần dựng dừng. Panel Còn thiếu ghi từng trường trống bằng chip ([editor R4](cms-editor.md#r4-soạn-bài-news-và-công-trình)).
CMS không dịch tự động. Định dạng chữ theo R8; không nhận HTML, CSS hay script thô.

```gherkin
Given bài news đã đăng
When người soạn xóa description.en rồi lưu
Then save trả 400, bài giữ bản đã đăng
Given bài news nháp thiếu title.en
When lưu bài
Then bài vẫn là nháp, panel Còn thiếu có chip "EN: Tên"
Given slot hero.title của Trang chủ có VI, trống EN
When lưu page-copy home
Then save trả 400
```

### R3. Media

Media là một bản ghi riêng, nội dung tham chiếu theo `mediaId`; một media dùng được ở nhiều nơi. Mọi chỗ đặt ảnh trên
trang công trình và News nhận cả ảnh lẫn video, nên gọi chung là chỗ media (owner 2026-11-15; tên khối ở R5).

- `kind`: `image` hoặc `video`. Ảnh có `width`, `height` thật. Video có `posterId` trỏ một ảnh, cùng tỷ lệ với video.
- Alt: `altVi`, `altEn` bắt buộc (R2); tả đúng thứ trong media, không trùng alt cùng ngôn ngữ trong một card
  ([media-seo R3](../site/media-seo.md#r3-alt-và-tên-file-của-từng-media)); gợi ý tự động để sau bản đầu (R9).
- Khung: mỗi chỗ media có khung tỷ lệ khóa theo [layout-library R7](../site/layout-library.md#r7-khung-ảnh-cố-định-từng-khối); người
  soạn kéo, phóng ảnh đều trong khung, CMS lưu vùng crop cùng bản gốc, lần dựng cắt biến thể theo vùng đó.
- Upload: bỏ EXIF và GPS; tên file theo slug nội dung cộng số thứ tự. Đầu vào nhận JPEG, PNG, WebP, AVIF cho ảnh, MP4
  cho video; SVG chỉ cho `client-logo` qua `isSafeSvg` (`src/cms/svg.ts`); media SVG ở kiểu khác là lỗi `media-kind`.
- Bản public: biến thể theo chuẩn site ([tải ảnh R1](../site/media-delivery.md#r1-biến-thể-ảnh-nội-dung),
  [tải video](../site/video-delivery.md)) sinh một lần khi upload hoặc lưu vùng crop, bằng một job GitHub Actions (sharp không
  chạy trong Worker); key theo hash của bản gốc, vùng crop và công thức biến thể, đổi công thức thì key đổi. Biến thể
  nằm ở bucket public sau `media.truongthinhads.vn`; lần dựng chỉ kiểm biến thể có đủ, không sinh. Không bao giờ phát
  bản gốc. Job biến thể ghi vào bucket public bằng token R2 chỉ ghi bucket đó.
- Xóa media (lệnh `trash`, `purge`) đang được nội dung dùng trả 409 kèm danh sách chỗ dùng. Bản gốc không còn bản ghi nào
  trỏ tới (orphan) được dọn sau 30 ngày; biến thể public bị xóa ngay khi `purge`, và `purge` bị chặn trong lúc site chính còn dùng ảnh ([dữ liệu CMS R7](cms-data.md#r7-bảng-lệnh-admin)).
- Job biến thể: lệnh upload hay lưu crop gọi `workflow_dispatch` của `cms-variants.yml` (cùng token GitHub), job đọc
  bản gốc qua endpoint chỉ đọc sau service token như `snapshot`; media hiện "đang xử lý" tới khi xong, job lỗi thì hiện
  "lỗi" kèm nút thử lại. Bản chụp bỏ qua bản ghi có media chưa sẵn sàng (giữ phiên bản `published` trước của bản ghi
  đó nếu có), nên upload dở hay job lỗi không chặn lần dựng của người khác; admin Worker thấy biến thể đủ thì gọi lần
  dựng ([dữ liệu CMS R5](cms-data.md#r5-media-crop-và-biến-thể)).
- Bản gốc ở bucket R2 private để lần dựng không cần PC bật; sao lưu tuần chép bản gốc về NAS (owner 2026-11-15, thay
  quyết định bản gốc trên NAS ngày 2026-10-12).

Ảnh upload tối đa 25 MB; bản gốc giữ nguyên byte, EXIF và GPS bị bỏ ở mọi biến thể public. Logo SVG tối đa 200 KB, theo [dữ liệu CMS R5](cms-data.md#r5-media-crop-và-biến-thể).

Video upload (owner 2026-11-22: bản đầu có video) là MP4 tối đa 95 MB và phải kèm poster. Thang chất lượng sinh trong
job biến thể bằng script của [tải video R5](../site/video-delivery.md#r5-dữ-liệu-và-script), không cần PC bật; mọi file public bỏ
metadata vị trí của bản gốc ([dữ liệu CMS R5](cms-data.md#r5-media-crop-và-biến-thể)).

```gherkin
Given một card đã đăng có hai ảnh cùng altVi
When lưu card
Then trả 400, nêu id hai media trùng alt, không bản ghi nào đổi; card chưa đăng thì lưu được và vẫn là Chưa đăng
```

### R4. Card masonry

Card và card công trình dùng chung một contract [card nhiều media](../site/media-card.md#r1-dữ-liệu-media-của-card):
người soạn chọn khung card trước trong 8 tỷ lệ của [layout-library R7](../site/layout-library.md#r7-khung-ảnh-cố-định-từng-khối),
rồi đặt từng media vào khung bằng cách kéo, phóng; CMS chỉ lưu card, không tính gì lúc lưu: PC và tablet tự xếp lưới;
điện thoại nhận sẵn thứ tự xếp đầu tiên nhúng trong HTML trang lưới (owner 2026-11-16,
[masonry xếp trực tiếp R3](../site/masonry-live-layout.md#r3-worker-và-luồng-chính)). Thứ tự đó tính từ danh sách card, nên mỗi
lần dựng tạo lại mọi trang lưới cùng dữ liệu card trong cùng lần dựng; preview không có phần này. Không có trường span
(card chiếm mấy cột).

Script đầu trang (thông số chuyển động cùng `head-inline.js`) do một hàm dựng (`scripts/site/head-inline-source.mjs`): bản dựng trang và preview của CMS dùng chung, nên HTML preview khớp HTML đã dựng (card #1611).

| Trường | Card | Card công trình |
| --- | --- | --- |
| Tên VI/EN, mô tả | Có (tên ngách theo [taxonomy](../site/advertising-taxonomy.md)) | Tên công trình, lấy từ trang |
| Phân loại | Sản phẩm, tag | Mảng Nhà ở hay Kinh doanh, loại công trình |
| Số media | 1 trở lên | 2 trở lên, luôn là card nhiều media (owner 2026-11-15) |
| Nguồn media | Upload vào card | Chỉ chọn trong media đã có trên trang chi tiết của công trình đó |
| Media bìa | `coverMediaId` | Media đầu tiên của card |
| Alt | Riêng từng media, không trùng trong card | Dùng alt của media trên trang |

Card công trình lưu tham chiếu tới media của trang cộng vùng crop theo khung card, không chép file. Gỡ một media khỏi
trang khi card đang dùng nó trả 400 `card-foreign`; card dưới 2 media là thiếu (`card-min`). Dữ liệu hiện tại (`card.media` là
file cắt riêng trong `projects.json`) giữ nguyên dưới dạng chỗ đặt `legacySrc` và đổi sang tham chiếu ở phần 2,
khi có giao diện crop ([dữ liệu CMS R5](cms-data.md#r5-media-crop-và-biến-thể)).

```gherkin
Given trang công trình có 6 media
When người soạn tạo card và chọn 1 media
Then card giữ `draft`, admin ghi "card công trình cần ít nhất 2 media"
And danh sách chọn chỉ có 6 media của trang đó
```

### R5. Layout khóa theo số media

Khối trang công trình và News sẽ gọi chung theo media (owner 2026-11-15): `image-single` thành `media-single` (gộp
`video-single`), `image-pair` thành `media-pair`, `image-text` thành `media-text`, `gallery-carousel` thành
`media-carousel`; mỗi chỗ nhận ảnh hoặc video, khung theo [layout-library R7](../site/layout-library.md#r7-khung-ảnh-cố-định-từng-khối)
(video cần poster cùng khung). `media-single` nhận đúng một trong hai trường `image` hoặc `video`: ảnh giữ bốn tỷ lệ cũ,
video chỉ nhận 16:9 và vị trí `wide`.

`layoutKey` của một khối là một id trong danh mục [layout-library R1](../site/layout-library.md#r1-danh-mục-khối); id ngoài danh
mục bị từ chối ở R1. Khối chưa có renderer (`statement`, `location-list`, băng logo, banner CTA) hiện khóa tới khi PR
thêm renderer. Layout Bài News và Chi tiết công trình khóa cứng theo số media, theo bảng [News R3](../site/news.md#r3-trang-bài)
và [công trình R4](../site/projects.md#r4-ảnh-và-video-công-trình): mỗi dòng là một layout, mở khi bài có số media lớn hơn hoặc
bằng mức thấp nhất của dòng; dòng cao hơn khóa và admin ghi cần thêm mấy media. Mỗi dòng là một chuỗi khối cố định, mỗi
khối có số media tối thiểu, tối đa, đã chốt trong hai bảng đó. Bài ghi layout ở trường `layout`; trang có trước CMS mà
chuỗi khác bảng mang `layout: "legacy"`, giữ chuỗi cũ, không tạo mới được. Media thuộc danh sách media của bài, có thứ tự, trước khi chọn layout; layout đặt chúng vào khối theo thứ tự đó. Sức
chứa của dòng phải đủ mức cao nhất của dòng; dòng cuối (News 17 tới 30, công trình 13 tới 23) dồn media dư vào
`media-carousel` cuối, tối đa 12 media một carousel. Bài chọn dòng có mức cao nhất nhỏ hơn số media thì admin báo và bài giữ `draft` tới khi bỏ bớt media hoặc chọn
dòng lớn hơn. Dưới mức thấp nhất (News dưới 2, công trình dưới 4 media) bài lưu thành `draft`;
bài đã `published` mà lưu xuống dưới mức thì trả 400 ([CMS R5](cms.md#r5-lệnh-admin-có-kiểu)). Người soạn chọn layout đã mở rồi điền chữ và media; không thêm, bớt hay đổi thứ tự khối. Thêm layout hay khối mới là việc code qua PR. Motion cố định theo layout và khối, CMS không có trường chỉnh
motion (owner 2026-11-15).

```gherkin
Given bài News có 5 media
When mở chọn layout
Then layout "2-5" mở, layout "6-11" khóa và ghi "thêm 1 media để mở"
And lệnh save với layout "6-11" trả 400
```

### R6. Trang chuẩn

Trang chủ, Nhà ở, Kinh doanh, About là layout chuẩn (owner 2026-11-15): người soạn chỉ sửa nội dung trong các slot có
sẵn (`page-copy`), không thêm khối mới. Xóa nội dung một slot thì slot hiện placeholder: chữ mẫu lorem ipsum và media
`placeholder-ngang` hoặc `placeholder-doc` theo khung, tới khi điền lại. Layout đã làm lại theo Espacio (PR #978,
2026-11-22): slot lấy theo section và hook của [trang chủ](../site/page-home.md) và [trang chi tiết](../site/detail-pages.md); số portal,
số mục quy trình là layout, không sửa được qua CMS; chữ trên mỗi portal là slot (tiêu đề thẻ Homestay ở Nhà ở có slot `loai-hinh.title-4` từ card #1604). Advertising
giữ layout hiện tại, sửa nội dung qua card (R4).

Giá trị gốc của slot thẻ portal và dải ảnh nằm ở `src/site/partials/portal-cards.json`, `galleries.json`; build,
`scripts/cms/seed.mjs`, `scripts/cms/assign-slots.mjs` cùng dựng qua `renderDataParts` (`scripts/site/shell.mjs`), giữ nguyên khóa slot.
Chữ trang quyền riêng tư ở `partials/privacy.json` không phải slot, không sửa được qua CMS.

Build và xem thử của CMS điền slot, dải công trình, ảnh hero vào trang bằng cùng hàm `renderStandardPage`
(`scripts/site/page-source.mjs`), nên chữ mẫu của slot trống cũng hiện như nhau ở cả hai.

```gherkin
Given người soạn xóa đoạn giới thiệu trên trang Nhà ở
When lưu
Then trang Nhà ở hiện đoạn lorem ipsum đúng khung đó, layout không đổi
```

### R7. Menu, liên hệ và CTA

Menu luôn có đúng 6 mục lớn (owner 2026-11-15). Mỗi mục lớn sửa được tiêu đề VI/EN, thứ tự và link; không thêm, không
xóa mục lớn. Mục con trong từng mục lớn thêm, xóa, sửa tiêu đề, link và thứ tự tự do. Navbar PC đọc cùng dữ liệu
([site shell R4](../site/site-shell.md#r4-full-menu)). Cách liên hệ (Zalo, hotline, văn phòng, mạng xã hội) và mọi nút CTA
(floating CTA, nút Zalo cuối trang, nút trong menu, `contact-quick`) sửa được link và chữ hiển thị ở một chỗ
(`contact.json`); mọi nơi đọc từ đó, không ghi cứng link trong HTML. Link nội bộ chọn theo id trang, không gõ URL.

`contact.json` là `{ channels, cta }`: `channels` có đúng sáu kênh `zalo`, `hotline`, `office`, `facebook`, `tiktok`,
`youtube`, mỗi kênh `{ href, text? }`, `href` rỗng là chưa có (vẫn lưu được, nút trỏ kênh đó mờ); `cta` là `{ <khóa>: { vi, en, aria?, channel } }` với khóa
`floating`, `floating-project`, `floating-advertising`, `menu`, `contact-quick` và `<trang>-<n>` cho nút trong thân
trang; bộ khóa cố định theo nút có trong trang, không thêm, không xóa. `aria` là nhãn đọc màn hình khi khác chữ trên nút;
nút không có chữ hiện, hay nhãn trong nguồn để trống, thì nhãn là `vi`, `en`. Nhãn đọc màn hình của floating CTA vẫn
riêng từng trang (trang chủ để trống nên theo chữ); đổi kênh không đổi nhãn riêng đó, và nút giữ `target` của nguồn. `menu.json` là
`{ groups }` với đúng 6 nhóm `{ title, aria?, link, items: [{ label, link }] }`, tối đa 12 mục con mỗi nhóm; navbar
PC đọc bốn nhóm đầu. Nhóm có link `page:news` được build nối thêm 3 bài mới nhất sau mục con đã nhập (owner 2026-12-26). Link có một cú pháp cho menu, chữ và CTA: `page:<trang>` hoặc `page:<loại>/<id>` (trang cố định,
`project-type`, `about`, `advertising`, `project`, `news`; `page:project-type/<loại>` luôn ghi khóa VI, đích bản EN là slug chữ Anh trong `GROUP_SLUG_EN`), `contact:<kênh>`, hoặc `https://…`. Link trỏ đích không còn
thì mục menu bị bỏ, mục lớn trỏ thẳng vào nó chuyển sang trang danh sách (Công trình hoặc News), chữ có link thành chữ thường, nút CTA hiện dạng tắt, và lần lưu báo thiếu `link-target`.

Menu, cách liên hệ, nút CTA và logo khách hàng được `fillPageSource` (`scripts/site/page-source.mjs`) điền vào khuôn trang; xem thử
của CMS gọi cùng hàm này.

```gherkin
Given menu có 6 mục lớn
When người soạn xóa mục lớn thứ 3
Then trả 400; xóa một mục con của nó thì lưu được và menu, navbar đổi ở lần dựng sau
```

### R8. Soạn chữ

Người soạn có công cụ trình bày chữ như phần mềm dàn trang (owner 2026-11-15), theo đúng thang chữ Espacio đang chạy
(owner 2026-11-22, `detail.css` "Espacio type scale", [trang chi tiết](../site/detail-pages.md#ui)); lưu thành dữ liệu có cấu
trúc, không lưu HTML thô: chuỗi thuần kèm bộ dấu cố định ở [editor R5](cms-editor.md#r5-soạn-chữ). Danh sách theo đúng site hiện tại:

| Nhóm | Tùy chọn |
| --- | --- |
| Kiểu đoạn | Tiêu đề mục (độ đậm 400; 64px, 56px từ 1200px trở xuống, 48px từ 960px, 40px từ 750px), Đoạn (độ đậm 400; 24px, 20.8px từ 960px), Nhãn (600, dòng nhỏ trên tiêu đề), Thẻ tên (500), Tiêu đề CTA (500; 64, 48px), Trích dẫn (cỡ Đoạn), Chữ nhỏ (16px, chú thích, metadata) |
| Trong dòng | đậm, nghiêng, gạch chân (owner 2026-12-28), chỉ số trên (m²), link, xuống dòng chủ ý, giữ cụm từ không tách dòng |
| Khối | danh sách gạch đầu dòng, danh sách số |

Slot quyết định kiểu đoạn nào được dùng, canh lề và màu chữ (ink trên giấy, trắng có bóng D trên ảnh); người soạn
không chọn cỡ chữ, khoảng chữ, khoảng dòng, màu hay font tự do. Hero giữ kiểu `hero-line` theo
[chữ hero](../site/hero-typography.md). Mô tả của card, bài News và công trình là chuỗi nhiều dòng (owner
2026-11-22): đoạn mở 1 tới 3 câu, các dòng bắt đầu bằng "• " hoặc "1. " là danh sách, một dòng kết; không HTML, tiêu đề
hay emoji. Trong dòng nhận đậm, nghiêng, gạch chân; dòng thường thụt được một tab (owner 2026-12-28). Tên bài News và công trình cũng nhận đậm, nghiêng, gạch chân (owner 2026-12-28). `<title>`, meta description, JSON-LD, thẻ ở trang danh sách và tên trong CMS luôn lấy chữ không dấu. Bộ kiểm chữ (chưa nối vào CMS, card [#1921](https://github.com/advertruongthinh-code/TruongThinhWebsite/issues/1921)): không chữ mồ côi, dòng ngắt chủ ý không kết thúc bằng ",",
"." hay ";".

```gherkin
Given slot đoạn mở trang Nhà ở chỉ nhận kiểu Đoạn
When gửi một khối kiểu Tiêu đề CTA vào slot đó
Then trả 400, dữ liệu chữ không đổi
```

### R9. Tìm kiếm ngữ nghĩa

Hướng owner duyệt 2026-11-15 ([hướng tìm kiếm](https://claude.ai/artifact/6zTDE4jQfcjrbP3tax9kXx)); model, công thức
vector và test thuộc [tìm kiếm Advertising](../site/advertising-search.md). Bản đầu CMS giữ ba điều: lưu không bao giờ phụ thuộc
AI; `pnpm search:index` ở mỗi lần dựng là nơi duy nhất tính vector, từ nội dung `published` trong bản chụp, nên thêm,
sửa, xóa card hay media đổi kết quả tìm từ lần dựng sau; bản ghi `draft` không vào chỉ mục public. Tính vector lúc lưu,
tìm bản ghi `draft` trong CMS để sau bản đầu (owner 2026-11-22); trạng thái hỗ trợ nhập bằng AI ở [CMS](cms.md#bối-cảnh-và-phương-án).

Không có trường từ khóa riêng: lớp từ khóa tự dựng từ tên, mô tả, alt (bỏ dấu) cộng bảng từ đồng nghĩa chung lấy từ dữ
liệu Keyword Planner. Keyword Planner không chạy lại khi thêm, sửa, xóa, chỉ chạy lại 6 tháng một lần hoặc khi thêm nhóm
sản phẩm.

```gherkin
Given người soạn lưu một card mới đủ trường
When lần dựng kế tiếp chạy xong
Then card tìm được trên site theo từ khóa và theo vector, lần lưu không gọi Workers AI
```

## Giao diện và dữ liệu

| Loại | Tên | Vai trò |
| --- | --- | --- |
| Data | `src/site/content/*.json` | File chiếu R1 |
| Hàm | validator ở bảng R1 và `src/cms/contract.ts` | R1 tới R5; Worker và build gọi cùng module |

## UI

Admin theo [editor](cms-editor.md); trang public giữ UI của spec từng trang.

## Kiểm tra

| R | Test hoặc command |
| --- | --- |
| R1, R2, R5 | validator dùng chung trên fixture và bản chụp ([test không phụ thuộc nội dung](../shared/content-independent-tests.md)); layout khóa theo số media ở `tests/cms/page-model.test.mjs`, `tests/site/layouts.test.mjs` |
| R2 | `tests/worker/records.test.mjs` (bản đã đăng xóa EN trả 400, nháp thiếu EN giữ `draft` rồi đăng khi đủ, slot `page-copy` trống EN trả 400); `tests/site/slots.test.mjs` (slot trống EN dừng lần dựng); `tests/cms/errors-vi.test.mjs` (chip) |
| R3 | `node --test tests/worker/media.test.mjs` (loại, cỡ, byte đầu, poster, video, `media-file`), `tests/cms/svg.test.mjs` (`isSafeSvg`), `tests/cms/ratios.test.mjs` (crop), `tests/cms/rules.test.mjs` (alt trùng), `tests/worker/cleanup.test.mjs` (file gốc bị xóa 30 ngày sau khi bản ghi media bị xóa hẳn, giữ file còn nơi dùng và bản sao lưu D1) |
| R4 | `tests/cms/card-ref.test.mjs` (card dưới 2 media, media ngoài trang), `tests/cms/advertising-card.test.mjs` |
| R6 | `tests/site/slots.test.mjs` (slot trống hiện chữ mẫu theo khung); `tests/admin/preview-parity.test.mjs` (xem thử bốn trang chuẩn khớp bản dựng) |
| R7 | `tests/site/contact-menu.test.mjs`, `tests/cms/links.test.mjs`; `tests/cms/actions-build.test.mjs` (menu ngắn nhất, đổi tên, đổi thứ tự vẫn qua `pnpm qa:static`) |
| R8 | `tests/cms/inline-marks.test.mjs` (dấu, bộ kiểm chữ) |
| R9 | test thuộc [tìm kiếm Advertising](../site/advertising-search.md); CMS cần: lưu không gọi Workers AI, bản ghi `draft` không vào chỉ mục |

## Gate còn mở

Không còn mục `[CẦN LÀM RÕ]`; thứ tự slice ở [CMS](cms.md#gate-còn-mở).
