# Header

Nguồn: CSS `.site-header`, `.desktop-nav`, `.menu-button`; spec [Shell](../../../docs/designs/site/site-shell.md), [Header trên màn cảm ứng](../../../docs/designs/site/phone-header-scroll.md).

Thanh điều hướng cố định đầu trang: brand lockup, nav bốn route (Nhà ở, Kinh doanh, Công trình, Quảng cáo) và nút
mở full menu. Markup ở mọi trang (`<header class="site-header">`), style ở
`src/site/style.css`, trạng thái do `src/site/motion.js` gắn.

## Cấu trúc

- Grid ba cột: track brand (`brand-header-track-width`), nav, nút menu 65px;
  cách cột 70px; padding `35px 35px 0`.
- Hàng cao `header-row-height`; khi thu gọn còn
  `header-collapsed-row-height`, padding dọc 10px (20px ở `<= 750`).
- Nút menu vuông, không pill. Nav chữ hoa 600, 1rem; `motion.js` ẩn nav
  (`is-space-hidden`, `inert`) khi breakpoint tắt nó hoặc nav xuống dòng, bị
  cắt, đè lên lockup hay nút menu; nút menu luôn còn.

## Hình học

Đo trên website ngày 2026-10-04 (px).

| Width | Cao expanded | Cao sticky | Padding expanded | Padding sticky | Cách cột | Lockup expanded | Nút menu |
| --- | ---: | ---: | --- | --- | ---: | --- | --- |
| `<= 750` | 77.59 | 90.64 | `20px 20px 0` | `20px 20px` | 15 | `222.63 × 57.59` | `65 × 57.59` |
| `751–1200` | 85.39 | 81.39 | `25px 25px 0` | `10px 25px` | 25 | `222.63 × 57.59` | `65 × 60.39` |
| `> 1200` | 102.52 | 81.39 | `35px 35px 0` | `10px 35px` | 70 | `260.97 × 67.52` | `65 × 67.52` |

- `<= 750`: lề hai bên 20px từ 2026-11-30 (owner: logo và icon menu xa mép hơn một tí; trước là 15px); dưới 340px giữ 15px để logo không chạm nút menu. Logo cách mép trên bằng mép trái, 20px, cả expanded lẫn sticky và header điện thoại (owner 2026-12-13). Mọi màn cảm ứng (điện thoại, tablet, dọc hay ngang) dùng cùng header này, một cỡ, luôn hiện; nét icon menu cách mép phải bằng mép trên và dưới (owner 2026-12-14); header cảm ứng cao 80px kể cả viền: hàng 48px, lockup cao 48px, padding 15.5px (owner 2026-12-14: "chiều cao navbar trên các thiết bị di động = 80px").
- Lockup sticky `191.88 × 49.64` mọi width.
- Nav ẩn tới 750px; bốn link một hàng, chữ hoa 600 16/22.4, chỉ hiện khi
  đủ chỗ (từ khoảng 1040px; hẹp hơn thì `is-space-hidden`, còn nút menu).
  Tới 1400px nav canh giữa, khe giữa các link co lại (tối đa 44.46px); trên
  1400px khe 39.46px, lệch trái 10% như Espacio.
- Hamburger `35 × 19`, nét 3px; hover hoặc focus thì dòng trên và dưới co
  một nửa, dòng giữa giãn gấp đôi; nhấn thì nút `scale(.8)`.
- Underline nav cao 3px, cách chữ 4px; nghỉ `scaleX(0)` neo phải, hover hoặc
  đang chọn `scaleX(1)` neo trái.
  Trang detail (card sản phẩm quảng cáo `body.is-detail`, trang công trình
  `body.is-project-detail`) giữ `aria-current` nhưng underline đang chọn về
  `scaleX(0)`, chỉ chạy ra khi hover hoặc focus.

## Trạng thái

| Lớp | Khi nào | Hiển thị |
| --- | --- | --- |
| mặc định | Trên hero ảnh | Nền trong, chữ trắng |
| `is-brand-inverse` | Nền tối | Lockup trắng |
| `is-ink` | Trang nền trắng, hoặc veil chuyển trang phủ kín | Chữ `ink`, đổi ngay không tween |
| `is-collapsed` | `scrollY > 100` | Nền `white`, viền dưới 1px `#d3d3d3`, chữ `#2f2f2f` |
| `is-brand-color` | Sticky hoặc nền trắng | Mark CMYK ([state machine](../../brand.md#state-machine-màu)) |
| `is-hidden` | Cuộn xuống giữa trang | `translateY(-100%)`; `:focus-within` luôn hiện |
| `is-scroll-away` | Trang chi tiết Advertising có chuột, header đang trôi theo trang | `translateY(-scrollY)` inline, không transition |

Timing collapse, ẩn/hiện, FLIP lockup ở [Motion](../../motion.md#shell). Collapse: FLIP lockup và navbar
`0.3s expo.out`; nền (`.is-surface`, vẽ ở `::before`), viền và chữ crossfade dài một phần năm nhịp (owner 2026-12-13): thu gọn thì fade vào từ đầu nhịp rồi nền co cùng logo và navbar, mở ra thì nền giãn cùng logo và navbar, fade ra trong một phần năm cuối; cỡ lớn nhất của nền là lúc logo lớn nhất cách đều cạnh trên và cạnh dưới nền; thu gọn thì mark lật ngay lúc bắt đầu, mở ra thì mark giữ CMYK tới khi nền bắt đầu fade rồi mới lật (owner 2026-11-29) ([Brand Motion](../../brand.md#motion)).

## Chú thích thuật ngữ

- **Sticky**: trạng thái header thu gọn khi đã cuộn.
- **FLIP**: đo vị trí đầu, cuối rồi nội suy bằng transform.
