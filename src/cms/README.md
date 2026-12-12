# Module thuần của CMS

## Overview

Các module thuần (không DOM, không `node:` API) dùng chung cho Worker, bản dựng site và editor: hợp đồng bản ghi, kiểm tra hợp lệ, bố cục trang, tham chiếu media, chuyển đổi giữa file nội dung và snapshot. Spec sở hữu: [cms-data.md](../../docs/designs/cms/cms-data.md); bố cục và nội dung theo [cms-content.md](../../docs/designs/cms/cms-content.md), phần editor theo [cms-editor.md](../../docs/designs/cms/cms-editor.md).

## Interface

- `contract.mjs`: `TYPES`, `SINGLETON_TYPES`, `OPEN_TYPES`, `ID`, `recordName`, `recordSlugs`, `mediaErrors`, `deriveCard`, `shapeErrors`, `fullErrors` (hai mức lỗi mà Worker và bản dựng cùng dùng).
- `rules.mjs`: luật chéo giữa bản ghi (`crossErrors`, `altErrors`, `altDuplicate`, `poolEntry`, `poolLoss`, `mayShare`).
- `layouts.mjs`, `legacy-layouts.mjs`, `page-model.mjs`: `LAYOUTS`, `expandLayout`, `layoutErrors`, `layoutChoices`, `relayout`, `fitCrops`; `LEGACY_LAYOUTS` là chuỗi block cũ đã đóng băng.
- `media-ref.mjs`, `ratios.mjs`, `svg.mjs`: `variantKey`, `mediaRefs`, `materialize`, `VARIANT_RECIPE`; `allowedRatios`, `ratioErrors`, `RATIOS`; `isSafeSvg`, `svgViewBox`, `MAX_SVG_BYTES`.
- `inline-marks.mjs`, `links.mjs`, `errors-vi.mjs`: `parseMarks`, `marksErrors`, `markedInner`; `resolveLink`, `LINK`; `explain` (lời báo lỗi tiếng Việt).
- `projection.mjs`, `collect-snapshot.mjs`: `filesToRecords`, `recordsToSnapshot`, `snapshotToFiles`, `snapshotId`; `collectSnapshot`.
- `draft-session.mjs`, `preview-data.mjs`: `createSession`, `draftKey`, `listDrafts`; `viewData`, `previewContext`, `renderPreview`, `previewPath`.
- `slots.generated.mjs`: `SLOTS`, file sinh tự động.

## Invariants

- Import chỉ là đường dẫn tương đối; `scripts/cms/build-admin.mjs:libModules` từ chối import không tương đối vì mọi `src/cms/*.mjs` được sao vào `admin/lib/` cho trình duyệt.
- `contract.mjs` không import `catalog.mjs` (comment đầu file: manifest thẻ quá lớn cho Worker).
- `slots.generated.mjs` do `scripts/cms/assign-slots.mjs` sinh ra; không sửa tay.
- Một nguồn cho luật kiểm tra: Worker, bản dựng và editor gọi cùng các hàm ở đây, không chép lại.
- Thư mục này đọc từ `scripts/site/` và `src/site/advertising-products/`; chiều ngược lại (site import code CMS) bị `qa:docs` chặn.

## Side Effects

- Không có I/O của riêng nó. `draft-session.mjs` chỉ dùng `call` và `storage` được truyền vào; `collect-snapshot.mjs` chỉ dùng hàm `get` được truyền vào.

## Verification

- Run: `node --test tests/cms/*.test.mjs`

## Chú thích thuật ngữ

- **Snapshot**: bản chụp toàn bộ bản ghi đã đăng từ D1, để dựng lại site tĩnh.
- **Variant**: bản ảnh hoặc video đã cắt và đổi kích cỡ từ file gốc, khóa bằng hash (`variantKey`).
- **Layout**: chuỗi block cố định của bài News hoặc dự án, chọn theo số media.
- **Module thuần**: file chỉ nhận đầu vào và trả đầu ra, không đụng DOM, đĩa hay mạng.
