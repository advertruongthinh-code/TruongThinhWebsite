# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- Chủ nhà phố, căn hộ và homestay/Airbnb cần nội thất bền, đúng công năng.
- Chủ shop, showroom, quán ăn, cafe và văn phòng cần không gian vừa nhận diện thương hiệu vừa vận hành tốt.
- Chủ điểm bán cần kiosk, xe bán hàng, bảng hiệu, chỉ dẫn, LED/hộp đèn, in hoặc decal.

Ba nhóm được trình bày như ba năng lực ngang hàng; chưa có nhóm khách hàng ưu tiên.

## Product Purpose

Website là kênh thương hiệu và tạo lead cho **Nội thất, Quảng Cáo Trường Thịnh**. Website giúp khách hiểu năng lực đi từ khảo sát, tư vấn và thiết kế đến sản xuất, lắp đặt hoàn thiện, xem bằng chứng công trình và chuyển sang Zalo tư vấn hoặc đặt lịch khảo sát.

Repository này là nguồn website public tĩnh đang chạy ở `truongthinhads.vn`. Worker, D1, R2 và admin thuộc CMS (đang chạy, ở `cms.truongthinhads.vn`) để nhân viên sửa nội dung; chúng không tạo thêm khả năng public trong tài liệu này.

## Positioning

Trường Thịnh gắn thiết kế với khả năng sản xuất và thi công thực tế. Giọng điệu cần chắc chắn, trực diện, tiết chế và giàu cảm giác nghề nghiệp; nội dung ưu tiên hình ảnh công trình, xưởng, vật liệu và tay nghề hơn lời quảng cáo.

Tuyên bố “hơn 20 năm” được phép dùng. Năm thành lập chính xác chưa được owner xác nhận, nên không được suy ra từ tuyên bố này.

## Operating Context

Website phục vụ khách hàng, văn phòng và xưởng trong chuỗi từ khảo sát đến thi công. Tiếng Việt là source text; tiếng Anh là leaf copy tương ứng. Mỗi route cần giữ ngữ cảnh khi đổi locale, reload, dùng keyboard hoặc touch.

Địa chỉ trụ sở theo listing Google Maps "Quảng Cáo - Nội Thất TRƯỜNG THỊNH" (owner 2026-11-29, tọa độ 10.2575424, 106.377428). Gõ chuỗi nào vào Google Maps cũng phải ra đúng khu văn phòng; giữ tên riêng có dấu, không dịch. Nguồn duy nhất trong code là `OFFICE` ở `scripts/site/shell.mjs`:

- VI: `E16 Đường Cảnh Quan, Khu đô thị Hưng Phú, Phường Phú Tân, tỉnh Vĩnh Long`
- EN (dạng Google tự ghi, owner 2026-11-29): `E16 Đường Cảnh Quan, Khu Đô Thị Hưng Phú Phố đi bộ, Phú Tân, Vĩnh Long 930000, Vietnam`
- Link bản đồ mở đúng place: `https://www.google.com/maps?cid=6639589751384683438`. Không lấy ảnh từ Maps, không ghi giờ mở cửa (owner 2026-11-29).

Số điện thoại owner xác nhận ngày 12/10/2026, hiển thị kèm mã quốc gia, link `tel:` dạng `+84`:

- Hotline: `+84 949 131 050` (`0949 131 050`), cũng là số Zalo; mọi link Zalo trỏ `https://zalo.me/0949131050`.
- Điện thoại bàn văn phòng: `+84 275 381 3753` (`0275 381 3753`).

Năm thành lập chính xác và chính sách hoặc thời hạn bảo hành vẫn là dữ kiện chưa xác minh.

### Khách hàng, dịch vụ và danh mục

Owner xác nhận ngày 2026-09-09, bổ sung 2026-09-10 và 2026-10-04. Quan hệ và
hạng mục là thông tin owner, không phải hồ sơ thi công; không dùng ảnh AI để
chứng minh công trình đã làm. Brief ảnh dùng các thông tin này ở
[Ảnh Advertising](design-system/advertising-images.md).

| Ngành | Khách hàng (logo ở `src/site/content/client-logos.json`) |
| --- | --- |
| Nhà máy dừa, thực phẩm, mỹ phẩm | BEINCO, Betrimex, Dừa Cửu Long |
| Ngân hàng | BIDV, HDBank, Vietcombank, VietinBank |
| Bệnh viện | Minh Đức |
| Văn phòng, bảo hiểm, tư vấn | Prudential, BCJ (Công ty CP Tư vấn xây dựng Bến Tre, owner xác nhận 2026-10-13) |
| Khách sạn, hội nghị | Cannes Hotel, TTC Palace Bến Tre |

