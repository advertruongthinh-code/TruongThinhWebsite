---
title: Chữ hero kiểu espacio, xuống dòng chốt và khoảng cách dòng đều
status: live
source: []
tests:
  - tests/site/hero-typography.e2e.mjs
  - tests/site/hero-text-shadow.e2e.mjs
  - tests/site/text-mask-hidden.e2e.mjs
  - tests/site/orphan-words.e2e.mjs
notion: https://app.notion.com/p/3fd332849a0e81bfac09f20245186976
updated: 2026-11-23
---

# Chữ hero kiểu espacio, xuống dòng chốt và khoảng cách dòng đều

## Mục đích

Chữ trong hero phải đọc rõ, nằm giữa vùng hero và có nhịp dòng gần giống nhau giữa các trang. Không dấu tiếng Việt
nào bị cắt hay đè lên dòng khác, từ 320px tới màn hình PC lớn. Cách bày chữ học từ hero của espaciohomedesign.com.
Các đoạn văn cùng loại có khoảng cách dòng bằng nhau. Spec không đổi motion
([first-load-parity](first-load-parity.md)), font và màu.

## Hành vi

### R1. Xuống dòng theo chốt của owner

Mỗi title dưới đây nằm đúng hai dòng ở mọi bề rộng. Subtitle nhỏ của portal trang chủ (cùng nội dung, một dòng)
giữ bố cục riêng.

| Chỗ | VI dòng 1 | VI dòng 2 |
| --- | --- | --- |
| Hero trang chủ | Làm chắc | Làm khác |
| CTA "Giữ nghề" trang chủ | Giữ nghề | Không ngừng làm mới |
| Hero Residential | Nơi tái tạo | năng lượng sống |
| Hero Commercial | Thiết kế tối ưu | Vận hành bền bỉ |
| Hero Advertising | Để thương hiệu | luôn trong *tầm mắt* |

Bản EN tách hai dòng ở cùng vị trí ý nghĩa. Câu Commercial mới thay "Thiết kế để bán tốt. Thi công để vận hành bền."
Bản EN là "Designed to perform / Built to last" (owner duyệt 2026-10-18).
Commercial nhấn "tối ưu", "bền bỉ" (EN "perform", "last") bằng `em` nghiêng. Residential dòng 2 "năng lượng sống" nghiêng. Advertising kicker là "Sản phẩm tiêu biểu" / "Our featured products", chỉ "tầm mắt" (EN "sight") nghiêng (owner 2026-11-22). Trang chủ dòng 2 "Làm khác" nghiêng.

Phần nghiêng của title mọi hero (trang tĩnh, trang Công trình, trang chi tiết công trình) luôn là `em` và luôn đậm 600, mức đậm nhất trong 3 mức weight của site (owner 2026-11-22). Phần không nghiêng giữ 500, riêng trang chủ cả hai dòng 600.

Weight chữ toàn site chỉ 3 mức như Espacio (owner 2026-11-22): 400 cho đoạn văn, số thứ tự, tiêu đề chữ thường kiểu câu (kể cả phần nghiêng, trừ phần nghiêng của title hero); 500 cho tiêu đề lớn chữ hoa, tiêu đề vừa (nhóm menu, "Trụ sở / Xưởng / Tư vấn") và tiêu đề CTA; 600 cho nhãn nhỏ chữ hoa (menu, nút, kicker, chú thích ảnh, tên dự án, "Đọc tiếp"). Không dùng 700, 300, 200.

### R2. Bày chữ hero kiểu espacio

Áp cho title chính của mọi hero: Trang chủ, Residential, Commercial, About, Advertising, trang cụm và trang sản
phẩm Advertising (`.hero > .hero-content > h1` hoặc `p.hero-title`, trừ kicker).

- Khung chữ rộng `min(80%, 62.5rem)`, từ 750px trở xuống `calc(100% - 64px)` (lề 32px mỗi bên để title không sát viền) (owner audit
  2026-10-18). Title nằm giữa hero theo hai chiều.
