---
title: CTA cuối lưới, cỡ tiêu đề, footer cửa sổ nhỏ, parallax, CTA cuối related
status: live
source:
  - src/site/masonry/cta-batch.mjs
  - src/site/masonry/detour-path.mjs
tests:
  - tests/site/advertising-continuation.e2e.mjs
  - tests/site/advertising-related-cta.e2e.mjs
  - tests/site/advertising-detour-path.test.mjs
  - tests/site/advertising-skeleton-logic.test.mjs
  - tests/site/footer-consistency.e2e.mjs
  - tests/site/mobile-layout-parity.e2e.mjs
updated: 2026-12-26
---

# CTA cuối lưới, cỡ tiêu đề, footer cửa sổ nhỏ, parallax, CTA cuối related

## Mục đích

Cuối masonry Advertising, khách thấy tiêu đề "Dấu ấn tiếp theo / dành cho thương hiệu của bạn" ở
nửa dưới màn cuối, nút "Trao đổi ý tưởng" ngay dưới, nửa trên là các ô Flow mờ dần dưới kính, cụm chữ trôi parallax; ở cửa sổ nhỏ mọi trang dùng footer gọn để
vùng CTA là vùng chính. Detail có cùng CTA cuối related, card related không đi qua primary khi xếp lại (R9, R10). Markup CTA ở [masonry R1](advertising-masonry.md#r1-trang-và-cấu-trúc); khung skeleton, Flow ở
[skeleton](advertising-skeleton.md); Kính ở [Kính](glass-surface.md); footer thường, icon ở [shell R10](site-shell.md#r10-floating-cta-và-footer).

## Hành vi

### R1. Cụm chữ ở nửa dưới khu cuối

Tại cuối trang (`scrollY` bằng giới hạn cuộn), cụm chữ (tiêu đề, khe thanh tìm nếu có, nút) nằm giữa nửa dưới của [khu cuối trang](site-shell.md#r14-khu-cuối-trang), để
nửa trên đủ chỗ cho đoạn kính chuyển từ rõ sang mờ trên các ô Flow ([Kính R2](glass-surface.md#r2-dạng-cung-nền-cho-cụm-cta-nhòe-tăng-dần), owner 2026-12-26; thay quy tắc chân chữ dòng cuối ở giữa viewport và quy tắc tâm thị giác khi có thanh tìm). Cụm cao thì nút cách đáy khu đúng
một khoảng giữa, phần còn lại lấn lên trên. Chiều cao viewport là vùng nhìn thấy sau khi thanh địa chỉ điện thoại đứng yên (`dvh`). Nút nằm dưới dòng cuối nhìn thấy đúng một khoảng
giữa. Áp dụng ở mọi chiều rộng từ 320px, dọc và ngang, VI/EN, mọi filter, vào thẳng trang, route mềm và Back.

CTA xếp cụm chữ ở đáy (`place-items: end center`); CSS cho `.detail-cta__copy` khoảng dưới
`max(--masonry-cta-anchor, khoảng giữa + phần dưới điểm neo) − phần dưới điểm neo`; `--masonry-cta-anchor` và phần dưới điểm neo
do runtime ghi (R2). Điểm neo là chân chữ dòng cuối, có khe thanh tìm thì là tâm cụm tiêu đề và thanh. `measureCtaCopy` đo chân chữ bằng một `span` inline-block cỡ 0 gắn sau lá chữ cuối của tiêu đề, ở
trạng thái dòng đã reveal: bỏ độ lệch reveal hiện tại của `.motion-line`, cộng `0.1em` dòng nghỉ cao hơn sau reveal
([trang con R6](detail-pages.md#r6-reveal-parallax-đổi-ngôn-ngữ-và-vòng-đời)). Tiêu đề đã tách dòng có
`margin-bottom: -0.22em` (mask đệm dưới `0.12em` cộng `0.1em` dòng nghỉ) để nút vẫn cách dòng cuối đúng một khoảng giữa.

```gherkin
Given trang Advertising hoặc Công trình ở bất kỳ cỡ cửa sổ nào không thuộc R5
When người xem cuộn tới cuối trang
Then tâm cụm chữ nằm ở 3/4 chiều cao khu cuối, hoặc nút cách đáy khu một khoảng giữa khi cụm cao
And nút "Trao đổi ý tưởng" nằm dưới dòng cuối một khoảng giữa, footer hiện trọn bên dưới
```

### R2. Batch skeleton dưới CTA co giãn

CTA là [khu cuối trang](site-shell.md#r14-khu-cuối-trang): từ đáy navbar tới footer có các ô Flow ở nửa trên và cụm chữ trên kính ở nửa dưới (owner 2026-12-26). Batch
từ đáy masonry thật xuống footer gồm hai đoạn:

1. Khoảng trên của khu cuối (`margin-top` của `[data-page-end]`: `--section-gap` cộng navbar thu gọn), để card thật rời màn hình trước khi hết trang. Hàng ô ở đây kết thúc ngay trên đỉnh khu.
2. CTA (đỉnh ở `--masonry-cta-top` cộng khoảng trên), cao `--masonry-cta-tail-height`, kết thúc ngay trên footer; đáy CTA là đáy batch ([skeleton R6](advertising-skeleton.md#r6-cta-kính-và-footer-trên-batch)).
   Một hàng ô mới bắt đầu cách đỉnh khu một khoảng giữa, nên navbar không cắt ngang ô nào ở màn cuối. Hàng mới nối tiếp thứ tự ô và luật nhịp của hàng trên (không hai khung liền cùng band trong một cột). Khoảng trên không đủ chỗ cho một ô `0.25` bề rộng card thì batch chạy liền một mạch.

Mỗi lần dựng, `renderCtaSkeleton` lấy `vh` là chiều cao layout viewport ([shell R11](site-shell.md#r11-viewport-ổn-định-khi-thanh-địa-chỉ-đổi)), chiều cao khu
`E = vh − navbar thu gọn − footer`, tính khoảng từ điểm neo tới đáy batch `D = max(E/4 + (phần dưới − phần trên điểm neo)/2, khoảng giữa + phần dưới)` rồi ghi chiều cao
CTA bằng số lớn hơn giữa `E` và `D + phần trên điểm neo`. Vì vậy vị trí cuối của cụm chữ không phụ thuộc số card thật phía trên. Khung cuối mỗi cột kéo tới
đáy batch theo [skeleton R1](advertising-skeleton.md#r1-batch-nối-tiếp-masonry).

Khi duyệt masonry và ở detail, footer không có khoảng phía trên (`body.is-masonry-browse .site-footer` đặt
`--footer-top-gap: 0px`) vì batch đã lấp chỗ đó.

```gherkin
Given masonry kết thúc ở bất kỳ độ cao nào
When runtime dựng batch skeleton cuối
Then đáy CTA trùng đáy batch, ngay trên footer, không có khoảng trên footer
And điểm neo của cụm chữ cách đáy batch đúng D
And cuộn hết trang thì đỉnh CTA nằm ngay dưới navbar, card thật đã rời màn hình, hàng ô Flow đầu tiên hiện trọn cạnh trên
```

### R3. Tiêu đề luôn lớn hơn nút

Tiêu đề không nhỏ hơn `1.3rem` (20.8px), vẫn lớn hơn nhãn nút (`1rem`). Cỡ chữ gốc riêng, không theo cỡ CTA chung
([trang con R10](detail-pages.md#r10-cta-marquee-hover-và-ảnh-dưới-chữ-trắng)): `min(clamp(2.5rem, 4.5vw, 5rem), 14svh)`,
phone tới 750px `clamp(1.7rem, 8.8vw, 2rem)`. Xuống dòng cân (`text-wrap: balance`) như CTA khác, không dòng nào còn một chữ: dấu cách không ngắt của build
([hero-typography R7](hero-typography.md#r7-không-chữ-mồ-côi-không-dấu-cuối-dòng-chốt)) mất tác dụng khi SplitText tách chữ, trước đó 390px rớt "theo" (2026-12-25). Owner 2026-10-17: cỡ chung làm cụm CTA cao,
Kính phủ hết batch và CTA mất vị trí đẹp ở cuối trang. Hai quy tắc màn thấp
(`max-height: 640px`, rộng tới 750px hoặc từ 751px) có mức tối thiểu `1.3rem`. Tiêu đề
không có transition để runtime đo đúng cỡ mới ngay.

Cụm chữ cao tối đa nửa khu cuối (`CTA_COPY_SHARE`), phần còn lại cho ô Flow. `fitGridCtaHeading` so chiều cao cụm ở cỡ CSS với `0.5 × E`: đủ thì giữ cỡ CSS; thiếu thì
đo lại ở `1.3rem` và nội suy tuyến tính giữa hai cỡ, ghi `font-size` inline vừa đủ chỗ, không dưới `1.3rem` và không quá
cỡ CSS. Ví dụ: 844×390 dùng 20.8px; Sản phẩm quảng cáo ở 1919×917 khoảng 58px thay vì 80px vì có thêm thanh tìm.

```gherkin
Given cửa sổ 844×390
When người xem cuộn tới cuối trang
Then tiêu đề nhỏ lại để cụm chữ cao tối đa nửa khu cuối
And tiêu đề không nhỏ hơn 20.8px
```

### R4. Footer ở cửa sổ nhỏ và điện thoại

Footer ở mọi trang VI/EN không cao quá `38.2%` viewport khi rộng tới 750px hoặc cao tới 640px, để vùng CTA chiếm ít nhất
`61.8%`; giữ nội dung và thứ tự của [footer thường](site-shell.md#r10-floating-cta-và-footer): địa chỉ,
Hotline, Văn phòng, mạng xã hội. Footer gọn (`@media (max-width: 750px)` trong `style.css`):

- Icon mạng xã hội 28px cách 16px, xếp dọc ở cột phải khi điện thoại dọc, xếp ngang khi nằm ngang; đệm dọc 32px; lề hai bên bằng `gutter`; hai số cách
  16px (10px khi cửa sổ cao `≤640px`).
- Dọc: địa chỉ rồi hai số ở cột trái, chữ 18px. Cao khoảng 223px ở 390×844, 211px ở 320×568 (37.1%).
- Cửa sổ cao `≤640px` nằm ngang (cả màn rộng hơn 750px): icon 24px cách 8px, đệm dọc 14px. Dưới 750px địa chỉ hàng
  trên, hai số cạnh nhau hàng dưới. Cao 115px ở 568×320 (35.8%), 89px ở 844×390 (22.9%).
- Laptop rộng hơn 750px, cao 641-799px: đệm dọc 24px, cao 118px ở 1366px, để tiêu đề CTA giữ cỡ CSS.
- Floating CTA không hiện ở cuối trang (đã có nút Zalo của trang) và ẩn khi footer lọt vào viewport (404), nên footer
  không chừa làn nút.
- Icon thay nhãn chữ; nhãn ẩn bằng mắt cho trình đọc màn hình; footer có viền trên.

Cỡ icon, khoảng cách, chiều cao hàng ở [UI](#ui).

```gherkin
Given điện thoại 390×844 ở bất kỳ trang nào
When người xem cuộn tới footer
Then footer gọn giữ địa chỉ, điện thoại trong một cột, icon mạng xã hội xếp dọc bên cạnh, cao không quá 38.2% viewport
And floating CTA không hiện, nút Zalo của trang thay nó
```

### R5. Màn quá thấp

Khi tiêu đề `1.3rem` vẫn không đủ chỗ cho R1, tiêu đề giữ `1.3rem` và `D` lấy nhánh `khoảng giữa + phần dưới điểm neo`
(R2): nút cách đáy batch đúng một khoảng giữa, cụm chữ lấn lên nửa trên ít nhất có thể.

```gherkin
Given viewport 568×280
When người xem cuộn tới cuối trang
Then footer hiện trọn, nút cách đáy batch một khoảng giữa
And tiêu đề 20.8px không đè header hay footer
```

### R6. Parallax của CTA

Cụm CTA trôi chậm hơn nội dung 10% ở mọi chiều rộng bằng một đường code. `syncCtaParallax` lấy độ lệch dọc bằng (đáy
footer trừ `innerHeight`) nhân `-0.1`, tức phần trang còn dưới viewport nhân `-0.1`, bằng 0 đúng tại cuối trang nên vị trí
cuối của R1 và R5 không đổi. Runtime gọi lại trên `scroll` native, trên `site:scroll` khi Locomotive chạy smooth scroll
([shell R8](site-shell.md#r8-scroll-và-history)), sau mỗi lần dựng batch và khi đổi giảm chuyển động. Lớp trôi là
`.detail-cta__copy` (`translate3d`), tách khỏi line reveal của tiêu đề; chỉ `transform` đổi. Ở detail cũng vậy (R9).

CTA cắt phần tràn (`overflow: hidden`), nên độ lệch không lớn hơn khoảng trống phía trên cụm (`offsetTop` của cụm). Chỉ
CTA vừa khít cụm chữ chạm giới hạn này, như chữ phóng to ở màn ngang 838×387; khi đó cụm đứng yên. Tiêu đề có đệm trên
`0.15em` để dấu của dòng đầu không bị mép CTA cắt.

```gherkin
Given CTA đang trong viewport, cách cuối trang 200px cuộn
When người xem cuộn thêm 100px
Then cụm CTA đi lên 90px
And tại cuối trang độ lệch parallax bằng 0
```

### R7. Giảm chuyển động

Với `prefers-reduced-motion: reduce`, không có parallax và khoảng dưới cụm chữ không trượt (R8); CTA đứng đúng vị trí cuối
của R1 hoặc R5. Runtime nghe `change` của media query nên đổi cài đặt khi đang mở trang có hiệu lực ngay.

```gherkin
Given CTA đang lệch parallax giữa đoạn cuối trang
When người xem bật giảm chuyển động
Then độ lệch parallax về 0 ngay, CTA ở đúng vị trí cuối
```

### R8. Đổi cỡ và thanh địa chỉ

`resize` của cửa sổ và `visualViewport` gọi `scheduleResize`: bề rộng đổi thì masonry đo lại và dựng lại batch; chỉ chiều
cao layout viewport đổi thì tính lại batch; cùng chiều cao layout thì không tính lại. Đổi filter dựng lại batch. Cỡ tiêu đề
đo lại khi khóa đo (chỗ còn của R3, bề rộng cụm chữ, `lang`) đổi, khi `ResizeObserver` thấy cụm chữ, CTA hoặc footer đổi
cỡ, và khi font tải xong.

Batch và cỡ tiêu đề theo chiều cao layout viewport (`svh` từ 980px trở xuống), nên thanh địa chỉ ẩn, hiện không dựng lại
skeleton. Vị trí chân chữ đặt bằng CSS theo `50dvh`, nên đúng sau khi thanh địa chỉ đứng yên; mọi `resize` vẫn tính
lại parallax R6 theo `innerHeight` mới, nếu không cụm chữ giữ độ lệch cũ. Sau lần đo đầu, runtime gắn
`data-masonry-cta-settled` ở khung hình kế; từ đó khoảng dưới cụm chữ đổi bằng transition `margin-bottom` thay vì nhảy,
trừ khi giảm chuyển động.

```gherkin
Given điện thoại đang ở cuối trang Advertising
When thanh địa chỉ ẩn rồi hiện lại
Then batch không dựng lại, CTA trượt không giật
And khi thanh địa chỉ đứng yên, cụm chữ nằm giữa nửa dưới khu cuối
```

### R9. CTA cuối related ở detail

Batch `[data-masonry-cta-skeleton]`, cụm `[data-masonry-grid-cta]` và Kính cung là một bộ node, không clone. Mở
detail (`renderPhoto`) runtime dọn batch grid rồi chuyển cả ba sang canvas `[data-detail-canvas]`; về masonry
(`restoreGridEntry`) dọn rồi chuyển về grid. Batch mang `data-masonry-cta-host="grid" | "detail"`. Ở detail
`renderCtaSkeleton` lấy hình học từ `relatedLayout.layout`; `columnBottoms` đã tính phần primary chiếm, nên batch nối
tiếp các cột related, cột chỉ có primary bắt đầu một khoảng giữa dưới primary, cột trống (cột 4 khi related rỗng ở
`split`) bắt đầu từ đầu cột. R1-R8 áp dụng nguyên: `--masonry-cta-top` ghi lên canvas, canvas cao bằng đáy CTA
(`--detail-canvas-height`), related grid giữ chiều cao của related. Footer không có khoảng phía trên ở cả hai
chế độ (R2), `.detail-view` không đệm dưới. CTA trong info primary
vẫn giữ (owner 2026-10-31); related rỗng thì CTA nằm một khoảng giữa dưới primary. Lúc mở detail CTA dựng ở task ngay sau task gắn related
(pha cuối của [detail R7](advertising-detail.md#r7-related); chung task thì 111ms trên A04s); các pha trước, kể cả resize, không dựng batch,
nên card related giữ chỗ trước rồi batch nối sau như masonry (owner 2026-11-01). Sau đó batch dựng lại mỗi lần related xếp lại; xếp lại có chuyển động thì khung batch,
cụm và Kính trượt `0.4s` như masonry. Cụm vào layout mới (sang detail, đổi ảnh detail): sau lần dựng batch kế tiếp tiêu đề, nút về chưa hiện (`TruongThinhDetail.rearmMotion`)
rồi reveal khi vào viewport như lần đầu ở masonry; không vậy thì observer nổ lúc cụm còn ở đầu canvas (owner 2026-11-09).

```gherkin
Given detail ở 1569x912 hoặc 390x844, cuộn tới cuối trang
Then cụm chữ CTA nằm giữa nửa dưới khu cuối, hoặc nút cách đáy khu một khoảng giữa khi cụm cao
And batch nối tiếp các cột related, đáy batch là đáy CTA ngay trên footer
And data-masonry-cta-host là "detail", info primary vẫn có nút của nó
When mở detail từ masonry rồi cuộn tới CTA
Then tiêu đề CTA chạy line reveal, nút fade vào như lần đầu ở masonry
```

### R10. Card related không đi qua primary

Tọa độ related grid; primary chiếm `[0, pw] × [0, ph]`. Hộp `w × h` góc trên trái `p` đè primary khi `p` thuộc
`Z = (−w, pw) × (−h, ph)` (khoảng mở). `planDetourPath` (`masonry/detour-path.mjs`) kiểm đoạn cũ tới mới cắt `Z` bằng slab test;
cỡ hộp là số lớn hơn của cỡ cũ và mới. Cắt thì card đi hai đoạn qua góc vuông `C = (x điểm bên cạnh, y điểm phía dưới)`
(owner 2026-10-31), tổng `0.4s ease`, keyframe góc theo tỷ lệ độ dài; không cắt thì trượt thẳng. Điểm đầu nằm trong `Z`
(resize làm primary lớn lên) thì card xuất phát ngay dưới primary mới. Card cần vòng được Masonry đặt tức thì ở đích rồi
chạy Web Animations trên `translate`; hủy motion related hủy cả animation này. Áp dụng card related và khung
batch (đổi tag giữ khung để chúng trượt); cụm CTA và Kính cung rộng cả lưới nên trượt thẳng; giảm chuyển động đặt thẳng.
Suggestion ghim dưới primary ([detail R5](advertising-detail.md#r5-suggestion)) tự nó không đi vòng, nhưng là vùng cấm thứ hai
(owner 2026-11-07, phone thấy card lòn dưới nó): cùng công thức với `Z` dời theo góc trên trái của suggestion (`origin` của
`planDetourPath`); điểm đầu trong vùng đó xuất phát ngay dưới suggestion, card mới ở cột của nó vào từ đáy suggestion.

```gherkin
Given detail 1569x912 layout split, card ở cột 4 cạnh primary
When bật tag hoặc resize làm card chuyển xuống dưới primary
Then ở mọi frame trong 0.4s hộp của card không giao hộp primary, card tới đúng placement
```

## Giao diện và dữ liệu

| Loại | Tên | Vai trò |
| --- | --- | --- |
| Runtime | `renderCtaSkeleton` (`masonry/runtime.mjs`, nội bộ) | Tính `D`, ghi `--masonry-cta-top`, `--masonry-cta-tail-height`, dựng batch (R2, R5) |
| Runtime | `measureCtaCopy`, `fitGridCtaHeading` | Trả `{ baseline, below }` của cụm chữ; ghi `font-size` inline cho tiêu đề (R1, R3) |
| Runtime | `syncCtaParallax` | Ghi `transform` của `.detail-cta__copy`, không vượt mép trên CTA (R6, R7) |
| Runtime | `scheduleResize`, `refreshFontGeometry`, `ResizeObserver` trên cụm chữ, CTA, footer | Đo lại và dựng lại (R8) |
| CSS var | `--masonry-cta-footer-height`, `--masonry-cta-copy-below` trên CTA | Runtime ghi; CSS đặt chân chữ theo `50dvh` trừ footer (R1) |
| DOM hook | `data-masonry-cta-settled` trên `.detail-cta[data-masonry-grid-cta]` | Bật transition vị trí sau lần đo đầu (R8) |
| CSS | `.detail-cta[data-masonry-grid-cta]`, `.detail-cta__copy`, `h2` (`detail.css`) | Vị trí cụm, cỡ chữ theo breakpoint, đệm, `margin-bottom` âm (R1, R3, R6) |
| CSS | `body.is-masonry-browse .site-footer` (`detail.css`) | `--footer-top-gap: 0px` (R2, R9) |
| Module | `createCtaBatch` (`masonry/cta-batch.mjs`): `attach`, `placed`, `rearmOnPlace`, `arcInView`, `clear`; ghi `data-masonry-cta-host` | Ba node CTA là một bộ; truy vấn, observer cung, motion vào view tính từ gốc batch ở mọi sân (R9) |
| Module | `planAroundPinned`, `planDetourPath`, `segmentCrossesBox` (`masonry/detour-path.mjs`) | Đường đi quanh item ghim (primary, suggestion ghim) cho card related và khung batch, một luật (R10) |
| CSS | `.site-footer` trong các `@media` theo `max-width: 750px`, `max-height: 640px`, `min-width: 751px` kèm `max-height: 799px`, và hướng màn (`style.css`) | Footer gọn (R4) |

Spec không sở hữu file: code nằm trong `masonry/runtime.mjs` ([masonry](advertising-masonry.md)), `detail.css`
([trang con](detail-pages.md)), `style.css` ([shell](site-shell.md)), dùng `createSkeletonFlowFrameLayout`
([skeleton](advertising-skeleton.md)) và `arcGlassGeometry` ([Kính](glass-surface.md)); sửa hành vi ở đó thì cập nhật cả
spec này.

## UI

[Footer gọn](../../../design-system/components/Footer/README.md#footer-gọn),
[Skeleton cuối masonry](../../../design-system/components/Skeleton/README.md) (CTA trên batch),
[motion parallax CTA](../../../design-system/motion.md#smooth-scroll-và-parallax).

## Kiểm tra

E2E cần `pnpm dev`, `BASE_URL`. `advertising-continuation.e2e.mjs` chạy phần CTA ở 360×800, 1440×900, 1440×400, 390×844,
390×568, VI/EN.

| R | Test hoặc command |
| --- | --- |
| R1 | `advertising-continuation.e2e.mjs` (CTA và footer không bị cắt; soft: chân chữ trên đường giữa sai số 1px, nút một khoảng giữa dưới dòng cuối); 320px, route mềm, Back chưa có ca CTA |
| R2 | `advertising-continuation.e2e.mjs` (soft: `footer-top-gap` 0, đáy batch trùng đáy CTA, chiều cao grid); `node --test tests/site/advertising-skeleton-logic.test.mjs` (đáy khung cuối mỗi cột) |
| R3 | `advertising-continuation.e2e.mjs` (tiêu đề từ 20.8px; soft); ca giảm cỡ 1366×645 chưa có test |
| R4 | `footer-consistency.e2e.mjs` (mười ba cỡ, CTA ẩn ở cuối trang, không đè nội dung footer ở 404; soft: icon tròn 38px, 24px ở landscape thấp, nhãn ẩn, không logo, không quá 38.2% viewport kể cả 568×320) |
| R5 | `advertising-continuation.e2e.mjs` (chấp nhận nhánh nút cách đáy CTA một khoảng giữa; soft); 568×280 chưa có ca riêng |
| R6 | `advertising-continuation.e2e.mjs` (100px cuộn lệch 90px, 0 tại cuối; soft); `mobile-layout-parity.e2e.mjs` (`checkCtaReflow`: chữ phóng to ở 390×844 và 838×387, cụm nằm trong CTA, ba engine) |
| R7 | `advertising-continuation.e2e.mjs` (bật giảm chuyển động giữa trang thì độ lệch về 0; soft) |
| R8 | `advertising-continuation.e2e.mjs` (filter và đổi cỡ dựng lại batch); vị trí cụm chữ sau đổi cỡ tại chỗ và thanh địa chỉ chưa có test |
| R9 | `advertising-related-cta.e2e.mjs` (host detail, nút info, CTA không chồng primary, chờ vào màn mới hiện, Back về grid; soft: cụm chữ ở nửa dưới, đáy batch sát footer, đổi tag) |
| R10 | `advertising-detour-path.test.mjs` (fixture); đường đi từng frame của card related là motion, không có test hard (card #1672) |

## Gate còn mở

- Owner chưa duyệt cụm chữ ở nửa dưới, parallax và footer gọn trên demo. Owner.
- A04s: task gắn related dưới gate 50ms từ #668; long task còn lại của lượt mở detail do thread hiệu năng riêng xử lý.
- Mở rộng (owner 2026-11-01): chữ CTA cuối related đổi linh hoạt theo sản phẩm trong "Có thể bạn thích". Chưa có
  hành vi, cần phỏng vấn owner trước khi làm. Owner.
