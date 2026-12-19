# Floating CTA

Nguồn: CSS `.floating-cta`, icon `src/site/partials/zalo-icon.svg`; spec [Shell](../../../docs/designs/site/site-shell.md).

Nút liên hệ Zalo nổi ở góc phải dưới mọi trang. Markup `a.floating-cta`; lớp
`show` do `motion.js` gắn.

## Hành vi

- Nút tròn 47.6px chỉ có icon ở mọi thiết bị, hướng và cỡ màn hình (owner 2026-12-13), cao bằng nút chữ nhật đầu tiên (47px; owner 2026-12-19); nền `cta-black`, viền 1px đen; icon Zalo 45.6px (đĩa hiện 38px như footer và menu) tô `currentColor`, sát viền, nên vành đen quanh đĩa 4.8px, khoảng 1/8 đĩa (trước 9.8px, 1/4 đĩa, owner 2026-12-19: viền đen quá lớn) (hình tròn đặc, chữ "Zalo" gốc khoét rỗng, owner chọn 2026-11-30; nút Zalo trong full menu cùng icon). Chữ "Gọi Zalo tư vấn" chỉ còn cho trình đọc màn hình.
- Cách mép 35px, 25px ở `<= 1200px`, 15px ở `<= 750px`.
- Hiện khi `scrollY` trong một viewport đầu; ngoài đó trượt ra phải
  (`translateX(200%)`). Cuối trang không hiện lại vì lời mời trang chủ và
  `.detail-cta` đã có nút "Gọi Zalo tư vấn". Ẩn cả khi footer lọt vào
  viewport (trang ngắn như 404), nên footer không chừa làn nút.
- Hover (chỉ thiết bị có chuột, `hover: hover`): nền trắng, icon `ink`, nền và màu icon đổi cùng một nhịp `--dur-hover` `--ease` (owner 2026-12-14: hover chưa mượt); máy cảm ứng giữ nền đen.
- Trang có [thanh tìm kiếm](../SearchBar/README.md) nổi: `bottom` cộng thêm `--search-bar-offset` (cao thanh nổi) để nút
  đứng trên thanh; thanh dừng ở CTA thì offset về 0. Không có nút về đầu trang (bỏ, owner 2026-11-29).

Preview hiện trạng thái `show`.