- Mỗi dòng là một khối. Trên 750px dòng 1 canh trái, dòng 2 canh phải; từ 750px trở xuống hai dòng canh giữa.
  Dòng 2 kéo lên `0,2em`, line-height 1,4, chữ in hoa.
- Trên 750px hai dòng lồng nhau một phần như trang chủ EN: cặp dòng rộng bằng tổng hai dòng trừ 30% dòng ngắn; khung
  rộng hơn cặp thì hai dòng dồn đều vào giữa, kicker theo mép trái dòng 1 (lệch vào 0,5rem).
- Từ 750px trở xuống chỉ title nằm ở tâm hero theo chiều dọc (lệch tối đa 3px), dù có hay không có hàng chip.
  Phone không hiện kicker (ẩn kiểu `.sr-only`, h1 vẫn còn cho trình đọc màn hình). Mỗi title co vừa khung theo dòng
  dài nhất của nó (`100cqi / --hero-line-em`, tối đa 7rem), nên cỡ khác nhau giữa các trang: 384px từ 26px
  (Commercial EN) tới 60px (trang chủ VI). Hero dạng grid (Trang chủ, About, Advertising) dùng hàng trên và hàng
  dưới cùng `1fr`; thiếu chỗ thì hàng giãn, không đè. Hero About không có kicker ở mọi bề rộng (owner audit
  2026-10-18).
