# src/site/masonry

## Overview

Bộ máy masonry chạy trên trình duyệt: xếp card theo cột (kernel thuần cộng Worker), dựng lưới ảo, trang chi tiết có related, skeleton Flow, viewer ảnh, kính glass và các hiệu ứng đi kèm. Cùng một bộ máy phục vụ lưới Advertising, related dưới trang chi tiết và lưới Công trình; mọi thay đổi lưới Advertising áp dụng luôn cho related. Phần dữ liệu card nằm ở [advertising-products](../advertising-products/README.md); ảnh, video ở [media-lib](../media-lib/README.md).

Cổng vào duy nhất cho trang là `runtime.mjs:mountMasonry`, được `src/site/detail.js` import động và điều khiển; `window.TruongThinhMasonry` là API cho các module khác (tìm kiếm, `motion.js`).

## Interface

Module theo vai trò và spec sở hữu (theo glob `source:`):

| Vai trò | Module | Spec |
| --- | --- | --- |
| Runtime (lưới ảo, chi tiết, history, API `window.TruongThinhMasonry`) | `runtime.mjs` | [advertising-masonry](../../../docs/designs/site/advertising-masonry.md), [masonry-live-layout](../../../docs/designs/site/masonry-live-layout.md) |
| Kernel xếp (thuần, không DOM) | `layout.mjs`, `pack.mjs`, `replay.mjs`, `random-order.mjs` | [advertising-masonry](../../../docs/designs/site/advertising-masonry.md), [masonry-live-layout](../../../docs/designs/site/masonry-live-layout.md) |
| Worker xếp | `layout-worker.mjs` (dùng `layout.mjs`, `pack.mjs`) | [masonry-live-layout](../../../docs/designs/site/masonry-live-layout.md) |
| Host của một lưới, ngân sách mount | `host.mjs`, `mount-budget.mjs` | [masonry](../../../docs/designs/site/masonry.md) |
| Skeleton Flow (WebGL) | `skeleton-flow.mjs`, `skeleton-flow-worker.mjs` | [advertising-skeleton](../../../docs/designs/site/advertising-skeleton.md) |
| Kính glass và grain | `glass-surface.mjs`, `grain.mjs`, `grain-worker.mjs` | [glass-surface](../../../docs/designs/site/glass-surface.md) |
| CTA và đường vòng của card | `cta-batch.mjs`, `detour-path.mjs` | [advertising-cta-center-parallax](../../../docs/designs/site/advertising-cta-center-parallax.md) |
| Khung chi tiết: kích thước, mô tả, breadcrumb dùng chung; script nhúng cho lần vẽ đầu của trang card | `detail-frame.mjs`, `description.mjs`, `first-paint.mjs` | [site-shell R7](../../../docs/designs/site/site-shell.md) |
| Chi tiết: nút hỏi giá, slideshow gợi ý, xoay đẩy ngang | `ask-price.mjs`, `suggestion-slideshow.mjs`, `push-rotator.mjs` | [advertising-detail](../../../docs/designs/site/advertising-detail.md) |
| Viewer ảnh/video (zoom, kéo, vuốt đóng) | `detail-viewer.mjs` | [advertising-viewer-touch-zoom](../../../docs/designs/site/advertising-viewer-touch-zoom.md) |
| Dải media liên tục của card | `strip.mjs` | [media-card](../../../docs/designs/site/media-card.md) |
| Khung mô tả cuộn (mờ mép, thanh cuộn), dùng chung với timeline About | `scroll-box.mjs` | [advertising-detail](../../../docs/designs/site/advertising-detail.md) |
| Hằng số chuyển động (khớp token CSS) | `motion-tokens.mjs` | [design-system](../../../docs/designs/shared/design-system.md) |

Export chính:

