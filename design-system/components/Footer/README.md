# Footer

Nguồn: CSS `.site-footer`, `.plan-cta`; spec [Shell](../../../docs/designs/site/site-shell.md).

Cuối mọi trang: lưới thông tin liên hệ `footer.site-footer`. Trang chủ, Tin tức và trang bài viết thêm
lời mời liên hệ `div.site-invitation.plan-cta` ngay trên footer (trang công trình: khối `contact-quick` cuối, cùng dạng);
Nhà ở, Kinh doanh, Giới thiệu bỏ khối này vì `.detail-cta` đã mời. Lời mời là
[khu cuối trang](../../../docs/designs/site/site-shell.md#r14-khu-cuối-trang): lấp đúng phần màn hình giữa navbar và footer,
là một bản vẽ mặt bằng (owner 2026-12-26).

## Cấu trúc

- Lời mời: câu mời và nút Zalo là nhân vật chính, bản vẽ là sân khấu (owner 2026-12-26). Câu mời nét 600 màu `ink`, dòng hai nghiêng, cỡ `min(5.7vw, 8rem, 14% chiều cao khu)`.
  Phòng Zalo nền `ink`, chữ `white` nét 600, là link; icon Zalo trên trái, mũi tên trên phải, nhãn chữ hoa dưới trái. Tường ngoài `--plan-wall` 8px màu `rule`, cách navbar, footer và hai biên một `gutter`;
  cửa sổ, cầu thang, cửa nét 1 tới 1,5px màu `ink` pha 38%; lối đi chấm tròn màu `ink`. Màn hẹp hoặc thấp không có bản vẽ. Rê chuột hoặc focus: mũi tên nhích chéo.
- Footer cách nội dung trên `footer-top-gap`, padding ngang `gutter`, nền
  `white`. Trang có khu cuối thì khu đó nối liền tới footer (`.detail-cta` có ảnh cách footer một `gutter`).
- Không logo (header đã có), không dòng bản quyền. Viền trên `line` tràn ra
  mép trang, không viền dưới.
- Đệm dọc `clamp(40px, 3.5vw, 64px)`, lề hai bên `gutter`; không chừa làn
  [Floating CTA](../FloatingCta/README.md) vì nút ẩn khi footer lọt vào viewport.
- Bốn cột (`repeat(4, auto)`, `justify-content: space-between`): địa chỉ,
  Hotline Zalo, Văn phòng, icon mạng xã hội xếp ngang, giãn đều giữa hai biên
  `gutter`, thẳng mép logo và nội dung trang. Dòng đầu các cột thẳng baseline.
  Cao khoảng 201px ở 1920px, 173px ở 1440px (VI).
- Tablet 751-1023px: ba cột, Văn phòng xếp dưới Hotline cách 16px để địa chỉ
  giữ tối đa ba dòng; cao khoảng 157px ở 768px (VI), 182px (EN).
- Laptop cao 641-799px: đệm dọc 24px để tiêu đề CTA Advertising không bị thu nhỏ.
- Line-height 1.4, cột cách ít nhất `clamp(32px, 3vw, 64px)`.
- Địa chỉ cùng cỡ chữ hai số: `clamp(1.125rem, 1.8vw, 1.6rem)`; từ 1440px một
  dòng cao 36px. Địa chỉ rộng tối đa 26em (VI hai dòng từ 1440px, EN dài hơn có thể ba dòng), `text-wrap: balance`.
- Hotline (cũng là số Zalo) đứng trước Văn phòng, cùng độ đậm 500, chữ số `tabular-nums`
  nên thẳng hàng. Số màu `ink`, dạng `+84`, cùng chuỗi ở VI và EN. Hotline mở Zalo ở tab mới (owner 2026-11-29), Văn phòng là link `tel:`.
  Kéo chuột bôi đen copy được số (`-webkit-user-drag: none`,
  `draggable="false"`); click sau khi bôi đen không mở link. Hover không có motion hay gạch chân; không dùng `blue` vì blue chỉ dành
  cho `::selection` và indicator route.
- Dùng icon tròn 38px thay nhãn chữ (owner 2026-12-13); đĩa giữ trọn 38px trong hàng, dòng chữ thấp hơn thì đệm xuống giữa đĩa, nên các hàng xếp chồng cách nhau 16px như icon mạng xã hội (owner 2026-12-14; màn ngang thấp icon 24px), glyph trắng khung 26px trong đĩa `muted`, dịch nửa đường từ tâm khung về trọng tâm nét (optical alignment), `aria-hidden`,
  tâm đĩa trùng tâm dòng chữ đầu; icon Zalo tự là đĩa nên tô `muted`, scale 1.2 để đĩa cũng 38px: ghim bản đồ cho địa chỉ (Remix Icon 4.6.0
  `map-pin-2-fill`); icon Zalo cho Hotline vì đây cũng là số Zalo (bản một
  màu owner chọn 2026-11-30: hình tròn đặc, chữ "Zalo" khoét bằng `mask`; path
  chữ lấy nguyên từ Wikimedia Commons `Icon_of_Zalo.svg`, khớp wordmark chính
  thức trên zalo.me; vòng tròn là hình ghép, Zalo không có bản tròn chính thức
  và không công bố brand guideline); điện
  thoại bàn cho Văn phòng (vẽ theo lưới 24px, góc bo và độ đậm của Remix, vì
  Remix không có icon điện thoại bàn). Nhãn "Trụ sở", "Hotline", "Văn phòng",
  "Mạng xã hội" (EN "Head office", "Hotline", "Office", "Social networks") vẫn
  trong DOM nhưng ẩn bằng mắt, làm tên cho trình đọc màn hình.
- Địa chỉ trụ sở theo listing Google Maps, VI và EN (xem
  [Content](../../content.md#song-ngữ-vien)), `text-wrap: balance`; cả khối địa chỉ
  là link mở place trên Google Maps ở tab mới; bôi đen copy được như hai số (click sau khi bôi đen không mở Maps).
- Ba icon mạng xã hội tròn 38px (glyph trắng trong đĩa `ink`) cách nhau 16px, xếp ngang, theo thứ tự Facebook (chữ f), TikTok,
  YouTube (Remix Icon 4.6.0); link lấy từ `contact.json`
  (Facebook, TikTok có link), kênh chưa có URL thì `aria-disabled`, không nhận focus.

## Footer gọn

Từ 750px trở xuống: địa chỉ và hai số `1.125rem`, cột cách 24px, lề hai bên
`gutter`, đệm dọc 32px, icon mạng xã hội 38px cách 16px.
Footer không cao quá 38.2% viewport:

- Dọc: hai cột, địa chỉ (`text-wrap: pretty`) rồi hai số
  cách 16px ở cột trái, icon xếp dọc ở cột phải. Cao khoảng 223px ở 390×844.
- Cửa sổ cao `≤640px` nằm ngang: icon 24px cách 8px, đệm dọc 14px; dưới 750px
  địa chỉ hàng trên, hai số cạnh nhau hàng dưới. Cao 115px ở 568×320.
- Floating CTA không hiện ở cuối trang vì lời mời và `.detail-cta` đã có nút
  Zalo, và ẩn khi footer lọt vào viewport (404).

Spec: [CTA giữa viewport](../../../docs/designs/site/advertising-cta-center-parallax.md#r4-footer-ở-cửa-sổ-nhỏ-và-điện-thoại).
