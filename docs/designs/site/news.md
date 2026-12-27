---
title: News
status: live
source:
  - src/site/content/news.json
  - src/site/home-news.mjs
  - scripts/site/home-news.mjs
tests:
  - tests/site/blocks.test.mjs
  - tests/site/block-pages.test.mjs
  - tests/site/block-pages.e2e.mjs
  - tests/site/news-head-motion.e2e.mjs
  - tests/site/home-news-layout.e2e.mjs
  - tests/site/home-news-rotation.e2e.mjs
  - tests/site/home-news.test.mjs
  - tests/site/static-locales.test.mjs
updated: 2026-12-25
---

# News

## Mục đích

Mục bài viết tư vấn và bình luận xu hướng về không gian nhà ở, không gian kinh doanh, thiết kế và sản phẩm quảng cáo; là kênh
SEO chính kéo khách từ Google, Cốc Cốc, Bing và trợ lý AI về site và Zalo. Module `news` trong capability map của CMS.
Bố cục theo trang News của Espacio trong [khảo sát](https://claude.ai/artifact/RFPAHbDHRa4tXa7pS1AoEy), chỉnh qua
[layout-library](layout-library.md); soạn qua [CMS editor](../cms/cms-editor.md); xuất bản theo [CMS](../cms/cms.md).

## Hành vi

### R1. Bốn nhóm

Mỗi bài thuộc đúng một nhóm: Không gian nhà ở, Không gian kinh doanh, Xu hướng thiết kế, Sản phẩm quảng cáo (owner duyệt
2026-10-12). Tên hiển thị và slug nhóm chốt theo số liệu Keyword Planner; tới lúc đó dùng tên tạm trên.
Slug nhóm bản VI là `nha-o`, `kinh-doanh`, `quang-cao`, `xu-huong`; bản EN dùng chữ Anh `homes`, `commercial`, `advertising`, `trends` (owner 2026-11-29, bảng `GROUP_SLUG_EN` trong `scripts/site/lib-pure.mjs`). Link EN cũ `/en/news/<slug nhóm VI>/` chuyển 301 sang link mới.

```gherkin
Given một bài chưa chọn nhóm
When xuất bản
Then báo lỗi Chặn "Chưa chọn nhóm."
```

### R2. Trang danh sách News

Dữ liệu: mỗi bài một mục trong `src/site/content/news.json` (`id`, `layout`, `group` là một trong `nha-o`, `kinh-doanh`, `xu-huong`,
`quang-cao`, `published` dạng YYYY-MM-DD, `homeNews`, slug VI, EN, tên, mô tả, ảnh bìa, chuỗi khối). `scripts/site/block-pages.mjs` dựng bài
và danh sách từ khung trang Giới thiệu, namespace `news`; trang nhóm `/<locale>/news/<group>/` chỉ có khi nhóm có bài. Bản 1
bắt buộc đủ VI và EN; bài một ngôn ngữ (R5) làm khi có CMS. Mục "Tin tức" nằm trong nhóm Về chúng tôi của hamburger menu.

News là kênh bài tư vấn và xu hướng viết để lên Google, người đọc thấy rõ bài trước sau (owner 2026-11-09). Bố cục theo
Espacio `/en/news`: thẻ lớn bài mới nhất dính ở cột trái cách header 40px, cả khi cuộn mượt (sticky của Locomotive) lẫn cuộn
native (CSS sticky), nhả ra ở đáy lưới; ảnh thẻ lớn co chiều cao (cắt cover) để thẻ vừa màn hình laptop thấp; cột phải lưới 2x2
rồi các thẻ hàng ngang; phone, tablet một cột; phone mọi thẻ sau thẻ lớn là hàng ngang (ảnh 1/3, cao theo chữ, cách chữ 35px), các thẻ cách nhau 15px. Mỗi thẻ chỉ một ảnh bìa 3:2 và tiêu đề, không nhóm, không ngày (owner 2026-11-11: chỉ tiêu đề, không kicker);
ảnh thẻ lớn tải ngay (LCP), thẻ khác lazy. Rê chuột hoặc focus bàn phím thì gạch chân chạy theo bề rộng chữ tiêu đề, kể cả nhiều
dòng, như navbar; ảnh phóng 1.1 trong 0.3s (audit Espacio 2026-11-11). Bài mới nhất trước, mỗi trang 12 bài, có trang 2, 3… với đường dẫn riêng crawl được.
Hàng lọc là "Tất cả" và các nhóm có bài (Nhà ở, Kinh doanh, Quảng cáo, Xu hướng; owner 2026-11-15, bỏ lọc theo năm):
đường dẫn năm cũ `/<locale>/news/<năm>/` chuyển hướng 301 về `/<locale>/news/`. Trang nhóm có title dạng tư vấn
(`NEWS_GROUPS.title`, ví dụ "Kinh nghiệm làm biển hiệu, màn hình LED") để không giành từ khóa với trang Nhà ở, Kinh doanh,
Sản phẩm quảng cáo; nhóm dưới 5 bài là `noindex, follow` (trang mỏng). Trang danh sách có JSON-LD `CollectionPage` và
`BreadcrumbList`, ảnh share là ảnh bìa bài đầu. JSON-LD mỗi trang có hai bản, VI và EN (owner 2026-11-29, plan song ngữ QĐ4): trang EN chỉ giữ bản EN với tên, mô tả, breadcrumb và URL `/en/...` bằng tiếng Anh; trang VI chỉ giữ bản VI. Id và slug bài không được là `page`, slug nhóm hay số năm. Bài chỉ có một ngôn ngữ chỉ hiện ở danh sách của ngôn ngữ đó.
Đầu trang danh sách theo Espacio `/en/news` (owner 2026-11-11, đo lại 2026-11-14): nền trắng, dòng nhỏ "Tư vấn và xu hướng"
(EN "Advice and trends", owner 2026-11-14) 16px chữ hoa đậm ngay trên `h1`, `h1` chữ hoa căn giữa lấp đầy cột (tối đa 900px,
112px), hàng lọc cách chân `h1` 119px (phone 39px), chữ đậm mờ 30%, mục đang chọn và mục rê chuột đậm đủ, gạch chân 3px; phone
hàng lọc một dòng canh trái, vuốt ngang; header dạng ink. Lúc mở trang, khối dòng nhỏ và `h1` thu từ 1.1 về 1 trong 2.5s, hai dòng
hiện dần từng từ sau 0.6s. Đầu trang bài theo bài Espacio (owner 2026-11-11 "các trang con của news cũng phải giống"): nền
trắng, dòng "Tin tức / nhóm" căn giữa chữ hoa đậm, tiêu đề 64px (40px phone) nét thường canh trái, chữ cách mép trang 70px (phone
30px), ngày căn giữa bên dưới. Lúc mở bài, dòng nhóm trồi lên ngay, tiêu đề trồi lên từng dòng sau 0.3s, ngày hiện dần từng từ
sau 0.9s. Espacio có nút "Scroll Down" trong HTML hai trang này nhưng ẩn (`display: none`, đo 2026-11-14), nên trang mình không
thêm. Giảm chuyển động thì hiện ngay trạng thái cuối.

```gherkin
Given có 30 bài tiếng Việt
When mở trang News tiếng Việt
Then thấy 12 bài mới nhất, bài đầu là thẻ lớn, có link tới trang 2 trong HTML
And hàng lọc chỉ có "Tất cả" và các nhóm có bài, nhóm dưới 5 bài có noindex
```

### R3. Trang bài

Theo mẫu Bài News của [layout-library R2](layout-library.md): tiêu đề, khối nội dung theo chuỗi người soạn ghép, cuối bài là
khối "Tin khác" (`news-cards`, tiêu đề căn giữa rồi 3 bài dạng dải trang chủ R4, build tự lấy khi khối không ghi `newsIds`: bài cùng nhóm trước, rồi bài liên quan nhất trước, không lấy chính bài đó; nhóm chưa đủ thì lấy bài liên quan nhất nhóm khác cho đủ 3) và dòng "Xem tất cả bài viết" (`cta-arrow`), rồi lời mời Zalo hoặc đặt lịch khảo sát.
Mức liên quan (owner 2026-11-22, chuẩn cho CMS và SEO): độ giống chữ tiếng Việt giữa hai bài (TF-IDF cosine trên tiêu đề tính 3 lần, mô tả,
đoạn văn, trích dẫn; từ đơn và cặp từ liền nhau), bằng nhau thì bài mới hơn rồi theo `id`; trang EN dùng cùng thứ tự. Người soạn ghim tay
bằng `newsIds` (id có thật, không trỏ chính bài). Ba bài là link tĩnh trong HTML. Đăng hoặc sửa một bài có thể đổi "Tin khác" của bài
khác, nên CMS đăng bài phải build lại mọi trang bài; việc đó không đổi `dateModified` của bài khác. CMS lọc bài nháp và bài hẹn giờ
đăng trước khi build, để chúng không hiện ở đây.
Bài có ngày đăng và ngày cập nhật hiển thị khớp dữ liệu cấu trúc, tác giả là người duyệt. Dữ liệu cấu trúc `BlogPosting`,
`BreadcrumbList`, `VideoObject` khi có video, theo [SEO](seo.md); ảnh, video trong bài theo [tải ảnh](media-delivery.md).
Ảnh bài là ảnh riêng của bài đó, không dùng lại ảnh trang khác hay bài khác ([bộ kiểm nội dung](../shared/content-independent-tests.md#r2-bộ-kiểm-nội-dung) mục 7); mỗi ảnh là một cảnh riêng minh họa đúng đoạn văn cạnh nó, không cần cùng một không gian (owner 2026-11-13). Mẫu ảnh mỗi bài: ảnh rộng đầu bài (cũng là bìa 3:2), cặp ảnh dọc 2:3, ảnh dọc 2:3 lệch phải.

Số ảnh và bố cục (owner 2026-11-15, CMS khóa theo bảng): rút từ 26 bài `/en/news/` của Espacio tải ngày 2026-11-15 (ảnh
thân bài, không tính ảnh banner dẫn link; ít nhất 2, trung vị 10). Mỗi khối ảnh đứng sau một đoạn văn; mọi chuỗi kết thúc
bằng `contact-quick`, `news-cards`, `cta-arrow`.

Mỗi dòng là một layout khóa của CMS ([nội dung CMS R5](../cms/cms-content.md#r5-layout-khóa-theo-số-media), owner duyệt cùng plan
CMS). Số trong ngoặc vuông là số media khối nhận; khối nhận 0 media thì bỏ cùng đoạn văn ngay trước nó; `quote` có
hay không đều được. Media dư chia theo cột cuối.

| `layout` | Số media | Bài Espacio | Chuỗi khối ([layout-library](layout-library.md)) | Media dư vào |
| --- | --- | --- | --- | --- |
| `news-2-5` | 2-5 | 7 | `paragraph`, `media-single` rộng [1], `paragraph`, `media-pair` bằng nhau [0 hoặc 2], `paragraph`, `media-single` 2/3 phải [0-1], `paragraph`, `media-single` 2/3 trái [0-1] | theo chuỗi |
| `news-6-11` | 6-11 | 10 | `paragraph`, `media-single` rộng [1], `paragraph`, `media-pair` bằng nhau [2], `quote`, `paragraph`, `media-single` 2/3 phải [1], `paragraph`, `media-carousel` [2-5], `paragraph`, `media-pair` trái lớn [0 hoặc 2] | cặp cuối, rồi carousel |
| `news-12-16` | 12-16 | 7 | như `news-6-11` nhưng `media-carousel` [5-8], `media-pair` trái lớn [2], thêm `paragraph`, `media-pair` phải lớn [0 hoặc 2] | cặp cuối, rồi carousel |
| `news-17` | 17-30 | 2 | `paragraph`, `media-single` rộng [1], `paragraph`, `media-pair` bằng nhau [2], `quote`, `paragraph`, `media-carousel` [8-10], `paragraph`, `media-pair` trái lớn [2], `paragraph`, `media-single` 2/3 phải [1], `paragraph`, `media-pair` phải lớn [0 hoặc 2], `paragraph`, `media-carousel` [2-12] | cặp cuối, carousel đầu, carousel cuối |

Bài có trước CMS mà chuỗi khác bảng (`nha-pho-giu-mat`) giữ chuỗi riêng dạng `legacy`.

```gherkin
Given một bài thuộc nhóm Sản phẩm quảng cáo
When mở bài
Then cuối bài có 3 bài khác, cùng nhóm trước, bài có nội dung gần nhất trước bài mới hơn, và link tới trang News
```

### R4. News trên các trang khác

Khối News chỉ có ở trang chủ (owner 2026-11-11), theo trang chủ espaciohomedesign.com/en: ngay dưới hero, luôn hiện 3 bài
thành 3 cột (tablet 2 cột rồi 1, phone 3 bài xếp dọc), mỗi bài ảnh bìa nhỏ bên trái, bên phải là nhóm chữ hoa (gạch chân khi rê chuột), tiêu đề luôn hiện, chữ "Đọc tiếp" chỉ hiện khi rê
chuột hoặc focus, ảnh phóng 1.2 trong 0.6s; nhóm chữ hoa nét 600, cột ảnh : chữ = 1 : 1.5 (tới 960px là 1 : 2), ảnh bìa luôn vuông (owner 2026-12-13, thay bản cao bằng khối chữ); ảnh bìa có `focal` {x, y} phần trăm thì build ghi `object-position` để mọi tỷ lệ khung cắt quanh chủ thể, `object-fit: cover` nên không có dải trống (điểm giữ của [layout-library](layout-library.md)), khối cách hero và khối dưới theo khoảng cách chung trang chủ ([trang chủ R1](page-home.md#r1-section-và-nội-dung)); lề và cột như Espacio ở mọi cỡ: khung tối đa 1500px canh giữa, gap 70px (50px từ 1200px, 30px từ 750px),
chỉ hai bố cục: 1 hàng 3 cột, hoặc 1 cột 3 hàng từ 1200px (owner 2026-12-13; 3 cột hẹp hơn làm nhãn nhóm và tiêu đề EN tràn cột); riêng màn ngang điện thoại (cao tới 640px) trình bày như PC, 1 hàng 3 cột với chữ thu nhỏ (nhóm 12px, tiêu đề 14px) để vừa ô hẹp (owner 2026-12-14); tiêu đề cách nhóm 8px ở mọi cỡ màn (owner 2026-12-14); nhãn nhóm (`data-no-tie`) được xuống dòng thay vì tràn cột; cả bài là một link (`newsTeaser` trong `scripts/site/blocks.mjs`, `renderHomeNews` trong `scripts/site/block-pages.mjs`, chỗ đặt `<!-- home-news -->` trong
`src/site/index.html`). Trang Nhà ở, Kinh doanh, Advertising và trang chi tiết công trình không có khối News. Cuối bài News vẫn
có khối 3 bài (R3, không xào). News chỉ có trong hamburger menu, không trên navbar, không ở footer (owner duyệt 2026-10-12).

Bài trên trang chủ lấy từ **set trang chủ** (owner 2026-11-29): các bài có `homeNews: true` (ô "Hiện ở trang chủ" khi đăng bài; bài không tick không vào), từ 3 tới 9 bài, dùng chung VI và EN, mọi bài trong set có EN vì mọi bài đăng đều có EN ([nội dung CMS R2](../cms/cms-content.md#r2-hai-ngôn-ngữ)); `validateHomeNews` trong `scripts/site/home-news.mjs` kiểm số bài, sai thì dừng build. Không ai sắp được thứ tự. Build ghi mọi bài trong set thành link, chia lần lượt vào 3 ô theo thứ tự mới nhất trước (bài thứ i vào ô i chia 3 dư); bài đầu mỗi ô hiện, bài còn lại là bài chờ (`data-idle`, `inert`): ẩn nhưng giữ chỗ, xếp chồng cùng một vùng lưới với bài đang hiện, ảnh bìa chưa tải. Lưới đặt mọi hàng `1fr`, nên mọi ô cao bằng bài cao nhất của set ở bề rộng đang xem ngay từ khung hình đầu, có JS hay không (owner 2026-12-01: trang không nhảy trên phone).

Trong CMS, ô "Hiện ở trang chủ" nằm ở tab Thông tin của bài News. Bài thứ 10 không bật được, và set còn 3 bài thì không tắt ô hay đưa bài vào thùng rác được, nên bản dựng không bao giờ dừng vì số bài.

`src/site/home-news.mjs` (gọi từ `motion.js` khi trang có khối, gỡ khi rời trang): mỗi lần trang chủ mount xào set thành deck, 3 bài đầu vào 3 ô (dời bài giữa các ô không đổi chiều cao). Set hơn 3 bài và không giảm chuyển động thì mỗi ô giữ bài 8 giây rồi đổi sang bài kế trong deck đang rảnh (không hiện, không đang đổi ở ô khác); hết deck quay lại đầu deck, nên mọi bài hiện trước khi một bài lặp lại. Nhịp, sóng `0.4s` giữa các ô và đẩy ngang `0.9s` dùng chung lõi với nút Suggestion (`masonry/push-rotator.mjs`). Một lượt đổi là motion B (owner 2026-12-01): chỉ ảnh bìa đẩy lên trong khung ảnh, cùng chiều chữ nhô lên (owner 2026-12-13: ảnh mới vào từ mép dưới, ảnh cũ lùi lên 35% và mờ còn 0.4, `0.9s cubic-bezier(0.76, 0, 0.24, 1)`); chữ cũ mờ đi và nhích lên 20px trong `0.3s --ease`; ảnh đẩy xong thì nhóm chữ hoa rồi tiêu đề (trễ thêm `0.1s`) nhô lên `y 60px → 0` và hiện dần trong `0.6s --ease`, cả lượt `1.6s`; "Đọc tiếp" không có motion vì chỉ hiện khi rê chuột hoặc focus; rê chuột hay focus giữa lượt thì lượt của ô đó về trạng thái cuối ngay, nên "Đọc tiếp" luôn đi cùng chữ của bài đang hiện. Dừng cả khối hay tắt giữa lượt thì lượt về trạng thái cuối ngay: ô hiện trọn bài mới, ảnh và chữ của cùng một bài; chạy tiếp thì không phần nào đã xong chạy lại. Set 4 hoặc 5 bài thì ô chờ bài rảnh nên sóng giãn tới khoảng 1 giây. Ảnh bài mới giải mã xong mới đẩy; khối dừng trong lúc giải mã thì bỏ lượt đó, ô giữ bài. Ảnh bìa của bài chờ chưa tải và không chạy vệt sáng chờ ảnh. Chuột, focus bàn phím hoặc ngón tay trên một bài chỉ dừng ô đó (đổi dở thì đổi cho xong); khối ngoài viewport, tab ẩn, dialog hoặc menu mở, nút dừng hero (`motion-paused`) dừng cả khối. Không nút, không chấm: nút dừng hero là nút dừng chung của khối (owner 2026-12-01, giữ sau khi đối chiếu WCAG 2.2.2). Set đúng 3 bài hoặc giảm chuyển động: chỉ xào lúc mount.

```gherkin
Given set trang chủ có 8 bài và trang chủ đang mở
When chờ 8 giây
Then ô 1 đổi sang bài kế của deck, ô 2 trễ 0.4s, ô 3 trễ 0.8s, không bài nào ở hai ô cùng lúc, khối không đổi chiều cao

Given trang chủ mở trên điện thoại 320px
When script xoay bài chưa chạy, rồi chạy xong
Then khối News và khung ảnh bìa giữ nguyên cỡ

Given một ô đến lượt đổi bài
When lượt đổi chạy
Then ảnh bìa đẩy từ dưới lên trong khung, chữ không trượt ngang, tiêu đề mới chỉ hiện sau khi ảnh đẩy xong

Given chuột đang trên bài ở ô 2
When qua 8 giây
Then ô 2 giữ bài, ô 1 và ô 3 vẫn đổi

Given owner tick "Hiện ở trang chủ" khi đăng một bài và set đang dưới 9 bài
When lần dựng xong
Then bài đó có trong set trang chủ
```

### R5. Đường dẫn và đổi ngôn ngữ

Đường dẫn dạng `/news/<slug>/` và `/en/news/<slug>/` theo kiểu site hiện tại; đoạn nhóm trong link danh sách là slug VI ở bản VI và slug Anh ở bản EN (R1), nút đổi ngôn ngữ và hreflang trỏ đúng cặp đó. Bài hai ngôn ngữ có hreflang hai chiều;
bài một ngôn ngữ không có, và nút đổi ngôn ngữ dẫn về trang News của ngôn ngữ kia. Đổi slug sau khi đăng thì tạo redirect 301
từ slug cũ. `[CẦN LÀM RÕ: chữ "news" trong đường dẫn giữ tiếng Anh cho cả hai ngôn ngữ hay đổi theo từ khóa, chốt cùng
Keyword Planner]`

```gherkin
Given bài đã đăng đổi slug từ "chi-phi-quan-ca-phe" sang "chi-phi-thi-cong-quan-ca-phe"
When mở đường dẫn cũ
Then chuyển 301 sang đường dẫn mới
```

### R6. Lời mời cuối trang

Trang danh sách, trang nhóm và trang bài kết bằng lời mời "Có mặt bằng? / Mời chúng tôi đến xem" cùng nút Zalo của trang chủ, dạng [mặt bằng](site-shell.md#r14-khu-cuối-trang), sau `main`, ngay trên footer
(owner 2026-12-25); là [khu cuối trang](site-shell.md#r14-khu-cuối-trang). Build lấy nguyên khối `.site-invitation` của `src/site/index.html` (`readFrameSource` trong
`scripts/site/sync-site-menu.mjs`, cả bản xem trước của CMS), không có bản chữ thứ hai. Khối `contact-quick` theo chủ đề của bài vẫn ở chỗ cũ trong bài.

```gherkin
Given site đã build
When mở /news/, một trang nhóm hoặc một bài, VI hoặc EN
Then sau main có đúng một lời mời, chữ và link trùng lời mời của trang chủ cùng ngôn ngữ
```

## Giao diện và dữ liệu

| Loại | Tên | Vai trò |
| --- | --- | --- |
| Data | bài News: nhóm, slug, ngôn ngữ, khối, SEO, ngày đăng, ngày sửa, tác giả | R1 đến R5 |
| Route | `/<locale>/news/`, `/<locale>/news/page/<n>/`, `/<locale>/news/<nhóm theo locale>/`, `/<locale>/news/<nhóm theo locale>/page/<n>/`, `/<locale>/news/<slug>/` | R2, R3, R5 |
| Khối | `news-list`, `news-cards`, `cta-arrow` | [layout-library](layout-library.md) |

## UI

Danh sách và thẻ bài: [Danh sách News](../../../design-system/components/NewsList/README.md); thân bài: [Khối công trình và News](../../../design-system/components/Blocks/README.md). Thiết kế mới qua Design System và Impeccable, owner duyệt trước khi code.

## Kiểm tra

| R | Test hoặc command |
| --- | --- |
| R2, R3 | `node --test tests/site/block-pages.test.mjs tests/site/blocks.test.mjs` (R3: tự lấy 3 bài); `node scripts/ci/suites.mjs block-pages` (thẻ lớn dính khi lăn wheel) |
| R4 | `tests/site/block-pages.test.mjs` (cả set, mới nhất trước), `tests/site/home-news.test.mjs` (set 3 tới 9, chọn bài rảnh), `tests/site/home-news-layout.e2e.mjs` (không tràn; soft: lề, bề rộng, số cột như Espacio từ 384 tới 1920), `tests/site/home-news-rotation.e2e.mjs` (sóng, không trùng, chiều cao đứng yên, chiều cao không JS bằng khi xoay ở 320 và 390, motion B (soft), dừng cả khối giữa lượt thì ô hiện trọn bài mới và không chạy lại phần đã xong, dừng từng ô khi rê chuột, giảm chuyển động); `tests/site/block-pages.test.mjs` (3 ô, bài chờ) |
| R1, R5 | chưa có test; viết khi owner mở slice code |
| R6 | `tests/site/cta-last.test.mjs` (lời mời trùng trang chủ); `shared-header-bottom-p7-1.e2e.mjs` (màn cuối) |

## Gate còn mở

- Thứ tự (owner 2026-10-26): owner duyệt layout-library, dựng News lên site tĩnh với nội dung trong khối dữ liệu CMS sửa
  được, rồi mới làm CMS; media thiếu do owner cung cấp, repo không còn tạo media (owner 2026-12-19).
- Code News làm ở một thread riêng, mở sau khi owner duyệt bộ layout (owner 2026-10-12); rule tạo, chấm ảnh AI cũ ở
  [bản backup](https://github.com/advertruongthinh-code/TruongThinhWebsite/blob/backup/media-rules-20261219/design-system/ai-media.md).

- Tên và slug nhóm, chữ trong đường dẫn: chờ Keyword Planner.
- Số bài mỗi trang (12) là mặc định của Claude; Espacio để cả 26 bài trên một trang nhưng site mình đăng khoảng 50 bài mỗi tuần.
