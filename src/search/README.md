# src/search

## Overview

Lõi tìm kiếm theo nghĩa cho sản phẩm Advertising, dùng chung giữa ba nơi chạy: Worker `/api/search`, trình duyệt (qua `src/site/search`) và bước build/calibrate trong `scripts/search/`. Spec sở hữu: [advertising-search](../../docs/designs/site/advertising-search.md) (glob `src/search/**`). Giao diện trên trang nằm ở [src/site/search](../site/search/README.md).

| Chạy ở | Module |
| --- | --- |
| Worker (entry `wrangler.static.toml`: `main = "src/search/worker.mjs"`) | `worker.mjs`, `query.mjs`, `embed-input.mjs`, `index-format.mjs`, `jpeg.mjs`, `score.mjs` |
| Worker của CMS (`media-search`) | `query.mjs`, `media-index.mjs`, `score.mjs` |
| Trình duyệt (esbuild gói vào `.site-output/advertising-products/search.mjs`) | `keywords.mjs`, `rank.mjs` |
| CMS trong trình duyệt (`src/admin/media/search.ts`) | `keywords.mjs` |
| Build (Node) | `embed-input.mjs`, `index-format.mjs` (qua `scripts/search/build-index.mjs`), `media-index.mjs` (qua `scripts/cms/index-media.mjs`); `scripts/search/calibrate.mjs` dùng thêm `keywords.mjs`, `rank.mjs`, `score.mjs` |

## Interface

- `worker.mjs`: `default { fetch(request, env) }`; chỉ `POST /api/search` trả `{status: "ok", inputs: [{kind, scores}]}`, đường dẫn khác 404, method khác 405.
- `query.mjs`: `readQuery(request)` (`{ text, images }` hoặc `{ status, code }`), `embedQuery(env, query)`: đọc, kiểm và đổi câu tìm thành vector, chung cho hai Worker.
- `embed-input.mjs`: `MODEL`, `DIMS`, `TEXT_BATCH`, `IMAGE_BATCH`, `cardMedia`, `documentText`, `queryText`, `mediaInput`, `modelRequest`, `readVectors`, `embedRest`. Định dạng gọi embedding có đúng một nơi.
- `index-format.mjs`: `unit`, `quantize`, `encodeIndex`, `unavailableMeta`, `decodeIndex` (meta JSON cộng `.bin` int8, `DIMS` byte mỗi hàng).
- `media-index.mjs`: `MEDIA_INDEX`, `mediaItem`, `encodeMedia`, `decodeMedia`, `nearMedia` (chọn ảnh nổi hẳn cho một câu hỏi): chỉ mục ảnh của thư viện CMS trong một file ([cms-editor-media R9](../../docs/designs/cms/cms-editor-media.md#r9-tìm-media-theo-nghĩa)).
- `score.mjs`: `normalize`, `cosine`, `scoreInput`. `jpeg.mjs`: `jpegSize`.
- `keywords.mjs`: `plain`, `canonical`, `decodeTelex`, `decodeVni`, `cardTerms`, `warmIndex`, `withoutPlace`, `keywordScores`, `modelQuery` (hai hàm sau tự bỏ tên địa phương).
- `rank.mjs`: `rankSearch`, `nearMatches` (mẫu gần giống, khi `rankSearch` không trả card nào), `suggestProducts`, `keywordOnly`.
- Cấu hình: `score-config.json` (dùng ở cả ba nơi chạy), `groups.json`, `stopwords.json`, `synonyms.json`, `places.json` (đọc qua `keywords.mjs`).

## Invariants

- Index build và truy vấn Worker dùng chung `MODEL`, `DIMS`, `queryText`, `documentText` từ `embed-input.mjs:*`; đổi một bên là phải build lại index.
- `embed-input.mjs:modelRequest` ném lỗi khi trộn text và ảnh trong một request; `readVectors` ném lỗi khi sai số lượng hoặc sai chiều vector.
- `index-format.mjs:decodeIndex`: hàng `i` chiếm byte `[i*DIMS, (i+1)*DIMS)` của `.bin`.
- `keywords.mjs` và `rank.mjs` là hàm thuần, không DOM, không fetch; `rank.mjs` không import cấu hình, nhận `config` qua tham số.
- `query.mjs` giới hạn đầu vào (`MAX_BODY`, `MAX_IMAGES = 1`, `MAX_IMAGE_BYTES`, `MAX_SIDE`, `MAX_TEXT`) và phải khớp `src/site/search/images.mjs` và `bar.mjs`; ảnh không bao giờ được cache, chỉ cache vector của text.
- Phản hồi của Worker luôn `Cache-Control: no-store`; lỗi dùng mã `too_large`, `bad_request`, `rate_limited`, `unavailable`, `model_error`.

## Side Effects

- `query.mjs`: gọi Workers AI (`env.AI.run`), giữ vector text trong isolate (TTL ngắn).
- `worker.mjs`: đọc index qua `env.ASSETS` (`/search/advertising-index.json`, rồi `.bin` khi `status === "ok"`), rate limit theo `env.SEARCH_IMAGE_LIMIT`, `env.SEARCH_TEXT_LIMIT`; giữ index trong isolate.
- `embed-input.mjs:embedRest`: gọi REST Workers AI, chỉ ở bước build.
- `keywords.mjs`: cache module-level (`WeakMap` theo artifact); không storage, không mạng.

## Verification

- Run: `node --test tests/search/*.test.mjs`
- Run: `pnpm qa:suite search`
- Run: `pnpm qa:suite fast` (gồm `tests/search/*.test.mjs`)
