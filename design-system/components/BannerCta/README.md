# Banner CTA

Nguồn: CSS `.legacy-closer`, `.legacy-copy`, `.detail-cta`; spec [Ba trang con](../../../docs/designs/site/detail-pages.md).

Khối "Giữ nghề. Không ngừng làm mới." cuối trang chủ, cả khối dẫn sang About.
Rule chữ CTA chung (tiêu đề, nhãn nút, hover) dùng cho cả `.detail-cta` của Nhà ở,
Kinh doanh, Giới thiệu và CTA Advertising ([trang con R10](../../../docs/designs/site/detail-pages.md#r10-cta-marquee-hover-và-ảnh-dưới-chữ-trắng)).
Markup `section.legacy-closer` trong `src/site/index.html`; số đo và hành vi
đầy đủ ở [cảm giác cuộn R5](../../../docs/designs/site/scroll-feel.md#r5-khối-giữ-nghề-theo-banner-cta-của-espacio).

## Cấu trúc

| Cửa sổ | Cao khối | Gutter hai bên | Khoảng dưới khối |
| --- | --- | --- | --- |
| Trên 1200px | 600px | 35px, rộng tối đa 1500px | 90px |
| 961 tới 1200px | 500px | 25px | 90px |
| 751 tới 960px | 400px | 25px | 60px |
| 579 tới 750px | 400px | 15px | 60px |
| Tới 578px | 400px | 15px | 30px |

Bảng trên là của khối "Giữ nghề". `.detail-cta` có ảnh là [khu cuối trang](../../../docs/designs/site/site-shell.md#r14-khu-cuối-trang)
(owner 2026-12-25): cao bằng phần màn hình giữa navbar và footer, cách mỗi phía một `gutter`.

- Ảnh phủ kín (`object-fit: cover`), lớp đen opacity `0.2`, không parallax.
- Vùng chữ rộng 85% khối, căn giữa, khối cao theo chữ khi chữ dài. Tiêu đề style
  `cta-title`: chữ thường, weight 500, cỡ `--cta-title-size`
  (`clamp(3.2rem, 6vw, 7rem)`), line-height `0.98`. Dấu chấm cuối không treo: cả dòng
  kể cả dấu nằm giữa khối. CTA Advertising giữ cỡ riêng nhỏ hơn
  (`min(clamp(2.5rem, 4.5vw, 5rem), 14svh)`) để cụm CTA và Kính không phủ hết batch.
- CTA Advertising có khe thanh tìm kiếm `[data-search-dock]` ngay dưới tiêu đề, cao cố định 50px; thanh tìm kiếm tự chuyển vào khe
  ([masonry-live-layout R6](../../../docs/designs/site/masonry-live-layout.md#r6-chế-độ-tìm-kiếm)). CTA trang Công trình không có khe.
  Link "Trao đổi ý tưởng" (`.legacy-link`) nằm dưới khe, cách khe `--masonry-cta-link-gap` để khoảng trên và dưới thanh bằng nhau
  theo mắt; cả cụm đứng ở nửa dưới màn cuối, nửa trên để cho ô Flow (owner 2026-12-26, [Thanh tìm kiếm R4](../../../docs/designs/site/search-bar.md#r4-khe-cta)).
- Nhãn nút `.legacy-link` + `.portal-subtitle` ("VỀ CHÚNG TÔI", "GỌI ZALO TƯ VẤN"):
  16px, viết hoa, không mũi tên; subtitle (nếu có) nằm trên tiêu đề. CTA trang con
  đặt nét chữ nhìn thấy của tiêu đề (không tính dấu) đúng tâm khối theo chiều
  dọc, subtitle và nút treo hai bên. Tiêu đề, nút ghim hàng lưới nên CTA không subtitle
  (Giới thiệu, owner 2026-11-24) vẫn giữ tiêu đề ở tâm.
- Hover: ảnh `scale(1.1)` `0.6s ease-out`, gạch chân 3px của nhãn chạy từ trái;
  lớp bấm phủ cả khối. CTA Advertising là ngoại lệ: không ảnh, chỉ hover nút.
  Focus giữ focus ring của Design System.
- Chờ ảnh: khối chưa có `.is-media-settled` (ảnh chưa tải và giải mã xong) thì ảnh ẩn trên nền
  `media-loading-surface` và lớp tối `::after` ẩn, chữ trắng vẫn hiện; ảnh lỗi giữ lớp tối ẩn
  ([Vệt sáng](../LoadSweep/README.md)).
- Vào viewport: line reveal của tiêu đề ([motion](../../motion.md)), link hiện
  sau 0.3s.

Preview hiện trạng thái cuối, không motion.
