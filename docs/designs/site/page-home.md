---
title: Trang chủ
status: live
source:
  - src/site/index.html
  - src/site/partials/portal-cards.json
  - src/site/content/client-logos.json
  - src/site/content/home-projects.json
  - scripts/site/home-projects.mjs
  - src/site/**/hero-*
  - scripts/site/hero-slides.mjs
  - src/site/assets/content/client-logos/**
  - src/site/assets/content/projects/home-*
tests:
  - tests/site/site.e2e.cjs
  - tests/site/static-locales.test.mjs
  - tests/site/client-logo-assets-contract.cjs
  - tests/site/client-logo-marquee.e2e.cjs
  - tests/site/image-loading-frame.e2e.mjs
  - tests/site/mobile-layout-parity.e2e.mjs
  - tests/site/footer-consistency.e2e.mjs
  - tests/site/hero-slideshow.test.mjs
  - tests/site/home-projects.test.mjs
  - tests/site/motion-toggle-hidden.e2e.mjs
  - tests/site/home-commitments-layout.e2e.mjs
  - tests/site/home-commitments-order.e2e.mjs
  - tests/site/soft/home-fixed-frames.e2e.mjs
  - tests/site/soft/project-strip-whole-cards.e2e.mjs
updated: 2027-01-02
---

# Trang chủ

## Mục đích

Trang chủ `/`, `/en/` (một file `src/site/index.html`) giới thiệu ba lĩnh vực, bằng chứng tay
nghề, công trình và khách hàng, rồi mời tư vấn qua Zalo. Spec giữ thứ tự section, nội dung, hero,
reveal và responsive riêng của trang chủ. Header, menu, footer, veil, scroll thuộc
[shell](site-shell.md); build và route locale thuộc [phát hành tĩnh](../shared/static-release.md); file ảnh và
vệt sáng chờ ảnh thuộc [tải ảnh](media-delivery.md).

## Hành vi

### R1. Section và nội dung

`main#noi-dung` có một `h1` (hero) và tám section theo bảng; section News và section 2 đến 5 có `h2` `.sr-only`, closer có
`h2` hiện, marquee dùng `aria-label`. Closer (CTA) luôn là section cuối của `main` (owner 2026-11-22). Sau `main` là lời mời, dùng chung với [News](news.md#r6-lời-mời-cuối-trang) và là [khu cuối trang](site-shell.md#r14-khu-cuối-trang) (owner 2026-12-25), rồi footer
([shell R10](site-shell.md#r10-floating-cta-và-footer)); cột Tone là `data-header-tone` ([shell R2](site-shell.md#r2-header-tone-thu-gọn-lockup-và-nav-desktop)).

Khoảng cách như trang chủ Espacio (owner 2026-12-13, đo lại 390 tới 1440 ngày 2026-12-14): các khối cách nhau 90px, từ 960px 60px, từ 578px 30px (`--section-gap` trên `[data-barba-namespace="home"]`); khung trong một khối (News, portal, cam kết, Trụ sở/Xưởng/Tư vấn) cách nhau 70px, từ 1200px 50px, từ 750px 30px (`--home-item-gap`); thẻ dải công trình cách nhau 70px, 50px, rồi 15px từ 750px.

| # | Section | Nội dung (VI, EN ở `data-en`) | Link | Tone |
| --- | --- | --- | --- | --- |
| 1 | `.hero#top` | Mười ảnh slideshow (tính từ HTML), `h1` "Làm chắc / Làm khác" ("Built solid / Made different", EN không dấu chấm, giống VI; bố cục theo [chữ hero](hero-typography.md)), nút dừng chuyển động, scroll cue | Cue cuộn tới khối ngay sau hero | inverse |
| News | `.home-news` | 3 bài từ set trang chủ, tự xào và đẩy ngang mỗi 8 giây ([news R4](news.md#r4-news-trên-các-trang-khác)), build chèn vào `<!-- home-news -->` | Trang từng bài | ink |
| 2 | `#dich-vu` | Ba `a.service-portal`: Không gian Nhà ở, Không gian Kinh doanh, Sản phẩm Quảng cáo, mỗi portal một phụ đề | `/residential/`, `/commercial/`, `/advertising-products/` | ink |
| 3 | `#tay-nghe` | Heritage: bốn hàng "Kinh nghiệm và / sáng tạo là / cam kết trong / Từng sản phẩm" xen bốn ảnh nhỏ | "Xem cách chúng tôi làm" tới `/about/` | ink |
| 4 | `#nang-luc` | Bốn cam kết (owner 2026-11-16), bốn `article.service-portal` không link, chữ góc dưới trái: tiêu đề Tư vấn, Sản xuất, Chất lượng, Hậu mãi (EN Consultation, Production, Quality, Aftercare), phụ đề hai dòng, nội dung; không số thứ tự; ảnh và chữ phục vụ đều nhà ở, kinh doanh, sản phẩm quảng cáo (owner 2026-11-17) | Không | ink |
| 5 | `.blk-projects`, rồi `.detail-heading#ghe-tham` + `.detail-places` | Dải công trình dùng chung (R8), PC có chuột từ 1024px thẻ 300 × 420px, gap 70px, so le 180px, dải từ gutter tới mép phải cửa sổ như Espacio (owner 2026-12-15); còn lại 200 × 300px, gap 50px, so le 120px, chỉ thẻ trọn (R8): card link sang trang công trình, dòng "Xem tất cả công trình". Sau đó `h2` một dòng, một kiểu chữ, không eyebrow như "Come and visit our kitchen showrooms" của Espacio: "Gặp chúng tôi tại văn phòng và xưởng" (owner 2026-11-22), ba thẻ như khối showroom trang kitchens của Espacio, không kicker trên thẻ (owner 2026-11-22) (ảnh cao như portal 600 / 500 / 400px, tên in hoa gạch chân khi hover, ảnh phóng khi hover): Trụ sở (chỉ địa chỉ), Xưởng (địa chỉ đang cập nhật), Tư vấn (mỗi dòng một link: Zalo, Hotline, Văn phòng, từ `contact.json`, không có mạng xã hội; owner 2026-12-26); 3 cột, từ 960px 1 cột (owner 2026-12-13); chuyển từ trang Kinh doanh (owner 2026-11-22); thẻ Trụ sở mở đúng place trên Google Maps và ghi địa chỉ theo listing (VI, EN dạng Google tự ghi; owner 2026-11-29, [PRODUCT](../../../PRODUCT.md)), thẻ Tư vấn mở Zalo | Có | ink |
| 6 | `.capability-marquee--clients` | Marquee 12 logo khách hàng (R9) | Không | ink |
| 7 | `.legacy-closer` | Banner CTA theo Espacio: ảnh xưởng toàn cảnh, `h2` "Giữ nghề / Không ngừng làm mới" (không dấu phẩy) cỡ CTA chung, mỗi dòng không xuống dòng và chỉ co khi không vừa khung ([chữ hero R1](hero-typography.md#r1-xuống-dòng-theo-chốt-của-owner)), bố cục căn giữa dùng chung CTA trang con, link "VỀ CHÚNG TÔI" sang About ([cảm giác cuộn R5](scroll-feel.md#r5-khối-giữ-nghề-theo-banner-cta-của-espacio)) | Không | inverse |
| sau | `.site-invitation.plan-cta` | "Có mặt bằng? / Mời chúng tôi đến xem" trong [mặt bằng](site-shell.md#r14-khu-cuối-trang) | "Gọi Zalo tư vấn" mở `https://zalo.me/0949131050` ở tab mới | ink |

```gherkin
Given output đã build
When mở / và đọc main
Then có một h1 và các section theo thứ tự hero, .home-news, #dich-vu, #tay-nghe, #nang-luc, .detail-places, .blk-projects, .blk-cta, marquee, closer
And portal dịch vụ đầu trỏ /residential/, phụ đề portal đầu là "Nơi tái tạo năng lượng sống"
```

### R2. Head và bản EN

Head có `title` "Trường Thịnh | Hơn 20 năm vững tay nghề" (EN "Trường Thịnh | 20+ Years of Craft"),
`meta description` VI kèm `data-en-content`, `theme-color` trắng, favicon sáng, tối, preload hai font, CSS
Locomotive chỉ từ 981px. Build chèn canonical, hreflang, `og:*` và `twitter:card` cho mọi trang chuẩn (`renderStandardPage`, `page-finish.mjs`), trang chủ thêm JSON-LD `LocalBusiness`. Build ghi `/`, `/en/` từ
cùng file ([phát hành R5](../shared/static-release.md#r5-văn-bản-song-ngữ-và-route-locale)), link nội bộ `/...`
hoặc `/` thành `/<locale>/...`. Mọi chữ, `alt`, `aria-label` có cặp EN ở node lá; nhãn nút dừng
có `data-en-aria-label`, runtime đổi theo trạng thái (R3). Đổi ngôn ngữ tại chỗ theo [shell R5](site-shell.md#r5-đổi-ngôn-ngữ-và-ghi-nhớ).

```gherkin
Given output đã build
When mở /en/
Then html có lang="en", title là "Trường Thịnh | 20+ Years of Craft", h1 là "Built solid Made different"
And portal dịch vụ đầu trỏ /en/residential/, logo header trỏ /en/
```

### R3. Hero: slideshow và nút dừng

10 ảnh nền trang trí (`aria-hidden`, `alt=""`): sảnh lễ tân tầng trệt và mặt tiền showroom có biểu tượng hình học, không chữ (3072×2048 từ PNG SeedVR2.5; màn dọc dời khung qua `focal` trong `hero-slides.json`, slide showroom `focal.x` 14% để giữ biểu tượng), sảnh có tranh ốp tường (3072×2048), và 7 ảnh A317: góc cửa sổ phòng ngủ homestay, giặt phơi nhà phố (A317-v4), thiền căn hộ, đọc sách homestay, hai phòng chơi (trẻ em nhà phố và căn hộ), thư giãn homestay. Sáu ảnh nhà ở (bếp và phòng ăn, phòng ngủ óc chó, phòng ngủ homestay, phòng khách căn hộ, bếp nhà phố, phòng khách nhà ống) thuộc [hero Nhà ở](detail-pages.md#r5-hero-và-vào-trang); Nhà ở, Kinh doanh dùng cùng slideshow này. Danh sách slide của ba hero (trang chủ, Nhà ở, Kinh doanh) nằm một chỗ ở `src/site/content/hero-slides.json` (`home`, `residential`, `commercial`; mỗi slide: `id` kebab-case không có `@`, `src` dưới `/assets/content/`, `width`, `height` khớp file thật, `altVi`, `altEn` cùng rỗng hoặc cùng có, `focal` {x, y} phần trăm, `phoneMove` `zoom-out` hoặc `pan` kèm `from`, `to` thẳng hàng ngang hoặc dọc). `scripts/site/hero-slides.mjs` kiểm dữ liệu (dừng build khi sai) rồi thay mốc `<!-- hero-slides:KEY -->` bằng `figure.hero-slide` (thêm `data-hero-move` và `style="--hero-focal-x; --hero-focal-y"`, `object-position` màn dọc đọc hai biến này), mốc `/* hero-slides-data:KEY */` bằng mảng `slides` truyền vào `preloadHero` (script head mỗi trang hero chỉ còn một dòng gọi; hàm nằm một chỗ trong `src/site/head-inline.js`), mốc `<!-- hero-order -->` bằng script xáo `hero-order-inline.js` đặt ngay sau `.hero-slides`. Trang nguồn chỉ giữ mốc. `preloadHero` giữ dòng `dataset.heroFirst = first` (`hero-slideshow.test.mjs` kiểm). Build thêm `data-hero-pan-dir` (`left`, `right`, `up`, `down`: hướng nhìn lia trên ảnh, `to.x > from.x` là `right`) cho slide `pan`, và slide `pan` lấy điểm `from` làm `object-position` màn dọc (thay `focal`). Thứ tự cả 10 slide, gồm ảnh đầu, ngẫu nhiên mỗi lần tải trang. Tải trực tiếp: script head, trước CSS, chọn ảnh đầu và preload (JXL nếu trình duyệt giải mã được, không thì WebP; `imagesrcset`, `imagesizes="100vw"`; không `fetchpriority` để khỏi tranh băng thông với CSS); script module sau `.hero-slides` (không chặn parser, chạy khi parse xong, trước `motion.js`) xáo DOM, đưa slide đó lên đầu với `is-active`, gán `src`, `srcset`, `sizes="100vw"`, `fetchpriority="high"` khớp preload nên ảnh tải một lần. Route mềm: runtime chạy lại script đó. DOM đổi theo nên z-order, `:first-child` và slide đầu của runtime khớp ảnh đang hiện. 9 ảnh sau giữ `data-src`, runtime gán `src`, `srcset` khi trình duyệt rảnh, chậm nhất 1,8s (không có `requestIdleCallback` thì 250ms). Mỗi slide zoom `1.06` về `1` trong 6,6s trên PC; trên điện thoại (`(hover: none) and (pointer: coarse)`, `window.TruongThinhEnv.phone`) slide `zoom-out` chạy `1.1` về `1`, slide `pan` chỉ tween `x` (trái, phải) hoặc `y` (lên, xuống) giữa `0` và `-pan`, `pan` = 8% chiều cao khung (`--hero-pan`, `startSlide` đặt khi slide bắt đầu; CSS nới hộp ảnh thêm `--hero-pan` theo trục lia nên mép ảnh không lọt vào khung), cùng 6,6s `sine.inOut`; `to` chỉ cho hướng, quãng luôn 8%; lia dọc làm hộp cao thêm nên `object-fit: cover` phóng ảnh ngang khoảng 1,08 lần so với khung cuối của slide thu nhỏ (chấp nhận; owner duyệt ngày 2026-11-12 ở task 5.3: 15 slide lia ngang, 10 slide thu nhỏ, không slide nào lia dọc; kiểu từng slide nằm ở `phoneMove` trong `hero-slides.json`); reduced motion không lia (hộp giữ 100%, slide `pan` chạy như `zoom-out`); giây 5 crossfade 1,6s sang slide kế, cả hai ảnh vẫn đang zoom suốt crossfade, lặp vòng, ảnh vào không nhảy scale. Trang chỉ có một ảnh hero thì ảnh đó vào và zoom như ảnh đầu, rồi đứng yên.
Slideshow và scroll cue dừng khi hero ra khỏi viewport, tab ẩn hoặc bấm `[data-motion-toggle]`: nút đổi `aria-pressed`, nhãn "Tạm dừng chuyển động" / "Tiếp tục chuyển động"
(EN "Pause motion" / "Resume motion"), dừng cả marquee (R9). Có Locomotive: `.hero-slides` parallax speed
`-2`. Hero cao `100svh`; tới 980px theo luồng chữ, tối thiểu `100svh`, cue xếp dưới tiêu đề nên chữ 200% không
đè header; màn ngang thấp (cao tới 640px, như phone xoay ngang) hero đúng một màn hình như Espacio, dòng tiêu đề tối đa 18% chiều cao màn hình (owner 2026-12-13); tới 680px tiêu đề căn trái. Nút dừng ẩn khỏi mắt ở mọi trang, chỉ hiện khi focus bằng bàn phím (Tab), nên vẫn dừng được chuyển động theo WCAG 2.2.2; chuột và chạm không bấm được (owner 2026-12-13). Khi hiện, nút nằm cột phải hero, ngay trên floating CTA đang hiện ở màn đầu
([shell R10](site-shell.md#r10-floating-cta-và-footer)): cách 16px, thẳng mép phải nút chữ; từ 750px trở xuống thẳng
trục giữa nút vuông, cách 14px. Hai nút không chồng nhau.

```gherkin
Given / ở 1440px, không reduced motion
When chờ slideshow đi hết 10 slide
Then 10 slide, gồm ảnh đầu, theo thứ tự ngẫu nhiên mỗi lần tải; ảnh đầu là ảnh đã preload, chỉ tải một lần
And mỗi lần chuyển là crossfade, scale ảnh vào không nhảy
And nút dừng không thấy được khi chưa focus
When Tab tới nút dừng chuyển động rồi bấm Enter
Then nút hiện trong lúc focus, có aria-pressed="true", slide và marquee đứng yên
```

### R4. Hero vào trang và scroll cue

Bốn `.hero-word` hiện dần theo từ, bắt đầu 0,9s sau khi trang mount, ở mọi lần vào (tải trực tiếp,
route mềm); tải trực tiếp thì chạy song song lúc veil mở ([shell R7](site-shell.md#r7-veil-khi-tải-trực-tiếp-fallback-và-bfcache)).
Tải trực tiếp: nhánh intro (giữ slide và shade ẩn trên nền đơn `#2b2c2b` tới khi title hiện xong, rồi ảnh đầu và shade mờ vào `1,6s`, kèm header intro) chạy dưới veil, thuộc timeline hero nên dừng cùng khi tab ẩn hoặc hero khuất; route
mềm bỏ nhánh này, slide đầu và shade hiện ngay lúc mount. Scroll cue "CUỘN XUỐNG" /
"SCROLL DOWN": sau 3s ký tự lần lượt hiện rồi ẩn, lặp; bấm thì cuộn tới khối ngay sau hero (News); cuộn quá 200px
thì cue mờ đi, rời thứ tự Tab.

