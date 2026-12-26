# Canvas xem thử của CMS

## Overview

Logic không cần DOM của canvas xem thử: bắt dính, chọn bằng khung và lasso, tự xếp, vừa khung, minimap. Chưa nối vào editor. Spec sở hữu: [cms-viewports.md](../../../docs/designs/cms/cms-viewports.md) (R3 tới R6).

## Interface

- `geometry.ts:snap(rect, others, threshold)`: chỗ đặt viewport đang kéo và đường gióng (`null` khi không dính). Bất kỳ mép hay tâm nào cũng dính vào mép hay tâm của viewport khác; `threshold` là `SNAP_PX` chia cho zoom. Kéo cả vùng chọn thì người gọi dời cả nhóm theo cùng độ lệch và bỏ nhóm khỏi `others`.
- `geometry.ts:inFrame(start, end, views)`, `inLasso(points, views)`: các viewport được chọn; hướng vẽ quyết định kiểu nằm trọn hay cắt ngang.
- `geometry.ts:arrange(views, "rows" | "columns")`: viewport ở chỗ mới, giữ nguyên thứ tự đầu vào; viewport không có `group` vào nhóm theo bề rộng.
- `geometry.ts:fit(views, size)`: `{ zoom, pan }` để thấy mọi viewport đưa vào; "Vừa vùng chọn" gọi cùng hàm với vùng chọn.
- `geometry.ts:minimap(views, visible, box)`: hình vẽ trên minimap, kèm `scale`, `left`, `top` để đổi điểm bấm về tọa độ canvas.

## Invariants

- Không DOM, không React; chạy thẳng trong Node.
- Tọa độ là đơn vị canvas, trục y hướng xuống; `width`, `height` là cỡ đang hiện, nên viewport đã xoay đưa vào với hai số đã đổi chỗ.
- `fit` và `minimap` cần ít nhất một viewport.
- Viewport trải quá rộng để vừa ở zoom thấp nhất (`ZOOM_MIN`) thì `fit` dừng ở mức đó và phần thừa nằm ngoài khung.

## Side Effects

- Không có.

## Verification

- Run: `node --test tests/admin/canvas-geometry.test.mjs`.
