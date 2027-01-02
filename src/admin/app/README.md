# Khung trang React của editor

## Overview

React giữ khung trang của admin: thanh trên, trang chặn, thông báo, hộp thoại xung đột, bảng phím và phần tử chứa của từng panel. Dock ở `../dock/`; panel Nội dung cũng là React, các panel cũ còn lại là JavaScript thuần, chạy bên trong khung này. Spec sở hữu: [cms-editor.md](../../../docs/designs/cms/cms-editor.md) (R1, R8, R9, R10); phiên và đăng xuất ở [cms-account.md](../../../docs/designs/cms/cms-account.md) (R1 tới R4); đích của bảng phím ở [cms-keymap.md](../../../docs/designs/cms/cms-keymap.md).

## Interface

- `main.tsx`: gắn `Editor` vào `#app` của `../index.html`.
- `Editor.tsx:Editor`: chờ `account.ts:startAccount` nhận chỗ sửa, rồi dựng panel, dock, phím, giao diện màu và mở bản ghi lần trước; `PEEKS` nối dòng của Nội dung và Chưa lưu vào thẻ nổi của dải; hiệu ứng nào cũng có hàm gỡ.
- `TopBar.tsx`, `Gate.tsx`, `Toast.tsx`, `ConflictDialog.tsx`, `DraftDialog.tsx` (hai hộp chọn một trong hai bản, chung khung `Choice.tsx`): từng phần của khung, đọc `store`. Thanh trên chỉ dùng bộ phận của [../ui](../ui/README.md), và nút của hai mép ở `../dock/EdgeToggle.tsx`. `ThemePicker`: cụm chọn giao diện, panel Cài đặt cũng dùng.
- `session.ts:createPlace`: trang này là một nơi sửa của tài khoản: id của tab, `claim`, `presence`, bị thay chỗ, đăng xuất. Kho lưu, `BroadcastChannel` và điều hướng do người gọi truyền vào, nên test chạy bằng bản giả.
- `presence.ts:createPresence`: lúc nào hỏi ai đang sửa bản ghi đang mở (10 giây, và khi có việc cần hỏi ngay), trên lần gọi `presence` của `session.ts`. `readPresence`: câu trả lời thành giá trị của store, trả lại đúng giá trị cũ khi không có gì mới. `notice`, `editors`: câu của ô báo, popover và dấu; theo [cms-presence.md](../../../docs/designs/cms/cms-presence.md).
- `PresenceSlot.tsx:PresenceSlot`: ô báo trên thanh trên và popover. `EditingMark({ at })`: dấu ở dòng của panel Nội dung, tự đọc store (`store.ts:useEditing`) nên danh sách không vẽ lại.
- `prefs.ts:createPrefs`: lịch lưu giao diện và bố cục lên server: 3 giây sau thay đổi cuối, chỉ gửi giá trị đã đổi, mỗi lúc một lệnh; `stop` thì thôi gửi.
- `draft-sync.ts:createDraftSync`: nháp của một tài khoản giữa `localStorage` và server: gửi, thử lại, so `rev`, hỏi khi có hai bản. API và kho lưu do người gọi truyền vào. `accountPrefix`: tiền tố khóa của một tài khoản.
- `account.ts:place`, `prefs`, `startAccount`, `saveLayouts`: `createPlace` và `createPrefs` trên trình duyệt thật. `signOut` (còn nháp chưa lên server thì hỏi trước), `leave`, `signOutEverywhere`: gửi nốt bố cục và nháp rồi đăng xuất.
- `store.ts:store`, `useApp`, `toast`: trạng thái khung đang hiện; `finding` bật thì `Dock` hiện ô chuyển tab nhanh; `followSession`, `syncRecord` chép từ phiên nháp sang; `createStore` cho test.
- `version.ts:useCmsVersion`: số phiên bản và commit của CMS đang chạy ([versioning](../../../docs/designs/shared/versioning.md) R4).
- `open-records.ts:session`, `sessionOf(at)`, `loadRecord`, `takeRecord`, `keepRecords`, `savesOut`, `openRecords`, `useRecord(at)`: các bài đang mở, mỗi bài một phiên nháp; `at` là `recordKey`. `session` luôn là phiên của bài đang làm và phát lại sự kiện của phiên đó; `keepRecords` bỏ phiên của bài không còn tab (đang lưu thì đợi lưu xong; bài trong `held` thì giữ, panel Thư viện media đang thay ảnh ở đó).
- `page-parts.ts:pageOf(at)`, `isPart`, `PART_TYPES`: trang nào giữ một bản ghi; ảnh hero, dải công trình và logo là bản ghi riêng nhưng tab, canvas và Lưu tính theo trang. `open-records.ts:recordsOf(page)`: các bản ghi đã tải của một trang.
- `record.ts:turnToPage`, `fillTab`, `loadDrafted`: bài đang làm đổi theo tab; tab mở lại sau khi tải trang lấy bài của nó, kèm các bản ghi của trang đang có nháp.
- `record.ts:openRecord`, `saveRecord` (nút Lưu và Ctrl+S; không có thay đổi hoặc đang lưu thì không làm gì), `resolveConflict`, `resolveDraft`: lệnh trên bản ghi đang mở (bảng R8). `saveRecord` lưu lần lượt mọi bản ghi của trang có thay đổi. `discardDraft`: "Bỏ thay đổi" của một bản ghi bất kỳ; `discardPage`: của cả trang. `trashRecord({ type, id, page })`, `restoreRecord`, `purgeRecord`: thùng rác; bỏ bản ghi đang mở thì mở trang chuẩn `page`; phát sự kiện `trashed` để các danh sách tải lại.
- `keymap.ts:keymap`, `listenKeys`: một bảng phím, một bộ nghe `keydown`; dòng đầu tiên khớp phím và đang bật thì chạy, nên thứ tự các dòng Esc là thứ tự đóng. `KEYS`: phím mà nút hoặc mục menu cũng hiện. `DOCK_KEYS`, `CANVAS_KEYS`: phím của lệnh dock và lệnh canvas, tooltip và menu đọc từ đây; phím một chữ của canvas chạy ở mọi chỗ trừ ô gõ chữ, còn Delete, Enter, Ctrl+A, Esc cần chính canvas có focus. Dòng dời tab chỉ bật khi focus ở một tab, còn lại phím đi tiếp tới trình duyệt.
- `Shortcuts.tsx:Shortcuts({ table })`: bảng phím tắt có ô tìm và "Ghi phím", ở Cài đặt; `ShortcutsDialog`: hộp của Ctrl+/ (`store` `shortcuts`).
- `panel-hosts.ts:panelHost(id)`, `mountPanels`: phần tử chứa của panel theo id của `../dock/panels.ts`, và việc gắn các panel cũ vào đó.
- `Warnings.tsx:Warnings`: dải cảnh báo dưới thanh trên (cms-editor-ops R7).
- `Panel.tsx:Panel`: panel React vẽ vào phần tử chứa, có khung chặn lỗi riêng.

