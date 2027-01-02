---
title: Shell website
status: live
source:
  - src/site/motion.js
  - src/site/style.css
  - src/site/assets/brand/**
  - scripts/site/sync-site-menu.mjs
  - scripts/site/page-source.mjs
  - scripts/site/shell.mjs
  - src/site/partials/**
  - src/site/head-inline.js
  - src/site/masonry/first-paint.mjs
  - src/site/masonry/detail-frame.mjs
tests:
  - tests/site/site.e2e.cjs
  - tests/site/shared-header-*.mjs
  - tests/site/menu-reference-parity.e2e.mjs
  - tests/site/scrollbar-parity.e2e.mjs
  - tests/site/shell-stability.e2e.mjs
  - tests/site/footer-consistency.e2e.mjs
  - tests/site/mobile-*.mjs
  - tests/site/cross-browser.smoke.spec.cjs
  - tests/site/soft/logo-route-crossfade.e2e.mjs
  - tests/site/advertising-route-preload.e2e.mjs
  - tests/site/reduced-motion-live.e2e.mjs
  - tests/site/route-veil-header.e2e.mjs
  - tests/site/route-header-state.e2e.mjs
  - tests/site/projects-back-scroll.e2e.mjs
  - tests/site/back-forward.e2e.mjs
  - tests/site/phone-header-scroll.e2e.mjs
  - tests/site/header-reel.e2e.mjs
  - tests/site/soft/header-reel.e2e.mjs
  - tests/site/header-tap-glide.e2e.mjs
  - tests/site/route-early-navigation.e2e.mjs
  - tests/site/bfcache-restore.e2e.mjs
  - tests/site/leave-back-scroll.e2e.mjs
  - tests/site/soft/zalo-disc-size.e2e.mjs
updated: 2027-01-02
---

# Shell website

## Mục đích

Shell là phần chung của năm trang VI/EN: header, brand lockup, full menu, footer, floating CTA, đổi ngôn ngữ, route veil, smooth scroll, scrollbar, layout mobile toàn site (`src/site/motion.js`, `src/site/style.css`). Markup shell chỉ có một bản trong `src/site/partials/` (R1); file HTML, motion nội dung trang và Advertising thuộc spec trang; build, vendor thuộc [phát hành tĩnh](../shared/static-release.md). Spec con của shell: [cảm giác cuộn](scroll-feel.md), [header đi theo ngón tay](phone-header-scroll.md), [logo đổi màu khi chuyển trang](logo-route-crossfade.md), [mở trực tiếp giống chuyển trang](first-load-parity.md), [chữ hero](hero-typography.md).

## Hành vi

### R1. Markup chung và thứ tự lớp

Mỗi trang có `header.site-header[data-site-header]` (link `#header-logo.brand` chứa `svg.brand-lockup` inline, `nav#header-menu-items` ba link, nút `[data-menu-open]`), `.route-veil`, `a.floating-cta`, `dialog#site-menu` có nút `[data-menu-close]`, và footer trong container Barba. Markup này nằm một bản trong `src/site/partials/` (`head.html` charset, viewport, theme-color, favicon và font preload, `boot.html` script khởi động, `styles.html` stylesheet, `route-veil.html`, `header.html`, `floating-cta.html`, `menu.html`, `footer.html`, `scripts.html` script cuối trang; ngoài khung, `client-logos.html` là dải logo khách hàng dùng chung, [trang chủ R9](page-home.md#r9-closer-và-marquee-khách-hàng); `editorial-digits.html` là sprite chữ số của dải quy trình, [ba trang con R8](detail-pages.md#r8-dải-quy-trình-portal-loại-hình)). 6 trang nguồn chỉ giữ mốc `<!-- shell:<tên> -->`; mốc `shell:chrome` mở ra liền route veil, header, floating CTA và menu; `renderShell` (`scripts/site/shell.mjs`, gọi trong `readPageSource`) thay mốc bằng partial lúc build và điền tham số của trang từ bảng `SHELL_PAGES`: nhãn navbar, chữ `sr-only` của logo, chữ và nhãn nút Zalo nổi, route hai link đổi ngôn ngữ, tiền tố id sprite chữ số (`digitPrefix`), script thêm (Advertising thêm masonry, lazysizes sau SplitText). Title, description, script hero, thẻ `<body>` và `<style>` riêng vẫn ở trang. Thứ tự script giữ nguyên vì script khởi động theo dõi lỗi tải `motion.js`. Thiếu header, veil, menu hoặc hai nút thì `motion.js` dừng trước khi claim nên trang vào fallback (R7). Lớp từ trên xuống: menu (top layer), thumb `.c-scrollbar`, header, route veil, floating CTA, nội dung. Header, floating CTA và menu tồn tại qua route mềm (R6). Toàn site, media (`img`, `picture`, `video`, `canvas`, `svg`) không bôi đen khi kéo, nhấp đúp, Ctrl+A hay giữ lâu, không kéo ra ảnh ma, không mở menu ảnh trên phone: một khối `:where(...)` specificity 0 cạnh `::selection` trong `style.css`; chữ quanh media vẫn chọn được.

```gherkin
Given trang 1440px đã cuộn, header và floating CTA đang hiện
When mở full menu rồi đóng
Then lúc mở menu phủ header, scrollbar và CTA; sau khi đóng thumb scrollbar nằm trên header
```

### R2. Header: tone, thu gọn, lockup và nav desktop

Cuộn quá 100px thì header `is-collapsed`: nền trắng và viền quét từ logo ra hết navbar sau một mép nghiêng song song các dải của mark; cuộn về (hoặc bấm logo) thì nền thu lại về logo. Mép tới đâu thì mark, chữ, nav và hamburger đổi màu đúng tới đó, mark không lật; cỡ logo, nav và nền đổi trong cùng lượt `0.24s` tới `0.45s` theo tốc độ cuộn, hai chiều cùng nhịp, mép đi chậm qua cụm logo, qua khỏi một đoạn thì nhanh dần, đổi hướng giữa chừng thì đi ngược từ chỗ đang đứng, nền không chớp (owner 2026-12-24, [Brand](../../../design-system/brand.md#motion)). Màn cảm ứng quét như PC, header giữ một cỡ. Trên PC chỉ trang có hero là hình quét nền ([bảng R3](#r3-header-trôi-theo-trang)); trang nền trắng bỏ vệt chạy ngang: logo, nav co giãn cùng nhịp, nền trắng đổi ngay, viền dưới crossfade tại chỗ. Header đang ở ngoài màn hình thì đổi cỡ ngay, không hiệu ứng, rồi vào màn hình ở cỡ lớn (owner 2026-12-26: "ko có motion kiểu line chạy ngang", "giữ như hiện tại chỉ viền là crossfade"). Lớp quét `.header-reel` là bản sao header `inert`, `aria-hidden`, chỉ có trong lúc chạy; lúc nghỉ nền là `is-surface` vẽ ở `::before`. Bấm chuyển trang giữa lượt thì lượt quét chạy nốt ([logo đổi màu R5](logo-route-crossfade.md#r5-chuyển-giữa-chừng)). Reduced motion đổi ngay. Header ink khi thu gọn, khi veil
chuyển route đang phủ kín, hoặc khi section dưới điểm dò `scrollY + min(80px, 12% chiều cao cửa sổ)` có
`data-header-tone="ink"`; còn lại trắng. Màu chữ, hamburger đổi ngay, không tween. Đổi cỡ header khi chuyển trang thì lockup chạy FLIP scale; màu mark theo
[state machine](../../../design-system/brand.md#state-machine-màu) (class `is-brand-*`). Nav desktop
ẩn (`is-space-hidden`, `inert`, `aria-hidden`) khi breakpoint ẩn danh sách (≤750px), khi xuống
dòng, bị cắt hoặc chạm logo, nút menu; đo lại khi resize, đổi ngôn ngữ, font tải xong.

```gherkin
Given /en/residential/ ở 920px, ba link nav không vừa một dòng
When trang đo layout
Then nav có inert và aria-hidden, header một hàng, logo và nút menu vẫn hiện
```

### R3. Header trôi theo trang

Owner 2026-12-26: "trên pc, các trang mà có hero là hình thì user cuộn tới lúc navbar chạm vào biên dưới của hình -> navbar trôi theo hình và collapse. Với các trang khác, làm navbar có
hành vi như các trang dạng" trang mẫu Advertising "nhưng vẫn giư 2 state navbar lớn và nhỏ"; thu nhỏ: "Nhỏ ngay khi cuộn". Thay vùng giữa và mốc 150px cũ.

Trên máy có chuột, header trôi theo trang như nội dung (`translateY`, `is-scroll-away`, không transition; [motion](../../../design-system/motion.md#shell)); trôi hết chiều cao thì `is-hidden`:

| Trang | Thu nhỏ (`is-collapsed`) | Bắt đầu trôi |
| --- | --- | --- |
| Hero là hình (`.hero` có `.hero-slides` hoặc `.hero-photo`: trang chủ, Nhà ở, Kinh doanh, Giới thiệu, chi tiết công trình) | Ngay khi cuộn xuống quá 4px, đứng yên trên hình; cuộn lên còn cách đầu trang 100px thì lớn lại, đang ở giữa mà cuộn xuống 4px thì lại nhỏ (owner 2026-12-26) | Cạnh dưới hình chạm cạnh dưới header, rồi đi cùng hình |
| Trang khác (Tin tức, Công trình, Sản phẩm quảng cáo, Bảo mật) | Quá 100px (R2) | Ngay từ đầu trang |
| Chi tiết Advertising (`body.is-detail`) | Luôn thu nhỏ | Ngay từ đầu trang (owner 2026-11-23) |

Đang khuất một phần mà chuột hay focus gọi ra, hoặc thôi gọi, thì header trượt tới chỗ mới bằng transition `1s` như khi đã khuất, không nhảy (owner 2026-12-26: "expand, collapse của nó phải mượt"); trượt xong lại đi cùng trang.
Đã khuất thì chỉ trượt vào lại, ở dạng nhỏ, khi chuột thật (`any-hover: hover` và `any-pointer: fine`) lên vùng 350px trên cùng màn hình, khi focus trong header, hoặc ở cuối trang: đỉnh
[khu cuối trang](#r14-khu-cuối-trang) chạm đỉnh màn hình; trang không có khu cuối thì còn `1.25 × viewport`. Cuộn lên giữa trang không làm hiện (owner 2026-11-22). Mốc cạnh dưới hình và khu cuối đo khi layout
đổi (`measurePageEnd`), không đo mỗi khung hình. Menu mở thì header giữ nguyên; trang về từ bfcache giữ header như lúc rời, kể cả đang ẩn vì cuộn (card #1658); đang chuyển route thì header hiện, trừ khi lúc
bấm header đang ẩn vì cuộn: header giữ ẩn tới khi veil mở rồi trượt vào ([logo đổi màu R7](logo-route-crossfade.md#r7-cụm-logo-luôn-hiện-trên-veil), theo Espacio, owner 2026-12-14). Màn cảm ứng
(`(hover: none) and (pointer: coarse)`, mọi cỡ) và máy không có chuột không theo R3: header luôn hiện, logo đưa về đầu trang rồi về trang chủ ([header cảm ứng](phone-header-scroll.md), owner 2026-11-29).

```gherkin
Given trang chủ hoặc Nhà ở ở 1440×900 với chuột
When cuộn 30px
Then header nhỏ lại và đứng yên trên hình
When cuộn xuống 400px rồi lên 90px
Then header lớn lại, không chờ tới sát đầu trang
When cuộn tới khi hình chỉ còn 40px trên màn hình
Then header lệch lên, cạnh dưới trùng cạnh dưới hình; hình khuất hẳn thì header cũng khuất

Given Tin tức ở 1440×900 với chuột
When cuộn 30px rồi 200px
Then header lệch đúng 30px cùng trang, rồi khuất hẳn; cuộn lên giữa trang vẫn khuất
When đưa chuột lên mép trên màn hình, hoặc cuộn tới cuối trang
Then header nhỏ trượt vào; về đầu trang thì header lớn lại

Given /advertising-products/p/signage-raised-letters-33/ trên điện thoại
When cuộn 600px
Then header vẫn hiện đủ
```

### R4. Full menu

`[data-menu-open]` gọi `showModal`, thêm `body.menu-open` (khóa cuộn nền), `aria-expanded`, dừng
smooth scroll, chạy timeline mở (dựng một lần theo từng lát nhỏ lúc rảnh, không lát nào quá 50ms; mở menu khi chưa dựng xong thì dựng nốt ngay; mỗi lần mở chỉ chạy lại), thu nhỏ trang phía sau (`will-change: transform`, gỡ khi đóng xong) rồi focus nút đóng. Escape hoặc
`[data-menu-close]` trả trang ngay như Espacio (owner 2026-12-24): dialog chuyển sang không modal và `inert`, smooth scroll chạy lại, giữ vị trí cuộn, focus
về nút mở, phát `site:menu-closed`, trong lúc timeline chạy ngược phía trên rồi dialog đóng; bấm nút mở khi menu đang đóng thì timeline quay lại từ chỗ đang dừng. Chuyển route thì dialog giữ modal tới khi veil kín. Tween treo thì đóng sau 1,75s. Chữ menu vào khi shutter còn đang phủ, đúng mốc của Espacio ([Full menu](../../../design-system/motion.md#full-menu)). Không
mở khi route đang chạy; reduced motion hoặc thiếu GSAP: trạng thái cuối ngay. Menu có brand, hai link ngôn
ngữ `[data-language-option]` (R5; header không có toggle ngôn ngữ riêng), CTA Zalo `.menu-appointment` (cùng href floating CTA, trước nút đóng), sáu nhóm link (số, tiêu đề lớn một dòng, mục con), cột 3/2/1 (PC ba trên, ba dưới), vùng link cuộn riêng.
Thanh cuộn của menu chỉ hiện khi các nhóm không vừa màn hình (`overflow-y: auto`, owner 2026-12-24; trước đó luôn có thanh, trên Windows còn trơ hai mũi tên ▲▼).
Nav dựng lúc build (`page-source.mjs`, `fillPageSource`; `sync-site-menu.mjs`, `readPageSource` đọc file) từ `content/menu.json` vào đầu ra, thay mốc `<!-- menu-nav -->` và `<!-- desktop-nav -->` của 6 trang nguồn (nguồn không giữ markup menu; mọi script đọc trang nguồn đi qua `readPageSource`; CMS sửa menu bằng cách sửa `menu.json`): 01 Nhà ở, 02 Kinh doanh (trang mảng, rồi Công trình lọc theo `PROJECT_TYPES`), 03 Công trình (rồi công trình tiêu biểu), 04 Quảng cáo (rồi 5 nhóm sản phẩm), 05 Tin tức ("Tất cả tin tức" rồi 3 bài mới nhất theo `published`, build tự lấy nên bài mới tự lên đầu, owner 2026-12-26), 06 Về chúng tôi (tiêu đề dẫn trang Giới thiệu, thay chữ "Liên hệ", owner 2026-12-27; mục con là mạng xã hội từ `contact.json`; chưa có link thì `aria-disabled` như footer); nhóm và mục con đọc từ `menu.json` ([nội dung CMS R7](../cms/cms-content.md#r7-menu-liên-hệ-và-cta)). Cùng script dựng navbar `.desktop-nav` (mốc `<!-- desktop-nav -->`): bốn nhóm đầu, tên theo `aria` của nhóm (không có thì `title`): Nhà ở, Kinh doanh, Công trình, Quảng cáo; trang Công trình gạch chân mục Công trình. Click link thường: menu reverse
cùng veil phủ, đóng khi veil kín và chữ menu hết, đi route. Dialog đóng dùng `display: none` mặc định của `dialog` để Layout đầu trang bỏ qua menu (`content-visibility: hidden`
làm Chromium crash khi đóng menu lúc `motion.js` lỗi).

Menu mở giữ một entry history riêng cùng URL, như viewer ảnh, nên Back đóng menu trước và trang đứng yên; Back lần nữa mới rời trang (owner 2026-12-27).
Đóng bằng cách khác, bấm link hay đổi ngôn ngữ thì entry đó được gỡ trước (`dropMenuEntry`), link đi từ entry của trang, nên không lượt Back nào bị trống;
entry đã gỡ còn nằm phía Forward tới khi khách đi trang khác, như viewer ảnh.
Mở bằng tay thì nút đóng nhận focus nhưng không vẽ vòng focus (`data-focus-quiet`); bấm một phím là vòng trở lại, mở bằng bàn phím vẫn có vòng (owner 2026-12-27).

```gherkin
Given trang 390px đã cuộn tới giữa
When mở menu, vuốt trong vùng link, rồi nhấn Escape
Then nền không cuộn theo, Tab chỉ đi trong menu; đóng xong vị trí cuộn giữ, focus về nút mở

Given từ / sang /privacy/ bằng route mềm, điện thoại hoặc PC, menu đang mở
When nhấn Back, rồi Back lần nữa
Then lần đầu menu đóng, trang và vị trí cuộn giữ nguyên; lần hai về /
And mở menu rồi bấm link Nhà ở thì Back về /privacy/, Back nữa về /
```

### R5. Đổi ngôn ngữ và ghi nhớ

Click thường vào `[data-language-option]`: ẩn cả header ngay (không lộ chữ ngôn ngữ cũ, owner 2026-11-10), đóng menu, veil phủ như R6, lưu `localStorage['tt-lang']` rồi
`location.replace` sang `/<locale>/...` giữ query, bỏ hash (không thêm entry). Trang đích tải lại từ đầu như F5
(owner 2026-11-08): cuộn về đầu, veil mở, intro và mọi motion chạy lại. Trang cụm, sản phẩm Advertising, chi
tiết công trình, News dùng link ngôn ngữ để đúng slug của locale đích. Khi tải, locale theo `data-route-locale`,
thiếu thì theo `tt-lang`. Fallback (R7) đổi ngôn ngữ bằng `location.assign`, lưu vị trí cuộn vào
`sessionStorage`, khôi phục khi tải.

```gherkin
Given /residential/ đã cuộn 1200px
When mở menu và chọn EN
Then URL thành /en/residential/, vị trí trong history không đổi (Back về trang trước đó), trang tải lại ở đầu với intro như F5, reload vẫn là EN
```

### R6. Route mềm và click trong shell

Barba (transition `persistent-shell`, timeout 15s) xử lý link nội bộ. Điều hướng native khi: chọn ngôn
ngữ, khác origin, path `/admin`, `/api`, `/assets`, `/media`, `/downloads`, có `target`, `download`,
phím modifier. Mọi route trong site, cả About, giữ header, không chạy intro. Điều hướng công khai là route, không dùng fragment (`#...`); `url(#...)` của SVG không phải điều hướng. Luồng: pin header (hiện nếu đang hiện lúc bấm, header ẩn vì cuộn giữ ẩn tới khi veil mở; chữ đổi dần sang ink, mark lật sang CMYK ngay lúc bấm theo
[logo đổi màu](logo-route-crossfade.md)); menu đóng đồng thời veil phủ; `syncDocumentState` đồng bộ title, meta, canonical,
alternate, JSON-LD, `lang`, locale, class body, cây phần tử header (trừ lớp lật và class `is-brand-*` của mark), CTA, menu;
lệch số con hoặc request lỗi thì `location.assign`; response 404 là trang 404 của site vẫn đi route mềm (Back về 404). Vào trang: mount, đặt vị trí cuộn (R8), gỡ veil ngay khi trang sẵn sàng, không giữ tối thiểu ([logo đổi màu R2](logo-route-crossfade.md#r2-trang-đích-gắn-vào-tone-trang-đích)). Đích Advertising tải vendor (LazySizes; không còn Masonry 4.2.2), catalog, artifact, layout Worker ngay lúc bấm, song song veil phủ; gỡ trang cũ sau khi tải xong để scrollbar native không đẩy header. Route mềm bắt đầu khi màn gỡ veil của lần tải trực tiếp (R7) còn chờ font hoặc giữ veil thì màn gỡ cũ bỏ lượt, không dừng veil đang phủ của route mới; route vẫn xong (lỗi cũ: Barba treo quá 60s).
Link đúng URL hiện tại, link `aria-disabled` bị chặn; `.brand` cùng document cuộn về đầu; click lại
navbar hoặc tiêu đề menu của Residential, Commercial, Advertising (không `photo`) cuộn về 0, không thêm
history ([detail R10](advertising-detail.md#r10-navbar-và-escape-trên-detail)). Màn cảm ứng: chạm vào logo `#header-logo` hoặc nút `[data-menu-open]` có tác dụng ngay ở `touchend` (một ngón, lệch dưới 10px, dưới 600ms, nhả trên cùng nút), kể cả khi trang còn trôi quán tính; iOS dùng chạm đầu để dừng trôi và không gửi click nên trước đây phải chạm 2-3 lần (chủ site 2026-11-30). Script ở cuối `src/site/head-inline.js` chặn click mặc định và gọi `click()` một lần, nên mọi xử lý click của logo, menu và route mềm chạy như cũ; vuốt không mở gì.

```gherkin
Given / ở 1440px
When click Residential trên navbar
Then veil phủ rồi gỡ, URL thành /residential/ không tải lại document, header vẫn là phần tử cũ
```

### R7. Veil khi tải trực tiếp, fallback và bfcache

Head script thêm `html.route-enter` khi không reduced motion: veil trắng phủ từ khung đầu ở mọi lần
tải trực tiếp (link, reload, Back/Forward không qua bfcache), trừ trang có masonry ở dưới. `motion.js` mount trang rồi gỡ veil;
mount không xong thì gỡ ngay; mount lỗi thì trang khác Advertising tải lại, Advertising báo lỗi riêng.
`window.__ttMotionBoot`: `motion.js` gọi `claim()`, `release()` sau hai khung; script lỗi hoặc chưa
claim tại `DOMContentLoaded` thì `fail()`: thêm `motion-fallback`, bỏ `route-enter`, mount nội dung
settled, nối menu mở, đóng, Escape tối thiểu; CSS fallback ẩn veil, hiện header, nội dung, reveal.
Veil che cả header từ khung đầu; mount xong và `document.fonts.ready` xong ([tải theo nấc R4](progressive-loading.md#r4-tầng-tải-trang-và-lúc-veil-mở)) thì veil mờ như chuyển trang (`playRouteEnter`), rồi intro header chạy một lần
(WAAPI trên compositor, `linear()` lấy mẫu `power4.out`, để long task lúc mount không làm logo khựng),
kết thúc đúng trạng thái theo vị trí cuộn (quá 100px là `is-collapsed`, R2), cùng entrance. Route mềm giữ header trên veil.
Mạng chậm giữ veil tới khi mount xong, nhưng không chờ mãi một file treo (không lỗi, cũng không về) (owner 2026-12-24: "cần có cơ chế thoát deadlock"):
script chưa chạy tới `claim()` sau 15s thì `fail()` như script lỗi; mount hoặc catalog của route mềm quá 10s thì veil mở với phần đã có, phần còn lại vào khi file về
(container mang `data-mount-late` tới lúc đó); `document.fonts.ready` chờ thêm tối đa 3s sau mount, chữ hiện bằng font dự phòng. Trang sản phẩm khi đó hiện khối chữ và ảnh tĩnh của card
(`.masonry-card-static`, bình thường CSS ẩn khi có JavaScript, [media-seo R2](media-seo.md)). File tới muộn thì trang tự hoàn chỉnh, không cần tải lại; file lỗi muộn thì đi đường mount lỗi ở trên. Các giới hạn tính theo thời gian, không phân biệt treo với mạng rất chậm (400 kbps vẫn trong giới hạn). CSS treo thì trình duyệt chưa vẽ gì, ngoài tầm của cơ chế này.

**Trang có masonry không có veil khi mở trực tiếp** (owner 2026-12-27: "các trang mà có masonry (bất kì dạng masonry nào) thì hiện nội dung luôn vì card trong masonry có motion chờ media",
thay "giữ màn trắng cho đồng bộ" ngày 2026-12-24): Advertising (gốc, cụm, sản phẩm, trang card `/p/<id>/`) và danh sách Công trình, cả VI lẫn EN. HTML mang `html[data-content-first]`;
head script thấy cờ này thì không thêm `route-enter`, nên chữ hero, rail và header đậm hiện từ lần vẽ đầu, ở trạng thái cuối của motion.
Vì chữ đã nằm trên màn hình, intro chữ hero và intro header không chạy ở lần mở này; chuyển trang trong site vẫn có veil và intro như cũ. Khối CTA dưới lưới và nút Zalo nổi
ẩn tới khi lưới dựng xong, để không có gì hiện ra rồi nhảy đi. Người đọc cuộn trước khi lưới về thì ở nguyên chỗ. `motion.js` gỡ cờ khi mount xong hoặc bỏ cuộc.
Lần tải quay về một chỗ sâu trong trang (Back/Forward, đổi ngôn ngữ khi đã cuộn) thì head script gỡ cờ và dùng veil, vì chỗ đó chỉ có sau khi lưới dựng xong (R8).
Trang card hiện thẳng khung sản phẩm ([media-seo R2](media-seo.md#r2-html-ban-đầu-đọc-được-khi-không-chạy-javascript)): `masonry/first-paint.mjs`, script nhúng cuối `<main>`, đổ mô tả từ khối tĩnh vào khung và đặt
kích thước bằng đúng các hàm runtime dùng (`masonry/detail-frame.mjs`), nên runtime vào thay không làm chữ nhích; khung ảnh chờ bằng màu chính của ảnh.

Trang từ bfcache: đóng menu, gỡ veil; route mềm còn dở lúc rời (Barba còn `isRunning`) thì chạy tiếp tới trang đích, không gỡ giữa chừng (card #1658).

```gherkin
Given motion.js không tải được
When mở /about/ trực tiếp
Then tại DOMContentLoaded có motion-fallback, không còn route-enter, nội dung hiện, menu dùng được

Given masonry/runtime.mjs không bao giờ trả lời
When mở thẳng một trang sản phẩm
Then mô tả sản phẩm đọc được từ lần vẽ đầu, sau khoảng 10s ảnh tĩnh của card hiện
And khi file về thì khung sản phẩm thay khối tĩnh

Given mọi file script còn đang tải
When mở thẳng một trang Advertising, trang card hay danh sách Công trình
Then chữ của trang hiện và bấm được, không có màn trắng
And từ đó tới khi mount xong chữ không mất đi khung nào, trang không tự cuộn
```

### R8. Scroll và history

`history.scrollRestoration = "manual"`. Locomotive smooth chỉ chạy khi cửa sổ từ 981px, không
reduced motion, menu đóng, có thư viện; còn lại scroll native. Mọi trang dùng chung cấu hình này, parallax chỉ ở hero
([cảm giác cuộn](scroll-feel.md)). Qua 981px hai chiều thì hủy, dựng lại, giữ logical scroll tức thì (không theo
`scroll-behavior: smooth`), nên kéo cửa sổ nhanh qua lại mốc này không về đầu trang. Navbar đang ẩn vì cuộn vẫn ẩn khi qua mốc này. Route mềm: Back/Forward khôi phục
vị trí đã nhớ theo khóa riêng của từng entry history (`navigation.currentEntry.key`; trình duyệt chưa có Navigation API thì theo index history), cả Back lẫn Forward, PC và điện thoại; vị trí đặt khi trang đích
gắn dưới veil còn phủ kín, nên veil mở ra là trang đã đứng đúng chỗ, như Espacio (owner 2026-12-21: "phải back và next ngay
đúng vị trí đang cuộn"; không chép lỗi Espacio chỉ nhớ một vị trí chung). Điều hướng mới về 0. Đúng từng px: trong lúc
chuyển trang, `body.is-transitioning` tắt scroll anchoring, vì chữ phía trên đổi chiều cao lúc mount kéo trang lệch 14-141px (card #1875).
Back/Forward lúc transition còn chạy không tải native (Barba mặc định tải lại, về đầu trang):
veil giữ kín hoặc phủ lại từ độ mờ đang có, trang của route đang chạy bị bỏ qua, rồi đi route mềm tới entry cuối cùng và khôi phục vị trí
như trên (owner 2026-12-27: "Đi thẳng tới trang cuối"). Riêng khi lượt đó tới lưới masonry (Advertising, Công trình) vẫn tải native:
entry được đánh dấu để trang tải lại khôi phục vị trí cuộn và thứ tự card từ history state (route mềm hoãn lại ở đây làm
route đang chạy đứng hình trong test `projects-back-scroll`, card #1700); bấm tiếp khi đang tải thì tải thẳng trang của entry mới nhất. Back/Forward trước khi `motion.js` chạy xong: URL đã đổi mà trang chưa đổi, nên `motion.js`
so URL với URL document đã tải, khác nhau thì tải trang của URL đó dưới veil, bấm tiếp trong lúc tải thì tải trang của entry mới nhất; URL và nội dung luôn khớp.
Trang tải lại chưa mount xong mà khách đã Back đi thì lượt mount cũ, xong hay hỏng, không đụng veil và không kéo khách về (đo trên A05s: trang chủ hiện mà link không bấm được, card #1875).
Navbar lấy trạng thái thu gọn, ẩn theo vị trí đã khôi phục, đổi tối đa một lần mỗi lượt và chỉ khi trạng thái hai trang
khác nhau: lúc trang đích gắn, Locomotive không được phát vị trí 0 tạm (navbar bung rồi thu; owner 2026-12-22: "mỗi lần back /
next navbar bị nhảy 1 vài lần", card #1700). Tải trực tiếp: URL bỏ hash, trang bắt đầu ở
đầu, kể cả F5, như Espacio (owner 2026-12-22: "xem họ làm thế nào thì mình làm như vậy"). Rời sang site khác rồi Back thì khác
Espacio: về đúng vị trí lúc rời, cả khi trình duyệt không khôi phục bfcache (owner 2026-12-22: "Rời sang site khác rồi Back sẽ
làm khác Espacio, trang mình sẽ giữ vị trí"); mỗi entry history mang vị trí của nó (`ttScroll`), nên Back tiếp về trang trước đó
cũng đúng chỗ. Đổi ngôn ngữ khôi phục vị trí đã lưu, lưới masonry tự giữ vị trí cùng thứ tự card. 
Xoay điện thoại hoặc tablet giữa trang: khối đang đọc ở giữa màn vẫn ở trên màn, xoay lại về đúng px cũ; trước đây trang giữ số px cuộn nên nhảy sang khối khác, trang chủ lệch khoảng 3 màn (card #1910).
Trang nhớ khối ở giữa màn (cùng các khung chứa nó, và điểm giữa màn nằm ở phần nào của khối), rồi trong 3 giây sau khi bề ngang đổi đặt lại điểm đó về cùng tỷ lệ chiều cao màn mỗi lần trang dàn lại; khách chạm, lăn hoặc bấm phím thì thôi giữ.
Đang ở đầu trang thì ở lại đầu trang. Lưới masonry giữ card đang đọc, các card quanh nó xếp lại theo số cột mới. Back về giữa lưới thì chờ card dựng xong và đứng yên rồi mới nhớ, nên xoay ngay khi chưa chạm màn vẫn giữ card đó. Đang mở menu hoặc viewer ảnh thì đóng ra trang vẫn đúng chỗ. Timeline About giữ mốc theo cách riêng ([ba trang con R9](detail-pages.md#r9-about-dòng-thời-gian-chín-bản-vẽ)).
`scroll-padding-top` của `html` bằng hàng header cộng gutter để focus, anchor không bị che.

```gherkin
Given / cuộn 1500px rồi sang /residential/ bằng route mềm
When nhấn Back
Then trang chủ hiện lại ở 1500px; đi link mới thì trang đích bắt đầu ở 0
```

```gherkin
Given trang chủ cuộn 1500px, trình duyệt không giữ trang trong bfcache
When sang site khác rồi nhấn Back
Then trang chủ mở lại ở 1500px, header thu gọn theo vị trí đó
And F5 thì trang bắt đầu ở 0
```

```gherkin
Given / cuộn 1700px, /residential/ cuộn 2700px, một trang công trình cuộn 1500px, 1440×900 hoặc 412×915
When Back, Back, Forward, Forward
Then mỗi lần veil mở thì trang đã ở 2700, 1700, 2700, 1500px (lệch tối đa 60px), không tải lại document
And header thu gọn theo vị trí đó
And giữa hai trang đều đã cuộn quá 100px, kích thước navbar không đổi ở frame nào
```

```gherkin
Given trang chủ trên điện thoại 411×782, thẻ địa điểm đầu tiên ở giữa màn
When xoay ngang rồi xoay lại
Then lúc nằm ngang thẻ đó vẫn ở trên màn
And xoay lại thì trang ở đúng vị trí cũ, không cuộn ngang được
```

```gherkin
Given trang công trình cuộn 1500px, bấm link /commercial/
When nhấn Back khi veil còn đang chạy
Then không tải lại document; sau route đang chạy, trang công trình hiện lại ở 1500px
```

```gherkin
Given / cuộn 900px, rồi /advertising-products/, rồi /news/, trên điện thoại hoặc PC
When nhấn Back hai lần liền
Then người xem chỉ thấy Tin tức rồi trang chủ, trang chủ ở đúng 900px
```

```gherkin
Given / rồi /about/, tải lại /about/ trên mạng chậm
When nhấn Back khi trang chưa tải xong
Then URL là / và nội dung là trang chủ
```

### R9. Scrollbar

Khi Locomotive chạy: một scrollbar overlay `.c-scrollbar`, document không có gutter, kể cả giữa hai trang lúc route mềm (scrollbar native không lóe); thumb ẩn lúc
nghỉ, hiện khi hover sát mép phải hoặc khi cuộn. Kéo thumb tới mép dưới chạm đúng giới hạn cuộn, lên mép trên về 0; thả thumb
khi trang chưa tới đích thì trang trượt tiếp tới đích, nấc lăn kế tiếp chỉ đi một nấc; menu mở giữa lúc kéo thì dừng kéo, giữ
vị trí; cuộn bị khóa thì thumb không nhận kéo. Mỗi route, ngôn ngữ, Back chỉ có một `.c-scrollbar`. Dưới 981px, reduced motion, fallback:
scrollbar native mặc định, app không style scrollbar document. Rail ngang (`.editorial-strip`,
`.detail-gallery__track`, `.project-filters`) ẩn thanh ngang, vẫn kéo, vuốt được.

```gherkin
Given /about/ ở 1440×900
When kéo thumb xuống mép dưới cửa sổ
Then logical scroll bằng giới hạn cuộn (sai số 1px); ở 390px không có .c-scrollbar
```

### R10. Floating CTA và footer

Floating CTA (Zalo, href `https://zalo.me/0949131050`, icon Zalo lấy vector của chính Zalo, owner 2026-11-29; nút Zalo trong menu cùng icon) có `.show` khi `scrollY` tới một chiều cao cửa sổ, trượt vào từ phải; cuối trang không hiện lại vì đã có nút Zalo của trang (lời mời, `.detail-cta`); là nút tròn chỉ icon ở mọi thiết bị,
hướng và cỡ màn hình (owner 2026-12-13); Advertising browse ẩn nó. Không có nút về đầu trang (bỏ `button.back-to-top`, owner 2026-11-29); trên màn cảm ứng logo header đưa về đầu trang ([header cảm ứng R3](phone-header-scroll.md#r3-logo-về-đầu-trang-rồi-về-trang-chủ)). Đĩa Zalo hiện 38px ở mọi chỗ: nút nổi, menu, footer (owner 2026-12-13). Nút nổi cao 47,6px như nút chữ nhật cũ, viền đen mỏng quanh đĩa khoảng 1/8 đĩa; icon Zalo trong menu lùi 4,6px cho thẳng hàng theo optical alignment (owner 2026-12-19). Footer `#lien-he` (`data-header-tone="ink"`) giống hệt ở năm trang, icon tròn 38px thay nhãn chữ, glyph cân theo optical alignment (đĩa `muted` cho địa chỉ, Hotline, Văn phòng; đĩa `ink` cho mạng xã hội; mạng xã hội 24px ở landscape thấp), không logo, không dòng bản quyền:
Hotline Zalo đứng trước Văn phòng, cùng độ đậm 500, dạng `+84` màu `ink`; Hotline là link mở Zalo (`https://zalo.me/0949131050`, tab mới, icon Zalo, owner 2026-11-29), Văn phòng là link `tel:`; chữ số tabular, hover không motion ([PRODUCT](../../../PRODUCT.md)); địa chỉ là link mở place trên Google Maps (tab mới) ở cả VI và EN; ba icon
Facebook, TikTok, YouTube lấy link từ `contact.json`; kênh chưa có URL thì `role="link"`, `aria-disabled="true"`, `tabindex="-1"`, không `href` (TikTok có link từ 2026-11-29, Facebook từ 2026-12-26). Viền trên tràn mép, không viền dưới. CTA ẩn khi footer lọt vào
viewport (404) nên footer không chừa làn nút: đệm dọc rộng, bốn cột giãn đều giữa hai biên `gutter`: địa chỉ (cùng cỡ chữ hai số), Hotline, Văn phòng, mạng xã hội xếp ngang (751-1023px Văn phòng xếp dưới Hotline); kéo chuột bôi đen copy được số và địa chỉ. Khoảng trên là `--footer-top-gap`, trừ trang có [khu cuối](#r14-khu-cuối-trang): khu đó nối liền tới footer; gọn từ 750px trở xuống ([CTA giữa viewport](advertising-cta-center-parallax.md)).

```gherkin
Given trang chủ 1440px dài nhiều màn hình
When cuộn từ đầu tới giữa rồi tới cuối trang
Then floating CTA hiện ở màn đầu, ẩn ở giữa và cuối trang; Tab bỏ qua icon footer
```

### R11. Viewport ổn định khi thanh địa chỉ đổi

`--site-layout-viewport-height` là `100vh`, từ 980px trở xuống `100svh`. Probe
`.site-viewport-metrics` (fixed, inert) đo token; `getViewportMetrics()` trả cỡ layout ổn định và
vùng nhìn thấy từ `visualViewport` (cỡ, offset, scale). Layout dùng chiều cao ổn định nên thanh địa
chỉ thu, mở không reflow; resize thật vẫn reflow. Runtime Advertising đọc số đo này cho primary và
viewer; CTA cuối Advertising cố ý dùng `dvh`.

```gherkin
Given detail Advertising trên 390×844
When chỉ chiều cao vùng nhìn thấy đổi 844 → 650px như khi thanh địa chỉ hiện
Then chiều cao primary không đổi; cửa sổ thật đổi chiều cao thì layout tính lại
```

### R12. Layout mobile toàn site

22 entrypoint (10 route chuẩn VI/EN, 12 trang tương thích) ở 320×568, 390×844, 838×331, 838×387,
844×390, cỡ chữ gốc 16px và 32px: document không tràn ngang quá 1px; chữ không bị cắt, ẩn hoặc ra
ngoài document; header, tiêu đề, filter không chồng nhau lúc đầu; mọi control trong rail filter tới
được; focus không bị header che. Chữ giữ cùng cỡ ở màn dọc và ngang: `html` đặt `text-size-adjust: 100%` để Safari iOS không tự phóng chữ khi xoay máy (owner 2026-12-24). Gutter, hàng header đổi theo breakpoint ở `:root` của `style.css`.

```gherkin
Given bất kỳ entrypoint nào trong 22 ở 320×568, cỡ chữ gốc 32px
When trang dựng xong trên Chromium, Firefox hoặc WebKit
Then không có tràn ngang, chữ bị cắt hay header chồng tiêu đề
```

### R13. Reduced motion

`prefers-reduced-motion: reduce`: không veil, không smooth scroll, không FLIP lockup, màu header
đổi ngay, menu không timeline, CSS rút animation và transition về 0,01ms, `scroll-behavior: auto`. Menu, route, đổi ngôn ngữ, scroll và history vẫn chạy đủ. Đổi preference khi trang mở: `motion-paused` (hero, logo chạy) theo ngay; menu, veil chuyển trang, header theo preference từ lần tải trang kế (`motion.js` đọc một lần lúc load).
Media query reduced motion và phone, ngôn ngữ trang (`locale()`) và các hàm chờ (`tick.frame`, `tick.task`, `tick.idle`: lúc rảnh, chậm nhất `timeout`; trình duyệt không có idle callback chạy sau `fallback` ms) định nghĩa một lần ở `window.TruongThinhEnv` (`head-inline.js`); shell, detail, masonry, search đọc từ đó, module masonry qua `masonry/host.mjs`.

```gherkin
Given trình duyệt bật reduced motion
When tải /, mở menu, chọn Residential
Then không có veil hay timeline menu, scroll native, trang Residential hiện đầy đủ
```

### R14. Khu cuối trang

Owner 2026-12-25: "khi kéo xuống cưới trang thì navbar luôn expand hả? (mọi trang trên public site) https://espaciohomedesign.com/ làm như vậy vì họ thiết kế phần
này như 1 khu vực riêng, các ui liền và ko có thành phần ui nào bị clip => bạn hãy thiết lại để trang mình như thế (mọi thiết bị, trên các thiết bị cảm ứng vẫn giữ rule
luôn hiện navbar)".

Cuộn hết trang thì màn cuối là một khu riêng: từ đáy navbar tới footer chỉ có lời mời liên hệ của trang (trang Bảo mật: mục cuối của trang), nội dung phía trên đã trôi hẳn, không gì bị navbar cắt
ngang. Lời mời mang `data-page-end`, mỗi trang tối đa một:

| Trang | Lời mời |
| --- | --- |
| Trang chủ, Tin tức (danh sách, nhóm), bài viết | `.site-invitation.plan-cta`: mặt bằng, chung một markup ([News R6](news.md#r6-lời-mời-cuối-trang)) |
| Nhà ở, Kinh doanh, Giới thiệu | `.detail-cta#tu-van`: ảnh là nền của chính lời mời, hiện trọn, cách navbar và footer mỗi phía một `--gutter` |
| Chi tiết công trình | `.blk-contact.plan-cta` khi là khối cuối: cùng mặt bằng, mỗi trang giữ câu riêng, nút "Nhắn Zalo" |
| Sản phẩm quảng cáo, trang nhóm, sản phẩm, chi tiết card, Công trình và trang lọc | Không có khu riêng (owner 2026-12-26: "các batch skeleton giữ như public site truongthinhads.vn hiện tại"): kết bằng lô skeleton và CTA lưới ([CTA giữa viewport](advertising-cta-center-parallax.md)) |
| Bảo mật | Mục cuối "Quyền của anh chị", tiêu đề và đoạn là một nhóm; không thêm lời mời ([privacy R2](privacy-page.md#r2-công-khai-hai-ngôn-ngữ)) |
| 404 | Không có: vừa đúng một màn |

Chiều cao định nghĩa một chỗ, rule `[data-page-end]` trong `style.css`: `--page-end-room` = `100svh` trừ navbar thu gọn (`--header-collapsed-height`) trừ footer
(`--footer-height`, `motion.js` đo khi layout đổi vì footer cao theo chữ). Khoảng trên của khu là `--section-gap` cộng navbar thu gọn: nội dung phía trên rời màn hình khi trang còn
đúng một `--section-gap`, đó là lúc header PC trượt vào (R3). `motion.js` đo mốc đó khi layout đổi, không đo mỗi khung hình. Lời mời canh giữa khu theo chiều dọc. Màn thấp: chữ và khoảng cách của lời mời nhỏ lại (`svh`, nút sát hơn khi cao tới 640px) để vẫn vừa một màn; lời mời vẫn cao hơn thì khu cao theo chữ, phần đầu
nằm dưới navbar và cuộn lên là thấy đủ.

Luật chung (owner 2026-12-26: "2 gap này phải bằng nhau, đó là luật chung"): khoảng từ navbar tới khu cuối bằng khoảng từ khu cuối tới footer. Trang đang ở tận cuối mà cửa sổ đổi
chiều cao (thanh công cụ trình duyệt, kéo cửa sổ) thì vẫn ở tận cuối: Locomotive tính lại giới hạn cuộn theo chiều cao mới (`requestLayoutUpdate`); trước đó trang trôi quá hoặc hụt đúng phần chênh nên hai khoảng lệch nhau.

Mặt bằng `.plan-cta` (owner 2026-12-26 chọn mẫu C: "opt c nhìn 'wow', nhưng cần tút lại để chỉn chu hơn"): khu cuối là một bản vẽ mặt bằng, câu mời nằm trong phòng lớn, nút Zalo là căn phòng tô đặc màu
`ink`, cả phòng bấm được. Tường, các cửa, cầu thang và lối đi chấm từ cửa ngoài vào phòng Zalo là trang trí (`aria-hidden`), vẽ bằng CSS và một `svg`, không thêm ảnh. Markup có một chỗ (`PLAN_CTA` trong
`scripts/site/blocks.mjs`). Cỡ chữ, cửa, lề theo `--page-end-room` nên màn thấp vẫn đủ bản vẽ.
Chuyển động ở [motion](../../../design-system/motion.md#shell). Khối `contact-quick` giữa bài viết không đổi.

Cửa và màn hẹp (owner 2026-12-26: "kiểu có motion càng tốt, có nhiều loại cửa", "đối với các kiểu màng hình quá hẹp, quá nhỏ -> ko cẩn bản vẻ dạng C"):
- Vai (owner 2026-12-26: "các dòng CTA phải nổi hơn", "các thứ khác là sân khấu, các dòng CTA là người biểu diễn"): câu mời và nút Zalo là nhân vật chính, chữ lớn, đậm, màu `ink`; tường, cửa, cầu thang là sân khấu, màu xám (`rule` và `ink` pha 38%). Lối đi chấm giữ màu `ink` vì nối câu mời với nút.
- Sáu cửa, đặt theo công năng và tránh vùng chữ: mặt tiền (cạnh dưới) có cửa đi hai cánh và cửa sổ lùa; cửa lùa mở ra sân sau ở cạnh trên, lệch phải; cửa xếp vào sảnh cầu thang; cửa sổ mở quay cho sảnh ở tường phải; cửa đi một cánh vào phòng Zalo. Tường trái để trống sau câu mời. Rê chuột vào cửa nào thì cửa đó đóng lại.
- Chuyển động chạy một lần (owner 2026-12-26: "tút lại phần motion bản vẻ mặt bằng cho CTA"). Câu mời vào trước, từng dòng trồi lên, ngay khi thấy 60% câu. Khi nửa phòng Zalo đã vào màn: tường vẽ ra từ cửa chính theo hai phía rồi khép góc; cửa chính mở, lối đi chấm đi vào, đi tới đâu cửa ở đó mở; tới cửa phòng Zalo thì mực tràn đầy phòng. Nút bấm được, chữ trên nút đọc được từ đầu. Chấm chỉ chạy tiếp khi trỏ hoặc focus nút Zalo. Giảm chuyển động: hiện đủ ngay. Trình duyệt không có `@property`: cửa đổi trạng thái ngay, còn lại như trên.
- Rộng tới 750px hoặc cao tới 640px: không có bản vẽ, chỉ còn câu mời và khối Zalo tô đặc.

```gherkin
Given trang Nhà ở hoặc Tin tức ở 1440×900 với chuột, đã cuộn hết trang
When cửa sổ thấp đi 40px rồi cao lại
Then khoảng navbar tới khu cuối và khoảng khu cuối tới footer vẫn bằng nhau

Given trang chủ, Nhà ở, Kinh doanh, Giới thiệu, Tin tức, một bài viết, Bảo mật hoặc một công trình, ở 390×844, 768×1024 cảm ứng hoặc 1440×900
When cuộn hết trang
Then dưới navbar không còn ảnh, chữ hay thẻ nào của phần phía trên, lời mời hiện trọn giữa navbar và footer
```

## Giao diện và dữ liệu

| Loại | Tên | Vai trò |
| --- | --- | --- |
| DOM hook | `[data-site-header]`, `.route-veil`, `#site-menu`, `[data-menu-open]`, `[data-menu-close]` | Bắt buộc để `motion.js` chạy |
| DOM hook | `[data-page-end]` | Lời mời cuối trang, mỗi trang tối đa một (R3, R14) |
| DOM hook | `[data-header-tone="ink"]`, `[data-language-option]`, `data-en`, `data-vi`, `data-route-locale` | Trang khai báo tone (R2), đổi ngôn ngữ (R5) |
| Class | `route-enter`, `motion-fallback`, `motion-enabled`, `motion-ready`, `menu-open`, `is-transitioning` | Trạng thái shell trên `html`, `body` |
| Hàm public | `window.TruongThinhMotion` (`getLogicalScroll`, `setLogicalScroll`, `lockLogicalScroll`, `unlockLogicalScroll`, `getViewportMetrics`, `keepPlace`); `window.__ttMotionBoot` (`claim`, `release`, `fail`, `fallback`) | Advertising runtime, test; head script (R7) |
| Event, storage | Phát `site:scroll`, `site:menu-closed`, `languagechange`, nghe `site:layout`; `localStorage['tt-lang']`, `sessionStorage['tt-locale-scroll:<path><search>']` | Module trang đồng bộ shell; ngôn ngữ, cuộn fallback |
| Token | `--site-layout-viewport-height`, `--header-row-height`, `--header-collapsed-height`, `--gutter`, `--footer-top-gap`; thời lượng và đường cong `--dur-*`, `--ease`, `--ease-*` ([bảng](../../../design-system/motion.md#token-motion)) | Layout shell; motion CSS |
| Phụ thuộc | `window.TruongThinhDetail`, `window.TruongThinhMasonry` | Mount trang, adapter Advertising (spec trang) |
| Hàm build | `renderDataParts`, `renderShell` (`scripts/site/shell.mjs`, gọi trong `readPageSource`) | `renderDataParts` thay mốc dữ liệu bằng generator: `gallery:` (`galleries.json`), `portal-cards:` (`portal-cards.json`), `blocks:<trang>` (`<trang>.json` qua `renderBlocks`, hiện là [trang privacy](privacy-page.md#r2-công-khai-hai-ngôn-ngữ)); rồi `renderShell` thay mốc `shell:` bằng partial (R1) |

## UI

Component [Header](../../../design-system/components/Header/README.md), [FullMenu](../../../design-system/components/FullMenu/README.md),
[Footer](../../../design-system/components/Footer/README.md), [FloatingCta](../../../design-system/components/FloatingCta/README.md),
[BrandLockup](../../../design-system/components/BrandLockup/README.md). Motion [shell](../../../design-system/motion.md#shell),
[smooth scroll](../../../design-system/motion.md#smooth-scroll-và-parallax), [full menu](../../../design-system/motion.md#full-menu),
[logo](../../../design-system/brand.md#motion). Layout, scrollbar, mobile: [Design System](../../../design-system/README.md#layout).

## Kiểm tra

E2E cần preview và `BASE_URL`. `TT_E2E_*_ONLY=1` chạy một phần của `pnpm qa:site`.

| R | Test hoặc command |
| --- | --- |
| R1 | `pnpm qa:static`; khối media không bôi đen: `TT_E2E_STATIC_ONLY` (soft); `TT_E2E_BRAND_SHELL_ONLY`; thứ tự lớp chưa có test paint, hit-test |
| R2 | `TT_E2E_HEADER_GEOMETRY_ONLY` (soft: px, chữ), `TT_E2E_BRAND_COLOR_ONLY` (soft), `TT_E2E_BRAND_LOCKUP_ONLY`, `TT_E2E_BRAND_HEADER_BBOX_ONLY` (soft: px logo, nhịp scale), `header-reel.e2e.mjs` (đổi hướng nhanh vẫn về đúng trạng thái, không sót lớp quét, bấm được giữa lượt, nền không chớp khi mở ra; PC: mốc 4px và 100px trên hình, trang nền trắng không quét, header ngoài màn hình đổi cỡ ngay), `soft/header-reel.e2e.mjs` (bản sao khớp header thật, đổi hướng không nhảy, không lật), `shared-header-single-line.e2e.mjs` |
| R3 | `shared-header-detail-scroll.e2e.mjs` (trang chủ, Nhà ở, Giới thiệu: thu nhỏ khi cuộn 30px, đứng yên, khuất cùng cạnh dưới hình; Tin tức và chi tiết Advertising: lệch cùng trang; chuột ở mép trên), `shared-header-bottom-p7-1.e2e.mjs` (còn khuất ngay trước cuối trang, hiện ở cuối và đầu trang; soft: class ẩn, thu gọn), `TT_E2E_HEADER_GEOMETRY_ONLY` (soft: class ẩn, thu gọn, nhịp) |
| R4 | `menu-reference-parity.e2e.mjs` (không tràn ở chữ 200%; soft: hình học menu), `shared-header-menu-p7.test.mjs`, `shared-header-menu-p7.e2e.mjs` (CTA trên màn, chữ CTA, thứ tự focus; soft: vị trí logo, nút đóng, CTA), `shared-header-menu-route-close.e2e.mjs` (menu đóng, route tới nơi; đóng menu thì trang dùng được ngay, mở lại giữa lúc đóng; soft: thời gian đóng, veil), `TT_E2E_MENU_ONLY`, `TT_E2E_MENU_RESIZE_ONLY`; `cross-browser.smoke.spec.cjs` (mở, đóng menu khi `motion.js` lỗi) |
| R5 | `TT_E2E_FRAGMENT_ONLY`, `TT_E2E_LOCALE_MODES_ONLY`, `cross-browser.smoke.spec.cjs` |
| R6 | `logo-route-crossfade.e2e.mjs`, `route-header-state.e2e.mjs`, `route-early-navigation.e2e.mjs`, `not-found-routes.e2e.mjs`, `header-tap-glide.e2e.mjs` (chạm khi trang còn trôi), `advertising-route-preload.e2e.mjs`, `TT_E2E_HISTORY_ONLY`, `TT_E2E_P13_NAVBAR_ONLY`, `mobile-layout-parity.e2e.mjs --scope about-history` |
| R7 | `route-veil-header.e2e.mjs` (logo header hiện sau khi veil mở, intro kết thúc ở vị trí cuộn đã khôi phục), `TT_E2E_FAILOPEN_ONLY`, `TT_E2E_BOOT_RACE_ONLY`, `TT_E2E_FAILOPEN_BFCACHE_ONLY`, `TT_E2E_REAL_BFCACHE_ONLY`, `cross-browser.smoke.spec.cjs`, `first-load-parity.e2e.mjs` (file treo) |
| R8 | `TT_E2E_HISTORY_ONLY`, `TT_E2E_WHEEL_ONLY`, `scrollbar-parity.e2e.mjs`, `projects-back-scroll.e2e.mjs`, `route-header-state.e2e.mjs` (Back, Forward giữa trang ↔ giữa trang: navbar giữ kích thước ở mọi frame), `back-forward.e2e.mjs` (bấm nhanh bỏ trang giữa, vị trí đúng px, Back một và hai lần khi đang tải, Back khi lưới chưa mount xong, xoay máy giữa trang rồi xoay lại ở điện thoại và tablet, cả ngay sau Back về lưới), `cross-browser.smoke.spec.cjs` (qua lại 981px giữ vị trí) |
| R9 | `shell-stability.e2e.mjs` (một scrollbar, không gutter, kéo thumb tới hai đầu, phone không có); `scrollbar-parity.e2e.mjs` (chạy tay, `SCROLLBAR_ENGINES` chọn engine; Firefox đang đỏ, #1424) |
| R10 | `footer-consistency.e2e.mjs` (không tràn, link địa chỉ, CTA ẩn ở cuối trang; soft: cao, viền, đậm chữ, padding, cỡ chữ, khoảng cách, cỡ icon), `TT_E2E_FOOTER_ONLY` (soft: khoảng cách, cỡ icon), `shared-header-menu-p7.test.mjs` |
| R11 | `shell-stability.e2e.mjs` (thanh địa chỉ hiện thì primary đứng yên, cửa sổ đổi cỡ thật thì tính lại); `mobile-viewport-stability.e2e.mjs` (chạy tay; đang đỏ ở nút viewer, #1423); Android thật: `mobile-viewport-android-record.mjs` |
| R12 | `mobile-layout-parity.e2e.mjs --scope matrix` (22 × 5 × 2 cỡ chữ × 3 engine = 660 ca) |
| R13 | `TT_E2E_REDUCED_ONLY`, `cross-browser.smoke.spec.cjs`; `reduced-motion-live.e2e.mjs` (đổi reduced motion khi trang đang mở thì dừng hoặc chạy lại, không reload) |
| R14 | `shared-header-bottom-p7-1.e2e.mjs` (8 trang × điện thoại, tablet, PC: màn cuối không còn nội dung phía trên, navbar không che lời mời; hai khoảng bằng nhau khi đổi chiều cao), `contact-menu.test.mjs`, `cta-last.test.mjs` (mặt bằng ở khối cuối, một markup), `footer-consistency.e2e.mjs` (soft: khoảng trên footer) |

## Gate còn mở

- R14 trên điện thoại thật: khu cuối tính theo `svh`; khi thanh địa chỉ ẩn, vùng nhìn thấy cao hơn nên khoảng dưới navbar rộng thêm đúng phần đó. Chưa đo fps kính lưới trên A04s
  sau khi đổi. Máy PC.
- `TT_E2E_BRAND_LOCKUP_ONLY` ở `manual`: runner WSL lệch mép phải hai dòng chữ Việt quá dung sai 0.5px do môi trường
  render; chạy tay khi đổi lockup.
- Scrollbar: owner đã nghiệm thu visual desktop; thiếu iPhone thật, Firefox headful, kéo, thả,
  visual landscape chồng lớp. Owner và máy PC.
- Menu thiếu touch thật Samsung, iPhone và owner visual; navbar P1.3 chờ owner spot-check; logo R5
  ([Brand](../../../design-system/brand.md#logo)) chờ owner nghiệm thu visual.
- iPhone thật chưa kiểm: bàn phím, safe area, layout mọi scope, toàn shell trên Safari; chữ và icon trong nút lệch giữa
  iPhone và Android chưa có spec. Owner và máy PC.
- Ma trận layout 660 ca (`mobile-layout-parity`, `manual`) chưa chạy lại trên main hiện tại; V-A owner chấp nhận sai lệch
  snapshot. Máy PC.
- Main: chưa kiểm trình duyệt không hỗ trợ `svh`, test paint và hit-test thứ tự lớp R1.
