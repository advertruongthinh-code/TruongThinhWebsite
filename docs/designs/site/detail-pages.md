---
title: Trang Residential, Commercial và About
status: live
source:
  - src/site/residential/**
  - src/site/commercial/**
  - src/site/about/**
  - src/site/detail.js
  - src/site/detail.css
  - src/site/masonry/scroll-box.mjs
tests:
  - tests/site/site.e2e.cjs
  - tests/site/static-locales.test.mjs
  - tests/site/image-loading-frame.e2e.mjs
  - tests/site/mobile-layout-parity.e2e.mjs
  - tests/site/cross-browser.smoke.spec.cjs
  - tests/site/hero-fit-screen.e2e.mjs
  - tests/site/about-journey.e2e.mjs
  - tests/site/about-journey-scrub.e2e.mjs
  - tests/site/about-journey-text.e2e.mjs
  - tests/site/about-journey-touch.e2e.mjs
  - tests/site/soft/about-journey-phone.e2e.mjs
  - tests/site/soft/about-journey-motion.e2e.mjs
updated: 2026-12-28
---

# Trang Residential, Commercial và About

## Mục đích

Ba trang con `/residential/`, `/commercial/`, `/about/` (EN tương đương, mỗi trang một file
`src/site/<trang>/index.html`) dùng chung `detail.css`, `detail.js`. Residential, Commercial giới thiệu một lĩnh vực
nội thất; About kể cách làm của Trường Thịnh; cả ba kết bằng lời mời Zalo trong `.detail-cta`. Header, menu, footer, veil, scroll thuộc
[shell](site-shell.md); build, route locale thuộc [phát hành tĩnh](../shared/static-release.md); file ảnh, vệt sáng chờ ảnh thuộc
[tải ảnh](media-delivery.md); phần Advertising trong hai file chung (gồm lớp màu chờ ảnh trên điện thoại, `[data-media-wait]`) thuộc spec Advertising.

## Hành vi

### R1. Head, file và script

`title` có `data-en`: "Không gian Nhà ở | Trường Thịnh" ("Residential spaces | Trường Thịnh"), "Không gian Kinh doanh | Trường
Thịnh" ("Commercial spaces | Trường Thịnh"), "Giới thiệu Trường Thịnh | Hơn 20 năm bền bỉ với nghề" ("About Trường
Thịnh | 20+ Years of Craft"). Head còn `meta description` VI kèm `data-en-content`, `theme-color` trắng, favicon,
preload hai font, CSS Locomotive chỉ từ 981px, `style.css`, `detail.css`, script `route-enter`, `__ttMotionBoot`
([shell R7](site-shell.md#r7-veil-khi-tải-trực-tiếp-fallback-và-bfcache)); không canonical, alternate, Open Graph,
JSON-LD. `body.detail-page` (About thêm `about-page`) có `data-detail-hero-profile` `words-09` (Residential, About) hoặc
`zoom-09` (Commercial); namespace Barba là tên trang. Script `defer`: GSAP, SplitText, Locomotive, Barba, `detail.js`,
`motion.js`; Swiper chỉ tải động cho gallery (R7). Build ghi `/`, `/en/` từ cùng file ([phát hành R5](../shared/static-release.md#r5-văn-bản-song-ngữ-và-route-locale)).
Vào hoặc rời About đi route mềm như các trang khác ([shell R6](site-shell.md#r6-route-mềm-và-click-trong-shell)).

```gherkin
Given output đã build
When mở /en/commercial/
Then html có lang="en", title "Commercial spaces | Trường Thịnh", hero profile zoom-09, detail.js trước motion.js
```

### R2. Residential và Commercial: section và nội dung

`main#noi-dung` có một `h1`, mười hai khối theo bảng, riêng khối 12 (dải công trình) đứng trước khối 10: `.detail-cta#tu-van` luôn là khối cuối của `main`, ngay trên footer (owner 2026-11-22) (VI; EN ở `data-en`; Tone là `data-header-tone`), sau `main` là
footer ([shell R10](site-shell.md#r10-floating-cta-và-footer)); không có lời mời `.site-invitation` vì `.detail-cta` đã mời (owner chọn 2026-10-11). Ảnh hero `fetchpriority="high"`, ảnh khác lazy; copy hero do owner duyệt.

| # | Khối | Residential | Commercial | Tone |
| --- | --- | --- | --- | --- |
| 1 | `.hero#top` | Kicker "NHÀ PHỐ · CĂN HỘ · HOMESTAY", `h1` "Nơi tái tạo / năng lượng sống" | "SHOWROOM · CỬA HÀNG · CAFE · NHÀ HÀNG · VĂN PHÒNG · KHU LÀM VIỆC" (đủ sáu cụm như tiêu đề ba portal, owner 2026-11-22), "Thiết kế tối ưu / Vận hành bền bỉ" (bố cục chữ theo [chữ hero](hero-typography.md)) | inverse |
| 2 | `.detail-lead#tong-quan` | `h2` "Không gian để *sống.*" nét mảnh canh trái, đoạn mở cột phải thụt dòng đầu (như Espacio "Interior design") | `h2` "Không gian để *kinh doanh.*", cùng bố cục (như Espacio "Kitchens") | ink |
| 3 | `figure.detail-media` | Ảnh `residential-detail` | Ảnh `commercial-active` | ink |
| 4 | `.detail-note` | `h2.sr-only` "Một ngôi nhà được kiểm chứng mỗi ngày", một đoạn ngắn cùng kiểu đoạn mở | "Bằng chứng trong vận hành", một đoạn ngắn | ink |
| 5 | `.detail-gallery#cong-trinh` | `h2` "Một ngôi nhà, nhiều *lớp.*", 42 `figure` (tính từ HTML), sáu chuỗi công trình (R7) | "Không gian *đang vận hành.*", 17 `figure` (tính từ HTML): ảnh lẻ và chuỗi "Văn phòng chia sẻ" (R7) | ink |
| 6 | `.detail-heading#quy-trinh` | Eyebrow "MỘT NHỊP XUYÊN SUỐT", `h2` "Từ nếp sống / đến ngôi nhà hoàn thiện" | Cùng eyebrow, `h2` "Tính kỹ từ bản vẽ / bền bỉ sau ngày mở cửa" | ink |
| 7 | `.editorial-strip` | Năm bước một hàng: Khảo sát, Tư vấn, Sản xuất, Lắp đặt và bàn giao, Hậu mãi (R8) | Cùng năm bước, mô tả riêng | ink |
| 7a | `.detail-heading#vat-lieu` + `.detail-note` | Eyebrow "VẬT LIỆU VÀ PHỤ KIỆN", `h2` "Vật liệu và phụ kiện / *chúng tôi tin dùng*", một đoạn về nhà cung cấp ván và phụ kiện, dưới đoạn là `.supplier-marquee`: một hàng `.supplier-logos` không khung chạy vòng tràn ngang màn hình như logo khách hàng trang chủ (hai bản danh sách, bản sau `aria-hidden`; điện thoại dọc, giảm chuyển động và in thì đứng yên, xếp dòng canh giữa), nhóm chỉ bằng thứ tự trong hàng (ván gỗ: An Cường, Ba Thanh, KES; tấm alu: Triều Chen; phụ kiện tủ: Häfele, Blum, Eurogold, Gerari; thiết bị bếp: KAFF, Dmestik), mỗi logo có hộp em theo diện tích để nặng thị giác bằng nhau, canh giữa một trục (owner 2026-11-22) | Eyebrow "VẬT LIỆU", `h2` "Vật liệu chịu được / *nhịp kinh doanh*", một đoạn về vật liệu theo cường độ sử dụng, rồi cùng hàng `.supplier-logos` thêm Mimaki, Graphtec ở cuối | ink |
| 8 | (bỏ) | Khối hai ảnh `.detail-duo` bỏ vì layout Espacio không có (owner 2026-11-22) | Như Residential | |
| 9 | `.portal-stage#loai-hinh` | Ba card cam kết (không link, owner 2026-11-22): Nhà phố, Căn hộ, Homestay | Ba card cam kết: Showroom · Cửa hàng, Cafe · Nhà hàng, Văn phòng · Khu làm việc ([trang chủ R5](page-home.md#r5-portal-chữ-một-dòng-cùng-cỡ)) | ink |
| 9a | `.portal-stage#hang-muc` (R) | Ba card hạng mục cùng kiểu card cam kết trang chủ (nhãn, lead hai dòng, đoạn mô tả, ảnh dọc): Tủ bếp, Tủ áo, Hoàn thiện (owner 2026-11-17) | Không có: khối "Ghé chúng tôi" (`.detail-heading#ghe-tham` + `.detail-places`, thẻ như showroom Espacio) chuyển lên trang chủ, ngay sau dải công trình (owner 2026-11-22) | ink |
| 10 | `.detail-cta#tu-van` | "CÓ MỘT NGÔI NHÀ? / Mời chúng tôi đến xem", nút "Gọi Zalo tư vấn" | "CÓ MẶT BẰNG? / Đặt lịch khảo sát" | inverse |
| 11 | (bỏ) | Dải chữ `.capability-marquee` bỏ khỏi Nhà ở và Kinh doanh (owner 2026-11-22) | Như Residential | |
| 12 | `.blk-projects` | Cỡ thẻ và biên theo [trang chủ R8](page-home.md#r8-dải-công-trình): PC có chuột từ 1024px 300 × 420px, gap 70px, so le 180px, dải từ gutter tới mép phải cửa sổ như Espacio (owner 2026-12-15); còn lại 200 × 300px, gap 50px, so le 120px; điện thoại ngang dải chạy tới mép khung, hé thẻ kế như phone dọc (owner 2026-12-15). Dải công trình nhà ở như Espacio `/en/interior-design`, sinh từ `content/projects.json` ([projects R1](projects.md#r1-dải-công-trình-trên-trang-nhà-ở-và-kinh-doanh)) | Dải công trình kinh doanh như `/en/kitchens` | ink |

```gherkin
Given output đã build
When mở /residential/ và /commercial/
Then mỗi trang có một h1 và mười một khối theo thứ tự bảng, gallery lần lượt có bốn mươi mốt và mười bảy figure
```

### R3. About: section và nội dung

`main` có một `h1` và các khối theo bảng; ba chương mở bằng `.detail-heading` (`h2` hai dòng). Phần nội dung không có kicker hay eyebrow nào, kể cả CTA (owner 2026-11-24).

| # | Khối | Nội dung (VI) | Tone |
| --- | --- | --- | --- |
| 1 | `.hero.about-hero#top` | Ảnh `tho-lap-thung-tu-go-xuong` trang trí (`alt=""`), không kicker, `h1` "Vững nghề / *vững niềm tin*" (dòng 2 nghiêng đậm) | inverse |
| 2–4 | `.detail-lead#tong-quan`, ảnh `xuong-cnc-can-chinh-tam-go`, `.detail-note` | `h2` "Hơn 20 năm / vững nghề", đoạn mở (2006, in khổ lớn, CNC, in UV, trọn gói); một đoạn | ink |
| 5–6 | `#di-san`, `.about-journey#hanh-trinh` | `h2` "Mỗi bước tiến / là một lần đổi mới"; chín mốc Những năm 2000 (owner 2026-12-19 đặt lại; 2026-12-14 từng bỏ chữ "Những năm"), 2005, 2006, 2012, 2015, 2017, 2020, 2021, Hôm nay (R9) | ink |
| 7–9 | `#cach-lam`, `.detail-note`, `.editorial-strip.detail-process-editorial` | `h2` "Mỗi công trình bắt đầu / bằng một buổi khảo sát kỹ"; năm bước Khảo sát, Tư vấn, Sản xuất, Lắp đặt, Hậu mãi (R8) | ink |
| 10–11 | `#cam-ket`, `.portal-stage#nguyen-tac` | `h2` "Làm chắc / để đi đường dài"; ba card cam kết (R8) | ink |
| 12 | `.client-logo-marquee` | Partial `client-logos` của trang chủ (owner 2026-11-22: thay dải chữ chạy) | ink |
| 13 | `.detail-cta#tu-van` | Khối cuối `main`. "Mời chúng tôi đến khảo sát", nút "Trao đổi qua Zalo"; ảnh `tho-do-he-ke-go` | inverse |

```gherkin
Given output đã build
When mở /about/
Then main có một h1 "Vững nghề vững niềm tin", ba chương không kicker, chín mốc, năm bước, ba card cam kết, khối cuối là CTA ngay sau dải logo
```

### R4. Nội dung VI/EN và hook

Tiếng Việt là HTML gốc; EN ở node lá qua `data-en`, `data-en-alt`, `data-en-aria-label`, `data-en-content`. Không đặt
`data-en` lên phần tử có con (`span`, `em`, icon, wrapper motion) vì đổi ngôn ngữ thay `textContent`
([shell R5](site-shell.md#r5-đổi-ngôn-ngữ-và-ghi-nhớ)); chữ giống nhau ở hai ngôn ngữ (Homestay) không cần cặp. Mỗi
trang một `h1`, không nhảy cấp heading. Giữ `data-motion-lines`, `data-motion-words`, `data-motion-line-source`,
`data-motion-word-source`, `data-motion-fade|up|media`; không viết tay `.motion-line`, `.motion-word` (`detail.js` sinh
lại). Ảnh gallery (ảnh, caption, alt VI/EN) nằm ở `src/site/partials/galleries.json`; thêm, bớt ảnh là thêm, xóa trọn một mục ở đó, khóa slot đánh theo thứ tự. Cụm portal giữ ba mục; đổi
số portal là đổi layout, motion, giao riêng. Copy dài hơn đổi nhịp reveal: kiểm VI, EN ở mobile và desktop.
`data-cms="hero.kicker"` là hook cũ; `scripts/cms/assign-slots.mjs` thay bằng `data-slot`. Giọng văn, crop: [content](../../../design-system/content.md).

```gherkin
Given output đã build, JavaScript tắt
When đọc main của ba trang
Then mỗi trang một h1, không có bước nhảy cấp heading, không phần tử nào vừa có data-en vừa có phần tử con
```

Màn ngang thấp: mọi khung, ảnh và thẻ của các trang này co vừa phần màn dưới header cảm ứng ([header cảm ứng R5](phone-header-scroll.md#r5-header-không-che-khối-nào), owner 2026-12-14).

### R5. Hero và vào trang

Hero cao `100svh`, tối thiểu 42rem như trang chủ, cả About (owner 2026-12-14: giống hero các trang con); màn ngang thấp (`max-height: 640px`) hero mọi trang đúng một màn, tiêu đề và scroll cue nằm trong màn (owner 2026-12-14: mọi trang vừa màn; hero Advertising giữ chiều cao riêng vì thanh tìm và rail xếp dưới tiêu đề). Scroll cue About cách đáy hero bằng Residential, Commercial (60px tới 750px, 30px tới 1200px). Có kicker, `h1` hai dòng, scroll cue. Residential,
Commercial: hero slideshow giống hệt [trang chủ R3](page-home.md#r3-hero-slideshow-và-nút-dừng): cùng script head chọn, preload slide đầu, cùng script module xáo (danh sách slide và hai script này do build sinh từ `content/hero-slides.json`, xem trang chủ R3), cùng zoom `1.06 → 1`, crossfade, nút dừng `[data-motion-toggle]`; `.hero-slides` parallax speed `-2`; không JavaScript thì `.hero-slides` hiện nền ảnh slide 0 (R11). Residential 8 ảnh: bếp và bàn ăn gỗ, homestay ven sông (từ Kinh doanh), sáu ảnh nhà ở từ trang chủ (bếp và phòng ăn, phòng ngủ óc chó, phòng ngủ homestay A317-v3, phòng khách căn hộ A317-v2, bếp nhà phố A317-v1-alt1, phòng khách nhà ống A321-v2). Commercial 7 ảnh: 8 hero cũ trừ homestay (shop thể thao, tiệm bánh vòm xanh ở gallery; hai gian hàng dừa ở [Gian hàng triển lãm](advertising-masonry.md)); chữ hoa, đậm 600,
khung `min(80%, 62.5rem)`, dòng 1 căn trái, dòng 2 căn phải lùi lên 0,35em; tới 980px dòng được xuống hàng để chữ 200%
không tràn; tới 680px căn giữa. About tới 980px hero theo luồng chữ, cao tối thiểu `100svh`. Mỗi lần mount (tải trực tiếp hoặc route mềm), trễ
tính từ lúc mount: ảnh hero About (`data-motion-hero-media`) `scale 1.2 → 1.005` trong 2,5s `ease` rồi đứng yên;
slide đầu Residential, Commercial zoom ngay khi mount (không `data-hero-intro` nên không fade vào); ảnh hero hai trang này hiện cắt
cứng khi decode xong, không fade của khung chờ ảnh; kicker trượt từ trái 60px và hiện (0,6s) tại 1,2s;
Residential, Commercial tách `h1` theo từ, hiện dần tại 0,9s; About không tách nên `h1` hiện ngay. `zoom-09` khác
`words-09` chỉ ở chỗ xóa transform GSAP còn sót trên ảnh hero. Tải trực tiếp: entrance chạy song song lúc veil mở; hero
không có nhánh intro riêng nên việc `route-enter` bỏ header intro ([shell](site-shell.md#gate-còn-mở)) không chạm hero. Trang có masonry
mở trực tiếp thì hero đứng sẵn ở trạng thái cuối, không chạy entrance ([shell R7](site-shell.md#r7-veil-khi-tải-trực-tiếp-fallback-và-bfcache)).
Scroll cue như [trang chủ R4](page-home.md#r4-hero-vào-trang-và-scroll-cue), bấm thì cuộn tới khối ngay sau hero. Resize cửa sổ (kể cả
giữa intro) thì tiêu đề hero mọi trang, kể cả Advertising, về chỗ mới ngay, không trượt.

```gherkin
Given /residential/ ở 1440px, không reduced motion
When tải trực tiếp trang
Then 8 slide theo thứ tự ngẫu nhiên, slide đầu zoom từ 1.06 và là ảnh đã preload, tiêu đề hiện theo từ, kicker sau tiêu đề
```

### R6. Reveal, parallax, đổi ngôn ngữ và vòng đời

Chỉ chạy khi có `motion-enabled` và `detail.js` có GSAP (đọc qua `TruongThinhEnv.animate()`); tách chữ cần thêm SplitText và chỉ áp cho hook khai báo dưới đây (không tách điều hướng, filter, đoạn thân, tiêu đề card, `.sr-only`; hook mới ghi vào spec trước khi làm). Danh sách trang tách chữ nằm một chỗ, `TruongThinhDetail.routes.split` (card #1611). Residential, Commercial (và Advertising, danh sách Công trình, trang công trình, News): `[data-motion-lines]`
tách dòng trong mask, vào viewport thì trượt `2em → -0.1em` (1,9s, stagger 0,1s); `[data-motion-words]` ngoài hero hiện
theo từ (1s, stagger 0,2s); trễ theo `data-motion-delay`; tách lại sau `document.fonts.ready` và khi đổi kích thước,
giữ tiến độ. About không tách chữ: hook chữ trên About không chạy. Cả ba trang: `[data-motion-fade]`, `[data-motion-up]`
(thêm trượt từ 60px), `[data-motion-left]` (trượt từ phải 60px, không mờ; dải công trình), `[data-motion-media]` (chờ cha có `is-media-settled`: tải và giải mã xong, hoặc lỗi để alt hiện) hiện trong 0,6s khi vào viewport. Portal reveal như
[trang chủ R5](page-home.md#r5-portal-chữ-một-dòng-cùng-cỡ). Parallax Locomotive ([motion](../../../design-system/motion.md#smooth-scroll-và-parallax)):
ảnh hero About (`.hero-photo`) speed `-2` như hero trang chủ ([cảm giác cuộn](scroll-feel.md)). Đổi ngôn ngữ tải lại
trang như F5, mọi reveal chạy lại từ đầu ([trang chủ R11](page-home.md#r11-đổi-ngôn-ngữ-chạy-lại-trang)). Rời
trang: `unmount` hủy listener (AbortSignal), observer, frame, split, GSAP context. Không thêm thư viện animation ngoài
[danh sách tự host](../shared/static-release.md#r4-font-và-thư-viện-tự-host).

```gherkin
Given /residential/ đang xem #cong-trinh
When mở menu và chọn EN
Then tiêu đề gallery trượt lên lại bằng chữ EN, section khác không reveal lại
```

### R7. Gallery ngang

`section.detail-gallery[data-gallery]` theo khối "The balance within the spaces" của Espacio interior-design (owner
duyệt 2026-10-17). `h2` riêng một hàng, canh giữa, weight 400, chữ thường kiểu câu, phần cuối trong `<i>` (`data-en`
ở `span` và `i`, R4), cỡ `clamp(2.5rem, 4.45vw, 4rem)` (64px ở 1440px), vẫn tách dòng (R6). Dưới là track
`[data-gallery-track]`: `region` focus được, `aria-label` trung tính, không ghi số ảnh; không nút prev/next. Track do một hàm build `galleryTrack` (`scripts/site/blocks.mjs`) sinh cho cả khối `media-carousel` lẫn marker `<!-- gallery:NAME -->` của Residential, Commercial, nên trợ năng giống nhau. Track bắt buộc:
thiếu thì `mount` ném lỗi. Mọi ảnh cao bằng nhau `min(50vw, 45rem)` (tới 750px `75vw`), rộng theo `width`, `height` của ảnh
nên không crop và khung đúng tỷ lệ trước khi tải. Khối `media-carousel` trang công trình có ít ảnh không phủ hết track (Giếng trời: ba ảnh dọc ở 1920px) thì cả hàng cao lên tới khi ảnh cuối chạm mép phải track (owner chọn 2026-11-14): build ghi tổng tỷ lệ ảnh `--gallery-ratio` và số khe `--gallery-gaps` lên section, CSS lấy chiều cao lớn hơn giữa mức thường và mức phủ kín. `figure.detail-gallery__item` (trong `.detail-gallery__slides`) gồm khung
`.detail-gallery__media` (vệt sáng chờ ảnh) và `figcaption` dưới ảnh 10px: label 0.8rem, 600, hoa, màu `ink`, không nới figure và rộng tối đa bằng track nhìn thấy (`100vw` trừ hai `--gutter`), nên ảnh ngang rộng hơn track vẫn xuống dòng chữ ở cỡ chữ 200%.
Kéo, vuốt như gallery Espacio (đo Espacio): gallery cách viewport một màn hình thì `detail.js` tải Swiper
14.4.0 (loader chung carousel Advertising) với tham số Espacio: `slidesPerView: "auto"`, `speed` 500 (reduced motion 0),
`spaceBetween` 20 (dưới 600px 10; `.detail-gallery__item` đặt `transition: none` để giảm chuyển động không làm Swiper đo margin cũ), `grabCursor`, `edgeSwipeDetection`, `watchOverflow`, `mousewheel.forceToAxis`, resistance
0.85, không freeMode (thả tay hút về ảnh). Track thành container thụt `--gutter`, ảnh tràn mép, section cắt; mũi tên trái/phải trên region chuyển ảnh. `[data-gallery-pagination]` (`aria-hidden`, dưới caption 18px): chấm tròn 8px cách 8px, chấm thường đen 20%, active `ink`, bấm chấm tới ảnh, chấm theo kéo; dưới 600px chấm động. Hover ảnh không zoom, chỉ con trỏ grab (kéo: grabbing).
Khác Espacio: vuốt hoặc kéo chậm cũng sang ảnh kế khi đã đi 20% bề ngang ảnh (`longSwipesRatio` 0.2, owner 2026-12-27). Mặc định của Swiper là
nửa ảnh, trên điện thoại ảnh rộng hơn màn nên một lượt vuốt không tới và ảnh bật về chỗ cũ.
Ảnh `draggable=false`, chặn `dragstart`; hàng chấm nằm trong track như Espacio và cả track nhận kéo (`touchEventsTarget: "container"`), nên kéo bắt đầu ở khe dưới caption hay hàng chấm là kéo carousel, không bôi đen caption (chữ vẫn chọn được). Chưa có Swiper (không JS, tải lỗi): track cuộn native, khe 20px (tới 750px 10px),
snap `start` proximity, ẩn thanh cuộn ([shell R9](site-shell.md#r9-scrollbar)). Residential: sáu chuỗi công trình theo thứ tự nhà
ống, nhà giếng trời 2 tầng, nhà giếng trời 1 tầng, căn hộ hai phòng ngủ Thủ Đức, homestay bên rạch, nhà phố ba tầng; mỗi chuỗi mở bằng ảnh toàn cảnh (homestay:
ngoại thất; nhà phố ba tầng: bếp), theo thứ tự đi qua nhà; caption "<CÔNG TRÌNH> · <KHÔNG GIAN>"; thêm chuỗi là thêm `figure` (R4). Mỗi trang không dùng một ảnh hai lần, kể cả ảnh khác file nhưng cùng khung hình. Commercial: sáu ảnh lẻ, tiệm bánh ngọt, shop hoa tươi, cửa hàng kính mắt, tiệm may áo dài, rồi chuỗi "Văn phòng chia sẻ" mở bằng toàn cảnh, qua bàn làm việc chung, phòng một người, phòng nhóm, phòng họp, pantry, phòng nghỉ.

```gherkin
Given /commercial/ ở 1440px với chuột
When đo gallery rồi kéo track sang trái 220px
Then mọi ảnh cao 720px đúng tỷ lệ, caption cách ảnh 10px, không có nút prev/next
And thả tay hút về ảnh kế, chấm thứ hai active, không dragstart; bấm chấm thứ ba tới ảnh ba; hover không zoom

Given /residential/ hoặc /commercial/ ở 384px, màn cảm ứng
When vuốt chậm 200px sang trái, rồi trượt tay 40px, rồi vuốt chậm 200px sang phải
Then sang ảnh hai, vẫn ở ảnh hai, rồi về ảnh một
```

### R8. Dải quy trình, portal loại hình

Dải `.editorial-strip.detail-process-editorial` là `region` focus được, gắn nhãn bằng tiêu đề quy trình: năm
`article.editorial-item`, mỗi bước một chữ số SVG (`<use>` trỏ tới sprite một bản ở `src/site/partials/editorial-digits.html`, trang giữ mốc `<!-- shell:editorial-digits -->`, id symbol theo tiền tố trang `digitPrefix` trong `SHELL_PAGES`), ảnh trong khung `.editorial-media`, `h3` cân dòng,
đoạn; năm bước luôn cùng một hàng (owner): năm cột, mỗi bước ảnh trên, chữ và chữ số dưới; tới 980px thành rail vuốt ngang (scroll snap), tới 680px chữ số nhạt hơn để không tranh với chữ. `.portal-stage`: ba
`article.service-portal` không link, là card cam kết của [trang chủ R5](page-home.md#r5-portal-chữ-một-dòng-cùng-cỡ) (owner 2026-11-22: portal không link luôn dùng card này), ảnh không zoom khi hover (owner 2026-11-22);
tới 1200px khung cao 500px như portal trang chủ (owner 2026-12-13); tới 980px một cột cao tối thiểu `max(72% --site-layout-viewport-height, 34rem)`, tới 680px tối thiểu 400px.

```gherkin
Given /residential/ ở 390px
When cuộn qua #quy-trinh và #loai-hinh
Then năm bước nằm một hàng trong rail vuốt ngang, ba portal cao ít nhất 400px, document không tràn ngang
```

### R9. About: dòng thời gian chín bản vẽ

Quyết định trước đây. Không hoạt ảnh vẽ (owner 2026-11-30, bản động bị lag): bản tĩnh này vẫn dùng khi giảm chuyển động hoặc tắt JavaScript. Bản tương tác dùng mặt nạ trên hình đã dựng sẵn để tránh tính lại từng nét SVG khi cuộn.

`.about-journey`: chín `article` mốc (`h3` năm, câu mở `strong`): Những năm 2000 (en "The 2000s"; owner 2026-12-19 đặt lại sau khi 2026-12-14 bỏ chữ "Những năm"), 2005, 2006, 2012, 2015, 2017, 2020, 2021 (máy dán cạnh, owner 2026-11-24), Hôm nay (owner 2026-11-23, không bịa năm; không ghi mã máy nào); mỗi mốc một bản vẽ nét `svg[data-journey-art]` (máy hoặc sản phẩm, không biểu tượng tôn giáo, khối nổi có nét gấp ở góc sắc), sinh bằng `draw6.py` (Library `thiet-ke-trang-gioi-thieu/v2/`), không sửa tay. Mốc 2020 là tấm ván 1220 x 2440 nesting phôi tủ (mũi 6 mm, khe và lề 10 mm, tận dụng 90%, owner 2026-11-23), không ghi khổ ván lên hình; mốc 2006: Công ty TNHH In - Quảng cáo Trường Thịnh được cấp phép 09/01/2006 tại Vĩnh Long (đăng ký kinh doanh owner gửi 2026-11-16). Chữ viết lại 2026-12-14 cho tự nhiên, bỏ dấu hiệu văn do AI viết (owner 2026-12-14, card #1512; bản trước: owner duyệt 2026-11-24, `about-text-approved.md`); nội thất chỉ gọi "quy trình tinh gọn". Bản vẽ (owner 2026-11-24): không nét nào lố khỏi vùng của nó, đúng trước sau; mặt cong có màu tô chuyển sáng tối (gradient), không kẻ nét chỗ cong; máy in, CNC, máy dán cạnh vẽ theo chi tiết ảnh mẫu owner gửi 2026-11-24 nhưng giữ nét và bảng màu của trang (máy in thân vuông, media rộng gần hết thân máy, không nút, không màn hình, dây mực giấu dưới nắp che cạnh tháp mực; đầu CNC là khối hộp, khối trụ và một nét đậm). Ba máy này đủ chi tiết như ba file vector owner gửi 2026-11-28 (máy in: hai chân cong, tháp mực có cửa, khe gió và bốn bình mực vuông, xích cáp dài, kẹp giấy, đầu in vát, hộc phải giật cấp; CNC: cụm hút bụi hai túi và quạt, ống gân qua cột đỡ, bàn hút có lưới và nút hút, xích cáp, nút dừng khẩn, tủ điều khiển có màn hình, năm nút, kệ, tay cầm dây xoắn; máy dán cạnh: ba khoang cửa đôi, khe gió đầu máy, nắp ba đoạn vát mép có tay nắm và sọc vàng, băng con lăn trên bát đỡ, tủ màn hình bốn nút, đèn báo, cuộn nẹp với hai trụ dẫn), nhưng mọi khối dựng từ toạ độ ba trục và chiếu isometric một lần nên cạnh cùng trục luôn song song, khối trước che khối sau; các nét nhỏ cùng loại (lưới, khe gió, gân ống) gộp một `path` nhiều đoạn để hoạt ảnh nhẹ; đinh xích và con lăn dùng `__ln--dy` (chỉ màu, không viền); mốc 2012 là chữ Đ, Â, T với ba logo lá, giọt nước, con cá; rãnh cánh tủ Hôm nay chạy suốt chiều cao, chạm biên tủ theo đường bo (owner 2026-11-24). Tô halftone (owner 2026-11-29, mọi bản vẽ kể cả mốc 2020 từ 2026-11-30): không có nền màu đặc, màu chỉ đến từ hạt chấm, hạt mang màu của vùng (cá 2012 magenta, hai nhóm phôi 2020 lần lượt cyan và vàng); mỗi vùng là giấy với lưới chấm nhạt nhất của loại mình (`--ht-<loại>` đặt trên nhóm bản vẽ để `<use>` giữ được), mặt có dải chấm đậm dần thêm lên trên; mặt cong (túi vải, trống) giữ gradient sáng tối như bản đã duyệt; một nguồn sáng chung từ trên bên trái: mặt trên sáng nhất, mặt trước vừa, mặt hông tối; chấm nằm dưới nét viền, mỗi viền một nét; nét cùng độ dày trên màn hình ở mọi bản vẽ (viền 2,4, mảnh 1,2, nhấn 3,2 trên khung 1000; mốc 2020 nhân 2,52 theo khung 2520). Sinh bằng `ht.py`, `mk.py`, `site.py` rồi `nofill.py`, `splice.py` (Library `thiet-ke-trang-gioi-thieu/v2/halftone/`). Mỗi hình có ba màu mực trên giấy trắng. Đen giữ nét và bóng nhẹ, hai màu nhấn đặt ở chi tiết chính. Các mốc đầu, 2005 và 2012 dùng cyan và magenta, mốc 2006 dùng magenta và vàng, các mốc còn lại dùng cyan và vàng. Nét viền luôn nằm trên mảng halftone của từng hình khối. C, M, Y, K lần lượt là xanh cyan, hồng magenta, vàng và đen, dùng sắc độ phù hợp trên màn hình (vàng đậm ánh hổ phách) qua bốn biến `--print-*` trong `detail.css`. Ở mốc 2015, tấm vật liệu đang cắt dùng halftone vàng, đường cắt và cụm đầu CNC dùng mực K, tủ điều khiển màu cyan. Màn hình tủ điều khiển CNC và hộp điều khiển máy dán cạnh để giấy kèm hạt, không tô đen, không vệt phản chiếu; giao diện vẽ bằng ô vuông và nét mảnh: CNC theo bố cục NCstudio giản lược (thanh menu, khung đường chạy dao có chữ T, ba ô số đọc), máy dán cạnh theo màn hình công đoạn giản lược (dòng tiêu đề, bốn ô công đoạn, hai phím rộng); lề quanh giao diện đều nhau; khe thoát nhiệt trên đầu CNC là vạch dày. Mép bo đứng giữa mặt trước và mặt hông của hai hộc máy in chuyển sáng tối qua nhiều bậc hạt. Ở mốc 2021, băng con lăn và khay trái chỉ dùng mực đen. Hộp điều khiển và trụ đỡ dùng cyan, tấm ở giữa và sọc trên thân máy dùng vàng đậm. Hạt tròn, riêng hạt magenta bầu dục, xoay theo góc màu mực. “Hôm nay” giữ bàn, gương vòm, sách và bình cành, gương không có hình. Một đường nét đứt chia xéo hình (owner 2026-12-13): nửa trên trái là bản phác nét liền, các mảng để giấy trắng chưa in hạt, có tấm thẻ phẳng quay về người xem với một sao bốn cánh vàng lớn và hai sao cyan nhỏ; nửa dưới phải in đủ halftone. Mỗi đầu tủ bo có mười rãnh dọc cách đều từ mép bo tới nét cánh. Hai chân tủ bo vào trong, nối liền thanh đáy. Tấm ván 2020 dựng đứng, rộng bằng nửa chiều cao, căn giữa trong cột ảnh. Không ship ảnh bitmap nào cho hình: khi section còn cách màn hình hai màn hình, trang vẽ trên máy người xem, từng hình lúc rảnh, hai lớp in từ chính SVG: tấm in đủ và tấm chỉ nét, vẽ khoảng 2000px cạnh dài như các tấm in đã duyệt rồi thu về cỡ ô × DPR (tối đa 2) để hạt nhỏ hòa thành các bậc sáng tối mịn; hình cắt thành mảnh khoảng 12 000 ký tự, mỗi mảnh mang đủ các pattern, vẽ lần lượt để không task nào quá dài; tấm ván 2020 giữ nét gốc của tấm in đã duyệt; lúc đứng yên ô hình hiện tấm in đủ, đổi cỡ ô hơn 1% (xoay máy, đổi cửa sổ) thì vẽ lại; nếu máy không vẽ được thì giữ SVG và mặt nạ một lớp. Chín hình dùng chung một khung: viewBox của ô hình cùng tỉ lệ 1.1 và căn giữa, ô cao min(35rem, 62vh) trên máy tính (kể cả tấm ván 2020) và tối đa 19rem trên điện thoại. Cỡ hình (căn bậc hai diện tích hộp nét) chênh không quá 15%, tâm lệch không quá 5% ô; nét nhân theo `--art-k` của từng hình để hiển thị cùng cỡ trên màn hình. Một tram cho cả chín hình (owner 2026-12-14: như in trên cùng một tờ giấy): hệ số cỡ hạt `--tram-scale` (1 là cỡ của các tấm in đã duyệt), độ đậm riêng mỗi hình `--art-tone` trên nhóm bản vẽ (nhân diện tích mỗi hạt, giữ các bậc sáng tối trong hình; owner 2026-12-15: độ đậm nhạt giữa các hình đều hơn, đo theo phần mực halftone trên diện tích hình, chín hình nằm trong khoảng ±16% quanh trung vị) và góc mỗi màu mực `--tram-angle-k/c/m/y` (45, 15, 75, 0 độ) chỉ đặt một chỗ trên `.about-journey` trong `detail.css`; hạt theo cỡ hình như các tấm in đã duyệt (owner 2026-12-14: giữ look and feel của bản bake bitmap): chín hình chung một ô nên hạt bằng nhau giữa các hình, và nhỏ lại theo ô trên màn nhỏ, màn xoay; độ đậm (bán kính hạt trên khoảng cách) và màu vẫn nằm trong pattern của từng hình. Khi tắt JavaScript, pattern giữ cỡ gốc trong HTML (test `about-halftone`, `about-journey`). Từ 981px, hai cột rộng bằng nhau, tâm đường tiến độ và các nút trùng với trục giữa màn hình. Lớp phủ ảnh đầu trang được tách riêng khi cuộn. Mặt nạ tạm giới hạn cạnh dài 768 px. Khi đỉnh hình đi từ 96% đến 32% chiều cao màn hình, tiến độ in chạy như khi đổi mốc (dưới đây). Đường cam bám vạch 55% màn hình. Chữ đi lên 60px và hiện dần như News trang chủ, năm trước rồi đến mô tả, lệch 100ms trên nhịp 700ms quy đổi theo vị trí cuộn. Cuộn ngược thì tua ngược. Từ 981px, khi chữ của mọi mốc vừa khung, danh sách ghim lại và cuộn chỉ đổi mốc, trang không trôi (owner 2026-12-13: cuộn mà không có cảm giác cuộn, hình và chữ hiện khi cuộn). Section thành đường cuộn, mỗi mốc một bước bằng một màn hình, trên điện thoại và tablet (thiết bị trỏ chính bằng ngón tay) bằng nửa màn hình (owner 2026-12-27). Có hai cách đi qua các mốc, dùng chung một hàm trạng thái nên không khung nào có hai mốc (owner 2026-12-22, card #1729). Cử chỉ (lăn chuột, Page Up/Page Down, bấm dấu mốc) chạy một lượt đổi mốc theo thời gian. Kéo thanh cuộn thì tua như trình biên tập video ("chỉ cuộn như tua video khi user nắm scrollbar và kéo"): khung hình bám vị trí, kéo lùi thì chạy ngược, giữ yên thì đứng yên; thả tay giữa hai mốc thì trang lướt về mốc đang hiện. Điện thoại thường không nắm được thanh cuộn nên kéo dọc đường mốc (màn ngang: kéo ngang dải mốc) cũng là tua ("Thêm kéo đường mốc"): vùng nắm 44px quanh đường, kéo lệch ra ngoài vẫn giữ, chạm dấu vẫn nhảy; ngón tay đặt ngoài vùng đó cũng tua (đoạn "Ngón tay" dưới đây). Một lượt đổi mốc gồm: mốc cũ ra hết, khoảng trống ngắn, rồi mốc mới vào; chuyển động theo hướng màn và chiều dòng thời gian (owner 2026-12-14, phương án A, số năm cuộn như đồng hồ): trục X trên mọi màn (owner 2026-12-20: "mọi thiết bị trượt ngang như PC"); chữ cũ trượt 30px về phía quá khứ (trái) và mờ hết, chữ mới trượt 50px từ phía tương lai (phải) và hiện dần; hình đi cùng nhịp, cùng quãng nhưng ngược hướng chữ (owner 2026-12-22: "như motion của phần text dưới title nhưng ngược hướng"); hình mới vừa trượt vào vừa vẽ nét rồi in; lùi thì đảo chiều. Theo thời gian: mốc cũ ra trong 270ms, đổi mốc ở 300ms, chữ mới hiện đủ ở khoảng 860ms, số năm cuộn xong ở 650ms, hình in xong ở 1,8s; cử chỉ kế tiếp được nhận từ 330ms và rời đi từ trạng thái đang có. Khi kéo, lượt đổi nằm từ 40% tới 93% quãng giữa hai dấu, nên mốc mới đủ chữ, đủ hình lúc thanh chạm dấu của nó. Thanh tiến độ, dấu mốc, số năm và nội dung lấy cùng một tiến độ (owner 2026-12-22: "thanh chạy trên timeline chậm, out of sync với milestone"): theo thời gian, thanh chạm dấu đúng khung mốc đổi; khi kéo, đầu thanh nằm dưới tay và dấu sáng khi thanh chạm tới; chữ không bao giờ đè số năm (owner 2026-12-19): chữ trượt ngang nên không đi qua số năm; khung màn dọc cắt ở mép phải màn hình để chữ đang trượt vào không làm trang rộng ra; bấm dấu mốc nhảy xa thì nội dung chuyển thẳng sang mốc đích, một lần ra, một lần vào, số năm cuộn một lần từ năm cũ tới năm đích, các mốc ở giữa không hiện (owner 2026-12-19); số năm không trượt mà cuộn như đồng hồ đếm (mỗi cột chữ số cuộn qua các số ở giữa, tới thì cuộn lên, lùi thì cuộn xuống, cột phải đi trước; chữ số đều bề rộng nhờ `tabular-nums` của font; chỉ khi cả hai đầu là năm; nhãn có chữ ở một trong hai đầu, như "Những năm 2000" hay "Hôm nay", trượt nguyên cụm trong khe cùng chiều, owner 2026-12-19), cuộn trên một lớp phủ ngoài timeline rồi để lại chữ thuần, tên truy cập luôn là năm đích; từ 2026-12-22 lớp phủ đó nằm trong khung ghim, ngoài thẻ tiêu đề, nên cuộn tiếp khi số còn chạy thì tiêu đề rời đi cùng khung (owner 2026-12-22: "đôi lúc title milestone bị trôi theo trang"); hình mới giữ nguyên hiệu ứng vẽ nét rồi in; tiến độ in chạy đều (băng ngang: 2,2s; owner 2026-12-14: vẽ nét xong mới tô halftone, hai pha gối nhau một đoạn): 62% đầu vẽ nét, mỗi nét dịu vào và ra trong cửa sổ riêng, nối nhau theo hướng sáng từ trên trái, nét và halftone là hai lớp riêng (owner 2026-12-14): mỗi hình có thêm một tấm chỉ có nét (`.journey-lines-only` trong `detail.css`: tắt mọi lớp hạt, mảng tô hạt và mảng mực đặc đều thành giấy nên khối trước tự che nét khối sau; mảng mực đặc cũng vào theo từng lượt in như halftone; nét đứt chia hình Hôm nay giữ màu mực), nét đang vẽ cho thấy tấm này, rồi tấm in đủ hiện qua từng khối halftone; cả chín mốc chạy cùng một kiểu in, lấy mốc 2015 làm chuẩn (owner 2026-12-14): tấm ván 2020 cũng có tấm in đủ và tấm chỉ nét, nhóm chuyển động (con dấu 2006 dừng ở vị trí nhấc lên) vẽ nét theo đúng chỗ đang đứng; từ 50% tới 94% tô halftone và mảng mực đặc, mỗi khối in vào qua tram Bayer 4x4, 16 bậc, ô cỡ một hạt (owner 2026-12-14 chọn trong bốn kiểu), so le theo hướng sáng từ trên trái; 6% cuối làm tan mặt nạ. Mỗi lần lăn chuột đi đúng một mốc, dù cuộn dài bao nhiêu (owner 2026-12-13; vuốt thì chạy liên tục, owner 2026-12-27): sự kiện đầu của cử chỉ chạy lượt đổi mốc; các sự kiện sau của cùng cử chỉ (quán tính) bị nuốt tới khi ngừng 140ms, nhưng khi mốc mới đã vào, nấc cuộn mạnh lên lại (quán tính chỉ giảm dần) tính là cử chỉ mới. Mọi mốc chiếm trọn khung nên tiêu đề năm luôn ở cùng một chỗ; chỗ đó đặt sao cho khối chữ cao nhất nằm giữa khung theo chiều cao (owner 2026-12-13: khối chữ gần trung tâm nhất có thể, vị trí như nhau giữa các mốc); tiêu đề và mô tả đi lên như danh sách cuộn thường (owner 2026-12-13 bỏ hiệu ứng tiêu đề riêng). Phím Page Up, Page Down cũng đi đúng một mốc (owner 2026-12-13), trừ khi con trỏ đang trong ô nhập hoặc menu đang mở. Phím mũi tên cuộn quá 10% bước thì đi tiếp sang mốc theo chiều đó, không bị kéo về. Ở mốc đầu cuộn lên, ở mốc cuối cuộn xuống thì trang cuộn tiếp. Đường tiến độ ghi chín mốc cách đều (nhãn là tiêu đề mốc, bên trái dấu vuông), bấm vào thì tới mốc đó; mốc hiện tại tô cam, mốc đã qua viền cam, nút mốc trong từng `article` ẩn. Hình cao tối đa bằng khung. Từ 981px, khi giảm chuyển động hoặc chữ không vừa khung thì danh sách cuộn thường, không bắt cử chỉ. Tới 980px, mỗi mốc gói trong một màn hình (owner 2026-12-13, phỏng vấn, card #1501): năm và hình đứng yên, chỉ đoạn chữ cuộn trong khung riêng (`overscroll-behavior-y: contain`), dùng lại hộp cuộn của mô tả Primary (owner 2026-12-14): mép còn chữ mờ dần, thanh cuộn 4px hiện khi rê chuột hoặc focus bàn phím và kéo được, màn cảm ứng không có thanh (`masonry/scroll-box.mjs`). Màn dọc là timeline dọc: danh sách ghim ngay dưới header điện thoại và cao hết phần màn còn lại, chừa chỗ cho cụm nút liên hệ nổi ở đáy màn (owner 2026-12-14: timeline tính sẵn navbar và cụm nút đáy để né); đường mốc mảnh sát mép trái, dấu đầu cách cạnh dưới header bằng dấu cuối cách mép dưới màn (owner 2026-12-14: cách đều 2 biên, detail.js tính từ phần chừa cụm nút); rồi cả thanh dời xuống 8px, khoảng cách giữa các dấu giữ nguyên, vì hai khoảng bằng nhau vẫn trông vùng trên chật hơn (owner 2026-12-20: "thấy lệch do cảm giác mắt nhìn"), chín dấu vuông không nhãn (nhãn là chữ ẩn `sr-only` trong nút, tên truy cập của nút, vùng chạm 44px), đoạn đã qua tô cam, chạm dấu để nhảy; bên phải là hình chiếm nửa trên, năm và đoạn chữ cuộn được chiếm nửa dưới (owner 2026-12-14: một cột hai hàng bằng nhau); kéo dọc thì timeline chạy theo ngón tay (đoạn "Ngón tay"). Màn ngang là timeline ngang, ghim như máy tính và màn dọc (owner 2026-12-14: hành vi đồng nhất): khung đứng yên từ dưới header tới mép dưới cụm nút, kéo dọc hoặc kéo ngang (sang trái là mốc kế) đều đưa timeline đi theo ngón tay; dải năm ở đáy khung, dừng trước cột cụm nút nổi 10px và chừa đúng bằng ấy ở mép trái (owner 2026-12-14: dời dải xuống dưới, tránh cụm nút; thu ngắn để cách đều 2 biên; detail.js đo cột nút lúc chạy); dấu mốc của dải năm cách đáy màn bằng khoảng mực số năm cách navbar, lệch tối đa 2px (owner 2026-12-19: giảm khoảng dưới; khung ngang dừng ở đó thay vì ở mép dưới cụm nút, dấu nằm ở đáy vùng chạm 44px); dải năm trải từ mép trái tới cụm nút (chín ô bằng nhau, chỉ có dấu vuông, không nhãn: owner 2026-12-14 bỏ nhãn mốc trên di động; tên năm là tên truy cập của nút), phần đã qua tô cam liên tục theo tiến độ, dính dưới header; băng vuốt ngang mỗi lần đúng một mốc (scroll snap, `scroll-snap-stop: always`); thẻ cao bằng phần màn giữa dải năm và cụm nút đáy, hình một phần bên trái (neo trên), năm và đoạn chữ cuộn được hai phần bên phải (owner 2026-12-14: một hàng ba cột), năm bắt đầu cùng một chỗ sao cho khối chữ cao nhất nằm giữa thẻ khi vừa; thẻ vừa vuốt tới chạy nhịp bước ghim (mô tả trượt 50px vào từ phải, 650ms `--ease`, trễ 90ms sau tiêu đề; hình in như khi đổi mốc), thẻ chưa tới chờ ẩn. Đoạn chữ dưới tiêu đề mốc cùng một cỡ trên điện thoại dọc lẫn ngang (owner 2026-12-20: "size chữ dưới title ở màn hình ngang và dọc ở các thiết bị di động phải bằng nhau"), là cỡ đoạn chữ của điện thoại dọc (18px); chữ dài thì cuộn trong khung của nó. Motion của nội dung mốc chỉ chạy khi chuyển từ mốc này sang mốc khác (owner 2026-12-20). Khung timeline vừa vào màn hình, từ trên hay từ dưới, thì mốc nơi trang tới hiện sẵn đủ năm, chữ và hình đã in, không có khung trống dưới đường mốc. Back, Forward về giữa timeline hiện ngay đúng mốc ở vị trí đó, không chạy lại motion (owner 2026-12-22); cuộn rời khối thì số năm đang cuộn dừng ngay, không chữ nào nằm lại ngoài timeline. Xoay máy đổi giữa hai timeline và giữ nguyên mốc đang xem, thẻ nằm trọn dưới dải năm. Chỉ mốc đang hiện nhận focus và chuột (các mốc khác `inert`); khung chữ của nó là vùng có tên (năm) nhận focus để cuộn bằng bàn phím; dấu mốc đứng đầu danh sách theo thứ tự đọc. Điện thoại dọc chỉ ghim khi còn ít nhất 340px giữa header và cụm nút đáy và rộng từ 300px (phóng to 200% dùng băng ngang). Băng ngang là vùng cuộn nhận focus, mỗi thẻ là nhóm có nhãn `n / 9`, một vùng trạng thái lịch sự đọc tên mốc khi vuốt xong; nút mốc mang `aria-current="step"`. Chế độ giảm chuyển động (và màn ngang quá thấp, dưới 210px từ header tới mép dưới cụm nút) dùng băng ngang tĩnh; dải năm của băng, dọc lẫn ngang, chỉ có dấu, không nhãn. Khi giảm chuyển động hoặc tắt JavaScript, hình hiện đủ ngay. Từ 981px mỗi bản vẽ nằm ở cột trái ngang với năm của mốc; khi không ghim, hình trôi cùng chữ; mốc ngoài màn hình bỏ qua render (`content-visibility: auto`; tới 980px chỉ khi đã ghim, lúc khung hình có chiều cao cố định); đường tiến độ nằm ở khe giữa hai cột, bắt đầu từ nút mốc đầu, chạy qua Hôm nay tới hết danh sách rồi mờ dần như còn tiếp tới tương lai (owner 2026-11-28), mỗi nút cạnh năm của mốc mình và trôi cùng chữ (owner 2026-11-24), phần tô cam chạy tới nút mốc hiện tại; giữa hai nút, màu cam tiến liên tục theo vị trí cuộn; năm qua vạch 55% màn hình thì mốc đó thành hiện tại (chữ đậm, nút và phần tô cam); khi cuộn dùng vị trí đã đo sẵn. Dưới 981px: mỗi mốc có bản vẽ đủ (`__thumb`, `<use>` bản vẽ sân khấu) trên chữ; sân khấu vẫn render (ô 1px, opacity 0), không `display: none` hay `visibility: hidden`, để clip cọ và gradient còn tác dụng.

Ngón tay (owner 2026-12-27, card #1874; điện thoại và tablet): đặt ngón tay lên timeline rồi kéo thì timeline tua theo tay, tới lui liên tục, như kéo thanh cuộn trên PC; kéo nửa màn hình là một mốc. Thả tay lúc tay đứng yên thì trang lướt về mốc gần nhất. Thả tay lúc đang kéo thì timeline trượt tiếp theo quán tính ngắn (owner 2026-12-27: "quán tính hơi nhạy"): vuốt khoảng 2 cm đi một mốc, nhẹ mấy cũng tới mốc kế chứ không lùi lại; vuốt mạnh và dài mới qua hai mốc trở lên; hết quán tính mà còn trong timeline thì dừng ở mốc gần nhất, đã ra ngoài thì trang đi tiếp, không bị kéo về. Chạm vào lúc đang trượt hay đang tự lướt về mốc thì timeline dừng dưới tay, giữ bao lâu cũng đứng yên và không thành nhấn giữ (chọn chữ). Cú kéo bắt đầu trên đoạn chữ cuộn chữ trước, hết chữ thì timeline chạy tiếp ngay trong cú kéo đó, kéo ngược thì ngược lại; thả tay cũng trượt theo quán tính; ở mốc đầu và mốc cuối cú kéo đó đưa trang ra khỏi timeline. Màn ngang nhận cả kéo ngang, nửa bề ngang màn hình là một mốc. Ở màn ngang, vuốt 2 cm lên xuống hay sang ngang, nhanh hay chậm, cũng đi một mốc như màn dọc. Thanh địa chỉ của trình duyệt thu vào hay hiện ra không làm timeline xê dịch. Trong lúc trang trôi giữa hai đầu timeline, năm, chữ, hình và đường mốc không rung lên xuống dù chỉ một phần điểm ảnh (owner 2026-12-27, thấy khi giả lập điện thoại trong Chrome): khung ghim đứng cố định với màn hình (`is-fixed`), chỉ ghim theo trang lúc mới vào, khi sắp ra khỏi timeline và khi menu mở. Máy tính có thêm màn cảm ứng mà trỏ chính bằng chuột thì ngón tay cũng tua và trượt như trên, mỗi mốc vẫn dài một màn hình.

Lớp in (card #1729, #1823; owner báo khựng ở 2015, 2020, 2021 trên Brave khi tua, rồi ở 2015 khi lăn chuột tới lần đầu): từ 981px trang bắt đầu vẽ các lớp in 0,5 giây sau khi tải, không đợi section tới gần. Các mảnh SVG vẽ bằng CPU, chia dải ngang, mỗi lượt rảnh khoảng 6ms; GPU chỉ thu nhỏ lớp đã xong; mọi cỡ màn đều vậy. Vẽ mảnh trên GPU làm màn hình không hiện khung mới 70 đến 300ms trong lúc trang đang cuộn, trên Galaxy A05s tới 0,8 giây ở lần đầu kéo đường mốc. Khi thanh cuộn hoặc đường mốc đang được nắm kéo, hoặc trang đang cuộn theo ngón tay, theo quán tính của nó hay đang tự lướt về mốc gần nhất giữa mốc đầu và mốc cuối, thì không vẽ lớp in nào. Đường nét của cả chín hình được đọc sẵn một lần lúc máy rảnh, ngay sau lớp in đầu tiên (2026-12-27, card #1874): đọc giữa lúc vuốt làm timeline đứng 300ms ở lần vuốt đầu trên Galaxy A05s. Mốc được kéo tới, kể cả mốc hiện ra lúc trang tự lướt về nó (trên PC: cả mốc được bước tới) khi chưa có lớp in thì vẽ nét trước, có lớp in thì tô hạt trong 0,6 giây (quá khoảng 3 giây chưa có thì tô trên hình vector); lớp in của mốc đang hiện được vẽ trước các mốc khác. Khung chữ của chín mốc đọc hết kích thước rồi mới ghi, để cả chín chỉ tính lại style một lần (card #1698); từ khi trang mở tới khi đo xong, các hình và từng hình nguồn chưa render (`content-visibility: hidden`, chỉ khi có JavaScript và không giảm chuyển động), nên lúc ghim không phải ẩn cả chín trong một tác vụ.

Bất biến khung của bước đổi mốc (owner 2026-12-22, "Hết nháy, duyệt", baseline là demo đã duyệt; test `about-journey-motion` "frame by frame"), mỗi khung hình trong 1,5s sau một bước tới, một bước lùi, một cú nhảy 2020→2005 và 2005→Hôm nay, ở 375x812, 844x390, 1440x900; thời gian tính từ lúc bấm:

| # | Bất biến |
| --- | --- |
| I1 | Tối đa một đoạn mô tả có opacity > 0.02, của mốc cũ hoặc mốc đích |
| I2 | Đoạn ra giảm opacity đơn điệu về 0 trước khi hết 1,5s |
| I3 | Phần nhìn thấy của đoạn mô tả không giao số năm, tĩnh hay đang cuộn |
| I4 | Chữ, số năm, hình của mốc ở giữa không hiện |
| I5 | Số năm cuộn đúng một lần, đọc từ năm cũ tới năm đích |
| I6 | Chữ cũ và hình cũ mờ dần, không mất ngay |
| E1 | Mốc đổi trong 230-430ms (demo 300ms) |
| E2 | Chữ mới hiện đủ trước 1s (demo 860ms) |
| B1 | Thanh chạm dấu và dấu sáng lệch không quá 2 khung so với lúc mốc đổi; thanh không chạy lùi |
| B2 | Không gì của mốc vẽ đè lên thanh tiến độ (hình trượt vào nằm trên canvas nền giấy) |

Mọi tiêu đề mốc, gồm Những năm 2000 và Hôm nay, cùng một cỡ chữ và luôn một dòng (owner 2026-12-20: "đừng làm chữ to tới nỗi phải nhảy xuống hàng, lấy size chữ lúc trước làm mức chuẩn rồi bắt đầu cân chỉnh"): cỡ là số nhỏ hơn giữa cỡ năm trước đó (48px điện thoại dọc, 44px màn ngang, tới 92px desktop) và cỡ lớn nhất để "Những năm 2000" vừa một dòng trong mốc (12cqi của mốc, màn ngang 7,6cqi vì tiêu đề chiếm 0,64 bề ngang). Khi đổi giữa nhãn và năm, mỗi chữ trượt trong ô của chính nó.

```gherkin
Given /about/ ở 1440px
When năm 2005 vừa qua vạch 55% màn hình rồi dừng cuộn, sau đó cuộn ngược
Then các nét máy in hiện trước, từng khối màu hiện sau, cuộn ngược thì màu và nét rút lại
And mỗi nút tiến độ nằm ngang tâm năm của mốc mình ở mọi vị trí cuộn
```

### R10. CTA, marquee, hover và ảnh dưới chữ trắng

`.detail-cta#tu-van`: ảnh phủ khung có lớp tối 50%, eyebrow, `h2` hai dòng, nút mở `https://zalo.me/0949131050` ở tab mới (EN
"Talk on Zalo"), `aria-label` riêng từng trang; footer giữ `id="lien-he"`. Rule CTA chung cho CTA này, khối
"Giữ nghề" ([cảm giác cuộn R5](scroll-feel.md#r5-khối-giữ-nghề-theo-banner-cta-của-espacio)) và CTA Advertising: tiêu đề
canh giữa ở mọi bề rộng, weight 500, cỡ `--cta-title-size` (`clamp(3.2rem, 6vw, 7rem)`; CTA Advertising giữ cỡ riêng,
[R3](advertising-cta-center-parallax.md#r3-tiêu-đề-luôn-lớn-hơn-nút)); eyebrow (nếu có, About không có) ở trên, nút ở
dưới. Ở `.detail-cta#tu-van` nét chữ nhìn thấy của tiêu đề (đỉnh chữ hoa tới chân chữ dòng cuối, không tính dấu) nằm đúng tâm
khối theo chiều dọc, lệch tối đa 2px: copy là grid `1fr auto 1fr`, eyebrow và nút ở hai hàng 1fr bằng nhau, cả cụm dời
theo `--cta-title-size`. Khối "Giữ nghề" dùng chung grid và rule nút này. Nút là nhãn `.legacy-link` + `.portal-subtitle` như link "VỀ CHÚNG TÔI": 16px, viết hoa, không mũi tên, vùng chạm
44px, gạch chân 3px chạy từ trái khi hover hoặc focus. Lớp bấm `::before` của nút phủ cả khối (cắt bởi `overflow: clip`),
nên hover khối làm ảnh phóng to và gạch chân chạy ra; CTA Advertising bỏ lớp bấm, gạch chân chỉ chạy khi hover nút.
Cả khối là [khu cuối trang](site-shell.md#r14-khu-cuối-trang) (owner 2026-12-25): ảnh hiện trọn giữa navbar và footer, cách mỗi phía một `--gutter`, cao theo màn hình (trước là 600px, 496px);
cỡ tiêu đề điện thoại `min(48px, 6svh)`, màn cao tới 640px nút cách tiêu đề 1rem. Dấu chấm cuối `h2` không treo: cả dòng kể cả dấu nằm giữa khối. Dấu nằm chung text node với chữ (`data-en` gồm dấu), không tách span: span riêng thành một từ của SplitText, dòng vừa khít đẩy riêng dấu chấm xuống dòng mới (Nhà ở 390px). Dải logo khách hàng ([trang chủ R9](page-home.md#r9-closer-và-marquee-khách-hàng)) không có nút dừng, chỉ đứng khi `motion-paused` (không GSAP hoặc
reduced motion). Hover ảnh CTA (gallery: R7) dùng primitive của [trang chủ R6](page-home.md#r6-hover-ảnh-dùng-chung)
(`media-hover-zoom-trigger`, `media-hover-zoom`): chỉ chuột thật, reduced motion không zoom. Ảnh hero, portal, CTA nằm dưới chữ trắng: chưa giải mã xong
thì ảnh opacity 0 trên nền `media-loading-surface`, shade hero và lớp tối CTA ẩn; xong thì khung có
`is-media-settled` do script head gắn ([trang chủ R10](page-home.md#r10-ảnh-dưới-chữ-trắng)); `motion-fallback` và không JavaScript bỏ
cổng này. Khung ảnh nội dung (gồm gallery) có vệt sáng tới khi ảnh giải mã xong; build bọc `<picture>` ([chuẩn file ảnh](media-delivery.md#r5-chuẩn-file-ảnh)).

```gherkin
Given ảnh nền CTA /commercial/ bị trễ
When CTA vào viewport rồi ảnh tải xong
Then chữ trắng hiện ngay trên media-loading-surface, lớp tối ẩn, ảnh opacity 0 tới khi khung có is-media-settled
```

### R11. Reduced motion, fallback, không JavaScript

Reduced motion: không `motion-enabled`, không tách chữ, mọi target reveal ở trạng thái cuối; ảnh hero, ảnh About
không scale; `.detail-media img` vừa khung; marquee đứng; không Locomotive. `motion-fallback`
([shell R7](site-shell.md#r7-veil-khi-tải-trực-tiếp-fallback-và-bfcache)): `detail.js` mount settled, CSS đưa mọi target
reveal, dòng, từ về trạng thái cuối, ảnh hero About scale 1.005. Không JavaScript: chữ, ảnh hiện đủ, ảnh hero không scale.
GSAP có mà SplitText lỗi tải: chữ giữ nguyên, hiện ngay; reveal ảnh, kicker, hero vẫn chạy.

```gherkin
Given trình duyệt bật reduced motion
When tải /about/ ở 1024px và cuộn hết trang
Then không phần tử reveal nào bị ẩn, ảnh hero không scale, marquee đứng yên
```

## Giao diện và dữ liệu

| Loại | Tên | Vai trò |
| --- | --- | --- |
| DOM hook | `body[data-detail-hero-profile]` (`words-09`, `zoom-09`; `words-06` của Advertising) | Nhịp hero (R5); `detail.js` đọc |
| DOM hook | `[data-motion-hero-media]` (chỉ About), `[data-motion-hero-kicker]`, `[data-motion-hero-title]`, `.detail-hero-line-mask`, `[data-scroll-cue]` | Hero (R5) |
| DOM hook | `[data-motion-lines]`, `[data-motion-words]`, `[data-motion-*-source]`, `[data-motion-fade]`, `[data-motion-up]`, `[data-motion-media]`, `data-motion-delay`, `data-scroll-speed` | Reveal, parallax (R6) |
| DOM hook | `[data-gallery]`, `[data-gallery-track]` | Gallery (R7) |
| Class runtime | `motion-line`, `motion-word`, `is-motion-inview`, `is-dragging` | `detail.js`, `motion.js` ghi |
| Hàm public | `window.TruongThinhDetail`: `mount(container, {settled, softNavigation})`, `unmount()`, `revertSplitText()`, `rebuildSplitText()` | `motion.js` gọi; `ensureAdvertisingDependencies` thuộc Advertising |
| Data | `data-cms="hero.kicker"` | Hook cũ, `assign-slots.mjs` thay bằng `data-slot` |

## UI

Component [Hero](../../../design-system/components/Hero/README.md), [Gallery](../../../design-system/components/Gallery/README.md),
[Footer](../../../design-system/components/Footer/README.md). Motion [text](../../../design-system/motion.md#text),
[hover](../../../design-system/motion.md#hover), [parallax](../../../design-system/motion.md#smooth-scroll-và-parallax); `detail.css` đọc thời lượng, đường cong từ [token motion](../../../design-system/motion.md#token-motion). Copy và
ảnh: [hero ba route](../../../design-system/content.md#hero-ba-route-dịch-vụ), [mạch nội dung](../../../design-system/content.md#mạch-nội-dung-theo-route),
[crop](../../../design-system/content.md#crop-và-con-người). Màu, chữ, layout: [Design System](../../../design-system/README.md); ngoài hero và trang masonry, chữ và khung theo Espacio (owner 2026-11-22): tiêu đề mục 400, 64 / 56 / 48 / 40px (1200, 960, 750), đoạn 400, 24 / 20.8px, thẻ tên 500, nhãn 600, tiêu đề CTA 500 64 / 48px, line-height 1.4, khung 1500px, lề 35 / 25 / 15px.

## Kiểm tra

E2E cần preview, `BASE_URL`; `TT_E2E_*_ONLY=1` chạy một phần `pnpm qa:site` (`site.e2e.cjs`; copy hero kiểm ở soft gate).

| R | Test hoặc command |
| --- | --- |
| R1 | `static-locales.test.mjs`, `cross-browser.smoke.spec.cjs` (ba route VI); head chưa có test riêng |
| R2 | `assertPersistentNavigationContracts` (khung trang), `assertOwnerSourceBaselines` (copy hero, soft), `TT_E2E_RESIDENTIAL_HERO_ONLY`, `TT_E2E_COMMERCIAL_HERO_ONLY` (đỏ, xem Gate); thứ tự khối chưa có test |
| R3 | `TT_E2E_DETAIL_HERO_ONLY` (một cue, không chapter; đỏ, xem Gate); thứ tự khối chưa có test |
| R4 | `mobile-layout-parity.e2e.mjs --scope residential-commercial`, `home-about`; `TT_E2E_ESPACIO_TYPE_MOTION_ONLY` (soft: cỡ chữ, độ đậm); node lá, heading chưa có test |
| R5 | `TT_E2E_DETAIL_HERO_ONLY` (zoom About; zoom Advertising khi chuyển trang, mở trực tiếp thì chữ đứng yên từ khung đầu theo [shell R7](site-shell.md#r7-veil-khi-tải-trực-tiếp-fallback-và-bfcache); Residential, Commercial có slideshow và nút dừng), `TT_E2E_HERO_CONTINUITY_ONLY` (xáo, preload, crossfade), `hero-slideshow.test.mjs` (script giống trang chủ), `footer-consistency.e2e.mjs` (nút dừng không chồng CTA), hai flag hero ở R2, `TT_E2E_WHEEL_ONLY` (`.hero-slides`) |
| R6 | `TT_E2E_LOCALE_SCROLL_ONLY` (Residential), `TT_E2E_WHEEL_ONLY` (parallax About) |
| R7 | `runGalleryCheck` trong `TT_E2E_M1_ONLY` (cao, tỷ lệ, caption, kéo chuột, chấm, không zoom); `block-pages.e2e.mjs` (vuốt chậm ở 384px); `mobile-layout-parity.e2e.mjs` ca `reduced` (mục rail 10 và 18 vào đúng khung), ca `text200` và `fallback` (caption không vượt track) |
| R8 | `mobile-layout-parity.e2e.mjs`, `TT_E2E_ESPACIO_TYPE_MOTION_ONLY` (dải quy trình; soft: cỡ chữ, độ đậm) |
| R9 | `about-journey.e2e.mjs` (hành vi: ghim, bước, cuộn hai chiều; soft: px, tông, nhịp in), `about-journey-touch.e2e.mjs` (kéo theo ngón tay, quán tính, vuốt 2 cm đi một mốc ở cả màn dọc và màn ngang, dừng ở mốc gần nhất, chạm dừng rồi giữ không thành nhấn giữ, chữ rồi tới timeline, màn ngang, ra khỏi hai đầu, thanh địa chỉ, khung không rung, không đọc đường nét giữa lúc vuốt, không hiện hình vector lúc lướt về mốc), `about-journey-scrub.e2e.mjs` (tua, thanh khớp mốc, một mốc mỗi khung, kéo thì không vẽ lớp in, lớp in vẽ bằng CPU), `about-journey-text.e2e.mjs` (mọi khung hình: chữ không đè số năm, hai đoạn chữ không chồng nhau, chữ không ra trên hay dưới timeline; bước, nhảy xa, kéo giữ thanh cuộn, rời đi), `about-journey-phone.e2e.mjs`, `about-journey-motion.e2e.mjs`, `about-halftone.test.mjs`, `mobile-layout-parity.e2e.mjs --scope home-about` |
| R10 | `TT_E2E_MEDIA_FALLBACK_ONLY` (CTA Commercial, hero About; soft: mã màu nền chờ), `image-loading-frame.e2e.mjs`, `TT_E2E_P5_MEDIA_HOVER_ONLY` (hover); marquee chưa có test |
| R11 | `TT_E2E_FAILOPEN_ONLY` (Residential), `runNoScriptHeroCheck` trong `TT_E2E_M1_ONLY`, `cross-browser.smoke.spec.cjs`; `TT_E2E_REDUCED_ONLY` chưa đếm `[data-motion-*]` |

## Gate còn mở

- Gate chung, áp dụng cả ba trang: Zalo placeholder, SEO head ([trang chủ](page-home.md#gate-còn-mở)); LCP Residential ([phát hành](../shared/static-release.md#gate-còn-mở)).
- About thiếu fact: năm thành lập, câu chuyện khởi đầu, điều khoản bảo hành và hậu mãi. Owner cung cấp.
- Không chặn phát hành. Carousel `advertising-product-detail` trong `detail.js` không trang nào dùng (CSS `.detail-carousel*` đã xóa, còn mã JS với `data-masonry-carousel*`); gallery R7 dùng chung loader Swiper.
