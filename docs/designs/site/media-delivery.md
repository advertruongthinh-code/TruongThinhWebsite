---
title: Tải ảnh nội dung
status: live
source:
  - src/site/media-lib/responsive-image.mjs
  - scripts/site/build-image-variants.mjs
  - src/site/head-inline.js
  - src/site/assets/content/jxl-thresholds.json
tests:
  - tests/site/image-loading-frame.e2e.mjs
  - tests/site/media-sweep-contained.e2e.mjs
  - tests/site/image-upgrade.e2e.mjs
  - tests/site/image-delivery-measure.mjs
updated: 2026-12-13
---

# Tải ảnh nội dung

## Mục đích

Ảnh dưới `/assets/content/` tới khách đúng cỡ và sớm trên mọi route VI/EN: script sinh biến thể WebP, AVIF, JXL; PC dùng JXL, WebP dự phòng, phone chỉ WebP tới cỡ 960, AVIF chỉ lưu trong repo; HTML tĩnh
và runtime Advertising chọn biến thể; khung ảnh tĩnh có vệt sáng tới khi ảnh giải mã xong, ảnh lỗi có dấu báo lỗi; một script đo tốc độ trên demo.
Bọc `<picture>` lúc build, font, thư viện, cache header thuộc [phát hành tĩnh](../shared/static-release.md); skeleton chờ ảnh
Advertising ở [loading glass](loading-glass-and-page-entry.md); card nhiều ảnh và video ở [media-card](media-card.md).

## Hành vi

### R1. Biến thể ảnh nội dung