Mười hai khách, phần lớn ở Bến Tre.

- **Gian hàng triển lãm:** BEINCO, Betrimex, Dừa Cửu Long và các công ty mỹ
  phẩm, thời trang, thực phẩm đóng gói và đóng hộp, đặc biệt sản phẩm dừa; đặt
  ở trung tâm triển lãm, hội chợ, show kinh doanh theo ngành và siêu thị.
- **Thi công theo mẫu chuỗi nhượng quyền:** xe bán hàng lưu động và kiosk làm
  đúng mẫu thiết kế chuỗi giao.
- **Danh mục sản phẩm:** sáu cụm và các sản phẩm trong `taxonomy.mjs`
  ([phân loại](docs/designs/site/advertising-taxonomy.md)); owner sửa dữ liệu, không sửa
  code. Dịch vụ thiết kế không thành cụm.
- **Kỷ niệm chương** (kim loại, gỗ, thủy tinh; in UV hoặc khắc), owner bổ sung
  2026-10-04, là sản phẩm trong cụm Biển văn phòng, bảng tên & kỷ niệm chương.

## Capabilities and Constraints

Public canonical routes theo locale:

| Route | Vai trò |
| --- | --- |
| `/{locale}/` | Câu chuyện thương hiệu, ba lĩnh vực và bằng chứng tay nghề |
| `/{locale}/residential/` | Nhà phố, căn hộ, homestay |
| `/{locale}/commercial/` | Shop/showroom, F&B/cafe, văn phòng |
| `/{locale}/advertising-products/` | Sản phẩm quảng cáo, filter và bằng chứng gia công |
| `/{locale}/about/` | Kinh nghiệm, xưởng, đội ngũ và cam kết |
| `/{locale}/advertising-products/{slug}/` | Sáu URL cũ, chỉ chuyển hướng về `/{locale}/advertising-products/?category={slug}` |

`{locale}` là `vi` hoặc `en`. Sáu slug URL cũ là `kiosk-posm`, `mobile-retail`, `signage-raised-letters`, `office-signs-wayfinding`, `led-displays-lightboxes` và `print-decals`; filter dùng slug cụm trong `taxonomy.mjs`. `/{locale}/projects/:slug/` chỉ là contract CMS tương lai, chưa thuộc static runtime.

Các đường dẫn legacy không locale (`/`, `/nha-o/`, `/kinh-doanh/`, `/quang-cao/`, `/gioi-thieu/`) không phải route canonical; không dùng chúng làm route public mới. Chỉ Worker CMS (`src/worker/`, chưa bật) chuyển hướng chúng về route locale canonical. Bản static hiện tại không chuyển hướng: `/` phục vụ thẳng trang chủ tiếng Việt, bốn path còn lại trả 404. Root repository là source của website, không phải lý do để tạo thêm hierarchy public.

Quy trình nội dung canonical có năm bước: **Khảo sát → Tư vấn → Sản xuất → Lắp đặt → Hậu mãi** (owner thêm Hậu mãi 2026-10-15). Thứ tự này là câu chuyện năng lực và là acceptance check, không đổi theo route. Bàn giao, khi có trong hồ sơ dự án, là phần kết thúc của lắp đặt, không tạo bước riêng. Hậu mãi là cam kết chung, không ghi thời hạn hay điều khoản bảo hành khi owner chưa xác nhận.

Ràng buộc public:

- Dùng data và block composition của source hiện có; không tạo component API, route CMS hoặc claim sản phẩm chưa có bằng chứng.
- Filter, grid, gallery, route link và CTA phải có keyboard và touch path; locale phải giữ qua reload.
- Nội dung, title, description, alt và aria khác ngôn ngữ phải có cặp VI/EN ở leaf node.
- Espacio chỉ là nguồn tham khảo cho layout, câu chuyện và motion; giá trị đã dùng nằm trong Design System, không so khớp 1:1 và không là gate phát hành (owner, 2026-10-06). Không sao chép source, media hoặc nội dung.
- Admin và Worker là công cụ nội bộ của CMS; không trình bày primitive của chúng như public design system. Định hướng UI/UX của admin ở [surface brief CMS](.impeccable/surfaces/src-admin-index-html.md).

