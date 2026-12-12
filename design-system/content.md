# Content và media

Cách viết copy và chọn ảnh cho website. Fact sản phẩm (khách hàng, route,
địa chỉ, dữ kiện chưa xác minh) ở [PRODUCT.md](../PRODUCT.md); hướng ảnh
Advertising ở [Ảnh Advertising](advertising-images.md). Contract kỹ thuật
(node lá VI/EN, motion hook, gallery, file ảnh) ở
[ba trang con](../docs/designs/site/detail-pages.md#r4-nội-dung-vien-và-hook)
và [chuẩn file ảnh](../docs/designs/site/media-delivery.md#r5-chuẩn-file-ảnh).

## Giọng điệu

Giàu kinh nghiệm, sáng tạo, đáng tin, trực tiếp, súc tích, đi ra từ
[câu chuyện thương hiệu](brand.md#câu-chuyện-thương-hiệu). Để công trình, vật
liệu, quy trình và khả năng thi công lên tiếng trước lời quảng cáo. Câu ngắn,
cụ thể, có thông tin vật liệu, quy trình hoặc kết quả. Tránh giọng luxury
chung chung và lưới bất động sản rập khuôn.

## Song ngữ VI/EN

- Tiếng Việt là bản gốc; tiếng Anh nằm ở `data-en`, `data-en-alt`, `data-en-aria-label`, `data-en-content` trên đúng node chứa chữ (leaf) để không phá markup ([phát hành tĩnh](../docs/designs/shared/static-release.md#r5-văn-bản-song-ngữ-và-route-locale)); locale nhớ ở `tt-lang`.
- Dấu câu bản EN theo bản VI (owner 2026-10-18): dấu chấm, dấu phẩy đặt cùng chỗ với câu VI tương ứng;
  liệt kê không dùng dấu phẩy trước `and` (VI không có dấu phẩy trước `và`), trừ khi câu VI có dấu phẩy ở đúng chỗ đó.
- Không công bố dữ kiện owner chưa xác nhận (Zalo, năm thành lập, bảo hành);
  địa chỉ trụ sở VI và EN theo listing Google Maps (EN dạng Google tự ghi), giữ tên riêng có dấu. Danh sách ở
  [PRODUCT.md](../PRODUCT.md#operating-context).
- Tên riêng ở bản EN (owner 2026-11-29): thương hiệu giữ "Trường Thịnh"; đối tác dùng tên EN chính thức nếu có, không có thì
  dịch loại hình giữ tên ("Minh Đức Hospital"); chữ Việt in trên biển trong ảnh giữ nguyên, ngay sau là nghĩa EN trong ngoặc
  ("reading CÀ PHÊ PHỐ CŨ (Old Town Coffee)"); địa danh và món quen (Bến Tre, bánh mì, chè, Tết) giữ. Test `static-locales`
  quét trang EN (chữ, alt, aria-label, meta, JSON-LD) và đỏ khi có chữ Việt ngoài danh sách tên riêng.

## Hero ba route dịch vụ

| Route | Qualifier VI | Title VI | Title EN |
| --- | --- | --- | --- |
| Advertising | `Sản phẩm tiêu biểu` | `để thương hiệu / luôn trong tầm mắt` | `Keep your brand / always in sight` |
| Commercial | `CAFE · NHÀ HÀNG · SHOWROOM · VĂN PHÒNG` | `Thiết kế để bán tốt. / Thi công để vận hành bền.` | `Designed to sell. / Built to perform.` |
| Residential | `NHÀ PHỐ · CĂN HỘ · HOMESTAY` | `Nơi tái tạo / năng lượng sống` | `A place to / recharge` |

Ba route không có motto riêng và không thêm chapter divider kiểu About.
Advertising theo bố cục Projects: hero nền trắng, qualifier trên, filter dưới,
scroll cue và mép hàng ảnh đầu ở đáy viewport.

## Mạch nội dung theo route

| Route | Mạch | Hướng ảnh |
| --- | --- | --- |
| Trang chủ | Hero, ba portal lĩnh vực, tay nghề, bốn cam kết (tư vấn, sản xuất, chất lượng, hậu mãi), dải công trình, câu chuyện hơn 20 năm, logo khách hàng, lời mời | Bằng chứng thật: không gian, vật liệu, dụng cụ, tay nghề |
| Residential | Mở full-bleed, lời hứa nhà ở, chuỗi không gian, vật liệu và tay nghề, quy trình, CTA khảo sát | Ánh sáng, luồng đi, lưu trữ, vật liệu, sinh hoạt thật; cân bằng nhà phố, căn hộ, homestay |
| Commercial | Mở theo vận hành; shop, F&B, văn phòng; độ bền vật liệu; công trình chọn lọc; CTA | Luồng khách, quầy, trưng bày, thanh toán, kho; không gian đang hoạt động |
| Advertising | Hero, filter, masonry ảnh sản phẩm, CTA | Sản phẩm làm được: tổng thể, chi tiết cấu tạo và ánh sáng, gia công và lắp đặt |
| About | Hơn 20 năm, xưởng và con người, cách làm, cam kết, CTA | Xưởng, đội ngũ, quy trình |

Thứ tự bảo trì nội dung: Advertising, Commercial, Residential.

## Crop và con người

- Advertising (masonry, primary, viewer ở mức fit) giữ trọn ảnh. Chỉ nền nút
  suggestion được cover crop, luôn cắt đều quanh tâm; không ảnh nào có điểm lấy
  nét riêng, chủ thể phải nằm giữa khung (owner 2026-11-11).
- Route khác có thể `object-fit: cover`. Giữ chủ thể trong vùng giữa khoảng 60%
  ngang và 70% dọc, không đặt tay, dụng cụ, mép đồ quan trọng sát 10% biên.
  Kiểm crop ở 320, 390, 768, 1024, 1440px trước khi đổi `object-position`.
- Không có khuôn mặt nhận diện được: quay lưng, đi ra xa, đầu khuất sau vật
  hoặc ngoài khung; nhòe chuyển động hay "chỉ thấy tay" không đủ khi tư thế vẫn
  hướng mặt về máy. Kiểm phản chiếu, màn hình, ảnh trên tường. Ngoại lệ duy nhất:
  `assets/content/shared/tho-lap-thung-tu-go-xuong.webp`.
- Không chữ giả, logo giả, watermark, tay hoặc dụng cụ méo. Logo và thông tin
  khách thật chỉ khi đã có quyền công bố; xóa địa chỉ, ảnh gia đình, thông tin
  riêng tư.

## Sức sống và chủ thể

- Ảnh cửa hàng, hội chợ, sự kiện cần sức sống: thêm người theo
  [Crop và con người](#crop-và-con-người), ưu tiên người đi lại nhòe chuyển
  động; người không che chủ thể.
- Cần nhấn chủ thể thì chụp kiểu phơi sáng: chủ thể đứng yên sắc nét, người,
  xe và vật phụ xung quanh nhòe chuyển động.

## Card nhiều media

Ảnh của một [card nhiều media](../docs/designs/site/media-card.md#r1-dữ-liệu-media-của-card)
giữ nguyên chủ thể (sản phẩm, vật liệu, chữ, màu) và đổi góc chụp, bối cảnh,
tình huống, giờ trong ngày, thời tiết. Ví dụ ấn phẩm in: lúc trên tay người
dùng, lúc đặt yên trên bàn, quầy, kệ. Ảnh đầu tiên đã duyệt làm tham chiếu chủ
thể cho các ảnh sau.

## Chú thích thuật ngữ

- **Safe crop**: crop vẫn giữ chủ thể và thông tin quan trọng.
- **Qualifier**: dòng nhãn nhỏ phía trên tiêu đề hero.
- **Phơi sáng**: chụp tốc độ chậm; vật đứng yên rõ nét, vật chuyển động nhòe.