`build-image-variants.mjs` (sharp) đi qua mọi WebP dưới `src/site/assets/content/`, bỏ file `-240.webp`, `-480.webp`, `-960.webp`
và path trong `nonPublicSourceAssets`. Cạnh mỗi `<tên>.webp` nó ghi `<tên>.avif` cùng cỡ và `<tên>-240`, `<tên>-480`, `<tên>-960` ở
cả `.avif`, `.webp`; cỡ không nhỏ hơn bề rộng gốc thì bỏ. AVIF quality 55, WebP 78, effort 6. File đã có thì giữ;
`--force` ghi lại. `--originals map.json` sinh từ PNG gốc khi cùng tỷ lệ với WebP (lệch dưới 0,005), không thì từ
WebP; ảnh không còn gốc giữ WebP hiện tại làm cỡ lớn nhất (owner, [danh sách](https://github.com/advertruongthinh-code/TruongThinhWebsite/blob/a3428aaff2cf1ff2f8f5a4f6804404e23ccd349b/docs/verification/media-originals-2026-10-03.md)). `--check` chỉ liệt kê biến thể thiếu và exit 1; CI chạy
([phát hành tĩnh R10](../shared/static-release.md#r10-gate-ci)). Biến thể commit cùng ảnh trong `src/site/`. Bước JXL: [progressive-loading R1](progressive-loading.md#r1-định-dạng-và-biến-thể). Ảnh dưới `advertising/` có thêm màu chủ đạo trong `media-lib/colors.mjs`, `--check` báo màu thiếu ([progressive-loading R9](progressive-loading.md#r9-card-chờ-ảnh-bằng-flow-hoặc-lớp-màu)).

```gherkin
Given src/site/assets/content/shared/a.webp rộng 1536px và b.webp rộng 800px, chưa có biến thể
When chạy node scripts/site/build-image-variants.mjs
Then cạnh a.webp có a.avif, a-240.avif, a-240.webp, a-480.avif, a-480.webp, a-960.avif, a-960.webp
And cạnh b.webp chỉ có b.avif, b-240.avif, b-240.webp, b-480.avif, b-480.webp
And chạy lại với --check thì exit 0
```

### R2. HTML tĩnh chọn biến thể

Build bọc `<img>` nội dung trong `<picture>` ([phát hành tĩnh R6](../shared/static-release.md#r6-ảnh-nội-dung-bọc-)). Khi có
`width`: `<source media="(hover: none) and (pointer: coarse)">` đứng đầu mang WebP 240, 480, 960 nhỏ hơn `width`, không bản gốc trừ khi
`width` không quá 960 (phone, [progressive-loading R1](progressive-loading.md#r1-định-dạng-và-biến-thể)); sau đó
`<source type="image/jxl">` mang `srcset` các cỡ JXL 240, 480, 960, 1600, 2048 nhỏ hơn `width`, `<img>` mang
`srcset` WebP 240, 480, 960, cả hai cộng bản gốc theo `width`; `sizes` giữ giá trị tác giả, không có thì ảnh `loading="lazy"`
nhận `auto, 100vw` (trình duyệt dùng bề rộng đã layout), ảnh khác `100vw`. Thiếu `width` thì `<source>` phone chỉ có `<tên>.webp`, `<source>` JXL chỉ có `<tên>.jxl`.
`<img>` WebP cho Google Images và trình duyệt chưa đọc JXL ([progressive-loading R1](progressive-loading.md#r1-định-dạng-và-biến-thể)), và làm hook cho vệt sáng (R6). Slide hero trang chủ ở `data-src` nhận
`data-srcset`; `hydrateDeferredHeroImages` (`motion.js`) chép sang `srcset` trên `<source>` và `<img>` rồi gán `src`
([trang chủ R3](page-home.md#r3-hero-slideshow-và-nút-dừng)). `picture { display: contents }` nên không thêm box;
selector nhắm ảnh viết thêm `X > picture > img`.

`sizes` tĩnh chỉ biết bề rộng khung, nên khung `object-fit: cover` hẹp hơn tỷ lệ ảnh (gallery dọc, portal, card dự án)
nhận bản nhỏ hơn phần thật sự hiển thị. Vì vậy
runtime ghi lại `sizes` theo phần hiển thị sau crop: bề rộng hiển thị là `max(rộng khung, cao khung × width/height)`
đo bằng `getBoundingClientRect()` (gồm cả `scale` tĩnh như hero About), làm tròn lên px, ghi lên `<img>` và
`<source>` cùng `<picture>`. Việc ghi do một `ResizeObserver` trong script đầu trang làm, gắn qua `MutationObserver`
cho ảnh lazy và slide hero hoãn (`data-srcset`), kể cả ảnh Barba chèn sau. `ResizeObserver` báo sau layout nhưng trước
khi lazy load bắt đầu tải, nên `sizes` đã đúng trước request đầu tiên. Ảnh eager có `src` (hero đầu) và ảnh đầu hero trang
chủ (đã preload, R4) để nguyên. Khung đổi cỡ (resize, xoay máy) thì observer chạy lại: chỉ ghi khi file đang hiện
nhỏ hơn nhu cầu mới, nên trình duyệt chỉ nâng lên bản lớn hơn, không đổi sang bản nhỏ; ảnh đang hiện bản gốc thì thôi.
Ảnh `contain` hoặc không crop giữ bề rộng khung. Nhu cầu chặn ở variant 2048px; bản gốc chỉ tới qua [R10](progressive-loading.md#r10-lên-bản-gốc-sau-khi-hiện) (2026-10-31).

```gherkin
Given /residential/ ở 1440×900 DPR 1, mạng thường
When cuộn tới gallery và ảnh gallery tải xong
Then mỗi ảnh gallery tải biến thể có bề rộng ít nhất 0.9 lần phần hiển thị sau crop (hoặc bản gốc nếu gốc nhỏ hơn)
And không ảnh nào bị request hai lần cùng URL
```

```gherkin
Given <img src="/assets/content/projects/storefront.webp" width="1536" loading="lazy"> trong HTML nguồn
When build xong
Then source JXL có srcset storefront-240.jxl 240w, storefront-480.jxl 480w, storefront-960.jxl 960w, storefront.jxl 1536w, sizes "auto, 100vw"
And trình duyệt đọc được JXL tải đúng một file cho ảnh đó, không tải WebP
```

### R3. Runtime Advertising chọn biến thể

`media-lib/responsive-image.mjs` trỏ JXL, trình duyệt không giải mã được JXL thì WebP; phone luôn WebP, bản gốc rộng hơn 960 đổi thành cỡ 960 ([progressive-loading R1](progressive-loading.md#r1-định-dạng-và-biến-thể));
`masonry/runtime.mjs` chờ `imageFormatReady` trước lần dựng đầu. `responsiveSrcset(src, width)` chỉ nhận WebP dưới `/assets/content/`
(hoặc biến thể R2 trên media origin, tên cỡ theo cùng quy ước) có `width`, trả các cỡ 240, 480, 960 (JXL thêm 1600, 2048) nhỏ hơn `width` cộng bản gốc; `responsiveSource(src, width, needed)` trả cỡ nhỏ nhất không dưới `needed` pixel, không có
`needed` thì bản gốc. Module không kiểm file tồn tại, dựa vào `--check` của R1. HTML Advertising mang `data-masonry-*` nên build không bọc (R2).

| Nơi | Cách tải |
| --- | --- |
| Card masonry, related (`createPhotoMedia`) | `data-sizes` bằng bề rộng card từ solver (chỉ nâng), trong cửa sổ ảo hóa ([masonry R7](advertising-masonry.md#r7-ảo-hóa-và-bàn-phím)); masonry qua LazySizes `data-src`, `data-srcset`; related native lazy `src`, `srcset`, `sizes` vì rAF LazySizes chiếm 13-24ms frame mount trên phone (owner 2026-10-26) |
| Nút suggestion | native lazy, `srcset`, `sizes="auto, 50vw"`; ảnh kế của slideshow eager, `sizes` ghim bằng bề rộng nút |
| Item khác trên card nhiều media | hàng đợi tải chung, `responsiveSource` với `needed` = bề rộng card × DPR, gán `src` khi file đã về ([media-card R5](media-card.md#r5-chờ-tải-và-lỗi-media)) |
| Thumbnail primary | lazy, `sizes="auto, 25vw"`; video dùng poster |
| Ảnh primary | `responsiveSource` với `needed` = bề rộng viewport × DPR, eager, `fetchPriority="high"`, không `srcset`; nền vùng dư (blur 100px) lấy cỡ 240 |
| Viewer | `responsiveSource` gán lúc mở, `fetchPriority="high"` |

```gherkin
Given trình duyệt đọc được JXL, viewport 1440 DPR 1
When mở detail kiosk-posm-07 rồi bấm "Xem lớn hơn"
Then ảnh primary là <tên>-1600.jxl và ảnh viewer là <tên>.jxl cỡ gốc
And card masonry dùng data-srcset JXL 240w, 480w, 960w, 1600w, 2048w và bản gốc
```

### R4. Thứ tự ưu tiên tải

Ảnh đầu hero của trang chủ, Residential, Commercial, About có `fetchpriority="high"`, không lazy; các slide sau của
trang chủ ở `data-src`. Ảnh nội dung khác `loading="lazy"` trong HTML; logo khách hàng `eager`, không vệt
([trang chủ R9](page-home.md#r9-closer-và-marquee-khách-hàng)). Không preload ảnh: `<link rel="preload">` chỉ dành
cho hai file font ([phát hành tĩnh R4](../shared/static-release.md#r4-font-và-thư-viện-tự-host)), vì preload cạnh `<picture>`
làm tải ảnh hai lần. Ngoại lệ duy nhất: ảnh đầu hero trang chủ chọn ngẫu nhiên nên không có `src` trong HTML; script
head preload nó với `imagesrcset` và `imagesizes="100vw"` đúng ứng viên `<picture>` chọn (phone WebP tới 960; JXL khi ảnh thử 1x1 giải mã được, không thì WebP), script hero gán đúng các giá trị đó
([trang chủ R3](page-home.md#r3-hero-slideshow-và-nút-dừng)). Mọi `<img>` nội dung có `width`, `height` (trừ nền primary Advertising) nên khung giữ chỗ trước khi
tải. Advertising chỉ tải ảnh card trong cửa sổ ảo hóa; primary eager, ưu tiên cao.

Chỉ masonry giữ lazy và ảo hóa (owner 2026-12-13): card trong `[data-project-grid]` hoặc `[data-masonry-item]` và mọi ảnh của
detail view (`[data-detail-view]`, `[data-detail-dialog]`, tải khi mở detail). Mọi ảnh lazy khác, kể cả ảnh tĩnh trên trang Advertising và
ảnh Barba chèn sau, được script đầu trang chuyển sang `eager` khi trang đã `load` và không còn ảnh nào trong viewport đang tải: màn hình đầu
tải trước, phần còn lại tải ngay sau đó, không chờ cuộn. Mỗi lúc chỉ 3 ảnh đang chuyển, ảnh gần viewport trước (ảnh slide nằm ngang tính khoảng cách gấp đôi); ảnh chưa tới lượt vẫn là lazy native nên cuộn tới đâu ảnh đó tải ngay. Chuyển hết một lần làm đầy đường 10 Mbps trên A05s và lúc cuộn nhanh gặp 4 ảnh còn vệt sáng (2026-12-13). HTML vẫn ghi lazy để màn hình đầu tải trước; ngay trước khi chuyển, `sizes` được ghim theo R2 vì eager bỏ `auto` (không thì trình duyệt chọn file theo `100vw`). Ảnh chưa có box
(`display: none`) giữ lazy vì `sizes` chưa có bề rộng.

```gherkin
Given /residential/ tải với cache trống, ảnh bị trễ 1,5s
When đọc DOM và request ảnh tới khi cuộn hết trang
Then ảnh hero có fetchpriority="high", mọi ảnh khác lazy, đúng như HTML build
And sau sự kiện load, khi ảnh trong viewport đã tải xong, mọi ảnh có box tự tải mà không cần cuộn
And không URL ảnh nào bị request hai lần
```

### R5. Chuẩn file ảnh

`src/site/assets/content/` có `client-logos/` (SVG đã làm sạch), `projects/` (dự án, gallery; Advertising trong
`projects/advertising/<nhóm>/`) và `shared/` (dùng chung); `source-assets/` ở gốc repo giữ file nguồn trên máy owner, ngoài Git, không vào build. Tên chữ
thường, ASCII, kebab-case, mô tả dự án và góc chụp. WebP sRGB, đã xóa EXIF, GPS; `width`, `height` trong HTML bằng
pixel thật. Alt VI và `data-en-alt` cho ảnh nội dung; ảnh trang trí `alt=""`. Ngân sách là mức xem lại, không phải gate:

| Slot | Cỡ nguồn | WebP mục tiêu | Xem lại khi |
| --- | --- | --- | --- |
| Hero, full-bleed, CTA | `1536×1024` hoặc `1920×1280` | 180–300 KB | trên 350 KB |
| Gallery, dự án, card | `1536×1024` | 90–220 KB | trên 275 KB |
| Ảnh render tối đa 384px | `768×512` | 40–100 KB | trên 130 KB |

Thêm hoặc thay ảnh: chạy R1; sửa HTML, hoặc `media-manifest.mjs` với Advertising
([masonry R2](advertising-masonry.md#r2-catalog-và-artifact)); xem crop ở năm viewport
([crop](../../../design-system/content.md#crop-và-con-người)); chạy `pnpm qa:static`, `pnpm qa:site`; thay nội dung ảnh thì dùng tên
file mới vì trình duyệt giữ ảnh cũ cùng tên ([R9](../shared/static-release.md#r9-cache-header)); chỉ xóa file cũ khi không route nào dùng. Thay ảnh, crop hoặc giảm chất lượng thấy được cần owner duyệt. Phase tĩnh không có upload: thêm
ảnh là sửa source, build và phát hành lại.

```gherkin
Given ảnh WebP mới 1536×1024 sRGB, tên kebab-case, đã chạy build-image-variants
When thêm vào HTML với width="1536" height="1024" và alt VI, data-en-alt
Then khung ảnh đúng tỷ lệ trước khi tải, build bọc <picture> có biến thể, CI --check đạt
```

### R6. Vệt sáng chờ ảnh tĩnh

Thay vòng xoay SVG cũ bằng vệt sáng owner duyệt 2026-10-07 ([Vệt sáng](../../../design-system/components/LoadSweep/README.md), [motion](../../../design-system/motion.md#ảnh-trong-card)).

Khung là cha của `img[src^="/assets/content/"]` hoặc ảnh R2 trên media origin (hoặc của `picture` chứa nó); script `<head>` gắn `.media-frame` khi ảnh vào DOM, không dùng `:has()` toàn trang (làm style chậm thêm khoảng 1/4). Không áp trong `[data-project-grid]`,
`[data-detail-view]`, `[data-detail-dialog]` ([loading glass R5](loading-glass-and-page-entry.md#r5-skeleton-thay-vòng-xoay)),
`.client-logo-marquee`. Thumbnail dãy media primary và viewer dùng cùng dải sáng trên ảnh nhỏ của nó, chờ file lớn của media ([media card R6](media-card.md#r6-media-trong-primary)). Khung mới chỉ cần thuộc tính HTML `data-media-frame` (khung gần nhất của ảnh; bất kể `src`, không áp danh sách loại trừ trên, không cần CSS riêng). Khung chưa `.is-media-settled`:

- Nền `media-loading-surface` `#2b2c2b`, kể cả khung vốn nền sáng; ảnh trong khung `opacity: 0`.
- Một dải sáng đối xứng, trắng `20%` ở tâm (owner 2026-11-01, trước `16%`; một biến CSS `--media-sweep-gradient` trong `:root` giữ dải, khung ảnh và nút suggestion cùng dùng), rộng khoảng hai phần năm khung như bản owner duyệt 2026-10-07; độ sáng
  giảm về 0 qua 17 điểm màu theo đường cosine (raised cosine) nên mép mờ dần, không gãy (owner 2026-10-10, thay quầng `13%` rộng nửa khung). Nghiêng 60 độ, vào từ ngoài mép trái, ra hẳn mép phải, lặp liên tục `1.6s` linear. Chỉ animate `transform`, không Paint mỗi frame. Khung chờ có `contain: paint` nên vệt (rộng 400%, `absolute`) luôn bị cắt trong khung, kể cả khung `position: static` (ảnh đơn, cặp ảnh); trước đó vệt tràn ra phủ trắng khối ảnh phía trên (owner 2026-11-14, Indochine). Vệt không nhận pointer hay focus; không số, không phần trăm, không `aria-busy`.
- Khung ngoài viewport thì vệt dừng (`.is-media-offscreen`) bởi một `IntersectionObserver` trong script `<head>` (`markFrame` observe, `settle` unobserve), kể cả khung thêm sau mount. Reduced motion: không lướt; khung sáng tối nhẹ (trắng `10%`) chu kỳ `2s`.
- Luật chung: ảnh có motion chờ và lớp tối để chữ trắng nổi chỉ hiện lớp tối khi ảnh đang hiện đã settle; chưa xong thì chỉ
  có motion chờ, chữ trắng vẫn hiện với bóng D ([hero-typography R6](hero-typography.md#r6-bóng-chữ-hai-lớp-trên-ảnh-ngoại-lệ-design-system)). Theo luật: [page-home R10](page-home.md#r10-ảnh-dưới-chữ-trắng), [detail R6](advertising-detail.md#r6-slideshow-suggestion), [media-card](media-card.md).

Ảnh chỉ hiện sau `load` và `decode()` ([tải theo nấc R3](progressive-loading.md#r3-ảnh-chỉ-hiện-khi-tải-xong)): khung nhận `.is-media-settled`, vệt gỡ, ảnh `opacity` `0` sang `1` trong
`0.45s` `cubic-bezier(0.16, 1, 0.3, 1)` (ảnh hero Residential, Commercial hiện cắt cứng, không fade, như
hero Espacio; [trang con R5](detail-pages.md#r5-hero-và-vào-trang)). Ảnh đã load xong lúc container Barba gắn vào trang (event `load` không tới
`document`) được settle ngay khi gắn. Không khung nào lộ ảnh tải dở (vỡ khối theo dòng hoặc mờ dần). Ảnh lỗi:
`.is-media-settled` ngay và vẽ dấu báo lỗi ([R8](#r8-dấu-báo-lỗi-tải-media)), khung giữ tỷ lệ theo `width`, `height`. Ảnh `data-src` chưa có `src`
nên chưa có vệt. Ảnh nền hero, CTA, portal, closer dùng cùng cổng này: CSS đọc `.is-media-settled` trên khung ([trang chủ R10](page-home.md#r10-ảnh-dưới-chữ-trắng)); lỗi thì vẫn ẩn lớp phủ, cộng dấu báo lỗi của R8. Không script trang nào tự chờ ảnh lần hai.

Nghe `load`, `error` ở capture phase trong script inline đầu `<head>` (nguồn duy nhất `src/site/head-inline.js`, build thay `<!-- head-inline -->`
của mọi trang), đăng ký trước khi trình duyệt parse ảnh nên không sót event, kể cả ảnh Barba chèn sau. Script thêm class lên `<html>`;
CSS chỉ ẩn ảnh khi có class này, nên không JavaScript thì ảnh hiện như thường (không vệt chặn).

Nút suggestion detail dùng cùng vệt thay thanh chạy đáy ([detail R6](advertising-detail.md#r6-slideshow-suggestion)) qua `data-media-frame` trên nút, không CSS vệt riêng; nút đang bật (`aria-pressed="true"`) có một rule ghi đè tắt vệt.

```gherkin
Given ảnh /assets/content/ của /about/ bị trễ 1,5s, viewport 390px
When trang vẽ trước khi ảnh về
Then mỗi khung ảnh đang hiện đã đúng kích thước cuối, nền #2b2c2b, có vệt lướt và ảnh opacity 0
And khi ảnh load và decode xong, khung có is-media-settled, không còn vệt, ảnh fade lên opacity 1 trong 0.45s
And kích thước khung lệch tối đa 1px, CLS dưới 0,1

Given mạng Slow 4G, PC 1440px, ảnh lớn progressive đang tải dở
When chụp khung mỗi 100ms tới khi ảnh xong
Then không ảnh chụp nào thấy ảnh tải dở, chỉ thấy vệt hoặc ảnh đầy đủ

Given khung 1440×600 nền #2b2c2b, vệt dừng với tâm ở giữa khung
When đọc độ sáng một hàng pixel ngang qua tâm
Then độ sáng tăng dần từ nền tới tâm rồi giảm dần, tâm từ 84 đến 87 (nền 43), hai pixel kề lệch tối đa 1 mức
And độ dốc trung bình trên cửa sổ 24px đổi tối đa 0,1 mức/px giữa hai cửa sổ kề (dải 5 điểm cùng tâm 0,33)

Given trình duyệt tắt JavaScript
When mở /residential/
Then ảnh hiện ngay khi tải, không bị opacity 0
```

### R7. Đo tốc độ và ngân sách

`node tests/site/image-delivery-measure.mjs --base <url> --runs N [--warm] [--only <route>] [--detail <id>]`: Chromium
qua Playwright; sáu route (trang chủ, Residential, Commercial, About, Advertising, `?photo=`) × VI/EN × `390×844`
(mobile, DPR 3) và `1440×900`; Slow 4G của DevTools (RTT 562,5ms, 1,6 Mbps × 0,9), CPU chậm 4 lần; mặc định mọi lượt
tắt cache qua CDP, `--warm` chạy một lượt cold rồi N lượt dùng cache. Mỗi lượt chờ `load` thêm 1,5s, cuộn một viewport
rồi ghi LCP và phần tử LCP, CLS, thời điểm ảnh đầu trong viewport sẵn sàng, thời gian tới ảnh kế sau cuộn, số request và
byte ảnh, 8 card Advertising đầu (cohort). Lượt cold không có byte truyền bị đếm `excluded`; lượt treo hay lỗi ghi `failure` rồi chạy tiếp. Kết quả ở
`.tmp/image-delivery/<thời điểm>/`: `runs.json` và `summary.json` (median). Đo trên demo sau deploy (tự chạy khi CI xanh
trên `main`), không dùng preview local vì không nén và `no-store`
([phát hành tĩnh R8](../shared/static-release.md#r8-preview-local-cổng-8787)).

Ngân sách (owner duyệt cùng spec tải ảnh 25/09 và plan 03/10): Advertising median ảnh đầu sẵn sàng nhanh hơn baseline
ít nhất 10%; route có baseline trên 3s nhanh hơn ít nhất 10%; route khác không chậm hơn ngoài nhiễu; LCP không tăng quá
5% ngoài nhiễu; CLS tối đa 0,1, không tăng vì khung ảnh. So cùng cohort hoặc theo tầng byte, kèm median không phân tầng.

```gherkin
Given demo vừa deploy theo phát hành tĩnh R11
When chạy image-delivery-measure.mjs --base <demo> --runs 5
Then summary.json có median LCP, ảnh đầu, ảnh sau cuộn, CLS, byte ảnh cho mỗi route × locale × viewport
And so với baseline cùng cohort, không mục nào vượt ngân sách
```

### R8. Dấu báo lỗi tải media

Media tải lỗi có dấu báo lỗi (owner 2026-10-18): khung giữ tỷ lệ, nền xám phẳng `#e4e4e2` không dải màu, biểu tượng ảnh vỡ
mảnh 24px ở giữa, một dòng 12px "Không tải được" / "Couldn't load" (theo `lang`), không nút thử lại. Script đầu `<head>` của
R6 gọi `settle(image, true)` khi `error` tới hoặc ảnh Barba chèn vào đã lỗi sẵn: khung nhận `.is-media-settled` và
`.is-media-error`; `load` tới sau đó thì gỡ. Ảnh nội dung (`/assets/content/`) lỗi thì tự tải lại (owner 2026-11-17: mạng gián đoạn làm media chờ hay báo lỗi mãi tới khi F5): ngay khi trình duyệt báo `online`, nếu không thì sau 2s, nhân đôi tới tối đa 30s trong lúc còn ảnh lỗi; gán lại đúng `src` để mở request mới. CSS vẽ dấu bằng `::before` của khung (`z-index: -1` trong `isolation: isolate`),
ảnh lỗi `visibility: hidden`. Hero, CTA, portal mang chữ trắng nên dùng nền tối `media-loading-surface`, dấu `#b8b8b6`, lớp
phủ vẫn ẩn; dấu có thể chồng chữ vì nằm giữa khung. Loại trừ `.client-logo-marquee`. Card, primary Advertising: runtime
tự quyết `.is-media-error` theo media đang chọn ([media-card R5](media-card.md#r5-chờ-tải-và-lỗi-media)).

## Giao diện và dữ liệu

| Loại | Tên | Vai trò |
| --- | --- | --- |
| Command | `node scripts/site/build-image-variants.mjs [--originals map.json] [--force] [--check]` | Sinh, kiểm biến thể (R1) |
| File | `<tên>.avif`, `<tên>-240.avif\|webp`, `<tên>-480.avif\|webp`, `<tên>-960.avif\|webp` cạnh `<tên>.webp` | R1 ghi; build, runtime đọc theo tên |
| Hàm public | `responsiveSource(src)`, `responsiveSrcset(src, width)` (`media-lib/responsive-image.mjs`) | `masonry/runtime.mjs`, `masonry/detail-viewer.mjs` import (R3) |
| Hàm build | `responsivePictures(html, variantExists)` (`page-finish.mjs`) | Bọc `<picture>`, thêm `srcset`, `sizes` (R2) |
| Attribute | `data-srcset` trên `<source>`, `<img>` slide hero | Build ghi, `motion.js` chép khi hydrate (R2) |
| Attribute | `sizes` dạng px trên ảnh lazy và slide hero | Script đầu trang ghi theo phần hiển thị sau crop (R2) |
| Class, attribute | `data-media-frame` (markup ghi), `.media-frame`, `.is-media-settled`, `.is-media-offscreen`, `.is-media-error` | Script inline `<head>` ghi class; vệt (R6), nút suggestion, dấu báo lỗi (R8) đọc |
| Data | `nonPublicSourceAssets` (`non-public-source-assets.mjs`) | Path bỏ qua khi sinh biến thể (R1) |
| Command | `node tests/site/image-delivery-measure.mjs --base --runs --warm --only --detail --out` | Đo (R7); output `.tmp/image-delivery/` |

Code tải ảnh nằm trong file của spec khác: `prepare-static-assets.mjs`, `page-finish.mjs` ([phát hành tĩnh](../shared/static-release.md)), `style.css`,
`motion.js` ([shell](site-shell.md)), `masonry/runtime.mjs` ([masonry](advertising-masonry.md)), `masonry/detail-viewer.mjs`
([viewer chạm](advertising-viewer-touch-zoom.md)), `masonry/suggestion-slideshow.mjs` ([detail](advertising-detail.md)); sửa hành vi
tải ảnh ở đó thì cập nhật cả spec này.

## UI

Vệt sáng theo [motion ảnh trong card](../../../design-system/motion.md#ảnh-trong-card); mọi khung chờ dùng token
`media-loading-surface` làm nền dưới vệt. Liên quan:
[Vệt sáng](../../../design-system/components/LoadSweep/README.md), [Skeleton](../../../design-system/components/Skeleton/README.md),
[ảnh trong card](../../../design-system/motion.md#ảnh-trong-card), [Content và media](../../../design-system/content.md).

## Kiểm tra

E2E cần `pnpm dev`, `BASE_URL=http://127.0.0.1:8787`.

| R | Test hoặc command |
| --- | --- |
| R1 | `node scripts/site/build-image-variants.mjs --check` (CI) |
| R2 | `image-loading-frame.e2e.mjs` (thuộc tính HTML, không request trùng, biến thể đủ phần hiển thị sau crop ở 390px DPR 3 và 1440px DPR 1, 2); `image-upgrade.e2e.mjs` (phone trang chủ: slide hoãn dừng ở variant 2048); `site.e2e.cjs` chặn ảnh theo mọi biến thể |
| R3 | chưa có test riêng; `site-media-card-m02a.e2e.mjs` quy biến thể về WebP gốc khi đếm request |
| R4 | `image-loading-frame.e2e.mjs` (alt, `loading`, `fetchpriority` khớp HTML; 0 request trùng) |
| R5 | `--check` của R1; sRGB, EXIF, pixel thật, ngân sách chưa có test |
| R6, R8 | `image-loading-frame.e2e.mjs` (dấu báo lỗi ảnh nội dung và hero, CTA, portal VI, EN; khung, vệt, ảnh ẩn tới decode, fade, no-script, Barba và Back, reduced motion, Slow 4G; khung `data-media-frame` ngoài `/assets/content/`, khung thêm sau mount dừng vệt khi ngoài viewport); phone Android qua CDP; `media-sweep-contained.e2e.mjs` (vệt không tràn lên gallery 18 trang công trình) |
| R7 | Chính script, chạy tay trên demo |

## Gate còn mở

Gate thiết bị theo card kiểm thiết bị trong Issues.

- Cache hit: ảnh từ cache vẫn qua `decode()` rồi fade `0.45s`, nên có thể lóe nền tối một nhịp khi chuyển trang Barba
  (suy luận, cùng gate ở [trang chủ](page-home.md#gate-còn-mở)). Main đo; owner xem trên demo.
- Số lần Paint khi trang đứng yên (audit 04/10: 509 với vòng SMIL, 311 khi bỏ) đo lại sau khi đổi sang vệt. Main.
- Lần đo demo sau tự host font chỉ có 390px VI, 3 lượt mỗi route (residential 7), không lượt warm; owner cho rút gọn
  04/10. Advertising chưa có baseline nên mục ảnh đầu Advertising nhanh hơn 10% chưa so được. Script chưa thu long task
  như phương pháp đo đã duyệt.
  [CẦN LÀM RÕ: ma trận rút gọn đủ để coi ngân sách R7 đạt, hay chạy đủ 1440px, EN, `?photo=`, 5 lượt?] Owner.
- [CẦN LÀM RÕ: chuẩn file ảnh đã duyệt ghi thư mục phẳng theo loại, không thư mục con theo dự án; Advertising nằm trong
  `projects/advertising/<nhóm>/`. Giữ thư mục con theo nhóm làm chuẩn?] Owner.
- LCP residential mobile hai mode do SplitText ở hero: gate ở [phát hành tĩnh](../shared/static-release.md#gate-còn-mở).
- Safari iPhone thật chưa kiểm `<picture>` JXL và WebP, biến thể và vệt sáng; WebKit desktop không thay. Owner, máy PC.

## Chú thích thuật ngữ

- **Biến thể**: bản cùng nội dung của một ảnh ở định dạng hoặc bề rộng khác, sinh từ một nguồn.
- **AVIF**: định dạng ảnh nén tốt hơn WebP; nay chỉ là bản lưu và nguồn đo, site không trỏ tới.
- **`srcset`, `sizes`**: danh sách biến thể theo bề rộng và bề rộng hiển thị dự kiến để trình duyệt chọn file.
- **SMIL**: cú pháp animation khai báo trong SVG; vẫn vẽ lại khi bị ảnh che.
- **Cold, warm**: lượt tải không dùng và có dùng cache trình duyệt.
- **Cohort**: tập card đầu của một lượt đo Advertising, dùng so cùng ảnh giữa các lượt.
- **LCP**: thời điểm phần tử lớn nhất trong khung nhìn đầu được vẽ.
- **CLS**: tổng dịch chuyển layout ngoài ý muốn khi trang tải.
