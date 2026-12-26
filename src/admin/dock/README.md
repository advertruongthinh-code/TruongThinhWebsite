# Dock và bố cục của CMS

## Overview

Dock của editor: hai dock Dockview lồng nhau, dock ngoài giữ ba mép quanh một group khóa, dock trong là workspace. Các file `panels.ts`, `rules.ts`, `layout.ts`, `history.ts` chỉ có logic, không cần DOM; `controller.ts` và `sash.ts` nối chúng vào Dockview; các file `.tsx` vẽ phần Dockview không có. Spec sở hữu: [cms-layout.md](../../../docs/designs/cms/cms-layout.md); giao diện ở [cms-ui-system.md](../../../docs/designs/cms/cms-ui-system.md) (R9, R10), CSS ở `../ui/dockview-theme.css`.

## Interface

- `controller.ts:startDock(main, onHistoryChange)`: dựng hai dock trong phần tử của `Dock`, nạp bố cục đã lưu, trả hàm gỡ. `focusPanel(id)`, `setPanelTitle(id, title)` nhận id của `panels.ts`; `switchEdge`, `openEdge`, `collapseEdge`, `moveToEdge`, `pinTab`, `closeTab`, `maximize`, `resetLayout`, `undoLayout`, `redoLayout`, `setDockTheme` tác động dock đang chạy; `useDock()` cho component đọc trạng thái.
- `Dock.tsx:Dock({ ref, hidden })`: khung quanh hai dock; vẽ dải icon (đáy dải trái có Cài đặt và Đăng xuất), tab, vùng mép, vùng thả, menu của tab. `EdgeHeader.tsx`, `Watermark.tsx`: đầu nhóm mép và workspace trống. `tab-menu.ts:tabMenu(panel)`: mục menu chuột phải.
- `sash.ts:dragToHide(box, dock, rules, signal)`: kéo để ẩn, tên và phím của mọi vạch chia trong một dock; `pullEdge`: kéo một mép đang tắt hẳn ra.
- `panels.ts:PANELS`, `panelOf(id)`, `EDGES`, `EDGE_NAMES`: bảng panel duy nhất; mép được phép, mép mặc định, việc ra cửa sổ rời đọc từ dòng của panel; `icon` là tên trong `../ui/icons.ts`.
- `rules.ts:canDrop`, `canSplit`: panel có vào được mép hoặc workspace, có chia được một nửa của group không. `closeEdge`, `toggleEdge`, `hiddenEdge`: đổi trạng thái mép. `isHiding`, `fade`: kéo để ẩn. `pinnedFirst`, `canClose`: tab ghim. Các cỡ: `WORKSPACE_MIN`, `EDGE_MIN`, `edgeMax`, `EDGE_SPLIT`, `HALF_SHARE`.
- `layout.ts:readWorkspace(value, dock, view)`: giá trị đã lưu bất kỳ thành bố cục nạp được; `dock` là cỡ dock ngoài, `view` là cỡ cửa sổ. `defaultWorkspace(dock, view)`: bố cục mặc định. `writeWorkspace({ outer, inner, edges, canvas, popouts })`: giá trị để lưu, hoặc `null` khi vượt giới hạn của server; `popouts` xếp theo thứ tự tách ra.
- `layout.ts:takeBack(popouts, id)`: khi đóng một cửa sổ rời, trả vị trí tab của panel đó lúc này và danh sách `popouts` còn lại đã tính lại vị trí, nên đóng theo thứ tự nào tab cũng về đúng chỗ.
- `history.ts:createHistory(first, now)`: `record` sau một thay đổi của người dùng, `replace` sau việc không tạo bước (đổi cỡ cửa sổ, cửa sổ rời, nạp bố cục), `undo` và `redo` trả bản chụp cần nạp, `canUndo` và `canRedo`.

## Invariants

- `panels.ts`, `rules.ts`, `layout.ts`, `history.ts`: không DOM, không React; gói `dockview` chỉ import kiểu.
- Mọi lần nạp bố cục (mở trang, hoàn tác, Bố cục mặc định) đi qua `readWorkspace` rồi `fromJSON` với `reuseExistingPanels`, nên panel giữ nguyên phần tử và khung xem thử không tải lại.
- Mép đang mở có cỡ nhỏ nhất bằng cỡ lớn nhất. `setConstraints` luôn làm Dockview báo đổi bố cục, nên chỉ gọi qua `limit` của `controller.ts` khi giá trị khác; gọi thẳng trong lúc lưu thì lặp vô hạn.
- Mọi thay đổi bố cục bắt đầu từ bố cục đứng yên: `rest()` của `controller.ts` kết thúc lần kéo vạch, lần bật về và lần đổi cỡ cửa sổ đang dở. Nó chạy trước mọi phím và cú bấm, và ở đầu `setEdge`, `load`; đường mới đổi cỡ hoặc ẩn group ngoài hai hàm đó phải gọi nó.
- Cỡ của dock trong lấy từ số của Dockview (`layOut`), không đo phần tử: phần tử đó đổi cỡ trễ một khung hình.
- `sash.ts` phát lại sự kiện chuột vào vạch chia của Dockview: nâng Dockview thì chạy lại `tests/admin/editor.e2e.mjs`.
- `moveTo` của Dockview đếm vị trí khi đã bỏ chính tab đó ra khỏi dãy.
- `readWorkspace` không ném lỗi và không chuyển tiếp JSON đã lưu: hai dock luôn dựng lại từ phần hợp lệ. Riêng `canvas` chỉ được kiểm là một object; canvas tự kiểm nội dung.
- Người gọi `takeBack` (bước cửa sổ rời) tự làm ba việc: giữ `popouts` theo thứ tự tách ra và thay bằng `rest`; group cũ mất mà workspace trống thì tạo lại group với đúng id cũ, còn group khác thì nối vào cuối group đang chọn; sau khi chèn thì xếp lại bằng `pinnedFirst`. Người dùng sắp lại hoặc đóng tab trong lúc có cửa sổ rời thì vị trí chỉ gần đúng.
- Nâng major.minor của Dockview thì đổi `DOCKVIEW`; test so với `package.json`.
- Nhóm của một mép đang ẩn giữ cỡ như Dockview ghi: ẩn theo thứ tự trên dãy, mở lại theo thứ tự ngược thì về đúng cỡ.

## Side Effects

- `controller.ts` ghi `localStorage` `tt-cms-workspace` sau mỗi thay đổi bố cục; khóa `tt-cms-layout` của dock cũ không đọc, không xóa. Đặt `data-left`, `data-right`, `data-bottom` trên `<main>` và `inert` trên panel đang ẩn; nghe kéo thả và đổi cỡ của cửa sổ.

## Verification

- Run: `node --test tests/admin/dock-model.test.mjs`; `node tests/admin/editor.e2e.mjs` (cần `pnpm cms:build` trước) kéo bằng chuột thật.
