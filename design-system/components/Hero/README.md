# Hero

Nguồn: CSS `.hero`, `.motion-toggle`, `.scroll-cue`; dữ liệu slide `src/site/content/hero-slides.json`; spec [Chữ hero](../../../docs/designs/site/hero-typography.md).

Khối mở đầu mỗi trang, dựng như một title card: vài chữ rất lớn chiếm màn
hình ([nguồn cảm hứng](../../README.md#nguồn-tham-khảo)). Markup
`section.hero` ở mọi trang, style ở `style.css` (trang chủ) và `detail.css`
(các trang còn lại).

## Ý tưởng title card

- Chữ là nhân vật chính: một kicker nhỏ phía trên, tiêu đề hai dòng rất lớn,
  không nút, không đoạn văn dài.
- Chữ trắng trên ảnh (có `hero-shade` tối để đọc được), chữ `ink` trên nền
  `paper`. `hero-shade` chung mọi hero ảnh: phủ đều `0.2`; độ tối tổng mép trên `0.7` nhạt
  dần, mịn tới đúng `0.2` trong 36% chiều cao hero, mép dưới `0.5`; không lớp ngang; chữ hero có bóng D
  (owner 2026-11-01; hero Advertising chữ đen trên giấy không áp). Ảnh slide đang hiện chưa tải và
  giải mã xong (khung chưa có `.is-media-settled`) thì ảnh ẩn và `hero-shade` ẩn ([Vệt sáng](../LoadSweep/README.md)). Header đổi tone theo nền qua `data-header-tone`.
- Kicker ẩn từ 750px trở xuống (owner 2026-10-18).
- Tiêu đề mọi trang in hoa toàn bộ (owner 2026-10-24).
- Weight: kicker 600 cỡ 1rem. Tiêu đề mọi trang 500 (3 mức weight như Espacio, owner 2026-11-22); trang chủ cả hai dòng 600.
  Phần nghiêng của title mọi hero luôn là `em`, nghiêng và đậm 600 (owner 2026-11-22), một rule chung ở `style.css`.
  Tracking display `tracking-display`.

## Theo trang

| Trang | Nền | Tiêu đề | Kicker |
| --- | --- | --- | --- |
| Trang chủ | Slideshow ảnh full viewport, chữ trắng | Một cỡ cho hai dòng, cả hai 600, dòng 2 nghiêng; lớn hơn các trang khác một bậc | Có |
| Residential, Commercial | Slideshow như trang chủ, `hero-shade` | Chữ hoa 500, phần nhấn `em` 600 nghiêng, line-height 1.4; Residential nhấn dòng 2, Commercial nhấn "tối ưu", "bền bỉ" | Có |
| About | Ảnh đội ngũ, `hero-shade` | Hai dòng weight 500 | Không (owner 2026-10-18) |
| Advertising | `paper`, chữ `ink`; rail và chip dưới title | Chữ hoa 500, chỉ "tầm mắt" (EN "sight") `em` 600 nghiêng, line-height 1.4; trang Công trình nhấn "cảm hứng" | Có |
| Trang công trình (`.project-hero`) | Ảnh công trình, `hero-shade` | `tagline` 1 đến 3 dòng, một chữ nghiêng 600; tiêu đề một dòng thì canh giữa, ba dòng thì dòng giữa canh giữa | Tên công trình (`h1`) chữ hoa 16px 600, phone vẫn hiện, canh giữa; nút "Thiết kế không gian của bạn" `.hero-cta` 16px 700 chữ hoa, cách tiêu đề 32px, kéo tới `#lien-he`, gạch chân 3px khi rê chuột (phone luôn có) |

Hero ảnh cao `100svh`; Advertising cao `100svh - 50px`. Màn ngang thấp (cao tới 640px, như phone xoay ngang): hero đúng một màn hình, dòng tiêu đề tối đa `18svh` (owner 2026-12-13); áp cho mọi trang, trừ hero Advertising giữ chiều cao riêng vì thanh tìm và rail (owner 2026-12-14). Sàn chiều cao `42rem` chung cho mọi trang, cả About (owner 2026-12-14). Ảnh đầu tải ngay với
`fetchpriority="high"`; trang chủ, Residential, Commercial chọn ảnh đầu ngẫu nhiên mỗi lần tải và preload nó
([trang chủ R3](../../../docs/designs/site/page-home.md#r3-hero-slideshow-và-nút-dừng)). Danh sách slide, vùng cắt màn dọc (`--hero-focal-x`, `--hero-focal-y` trên `figure.hero-slide`) và kiểu chuyển động phone (`data-hero-move`, và `data-hero-pan-dir` cho slide lia) do build sinh từ `hero-slides.json`.

## Theo width

Quy tắc đầy đủ ở [hero-typography R2](../../../docs/designs/site/hero-typography.md#r2-bày-chữ-hero-kiểu-espacio).

- **Trên 750px:** khung chữ `min(80%, 62.5rem)` (trang chủ `min(90%, 75rem)`, lớn hơn một bậc), mọi hero chung một cỡ
  `min(7rem, bề rộng khung / 12,5)`. Dòng 1 canh trái, dòng 2 canh phải, kéo lên
  `0,2em` và lồng nhau khoảng 30% dòng ngắn; kicker theo mép trái dòng 1.
- **Từ 750px trở xuống (phone):** khung chữ `calc(100% - 64px)` (lề 32px mỗi
  bên). Mỗi title co vừa khung theo dòng dài nhất của nó (`100cqi /
  --hero-line-em`, tối đa 7rem): ở 384px từ 26px (Commercial EN) tới 60px
  (trang chủ VI). Hai dòng canh giữa, title nằm đúng tâm hero (lệch tối đa
  3px) dù có hay không có hàng chip. Không hiện kicker, trừ trang công trình (kicker là tên công trình, như Espacio).
- **Rail Advertising trên phone:** `.hero-browse` neo theo đáy hero, chừa sẵn
  một hàng chip, nên rail đứng một chỗ như trên PC.
- **Kicker:** 16/22.4, 600 hoa; cách nét chữ title như nhau ở mọi hero,
  `clamp(1.5rem, 3.8vh, 2.2rem)` trừ `--hero-ink-drop`.
- **Không JS:** về cỡ chung 12,5em, hai dòng sát hai mép khung.
- Scroll cue chữ hoa 12.8/17.92, cách đáy hero 45px (`> 1200`), 30px
  (`<= 1200`), 60px (`<= 750`); không nhận click khi đã ẩn.

## Control trên hero

- **Nút dừng slideshow** `button.motion-toggle` (trang chủ, Residential, Commercial): ẩn khỏi mắt, chỉ hiện khi focus bằng bàn phím (owner 2026-12-13, WCAG 2.2.2); tròn `44 × 44`, nền đen alpha
  0.4, viền 1px trắng alpha 0.58, icon `16 × 16` đổi giữa pause và play; góc phải dưới, cách đáy 98px ở 1440,
  96px ở 390 ([trang chủ R3](../../../docs/designs/site/page-home.md#r3-hero-slideshow-và-nút-dừng)).
- **Scroll cue** `button.scroll-cue`: nhãn "CUỘN XUỐNG" `label` 12.8px 700 trắng, khung `128 × 33.9`, giữa đáy hero
  (cách đáy 45px ở 1440, 24px ở 390 trên trang chủ; About cách đáy như Residential, Commercial: 30px tới 1200px, 60px tới 750px); bấm thì cuộn tới section kế. Có cả trên About; trang có lưới masonry (Sản phẩm quảng
  cáo, Công trình) không có (owner 2026-11-18).

## Motion

- Tiêu đề: word fade `data-motion-words`, `1s expo.out`, stagger `0.2s`.
- Kicker: trượt vào từ `x -60px`, `0.6s cubic-bezier(0, 0, .26, 1)`; trang công trình lúc 1.2s, ẩn từ khung đầu.
- Nút hero trang công trình `data-motion-hero-fade`: hiện dần lúc 1.8s.
- Khối chữ Advertising: `scale 1.2 → 1` trong `2.5s`; ảnh About và trang công trình (`.hero-photo`) `scale 1.2 → 1.005`,
  `2.5s ease`.
- Trang chủ, Residential, Commercial: slideshow zoom `scale 1.06 → 1` trong `6.6s sine.inOut` (điện thoại: slide `zoom-out` `1.1 → 1`, slide `pan` lia thẳng một trục `8%` chiều cao khung, cùng thời lượng; reduced motion không lia); thứ tự toàn bộ slide, gồm ảnh
  đầu, ngẫu nhiên mỗi lần tải.
- Reduced motion hiện ngay trạng thái cuối. Chi tiết ở
  [Motion](../../motion.md#text).

Preview hiện hero trang chủ ở trạng thái cuối (`motion-fallback`).

## Chú thích thuật ngữ

- **Title card**: màn chữ lớn giới thiệu cảnh mới, như trong phim hoặc game.
- **Kicker**: dòng chữ nhỏ phía trên tiêu đề.
- **Hero shade**: lớp tối phủ ảnh để chữ trắng đọc được.
- **Word fade**: chữ hiện dần theo từng từ.
