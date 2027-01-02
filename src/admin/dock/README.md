# Dock và bố cục của CMS

## Overview

Dock của editor: hai dock Dockview lồng nhau, dock ngoài giữ mép trái và mép phải quanh một group khóa, dock trong là workspace. Các file `panels.ts`, `rules.ts`, `layout.ts`, `history.ts` chỉ có logic, không cần DOM; `controller.ts`, `sash.ts` và `tab-drag.ts` nối chúng vào Dockview; các file `.tsx` vẽ phần Dockview không có. Spec sở hữu: [cms-layout.md](../../../docs/designs/cms/cms-layout.md); giao diện ở [cms-ui-system.md](../../../docs/designs/cms/cms-ui-system.md) (R9, R10), CSS ở `../ui/dockview-theme.css`.

## Interface

- `controller.ts:startDock(main, { workspace, firstUse, onLayout, onRecord, onWindow })`: dựng hai dock trong phần tử của `Dock`, nạp `workspace` đã lưu, gọi `onLayout` sau mỗi thay đổi bố cục (`null`: quá dài để lưu), trả hàm gỡ. `frameNow()`, `applyFrame(frame)`: khung để lưu thành bố cục có tên, và áp nó hoặc Mặc định (`null`). `focusPanel(id)`, `setPanelTitle(id, title)` nhận id của `panels.ts`; `switchEdge`, `switchEdges` (cả hai mép), `openEdge`, `pinTab`, `closeTab`, `maximize`, `hiddenGroups`, `maximizeInstead` (group ẩn sau group phóng to, và đưa một group vào thay), `moveTabAt` (dời tab đang focus một ô), `undoLayout`, `redoLayout`, `setDockTheme` tác động dock đang chạy; `goTo(panel)` đưa một tab ra trước dù mép của nó đang ẩn hay tab group của nó đang thu; `tabsByUse()` là mọi tab, tab mới dùng trước; `useDock()` cho component đọc trạng thái (`record`: có bài trên màn hình; `open`: mép phải đang hiện).
- `controller.ts:showRecord(at, title)`, `splitTab(panel, direction)`, `keepTab`, `closeRecord`, `recordsShown`, `recordInHand`: tab Bài. `useOnScreen(id)`: panel có đang hiện, vì Dockview giữ nguyên cỡ của panel bị che. `panel.params` giữ `record` (`recordKey`), `kept` (tab giữ), `split` (tab chia ra từ tab khác); `canvasKey(panel)` là khóa canvas của tab. Bài đang làm đổi khi bấm hoặc focus vào tab, panel hay khung (`workIn`), báo qua `onRecord` của `startDock`.
- `controller.ts:openViewport(at, view, slot, name)`, `viewportsApart(at)`, `closeViewports(at, kept)`: mở (đang mở thì tới đó), đọc, đóng panel Viewport riêng của một bài, `slot` là chỗ của nó trong tab group của bài (`canvas/views.ts:slotKey`), id `viewport:<id của viewport>@<bài>`. Mở trang thì `readWorkspace` bỏ các panel này; hoàn tác và bố cục có tên thì giữ.
- `controller.ts:popOut(panel)`, `bringBack(id)`, `inWindow(id)`: cửa sổ rời (R12). Panel đang ở cửa sổ rời là một object cùng hình với panel của Dockview (`Out`, chỉ có phần file này dùng) kèm chỗ cũ; hàm nào hỏi "các panel chính" thì dùng `mainPanels`, `mainPanel`, không dùng `inner.panels`. `onWindow(win)` của `startDock`: người gọi gắn phím và cửa cho khung xem thử. `popout.ts`: mở, đóng, đặt tên, đổi theme các cửa sổ; `pages()` là document của mọi cửa sổ. `PopoutBar.tsx`: dải đầu.
- `controller.ts:tabGroupOf(panel)`, `foldTabs(page, folded)`, `colorTabs(page, color)`, `moveTab(panel, to)`, `tabStep(panel, step)`: tab group của một trang (R9). Trạng thái nằm ở `pages` (`layout.ts:Pages`), `regroup(group)` dựng lại hàng tab và tab group của Dockview theo nó. Dời tab của workspace thì gọi `moveTab`, không gọi thẳng `panel.api.moveTo`.
- `controller.ts:stepArea(step)`: F6, đưa focus đi vòng thanh trên, mép trái, workspace, mép phải.
- `Dock.tsx:Dock({ ref, hidden, peeks })`: khung quanh hai dock; vẽ mép trái (dòng ở đầu nhóm mép khi mở, icon ở dải khi thu, đáy có Cài đặt và Đăng xuất), tab (icon của tab bản ghi đổi thành dấu cảnh báo khi người khác đang sửa), vùng mép trái, menu của tab. `EdgeToggle.tsx`: nút của một mép, thanh trên dùng. `Watermark.tsx`: workspace trống. `tab-menu.ts:tabMenu(panel)`: mục menu chuột phải của tab.
- `TabList.tsx:TabList({ label, tabs, at, onClose })`: danh sách tab có ô tìm; có `at` là danh sách tràn tab của một group, không có là chuyển tab nhanh. `MoreTabs({ group })`: nút mũi tên, chỉ có mặt khi dãy tab tràn.
- `EdgePeek.tsx:EdgePeek`, `usePeekCard`: thẻ nổi của icon ở dải và lúc nó mở, đóng. `Peek`: các dòng và câu trạng thái mà một panel đưa cho thẻ; `Dock` nhận `peeks`, hook đọc `Peek` theo id panel. `peekCard`: để bảng phím đóng thẻ bằng Esc.
- `sash.ts:dragToHide(box, dock, rules, signal)`: kéo để ẩn, tên và phím của mọi vạch chia trong một dock; `stop` kết thúc việc đang dở và trả `true` khi vạch đã được thả, đang bật về (cỡ mới là một bước của người dùng). `rules.takes`: vạch mà người gọi tự kéo; `followPointer`: theo con trỏ cho lần kéo đó, `controller.ts:slide` dùng nó cho ba bậc của mép trái.
- `tab-drag.ts:dragTab(down, source, root, rules, begun)`: kéo một tab, dòng hoặc icon. `rules.start` trả các dãy (`Row`) và vùng (`Area`) nhận được nó, `rules.drop` nhận chỗ đã chọn; `begun` nhận hàm hủy. Dãy, vùng và luật ghim do `controller.ts:placesFor` tính.
- `panels.ts:PANELS`, `panelOf(id)`, `EDGES`, `EDGE_NAMES`: bảng panel duy nhất; mép của panel phụ (`edge`), việc ra cửa sổ rời đọc từ dòng của panel; `showsRecord(id)`: tab đó có hiện một bài không; `icon` là tên trong `../ui/icons.ts`.
- `rules.ts:canDrop`, `canSplit`: panel có vào được group đó, có chia được một nửa của group không. `FOLDED`, `closeEdge`, `toggleEdge`, `toggleBoth`: đổi trạng thái mép. `slideState(x)`: bậc của mép trái khi vạch ở `x`. `isHiding`, `fade`: kéo để ẩn. `slotAt`: ô mà tab đang kéo tới trong dãy. `arranged`: thứ tự đúng của một hàng (trang liền nhau, tab gốc đầu, tab ghim trước). `stepped`: hàng sau khi dời tab một ô. `isAmongIts`, `remembered`: tab Viewport thả trong đoạn của nhóm, và thứ tự mới được nhớ. `TAB_COLORS`, `nextColor`: màu của tab group. `pinnedFirst`, `canClose`: tab ghim. Các cỡ: `WORKSPACE_MIN`, `EDGE_MIN`, `EDGE_MAX`, `EDGE_GROUPS`, `GROUP_MIN`, `HALF_SHARE`.
- `layout.ts:readWorkspace(value, dock, windowWidth)`: giá trị đã lưu bất kỳ thành bố cục nạp được; `dock` là cỡ dock ngoài. `defaultWorkspace(dock, windowWidth)`: bố cục mặc định, mép phải hai nhóm (Asset ở trên); bố cục lưu khi chưa có Asset được thêm nó một lần. `writeWorkspace({ outer, inner, edges, canvas, tree, thumb, popouts })`: giá trị để lưu, hoặc `null` khi vượt giới hạn của server; `popouts` xếp theo thứ tự tách ra.
- `layout.ts:putBack(inner, popouts)`: workspace với các panel ở cửa sổ rời đặt lại chỗ cũ; bản chụp của lịch sử và bản lưu đều qua nó.
- `layout.ts:frameOf({ outer, edges })`, `framed(frame, inner, { canvas, tree, tabs })`: phần của bố cục mà một bố cục có tên giữ, và ghép nó với các tab đang mở thành giá trị cho `readWorkspace`.
- `layout.ts:takeBack(popouts, id)`: khi đóng một cửa sổ rời, trả vị trí tab của panel đó lúc này và danh sách `popouts` còn lại đã tính lại vị trí, nên đóng theo thứ tự nào tab cũng về đúng chỗ.
- `controller.ts:useTree`, `setTree`: các nhánh đang mở của panel Nội dung, lưu cùng bố cục; không phải một bước của lịch sử.
- `history.ts:createHistory(first, now)`: `record` sau một thay đổi của người dùng, `replace` sau việc không tạo bước (đổi cỡ cửa sổ, cửa sổ rời, nạp bố cục), `undo` và `redo` trả bản chụp cần nạp, `canUndo` và `canRedo`.