- `runtime.mjs`: `mountMasonry(container, opts)` trả hàm cleanup, `unmountMasonry`, `preloadMasonry`, `selectRelated`, `selectSuggestions`, `parseBrowseLocation`, `serializeBrowseLocation`, `createBrowseHistoryController`, `writeVisitSeedHandoff`, `consumeVisitSeedHandoff`; gán `window.TruongThinhMasonry` (gồm `mount`, `unmount`, `setResults`, `clearResults`, `offerResults`, `countInScope`, `idsInScope`, `navigateQuery`, `handlePopState`).
- `layout.mjs`: `MASONRY_LAYOUT_VERSION`, `compileMasonryLayout`, `validateMasonryCards`, `scheduleRank`, `getVirtualWindow`, `computeDetailGeometry`, `gridFrame` (bề rộng card của mọi lưới), `layoutMedia` (media bìa).
- `detail-frame.mjs`: `detailFrameOptions`, `createInfoMeasure`, `measuredDetailGeometry`, `applyDetailGeometry`, `detailBreadcrumb`; `description.mjs`: `descriptionRows`, `looksOf` (không DOM, bản dựng trang cũng dùng), `renderDescription`; `first-paint.mjs` không export, `scripts/site/advertising-template.mjs` nhúng nó vào HTML.
- `host.mjs`: `createMasonryHost`, `pickMounts`, `plainLeftClick`, `env`; `push-rotator.mjs`: `mountPushRotator`, `pushSlide`, `PUSH_TIMING`; `detail-viewer.mjs`: `createDetailViewer`; `glass-surface.mjs`: `createGlassSurface`; `cta-batch.mjs`: `createCtaBatch`.

## Invariants

- Module thuần (không DOM): `layout.mjs`, `pack.mjs`, `replay.mjs`, `detour-path.mjs`, `grain.mjs`, `motion-tokens.mjs`; `replay.mjs` không được import `pack.mjs`.
- Xếp là xác định: cùng dữ liệu, bề rộng, filter và seed cho cùng lưới (`layout.mjs:MASONRY_LAYOUT_VERSION` nằm trong hash tọa độ; đổi thuật toán phải tăng version, và artifact phải khớp ở `mountMasonry`).
- Fail-open: Worker xếp hoặc clone lỗi thì chạy lại trên main thread (`pack.mjs:packCandidate`, `replay.mjs:stackLayout`); lỗi Worker grain thì vẽ grain trên main thread.
- `push-rotator.mjs` chỉ import `motion-tokens.mjs` để trang chủ (`src/site/home-news.mjs`) không phải nạp runtime masonry.
- `mountMasonry` trả cleanup idempotent; một `AbortController` sở hữu mọi listener, cleanup hủy Worker, observer, timer và nhả nguồn video.
- `motion-tokens.mjs` luôn bằng token CSS ở `:root` của `src/site/style.css` (có test giữ).

## Side Effects

- Worker: `layout-worker.mjs` (tạo bởi `runtime.mjs` và `src/site/detail.js`), `skeleton-flow-worker.mjs` (tạo bởi `skeleton-flow.mjs`), `grain-worker.mjs` (tạo bởi `glass-surface.mjs`).
- `sessionStorage` khóa `tt-advertising-visit-seed-handoff-v1` (`runtime.mjs`); trạng thái duyệt trong `history.state.advertisingBrowse` qua `history.pushState`/`replaceState` hoặc Barba.
- Import động artifact sinh `/advertising-products/catalog-artifact.mjs` và `catalog-detail.mjs`; media đi qua `media-lib` (`mediaQueue`), không `fetch` trực tiếp.
- Sự kiện: phát `site:layout`, `masonry:search-left`, `masonry-media-change`, `masonry-media-ended`; nghe `site:scroll`, `site:menu-closed`, `pagehide`, `pageshow`.
- `detail-viewer.mjs` chuyển dialog sang `document.body` và đẩy một mục history khi mở.
- Ghi data attribute `data-masonry-*`, `data-detail-*` và biến CSS `--masonry-*`, `--detail-*` lên card, lưới và khung chi tiết; tên cụ thể đọc trong `runtime.mjs`.

## Verification

- Run: `pnpm qa:suite adv-grid`, `adv-load`, `adv-detail`, `adv-related`, `adv-viewer`, `masonry-hosts` (xem `tests/ci-suites.json`).
- Run: `node --test tests/site/masonry-pack.test.mjs tests/site/masonry-replay.test.mjs tests/site/masonry-layout-fuzz.test.mjs tests/site/masonry-host.test.mjs`
- Run: `node --test tests/site/advertising-mount-budget.test.mjs tests/site/advertising-detour-path.test.mjs tests/site/advertising-skeleton-logic.test.mjs tests/site/soft/glass-surface.test.mjs tests/site/push-rotator.test.mjs tests/site/motion-tokens.test.mjs`
