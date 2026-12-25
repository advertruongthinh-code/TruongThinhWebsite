# Bố cục mới của CMS

## Overview

Logic không cần DOM của dock mới: bảng panel, luật thả, trạng thái mép, đọc và ghi bố cục, lịch sử bố cục. Chưa nối vào editor: editor vẫn chạy `../dock-tools.js`. Spec sở hữu: [cms-layout.md](../../../docs/designs/cms/cms-layout.md).

## Interface

- `panels.ts:PANELS`, `panelOf(id)`, `EDGES`: bảng panel duy nhất; mép được phép, mép mặc định, việc ra cửa sổ rời đọc từ dòng của panel; `icon` là tên trong `../ui/icons.ts`.
- `rules.ts:canDrop`, `canSplit`: panel có vào được mép hoặc workspace, có chia được một nửa của group không. `closeEdge`, `toggleEdge`, `hiddenEdge`: đổi trạng thái mép. `isHiding`, `fade`: kéo để ẩn. `pinnedFirst`, `canClose`: tab ghim. Các cỡ: `WORKSPACE_MIN`, `EDGE_MIN`, `edgeMax`, `EDGE_SPLIT`, `HALF_SHARE`.
- `layout.ts:readWorkspace(value, dock, view)`: giá trị đã lưu bất kỳ thành bố cục nạp được; `dock` là cỡ dock ngoài, `view` là cỡ cửa sổ. `defaultWorkspace(dock, view)`: bố cục mặc định. `writeWorkspace({ outer, inner, edges, canvas, popouts })`: giá trị để lưu, hoặc `null` khi vượt giới hạn của server; `popouts` xếp theo thứ tự tách ra.
- `layout.ts:takeBack(popouts, id)`: khi đóng một cửa sổ rời, trả vị trí tab của panel đó lúc này và danh sách `popouts` còn lại đã tính lại vị trí, nên đóng theo thứ tự nào tab cũng về đúng chỗ.
- `history.ts:createHistory(first, now)`: `record` sau một thay đổi của người dùng, `replace` sau việc không tạo bước (đổi cỡ cửa sổ, cửa sổ rời, nạp bố cục), `undo` và `redo` trả bản chụp cần nạp.

## Invariants

- Không DOM, không React; gói `dockview` chỉ import kiểu.
- `readWorkspace` không ném lỗi và không chuyển tiếp JSON đã lưu: hai dock luôn dựng lại từ phần hợp lệ. Riêng `canvas` chỉ được kiểm là một object; canvas tự kiểm nội dung.
- Người gọi `takeBack` (bước nối vào editor) tự làm ba việc: giữ `popouts` theo thứ tự tách ra và thay bằng `rest`; group cũ mất mà workspace trống thì tạo lại group với đúng id cũ, còn group khác thì nối vào cuối group đang chọn; sau khi chèn thì xếp lại bằng `pinnedFirst`. Người dùng sắp lại hoặc đóng tab trong lúc có cửa sổ rời thì vị trí chỉ gần đúng.
- Nâng major.minor của Dockview thì đổi `DOCKVIEW`; test so với `package.json`.
- Nhóm của một mép đang ẩn giữ cỡ như Dockview ghi: ẩn theo thứ tự trên dãy, mở lại theo thứ tự ngược thì về đúng cỡ.

## Side Effects

- Không có.

## Verification

- Run: `node --test tests/admin/dock-model.test.mjs`.