```gherkin
Given / ở 768px, không reduced motion
When tải trực tiếp trang
Then veil phủ rồi mở, tiêu đề hiện theo từ, rồi slide đầu mờ vào sau khi title hiện xong
When cuộn xuống 300px
Then scroll cue có is-hidden và tabindex="-1"
```

### R5. Portal: chữ một dòng, cùng cỡ

Portal có link (dịch vụ) có kicker, tiêu đề, phụ đề; tiêu đề nằm giữa card
theo chiều dọc. Cỡ chữ theo bề rộng card (container query) nên ba portal cùng nhóm cùng cỡ cho từng vai
trò. Toàn site chung token chữ portal: `--portal-title-size` weight 500, `--portal-kicker-size`, `--portal-subtitle-size` weight 600; mọi portal không link trên site (cam kết trang chủ, loại hình và hạng mục trang con) là portal cam kết, không biến thể khác (owner 2026-11-22); portal cam kết theo ảnh mẫu owner 2026-11-16: chữ góc dưới trái, tiêu đề nhãn nhỏ in hoa, phụ đề lớn đúng hai dòng soạn sẵn không tự xuống dòng (không tách từ ghép), nội dung tối đa 34ch, giữ chỗ năm dòng khi các card đứng cạnh nhau để tiêu đề ngang hàng; nền dưới đậm dần tới đen 0.72. Mỗi vai trò một dòng, không tràn, cách mép card ít nhất 8px ở VI, EN, 320 tới 1920px, chữ gốc 200%;
không ép bằng `scaleX` hay `textLength`. Khung cao cố định theo mốc như Espacio (owner 2026-12-13), bề ngang theo cột, ảnh cắt quanh điểm giữ: ba cột cao 600px, tới 1200px cao 500px, từ 960px một cột cao 400px. Cam kết trang chủ bốn cột cao 600px; tới 1200px lưới 2 × 2, mọi card vuông (owner 2026-12-14), kể cả phone dọc; điện thoại ngang (tới 960px, cao tới 640px) ba portal `#dich-vu` và ba thẻ `#ghe-tham` chung một hàng (thẻ `#ghe-tham` chữ nhỏ hơn để vừa dưới header), bốn cam kết một hàng card vuông, dải công trình hé thẻ kế như phone dọc, để không khối nào chừa khoảng trống bên phải như đang né cụm nút nổi; chỉ timeline About né nút (owner 2026-12-15); mỗi card là container: đủ cao thì hiện nhãn, phụ đề và nội dung (nội dung 12px), thấp hơn thì bỏ nội dung, thấp nhất chỉ còn nhãn. Vào viewport: dòng tiêu đề trượt lên trong mask, trễ 0,3s theo vị trí cột trong hàng của chính lưới đó (trái sang phải, hàng sau bắt đầu lại từ cột đầu; lưới một cột giữ nhịp 0, 0,3s, 0,6s), phụ đề hiện sau (owner 2026-12-21: bốn cam kết hiện lần lượt trái sang phải, card #1699). Hover
hoặc focus portal dịch vụ gạch chân phụ đề.

Card cam kết của trang chủ, Residential, Commercial, About sinh từ một hàm `portalCards` (`scripts/site/blocks.mjs`): trang giữ
`section`, `h2` và khung `.service-portals`, dãy card là marker `<!-- portal-cards:NAME -->`; ảnh, alt, tiêu đề, hai dòng dẫn,
đoạn VI/EN nằm ở `src/site/partials/portal-cards.json`. Khóa slot đánh theo thứ tự card: card N có `image-N`, `title-(N+1)`,
`text-(3N-2)` tới `text-3N`.

Điện thoại ngang (tới 960px, cao tới 640px): ba portal `#dich-vu` chung một hàng nên card chỉ rộng 160 tới 260px; kicker và phụ đề
dừng ở 12.5px, sàn chữ của site, phụ đề xuống dòng cân đối thay vì nhỏ hơn (owner 2026-12-27; trước đó còn 6 tới 10px).

```gherkin
Given /en/ ở 320px, cỡ chữ gốc 200%
When đo các portal sau khi font tải xong
Then kicker, tiêu đề, phụ đề mỗi cái một dòng (cam kết: phụ đề hai dòng vừa card, chữ đáy trái), nằm trong card cách mép ít nhất 8px
And các portal cùng nhóm có cùng cỡ chữ theo vai trò, document không tràn ngang

Given / hoặc /en/ trên điện thoại ngang, 568×320 tới 932×430
When đo ba portal #dich-vu
Then kicker, phụ đề từ 12.5px, nằm trong card cách mép ít nhất 8px
```

```gherkin
Given / ở 1440px, bốn cam kết một hàng
When cuộn tới #nang-luc
Then dòng phụ đề lớn của Tư vấn, Sản xuất, Chất lượng, Hậu mãi bắt đầu trượt lên lần lượt, mỗi card sau card trước 0,3s
And ở lưới 2 × 2 (1100px, 412px) card hàng hai không bắt đầu trước card bên trái nó
```

### R6. Hover ảnh dùng chung

Portal có link là consumer của primitive hover ảnh dùng chung; portal không link không zoom ảnh khi hover (owner 2026-11-22). Primitive gồm trigger `.media-hover-zoom-trigger`, ảnh
`.media-hover-zoom`, CSS ở `style.css`). Card masonry và related Advertising không dùng ([masonry R8](advertising-masonry.md#r8-card-và-ảnh-trong-card)).
Chuột thật (`hover: hover` và `pointer: fine`) hoặc `:focus-visible` phóng ảnh trong khung; kích thước
card không đổi, ảnh bị clip; touch không giả hover. `portal-shade` (`--media-label-overlay`, đen `0.3` như Espacio) giữ nguyên độ
tối ở normal, hover, focus. Consumer không thêm transition, scale riêng. Reduced motion: không zoom.

```gherkin
Given / ở 1440px với chuột
When hover lần lượt các portal có link
Then ảnh đạt scale 1.15 sau 600ms ease-out, kích thước card không đổi, màu portal-shade không đổi
When bật reduced motion
Then ảnh không còn transform hay transition
```

### R7. Heritage montage

Bốn hàng chữ hoa cỡ display; mỗi hàng gồm từ, ảnh nhỏ, từ; hàng căn giữa, trái, phải, giữa. Ảnh sáng tạo dùng A380-v4: người thiết kế phác thảo tủ trưng bày mỹ phẩm lấy cảm hứng từ lá cọ cạnh bảng vật liệu. Từ 681px chữ
nối (và, là, trong, từng; EN and, are, to, every) còn nửa cỡ (`.heritage-text--minor`) và cách ảnh bằng
margin ảnh như từ khóa; tới 680px mọi chữ cùng cỡ. Từ 981px hàng trái và phải lệch ra mép gutter. Khi vào
viewport, chữ trong mask trượt lên, từ thứ hai của hàng trễ 0,3s; ảnh phóng nhẹ và hiện sau. Hàng dài hơn
khung xuống dòng thay vì tràn mép trái; tới 980px từ dài còn ngắt. Riêng hàng EN "our commitment ... to" từ 681px
thu cỡ chữ còn `min(7.6vw, 6.25rem)` để chữ, ảnh sợi dây và "to" nằm một dòng như bản VI (owner 2026-12-27).
Tới 680px cỡ chữ `6.5vw` (bằng motto Espacio cùng bề rộng) nên mỗi hàng nằm trên một dòng;
section không có padding dọc riêng nên khoảng trên và dưới chỉ bằng `section-gap`, link cách chữ 2rem.
Ảnh tính theo em của hàng (1.875em x 1.44em, giữ tỉ lệ chữ/ảnh như PC 1440px), cách chữ bằng `column-gap`
0.15em nên ảnh đầu dòng thẳng mép trái. Từ 681 tới 1299px các hàng cách thêm 0.2em, riêng 981-1279px hàng
1 và 2 dịch ngang (`translate`). Ở mọi bề rộng, mực ký tự nằm trong cột của ảnh dòng kề (cả dấu tiếng Việt)
cách ảnh ít nhất `max(0.1em, 6px)` ở vị trí cuối sau animation; thiếu thì `fitHeritageGaps` (`motion.js`)
chỉ giãn đúng cặp dòng đó (margin hàng dưới, hoặc `row-gap` với dòng wrap cùng hàng), chạy lại khi tải
trang, đổi bề rộng, đổi ngôn ngữ. Link "Xem cách chúng tôi làm" có mũi tên trượt khi hover.

```gherkin
Given / ở 390px
When cuộn tới #tay-nghe
Then bốn hàng hiện đủ chữ và ảnh, chữ không bị cắt, document không tràn ngang
And chữ cỡ khoảng 25.4px, mỗi hàng một dòng, khoảng từ section trước tới chữ và từ link tới section sau đều 30px
And ảnh khoảng 48x37px, không đè lên mực chữ của dòng nào
And ở /en/ từ 681px, hàng "our commitment ... to" nằm một dòng
And ở 1185px sau animation, móc chữ Ẩ cách đáy ảnh sợi dây ít nhất 10px
```

### R8. Dải công trình

`#du-an` cũ (rail ảnh không bấm được) được thay bằng dải công trình dùng chung với Residential, Commercial (owner 2026-11-16): block `project-slider` và `cta-arrow` của `scripts/site/blocks.mjs`, cùng markup, CSS, motion như dải cuối trang Nhà ở ([projects R1](projects.md), [Blocks](../../../design-system/components/Blocks/README.md)). Mỗi card là link sang trang công trình, ảnh là cover của công trình, tên chữ hoa dưới ảnh; dòng mũi tên "Xem tất cả công trình" (EN "See all projects") dẫn tới `/projects/`. Mọi dải công trình trên site (trang chủ, Nhà ở, Kinh doanh, "Công trình khác" ở trang công trình) dùng một bố cục trên PC có chuột từ 1024px, theo khối dự án trang chủ Espacio (owner 2026-12-15: "UI dạng này dùng chung hết cho toàn site"; đo 1100, 1280, 1440, 1920): thẻ đầu cách mép cửa sổ đúng gutter (35px, tới 1200px 25px) ở mọi bề rộng, dải ra khỏi khung 1500px và chạy tới mép phải cửa sổ nên thẻ cuối trong màn bị cắt như Espacio (thay quy tắc "không cắt" của owner 2026-12-14 trên PC), thẻ 300 × 420px, gap 70px, thẻ chẵn thấp 180px; tới 1200px thẻ 300 × 400px, gap 50px, thấp 120px. Bố cục PC là một rule chung cho mọi trang; điện thoại và tablet cảm ứng giữ rule riêng của từng trang (owner 2026-12-19: việc này chỉ chạm PC). Màn cảm ứng và từ 1023px trở xuống trên trang chủ, Nhà ở, Kinh doanh: card cỡ cố định 200 × 300px, gap 50px từ 751px, thẻ chẵn thấp 120px, dải rộng đúng số thẻ trọn vừa khung nên không thẻ nào bị cắt ở mép (owner 2026-12-14); phone giữ phần thẻ kế ló ra làm gợi ý vuốt. Dải vuốt, cuộn ngang để xem tiếp. Nguồn duy nhất là `src/site/content/home-projects.json`: mảng 3 tới 5 id công trình có trong `projects.json` (hiện 5; mọi dải công trình hiện 5 thẻ như Espacio, owner 2026-12-19: bỏ thẻ Homestay nhà gỗ ven sông khỏi trang chủ, trang công trình đó vẫn giữ), không trùng, theo thứ tự hiển thị; `validateHomeProjects` (`scripts/site/home-projects.mjs`) kiểm trong build và content-contract, dữ liệu sai thì build dừng. Build thay `<!-- project-strip -->` trong `index.html`.

CMS chọn được cho từng thẻ của dải trang chủ một ảnh khác của chính công trình đó, kèm vùng cắt 5:7 (owner 2026-12-28): `home-projects.json` khi đó là `{ ids, photos }`, `photos` theo id công trình; thẻ không có trong `photos` hiện ảnh bìa. Ảnh này chỉ đổi dải trang chủ, không đổi trang công trình, danh sách hay dải khác. Lưu từ CMS phải đúng 5 công trình.

```gherkin
Given / ở 390px
When vuốt ngang dải công trình
Then track dừng ở từng card, mọi card tới được, bấm card mở trang công trình đó
Given home-projects.json có id không có trong projects.json
When chạy pnpm prepare:site
Then build dừng với lỗi "home-projects data invalid"
```

### R9. Closer và marquee khách hàng

Closer: ảnh xưởng phủ khung có shade; `h2` hai dòng trượt lên trong mask khi vào viewport, nhãn
hiện sau; hover zoom ảnh nhẹ; tới 980px khung cao 400px, chữ ngắt dòng trong khung.

Marquee: khung `<section>` ở `partials/client-logos.html` (mốc `<!-- shell:client-logos -->`, [Shell R1](site-shell.md#r1-markup-chung-và-thứ-tự-lớp)); build sinh hai nhóm logo từ `content/client-logos.json` tại mốc `<!-- client-logos -->` (`scripts/site/client-logos.mjs`; file chỉ build, test đọc, không ra output). Danh sách rỗng thì không có section; thiếu mốc thì build dừng.
Hai nhóm 12 logo giống hệt, nhóm sau `aria-hidden`, `alt=""`; thứ tự, tên, file theo `client-logos.json`. CMS thêm, đổi, gỡ được logo, còn ít nhất 6 (owner 2026-12-28). Logo luôn là `<img>`, không nhúng SVG nội tuyến. Logo tải `eager`, không vệt sáng.
Track chạy CSS `client-logo-marquee` lặp, không lộ mép nối, chỉ chạy (`is-running`) khi trong viewport,
tab hiện và chuyển động không bị dừng (R3). Reduced motion: đứng yên ở nhóm đầu.

```gherkin
Given / ở 1440px
When cuộn tới marquee
Then track có is-running, mỗi nhóm 12 logo, khe giữa hai nhóm lệch tối đa 0,5px ở mọi pha
```

### R10. Ảnh dưới chữ trắng

Hero, portal, closer đặt chữ trắng trên ảnh. Ảnh chưa giải mã xong: khung nền `media-loading-surface`,
chữ trắng vẫn hiện, ảnh opacity 0, shade ẩn; tải và giải mã xong, script head thêm `is-media-settled` lên khung
([tải ảnh R6](media-delivery.md#r6-vệt-sáng-chờ-ảnh-tĩnh)), ảnh và shade hiện, không chờ `motion.js`. Ảnh lỗi: shade vẫn ẩn;
`motion-fallback` bỏ cổng này. Khung ảnh nội dung có vệt sáng tới khi ảnh giải mã xong (trừ
marquee, [tải ảnh R6](media-delivery.md#r6-vệt-sáng-chờ-ảnh-tĩnh)); build bọc `<picture>` AVIF, `srcset` ([chuẩn file ảnh](media-delivery.md#r5-chuẩn-file-ảnh)).

```gherkin
Given ảnh portal đầu của #dich-vu bị trễ
When portal vào viewport
Then nền portal là #2b2c2b, chữ trắng hiện, ảnh opacity 0, shade ẩn
When ảnh tải xong
Then khung portal có is-media-settled, ảnh và shade hiện
```

### R11. Đổi ngôn ngữ chạy lại trang

Đổi ngôn ngữ tải lại trang đích như F5 ([site-shell R5](site-shell.md#r5-đổi-ngôn-ngữ-và-ghi-nhớ)): về đầu
trang, hero và mọi entrance chạy lại như lần tải đầu (owner 2026-11-08).

```gherkin
Given / đang xem #nang-luc
When mở menu và chọn EN
Then /en/ tải lại ở đầu trang, hero chạy intro như F5
```

### R12. Reduced motion, fallback, không JavaScript

Reduced motion: chỉ slide đầu (slide khác `display: none`), không zoom, word fade, reveal (chữ, ảnh ở
trạng thái cuối), nút dừng `hidden`, scroll cue tĩnh, marquee và hover zoom tắt. `motion-fallback`
([shell R7](site-shell.md#r7-veil-khi-tải-trực-tiếp-fallback-và-bfcache)): slide active và mọi target
reveal ở trạng thái cuối, không slideshow, nút dừng ẩn. Không JavaScript: hero, chữ hiện; không slide nào nhận `src`,
`.hero-slides` hiện nền cố định `sanh-le-tan-tranh-tuong-den.webp` qua `@media (scripting: none)`.

```gherkin
Given trình duyệt bật reduced motion
When tải / ở 1024px
Then không phần tử reveal nào bị ẩn, slide đầu hiện ngay, nút dừng ẩn, marquee không chạy
```

## Giao diện và dữ liệu

| Loại | Tên | Vai trò |
| --- | --- | --- |
| DOM hook | `.hero[data-hero-intro]`, `.hero-slide[data-slide]`, `img[data-src]`, `.hero-word`, `.hero-shade`, `[data-motion-toggle]`, `[data-scroll-cue]`, `[data-scroll-cue-label]` | Hero, nút dừng, scroll cue (R3, R4); `motion.js` đọc |
| DOM hook | `.service-portal`, `.portal-line`, `.portal-title__quiet`, `.portal-title__strong`, `.portal-title-mask`, `.portal-subtitle`, `.media-hover-zoom-trigger`, `.media-hover-zoom` | Portal và hover chung (R5, R6) |
| DOM hook | `.heritage-text > .heritage-line`, `.heritage-line--delay`, `.heritage-image`, `.blk-projects__track`, `.legacy-copy`, `.client-logo-marquee__track`, `__group` | Reveal, rail, marquee |
| Class runtime | `is-active`, `is-inview`, `is-subtitle-inview`, `is-running`, `is-hidden` (cue), `motion-paused` (body) | `motion.js` ghi |
| Data | `src/site/content/client-logos.json`, `content/home-projects.json`, `content/hero-slides.json` | 12 logo: id, tên, file, viewBox, thứ tự; id công trình của dải (R8); slide ba hero (R3); build và test đọc |
| Hàm | `mountPageMotion`, `hydrateDeferredHeroImages`, `fitHeritageGaps` (R7) trong `motion.js` | Nội bộ, không export |

## UI

Component [Hero](../../../design-system/components/Hero/README.md), [Khối công trình](../../../design-system/components/Blocks/README.md),
[Footer](../../../design-system/components/Footer/README.md) (lời mời). Motion [trang chủ](../../../design-system/motion.md#text),
[hover](../../../design-system/motion.md#hover), [parallax](../../../design-system/motion.md#smooth-scroll-và-parallax).
Mạch nội dung và ảnh: [Content](../../../design-system/content.md#mạch-nội-dung-theo-route),
[crop](../../../design-system/content.md#crop-và-con-người). Màu, chữ, layout: [Design System](../../../design-system/README.md).

## Kiểm tra

E2E cần preview và `BASE_URL`; `TT_E2E_*_ONLY=1` chạy một phần `pnpm qa:site` (`site.e2e.cjs`).

| R | Test hoặc command |
| --- | --- |
| R1 | `TT_E2E_PORTAL_ONLY` (số portal, ảnh portal Advertising); smoke `pnpm qa:site`; thứ tự section và một `h1` chưa có test riêng |
| R2 | `static-locales.test.mjs`; `TT_E2E_HERO_INTRO_ONLY` (chữ hero VI, EN) |
| R3 | `TT_E2E_HERO_CONTINUITY_ONLY` (ảnh đầu khác slide 0, thứ tự xáo, preload khớp ảnh đầu với `Math.random` stub), `hero-slideshow.test.mjs` (Nhà ở, Kinh doanh cùng script), `TT_E2E_WHEEL_ONLY` (parallax hero); `footer-consistency.e2e.mjs` (nút dừng không chồng floating CTA, 320×568 tới 1440×900); bấm nút dừng chưa có test |
| R4 | `TT_E2E_HERO_INTRO_ONLY`, `TT_E2E_SCROLL_CUE_ONLY` (đích khi bấm cue chưa có test) |
| R5 | `TT_E2E_PORTAL_ONLY` (14 bề rộng × VI, EN, chữ 200%); `hero-typography.e2e.mjs` (điện thoại ngang: chữ nằm trong card; soft: từ 12.5px); `home-commitments-order.e2e.mjs` (cam kết bắt đầu hiện trái sang phải trong từng hàng) |
| R6 | `TT_E2E_P5_MEDIA_HOVER_ONLY` (portal và gallery, duo, CTA ba trang con) |
| R7 | `mobile-layout-parity.e2e.mjs` (chữ không cắt); `hero-typography.e2e.mjs` (clip-path không cắt nét bốn chữ nối `.heritage-text--minor`, 390 tới 1440px, VI và EN; mỗi hàng một dòng từ 681px); khoảng thở ảnh chưa có test |
| R8 | `home-projects.test.mjs` (validate, card link VI/EN, dòng xem tất cả), `project-strip-whole-cards.e2e.mjs` (PC 1024 tới 1920: biên, cỡ thẻ, gap, so le, dải tới mép phải; tới 1023px không thẻ nào bị cắt), `home-fixed-frames.e2e.mjs` (cỡ thẻ), `TT_E2E_WHEEL_ONLY` (dải), `mobile-layout-parity.e2e.mjs` (control trong rail tới được) |
| R9 | `pnpm qa:client-assets`, `client-logo-marquee.e2e.cjs` (hai nhóm 12 logo, không tràn ngang, mọi pha phủ kín màn); `is-running` và khe nối 0,5px chưa có test |
| R10 | `TT_E2E_MEDIA_FALLBACK_ONLY` (hero, hero reduced, portal, closer; soft: mã màu nền chờ), `image-loading-frame.e2e.mjs` |
| R11 | `TT_E2E_FRAGMENT_ONLY`, `TT_E2E_LOCALE_MODES_ONLY` (kiểm trên Residential) |
| R12 | `TT_E2E_REDUCED_ONLY`, `TT_E2E_HERO_INTRO_ONLY` (ca reduced), `client-logo-marquee.e2e.cjs` (reduced) |

## Gate còn mở

- Owner chưa nghiệm thu trên máy mình hover, overlay, chữ portal, ảnh portal Advertising, hero,
  heritage; khoảng thở dọc của ảnh heritage ở mọi breakpoint (intent owner) chưa có test. Owner, main.
- Cache hit: tải lại, ảnh lazy `home-residential-kitchen` ở mép màn hình chưa xong trong 2 frame; chưa xác nhận vệt sáng có lóe. Main đo lại.
- Lời mời và floating CTA trỏ Zalo `https://zalo.me/0949131050`, cùng số hotline ([PRODUCT](../../../PRODUCT.md)).
- Giữ media khi vào thẳng: code giữ `1s` (`introOffset` trong `motion.js`) để title reveal xong trước khi ảnh hiện.
  [CẦN LÀM RÕ: giữ `1s` hay `2.6s`?] Owner.
