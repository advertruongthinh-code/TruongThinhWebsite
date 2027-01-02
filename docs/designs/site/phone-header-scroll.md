---
title: Header trên màn hình cảm ứng
status: live
source: []
tests:
  - tests/site/phone-header-scroll.e2e.mjs
  - tests/site/header-clearance.e2e.mjs
  - tests/site/soft/phone-header-balance.e2e.mjs
updated: 2027-01-02
---

# Header trên màn hình cảm ứng

## Mục đích

Trên màn cảm ứng header luôn hiện để luôn có logo và menu trong tầm tay; logo thay nút về đầu trang
(owner 2026-11-29). Spec này thay [Shell R3](site-shell.md#r3-header-trôi-theo-trang) trên màn cảm ứng.
Desktop và mọi phần khác của header giữ [Shell R2, R3](site-shell.md#r2-header-tone-thu-gọn-lockup-và-nav-desktop).
Bản trước (header đi theo ngón tay như app X, owner 2026-10-10 và 2026-11-22) đã bỏ.

## Hành vi

### R1. Phạm vi cảm ứng

Áp dụng trên mọi màn cảm ứng không hover (`(hover: none) and (pointer: coarse)`): điện thoại dọc, ngang
và tablet (owner 2026-11-29). Máy có chuột theo Shell R3.

### R2. Header luôn hiện

Cuộn lên, xuống, dừng, cuộn quán tính hay cuối trang, header vẫn hiện đủ ở mép trên, không `is-hidden`,
không trượt (owner 2026-11-29). `is-collapsed` khi `scrollY > 100`, tone theo section, menu, floating CTA
giữ như Shell R2, R4, R10. Trang chi tiết Advertising cũng luôn hiện header (ở đó header luôn thu gọn như Shell).

```gherkin
Given trang Advertising trên điện thoại 412×915
When cuộn xuống 3000px rồi lên 100px
Then header vẫn hiện đủ ở mép trên
```

### R3. Logo về đầu trang rồi về trang chủ

Không có nút về đầu trang. Chạm logo header khi trang đã cuộn (quá 1px) thì trang về đầu trang, vẫn ở
trang đó; chạm logo khi đang ở đầu trang thì về trang chủ như Shell (owner 2026-11-29). Reduced motion nhảy
thẳng về đầu trang.

```gherkin
Given trang /advertising-products/ đã cuộn xuống giữa trang trên màn cảm ứng
When chạm logo
Then trang về đầu trang, URL giữ nguyên; chạm logo lần nữa thì về /
```

### R4. Một chiều cao header trên điện thoại

Trên điện thoại và mọi màn cảm ứng kể cả tablet (`(hover: none) and (pointer: coarse)`), dọc hay ngang, đều một header như nhau, luôn hiện ở mọi trang (owner 2026-12-14): hàng 48px, padding 15.5px bốn phía (15px hai bên dưới 340px), cao 80px kể cả viền (owner 2026-12-14: "chiều cao navbar trên các thiết bị di động = 80px"; trước 91px rồi 65px); logo cách mép trái bằng mép trên và dưới (15.5px), nét icon menu cách mép phải bằng mép trên và dưới (31.5px). Header đầu trang dùng đúng kích thước header thu gọn: hàng
`--header-collapsed-row-height`, lockup cao `48px`, viền dưới `1px` trong suốt (owner chốt 2026-10-10: thu
thấp cho bằng nhau, tiết kiệm màn hình). Qua `100px` chỉ nền trắng, viền xám và màu chữ đổi, nền quét từ logo ra và thu
về logo như [Shell R2](site-shell.md#r2-header-tone-thu-gọn-lockup-và-nav-desktop) (owner 2026-12-24); lockup cùng cỡ. Máy có chuột giữ hai kích thước của Shell R2.

```gherkin
Given trang ở scrollY 0 trên điện thoại 412×915 hoặc 915×412
When cuộn quá 100px
Then header và logo giữ nguyên chiều cao (412×915 và 915×412: header 80px, logo 48px), chỉ nền và màu đổi
```


### R5. Header không che khối nào

Vì header cảm ứng luôn hiện, mọi ảnh, thẻ, khung và đoạn chữ trên trang không có masonry vừa phần màn dưới header, dọc hay ngang, nên luôn có một vị trí cuộn thấy trọn (owner 2026-12-14, B5). Màn ngang thấp (`max-height: 640px`) dùng `--header-room` = màn trừ header trừ 20px: khung portal, cam kết, closer, CTA (cao theo [khu cuối trang](site-shell.md#r14-khu-cuối-trang), không quá phần này), ảnh `detail-media`, ảnh gallery, ảnh thẻ địa điểm, ảnh quy trình, ảnh dải công trình co về phần này (thẻ có chữ chừa chỗ cho chữ); khung vuông cam kết không còn vuông khi bị co; chữ trên thẻ cam kết xếp một cột (Nhà ở, Kinh doanh, Giới thiệu) nằm trọn trong thẻ, kể cả dòng nhãn đầu: lề trong 20px, dòng thân dài tới 48ch và không chừa sẵn năm dòng (card #1910); tiêu đề CTA, câu dẫn thẻ portal About, Nhà ở, Kinh doanh và đoạn dẫn nhỏ lại thay vì viết lại chữ. Dọc: không khối nào cao hơn phần màn dưới header. Timeline About và lưới tin tức có bố cục riêng, không thuộc rule này.

```gherkin
Given điện thoại 844×390, 915×412, 667×375, 390×844 hoặc 360×780
When đọc mọi ảnh, thẻ, khung, đoạn chữ của trang chủ, About, Nhà ở, Kinh doanh, trang công trình, bài tin, Bảo mật (VI và EN)
Then không khối nào cao hơn chiều cao màn trừ header
```

## Kiểm tra

| R | Test hoặc command |
| --- | --- |
| R1–R4 | `tests/site/header-clearance.e2e.mjs` (mọi khối vừa phần màn dưới header); `tests/site/soft/phone-header-balance.e2e.mjs` (lề, soft); `tests/site/phone-header-scroll.e2e.mjs`: touch 412×915, 915×412 và 1194×834 trang Advertising: không có nút về đầu trang, header hiện đủ sau từng lần cuộn, chạm logo về đầu trang rồi về `/`, cỡ header và logo trên điện thoại trước sau 100px (soft); 1440px chuột theo Shell R3 (header ra, vào màn; soft: class ẩn, chiều cao thu gọn) |
| R5 | `tests/site/phone-header-scroll.e2e.mjs`: 838×331, 568×320, 915×412, Nhà ở VI và EN: mọi thẻ cao vừa phần màn dưới header, chữ nằm trọn trong thẻ |
