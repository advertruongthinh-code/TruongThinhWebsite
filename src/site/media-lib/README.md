# src/site/media-lib

## Overview

Bốn module nhỏ trên trình duyệt phục vụ tải và hiển thị media của lưới masonry: chọn định dạng và kích thước ảnh, hàng đợi tải có giới hạn, gắn nguồn video thích ứng mạng, và bảng màu giữ chỗ. Trong `src/site`, chỉ `masonry/runtime.mjs` và `masonry/detail-viewer.mjs` import chúng; bốn file không import lẫn nhau.

Spec sở hữu (theo glob `source:`):

- [media-delivery](../../../docs/designs/site/media-delivery.md): `responsive-image.mjs`.
- [media-card](../../../docs/designs/site/media-card.md): `media-queue.mjs`.
- [video-delivery](../../../docs/designs/site/video-delivery.md): `video-source.mjs`.
- [progressive-loading](../../../docs/designs/site/progressive-loading.md): `colors.mjs`.

## Interface

- `responsive-image.mjs`: `mediaColorKey(src)`, `imageFormatReady()`, `responsiveSource(src, width, needed)`, `responsiveSrcset(src, width)`. Chọn JPEG XL trên PC (thử giải mã một ảnh `data:` rồi rơi về WebP), WebP trên điện thoại.
- `media-queue.mjs`: `MEDIA_QUEUE_LIMIT`, `MEDIA_QUEUE_STALL_MS`, `createMediaQueue({limit, load, stallMs})` trả `{load, loaded, running}`, và singleton `mediaQueue`.
- `video-source.mjs`: `loadHls()`, `setVideoSource(video, item, {file, capWidth})`, `releaseVideoSource(video)`.
- `colors.mjs`: `MEDIA_COLORS`, bảng màu theo `mediaColorKey`. File sinh bởi `scripts/site/build-image-variants.mjs`, không sửa tay.

## Invariants

- `responsiveSource` trả nguyên `src` nếu không phải URL ảnh nội dung; kích thước chọn luôn nhỏ hơn `width` gốc, trên điện thoại không bao giờ trả bản gốc rộng hơn 960.
- `media-queue.mjs`: một lượt tải đã bắt đầu không bị hủy; khi quá `MEDIA_QUEUE_STALL_MS` nó nhả chỗ nhưng vẫn chạy tiếp. Media đang xem có chỗ riêng và được ưu tiên; tải lỗi ném `Error("media failed: <url>")` và được phép yêu cầu lại.
- `video-source.mjs`: card (có `capWidth` hữu hạn) bị chặn ở bậc phù hợp, trang chi tiết bắt đầu ở `hls.firstLevel`; lỗi nghiêm trọng của hls.js thì rơi về `file`. Nếu thư viện đã tải thì gắn đồng bộ để `play()` của người gọi không bị hủy.
- `colors.mjs` do build ghi; bản trong `.site-output` do `prepare-static-assets.mjs` ghi riêng, không lấy từ nguồn commit.

## Side Effects

- `media-queue.mjs`: tạo `Image` và `decode()` để tải; `setTimeout` cho từng lượt tải; đọc `matchMedia("(hover: none) and (pointer: coarse)")` lúc import.
- `responsive-image.mjs`: đọc cùng `matchMedia` lúc import; thử giải mã một ảnh `data:` (không tốn mạng).
- `video-source.mjs`: chèn `<script async src="/assets/vendor/hls.light-1.7.4.min.js">` vào `document.head`; đặt `data-video-source` trên `<video>`; tải playlist `item.hlsSrc`; thêm listener `playing`, `seeked` (gỡ khi `releaseVideoSource`).

## Verification

- Run: `node --test tests/site/media-queue.test.mjs tests/site/media-colors.test.mjs tests/site/r2-images.test.mjs tests/site/r2-video.test.mjs`
- Run: `pnpm qa:suite media`, `pnpm qa:suite media-card`, `pnpm qa:suite media-card-2`
- Run: `pnpm qa:suite adv-load` (đường tải ảnh trong lưới)

## Chú thích thuật ngữ

- **JPEG XL (JXL)**: định dạng ảnh dùng cho bản lớn trên PC, hỗ trợ tải progressive.
- **HLS**: phát video theo nhiều bậc chất lượng, `hls.js` chọn bậc theo băng thông.
- **Rung / bậc (ladder)**: một mức chất lượng của video thích ứng mạng.
- **R2**: kho lưu trữ đối tượng của Cloudflare chứa ảnh và video công khai.
