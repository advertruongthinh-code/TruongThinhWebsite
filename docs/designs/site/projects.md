---
title: Công trình nhà ở và kinh doanh
status: live
source:
  - scripts/site/block-pages.mjs
  - scripts/site/project-list.mjs
  - src/site/content/projects.json
  - src/site/content/menu.json
tests:
  - tests/site/static-locales.test.mjs
  - tests/site/blocks.test.mjs
  - tests/site/block-pages.test.mjs
  - tests/site/block-pages.e2e.mjs
  - tests/site/project-hero-motion.e2e.mjs
updated: 2027-01-02
---

# Công trình nhà ở và kinh doanh

## Mục đích

Bằng chứng công trình thật cho hai mảng thiết kế thi công không gian nhà ở và không gian kinh doanh: trang mảng (Residential,
Commercial) có dải công trình cùng mảng, trang toàn bộ công trình dạng masonry, và trang chi tiết từng công trình. Module
`projects` trong capability map của CMS. Bố cục theo Espacio (`/en/interior-design`, `/en/kitchens`, `/en/projects`, 47
trang chi tiết trong [khảo sát](https://claude.ai/artifact/RFPAHbDHRa4tXa7pS1AoEy)), chỉnh qua [layout-library](layout-library.md).

## Hành vi

### R1. Dải công trình trên trang Nhà ở và Kinh doanh

Trang Nhà ở và Kinh doanh đang có thêm cuối trang một dải công trình (`project-slider`) và một dòng chữ có mũi tên
(`cta-arrow`) như Espacio `/en/interior-design` và `/en/kitchens` (owner chọn 2026-11-07, xem ảnh chụp trong thread): PC là
hàng ảnh dọc so le cao thấp, tên công trình dưới ảnh; phone là dải trượt ngang. Phần còn lại của hai trang giữ layout hiện tại. Dải tự lấy 5 công trình đầu cùng mảng, theo thứ tự
trong dữ liệu (owner 2026-11-08; 5 thẻ như Espacio, owner 2026-12-19); bấm ảnh mở trang chi tiết (R3). Dòng mũi tên "Xem các công trình nhà ở" (hoặc kinh doanh) dẫn tới trang lọc cùng mảng (R2). Dải và dòng mũi tên đứng ngay trước CTA `.detail-cta#tu-van`, CTA là khối cuối trang (owner 2026-11-22).
Nội dung nằm sẵn trong khối dữ liệu CMS sửa được ([layout-library](layout-library.md)); media thiếu do owner cung cấp, repo không còn tạo media (owner 2026-12-19).

```gherkin
Given dữ liệu có 5 công trình mảng nhà ở
When lần dựng xong
Then ngay trên CTA cuối trang Nhà ở hiện đủ 5 công trình đó trong dải, bấm một ảnh mở trang chi tiết công trình đó
```

### R2. Trang toàn bộ công trình

Dạng masonry như trang Advertising (owner 2026-10-12), hero tiêu đề hai dòng như `/en/projects`. Bộ lọc: Nhà ở, Kinh doanh và
loại con (căn hộ, nhà phố, homestay; shop, F&B, showroom, văn phòng), mỗi lần chọn một mục. Thẻ là [card nhiều media](media-card.md#r1-dữ-liệu-media-của-card)
(owner 2026-11-09): người soạn đặt khung thẻ (`card.width`, `card.height`) rồi chọn ảnh cho thẻ (`card.media`, theo
thứ tự chọn); mọi ảnh khít đúng tỷ lệ khung, không vùng dư (`kindFieldErrors` chặn); không chọn thì thẻ chỉ có ảnh bìa. CMS theo đúng flow này.
Bấm thẻ mở trang chi tiết (R3), không mở viewer ảnh như Advertising. Mỗi bộ lọc có đường dẫn riêng crawl được.
Bản đầu (owner 2026-11-08): `/<locale>/projects/` và trang lọc `/<locale>/projects/nha-o/`, `/kinh-doanh/`. Trang giống trang
Sản phẩm quảng cáo (owner 2026-11-08): dựng trên khung trang đó (`scripts/site/project-list.mjs`; phần lưới, batch skeleton, CTA đuôi lấy nguyên từ HTML trang quảng cáo, chỉ đổi nhãn, thẻ tĩnh, chữ CTA và bỏ khe thanh tìm kiếm `[data-search-dock]`, nên một contract DOM masonry cho hai trang): hero nền trắng, kicker "Công trình tiêu biểu" (EN "Our featured projects") và
khẩu hiệu hai dòng "Những công trình / truyền cảm hứng" (EN "Projects / that inspire"), chỉ chữ nhấn "cảm hứng" ("inspire") đậm nghiêng (owner 2026-11-08), hàng lọc canh giữa, không có dòng "Cuộn xuống" (owner 2026-11-18: trang có lưới masonry bỏ dòng này), masonry giống 1:1 trang quảng cáo
(owner 2026-11-08): chạy chính runtime [masonry Advertising](advertising-masonry.md) (`masonry/runtime.mjs`) với artifact công trình
nhúng trong trang (`buildProjectArtifact`), nên lưới, batch skeleton, kính cung và CTA đuôi, motion thẻ, cuộn, lọc, tải ảnh, ảo hóa
giống hệt; mảng là category, loại là cụm (`clusterIds`), thẻ xếp ngẫu nhiên mỗi lần vào. Khác trang quảng cáo: không detail view,
related, gợi ý, chip sản phẩm (`viewer: false`), trang không nhúng khung detail ẩn; bấm thẻ đi thẳng tới trang chi tiết công trình. Kicker và khẩu hiệu giữ nguyên ở mọi bộ lọc (owner 2026-11-08); khẩu hiệu là `p.hero-title`, h1 là tên bộ lọc có từ khóa (`FILTER_SEO` title, `.sr-only`, owner 2026-11-15), bộ lọc chỉ khác title,
mô tả và URL. Title và mô tả mỗi trang lọc theo bảng từ khóa owner duyệt 2026-11-14 (`FILTER_SEO` trong `scripts/site/project-list.mjs`): mỗi trang một từ khóa đích, mô tả tối đa 155 ký tự gồm loại công trình, đồ gỗ tấm xưởng CNC, từ phụ và khu vực phục vụ. Đoạn giới thiệu 2 câu (ai làm, làm gì, ở đâu, bằng gì) nằm trong `noscript` của lưới như đoạn giới thiệu cụm quảng cáo: có trong HTML ban đầu cho Google và AI search, không đổi giao diện. Thẻ có ảnh bìa ngang từ tỷ lệ vàng (`w/h >= 1.618`) trải hai cột ở lưới từ 3 cột như [masonry R5](advertising-masonry.md#r5-hình-học-masonry) (owner 2026-11-09). Bố cục do máy người xem tự xếp như trang Quảng cáo ([masonry xếp trực tiếp](masonry-live-layout.md)); artifact không mang bố cục.
Thẻ có tên công trình (`titleVi`/`titleEn`, đổi theo ngôn ngữ) nằm trên trái trong media như mọi card masonry (owner
2026-11-10, thay tên dưới media của 2026-11-09): chuột thật hiện tên và lớp tối Pinterest khi hover, cảm ứng không hiện
tên; thẻ cao đúng bằng media, batch skeleton không chừa chỗ tên ([media-card R2](media-card.md#r2-canvas-và-hàng-pill-trong-media),
[R3](media-card.md#r3-đổi-media-trên-card)). Thẻ không zoom. Link thẻ lấy tên từ tên hiển thị qua
`aria-labelledby` (tên hiển thị `aria-hidden` để không đọc lặp). Màu chờ ảnh là màu chủ đạo ảnh bìa (build tính bằng sharp). CTA đuôi
"Không gian tiếp theo dành cho bạn". Không JavaScript thì thẻ tĩnh trong noscript. Dòng mũi tên dưới dải R1 dẫn tới trang lọc cùng mảng; slug công trình không được
trùng slug lọc. Loại con (owner 2026-11-08, cho menu site): `nha-pho`, `can-ho`, `homestay-khach-san` thuộc Nhà ở (slug cũ `homestay-hotel` đổi 2026-11-14, đường dẫn cũ là trang chuyển hướng `noindex` theo `RENAMED_FILTER_SLUGS`);
`quan-cafe`, `nha-hang`, `showroom-cua-hang`, `van-phong` thuộc Kinh doanh (`cafe-nha-hang` tách 2026-11-15, đường dẫn cũ 301 về `quan-cafe`);
bản EN của mọi trang lọc dùng slug chữ Anh (owner 2026-11-29, bảng `GROUP_SLUG_EN`): `nha-o` thành `homes`, `kinh-doanh` `commercial`, `nha-pho` `townhouses`, `can-ho` `apartments`, `homestay-khach-san` `homestays-hotels`, `quan-cafe` `cafes`, `nha-hang` `restaurants`, `showroom-cua-hang` `showrooms-stores`, `van-phong` `offices`; link EN cũ (cả slug cũ đã đổi tên) 301 thẳng tới link mới, slug công trình không được trùng slug lọc ở cả hai ngôn ngữ; mỗi loại một trang lọc `/<locale>/projects/<loại>/`
luôn có để link menu không 404, loại chưa có công trình hiện "đang cập nhật" và `noindex`. Hàng lọc gồm Tất cả rồi các loại, nhãn và thứ tự theo kicker trang Nhà ở và Kinh doanh: Nhà phố, Căn hộ, Homestay, Cafe, Nhà hàng, Showroom, Văn phòng (owner 2026-11-15); trang mảng `nha-o`, `kinh-doanh` vẫn còn nhưng không có chip. Hàng lọc chỉ hiện bộ lọc có công
trình, cộng bộ lọc của trang đang xem. Mảng, loại, nhãn lấy từ `PROJECT_TYPES` của `scripts/site/block-pages.mjs`; khung trang lấy qua `readPageSource` (menu dựng lúc build, không nằm trong HTML nguồn); dấu trang hiện tại trên navbar và menu dời bằng `moveMenuMark`, thiếu hay trùng link thì build vẫn chạy vì menu là nội dung CMS.
Công trình và nhóm sản phẩm quảng cáo tiêu biểu trên menu site là mục con trong `src/site/content/menu.json` (nhóm 03 và 04,
thứ tự hiển thị; CMS sửa được; dạng ở [nội dung CMS R7](../cms/cms-content.md#r7-menu-liên-hệ-và-cta)).
`scripts/ci/content-contract.mjs` báo link trỏ trang không còn.

```gherkin
Given có 40 công trình, 25 nhà ở
When chọn lọc Nhà ở rồi bấm một thẻ
Then còn 25 thẻ và trang chi tiết công trình đó mở ra

Given /en/projects/ trên điện thoại 390px
When lưới dựng xong
Then thẻ cao đúng bằng media, tên tiếng Anh không hiện trên cảm ứng nhưng là tên link của thẻ
```

### R3. Trang chi tiết công trình

Theo mẫu Chi tiết công trình của [layout-library R2](layout-library.md). Hero như trang con `/en/projects/` của Espacio
(owner duyệt 2026-11-14): ảnh phủ kín nền tối, lớp phủ .hero-shade, dòng tên công trình nhỏ chữ hoa (thẻ `h1`, 16px nét 600,
đầu dòng thẳng mép trái dòng tiêu đề đầu, phone canh giữa và vẫn hiện), tiêu đề 1 đến 3 dòng có đúng một chữ nghiêng
(`tagline`, đánh dấu `*chữ*`), nút "Thiết kế không gian của bạn" chữ hoa 16px cách tiêu đề 32px kéo mượt xuống khối Zalo
(`#lien-he`, gạch chân 3px khi rê chuột, phone luôn gạch chân) và "Cuộn xuống". Motion như hero trang tĩnh: ảnh thu từ 1.2,
chữ hiện từng từ, dòng tên trượt vào từ trái lúc 1.2s, nút hiện dần lúc 1.8s; giảm chuyển động thì hiện ngay.
Ảnh hero có `phoneMove` kiểu `pan` thì trên điện thoại ảnh lia một trục trong 6.6s thay cho thu nhỏ, như ảnh hero của trang chuẩn (owner 2026-12-28). Sau hero là
mô tả công trình (ngay dưới ảnh lớn, trước tiêu đề đầu tiên; owner 2027-01-02), tiêu đề kể chuyện, đoạn giới thiệu,
carousel, ô thông số (`facts-grid` 4 ô: Khu vực, Diện tích, Hạng mục, Vật liệu chính), các khối
ảnh và chữ theo bảng R4, đoạn kể về xưởng và câu kết, khối liên hệ Zalo và đặt lịch khảo sát, dải công trình khác (tiêu đề nghiêng canh giữa "Công trình khác", EN "Other projects"; trên PC có chuột từ 1024px dùng chung bố cục dải công trình toàn site theo Espacio, [trang chủ R8](page-home.md#r8-dải-công-trình), owner 2026-12-15) và dòng "Xem toàn bộ công trình" tới `/<locale>/projects/`. Dải là khối `project-slider` không ghi `projectIds`: build tự lấy 5 công trình khác đầu tiên cùng mảng theo thứ tự trong dữ liệu (owner 2026-12-19), nên công trình mới đứng đầu dữ liệu tự vào dải. Tên chủ nhà
hay doanh nghiệp chỉ hiện khi owner xác nhận khách đồng ý. Dữ liệu cấu trúc `Article` và `BreadcrumbList` (Trường Thịnh, Công trình, tên công trình; SEO audit 2026-11-15). Trang lọc có `CollectionPage` + `ItemList` các công trình và ảnh share là ảnh bìa công trình đầu. JSON-LD mỗi trang có hai bản, VI và EN (owner 2026-11-29, plan song ngữ QĐ4): trang EN chỉ giữ bản EN với tên, mô tả, breadcrumb và URL `/en/...` bằng tiếng Anh; trang VI chỉ giữ bản VI.
Mỗi công trình là một mục trong `src/site/content/projects.json` (`id`, `layout`, `sector`, `type`, `slugVi`, `slugEn`, tên, `seoTitle`, mô tả, ảnh bìa, `card`,
chuỗi khối); `seoTitle` (vi và en, tùy chọn) là title tìm kiếm: từ khóa loại đứng đầu cộng nét riêng, ví dụ "Thiết kế nội thất nhà phố Indochine hiện đại"; `h1` giữ tên hiển thị, thiếu `seoTitle` thì title lấy tên (owner duyệt bảng từ khóa 2026-11-14); `scripts/site/block-pages.mjs` dựng trang từ khung trang cùng mảng (header, menu, footer), namespace `project`; navbar và menu đánh dấu (`aria-current`) mục Công trình, không phải mảng của khung (owner 2026-11-11); như detail sản phẩm quảng cáo, gạch chân ẩn trừ khi hover, focus (body `is-project-detail` dùng chung luật `is-detail` trong `detail.css`, owner 2026-11-13),
route `/projects/<slugVi>/` và `/en/projects/<slugEn>/` cùng một file nguồn. Chữ kể chuyện như giới thiệu công trình, không đọc như AI; công
trình mẫu được ghi khu vực và diện tích ước lượng, không ghi tên khách, không ghi nhãn "công trình mẫu" (owner 2026-11-14, thay
luật 2026-11-07); thay bằng công trình thật trước khi lên domain.
Cỡ chữ và khối đo theo trang con `/en/projects/` của Espacio ở 1440 và 390 (2026-11-11, owner "phải giống"): tiêu đề mục 64px
(40px phone) dòng 1.4, chữ thường nét 500 như mọi chữ hiện trên site (Espacio silka 400 tương đương Plus Jakarta 500), ô thông số tràn mép có vạch dọc (phone một cột canh giữa, vạch ngang), cặp ảnh tràn
mép hai nửa bằng nhau cách 35px, thẻ dải công trình trên phone 200 × 300px so le 120px, dòng "Xem toàn bộ công trình" 16px với mũi tên
200px (150px phone); số đo chi tiết ở [Blocks](../../../design-system/components/Blocks/README.md). Motion thân bài như Espacio:
tiêu đề mục hiện từng dòng, ô thông số nhô lên 60px lần lượt cách 0.15s, dải công trình trượt vào từ phải 60px và trôi ngang
theo cuộn ([Motion](../../../design-system/motion.md)).

```gherkin
Given công trình chưa có xác nhận khách đồng ý nêu tên
When xuất bản
Then trang chỉ ghi loại công trình và khu vực, không có tên khách

Given mảng nhà ở có 9 công trình
When mở trang chi tiết một công trình nhà ở
Then trên khối CTA cuối trang có dải 5 công trình nhà ở khác và dòng "Xem toàn bộ công trình"
```

### R4. Ảnh và video công trình

Ảnh, video theo [card nhiều media](media-card.md) và [tải ảnh](media-delivery.md). Không bắt buộc ảnh chụp thô: ảnh công trình có thể chụp thực tế rồi nhờ AI
hiệu chỉnh, hoặc do AI tạo; mọi ảnh qua gate chấm ảnh và người duyệt (owner 2026-10-12). Nguồn ảnh ghi một trong ba: chụp,
chụp và AI hiệu chỉnh, AI tạo; dấu nguồn chỉ hiện trong admin. Thẻ và trang công trình có nhiều media theo
[card nhiều media](media-card.md) (mọi media cùng tỷ lệ cover, alt VI/EN riêng, không trùng) và SEO như
[SEO media](media-seo.md): HTML đọc được khi không chạy JavaScript, JSON-LD, ảnh vào image sitemap.

Số ảnh và bố cục (owner 2026-11-08): bảng dưới là cơ sở để tạo ảnh và chọn layout cho trang công trình, CMS khóa
layout theo số ảnh ([nội dung CMS R5](../cms/cms-content.md#r5-layout-khóa-theo-số-media)). Rút từ 47 trang con `/en/projects/` của Espacio (số ảnh ít nhất 4, trung vị 9). Ảnh đầu
luôn là hero ngang 3:2; mỗi khối ảnh đứng sau một đoạn văn, không hai khối ảnh liền nhau; mọi chuỗi kết thúc bằng
`cta-arrow`, `contact-quick`. Công trình mẫu dùng 6 ảnh; hai nhà phố Indochine,
Japandi dùng 12 ảnh, nhiều cận đồ gỗ tấm (owner 2026-11-09). Ảnh chưa duyệt dùng ảnh giữ chỗ `placeholder-ngang`,
`placeholder-doc` (owner 2026-11-09: dựng trang trước, thay ảnh khi owner Lấy).

Mỗi dòng là một layout khóa của CMS (owner duyệt cùng plan CMS). Mọi chuỗi mở bằng `hero-project` [1], `section-title`,
`paragraph`; bảng ghi phần giữa, gồm hai đoạn cuối (đoạn xưởng, câu kết). Số trong ngoặc vuông là số media khối nhận;
khối nhận 0 media thì bỏ cùng đoạn văn ngay trước nó.

| `layout` | Số media | Phần giữa của chuỗi ([layout-library](layout-library.md)) | Media dư vào |
| --- | --- | --- | --- |
| `project-4-5` | 4-5 | `facts-grid`, `paragraph`, `media-single` rộng [1], `paragraph`, `media-single` 2/3 trái [0-1], `paragraph`, `media-pair` bằng nhau [2], `paragraph`, `paragraph` | theo chuỗi |
| `project-6-7-a` | 6-7 | `media-carousel` [3-4], `facts-grid`, `media-text` [1], `paragraph`, `media-single` rộng [1], `paragraph`, `paragraph` | theo chuỗi |
| `project-6-7-b` | 6-7 | `facts-grid`, `media-text` [1], `paragraph`, `media-single` 2/3 trái [1], `paragraph`, `media-carousel` [3-4], `paragraph` | theo chuỗi |
| `project-8-9` | 8-9 | như `project-6-7-a`, thêm `paragraph`, `media-pair` bằng nhau [2] trước hai đoạn cuối | theo chuỗi |
| `project-10-12` | 10-12 | như `project-8-9` nhưng `media-carousel` [4-5], thêm `paragraph`, `media-single` 2/3 trái [1], `paragraph`, `media-single` rộng [0-1] trước hai đoạn cuối | `media-single` cuối, rồi carousel |
| `project-13` | 13-23 | `media-carousel` [5], `facts-grid`, `paragraph`, `media-pair` bằng nhau [2], `paragraph`, `media-pair` trái lớn [2], `paragraph`, `media-carousel` [2-12], `paragraph`, `media-single` rộng [1], `paragraph`, `paragraph` | carousel cuối |

Sáu trang có trước CMS mà chuỗi khác bảng (`can-ho-go-soi`, `nha-gieng-troi`, `van-phong-lam-viec-chung`, `tiem-banh-ngot`,
`homestay-nha-go-ven-song`, `nha-pho-japandi-san-truoc`) giữ chuỗi riêng dạng `legacy`.

18 trang mẫu (owner chọn "Dàn lại thân bài + motion" 2026-11-14) xếp theo bảng trên, thêm `media-text` (ảnh dọc cạnh đoạn văn
như Espacio `-layout-parrafo -layout-right`). Trang 6 ảnh xen kẽ theo thứ tự chữ cái: trang chẵn `media-carousel`, `facts-grid`,
`media-text`, `paragraph`, `media-single` rộng; trang lẻ `facts-grid`, `media-text`, `paragraph`, `media-single` 2/3 trái,
`media-carousel` cuối. Hai nhà phố thêm `media-pair` và hai `media-single`; Japandi dùng 10 ảnh thật (owner duyệt), ảnh tủ giày dọc thành `media-text`, chữ khớp ảnh (tường vuông, chỉ đồ gỗ bo). Homestay nhà gỗ ven sông dùng 8 ảnh thật 16:9 bộ E (owner 2026-11-15, chưa phóng to): hero cắt giữa thành 3:2, card dùng 16:9 nguyên khung, thêm một cặp `paragraph`, `media-pair` (bàn ăn, bếp) so với hàng 6-7. Tiệm bánh ngọt dùng 7 ảnh thật (owner duyệt bộ v11 2026-11-15, 3 ngang 4 dọc): hero ngang, `media-carousel` 3 ảnh dọc, `media-text` ảnh dọc, hai cặp `paragraph`, `media-single` (rộng, 2/3 trái); card và cover dùng ảnh dọc. Bốn trang
có ảnh riêng giữ chuỗi riêng theo ảnh. Mọi trang kết thúc bằng đoạn xưởng, câu kết, `project-slider`, `cta-arrow`, `contact-quick`: khối CTA Zalo luôn cuối, ngay trên footer (owner 2026-11-22), là [khu cuối trang](site-shell.md#r14-khu-cuối-trang) (owner 2026-12-25), `content-contract` chặn dữ liệu sai thứ tự.

```gherkin
Given bản nháp công trình mới có ảnh AI tạo chưa qua gate
When owner bấm xuất bản
Then bị chặn và thấy ảnh nào còn thiếu điểm chấm
```

### R5. Liên kết qua lại

Trang công trình không có khối News (owner 2026-11-11, News chỉ ở trang chủ, [news R4](news.md#r4-news-trên-các-trang-khác)); bài
News nhắc tới công trình thì link tới trang công trình. Đường dẫn `/projects/<slug>/`, `/en/projects/<slug>/`; đổi slug sau
khi đăng có redirect 301.

```gherkin
Given bài News nói về thiết kế quán cà phê nhắc tới công trình Quán cà phê sân vườn
When mở bài
Then tên công trình trong bài là link tới trang công trình đó
```

## Giao diện và dữ liệu

| Loại | Tên | Vai trò |
| --- | --- | --- |
| Data | công trình: mảng, loại, địa điểm, diện tích, năm, hạng mục, thứ tự, đồng ý nêu tên, khối, SEO | R1 đến R5 |
| Route | `/<locale>/projects/`, bộ lọc (slug theo locale), `/<locale>/projects/<slug>/` | R2, R3, R5 |
| Khối | `hero-project`, `project-slider`, `project-masonry`, `facts-grid`, `contact-quick`, `cta-arrow` | [layout-library](layout-library.md) |

## UI

Trang toàn bộ công trình dùng [Masonry](../../../design-system/components/Masonry/README.md) và [MediaCard](../../../design-system/components/MediaCard/README.md); trang chi tiết và dải công trình dùng [Khối công trình và News](../../../design-system/components/Blocks/README.md). Thiết kế mới qua Design System và Impeccable, owner duyệt trước khi code.

## Kiểm tra

| R | Test hoặc command |
| --- | --- |
| R1, R2, R3 | `tests/site/block-pages.test.mjs`, `tests/site/blocks.test.mjs`, `tests/site/block-pages.e2e.mjs` (suite `block-pages`; R2: tên thẻ là tên link; soft: tên nằm trong media, chuột thật hover hiện tên và lớp tối Pinterest, cảm ứng không hiện, thẻ cao bằng media, skeleton không chừa chỗ tên, không zoom); R3 hero và motion thân bài: `tests/site/project-hero-motion.e2e.mjs` (hành vi: h1, kicker và CTA hiện, CTA đưa khối Zalo vào màn; soft: cỡ chữ, hình học, mẫu zoom và fade, motion thân bài); gallery ít ảnh vẫn kín hàng ([chi tiết R7](detail-pages.md#r7-gallery-ngang)): chưa có test |
| R4, R5 | `tests/site/layouts.test.mjs`, `tests/site/static-locales.test.mjs` (một phần) |

## Gate còn mở

- Slug loại con chốt theo Keyword Planner; đổi slug thì thêm redirect.
