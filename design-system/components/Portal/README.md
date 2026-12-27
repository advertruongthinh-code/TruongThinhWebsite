# Portal

Nguồn: CSS `.service-portals`, `.service-portal`, `.portal-copy`; spec [trang chủ R5](../../../docs/designs/site/page-home.md#r5-portal-chữ-một-dòng-cùng-cỡ), [ba trang con R8](../../../docs/designs/site/detail-pages.md#r8-dải-quy-trình-portal-loại-hình).

Card ảnh lớn, hai kiểu theo việc có link hay không (owner 2026-11-22). Markup `section.portal-stage` > `div.service-portals` > card.

- Có link (`a.service-portal`): ba lĩnh vực trang chủ `#dich-vu`, chữ ba tầng giữa card (mục Chữ dưới).
- Không link (`article.service-portal`): luôn là card cam kết, không tạo biến thể mới. Chữ góc dưới trái trong `.commitment-copy`: `.commitment-title` nhãn nhỏ in hoa, `.commitment-lead` hai `.portal-line` soạn sẵn (mask reveal dùng chung), `.commitment-body` (`.portal-subtitle`, hiện sau); nền dưới đậm dần; ảnh không zoom khi hover (owner 2026-11-22). Dùng ở: bốn cam kết trang chủ (`service-portals--four`), loại hình và hạng mục Residential, loại hình Commercial, nguyên tắc About. Markup card sinh từ `portalCards` (`scripts/site/blocks.mjs`), dữ liệu ở `src/site/partials/portal-cards.json`, trang chỉ có marker `<!-- portal-cards:NAME -->`.

Preview: ba lĩnh vực trang chủ, rồi ba loại hình Residential.

## Hình học

| Viewport | Card | Lưới |
| --- | --- | --- |
| 1440 | `410 × 600` | ba cột, gap 70px, rộng tối đa 1570px, đệm ngang 35px |
| 1024 | `308 × 500` | ba cột, khung cao 500px từ 1200px (owner 2026-12-13) |
| 390 | `360 × 400` | một cột từ 960px, khung cao 400px |
| Bốn cam kết | 1440: bốn cột cao 600px; tới 1200px lưới 2 × 2, card vuông (owner 2026-12-14); điện thoại ngang một hàng bốn card vuông, ba portal dịch vụ cũng một hàng (owner 2026-12-15); đủ cao mới hiện nội dung, thấp nhất chỉ nhãn | gap theo khoảng cách trang chủ |
| Ba cam kết (About) | 1440: ba cột 410 × 600px; 1100: ba cột cao 500px; điện thoại một cột, card cao 400px | như Bốn cam kết |

## Chữ

Portal có link: ba tầng, canh giữa card, chữ trắng hoa, bóng D ([README](../../README.md#elevation--depth)):

- Kicker `portal-kicker` `min(1.125rem, 4.2cqw)` 700 (17.22px ở card 410px).
- Title `portal-title` `min(4rem, 12cqw)` 600, line-height 1.08, một dòng (49.2px ở card 410px).
- Tagline `portal-tagline` `min(1rem, 3.8cqw)` 700, một dòng.
- Trang chủ trên điện thoại ngang (card 160 tới 260px): kicker và tagline 12.5px, tagline được xuống dòng (owner 2026-12-27).
- Copy dài thì rút gọn, không thu cỡ chữ.

Ảnh phủ `portal-shade` màu `media-label-overlay` (0.3, như Espacio). Hover và reveal ở [Motion](../../motion.md#hover).

Weight (owner 2026-11-22, 3 mức như Espacio): tiêu đề portal 500, kicker và phụ đề chữ hoa nhỏ 600, chữ thường kiểu câu 400.
