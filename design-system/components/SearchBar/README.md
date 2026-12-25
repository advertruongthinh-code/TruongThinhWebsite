# Thanh tìm kiếm

Nguồn: `src/site/search/bar.mjs`, `src/site/search/search.css`, `src/site/search/dock.mjs`; CSS `.search-host`, `.search-bar`;
spec [Thanh tìm kiếm](../../../docs/designs/site/search-bar.md), mock owner duyệt v8 (2026-11-21).

Thanh tìm kiếm trên mọi trang Advertising. JavaScript dựng thanh sau lưới; không có JavaScript thì CTA giữ link
"Trao đổi ý tưởng". CSS nằm trong `search.css`, trang chèn một lần khi mount.

## Hành vi

- Một khối ở ba chỗ: khe đầu trang `[data-search-dock-top]`, nổi ở đáy màn hình, khe CTA `[data-search-dock]`. Khối luôn
  nền `paper`, viền 1px `ink`, hàng chữ cao 48px (khe cao 50px); chỉ vị trí, bề rộng và bóng đổi.
- Bề rộng: dừng ở khe tới 1000px, không bóng; nổi 560px khi chưa có kết quả, 760px khi có, bóng
  `0 12px 32px rgb(0 0 0 / 18%)`; điện thoại nổi rộng màn hình trừ 16px mỗi bên. Cách đáy 35px (điện thoại 16px cộng safe-area).
- Hàng chip `[data-search-chips]` (chỉ thanh nổi, chỉ khi có kết quả): cao 50px trên hàng chữ, chip là chữ trơn 15px/600 `muted`, vùng bấm 44px, khoảng 22px,
  chip đang chọn màu `ink` gạch chân 2px; số kết quả `sup` 12px. Bảng mở ra với 6 chip và nút "Thêm N loại" `.search-bar__rest`. Không có chip "Tất cả": bấm lại chip đang chọn để về tất cả. Chip
  lấy từ chip của lưới, lọc trong kết quả, nhiều card xếp trước; bấm chip giữ đủ hàng. Tràn ngang thì mờ mép phải, chuột kéo hoặc lăn trên hàng để cuộn và nút icon mũi tên `.search-bar__more`
  (nhãn "Hiện tất cả (N)" / "Thu gọn") ghim cuối hàng mở bảng `.search-bar__all` thế chỗ hàng chip, liền hàng nhập thành một khung (mọi chip,
  xuống dòng, lúc bắt đầu mở dòng đầu đúng chỗ chip của hàng, chỗ nối là đường mảnh); mở thì hàng chip bị phủ và `inert`, không chip nào hiện hai lần. Bảng mọc lên từ đúng hàng chip và thu về bằng morph chiều cao, mũi tên đứng trên bảng, quay 180 độ cùng nhịp. Mỗi chip trượt từ chỗ của nó trên hàng tới chỗ trong bảng cùng nhịp khung (0.4s ease), thu lại trượt ngược về hàng; chip ở mép mờ hay khuất đi vào từ mép phải, độ đậm theo mép mờ.
- Hàng chữ: mép trái tới chữ 18px; bên phải nút xoá chữ (khi đã gõ), vạch 22px, ô ảnh, kính lúp; nút 40px, icon 20px.
  Chữ nhập 16px. Focus: viền trong 1px `ink`; nút và link có outline 2px khi `:focus-visible`.
