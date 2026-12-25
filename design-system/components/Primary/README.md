# Primary ảnh Advertising

Nguồn: `src/site/masonry/detour-path.mjs`; CSS `.detail-view__primary`; spec [Detail](../../../docs/designs/site/advertising-detail.md).

Khối ảnh chính khi mở một ảnh (`?photo=<id>`): ảnh lớn, nhóm, mô tả và CTA trao
đổi. [Suggestion](../Suggestion/README.md) là card ghim đầu related, không nằm trong primary. Markup khung tĩnh trong `advertising-products/index.html`
(`.detail-view__primary`), runtime điền nội dung.

## Bố cục

- Rộng `min(3, số cột)` cột masonry (`computeDetailGeometry` trong
  `masonry/layout.mjs`).
- Bốn cột hoặc màn hình ngang (`split`): ảnh bên trái, chữ một cột bên phải,
  cao tối đa viewport trừ header, gutter và thêm gap cộng 50px để lộ hàng ảnh dưới.
  Hai hoặc ba cột trên màn hình dọc (`pinterest`): ảnh trên, chữ dưới. Ảnh
  đầy ngang khi còn đủ chỗ cho ba dòng mô tả và nút; ảnh cao hơn thì thu nhỏ,
  dải zoom blur mỗi bên ít nhất 10% khung. Đáy primary cách đáy màn hình một lề
  bằng lề trái, phải (15, 25, 35px).
- Ảnh foreground giữ trọn tỷ lệ. Khi còn chỗ trống quanh ảnh, nền khung là bản
  sao cover của chính ảnh (`aria-hidden`, không nhận pointer) dưới
  [Kính](../Glass/README.md) dạng phủ đều.
- Nút `Xem lớn hơn` vuông 48px, viền 1px, neo phải trong vùng ảnh; mở
  [Viewer](../Viewer/README.md). Màn cảm ứng ẩn nút này, chạm đúp ảnh để mở. Video có thêm nút tiếng.
  Nút không bao giờ khóa, icon phóng to đứng yên: ảnh chưa tải xong thì viewer vẫn mở ngay,
  ảnh chờ dưới lớp chờ (PC Flow, phone lớp màu). Màn cảm ứng chạm ảnh cũng vậy.
- Cột chữ: breadcrumb phân loại (link tới từng cấp lọc), mô tả, CTA `Hỏi giá mẫu này qua Zalo` rộng hết cột, dưới có dòng chú thích nhỏ ghi tên mẫu, chữ trái, mũi tên phải (owner 2026-12-24). Cảm ứng: mô tả hiện đủ, CTA ghim cách đáy màn hình một lề cho tới hết chữ, chữ mờ dần 20px phía trên. Chuột: mô tả dài cuộn trong khung.
  Không có tiêu đề ảnh.
- Mô tả hiện từng dòng: đoạn mở, các dòng `•` thụt một tab và treo đầu dòng (cột `•` 1.1em, lùi 2em), câu kết; giữa các đoạn cách 0.6em (media-seo R7).
- Mô tả dài chia trang trọn dòng. Từ 2 đến 5 trang, dưới mô tả là hàng chấm:
  nút 24px, chấm tròn 8px viền 1px `ink`, trang đang xem tô `ink`; bấm chấm để
  nhảy trang, focus outline 2px `ink`. Từ 6 trang là chữ `n / N` cỡ 0.75rem.
  Quẹt ngang và phím mũi tên vẫn lật trang.
- Ảnh liên quan xếp quanh primary bằng cùng solver masonry.

## Thumbnail media