## Brand Commitments

- Tên hiển thị: **TRƯỜNG THỊNH — NỘI THẤT · QUẢNG CÁO**.
- Tính cách: kinh nghiệm, sáng tạo, uy tín; chữ ít, ý rõ, ưu tiên động từ và bằng chứng.
- Cho công trình lên tiếng trước lời quảng cáo; gắn sáng tạo với khả năng sản xuất và thi công.
- Xanh biển và cam là điểm nhấn; nền ưu tiên giấy sáng, vật liệu và hình ảnh.
- Câu chuyện và giá trị cốt lõi (chất lượng thi công, tư vấn tận tâm, hậu mãi
  đầy đủ; chỉn chu, tận tâm, chuyên nghiệp) theo
  [Brand guideline](design-system/brand.md#câu-chuyện-thương-hiệu), owner viết 2026-10-04.
- Giữ nhận diện Trường Thịnh; logo, màu, motion và favicon theo
  [Brand guideline](design-system/brand.md#logo).
- Không dùng khuôn mặt nhận diện, ngoại trừ `assets/content/shared/tho-lap-thung-tu-go-xuong.webp` đã được owner duyệt.

## Evidence on Hand

Các nguồn chuẩn đã đọc cho bản ghi này:

- Route và copy contract: `docs/designs/site/detail-pages.md`.
- Public source: `src/site/`, đặc biệt `src/site/style.css`, các route locale và `src/site/advertising-products/`.
- Architecture boundary: `docs/architecture.md`.
- Brand geometry: `design-system/brand.md`; giọng văn: `design-system/content.md`.
- Nguồn tham khảo R1 và báo cáo khảo sát: `design-system/README.md#nguồn-tham-khảo`.

Trạng thái bằng chứng:

- **Đã xác nhận:** route locale, sáu Advertising slug, địa chỉ, hotline, điện thoại bàn, số Zalo, mark geometry, lockup, ngoại lệ favicon và asset đội ngũ.
- **Quan sát từ source:** public runtime tĩnh, token CSS, shared advertising catalog, sáu trang chuyển hướng category cũ, trạng thái CMYK chuyển động và các hook accessibility.
- **Có test contract:** layout/lifecycle/media/static Advertising và browser checks trong `tests/site/`; dynamic audit đầy đủ chưa chạy trong task tài liệu này.
- **Chưa xác minh:** năm thành lập chính xác, chính sách hoặc thời hạn bảo hành.

## Product Principles

- Cho công trình lên tiếng trước lời quảng cáo.
- Gắn sáng tạo với khả năng sản xuất và thi công thực tế.
- Dùng nhịp editorial, khoảng trắng và typography kiến trúc thay cho card grid đại trà.
- Dùng motion để kể quá trình hình thành không gian; reduced motion vẫn phải thấy nội dung cuối.
- CTA rõ nhưng không che nội dung và không biến placeholder thành claim đã xác nhận.

## Accessibility & Inclusion

- Mục tiêu nội dung và controls chính là WCAG 2.1 AA.
- Kiểm tra các mốc responsive 320, 390, 768, 1024 và 1440 px; không để overflow ngang.
- Focus keyboard dùng trạng thái nhìn thấy; filter, gallery, menu, route link và CTA có đường thao tác keyboard và touch.
- `prefers-reduced-motion` bỏ transform hoặc autoplay không thiết yếu và không để nội dung bị ẩn.
- VI/EN giữ cùng ngữ cảnh; mọi hình ảnh và control có alt, label hoặc aria phù hợp ở leaf node.
- Không dùng nhận diện khuôn mặt làm bằng chứng thương hiệu; ngoại lệ asset đã duyệt phải giữ provenance.

## Chú thích thuật ngữ

- **Lead**: khách hàng tiềm năng được tạo từ trải nghiệm website.
- **Route**: đường dẫn public tương ứng với một nhóm nội dung.
- **CTA**: lời kêu gọi hành động, như gọi Zalo hoặc đặt lịch.
- **Leaf node**: node cuối chứa text hoặc thuộc tính song ngữ.
- **Canonical**: route hoặc dữ kiện chuẩn được dùng làm nguồn quyết định.
- **WCAG**: bộ tiêu chuẩn accessibility cho nội dung web.
