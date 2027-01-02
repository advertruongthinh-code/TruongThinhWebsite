# Canvas xem thử của CMS

## Overview

Canvas xem thử của panel Bài: một bản ghi hiện cùng lúc ở nhiều cỡ màn hình, kéo, zoom, chọn nhiều khung. Mỗi khung là một iframe cùng origin; mọi khung nhận trang từ cùng một lần dựng. Spec sở hữu: [cms-viewports.md](../../../docs/designs/cms/cms-viewports.md).

## Interface

- `Canvas.tsx:Canvas({ at, tab, canvas, empty })`: mặt canvas, chuột và lăn chuột. `ViewportFrame.tsx` (iframe), `ViewportBar.tsx` (thanh trên; `ContextGroup.tsx` là nhóm chỉ hiện khi đang chọn một ảnh hay khối trích dẫn), `CanvasTools.tsx` (thanh công cụ), `Minimap.tsx`, `PageMap.tsx` (bản đồ trang, panel Bài đặt cạnh canvas).
- `views.ts`: trạng thái một canvas (`Canvas`) và mọi thao tác trên nó, hàm thuần trả trạng thái mới: chọn, thêm, bỏ, xoay, đổi profile, tự xếp, zoom, pan; `toSaved`, `fromSaved` cho phần lưu theo người; `profiles`, `setProfiles` là danh sách profile đang dùng, `followed` đưa viewport về cỡ mới của profile. `store.ts:changeProfiles` đổi danh sách cho mọi canvas đang mở. `camera: null` là đang "Vừa khung".
- `views.ts:setApart(canvas, ids)`: id của viewport nào đang ở panel riêng (`Canvas.apart`); `views` vẫn giữ chúng, canvas vẽ khung giữ chỗ. `commands.ts:takeBack(at, id)` đóng panel, đưa viewport về. `forViews`: chạy một thao tác cho viewport chỉ định thay cho vùng chọn. Panel vẽ ở `../panels/Viewport.tsx`, dùng lại `ViewportBar` (`apart`), `ViewportFrame`, `ViewLabel`, `CropFrame`, `CanvasTools.tsx:ZoomButtons`.
- `plane.ts:usePlane(root, plane)`: lăn chuột, chuột giữa và Space, chung cho canvas và panel Viewport riêng; `onPage(win, scrolls)` gắn vào trang trong khung. `cameraOf`, `zoomed`, `panned` nhận `Scene` (`views`, `camera`), nên panel dùng với một viewport.
- `store.ts:change(command, key)`, `useCanvas(key)`, `canvasNow`, `keyNow`: canvas của từng tab; hai tab của một bản ghi chỉ khác `camera`, mọi thay đổi khác `change` chép sang tab kia. Không có `key` là tab dùng gần nhất của bài đang làm; đổi xong 250 ms thì lưu theo loại nội dung qua `../dock/controller.ts`. `keepCanvases(shown)` bỏ canvas của bản ghi không còn tab, lần mở sau bắt đầu từ bố cục mới nhất của loại. `boxOf(key)`: cỡ vùng nhìn.
- `commands.ts:canvasCommands`: lệnh mà nút và bảng phím (`../app/keymap.ts:CANVAS_KEYS`) cùng gọi; `shown` cho bảng phím biết canvas của bài đang làm có trên màn hình.
- `preview.ts:startPreview(at)`: theo một bản ghi có tab, dựng HTML 300 ms sau thay đổi cuối (chờ bộ gõ ghép chữ xong) rồi đưa vào mọi khung. `mountFrame`, `showFrame`: nhận và ẩn hiện một iframe. Mỗi khung giữ chỗ cuộn riêng: chỉ khung được bấm hay chọn gần nhất cuộn tới chỗ vừa chọn, đúng một lần (`show`), và bấm trên trang thì không khung nào cuộn. Khung đang có chữ sửa tại chỗ (`typed`) không nhận bản dựng tới khi sửa xong. `reloadFrames(at, tab)`: "Làm mới" của một tab. `usePreview`: trang đã dựng hay lời báo; trang của bản ghi trước không ở lại dưới tên bản ghi mới. `window.TTPreview`: cửa mà trang trong khung (`preview.html`, `../overlay.js`) gọi lên.
- `preview.ts:placeOf(at, place)`: chỗ của một bản ghi thuộc trang khác (ảnh hero, dải công trình, logo) trên trang đó, `block` có khóa bản ghi đứng trước.
- `preview.ts:useMapped(at, tab)`, `useMappedView`: trang và id của viewport đang thấy được bấm gần nhất (`press`, `pressView`), cho bản đồ trang; `scrollPage`, `topOnPage` cuộn và tìm một chỗ trên trang đó.
- `page-map.ts`: bản đồ trang. `mapOf` (tỷ lệ và cỡ), `topOf`, `pageAt`, `pressed`, `dragged` là hàm thuần; `drawPage(doc, canvas, map)` vẽ từ trang đang mở; `hasPageMap(at)`: trang nào có bản đồ. Ẩn hiện là `usePageMap`, `flipPageMap` của `../dock/controller.ts`.
- `store.ts:useMinimap`, `flipMinimap`: minimap tự hiện khi `views.ts:allSeen` sai, hoặc theo lựa chọn tới khi tải lại; `views.ts:goTo` chọn một viewport và đưa nó vào giữa.
- `failure.ts:failureOf(error)`: câu báo khi trang không dựng được, và `again` khi nên tự thử lại (dữ liệu tải lỗi).
- `photo.ts:usePicked`, `dropPicked`: ảnh hoặc video vừa bấm; `leavePicked` bỏ chọn khi chọn chỗ khác, còn đặt con trỏ vào ô của chính khối đó thì giữ. `preview.ts:showPhoto(picked)`: mở lại khung cắt của ảnh đó.
- `photo.ts:openPhoto`, `closePhoto`, `savePhoto`, `usePhoto`: ảnh đang cắt, trong một khối (số) hay một slot của trang chuẩn (id); `ratiosOf`: tỷ lệ cắt được ở chỗ đó; `openCardPhoto(ref, media, ratio, write)` cắt ảnh của card ở giữa canvas (`CropFrame.tsx`, spec [cms-editor-media R4](../../../docs/designs/cms/cms-editor-media.md#r4-khung-crop)). `overlay.js` báo khối, thứ tự và khung của ảnh vừa bấm; mỗi lần dựng lại trang thì khung cắt đóng.
- `patch.ts:changesOf(before, after)`: phần khác nhau của hai lần dựng, hoặc `null` khi phải tải lại (thêm, bớt phần tử, đổi script). `patch(doc, changes)`: ghi phần đó vào trang đang mở; `false` khi trang không còn khớp. Tiêu đề mà site tách dòng thì gộp lại trước khi ghi rồi tách lại. `patchCard`: trang card do script của site vẽ từ catalog, nên chữ mới ghi vào cả mục catalog mà script đang giữ; ảnh đổi thì tải lại.
- `geometry.ts:snap(rect, others, threshold)`: chỗ đặt viewport đang kéo và đường gióng (`null` khi không dính). Bất kỳ mép hay tâm nào cũng dính vào mép hay tâm của viewport khác; `threshold` là `SNAP_PX` chia cho zoom. Kéo cả vùng chọn thì người gọi dời cả nhóm theo cùng độ lệch và bỏ nhóm khỏi `others`.
- `geometry.ts:inFrame(start, end, views)`, `inLasso(points, views)`: các viewport được chọn; hướng vẽ quyết định kiểu nằm trọn hay cắt ngang.
- `geometry.ts:arrange(views, "rows" | "columns")`: viewport ở chỗ mới, giữ nguyên thứ tự đầu vào; viewport không có `group` vào nhóm theo bề rộng.
- `geometry.ts:fit(views, size)`: `{ zoom, pan }` để thấy mọi viewport đưa vào; "Vừa vùng chọn" gọi cùng hàm với vùng chọn.
- `geometry.ts:minimap(views, visible, box)`: hình vẽ trên minimap, kèm `scale`, `left`, `top` để đổi điểm bấm về tọa độ canvas.

## Invariants

- `geometry.ts`, `views.ts`, `changesOf` và các hàm tính của `page-map.ts` không cần DOM hay React, chạy thẳng trong Node.
- Khung chỉ tải lại khi đổi bản ghi, đổi VI/EN hoặc `changesOf` trả `null`; đổi bố cục CMS không tải lại.
- Cuộn trang trong khung qua `TTOverlay.scrollTo` và `TruongThinhMotion.getLogicalScroll`: site cuộn mượt bằng `transform` ở bề rộng máy tính, nên `scrollY` luôn là 0 ở đó.
- Tọa độ là đơn vị canvas, trục y hướng xuống; `width`, `height` là cỡ đang hiện, nên viewport đã xoay đưa vào với hai số đã đổi chỗ.
- `fit` và `minimap` cần ít nhất một viewport.
- Viewport trải quá rộng để vừa ở zoom thấp nhất (`ZOOM_MIN`) thì `fit` dừng ở mức đó và phần thừa nằm ngoài khung.

## Side Effects

- Tải iframe `/admin/preview.html`; gọi lệnh `context` qua `src/cms/preview-data.ts`; đặt `window.TTPreview`.
- Lưu khóa `canvas` của bố cục vào `account_prefs`.
- `CropFrame.tsx` nhớ kiểu "Chỉ ô ảnh" trong `localStorage` (`tt-cms-crop-plain`).

## Verification

- Run: `node --test tests/admin/canvas-geometry.test.mjs tests/admin/canvas-views.test.mjs tests/admin/page-map.test.mjs`; chuột, phím và tải khung ở `tests/admin/editor.e2e.mjs` (cần `pnpm cms:build` trước).