Card nhiều media (xem [Media card](../MediaCard/README.md#nhiều-media-trong-card))
có hàng thumbnail trong cột chữ, giữa breadcrumb và mô tả. Card một ảnh legacy
không có hàng này. Catalog hiện chưa có card nào như vậy, nên preview chưa có.

- Một dòng, gap 8px, `role="group"`, nhãn `Media sản phẩm` /
  `Product media`; thừa thì cuộn ngang, mép còn nội dung mờ về trắng.
- Nút giữ đúng tỷ lệ của media (`--detail-thumb-ratio`, mọi media một card
  cùng tỷ lệ, owner 2026-11-14): cao tối thiểu 60px, rộng theo tỷ lệ.
- Dãy trải hết bề rộng cột chữ: số nút nguyên vừa cột, mỗi nút nới đều phần
  dư (`--detail-thumb-size` là bề rộng, runtime đặt, owner 2026-11-12).
- Góc vuông, không viền, nền `media-loading-surface`; ảnh
  `object-fit: cover`. Video dùng poster và tam giác phát 20px trắng có bóng.
- Đang chọn: `aria-current="true"`, lớp phủ viền 1px `rgb(51 51 46)` cộng viền
  trong 1px trắng (theo pin Pinterest). Focus: outline 2px `ink` offset 3px.
- Nhãn từng nút: `Xem ảnh 2 trên 3: <alt>` hoặc `Xem video 1 trên 3: <alt>`;
  EN `Show image 2 of 3: <alt>`.
- Bấm thumbnail đổi media primary; primary mở ở media đang xem trên card.
- Thumbnail của media chưa tải file lớn có [Vệt sáng](../LoadSweep/README.md) chạy trên ảnh nhỏ, tải xong thì vệt mờ dần `0.45s` (owner 2026-11-14).
- Khung media là dải trượt kiểu pin Pinterest nhiều media: khung giữ tỷ lệ
  cover, media cũ trượt ra và media mới trượt vào 900ms `cubic-bezier(0.76, 0, 0.24, 1)` (`PUSH_TIMING`, cùng nhịp đẩy ngang của nút gợi ý). Mũi tên vuông trắng
  36px bo 10px, cách mép 16px, hiện khi trỏ vào khung, ẩn ở đầu, cuối. Chấm 8px
  cách đáy 14px: active trắng, còn lại trắng 0.5. Video vào khung phát từ đầu.
- Video ở primary tự phát, tắt tiếng, lặp, player theo trang pin Pinterest:
  bấm video phát/dừng; đang dừng hiện biểu tượng phát 48px trắng giữa video.
  Dải gradient đáy 128px (đen 0.4 lên trong suốt, lề 24px) gồm nút phát/dừng
  16px, thời gian `0:02 / 0:03` (16px đậm trắng, tổng mờ 0.6), nút tiếng và
  nút toàn màn hình bên phải, thanh tua dưới cùng (track 4px trắng 0.24,
  phần đã chạy và núm 12px trắng 0.5). Dải hiện khi chuột trên video, khi
  focus hoặc khi dừng; cảm ứng luôn hiện. Thanh âm lượng đứng dọc trong viên
  32×104px nền đen 0.5 phía trên nút tiếng, mở khi trỏ hoặc focus vào cụm
  tiếng. Video vừa khung, vùng dư là nền blur như ảnh; toàn màn hình nền đen,
  không blur. Nút tiếng và thanh âm lượng ẩn khi item ghi không có tiếng, nút
  `Xem lớn hơn` ẩn khi item là video.

Rule đầy đủ: [detail](../../../docs/designs/site/advertising-detail.md).

Đổi ảnh diễn ra tại chính khung ảnh: ảnh đang tải mang
[skeleton](../Skeleton/README.md), ảnh có sẵn crossfade từ ảnh đang xem
([Motion](../../motion.md#suggestion-và-detail)).

Đổi ảnh trên PC: ảnh giải mã xong thì Flow hóa kính mờ của chính ảnh (bản ảnh 20px phóng bậc ba B-spline, màn trắng mỏng, sạn mịn) trong 45% đầu rồi kính mờ tan ra ảnh nét, `0.6s`, như
[Media card](../MediaCard/README.md); kính mờ đặt đúng chỗ ảnh nằm, vùng dư phủ như nền mờ. Không Kính (owner 2026-11-12). Điện thoại không có skeleton: khung ảnh đang tải mang
lớp màu đổi qua 4 màu chủ đạo của ảnh (`data-media-wait="colors"`, như card, [MediaCard](../MediaCard/README.md)), ảnh và nền vùng dư hiện `0.45s` trên lớp màu rồi lớp màu bị gỡ.
