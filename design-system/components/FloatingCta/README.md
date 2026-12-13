# Floating CTA

Nguồn: CSS `.floating-cta`, icon `src/site/partials/zalo-icon.svg`; spec [Shell](../../../docs/designs/site/site-shell.md).

Nút liên hệ Zalo nổi ở góc phải dưới mọi trang. Markup `a.floating-cta`; lớp
`show` do `motion.js` gắn.

## Hành vi

- Nền `cta-black`, viền 2px đen, chữ trắng 0.8rem; icon Zalo 45.6px (đĩa hiện 38px như footer và menu, owner 2026-12-13) tô `currentColor`, cách viền 4px; đầu phía icon là nửa hình tròn đồng tâm với icon, không có đoạn thẳng; đầu chữ cũng bo tròn như đầu icon (owner 2026-12-13) (hình tròn đặc, chữ "Zalo" gốc khoét rỗng, owner chọn 2026-11-30; nút Zalo trong full menu cùng icon).
- Cách mép 35px, 25px ở `<= 1200px`; ở `<= 750px` thu thành nút tròn 57.6px
  chỉ còn icon 45.6px, đĩa 38px (owner 2026-12-13).
- Hiện khi `scrollY` trong một viewport đầu; ngoài đó trượt ra phải
  (`translateX(130%)`). Cuối trang không hiện lại vì lời mời trang chủ và
  `.detail-cta` đã có nút "Gọi Zalo tư vấn". Ẩn cả khi footer lọt vào
  viewport (trang ngắn như 404), nên footer không chừa làn nút.
- Hover: nền trắng, chữ `ink`, `0.3s ease-out`.
- Trang có [thanh tìm kiếm](../SearchBar/README.md) nổi: `bottom` cộng thêm `--search-bar-offset` (cao thanh nổi) để nút
  đứng trên thanh; thanh dừng ở CTA thì offset về 0. Không có nút về đầu trang (bỏ, owner 2026-11-29).

Preview hiện trạng thái `show`.

## Chú thích thuật ngữ

- **CTA**: call to action, nút kêu gọi liên hệ.
