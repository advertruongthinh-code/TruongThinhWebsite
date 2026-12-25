# Giao diện admin của CMS

## Overview

Giao diện trình duyệt của CMS (editor dạng dock). `scripts/cms/build-admin.mjs` gom `main.ts` và mọi module nó import (kể cả `src/cms`, gói `dockview`, `react`, `react-dom`) bằng esbuild thành `admin/app.js`, gom `editor.css` cùng các file `ui/*.css` nó `@import` thành `admin/editor.css`, chép các file tĩnh (`page-editor.css`, `overlay.*`, `records.*`, `status.*`) rồi ghép với bản sao site vào `.admin-output`; Worker phục vụ thư mục đó qua binding `ASSETS`. Spec sở hữu: [cms-editor.md](../../docs/designs/cms/cms-editor.md); dock theo [cms-dock.md](../../docs/designs/cms/cms-dock.md).

## Interface

Trang vào: `index.html` (editor, nạp bundle `app.js` có entry `main.ts`, entry này import `app/main.tsx`; React vẽ khung trang vào `#app`), `records.html` (trang CRUD tạm, `records.js`), `status.html` (trang vận hành, `status.js`).

- `api.js:call(command, { query, body, upload })`: gọi `/api/admin/<lệnh>`, không bao giờ throw, trả `{ status, error, data }`; `SESSION_EVENT` và `MESSAGES` cho phiên Access hết hạn.
- `state.js:state`, `setOpen`, `lastOpen`, `hasDraft`, `selectBlock`: trạng thái chung (người dùng, bản ghi đang mở, block chọn).
- `drafts.js:session`: phiên nháp duy nhất của editor (logic ở `src/cms/draft-session.ts`), kèm `draftKey`, `listDrafts`, `DRAFT_PREFIX`.
- `site-context.js:loadContext`, `refreshContext`, `loadContact`, `loadFrame`, `loadHeadInline`, `loadRepoFiles`, `validationContext`: dữ liệu preview và kiểm tra, có cache.
- `editor.js:startDock(root, { user, onHistoryChange })` dựng dock Dockview kiểu cũ và trả hàm gỡ; `resetLayout`, `focusPanel`, `setPanelTitle`, `setDockTheme`, `undoLayout`, `redoLayout`, `pinTab`, `tabMenu` tác động dock đang chạy. Bước D2 thay dock thì xóa file này cùng `dock-tools.js`.
- `dock-tools.js:dockOptions`, `setupDockTools`, `EDGES`, `EDGE_SIZE`, `WORKSPACE_MIN`, `edgeOf`, `icon`: ghim tab, lịch sử bố cục, workspace và nhóm cạnh trên Dockview.
- `dom.js:h`, `time`: dựng DOM và ghi ngày giờ.
- `theme.mjs:initTheme`, `normalizePref`, `resolveTheme`, `THEME_KEY`, `PREFS`: giao diện sáng, tối, theo hệ thống.
- `slug.mjs:slugOf`: sinh id và slug VI từ tên.
- `overlay.js`: nạp vào iframe xem trước, nói chuyện với `window.parent.TTPreview` (chọn block, viền hover); chuyển phím kèm Ctrl hoặc Alt lên bảng phím của editor (`app/keymap.ts`).
- Thư mục con: [./ui/README.md](./ui/README.md) (token và bộ phận giao diện dùng chung), [./app/README.md](./app/README.md) (khung trang React), [./panels/README.md](./panels/README.md) (panel dock), [./ops/README.md](./ops/README.md) (panel Tài khoản), [./dock/README.md](./dock/README.md) (logic của bố cục mới, chưa nối vào editor).

## Invariants

- Chữ vào DOM qua `h()` hoặc text node, không dùng `innerHTML` cho nội dung (`dock-tools.js:icon` chỉ chèn path SVG nội bộ).
- Mọi lệnh server đi qua `api.js:call`; không gọi `fetch` thẳng tới API admin.
- Bundle chỉ chứa file của `src/admin/`, `src/cms/`, danh sách module thuần của `src/site/advertising-products/` và `scripts/site/` ghi trong `build-admin.mjs`, gói `dockview`, `dockview-core`, và `react`, `react-dom`, `scheduler` lấy từ kho `node_modules/.pnpm/`; file khác, hoặc hai bản `dockview-core` hay `react`, làm build dừng (`bundleInputErrors`).
- Không import vào bản build public: `src/site/` không nạp code ở đây.

- Mã màu chỉ nằm trong `ui/tokens.css`; CSS và component khác dùng `var(--...)` (`tests/admin/admin-colors.test.mjs`).

## Side Effects

- Gọi admin API; ghi `localStorage` với tiền tố `tt-cms-` (bản nháp, bố cục, theme, bản ghi mở cuối).
- Tải stylesheet Dockview (`vendor/dockview/dockview.css`) và script `head-inline.js` của site vào trang; Dockview JS nằm trong bundle.

## Verification

- Run: `node --test tests/admin/*.test.mjs` (unit `slug`, `theme`, `keymap`, `store`, `panel`, `preview-parity`, `dock-model`, `tokens`, `admin-colors`). `node tests/admin/ui-kit.e2e.mjs` kiểm bộ phận dùng chung, không cần build. Các file `tests/admin/*.e2e.mjs` chạy riêng bằng `node`, cần `pnpm cms:build` trước, rồi `pnpm qa:admin` (mỗi e2e tự chạy Worker local).