## Invariants

- `panels.ts`, `rules.ts`, `layout.ts`, `history.ts`: không DOM, không React; gói `dockview` chỉ import kiểu.
- Mọi lần nạp bố cục (mở trang, hoàn tác, áp bố cục có tên hoặc Mặc định) đi qua `readWorkspace` rồi `fromJSON` với `reuseExistingPanels`, nên panel giữ nguyên phần tử và khung xem thử không tải lại.
- Mép đang mở có cỡ nhỏ nhất bằng cỡ lớn nhất. `setConstraints` luôn làm Dockview báo đổi bố cục, nên chỉ gọi qua `limit` của `controller.ts` khi giá trị khác; gọi thẳng trong lúc lưu thì lặp vô hạn.
- Mọi thay đổi bố cục bắt đầu từ bố cục đứng yên: `rest()` của `controller.ts` kết thúc lần kéo tab, lần kéo vạch, lần bật về và lần đổi cỡ cửa sổ đang dở. Nó chạy trước mọi phím và cú bấm, và ở đầu `setEdge`, `load`; đường mới đổi cỡ hoặc ẩn group ngoài hai hàm đó phải gọi nó.
- Cỡ của dock trong lấy từ số của Dockview (`layOut`), không đo phần tử: phần tử đó đổi cỡ trễ một khung hình.
- `tab-drag.ts` đo mọi khung một lần lúc bắt đầu kéo; trong lúc kéo chỉ đổi `translate` và chỗ cuộn của dãy, không đổi bố cục.
- Dãy tab tự cuộn bằng `setTimeout`: Dockview ghi lại chỗ cuộn cũ trong `requestAnimationFrame`, nên cuộn ở đó thì đứng yên.
- Đọc trạng thái ghim qua `isPinned` (`panel.params`): `panel.api.getParameters()` trống sau khi nạp bố cục đã lưu.
- `sash.ts` phát lại sự kiện chuột vào vạch chia của Dockview: nâng Dockview thì chạy lại `tests/admin/editor.e2e.mjs`.
- `moveTo` của Dockview đếm vị trí khi đã bỏ chính tab đó ra khỏi dãy.
- `readWorkspace` không ném lỗi và không chuyển tiếp JSON đã lưu: hai dock luôn dựng lại từ phần hợp lệ. Riêng `canvas` chỉ được kiểm là một object; canvas tự kiểm nội dung.
- Phần tử của panel ở cửa sổ rời thuộc document khác: component của panel dùng `node.ownerDocument`, `windowOf(node)` (`../ui/place.ts`), không dùng `document`, `window` hay `instanceof` cho phần tử.
- Người gọi `takeBack` (`leave`, `bringBack` của `controller.ts`) tự làm ba việc: giữ `popouts` theo thứ tự tách ra và thay bằng `rest`; group cũ mất mà workspace trống thì tạo lại group với đúng id cũ, còn group khác thì nối vào cuối group đang chọn; sau khi chèn thì xếp lại bằng `pinnedFirst`. Người dùng sắp lại hoặc đóng tab trong lúc có cửa sổ rời thì vị trí chỉ gần đúng.
- Nâng major.minor của Dockview thì đổi `DOCKVIEW`; test so với `package.json`.
- `edges.right.state` là lựa chọn của người dùng và được lưu; `rightOpen` là mép có đang trên màn hình không. `followRecord()` đưa mép phải theo bài (R5), không tạo bước; chỉ nó và `fit()` đổi `rightOpen` mà không đổi lựa chọn.
- Group của một mép đang ẩn giữ cỡ như Dockview ghi: ẩn theo thứ tự trên dãy, mở lại theo thứ tự ngược thì về đúng cỡ.

- Tab group của Dockview chỉ chứa các tab Viewport, tab gốc đứng ngay trước và ở ngoài: Dockview thu nhóm thì ẩn mọi thành viên. Chip của
  Dockview rỗng và ẩn. Id của nó đổi mỗi lần dựng lại, nên lịch sử bỏ qua khóa `tabGroups`.

## Side Effects

- `controller.ts` không tự lưu bố cục: người gọi nhận nó qua `onLayout`. Đặt `data-left` trên `<main>` và `inert` trên panel đang ẩn; nghe con trỏ, phím và đổi cỡ của cửa sổ.

## Verification

- Run: `node --test tests/admin/dock-model.test.mjs`; `node tests/admin/editor.e2e.mjs` (cần `pnpm cms:build` trước) kéo bằng chuột thật.
