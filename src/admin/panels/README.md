# Panel của editor CMS

## Overview

Các panel dock của editor: Nội dung, Asset, Chưa lưu, Tình trạng site, Nhật ký, Thùng rác, Chỗ cần sửa và Bài (React). Panel Thư viện media ở [../media](../media/README.md). Mỗi panel dựng một lần vào phần tử chứa của nó: panel React do `../app/Editor.tsx` vẽ qua `Panel`, panel cũ do `../app/panel-hosts.ts:mountPanels`; dock chỉ mượn phần tử đó. Spec sở hữu: [cms-editor.md](../../../docs/designs/cms/cms-editor.md) (dock: [cms-layout.md](../../../docs/designs/cms/cms-layout.md)).

## Interface

- `Content.tsx:Content({ open })`: cây bản ghi, tìm kiếm, lọc, menu chuột phải, kéo để sắp xếp; `rowMove`, `rowStep`, `rowTurn(target)` trả hàm dời dòng đang focus, sang dòng cạnh, vào hoặc ra nhánh cho bảng phím (`../app/keymap.ts`); `useContentRows()`: các dòng đang hiện, theo thứ tự của panel, cho thẻ nổi của dải. Sự kiện `create` trên `../state.js` mở hộp thoại tạo bài News.
- `Asset.tsx:Asset`: panel Asset, ảnh và video của trang đang mở theo từng nhóm; thêm, xếp, gỡ.
- `ContentCreate.tsx:CreateDialog({ type, onClose, onCreated })`: hộp thoại tạo mới (lệnh `create`). `CreateSlide`: chọn trang và ảnh để thêm ảnh hero. `LogoCreate.tsx:CreateLogo`: chọn file SVG và gõ hai tên để thêm logo khách hàng; `ChangeLogo`: đổi file của một logo.
- `content-lists.ts:useLists()`: danh sách đã tải theo kiểu, `load` (lệnh `list`) và `reorder` (lệnh `reorder`), `renew` (dòng của bản ghi vừa mở hay vừa lưu).
- `TaxonomyDialog.tsx:TaxonomyDialog({ op, id, onClose, onDone })`: hộp thoại đổi tên, thêm sản phẩm, chuyển cụm. `taxonomy-change.ts:changeTaxonomy(change, version)` gọi lệnh `taxonomy`, trả `null` hoặc lý do bị từ chối; `useTaxonomy()` cho component vẽ lại khi cụm, sản phẩm đổi.
- `content-tree.ts`: `contentTree(lists)` (danh sách đã tải thành cây của site), `search`, `rowsOf` (các dòng đang hiện, kèm dòng báo của nhánh), `branchesTo`, `arrange`, `pagesWithMedia()` (các trang của bộ lọc Media) và `whereabouts` (đường của một bản ghi trong cây); không cần DOM.
- `content-records.ts`: bộ lọc, `kindOf`, `nameOf(type, item)` (tên hiển thị), `stagingUrl`, dữ liệu bản ghi mới; không cần DOM.
- `Drafts.tsx:Drafts({ open })`: panel Chưa lưu, liệt kê nháp của tài khoản (trên server và trên máy này), báo đã lên server hay chưa, có "Mở" và "Bỏ thay đổi".
- `Trash.tsx:Trash`, `trash-list.ts` (`loadTrash`, `useTrash`, `useTrashRows` cho thẻ nổi của dải, `daysLeft`): panel Thùng rác. `TrashConfirm.tsx`: hộp hỏi trước khi đưa một bản ghi vào thùng rác, dùng chung cho Nội dung và Thuộc tính.
- `Log.tsx:Log({ open, openTrash })`, `log-words.ts` (tên lệnh, lý do từ chối bằng tiếng Việt): panel Nhật ký. `shown.ts:useShown`: chạy mỗi lần panel hiện ra.
- `Status.tsx:Status({ open })`, `status-words.ts` (câu trạng thái của staging và site chính): panel Tình trạng site. `status-store.ts:useBuildStatus`, `look`: câu trả lời `build-status` chung của cả editor, hỏi lại mỗi 15 hoặc 60 giây.
- `Record.tsx:Records`: một panel cho mỗi tab Bài, và những gì mỗi bài chỉ có một (dựng trang, tên tab, panel Viewport riêng). Mỗi panel Bài có thanh viewport, lời báo khi trang chưa xem trước được, và canvas của bản ghi đó ([../canvas](../canvas/README.md)). Tab bị đóng thì bỏ các khung; mở lại thì tải mỗi khung một lần.
- `Viewport.tsx:Viewports`: một viewport của bài trong panel riêng, zoom và dời riêng (camera nằm trong component, không lưu). Dock giữ panel nào đang mở, `Viewports` chép sang canvas (`setApart`) và đóng hết khi đổi bài.
- `Checks.tsx:Checks({ go })`: panel Chỗ cần sửa (React), chỗ còn thiếu của bài đang mở; bấm một mục thì `go(place)` đưa tới đúng ô. Dữ liệu ở `props/page.ts`.
- `settings/Settings.tsx:Settings({ user, onTheme })`: panel Cài đặt, phần Cá nhân (email, vai trò, giao diện, bố cục có tên ở `settings/Layouts.tsx`, "Đăng xuất khỏi mọi máy") và phần Tài khoản cho owner ([../ops](../ops/README.md)); theo [cms-account.md](../../../docs/designs/cms/cms-account.md) R4. Bảng profile màn hình ở `settings/Profiles.tsx`, theo [cms-viewports.md](../../../docs/designs/cms/cms-viewports.md) R8. Mục Giới thiệu (số phiên bản, "Có gì mới") ở `settings/About.tsx`.
- Thư mục con: [./props/README.md](./props/README.md) - panel Thuộc tính.

## Invariants

- Panel nhận callback `open` từ editor, không tự điều hướng.
- Chữ tìm và bộ lọc là state của `Content`: panel chỉ dựng một lần nên chúng còn sau mọi lần đổi bố cục. Nhánh đang mở nằm ở `../dock/controller.ts:useTree`, lưu theo tài khoản.
- Dấu "người khác đang sửa" gắn ở dòng của mọi bản ghi đang mở mà người khác đang sửa (`../app/PresenceSlot.tsx:EditingMark`); cuối tên luôn chừa chỗ cho nó.
- Dòng chỉ xếp được khi danh sách đã tải hết và không có chữ tìm hay bộ lọc.
- Chữ đi vào DOM qua React hoặc `h()` của `../dom.js`, không dùng `innerHTML`.
- Mọi lệnh gọi lên server đi qua `call` của `../api.js`.

## Side Effects

- Gọi admin API (`/api/admin/<lệnh>`); `Drafts.tsx` bỏ nháp trên máy và trên server qua `../app/record.ts:discardDraft`.

## Verification

- Run: `node --test tests/admin/*.test.mjs`; luồng giao diện được phủ bởi `tests/admin/editor.e2e.mjs` (chạy riêng bằng `node`, cần `pnpm cms:build` trước; test tự chạy Worker local).
