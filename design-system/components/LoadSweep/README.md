# Vệt sáng

Nguồn: CSS `.media-gate`, script `src/site/head-inline.js`; spec [Tải ảnh](../../../docs/designs/site/media-delivery.md).

Trạng thái chờ của khung ảnh nội dung trên mọi trang và của nút
[Suggestion](../Suggestion/README.md) "Có thể bạn thích" chưa bật, tới khi ảnh
tải và giải mã xong ([tải ảnh R6](../../../docs/designs/site/media-delivery.md#r6-vệt-sáng-chờ-ảnh-tĩnh)).
Owner duyệt 2026-10-07, thay vòng xoay và thanh tải ở đáy nút. Style ở
`src/site/style.css`, không có markup riêng: khung ảnh mới chỉ cần thuộc tính `data-media-frame`
(nút Suggestion cũng vậy, không còn CSS vệt riêng). Thumbnail dãy media của [Primary](../Primary/README.md) và
[Viewer](../Viewer/README.md) chạy cùng vệt trên ảnh nhỏ của nó tới khi file lớn của media tải xong, rồi vệt mờ dần `0.45s`
(owner 2026-11-14). Card masonry
Advertising chờ ảnh bằng blur trên màu chủ đạo ([Media card](../MediaCard/README.md)), không dùng vệt.

## Hành vi

- Khung nền `media-loading-surface` `#2b2c2b`, ảnh `opacity: 0`; `contain: paint` giữ vệt trong khung kể cả khung `position: static`.
- Một dải sáng đối xứng, trắng `20%` ở tâm, nghiêng 60 độ (cùng góc dải mark),
  rộng khoảng hai phần năm khung, vẽ bằng `::before` của khung. Độ sáng giảm
  về 0 qua 17 điểm màu theo đường cosine nên mép mờ dần (owner 2026-10-10).
- Vệt vào từ ngoài mép trái, ra hẳn mép phải, lặp liên tục, mỗi lượt `1.6s`
  linear. Chỉ animate `transform`; khung ra ngoài viewport thì vệt dừng (một observer trong script `<head>`,
  kể cả khung thêm sau lúc mount).
- Ảnh (JXL, trình duyệt chưa đọc JXL thì WebP) tải xong toàn bộ file và
  `decode()` xong mới hiện, không hiện bản tải dở: khung có `.is-media-settled`,
  vệt gỡ, ảnh `opacity` `0` sang `1` trong `0.45s` `cubic-bezier(0.16, 1, 0.3, 1)`
  ([tải theo nấc R3](../../../docs/designs/site/progressive-loading.md#r3-ảnh-chỉ-hiện-khi-tải-xong)).
- Khung lớn (hero, ảnh lớn detail) hiện xong rồi mới tải bản gốc khi trang ngừng
  cuộn; giải mã xong thì đổi thẳng, không vệt lần nữa
  ([R10](../../../docs/designs/site/progressive-loading.md#r10-lên-bản-gốc-sau-khi-hiện)).
- Ảnh dưới chữ trắng (hero, portal, CTA, closer) chờ cùng `.is-media-settled`: chưa có thì
  ảnh `opacity: 0` và lớp tối ẩn, chữ trắng vẫn hiện; ảnh lỗi giữ lớp tối ẩn. Không script nào
  khác tự chờ ảnh lần hai.
- Nút suggestion đang bật nền trắng, không có vệt (rule ghi đè riêng); nhãn luôn nằm trên vệt.
- Reduced motion: không lướt; cả lớp sáng tối nhẹ (trắng `10%`) chu kỳ `2s`.
- Không JavaScript: không có class `media-gate` trên root, ảnh hiện như thường.

Preview dựng một khung ảnh chưa tải và ba nút không có ảnh; nút thứ ba ở trạng
thái bật.

## Chú thích thuật ngữ

- **Settle**: ảnh đã tải và giải mã xong, hoặc lỗi; khung thôi chờ.
- **Decode**: giải mã ảnh thành pixel trước khi vẽ, để không lộ ảnh tải dở.