## Invariants

- Phần tử chứa của một panel chỉ tạo một lần; dock mượn nó, không dựng lại panel khi đổi bố cục.
- Không có tác dụng phụ trong lúc render; không dùng `innerHTML` hay `dangerouslySetInnerHTML`.
- Phím mới của editor là một dòng trong `keymap.ts`, không thêm bộ nghe `keydown` trên `document`. Phím trên tab, icon của dải và vạch chia ở `../dock/`.
- `keymap.ts`, `session.ts`, `presence.ts`, `draft-sync.ts` và phần logic của `store.ts` chạy được trong Node, không cần DOM.
- Mọi trang chặn đi qua `showGate` của `account.ts`: trang đứng sau nó không được ghi bố cục hay nháp, vì nơi khác có thể đang ghi.
- Mở bản ghi từ giao diện luôn qua `openRecord`: lần mở trả lời muộn hơn lần sau nó thì bị bỏ.

## Side Effects

- Gọi admin API qua `../api.js`; đọc, ghi `localStorage` qua phiên nháp, `../state.js` và `../theme.mjs`.
- Đặt `data-theme` trên `<html>`; nghe `keydown`, `pointerdown`, `storage`, `focus`, `visibilitychange`, `pagehide` của trang và `BroadcastChannel` `tt-cms-place`.
- Đăng xuất: xóa khóa `tt-cms-*` rồi rời trang tới `/cdn-cgi/access/logout`.

## Verification

- Run: `node --test tests/admin/keymap.test.mjs tests/admin/store.test.mjs tests/admin/session.test.mjs tests/admin/presence.test.mjs tests/admin/prefs.test.mjs tests/admin/panel.test.mjs tests/admin/page-props.test.mjs`; luồng giao diện ở `tests/admin/editor.e2e.mjs`, ô báo ở `tests/admin/presence.e2e.mjs` (cần `pnpm cms:build` trước).
