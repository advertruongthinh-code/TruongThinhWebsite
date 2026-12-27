---
title: SEO cho media của card
status: live
source: []
tests:
  - tests/site/media-seo.test.mjs
  - tests/site/site-media-card-contract.test.mjs
  - tests/site/advertising-products-history.test.mjs
updated: 2026-12-27
---

# SEO cho media của card

## Mục đích

Khách tìm sản phẩm quảng cáo qua Google Hình ảnh, kết quả có ảnh, hoặc công cụ tìm kiếm AI (Google AI Overviews,
ChatGPT search, Perplexity) thấy ảnh, video của card và bấm vào là mở đúng card đó. Card là một sản phẩm, media là ảnh
mô tả sản phẩm; tag giữ ở cấp card ([media-card](media-card.md)). Pinterest là mốc: mỗi card có trang riêng như một
pin. Phạm vi chỉ card Advertising; SEO toàn site, từ khóa, khu vực, bot thuộc [SEO](seo.md).

## Hành vi

### R1. Mỗi card có trang riêng

Build sinh trang tĩnh `/<locale>/advertising-products/p/<card-id>/` cho mọi card, VI và EN (mỗi card hai trang, số trang tính từ catalog).
Trang có `title` là tên card, `meta description` là mô tả card, `canonical` tuyệt đối, `hreflang` vi, en, x-default.
Detail đổi URL sang path này: bấm card masonry hoặc related ghi path bằng `pushState` thay cho `?photo=<id>`; URL cũ
`?photo=<id>` vào thẳng thì runtime `replaceState` sang path. Mở thẳng path thì runtime mở detail của card như vào
thẳng `?photo=` hiện nay ([detail R1](advertising-detail.md#r1-url-và-vào-detail)); hành vi, motion, scroll giữ nguyên.
Đổi URL tại chỗ (mở card, Back, Next, đổi filter, cả trang Công trình) thì `title`, `og:title`, `canonical`, `og:url` và `hreflang` đổi
theo, bằng đúng head của trang đó khi tải thẳng, vì nút Chia sẻ của Chrome Android lấy `canonical`; `?tag=`, `?category=` không vào canonical.
Sitemap, schema và link nội bộ chỉ dùng path này, nên Google Hình ảnh dẫn khách về đúng card.

```gherkin
Given card signage-raised-letters-02
When mở /advertising-products/p/signage-raised-letters-02/
Then detail của card mở, canonical là https://truongthinhads.vn/advertising-products/p/signage-raised-letters-02/
And bấm một card related ghi path của card đó, history thêm đúng một entry

Given /advertising-products/ trên điện thoại
When chạm một card, rồi Back
Then canonical là trang của card đó, sau Back lại là /advertising-products/
```

### R2. HTML ban đầu đọc được khi không chạy JavaScript

Bot AI lớn (GPTBot, OAI-SearchBot, ClaudeBot, PerplexityBot) đọc HTML ban đầu, không chạy JavaScript (suy luận từ
phân tích của Vercel, nguồn thứ cấp; Googlebot thì có chạy). Nên trang R1 có sẵn trong HTML: `h1` tên card, đoạn mô tả,
mọi media theo thứ tự hiển thị (ảnh là `<img>` có `src`, `alt`, `width`, `height`; video là `<video>` có `poster` và
`<img>` poster), link tới trang cụm, trang sản phẩm của card. Runtime dựng detail tương tác trên cùng nội dung này;
không ẩn chữ chỉ để bot đọc. Khi có JavaScript, CSS (`.media-gate .masonry-card-static`) ẩn khối tĩnh ở mọi cách vào trang, cả route mềm và Back/Forward;
không dùng script inline để ẩn vì route mềm không chạy nó, khối thô từng hiện sau khi Back (card #1875). Mở trực tiếp thì khung sản phẩm hiện ngay từ lần vẽ đầu với chữ của khối tĩnh
([shell R7](site-shell.md#r7-veil-khi-tải-trực-tiếp-fallback-và-bfcache)); breadcrumb và dòng hỏi giá của khung do build viết sẵn trong HTML.

```gherkin
Given trang R1 của một card có năm media
When tải HTML không chạy JavaScript
Then có h1 tên card, đoạn mô tả và năm phần tử media đúng thứ tự, mỗi phần tử có alt khác rỗng
```

### R3. Alt và tên file của từng media

Mỗi media có `altVi`, `altEn` riêng, mô tả đúng thứ trong media đó (góc chụp, chi tiết, bối cảnh), không lặp lại
giữa các media trong cùng card, không nhồi từ khóa. Validator (`media-contract.mjs`) từ chối card có hai media trùng
alt cùng ngôn ngữ. Tên file là tiếng Việt không dấu, từ khóa chính đứng đầu, 3-6 từ, không tên tỉnh, không ngày, ví dụ
`menu-nhua-chong-nuoc-quan-an.webp`; mọi biến thể (`-240`, `-480`, `-960`, avif, jxl) theo cùng tên (owner 2026-11-22,
đổi quy tắc giữ tên cũ). Ảnh Design System cũng đổi tên (owner "ok design system" 2026-11-22). VI và EN dùng chung một
file, không dịch tên file. Alt là một câu thường 6-14 từ, không tả điều hiển nhiên; ảnh hero, trang trí giữ alt rỗng. Alt ảnh bìa không lặp tên card: tên card là từ khóa ngách, alt tả ảnh (`altVi`, `altEn` trong `PHOTO_METADATA_BY_RECORD_ID`, viết từ ảnh, owner duyệt 2026-11-15); tên tiếng Anh card cũng là cụm riêng từng card.

```gherkin
Given một card có hai media cùng altVi
When catalog.mjs nạp card
Then validator từ chối card và nêu id hai media trùng alt
```

### R4. Dữ liệu cấu trúc và ảnh đại diện

Trang R1 có JSON-LD trong HTML ban đầu: `WebPage` (tên, mô tả card) với `primaryImageOfPage` là media cover, `BreadcrumbList` (Trường Thịnh, Sản phẩm quảng cáo, cụm, card); mỗi ảnh một `ImageObject`
(`contentUrl`, `creator` Organization Trường Thịnh, `creditText`; video lấy poster); mỗi video thêm một `VideoObject`
khi media có ngày đăng thật (`uploadDate` bắt buộc; contract chưa có field nên chưa sinh). `og:image` là media cover.
Ảnh minh họa AI chưa gắn nhãn IPTC Digital Source Type, đợi ảnh thật (owner 2026-10-18). Không dùng `Product`: Google
chỉ nhận Product snippet khi có `offers`, `review` hoặc `aggregateRating`, mà card chưa có giá hay đánh giá. JSON-LD mỗi trang có hai bản, VI và EN (owner 2026-11-29, plan song ngữ QĐ4): trang EN chỉ giữ bản EN với tên, mô tả, breadcrumb và URL `/en/...` bằng tiếng Anh; trang VI chỉ giữ bản VI. Tên `ImageObject` là alt của ngôn ngữ trang.

```gherkin
Given trang R1 của một card có ảnh và video
When chạy Rich Results Test của Google
Then mục Image metadata hợp lệ, không có lỗi nghiêm trọng
```

### R5. Image sitemap

Build sinh `sitemap-advertising.xml`: mỗi trang R1 (VI và EN) một `<url>`, trong đó mỗi media một `<image:image>` với
`<image:loc>` tuyệt đối, video dùng poster. Chỉ dùng thẻ `loc`; các thẻ caption, title của image sitemap Google đã bỏ.
`sitemap.xml` của bản tĩnh là sitemap index gồm file này và `sitemap-pages.xml` ([static-release R9](../shared/static-release.md#r12-ranh-giới-với-cms)). Bản dựng do CMS xuất bản giữ sitemap index này ([CMS R6](../cms/cms.md#r6-xuất-bản-và-rollback)).

```gherkin
Given catalog có N card
When chạy pnpm prepare:site
Then sitemap-advertising.xml có 2N url và mỗi url có số image:loc bằng số media của card
```

### R6. URL tuyệt đối theo truongthinhads.vn

Một hằng origin `https://truongthinhads.vn` dùng cho `canonical`, `hreflang`, `og:image`, JSON-LD và sitemap của R1
đến R5. Bản thử staging dùng cùng HTML nên canonical của nó trỏ về domain thật.

```gherkin
Given build hiện tại
When đọc canonical, og:image, JSON-LD và sitemap của mọi trang R1
Then mọi URL tuyệt đối bắt đầu bằng https://truongthinhads.vn/
```

### R7. Mô tả card dạng rich text

`descriptionVi`, `descriptionEn` là chuỗi thường có `\n` (không HTML, không markdown, không tab): đoạn mở 1-3 câu có từ
khóa chính ở câu đầu, một dòng trống, 3-4 dòng bắt đầu `• Nhãn: nội dung`, một dòng trống, một câu kết. 70-130 từ VI,
không tiêu đề nhỏ, không emoji, không giá, không tên khách, không tả lại điều ảnh đã cho thấy; EN viết lại cho người đọc
tiếng Anh (owner 2026-11-22). Detail hiện mỗi dòng một hàng, dòng bullet thụt một tab và treo đầu dòng (chữ dòng sau
thẳng với chữ sau `•`). Meta description và JSON-LD lấy đoạn mở.

```gherkin
Given mô tả có đoạn mở, ba dòng "• " và câu kết
When detail mở card
Then đoạn mở, khối bullet thụt lề treo và câu kết cách nhau một khoảng, meta description chỉ có đoạn mở
```

## Giao diện và dữ liệu

| Loại | Tên | Vai trò |
| --- | --- | --- |
| Route | `/<locale>/advertising-products/p/<card-id>/` | trang card (R1, R2), thay URL detail `?photo=` |
| Data | `mediaItems[].altVi`, `altEn` | alt riêng từng media (R3), kiểm trong `media-contract.mjs` |
| File build | `sitemap-advertising.xml` | image sitemap (R5) |
| Hằng | origin `https://truongthinhads.vn` | URL tuyệt đối (R6) |

## UI

R7 đổi cách hiện mô tả trong detail (`detail.css`, hàng bullet treo đầu dòng; duyệt trên [trang audit ảnh](https://claude.ai/artifact/8wmgqikLuSKi7PscyF88qF)). Còn lại không đổi giao diện: trang R1 hiện detail đã có ([detail](advertising-detail.md), MediaCard trong
[Design System](../../../design-system/README.md)).

## Kiểm tra

| R | Test hoặc command |
| --- | --- |
| R1, R6 | `media-seo.test.mjs` (head trang card); `advertising-products-history.test.mjs` (parse, serialize path) |
| R1 runtime | e2e detail đọc URL path: `advertising-card-interactions`, `advertising-photo-transitions`, `shared-header-locale`; head đổi theo URL: `advertising-rail-two-tier.e2e.mjs` |
| R2, R4 | `media-seo.test.mjs` (HTML thô, JSON-LD); Rich Results Test trên demo sau khi deploy |
| R3 | `site-media-card-contract.test.mjs` (alt trùng) |
| R5 | `media-seo.test.mjs` (sitemap) |
| R7 | `media-seo.test.mjs` (dạng mô tả, meta lấy đoạn mở) |

## Gate còn mở

- Product snippet cần giá hoặc đánh giá thật; owner quyết có công bố giá tham khảo hay không.
- `VideoObject` chờ field ngày đăng thật trong media contract khi có video thật.
- Video chỉ có thể lên kết quả video khi là nội dung chính của trang (suy luận từ yêu cầu lập chỉ mục video của
  Google); card nhiều ảnh, một video có thể không đạt.
- Ảnh site cũ có nằm trên CDN Sapo không: chưa kiểm được (domain không phân giải từ môi trường cloud).
- Placeholder đang lặp alt của card nên sẽ trượt validator R3: plan sinh alt tạm phân biệt (thêm số thứ tự ảnh),
  alt thật viết khi có ảnh thật.
