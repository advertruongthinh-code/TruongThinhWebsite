# Suggestion "Có thể bạn thích"

Nguồn: `src/site/masonry/suggestion-slideshow.mjs`, `src/site/masonry/push-rotator.mjs` (lõi đồng hồ, sóng, đẩy ngang); CSS `.detail-view__suggestion`; spec [Detail](../../../docs/designs/site/advertising-detail.md).

Danh sách tối đa bốn nút gợi ý nhóm sản phẩm cùng loại, là card ghim đầu
related cạnh [Primary](../Primary/README.md): bốn cột thì đầu cột 4 ngang đỉnh
primary, ít cột hơn thì cột trái ngay dưới primary (owner 2026-11-22). Runtime `masonry/runtime.mjs`
(`selectSuggestions`) chọn tag, `masonry/suggestion-slideshow.mjs` chạy
chuỗi ảnh nền.

## Hành vi

- Mỗi nút một dòng, nền là ảnh cover crop của tag kèm lớp tối, nhãn chữ trắng
  600 căn giữa, đủ chữ.
- Bấm để lọc ảnh liên quan theo tag; chỉ một tag bật, bấm lại để tắt. Trạng
  thái bật dùng `aria-pressed`, khác hover và focus; thứ tự nút không đổi khi
  bật hoặc tắt.
- Nút chưa bật giữ ảnh 5s như
  [slideshow hero](../../motion.md#suggestion-và-detail), ảnh không zoom, rồi ảnh mới đẩy ngang
  ảnh cũ trong `0.9s` (đường cong đẩy không có token CSS, xem [token motion](../../motion.md#token-motion)); nút sau trễ nút trước `0.4s` thành sóng. Nút đang bật
  và reduced motion giữ ảnh tĩnh.
- Lớp tối `0.5` chỉ hiện khi ảnh nền đã giải mã xong (cùng ảnh, fade `0.45s`; chưa xong thì chỉ có vệt, nhãn vẫn có bóng D), giữa hai mức `0.4` và `0.6` của Pinterest; hover chuột hoặc focus bàn
  phím không đổi độ tối, nhãn chạy [gạch chân](../../motion.md#motion-theo-bề-mặt-ui) như nav
  và portal; ảnh không zoom. Nút đang bật không có lớp tối, không gạch chân.
- Ảnh nền chưa giải mã xong thì nút chưa bật (có `data-media-frame`) hiện [Vệt sáng](../LoadSweep/README.md)
  phủ cả nút, nhãn vẫn đọc được.

Preview chụp tại một thời điểm của chuỗi ảnh nên ảnh nền có thể khác lần chụp
sau.

## Chú thích thuật ngữ

- **Tag**: nhãn phân loại sản phẩm trong một nhóm.
- **Cover crop**: cắt ảnh cho phủ kín khung.
