# src/site/search

## Overview

Giao diện tìm kiếm trên trang Advertising: thanh tìm kiếm nổi hoặc gắn vào chỗ cố định, tìm bằng chữ hoặc một ảnh, hàng chip phản chiếu từ lưới, và lưu phiên tìm trong tab. Spec sở hữu: [advertising-search](../../../docs/designs/site/advertising-search.md) (glob `src/site/search/**`); thanh tìm kiếm còn theo [search-bar](../../../docs/designs/site/search-bar.md). Lõi xếp hạng và gọi Worker nằm ở [src/search](../../search/README.md).

`index.mjs` được esbuild gói thành `/advertising-products/search.mjs` (`scripts/site/prepare-static-assets.mjs`); `detail.js` import nó khi trình duyệt rảnh, sau khi trang Advertising mount.

## Interface

- `index.mjs`: `mount(container, {signal, softNavigation})`. Thoát sớm nếu thiếu `window.TruongThinhMasonry` hoặc `[data-search-dock]`, hoặc `signal` đã hủy.
- `bar.mjs`: `COPY` (chuỗi vi/en), `icon`, `barMarkup`, `createBar`. Script thiết kế (`scripts/docs/build-design-system.mjs`) cũng dùng lại `COPY` và `barMarkup`.
- `client.mjs`: `createClient(ui)` trả `{submit, cancel, reset, stop, warm, active}`; gọi `POST /api/search` và rơi về điểm từ khóa.
- `dock.mjs`: `mountDock({host, bar, top, cta, input, onChange, signal})`, vị trí `float`, `top`, `cta`.
- `images.mjs`: `MAX_IMAGES`, `hashOf`, `rejectReason`, `prepareImage` (vẽ lại ảnh thành JPEG nhỏ, bỏ EXIF).
- `session.mjs`: `save`, `clear`, `markRestore`, `restored`.
- `search.css`: kiểu của thanh, được nạp dạng text và chèn bởi `index.mjs`.

## Invariants

- Mỗi lần tìm tối đa một ảnh (`images.mjs:MAX_IMAGES`); ảnh gửi đi là JPEG nhỏ, hằng số phải khớp giới hạn của `src/search/worker.mjs` (`MAX_IMAGE_BYTES`, `MAX_SIDE`); ô nhập `maxlength` 300 khớp `MAX_TEXT`.
- Truy vấn chữ tối đa 2 ký tự và không có ảnh chỉ dùng từ khóa, không gọi mạng (`client.mjs:createClient`); câu giống hệt lần trước dùng lại kết quả để tránh rate limit.
- Kết quả vector đến muộn chỉ thay kết quả từ khóa khi người dùng chưa chạm trang; ngược lại đưa qua `grid.offerResults`.
- Chữ nằm trên URL hash `#q=`, ảnh chỉ nằm trong `sessionStorage` (`session.mjs`).
- `dock.mjs:ROW` phải khớp độ cao khe trong `search.css`.
- Giao tiếp với lưới chỉ qua `window.TruongThinhMasonry` (`setResults`, `setPending`, `clearResults`, `offerResults`, `countInScope`); không import `runtime.mjs`.

## Side Effects

- Mạng: `fetch` `POST /api/search`; `import` ngoài gói `/advertising-products/catalog-artifact.mjs` (artifact sinh khi build).
- Storage: `sessionStorage` khóa `tt-search-session`, `tt-search-hash` (do `head-inline.js` ghi), `tt-search-restore`; `history.replaceState` ghi hoặc xóa `#q=`.
- DOM: chèn `<style data-search-style>`, thêm `.search-host` và `.search-drop` vào `<body>`, đặt `body.dataset.searchPlace`.
- Listener, observer và timer (`MutationObserver`, `ResizeObserver`, xoay mẹo, `site:scroll`) đều gỡ khi `signal` hủy; phiên tìm cố ý còn lại cho Back và tải lại.

## Verification

- Run: `pnpm qa:suite search`
- Run: `node --test tests/search/*.test.mjs`
- E2E: `tests/site/advertising-search.e2e.mjs`, `tests/site/advertising-search-slow.e2e.mjs` (cả hai nằm trong suite `search`).

## Chú thích thuật ngữ

- **Dock**: chỗ gắn thanh tìm kiếm: nổi cuối màn hình (`float`), trên đầu trang (`top`) hoặc ở khối CTA cuối lưới (`cta`).
- **Chip**: nút lọc nhỏ theo cụm hoặc sản phẩm, hàng chip được đồng bộ từ lưới.
- **Artifact (catalog)**: module JS sinh lúc build chứa toàn bộ thẻ, nhóm, tag của Advertising; trình duyệt chỉ đọc bản sinh này.
- **Soft navigation**: chuyển trang trong site bằng Barba mà không tải lại toàn bộ trang.
