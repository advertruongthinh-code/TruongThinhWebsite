---
title: Phân loại sản phẩm Advertising theo cụm, sản phẩm và tag
status: live
source:
  - src/site/advertising-products/taxonomy.mjs
  - src/cms/taxonomy.ts
  - src/worker/commands/taxonomy.ts
tests:
  - tests/site/advertising-products-media.test.mjs
  - tests/site/advertising-random-browse.e2e.mjs
  - tests/site/advertising-pages.test.mjs
  - tests/site/advertising-rail-two-tier.e2e.mjs
  - tests/site/advertising-taxonomy-file.test.mjs
  - tests/cms/taxonomy.test.mjs
  - tests/worker/taxonomy.test.mjs
updated: 2027-01-02
---

# Phân loại sản phẩm Advertising theo cụm, sản phẩm và tag

## Mục đích

Trang Advertising lọc theo sáu cụm khái niệm và các sản phẩm cụ thể trong từng cụm, mỗi cụm và sản phẩm có
URL riêng để Google index. Phân loại là dữ liệu sửa được, không hard-code trong code render; người
sửa qua CMS; trạng thái gọi AI ở [CMS](../cms/cms.md#bối-cảnh-và-phương-án). EmbeddingGemma 2 chấm điểm ảnh để gợi ý gắn loại và xếp related. Dữ liệu và validator R2, filter cụm và sản phẩm
([masonry R2, R3](advertising-masonry.md#r3-filter)), rail hai tầng R3, trang R4, ngưỡng 5 card R5 và related R7 theo tag
đã chạy; vector R6 chưa có (Gate còn mở).

## Hành vi

### R1. Ba tầng phân loại

Cụm là tập đóng, hiện trên rail, thứ tự theo bảng dưới. Sản phẩm thuộc đúng một cụm, lọc được, có chip và trang index theo ngưỡng R5. Tag là biến thể, vật
liệu, kiểu dáng (Inox, Mica, đơn sắc, full color...), gắn trên từng media, không lên rail; từ chi tiết trong
tag xuất hiện trong chữ trang sản phẩm và alt. Một media gắn được nhiều sản phẩm và nhiều tag. Thứ tự sản phẩm là
thứ hạng: hạng 1 là sản phẩm chính, quyết định `category`, alt và related; các hạng sau xếp theo độ nổi bật trong
ảnh (owner chốt 2026-10-17). Card thuộc mọi sản phẩm và mọi cụm có sản phẩm gắn trên media; trong một filter, card
xếp theo hạng của sản phẩm đầu tiên khớp filter, cùng hạng thì ngẫu nhiên. Điểm R6 chỉ gợi ý thứ hạng. Các sản phẩm cũ (`<slug>-product-NN`) thành tag,
mỗi tag map về một sản phẩm mới.

Cây chọn theo nghiên cứu SEO 2026-10-12 (Keyword Planner miền Tây và cả nước, SERP, gợi ý Google/Bing, 12 đối
thủ; báo cáo ở `advertising-taxonomy/seo/` trong Library project). Số card mỗi sản phẩm tính lúc build từ catalog (R5); sản phẩm dưới ngưỡng R5 thì gộp về sản phẩm cũ.

| Cụm, nhãn rail và h1 (slug VI / EN) | Sản phẩm |
| --- | --- |
| Bảng hiệu, chữ nổi & hộp đèn (`bang-hieu-quang-cao` / `signage`) | Bảng hiệu alu & mặt dựng; Chữ nổi; Hộp đèn; Biển vẫy, bảng vẫy |
| Standee, backdrop, kệ trưng bày & gian hàng (`standee-ke-trung-bay` / `displays-booths`) | Standee & POSM (slug `standee-posm`); Backdrop; Kệ, tủ trưng bày; Gian hàng hội chợ, triển lãm; Kiosk bán hàng; Booth sampling & quầy lễ tân |
| In ấn, decal & menu (`in-an-decal` / `printing-decals`) | Decal, in bạt & tranh canvas; In ấn văn phòng; Menu; Bao bì, hộp giấy, ly giấy (slug `bao-bi-hop-giay`) |
| LED neon, màn hình & bảng LED (`man-hinh-bang-led` / `led-displays`) | LED neon & LED trang trí (slug `led-neon-trang-tri`); Màn hình LED; Bảng LED chạy chữ; Bảng hiệu LED |
| Biển văn phòng, bảng tên & kỷ niệm chương (`bien-van-phong` / `office-signs`) | Biển số nhà & bảng tên công ty; Biển chỉ dẫn & sơ đồ tòa nhà; Biển phòng ban; Bảng chức danh để bàn; Kỷ niệm chương |
| Xe bán hàng lưu động (`xe-ban-hang-luu-dong` / `mobile-retail`) | Xe bán hàng lưu động (gộp Quầy bán hàng di động 2026-11-14 theo Keyword Planner: 1K-10K so với 100-1K) |

Nhãn, slug VI và title đổi theo Keyword Planner cả nước 2026-11-13 (owner "ok quảng cáo"; bảng từ khóa trong tài liệu SEO từ khóa của thread SEO): biển vẫy (1K-10K) hơn bảng vẫy, gian hàng hội chợ hơn gian hàng triển lãm, "LED decor" không có lượt tìm nên thành LED neon, in hộp giấy, túi giấy (10K-100K) thay thẻ, vé. Slug cũ chưa live trên domain chính nên không cần chuyển hướng.

Tên card tiếng Việt (`titleVi` trong `media-manifest.mjs`) là từ khóa ngách riêng của từng card: sản phẩm + vật liệu, cấu tạo hoặc ngành khách, không trùng nhau (owner 2026-11-13 duyệt tên Haiku đặt từ ảnh). Tên tiếng Anh (`titleEn`) cũng là cụm riêng từng card; alt và mô tả viết từ ảnh (owner duyệt 2026-11-15, [media-seo R3](media-seo.md#r3-alt-và-tên-file-của-từng-media)).

Tên cụm liệt kê vài sản phẩm chính để khách đọc là biết cụm có gì, mở đầu bằng cụm từ có lượt tìm
cao hơn (số liệu trong mô tả PR #312 và báo cáo Library); title có thể khác tên cụm. Quy tắc kèm theo:

- Vật liệu và cấu tạo (inox, mica, alu, hiflex, siêu mỏng, nắp hít) lặp ở nhiều sản phẩm nên là tag, không thành tầng.
- Biển chỉ dẫn gắn tag nơi dùng (khu công nghiệp, nhà máy, văn phòng, tòa nhà) và loại (thoát hiểm, WC; không làm biển
  PCCC theo owner 2026-10-12); chữ của tag vào đoạn giới thiệu và alt. Tag đủ ngưỡng R5 và có lượt tìm thì nâng thành sản phẩm (R2).
- Bảng hiệu LED là biển viền LED dot hoặc LED dây, chữ LED ruồi, LED neon (neon flex) hoặc mặt in: bảng vẫy LED, bảng đứng, bảng treo cửa hàng nhỏ, biển neon làm bảng hiệu (tag `variant-led-neon`).
  Thuộc cụm LED vì nhãn cụm đã có "bảng LED" và ảnh hiện có đa số trong cụm đó; ảnh bảng vẫy LED gắn cả Bảng vẫy và Bảng hiệu LED. Bảng LED ma trận không viền LED chỉ gắn Bảng LED chạy chữ.
  Biển neon nay làm bằng LED neon, không còn neon ống thủy tinh, nên có sản phẩm chính Bảng hiệu LED (vd `signage-raised-letters-33`); tag `variant-led-neon` đủ ngưỡng R5 thì nâng thành sản phẩm LED neon.
- Không làm trang theo tỉnh trong spec này: "bảng hiệu bến tre" 10-100, "quảng cáo bến tre", "in ấn bến tre" 50,
  "bảng hiệu vĩnh long" không có dữ liệu. Đoạn giới thiệu nêu khu vực phục vụ; trang địa phương thuộc [SEO](seo.md).

Ngoài phạm vi: dịch vụ thiết kế logo, nhận diện (dịch vụ, không phải sản phẩm) và thi công showroom (thuộc
trang Commercial), theo owner 2026-10-11.

```gherkin
Given media print-decals-21 gắn sản phẩm "Decal, in bạt & tranh canvas" và "Biển phòng ban"
When lọc sản phẩm "Biển phòng ban"
Then card của print-decals-21 có trong kết quả
And lọc cụm "In ấn, decal & menu" cũng có card đó
```

### R2. Dữ liệu phân loại sửa được

Cụm, sản phẩm và ngưỡng R5 nằm trong `taxonomy.mjs`, gắn media trong `photo-tags.mjs`, không trong code render.
Id cụm, sản phẩm là slug EN lúc tạo (`printing-decals/menus`), giữ nguyên khi slug đổi; thứ tự mảng là thứ tự rail. Tag sản
phẩm cũ có nhóm `variant` và `productId`; `productIds` của media suy từ `productKey` cũ qua tag đó, trừ ảnh sửa nhãn R8. Mỗi cụm: slug VI (không dấu) và slug EN, nhãn (h1, rail, dòng nhóm ở detail), title, meta description, h1, đoạn giới thiệu VI/EN, thứ tự. Mỗi sản phẩm: các
trường như cụm, cộng `cluster`, mô tả dài dùng cho embedding (R6). Mỗi media: danh sách `productIds`, `tagIds`.
Thêm, đổi tên, đổi thứ tự, nâng một tag thành sản phẩm hay chuyển sản phẩm sang cụm khác chỉ sửa dữ liệu; build
sinh lại rail, trang và artifact. Validator từ chối pool khi: sản phẩm trỏ cụm không tồn tại; media trỏ sản
phẩm hay tag không có; trùng slug trong cùng locale; slug VI có dấu; thiếu chữ VI/EN. Ràng buộc bốn loại tỷ lệ ảnh giữ ở cấp cụm; ràng buộc "đủ
12 `productKey` mỗi nhóm" của masonry R2 bỏ. Hình dữ liệu này là bảng của CMS sau này (cụm, sản phẩm,
media-sản phẩm, embedding media); schema D1 thuộc [CMS](../cms/cms.md).

**Sửa trong CMS** (owner 2026-12-28: "làm mức 1"). Người dùng CMS đổi tên và xếp cụm; thêm, đổi tên, xếp sản phẩm và chuyển sản phẩm sang cụm khác, từ menu chuột phải ở cây Nội dung ([CMS editor R2](../cms/cms-editor.md#r2-panel-nội-dung)). Không thêm, bớt cụm; không bỏ sản phẩm.

- Nguồn thật là bản ghi `ad-taxonomy` trong D1 từ lần sửa đầu tiên; trước đó là `taxonomy.mjs`. Bản chụp xuất bản mang bản ghi đó thành `advertising-taxonomy.json`; build, runtime và CMS đọc qua `setTaxonomy`.
- Lệnh gửi ý định (`rename`, `move`, `add`, `transfer`) kèm phiên bản người đó đang xem; Worker áp lên bản mới nhất ([dữ liệu CMS R7](../cms/cms-data.md#r7-bảng-lệnh-admin)). Không có bản nháp: staging đổi ở lần dựng sau, site chính đổi khi phát hành.
- `id` và slug không bao giờ đổi, kể cả khi đổi tên. `title`, `h1`, mô tả viết riêng theo từ khóa cũng giữ nguyên. Sản phẩm mới không có title riêng thì title là "<tên> | Trường Thịnh". Slug của sản phẩm mới không trùng slug của cụm, sản phẩm hay sản phẩm đã gộp nào.
- Cụm của một sản phẩm đọc ở trường `cluster`, không đọc ở phần đầu của `id`: `id` giữ tên cụm lúc tạo.
- Chuyển sản phẩm làm cụm cũ thiếu một trong bốn loại tỷ lệ ảnh thì không cho chuyển. Lưu hay bỏ card cùng lúc với một lần sửa phân loại thì một trong hai bên bị từ chối, nên cụm không thể thiếu loại nào vì hai người làm cùng lúc.

```gherkin
Given sản phẩm "Chữ nổi" có link /advertising-products/bang-hieu-quang-cao/chu-noi/
When đổi tên thành "Chữ nổi và logo"
Then site hiện tên mới và link giữ nguyên
When chuyển sản phẩm sang cụm "Biển văn phòng, bảng tên & kỷ niệm chương"
Then trang của nó ở /advertising-products/bien-van-phong/chu-noi/ và link cũ chuyển 301 tới đó
```

```gherkin
Given dữ liệu chuyển tag "Kỷ niệm chương pha lê" thành sản phẩm riêng trong cụm "Biển văn phòng, bảng tên & kỷ niệm chương"
When chạy pnpm prepare:site
Then rail, trang /advertising-products/bien-van-phong/<slug mới>/ và artifact có sản phẩm đó
And không file code render nào đổi
```

### R3. Rail cụm và sản phẩm

Rail giữ kiểu hiện tại (chữ hoa, gạch chân mục đang chọn); hover desktop: gạch chân chạy vào từ trái như nav header
([Filter](../../../design-system/components/Filter/README.md)). Hàng một: "Tất cả" rồi sáu cụm, mỗi cụm ghi tên ngắn `railVi`/`railEn` (owner chọn 2026-10-17, ví dụ "Biển văn phòng"); h1, kicker và title giữ nhãn đầy đủ R1. Hover cụm
không mở danh sách sản phẩm (owner bỏ 2026-10-17). Bấm cụm lọc cả cụm và hiện hàng chip sản phẩm kèm số ảnh của cụm
bên dưới, dựng sẵn trong HTML tĩnh; bấm chip lọc riêng sản phẩm đó, chip đang chọn có `aria-current="true"`. Rail
và hàng chip mỗi thứ một hàng ở mọi cỡ màn (owner 2026-11-23): vừa thì căn giữa, tràn thì bắt đầu ở mép lưới, vuốt, kéo chuột hoặc lăn bánh xe để cuộn ngang, mép mờ khi còn mục bị che, mục đang chọn tự cuộn vào khung; chỗ một hàng chip luôn chừa sẵn nên rail và lưới không nhảy khi chip hiện, ẩn. Mọi cụm và sản phẩm là `<a href>` tới URL R4. Click chính đổi filter như masonry R3 hiện tại (không tải
document, `replaceState`, card chuyển vị trí); URL thành path trang đích và đổi `document.title` theo trang
đích, nhưng kicker hero giữ nguyên chữ của trang đã tải, không đổi theo filter (owner 2026-11-08); đổi ngôn ngữ giữ đúng slug của locale; link menu mọi trang trỏ thẳng trang cụm. Chip chỉ có cho sản phẩm đủ
ngưỡng R5 và chip nào cũng trỏ trang riêng của sản phẩm.
Link sản phẩm mang `data-masonry-product` (không phải `data-masonry-filter`), nên bấm trước khi runtime sẵn
sàng thì trình duyệt mở trang sản phẩm. Hình ảnh rail theo thiết kế owner duyệt 2026-10-15
([Filter](../../../design-system/components/Filter/README.md)): từ 1025px rail một hàng nâng lên một bậc, hàng chip nằm
chỗ rail cũ; trang có thanh tìm kiếm đặt thanh ở chỗ rail và lùi rail, chip xuống một bậc, trang có lưới masonry không còn chữ "Cuộn xuống" (owner 2026-11-18, [Tìm kiếm R7](advertising-search.md#r7-thanh-tìm-kiếm)); hẹp hơn thì chip nằm ngay dưới rail; trang
tĩnh cụm, sản phẩm hiện sẵn hàng chip. Đang lọc trên masonry mà bấm "Sản phẩm
quảng cáo" trên navbar hoặc menu thì về "Tất cả" ở đầu trang; từ photo thì vẫn về chỗ cũ trên masonry nguồn.

Vùng chạm của mỗi cụm và chip rộng hơn chữ 0.5rem ở trên và dưới (chip chỉ còn chỗ 0.25rem ở trên), nên luôn quá 24px của WCAG 2.2; chữ, hàng và
viền focus đứng yên (owner 2026-12-27). Hàng lọc trang Công trình và Tin tức cũng vậy.

```gherkin
Given /advertising-products/ ở 1440px, runtime sẵn sàng
When bấm cụm "Bảng hiệu, chữ nổi & hộp đèn" rồi bấm chip "Chữ nổi"
Then URL thành /advertising-products/bang-hieu-quang-cao/chu-noi/ bằng replaceState
And chỉ card thuộc sản phẩm đó còn trong masonry, không có request document
And HTML tĩnh của trang gốc đã chứa link tới mọi cụm và sản phẩm đủ ngưỡng
```

### R4. URL và trang index

Build sinh trang tĩnh cho mỗi locale:

- `/{locale}/advertising-products/<cụm>/`
- `/{locale}/advertising-products/<cụm>/<sản phẩm>/`

Trang chỉ sinh cho cụm và sản phẩm đủ ngưỡng R5. Trang `/` dùng slug VI không dấu, trang `/en/` dùng slug EN (R1); đoạn path `advertising-products` giữ nguyên
cho cả hai locale. Mỗi trang là trang masonry Advertising với filter đặt sẵn, có title, meta description, h1, đoạn giới thiệu riêng
trong HTML tĩnh (h1 là tên trang có từ khóa, chính là title bỏ đuôi " — Trường Thịnh", ẩn khỏi mắt bằng `.sr-only` qua `pageNameHeading`, owner 2026-11-15; kicker vẫn là `p` ghi chữ cố định của trang gốc "Sản phẩm tiêu biểu" / "Our featured products", owner 2026-11-08; khẩu hiệu giữ hình nhưng là `p.hero-title`, owner 2026-10-15), canonical tuyệt đối trỏ chính nó, hreflang VI/EN, JSON-LD `CollectionPage` (30 card đầu của bộ lọc) và `BreadcrumbList`, ảnh share là ảnh bìa card đầu (SEO audit 2026-11-15; trang gốc cũng vậy). Sáu URL tương thích `/advertising-products/<slug cũ>/`
([phát hành tĩnh R7](../shared/static-release.md#r7-sáu-trang-tương-thích-advertising)) chuyển hướng tới trang cụm mới tương
ứng. `?category=<slug cũ hoặc mới>` trên URL gốc: runtime thay URL bằng path cụm mới (`replaceState`), giữ `photo`, `tag` và query
khác. Site tĩnh không trả được 301 theo query; 301 phía server làm khi có Worker CMS (Gate còn mở). Slug đổi về sau
thì slug cũ chuyển về slug mới theo cùng cách R7 phát hành tĩnh. `?photo=` và `?tag=` dùng được trên mọi trang
cụm và sản phẩm như trên trang gốc.

**Link đã bỏ.** Sản phẩm chuyển cụm ghi các cụm nó từng ở trong trường `was`. Build cho mỗi link đã bỏ, VI và EN, một dòng 301 thẳng tới trang hiện nay của sản phẩm; sản phẩm không có trang (R5) thì tới trang cụm hiện nay. Chuyển đi rồi chuyển về thì link đang dùng thắng, không có vòng. Link của site Sapo cũ cũng tới thẳng trang hiện nay. Link, tên, mô tả và alt của card không đổi khi sản phẩm chuyển cụm.

```gherkin
Given build xong
When tải thẳng /en/advertising-products/printing-decals/office-printing/ không JavaScript
Then HTML có h1, đoạn giới thiệu, canonical chính nó và link tới mọi cụm, sản phẩm
And tải /advertising-products/?category=print-decals thì URL thành /advertising-products/in-an-decal/
```

[CẦN LÀM RÕ: trang không JavaScript hiện chỉ có link, chưa render card tĩnh; giữ như masonry R10 hay render tĩnh
một phần card cho Google? Mặc định: giữ như R10, chữ và link trong HTML là đủ cho index (suy luận).]

### R5. Ngưỡng 5 card

Một ngưỡng duy nhất (owner 2026-11-10, thay hai ngưỡng 3 và 9 cũ; owner 2026-11-13 hạ từ 10 xuống 5 để gộp thêm card): `ADVERTISING_PRODUCT_THRESHOLD = 5` trong `taxonomy.mjs`
(R2), đếm số card có `productIds` chứa sản phẩm. Sản phẩm từ 5 card có chip trong hàng chip của cụm (R3) và luôn có
trang riêng R4, chip trỏ thẳng trang đó; không còn URL `?category=<id sản phẩm>` do build ghi ra (runtime vẫn nhận
`?category=` cũ để chuyển về path, R4). Dưới 5 card: không chip, không trang, không vào noscript hay sitemap, ảnh vẫn hiện
trong cụm. Cụm luôn có trang. Cụm chỉ còn một sản phẩm thì sản phẩm đó không chip, không trang; trang cũ của nó và của sản phẩm đã gộp (`ADVERTISING_RETIRED_PRODUCTS`) chuyển 301 về trang cụm. Chip và trang tính lúc build từ số card, không có danh sách sản phẩm viết tay.

"Cụm chỉ còn một sản phẩm" đếm các sản phẩm có card: sản phẩm vừa thêm, chưa có card nào, không làm sản phẩm kia có trang. CMS ghi "còn thiếu n card" ở dòng của sản phẩm chưa đủ 5.

Sản phẩm tụt dưới 5 thì build không sinh trang nữa; URL cũ dưới trang cụm lấy `404.html` của thư mục cụm: trả 404, canonical
trang cụm, chuyển tới trang cụm ([phát hành tĩnh R7](../shared/static-release.md#r7-sáu-trang-tương-thích-advertising)).
Ba sản phẩm từng có đúng 9 card (`displays-booths/backdrops`, `printing-decals/packaging-cards-tickets`, `office-signs/awards-plaques`)
có thêm một card nhiều media 3 ảnh owner duyệt 2026-11-11 (`kiosk-posm-74`, `print-decals-37`, `office-signs-wayfinding-56`, [media-card R7](media-card.md#r7-gộp-card-thành-card-nhiều-media)) để đủ ngưỡng 10 lúc đó.

Ràng buộc cho CMS (người dùng tự upload ảnh, gắn hoặc tạo tag):

- Mọi sản phẩm hiện trên rail cần: `id`, `cluster` trỏ cụm có thật, `labelVi`, `labelEn`, `slugVi` (không dấu), `slugEn` không
  trùng trong cụm, `titleVi`/`titleEn`, `introVi`/`introEn` (dùng làm meta description và đoạn giới thiệu), và đủ 5 card
  đã duyệt gắn `productIds`. Thiếu chữ thì validator R2 từ chối như hiện nay.
- Sản phẩm mới chỉ hiện (chip và trang) khi đạt 5 card, nên CMS cho đăng card theo batch (owner 2026-11-10): một lượt từ 5
  card cho sản phẩm mới, hoặc giữ nháp tới khi đủ. Sản phẩm đã live không được tụt dưới 5 do xóa hay đổi card: CMS cảnh báo
  trước khi lưu vì chip và trang sẽ mất. Tag tự do không lên rail; nâng tag thành sản phẩm là tạo sản phẩm mới theo ràng buộc trên.
- Đếm theo card đã duyệt, đổi số card thì sinh lại rail, trang, artifact; sitemap chỉ lấy trang R4 (`ADVERTISING_PAGES`).

```gherkin
Given sản phẩm "Menu" có 4 card và sản phẩm "In ấn văn phòng" có 11 card
When build
Then hàng chip cụm "In ấn, decal & menu" chỉ có chip "In ấn văn phòng", trỏ trang riêng của nó
And không có trang /advertising-products/in-an-decal/menu/, noscript không link tới nó
And chip "In ấn văn phòng" trỏ /advertising-products/in-an-decal/in-an-van-phong/

Given sản phẩm X chỉ có 2 ảnh
When build
Then không có chip, không có trang của X, hai ảnh vẫn trong trang cụm của X
```

### R6. Embedding ảnh bằng EmbeddingGemma 2

Model `google/embeddinggemma-2` (Apache 2.0) chạy offline trên PC, không chạy trong CI, không dùng dịch vụ trả
phí. Mỗi media một vector, lưu 256 chiều float16 kèm `model`, `revision`, `dim`, `sha256` của ảnh, trong một file
dữ liệu tĩnh của repo (khoảng 79 KB cho 154 ảnh theo chạy thử 2026-10-12). Vector card là trung bình vector các
media của card, chuẩn hóa độ dài 1. Mỗi sản phẩm và cụm có vector từ mô tả dài (R2) và tâm các ảnh đã duyệt.
Chỉ dùng một model; đổi model hoặc revision thì tính lại toàn bộ. Media thiếu vector hoặc `sha256` lệch ảnh thì
build cảnh báo, related xếp theo R7 không có điểm.

Dùng điểm vào:

1. Gợi ý sản phẩm và tag cho ảnh mới: script in danh sách đề xuất; người hoặc AI duyệt rồi mới ghi dữ liệu R2.
   Điểm không tự gắn sản phẩm (chạy thử: đúng cụm 90%, đúng sản phẩm 62%).
2. Báo ảnh nghi gắn nhầm: script liệt kê ảnh mà điểm không chọn sản phẩm đang gắn, để người xem.
3. Xếp related (R7).

Phong cách một lô ảnh kéo vector gần bằng chính sản phẩm (chạy thử: lô 28 ảnh cùng phong cách), nên điểm chỉ là
gợi ý.

```gherkin
Given ảnh mới chưa có productIds
When chạy script gợi ý trên PC
Then script in ba sản phẩm điểm cao nhất kèm điểm, không sửa file dữ liệu
```

### R7. Related "Có thể bạn thích"

Thay [detail R7](advertising-detail.md#r7-related) phần chọn pool: không tag thì pool là card cùng sản phẩm chính
với ảnh đang xem, rồi card cùng cụm; có tag thì card mang tag trong pool đó trước, rồi mọi card mang tag còn lại. Trong
pool, card xếp theo điểm giảm dần rồi đưa vào solver; seed của lượt duyệt chỉ xáo các card cùng điểm. Điểm cộng ba phần : độ giống vector (chưa có, R6), số tag
chung, cùng sản phẩm hoặc cụm; card không có vector chỉ có hai phần sau. Bản dựng từ repo tự lấy theo điểm; trong CMS người
duyệt ứng viên và chọn top 4 xuất bản, điểm này là thứ tự gợi ý ban đầu.
Danh sách láng giềng có điểm tính lúc build, ghi vào artifact; card cùng cụm điểm 0 không ghi (artifact không phình
theo bình phương số card), runtime nối chúng thành tầng cuối. Trình duyệt không tải vector. Suggestion
([detail R5](advertising-detail.md#r5-suggestion)) lấy nút từ sản phẩm và tag của ảnh, cơ chế bật tắt giữ nguyên.

```gherkin
Given detail của một ảnh Kỷ niệm chương có vector
When related xếp xong
Then các card Kỷ niệm chương đứng trước card khác cùng cụm, theo điểm giảm dần
And không có request tải file vector
```

### R8. Sửa nhãn và ảnh bổ sung

Cùng đợt code:

1. Sửa ba ảnh gắn nhầm do chạy thử phát hiện (owner xác nhận qua báo cáo): `office-signs-wayfinding-02` và `-13`
   sang "Biển phòng ban" hoặc "Biển chỉ dẫn & sơ đồ tòa nhà"; `led-displays-lightboxes-04` sang "Hộp đèn" hoặc "Màn hình LED" theo nội dung ảnh.
2. Gắn thêm sản phẩm cho năm ảnh mơ hồ: `led-displays-lightboxes-09`, `-15`, `mobile-retail-05`,
   `print-decals-21`, `signage-raised-letters-14` (sản phẩm cụ thể chốt trong plan).
3. Thêm 11 ảnh owner duyệt 2026-10-12: tám ảnh Kỷ niệm chương, ba ảnh Bao bì, thẻ & vé. Bản gốc, SHA-256, prompt
   ở `source-assets/advertising-anh-bo-sung-20261012/` trên PC; provenance `imagegen:<ngày>:<loại>:<số>`, model
   ghi `unknown` vì Codex CLI không báo tên model. Ảnh qua chuẩn file của [tải ảnh R5](media-delivery.md#r5-chuẩn-file-ảnh).

```gherkin
Given pool sau đợt code
When lọc sản phẩm "Kỷ niệm chương"
Then masonry có mọi card của sản phẩm đó, mỗi card có provenance imagegen và sha256 khớp bản gốc
```

## Giao diện và dữ liệu

| Loại | Tên | Vai trò |
| --- | --- | --- |
| Data | `taxonomy.mjs` | cụm, sản phẩm, slug, chữ VI/EN, ngưỡng 5 card R5; `setTaxonomy` nhận bản của CMS |
| Data | `advertising-taxonomy.json` | cụm và sản phẩm do CMS ghi, trong bản chụp xuất bản; chưa có thì dùng `taxonomy.mjs` |
| Lệnh | `POST /api/admin/taxonomy` | sửa cụm, sản phẩm; luật ở `src/cms/taxonomy.ts` |
| Data | `photo-tags.mjs` | tag `variant` mang `productId`; `productIds` mỗi media, sửa nhãn R8 |
| Data | file vector media (R6) | sinh trên PC, build đọc; không vào bundle trình duyệt |
| Route | `/{locale}/advertising-products/<cụm>/[<sản phẩm>/]` | trang tĩnh R4; `<cụm>/404.html` chuyển về trang cụm (R5) |
| DOM hook | `[data-masonry-filter]` | giữ cho cụm; `[data-masonry-product]` cho chip sản phẩm |
| Artifact | `catalog-artifact.mjs` | `clusters`, `products`, tag nhóm `product` sinh từ `products`; card có `productIds` (cũng nằm trong `tagIds`), `clusterIds` (cụm của từng sản phẩm, cùng thứ tự), `category` là cụm của sản phẩm chính, `related` là id láng giềng có điểm theo tầng giảm dần, không gồm tầng điểm 0 (R7); `pages` gồm trang gốc, sáu cụm và mọi sản phẩm từ 5 card |

## UI

Rail theo component filter trong [Design System](../../../design-system/README.md); hàng chip là thiết
kế mới, qua Impeccable cho PC và điện thoại, owner duyệt, ghi trong spec này trước khi code.
Không đổi typography hay layout ngoài rail.

## Kiểm tra

| R | Test hoặc command |
| --- | --- |
| R1, R2 | `advertising-products-media.test.mjs` (validator, map sản phẩm cũ, ngưỡng R5, lọc cụm theo mọi sản phẩm, hạng trong filter và lọc sản phẩm); sửa trong CMS: `tests/cms/taxonomy.test.mjs` (luật), `tests/worker/taxonomy.test.mjs` (lệnh, hai người cùng sửa), `tests/admin/editor.e2e.mjs` (menu và hộp thoại) |
| R3 | `advertising-random-browse.e2e.mjs` (rail sáu cụm, lọc cụm); `advertising-pages.test.mjs` (filter ghi path, link sản phẩm tĩnh); `advertising-rail-two-tier.e2e.mjs` (gherkin ở 1440px, chip trên điện thoại, vùng chạm 24px ở cả ba trang có hàng lọc; soft: gạch chân và cao gạch, số lượt vào của chip, hàng chip đứng yên, mép hàng chip) |
| R4 | `advertising-pages.test.mjs` (trang tĩnh, canonical, hreflang, noscript, filter theo path), `advertising-products-detail-routes.test.mjs` (URL cũ tới trang cụm), `advertising-random-browse.e2e.mjs` (`?category=` slug cũ, slug cụm), `advertising-taxonomy-file.test.mjs` (link đã bỏ sau khi chuyển cụm) |
| R5 | `advertising-pages.test.mjs` (chip và trang từ 5 card, ba card thay placeholder có 3 media, 404 cụm); `advertising-rail-two-tier.e2e.mjs` (bấm chip sang trang sản phẩm) |
| R6 | chưa có test (đọc file vector, cảnh báo sha256 lệch) |
| R7 | `advertising-pages.test.mjs` (Kỷ niệm chương đứng trước, nút gợi ý theo sản phẩm), `advertising-products-static.test.mjs` (thứ tự theo tầng); chưa có test điểm vector (T8) |
| R8 | `advertising-products-media.test.mjs` (sửa nhãn); chưa có test cho ảnh bổ sung, provenance |

## Gate còn mở

- Số Keyword Planner cả nước đủ 92 từ khóa chưa có (mới có 20 dòng), cần thì owner tải thêm một lần để soát lại
  title, meta description trong `taxonomy.mjs`.
- 301 phía server cho `?category=` và trang sản phẩm tụt ngưỡng R5: làm khi có Worker CMS.
- Vector tìm kiếm đã có: ảnh upload trong CMS được tính mỗi đêm trong workflow ([media của CMS R9](../cms/cms-editor-media.md)), ảnh trong repo lúc deploy
  ([Tìm kiếm R1](advertising-search.md#r1-chỉ-mục-vector-lúc-deploy)). Khi làm R6 thì xét dùng lại vector đó trước khi tính riêng trên PC.
- R6 embedding EmbeddingGemma 2 chưa làm: chưa có vector, related và gợi ý loại vẫn theo tag.
