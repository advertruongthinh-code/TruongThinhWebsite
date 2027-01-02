# Module thuần của CMS

## Overview

Các module thuần (không DOM, không `node:` API) dùng chung cho Worker, bản dựng site và editor: hợp đồng bản ghi, kiểm tra hợp lệ, bố cục trang, tham chiếu media, chuyển đổi giữa file nội dung và snapshot. Spec sở hữu: [cms-data.md](../../docs/designs/cms/cms-data.md); bố cục và nội dung theo [cms-content.md](../../docs/designs/cms/cms-content.md), phần editor theo [cms-editor.md](../../docs/designs/cms/cms-editor.md).

## Interface

- `contract.ts`: `TYPES`, `SINGLETON_TYPES`, `OPEN_TYPES`, `ID`, `recordName`, `recordSlugs`, `mediaErrors`, `deriveCard`, `shapeErrors`, `fullErrors` (hai mức lỗi mà Worker và bản dựng cùng dùng).
- `taxonomy.ts`: cụm và sản phẩm quảng cáo sửa trong CMS: `changed(taxonomy, change, pool)` áp một ý định hoặc ném `TaxonomyError`, `pooled`, `cardsLeft`, `linksOf`, `lengthOf`, `repoTaxonomy`; kiểu `Taxonomy`, `TaxonomyChange`.
- `rules.ts`: luật chéo giữa bản ghi (`crossErrors`, `altErrors`, `altDuplicate`, `poolEntry`, `poolOf`, `poolLoss`, `mayShare`, `mayBoth`, `homeNewsErrors`: News trang chủ từ 3 tới 9 bài).
- `layouts.ts`, `legacy-layouts.ts`, `page-model.ts`: `LAYOUTS`, `expandLayout`, `layoutErrors`, `layoutChoices`, `relayout`, `fitCrops`, `cropTo`; `LEGACY_LAYOUTS` là chuỗi block cũ đã đóng băng.
- `card-model.ts`: `setCardMedia`, `addCardMedia`, `swapCardMedia`, `setCardFrame`, `setCardCrop`, `setCardProducts`, `frameOf`, `videoFrame`, `centredCrop` (sửa card quảng cáo), `projectFrame`, `addProjectMedia`, `setProjectFrame`, `setProjectCrop` (sửa card công trình).
- `site-model.ts`: `setPair`, `setPhone`, `namesItself` (sửa Menu và Liên hệ), `motionOf`, `setMotion` (điểm giữ và chuyển động của ảnh hero), `CHANNEL_NAMES`, `CTA_NAMES`, `slotName` (tên kênh, nút và slot trong CMS).
- `crop.ts`: `viewOf`, `cropOf`, `movedBy`, `zoomedAt`, `withRatio`, `wholeView`, `zoomOf` (vùng cắt đang kéo; luôn đúng tỷ lệ, là số nguyên và nằm trong ảnh); `page-model.ts:photoAt`, `listedAt` tìm một ảnh hoặc video của trang, `setPhoto`, `swapPhoto` ghi vào nháp.
- `texts.ts:textsOf(type, data)`: các chữ sửa được tại chỗ, kèm tên (`data-text`), đường dẫn, kiểu và có nhiều dòng hay không, kể cả tên mục của menu; `evenSides`: hai ngôn ngữ chưa cùng dấu thì bản xem trước dùng chữ của ngôn ngữ đang xem, cả dấu.
- `place.ts:Place`, `placeOf(type, field)`: một chỗ của bản ghi, trên trang và trong Thuộc tính.
- `changed-places.ts`: `changedPlaces(type, before, after)` (các chỗ trên trang khác nhau giữa hai bản của một bản ghi), `nameOfPlace(type, id, data, place)`.
- `replace-media.ts`: `whereUsed(draft, id)` (các chỗ trong bản ghi đổi được media), `takesMedia(draft, place, media)`, `putMedia(draft, places, media)`.
- `nouns.ts`: `nounOf`, `NounOf` (gọi một bản ghi theo loại trong câu báo), `isNamed`.
- `place-names.ts`: `placeName(type, id, data, place)` (tên của một chỗ đặt media, như Thuộc tính gọi), `sectionName`, `sectionOf`, `BLOCK_NAMES`.
- `media-ref.ts`, `ratios.ts`, `svg.ts`: `variantKey`, `mediaPlaces` (mỗi chỗ đặt media kèm `Place`), `mediaRefs`, `mediaIds` (cả ảnh bìa của video), `materialize`, `VARIANT_RECIPE`; `allowedRatios`, `isFrameOf`, `keptPart`, `COVER_FRAMES`, `ratioErrors`, `RATIOS`; `isSafeSvg`, `svgViewBox`, `MAX_SVG_BYTES`.
- `mark-tools.ts`: việc của các nút chữ trên chuỗi có dấu: `toggleLook`, `toggleList`, `toggleIndent`, `setLink`, `toggleTied`; `looksOf`, `listAt`, `linkOf`: nút nào đang bật.
- `inline-marks.ts`, `links.ts`, `errors-vi.ts`: `parseMarks`, `marksErrors`, `markedInner`; `resolveLink`, `LINK`; `explain` (lời báo lỗi tiếng Việt), `breakNotes` (lời khuyên về chỗ xuống dòng), `blockInput` (ô chữ của lỗi trong một khối).
- `projection.ts`, `collect-snapshot.ts`: `filesToRecords`, `recordsToSnapshot`, `snapshotToFiles`, `snapshotId`; `collectSnapshot`.
- `viewport-profiles.ts`: `PROFILES` (danh sách cỡ màn hình gốc của canvas xem thử), `profilesProblem` (kiểm danh sách owner lưu), `GROUP_NAMES`, `MAX_VIEWPORTS`, `MAX_PROFILES`, `SIDE`.
- `draft-session.ts`, `preview-data.ts`: `createSession` (bỏ thay đổi trả về bản đã lưu ngay, không chờ server), `recordKey`, `draftName`; `viewData`, `previewContext`, `renderPreview`, `standardPageOf`, `renderStandardPreview`, `withParts` (trang với các ảnh hero, dải công trình, logo đang mở), `renderCardPreview`, `unsafeFields`, `previewPath`.
- `slots.generated.ts`: `SLOTS`, file sinh tự động.
- `version.ts`: `CMS_RELEASES`, số phiên bản và "Có gì mới" của CMS ([versioning](../../docs/designs/shared/versioning.md) R2).

