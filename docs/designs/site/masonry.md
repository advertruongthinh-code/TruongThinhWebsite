---
title: Masonry dùng chung
status: live
source:
  - src/site/masonry/host.mjs
  - src/site/masonry/mount-budget.mjs
tests:
  - tests/site/masonry-host.test.mjs
  - tests/site/advertising-mount-budget.test.mjs
  - tests/site/masonry-hosts.e2e.mjs
  - tests/site/advertising-fast-fling.e2e.mjs
  - tests/site/advertising-detached-cards.e2e.mjs
updated: 2027-01-02
---

# Masonry dùng chung

## Mục đích

Một bộ máy masonry cho mọi nơi có lưới card: lưới chính trang Sản phẩm quảng cáo, related ở trang card, lưới trang Công
trình. Spec này ghi phần chung và chỉ tới luật chi tiết; spec từng trang ([masonry Advertising](advertising-masonry.md),
[detail](advertising-detail.md), [Công trình](projects.md)) chỉ ghi phần khác. Luật mới áp cho mọi masonry thì ghi ở đây
hoặc ở spec chi tiết được trỏ tới, không chép sang từng trang.

## Hành vi

### R1. Ba nơi, một runtime

Ba lưới chạy chung `mountMasonry` (`masonry/runtime.mjs`). Trang Công trình mount với `viewer: false` (không
detail, related, gợi ý, chip sản phẩm, không khung detail ẩn trong HTML). Phần lưới của trang Công
trình (grid, thẻ tĩnh noscript, batch skeleton, CTA đuôi) lấy nguyên từ HTML trang quảng cáo, chỉ đổi nhãn, thẻ tĩnh, chữ
CTA ([projects R2](projects.md#r2-trang-toàn-bộ-công-trình)): thêm attribute ở trang quảng cáo thì trang Công trình có theo. Ngoại lệ
duy nhất: khe thanh tìm kiếm `[data-search-dock]` bị bỏ lúc build, vì tìm kiếm chỉ chạy ở trang quảng cáo
([masonry-live-layout R6](masonry-live-layout.md#r6-chế-độ-tìm-kiếm)).

### R2. Item masonry

Mọi thứ nằm trong lưới là một item: `[data-masonry-item]` (id card; card gợi ý là `suggestion`) và `[data-masonry-kind]`
(`photo`, `video`, `multi`, `suggestion`) ([detail, bảng hook](advertising-detail.md#giao-diện-và-dữ-liệu)). Mã cần "mọi
card masonry" chọn theo hai attribute này, không liệt kê từng loại card: chặn 4K (`head-inline.js`,
[progressive-loading R10](progressive-loading.md#r10-lên-bản-gốc-sau-khi-hiện)).

### R3. Một bộ xếp

Card thật, item ghim (primary và card gợi ý ở detail) và khung batch skeleton đều theo
cùng luật span một hoặc hai cột ([masonry R5](advertising-masonry.md#r5-hình-học-masonry),
[R6](advertising-masonry.md#r6-đặt-card-và-chuyển-vị-trí)). Lưới chính đặt card theo bố cục máy người xem tự xếp (`pack.mjs`, `replay.mjs`, [xếp trực tiếp](masonry-live-layout.md)), card hai
cột khép mép bằng cách cắt tối đa `5%` media; related xếp bằng solver của `masonry/layout.mjs`, mọi card một cột. Không lỗ giữa
lưới ở cả ba nơi. Related đặt primary và gợi ý là item ghim
([detail R7](advertising-detail.md#r7-related)); skeleton đổi band và số khung bằng attribute trên batch
([skeleton R1](advertising-skeleton.md#r1-batch-nối-tiếp-masonry)).

### R4. Sân masonry

Mỗi lưới là một instance của `createMasonryHost(root, { create, attach, detach, waitColors, masonry })` (`masonry/host.mjs`):
card đang dựng, tọa độ, media đang hiện của card nhiều media, card tạm, ngân sách dựng, hàng chờ LRU theo RAM máy
(`masonry/mount-budget.mjs`); motion là Web Animations trên tọa độ đã tính
([xếp trực tiếp R7](masonry-live-layout.md#r7-trượt-tới-tọa-độ-đã-tính)). Một lượt dựng là `mount(placements, { allowed, render })`, gỡ là
`release(keep, { queue })` (không gỡ card đang giữ focus), dựng lẻ là `ensure`; motion layout `layoutMotion(instant)`,
hủy `stopMotion()`. Hành vi giống nhau ở mọi lưới viết một lần trong sân, lưới chỉ truyền callback: kết thúc motion
`scheduleSettle(onDone)` (chờ hết slide còn chạy, không cắt giữa chừng), cửa sổ cuộn `scrollWindow` (nới theo bước cuộn), xếp lại thứ
tự DOM `restoreOrder` (`moveBefore`, card đang reveal không chạy lại hiệu ứng; card đang giữ focus nhả focus rồi lấy lại, trang không tự cuộn tới nó), tọa độ đang thấy `visualCoordinates`, đặt card
`place`, `placeRendered`, Tab theo thứ tự layout `bindTab` (đưa DOM về thứ tự layout trước khi trình duyệt chuyển focus; card kế
chưa dựng hoặc đang ẩn trong motion thì hiện rồi focus), dọn `clear()`, `destroy()`. Thứ tự chọn card dựng (`pickMounts`): card bắt buộc, rồi card trong hàng chờ, rồi gần giữa màn hình,
tối đa theo ngân sách frame; vuốt rất nhanh chỉ dựng card bắt buộc. Vùng dựng, vùng trễ và bàn phím theo
[masonry R7](advertising-masonry.md#r7-ảo-hóa-và-bàn-phím).

```gherkin
Given lưới chính và related ở detail cùng đang có card
When vuốt nhanh ở mỗi lưới
Then cả hai dựng card theo cùng ngân sách và hàng chờ LRU của sân mình, card chưa tới lượt có card tạm
```

### R5. Một hàm reveal

Card và primary PC lộ ảnh qua kính mờ trên canvas Flow (`reveal()` của lớp Flow chung,
[loading glass R2, R4](loading-glass-and-page-entry.md#r4-mở-ảnh-tại-chỗ)); khi không làm được thì cùng một hàm crossfade
`playReveal({ from, to })`. Không Kính ([Kính R6](glass-surface.md#r6-không-hiện-hay-tan)). Reveal bị hủy giữa chừng không báo lỗi. Thời lượng và đường cong trong script đọc từ `masonry/motion-tokens.mjs`, bằng token CSS ([Token motion](../../../design-system/motion.md#token-motion)).

### R6. Batch CTA tự chứa

Khung batch, cụm CTA và Kính cung là một bộ (`createCtaBatch`, `masonry/cta-batch.mjs`) đi giữa lưới chính và cuối related; truy
vấn, observer cung và motion vào view tính từ gốc batch nên gắn vào lưới nào cũng chạy cùng luật
([CTA R9](advertising-cta-center-parallax.md#r9-cta-cuối-related-ở-detail)).

### R7. Ma trận test chung

Hành vi chung kiểm một lần cho cả ba nơi: `masonry-hosts.e2e.mjs` chạy Advertising, Công trình, related
(`MASONRY_HOSTS` chọn nơi): vuốt nhanh, vùng giữ card, không lên 4K, CTA chưa hiện trước khi
vào view, F5. Cùng file chạy ca motion cho lưới chính và related (`MASONRY_PARITY=only` chỉ chạy phần này): slide không bị cắt
giữa chừng, xếp lại DOM không chạy lại animation của card, Tab khi đang motion đi đúng thứ tự layout và không rời lưới.

## Giao diện và dữ liệu

| Loại | Tên | Vai trò |
| --- | --- | --- |
| DOM hook | `[data-masonry-item]`, `[data-masonry-kind]` | Item masonry ở mọi lưới (R2) |
| Hàm public | `createMasonryHost`, `pickMounts`, `plainLeftClick`, `SLIDE_ID`, `SIZE_ID` (`masonry/host.mjs`) | Sân masonry (R4) |
| Hàm public | `createMountBudget`, `createGhostLayer`, `createDetachedCards`, `detachedCapacity`, `colorsPhase`, `setColorWait`, `clearColorWait` (`masonry/mount-budget.mjs`) | Ngân sách dựng, card tạm, hàng chờ LRU, lớp màu chờ ảnh (card tạm cả PC và điện thoại, card chờ trên điện thoại) (R4) |
| Runtime | `playReveal` (`masonry/runtime.mjs`, nội bộ) | Reveal chung (R5) |

## UI

Motion card theo [design-system/motion.md](../../../design-system/motion.md#vị-trí-card-masonry).

## Kiểm tra

| R | Test hoặc command |
| --- | --- |
| R1 | `masonry-hosts.e2e.mjs` (`MASONRY_HOSTS=projects`); `block-pages.test.mjs` |
| R2 | `masonry-hosts.e2e.mjs` (không lên 4K) |
| R3 | `advertising-products-layout.test.mjs`; `advertising-skeleton-logic.test.mjs` |
| R4 | `masonry-host.test.mjs`; `shell-stability.e2e.mjs` (xếp lại thứ tự DOM không cuộn trang tới card giữ focus); `advertising-mount-budget.test.mjs`; `advertising-fast-fling.e2e.mjs` (soft: số card mount mỗi frame, tỷ lệ ghost, màu ghost, crossfade 0.6s); `advertising-detached-cards.e2e.mjs` |
| R5 | `image-loading-frame.e2e.mjs`; `advertising-related-cta.e2e.mjs`; `masonry-hosts.e2e.mjs` |
| R6 | `advertising-continuation.e2e.mjs`; `advertising-related-cta.e2e.mjs` |
| R7 | `masonry-hosts.e2e.mjs` |

## Gate còn mở

Không có.
