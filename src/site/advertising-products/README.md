# src/site/advertising-products

## Overview

Danh mục Advertising ở phía build: phân loại cụm và sản phẩm, đăng ký tag ảnh, nạp và kiểm tra pool card từ `src/site/content/advertising-cards.json`, rồi biên dịch thành card, trang, chip và artifact cho trình duyệt. Thư mục còn chứa `index.html`, mẫu trang gốc `/advertising-products/`.

Trình duyệt không nạp các file `.mjs` ở đây: `scripts/site/prepare-static-assets.mjs` sinh `catalog-artifact.mjs` vào `.site-output`, và runtime masonry import bản sinh đó.

Spec sở hữu (theo glob `source:`):

- [advertising-masonry](../../../docs/designs/site/advertising-masonry.md): `index.html`, `catalog.mjs`, `media-contract.mjs`, `media-manifest.mjs`, `photo-tags.mjs`.
- [advertising-taxonomy](../../../docs/designs/site/advertising-taxonomy.md): `taxonomy.mjs`.

## Interface

- `taxonomy.mjs`: `ADVERTISING_PRODUCT_THRESHOLD`, `ADVERTISING_CLUSTERS`, `ADVERTISING_PRODUCTS`, `ADVERTISING_RETIRED_PRODUCTS`. Dữ liệu đóng băng; thứ tự mảng là thứ tự rail.
- `photo-tags.mjs`: `ADVERTISING_TAG_REGISTRY` (nhóm tag `variant`, `use`, `service`, `framing`).
- `media-manifest.mjs`: `ADVERTISING_MEDIA_MANIFEST`, `MERGED_CARD_REDIRECTS`, nạp từ `advertising-cards.json` và `advertising-merged.json`.
- `media-contract.mjs`: `ADVERTISING_MEDIA_CATEGORY_COUNTS`, `validateAdvertisingCardMedia`, `validateAdvertisingMediaPool`.
- `catalog.mjs`: `ADVERTISING_DATASET_VERSION`, `ADVERTISING_LEGACY_CATEGORIES`, `ADVERTISING_CATEGORIES`, `ADVERTISING_CARDS`, `ADVERTISING_ROOT_PAGE`, `ADVERTISING_PAGES`, `ADVERTISING_PRODUCT_REDIRECTS`, `ADVERTISING_PRODUCT_CHIPS`, `buildAdvertisingArtifact`.

## Invariants

- `catalog.mjs` gọi `validateAdvertisingMediaPool` ngay khi import và ném lỗi nếu pool sai; mọi export và artifact đều được `deepFreeze`.
- `validateAdvertisingMediaPool` gom lỗi thành một `Error`; id, `media.src`, `sourceId` là duy nhất; `sourceOrder` bằng chỉ số trong từng category; mọi item của card cùng tỉ lệ khung; mỗi cụm đủ các lớp tỉ lệ (`missingRatioClasses`).
- Media trên R2 (`https://<host>/v/<32 hex>/...`) không cần `sourceId`, `source`, `sha256`, `provenance`; media khác bắt buộc có đủ.
- Trang sản phẩm chỉ có khi số media đạt `ADVERTISING_PRODUCT_THRESHOLD` và cụm có hơn một sản phẩm; sản phẩm đã nghỉ hoặc đơn lẻ đi vào `ADVERTISING_PRODUCT_REDIRECTS`.
- Trường card cũ `presentationCanvas`, `fitMode`, `mediaCandidates` bị từ chối (`catalog.mjs:selectCardMedia`).
- `media-manifest.mjs` chỉ dùng khi build; id gộp trong `advertising-merged.json` là lịch sử đóng băng.

## Side Effects

- `media-manifest.mjs`: đọc file đồng bộ lúc import (`readFileSync`), đọc `CMS_MEDIA_ORIGIN` từ môi trường, và ném lỗi nếu ảnh R2 không khớp manifest biến thể (`variantImageErrors`).
- `catalog.mjs`, `media-contract.mjs`, `taxonomy.mjs`, `photo-tags.mjs` không chạm DOM, storage hay mạng.
- `taxonomy.mjs` và `media-contract.mjs` còn được CMS (`src/cms`, `src/worker`) và script build import làm hợp đồng dữ liệu; đổi chúng ảnh hưởng cả hai phía. `media-contract.mjs` import `../../cms/rules.mjs`.

## Verification

- Run: `node --test tests/site/advertising-products-media.test.mjs tests/site/advertising-products-layout.test.mjs tests/site/advertising-cards-file.test.mjs tests/site/advertising-products-static.test.mjs`
- Run: `pnpm qa:content` (kiểm hợp đồng nội dung)
- Run: `pnpm qa:suite adv-grid`
- Run: `pnpm qa:suite fast` (chạy toàn bộ `tests/site/*.test.mjs`)

## Chú thích thuật ngữ

- **Cụm (cluster)**: nhóm lớn của sản phẩm quảng cáo, hiện thành bộ lọc ở rail (ví dụ biển hiệu, màn hình LED).
- **Pool**: toàn bộ card ảnh và video của Advertising nạp từ `advertising-cards.json`.
- **Artifact**: module JS sinh khi build gom card, cụm, sản phẩm, tag để trình duyệt nạp một lần.
- **Provenance**: ghi chú nguồn gốc của một ảnh không nằm trên R2.
