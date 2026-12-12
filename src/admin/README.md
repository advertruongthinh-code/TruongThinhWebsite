# Giao diện admin của CMS

## Overview

Giao diện trình duyệt của CMS (editor dạng dock). File ở đây là asset tĩnh do Worker phục vụ qua binding `ASSETS`; `scripts/cms/build-admin.mjs` ghép chúng với bản sao site vào `.admin-output` cùng các module thuần của `src/cms` (đặt dưới `admin/lib/`). Spec sở hữu: [cms-editor.md](../../docs/designs/cms/cms-editor.md); dock theo [cms-dock.md](../../docs/designs/cms/cms-dock.md).

## Interface

Trang vào: `index.html` (editor, script `editor.js`), `records.html` (trang CRUD tạm, `records.js`), `status.html` (trang vận hành, `status.js`).

- `api.js:call(command, { query, body, upload })`: gọi `/api/admin/<lệnh>`, không bao giờ throw, trả `{ status, error, data }`; `SESSION_EVENT` và `MESSAGES` cho phiên Access hết hạn.
- `state.js:state`, `setOpen`, `lastOpen`, `hasDraft`, `selectBlock`: trạng thái chung (người dùng, bản ghi đang mở, block chọn).
- `drafts.js:session`: phiên nháp duy nhất của editor (logic ở `src/cms/draft-session.mjs`), kèm `draftKey`, `listDrafts`, `DRAFT_PREFIX`.
- `site-context.js:loadContext`, `refreshContext`, `loadContact`, `loadFrame`, `loadHeadInline`, `loadRepoFiles`, `validationContext`: dữ liệu preview và kiểm tra, có cache.
- `dock-tools.js:dockOptions`, `setupDockTools`, `EDGES`, `EDGE_SIZE`, `WORKSPACE_MIN`, `edgeOf`, `icon`: ghim tab, lịch sử bố cục, workspace và nhóm cạnh trên Dockview.
- `dom.js:h`, `time`, `toast`: dựng DOM và thông báo.
- `theme.mjs:initTheme`, `normalizePref`, `resolveTheme`, `THEME_KEY`, `PREFS`: giao diện sáng, tối, theo hệ thống.
- `slug.mjs:slugOf`: sinh id và slug VI từ tên.
- `overlay.js`: nạp vào iframe xem trước, nói chuyện với `window.parent.TTPreview` (chọn block, viền hover).
- Thư mục con: [./panels/README.md](./panels/README.md) (panel dock), [./ops/README.md](./ops/README.md) (panel Tài khoản).

## Invariants

- Chữ vào DOM qua `h()` hoặc text node, không dùng `innerHTML` cho nội dung (`dock-tools.js:icon` chỉ chèn path SVG nội bộ).
- Mọi lệnh server đi qua `api.js:call`; không gọi `fetch` thẳng tới API admin.
- Module import từ `./lib/src/cms/...` chỉ là module thuần, quan hệ import đều là đường dẫn tương đối (`build-admin.mjs` từ chối import không tương đối).
- Không import vào bản build public: `src/site/` không nạp code ở đây.

## Side Effects

- Gọi admin API; ghi `localStorage` với tiền tố `tt-cms-` (bản nháp, bố cục, theme, bản ghi mở cuối).
- Tải Dockview và script `head-inline.js` của site vào trang.

## Verification

- Run: `node --test tests/admin/*.test.mjs` (unit `slug`, `theme`, `preview-parity`). Các file `tests/admin/*.e2e.mjs` chạy riêng bằng `node`, cần `node scripts/cms/build-admin.mjs` và server preview trước (xem đầu từng file).

## Chú thích thuật ngữ

- **Dockview**: thư viện bố cục panel kéo thả mà editor dùng.
- **Phiên nháp**: bản chỉnh sửa chưa lưu của bản ghi đang mở, giữ trong trình duyệt.
- **ASSETS**: binding Worker phục vụ file tĩnh trong `.admin-output`.
- **Xem trước (preview)**: trang bài hiển thị đúng như bản dựng, trong iframe.