- Câu gợi ý `[data-search-hint]`: chữ mờ trong ô trống là một câu tìm được sẵn; kính lúp tìm luôn câu đó, phím → hoặc Tab nhận câu ([R7](../../../docs/designs/site/advertising-inquiry.md#r7-câu-gợi-ý-khi-ô-còn-trống)). Đổi mỗi 3 giây bằng cú trượt dọc 450ms,
  dừng khi focus hoặc hover; reduced motion không đổi. Có ảnh mà chưa gõ chữ thì hiện "Thêm chữ để lọc". Mọi câu vừa nguyên ô chữ phone 360px. Chữ "Tab" `.search-bar__key` chỉ hiện khi phím đó nhận câu. Nút ảnh là hình máy ảnh.
- Một ảnh: thumbnail 30px `[data-search-thumb]` thế chỗ nút ảnh, thanh không cao thêm; bấm thumbnail để thay ảnh, badge bỏ
  14px (vùng bấm 32px). Thêm ảnh khác thì thay ảnh cũ.
- Thông báo `[data-search-note]`: dòng riêng cao 50px ngay trên ô chữ, chữ `orange` 15px/600, không đè lên chữ khách gõ ([R3](../../../docs/designs/site/search-bar.md#r3-chữ-gợi-ý-ảnh-và-thông-báo)). Thông báo về ảnh tự gấp sau 4 giây; "Chưa thấy mẫu nào" và dòng có nút chữ `.search-bar__action` ("Thử lại", "Tìm tất cả") ở lại.
  Screen reader đọc số kết quả qua vùng `aria-live` ẩn.
- Khe CTA: link "Trao đổi ý tưởng" dưới thanh như link trang Công trình; khoảng trên và dưới thanh bằng nhau theo mắt, cụm
  tiêu đề và thanh nằm ở tâm thị giác khi cuộn tới cuối ([R4](../../../docs/designs/site/search-bar.md#r4-khe-cta)).
- Đổi chỗ dứt khoát theo vị trí cuộn ([R7](../../../docs/designs/site/search-bar.md#r7-vào-khe-dứt-khoát)): `dock.mjs` chọn một trong ba chỗ mỗi frame cuộn. Vào và ra khe CTA: Web Animations morph bề rộng, bóng, hàng chip (CSS transition mất khi chuyển parent). Vào khe đầu trang (cả lúc tải sau lớp phủ): khối kéo dài từ ô vuông 49px ra đủ khe (`.is-stretching`, nội dung bị cắt trong viền). Khi cả thanh đã khuất dưới header, thanh nổi bay lên từ mép dưới (`.search-host.is-rising`).
- Nhịp: mọi chuyển động của thanh (bề rộng, hàng chip, bảng, khe, bay lên, trượt xuống) theo nhịp card masonry, `--search-morph` = `--dur-card` 400ms, `--search-ease` = `ease` (owner 2026-11-23); trượt về đầu lưới cùng 400ms; câu gợi ý `--dur-fade` `--ease-expo-out` như ảnh lưới hiện dần; dòng thông báo gấp mở như hàng chip.
- Tìm xong về đầu lưới ([R9](../../../docs/designs/site/search-bar.md#r9-tìm-xong-về-đầu-lưới)): `glideToGrid` trong `masonry/runtime.mjs` gọi `TruongThinhMotion.glideTo` (`--dur-card` 400ms, đường `--ease-card`, cùng lúc card trượt).
- Trang gốc, trang nhóm, trang sản phẩm có thanh; đang lọc thì tìm trong bộ lọc ([R8](../../../docs/designs/site/search-bar.md#r8-thanh-khi-đang-lọc-tìm-trong-nhóm)). Trang card có `data-search-off`, khe ẩn, thanh nổi trượt xuống rồi ẩn (`.search-host.is-off`).
- Thanh nổi đẩy nút nổi lên bằng `--search-bar-offset` (đặt trên chính nút); `body[data-search-place]`
  giữ chỗ cho nút ([Floating CTA](../FloatingCta/README.md)). Mọi máy cảm ứng (phone, tablet, dọc và ngang): thanh nổi và nút chung một hàng cách đáy 16px,
  thẳng mép lưới (`--masonry-outer` đặt trên `.detail-page`), `.search-host` chừa làn nút 60px bằng padding phải. Bàn phím điện thoại mở
  thì hàng chip gập lại. Ẩn khi menu hoặc detail view mở. Giảm chuyển động: đổi trạng thái ngay.

Preview: trên là thanh nổi, dưới là thanh dừng trong khe CTA.