## Invariants

- Module chạy trong trình duyệt qua bundle admin (`scripts/cms/build-admin.mjs`, esbuild): không import `node:` và không import `src/worker`, `src/admin`, `src/db` (check `cms import`).
- `contract.ts` không import `catalog.mjs` (comment đầu file: manifest thẻ quá lớn cho Worker).
- `shapeErrors` nhận dữ liệu bất kỳ và trả lỗi, không ném lỗi; `fullErrors` chỉ gọi với dữ liệu đã qua `shapeErrors`.
- `slots.generated.ts` do `scripts/cms/assign-slots.mjs` sinh ra; không sửa tay.
- Một nguồn cho luật kiểm tra: Worker, bản dựng và editor gọi cùng các hàm ở đây, không chép lại.
- Thư mục này đọc từ `scripts/site/` và `src/site/advertising-products/`; chiều ngược lại (site import code CMS) bị `qa:docs` chặn.
- `package.json` ở đây chỉ khai `"type": "module"`, để Node đọc file `.ts` là ES module mà không báo cảnh báo.
- Kiểu của bản ghi (`RecordType`, `RecordDataMap`, `RecordData`, `Media`, `Block`, `Snapshot`, `RecordError`) ở `contract.ts`; kiểu của từng phần (`MediaRef`, `MarkToken`, `LinkContext`, `LayoutRow`) ở module sở hữu phần đó. Dữ liệu chưa kiểm là `unknown`, `Loose` hoặc `Raw<T>`; `shapeErrors` là chỗ kiểm.

## Side Effects

- Không có I/O của riêng nó. `draft-session.ts` chỉ dùng `call` và `drafts` (nơi giữ nháp) được truyền vào; `collect-snapshot.ts` chỉ dùng hàm `get` được truyền vào.

## Verification

- Run: `node --test tests/cms/*.test.mjs`
