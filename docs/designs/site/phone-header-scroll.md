---
title: Header trên màn hình cảm ứng
status: live
source: []
tests:
  - tests/site/phone-header-scroll.e2e.mjs
updated: 2026-11-29
---

# Header trên màn hình cảm ứng

## Mục đích

Trên màn cảm ứng header luôn hiện để luôn có logo và menu trong tầm tay; logo thay nút về đầu trang
(owner 2026-11-29). Spec này thay [Shell R3](site-shell.md#r3-header-ẩn-khi-cuộn-xuống) trên màn cảm ứng.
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

Trên điện thoại (cạnh ngắn tối đa 750px: `(max-width: 750px), (max-height: 750px)`), dọc hay ngang, và mọi màn cảm ứng kể cả tablet, đều một header như nhau, luôn hiện ở mọi trang (owner 2026-12-14): hàng 48px, padding 15.5px bốn phía (15px hai bên dưới 340px), cao 80px kể cả viền (owner 2026-12-14: "chiều cao navbar trên các thiết bị di động = 80px"; trước 91px rồi 65px); logo cách mép trái bằng mép trên và dưới (15.5px), nét icon menu cách mép phải bằng mép trên và dưới (31.5px). Header đầu trang dùng đúng kích thước header thu gọn: hàng
`--header-collapsed-row-height`, lockup cao `48px`, viền dưới `1px` trong suốt (owner chốt 2026-10-10: thu
thấp cho bằng nhau, tiết kiệm màn hình). Qua `100px` chỉ nền trắng, viền xám và màu chữ đổi; lockup cùng cỡ nên
FLIP scale của Shell R2 không chạy. Tablet và desktop giữ hai kích thước của Shell R2.

```gherkin
Given trang ở scrollY 0 trên điện thoại 412×915 hoặc 915×412
When cuộn quá 100px
Then header và logo giữ nguyên chiều cao (412×915 và 915×412: header 80px, logo 48px), chỉ nền và màu đổi
```

## Kiểm tra

| R | Test hoặc command |
| --- | --- |
| R1–R4 | `tests/site/phone-header-scroll.e2e.mjs`: touch 412×915, 915×412 và 1194×834 trang Advertising: không có nút về đầu trang, header hiện đủ sau từng lần cuộn, chạm logo về đầu trang rồi về `/`, cỡ header và logo trên điện thoại trước sau 100px; 1440px chuột theo Shell R3 |

## Chú thích thuật ngữ

- **Header**: thanh trên cùng có logo và nút menu.
- **Cuộn quán tính**: trang còn trôi sau khi thả tay vuốt nhanh.