- Rail và chip Advertising trên phone neo như PC: khối `.hero-browse` neo theo đáy hero, chừa sẵn một hàng chip, nên
  rail đứng một chỗ dù trang có hàng chip hay không; hàng chip chỉ một hàng ([taxonomy R3](advertising-taxonomy.md#r3-rail-cụm-và-sản-phẩm)). Từ 751px khối này là
  `display: contents`, bố cục cũ giữ nguyên.
- Kicker cách nét chữ title như nhau ở mọi hero: `margin-bottom: clamp(1.5rem, 3.8vh, 2.2rem)` trừ `--hero-ink-drop`
  (khoảng trống trên nét hoa của dòng 1 so với "Ể", đo bằng canvas), nên title không dấu không bị cách xa hơn.
- Trên 750px trang chủ có khung chữ rộng hơn, `min(90%, 75rem)`, nên title lớn hơn các trang khác một bậc (x1,2): 96px ở
  1440px, 55px ở 768px (owner 2026-10-24). Phone giữ khung chung.
- Trên 750px mọi hero chung một cỡ: `min(7rem, bề rộng khung / 12,5)`. Câu dài nhất hiện có ("Designed to perform") khoảng
  12 em, nên mọi hero cùng cỡ và khoảng cách hai dòng như nhau ở cùng bề rộng.
- Có JS: `motion.js` (`fitHeroLines`) đo dòng dài nhất theo em (cộng 1% cho hinting) vào `--hero-line-em` và gắn
  `data-hero-fit`, cùng `--hero-pair-em` cho title hai dòng, ghi lên `hero-content`. Dòng không xuống dòng và chỉ
  co thêm khi câu dài hơn 12,5 em. Chạy trước SplitText và trước khi motion đọc vị trí; đo lại khi đổi ngôn ngữ
  hoặc font tải xong, không đo lại ở mỗi lần layout (đo ép style cả trang).
- Không JS hoặc `motion-fallback`: cùng cỡ chung nên câu hiện có vẫn hai dòng; hai dòng nằm sát hai mép khung vì
  không có số đo cặp dòng.
- Hero có `overflow-anchor: none`: chữ đổi cỡ sau khi mount nên node trong hero không được làm scroll anchor; nếu không,
  Back về trang đã cuộn lệch 23px trên WebKit (2026-10-19).
- CTA "Giữ nghề" giữ cỡ CTA chung; cùng cơ chế đo, mỗi dòng chỉ co khi không vừa khung.
  Không JS: cỡ chữ tối đa `100cqi / 5` để từ dài nhất vừa khung khi chữ phóng to 200%; dòng được xuống hàng.
- Token `portal-kicker`, `portal-title`, `portal-tagline` của [Design System](../../design-system/) chỉ sửa sau khi
  owner duyệt (mục UI).

### R3. Không cắt dấu, không đè dòng

Ở mọi bề rộng từ 320 tới 2560px, khung glyph thật của mọi ký tự (kể cả Ể, Ệ, Ấ, Ỗ, Ự) nằm trong mask của dòng
đó. Glyph của hai dòng kề nhau không chồng lên nhau. Trang không cuộn ngang. Mask chữ đo ink thật bằng Canvas `TextMetrics` (`--mask-ink-overflow`, mở cả hai cạnh clip) và dựng lại khi font sẵn sàng, resize, đổi ngôn ngữ, không dùng padding cố định.

```gherkin
Given mọi trang có hero, VI và EN
When render ở 320, 360, 375, 384, 390, 411, 768, 1024, 1280, 1440, 1920 và 2560 px
Then mỗi câu ở R1 đúng hai dòng
And khung glyph của mọi ký tự nằm trong mask dòng của nó, cả lúc motion bắt đầu và lúc motion xong
And khung glyph của hai dòng kề nhau không giao nhau
And document không rộng hơn viewport
```

### R4. Đoạn văn cùng loại có khoảng cách dòng bằng nhau

Đoạn văn cùng loại có cùng line-height ở mọi trang. Cùng loại nghĩa là cùng class, hoặc cùng vai trò như
intro, note, timeline, khối chữ lớn có mask. Trong một khối, khoảng cách các baseline liên tiếp lệch không quá 1px.
Khối có `.line-mask` hay `.heritage-line` phải đạt điều này ở trạng thái cuối của motion.

```gherkin
Given mọi trang, ở 390 và 1440
When đo baseline từng dòng của mọi đoạn văn và khối chữ có mask, sau khi motion xong
Then trong cùng khối, các khoảng baseline lệch nhau không quá 1 px
And các khối cùng loại có cùng line-height tính theo cỡ chữ
```

### R5. Ngoài phạm vi

Không đổi font, màu, motion, ảnh hero, hay câu nào ngoài 5 câu ở R1 (bóng chữ ở R6 không tính là đổi màu). Ngoại lệ: dấu câu EN theo VI (owner 2026-10-18, [rule](../../design-system/content.md#song-ngữ-vien)); hero About EN là "Proven craft / Earned trust"; dấu cuối dòng theo R7.

### R6. Bóng chữ hai lớp trên ảnh (ngoại lệ Design System)

Giữ lớp tối hiện có (`.hero-shade`, `.portal-shade`, `.detail-cta::after`: portal và CTA `0.5`, mọi hero ảnh phủ đều
`0.2`, độ tối tổng mép trên `0.7` nhạt dần, mịn tới đúng `0.2` trong 36% chiều cao hero, mép dưới `0.5`, không có lớp
mép trái), thêm `text-shadow` hai lớp, cùng bóng với player và nút "Có thể bạn thích" của
[primary-video-player R4](primary-video-player.md):
`0 0 2px` đen `0.5` dưới `0 0 12px` đen `0.4`. Một biến CSS `--text-shadow-d` trong `:root` giữ giá trị, `--text-shadow-reach`
(12px) là bán kính quầng ngoài.

- Áp cho chữ trắng trên ảnh: `.portal-copy` (kicker, title, tagline), `.legacy-copy` ("Giữ nghề"), `.detail-cta` có ảnh và hero
  trang chủ, Nhà ở, Kinh doanh, Giới thiệu (tiêu đề, kicker, chữ CUỘN; owner 2026-11-01 áp lại sau khi bỏ 2026-10-26;
  nút CUỘN là `button` nên có selector riêng vì UA đặt `text-shadow: none` cho form control). Lớp tối hero giữ nguyên.
- Không áp: hero Sản phẩm quảng cáo (`.detail-index-hero`, chữ `ink` trên giấy), CTA lưới của trang Sản phẩm quảng cáo,
  header khi tông `ink`.
- Mask chữ (`.hero-line-mask`, `.line-mask`, `.portal-title-mask`, `.detail-line`, `.motion-line-mask`) nới `clip-path`
  thêm `--text-shadow-reach` mỗi cạnh để quầng không bị cắt.
- Vì mask nới thêm 12px, dòng chưa reveal tụt xuống `maskHiddenY` (motion.js): tối thiểu 2em, và không thấp hơn
  đáy mask cộng `0.6em + 8px + --text-shadow-reach`. Chỉ tụt 2em thì chữ nhỏ (kicker portal, kicker hero trang con)
  lộ đỉnh chữ và dấu qua vùng nới trước khi motion chạy. Chữ lớn vẫn tụt 2em, nên motion không đổi.
- Lúc dòng đang ẩn hoặc đang trồi lên, dòng không có bóng và mép dưới mask không nới vùng bóng (class
  `is-text-masked` đặt `text-shadow: none`, `--mask-shadow-bottom: 0px`); chữ chỉ hiện từ đáy mực của chính nó.
  Tween reveal xong mới gỡ class: mask mở 12px dưới, bóng hiện dần 0.6s (bóng chỉ fade sau khi
  motion xong). Nới cả lúc trồi thì chữ nhỏ hiện lơ lửng nửa trên dưới chỗ đứng.
- Design System ghi "không có text-shadow"; đây là ngoại lệ có chủ đích. Ghi vào `design-system/` chỉ khi owner "ok" trong
  thread làm việc này (gate Design System).

```gherkin
Given trang chủ, Nhà ở, Kinh doanh, Về chúng tôi ở 1440
When đọc text-shadow của chữ portal, "Giữ nghề" và CTA có ảnh
Then là "0 0 2px" đen 0.5 và "0 0 12px" đen 0.4
And clip-path của mask dòng nới ra ngoài hộp ít nhất 12px mỗi cạnh
```

```gherkin
Given Trang chủ, Nhà ở, Kinh doanh, Về chúng tôi, Sản phẩm quảng cáo ở 1440 và 390, VI và EN, chưa cuộn
When đo đỉnh hộp chữ của mọi dòng đang tụt dưới mask so với mép clip-path
Then đỉnh chữ nằm dưới mép clip-path, không dòng nào lộ ra trước khi reveal
And mép dưới mask của dòng đang ẩn không nới vùng bóng
When cuộn hết trang và các tween reveal chạy xong
Then không mask nào còn cắt vùng bóng dưới
```

```gherkin
Given trang chủ, Nhà ở, Kinh doanh, Về chúng tôi, intro hero chạy xong
When đọc text-shadow của title hero và chữ CUỘN trang chủ
Then là "0 0 2px" đen 0.5 và "0 0 12px" đen 0.4

Given trang Sản phẩm quảng cáo
When đọc text-shadow của title hero và title CTA lưới
Then đều là none
```

### R7. Không chữ mồ côi, không dấu cuối dòng chốt

Owner 2026-11-14. Hai quy tắc chung toàn site, VI và EN, mọi bề rộng 384 tới 1920:

- Đoạn văn không kết thúc bằng một chữ đứng lẻ ở dòng cuối. `body` đặt `text-wrap: pretty` một lần trong
  `style.css`; mọi khối chữ thừa hưởng, tiêu đề đặt `balance` riêng giữ `balance`. Chromium không luôn kéo một chữ
  dài xuống, nên lúc build `tieOrphans` (`scripts/site/prepare-static-assets.mjs`) nối hai chữ cuối bằng dấu cách
  không ngắt trong mọi phần tử chữ song ngữ thuần (có `data-en`, không thẻ con) nằm trong `<main>`, cả VI, EN;
  `<head>`, header, menu giữ nguyên chữ. Nhãn hai chữ ("Main materials", "Hôm nay") nằm trọn một dòng; dấu như `·`
  đi cùng chữ sau nó; heading kết thúc bằng phần nghiêng (`i`, `em`) nối phần đó với chữ trước.
- Hai chữ cuối phải vừa một dòng của cột: chỗ nào không vừa thì hạ cỡ chữ chỗ đó (owner 2026-11-14), nếu không
  `overflow-wrap: anywhere` bẻ giữa chữ. Đã hạ: `.detail-heading h2` phone 3rem; năm mốc `.about-journey__year` không xuống dòng từ 981px, tới
  980px được xuống dòng; `.blk-contact__title` có cặp chữ cuối dài hơn 15 ký tự (VI hoặc EN, gắn lớp `--long-tail` lúc build) 32px trên phone; `.detail-lead__title` dưới 345px co theo màn (`min(var(--espacio-title), 11.6vw)`) vì cặp "years dedicated" của About EN rộng 7.75em.
- Tiêu đề xuống dòng có chủ đích (tagline hero khối, `*-line-mask`, heading chia phần có `data-en` riêng, câu có
  `<br>`) không để `,` `.` `;` ở cuối dòng, kể cả dòng cuối; tiêu đề CTA cùng quy tắc. Một regex `LINE_END_PUNCT`
  trong `scripts/site/blocks.mjs`: validator khối báo lỗi tagline, `pnpm qa:content` báo lỗi các dòng trong HTML.

```gherkin
Given mọi trang VI và EN ở 384, 390, 768, 1024, 1280, 1440, 1920
When đo từng khối chữ bằng Range rects
Then không khối chữ nhiều dòng nào trong main có dòng cuối chỉ một chữ
And hai chữ cuối của mọi khối vừa một dòng của cột
And không trang nào cuộn ngang
And không dòng chốt nào của tiêu đề kết thúc bằng , . hoặc ;
```

## UI

Token chữ hero và portal trong [Design System](../../design-system/). Chỉ đổi `design-system/` sau khi owner tự audit
kết quả trên PC và phone và duyệt; sau đó republish theo
[design-system R5](design-system.md#r5-publish-lên-claudeai).

## Kiểm tra

| R | Test hoặc command |
| --- | --- |
| R1, R3 | `tests/site/hero-typography.e2e.mjs`: số dòng từ Range rects, nét bị cắt (ảnh có và không clip), hai dòng chồng pixel, cuộn ngang; 12 bề rộng, VI và EN; thêm ảnh có và không clip-path của chữ nối heritage ([page-home R7](page-home.md#r7-heritage-montage)) |
| R2 | Cùng test (cỡ và vị trí qua số dòng, tràn); bảng số đo espacio qua phiên PC còn mở |
| R4 | Cùng test: baseline mọi đoạn văn ở 390 và 1440 |
| R6 | `tests/site/hero-text-shadow.e2e.mjs`: text-shadow hai lớp ở portal, "Giữ nghề", CTA có ảnh, hero bốn trang (tiêu đề, chữ CUỘN) cũng có bóng; none ở hero và CTA lưới Sản phẩm quảng cáo; clip-path mask nới 12px; ảnh trước/sau trên PC và phone trong mô tả PR |
| R7 | `tests/site/orphan-words.e2e.mjs`: Range rects mọi khối chữ trong main, 19 trang mẫu VI/EN, 7 bề rộng, không cuộn ngang; `tests/site/blocks.test.mjs` (tagline), `pnpm qa:content` (HTML) |
| R6 (dòng ẩn) | `tests/site/text-mask-hidden.e2e.mjs`: mọi dòng chưa reveal nằm dưới mép clip-path, mép dưới không nới lúc ẩn, reveal xong mở lại; 5 trang, 1440 và 390, VI và EN |

## Gate còn mở

- Owner audit trên PC và phone trước khi cập nhật Design System.
- Đo lại espacio (R2) qua phiên PC, so với cỡ chung 12,5 em.
- R4 chờ owner chỉ đoạn văn thấy lệch (ba mức line-height đang có: 1,4 phần lớn, 1,45 timeline About, 1,5 đoạn chữ
  nhỏ không class). [CẦN LÀM RÕ: owner thấy lệch ở đoạn nào, trên PC hay phone]

## Chú thích thuật ngữ

- **Hero**: khối mở đầu trang, gồm ảnh hoặc nền lớn và title chính.
- **Kicker**: dòng chữ nhỏ phía trên title.
- **Mask**: khung `overflow: hidden` bọc một dòng chữ để chữ trượt vào khi có motion.
- **Glyph**: hình vẽ của một ký tự, kể cả dấu.
- **Baseline**: đường chân của chữ trong một dòng.
- **Token**: giá trị thiết kế dùng chung, đặt tên trong Design System.
