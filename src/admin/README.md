# Giao diện admin của CMS

## Overview

Giao diện trình duyệt của CMS (editor dạng dock). `scripts/cms/build-admin.mjs` gom `main.ts` và mọi module nó import (kể cả `src/cms`, gói `dockview`, `react`, `react-dom`) bằng esbuild thành `admin/app.js`, gom `editor.css` cùng các file `ui/*.css` nó `@import` thành `admin/editor.css`, chép các file tĩnh (`page-editor.css`, `overlay.*`, `records.*`, `status.*`) rồi ghép với bản sao site vào `.admin-output`; Worker phục vụ thư mục đó qua binding `ASSETS`. Spec sở hữu: [cms-editor.md](../../docs/designs/cms/cms-editor.md); dock theo [cms-layout.md](../../docs/designs/cms/cms-layout.md).

## Interface

Trang vào: `index.html` (editor, nạp bundle `app.js` có entry `main.ts`, entry này import `app/main.tsx`; React vẽ khung trang vào `#app`), `records.html` (trang CRUD tạm, `records.js`), `status.html` (trang vận hành, `status.js`). Cửa sổ rời mở khung trống `preview.html` của xem trước (`dock/popout.ts`).

- `api.js:call(command, { query, body, upload, quiet, keepalive })`: gọi `/api/admin/<lệnh>`, không bao giờ throw, trả `{ status, error, data }`; `quiet`: lỗi phiên của lệnh đó không báo `SESSION_EVENT`; `keepalive`: gửi xong cả khi trang đã đóng; `setClient(id)`: id gửi trong header `X-CMS-Client` của mọi lệnh. `SESSION_EVENT` báo trang không còn dùng được, `detail` là `session` (phiên Access hết hạn), `signed-out` (bị đá phiên) hoặc `moved` (CMS mở ở nơi khác); `MESSAGES`: câu cho người dùng.
- `state.js:state`, `setOpen`, `lastOpen`: trạng thái chung (người dùng, bản ghi đang mở, chỗ đang chọn). `select(place, { by, focus })`: chọn một chỗ (`src/cms/place.ts`), sự kiện `place` báo cho trang và Thuộc tính; `by` là bên vừa chọn, bên đó đứng yên; `placeAt(at)`: chỗ mà một bản ghi còn nhớ. Từ nơi khác tới một chỗ thì gọi `app/record.ts:goTo`.
- `drafts.js:session`: phiên nháp của bài đang làm; mỗi bài đang mở có một phiên (`app/open-records.ts`, logic ở `src/cms/draft-session.ts`); `drafts`: nháp của tài khoản trên máy và trên server (`app/draft-sync.ts`); `loadDrafts`: đọc lại danh sách từ server.
- `site-context.js:loadContext` (cũng đặt cụm và sản phẩm quảng cáo của trang này, sự kiện `taxonomy` trên `state`), `refreshContext` (sự kiện `context`), `taxonomyVersion`, `adoptTaxonomy`, `loadFrame`, `loadStandardPage`, `loadHeroOrder`, `loadAdvertising`, `loadHeadInline`, `loadRepoFiles`, `validationContext`: dữ liệu preview và kiểm tra, có cache; `validationContext` có cả nơi dùng ảnh và nhóm Advertising, nên panel báo thiếu giống lúc lưu.
- `dom.js:h`, `time`, `shortTime`: dựng DOM, ghi ngày giờ đủ, và ghi ngắn cho một dòng (giờ của hôm nay, ngày của ngày khác).
- `theme.mjs:initTheme`, `normalizePref`, `resolveTheme`, `THEME_KEY`, `PREFS`: giao diện sáng, tối, theo hệ thống.
- `slug.mjs:slugOf`: sinh id và slug VI từ tên.
- `overlay.js`: nạp vào iframe xem trước, nói chuyện với `window.parent.TTPreview` (chọn chỗ, viền hover; tìm chỗ theo `data-block-index`, `data-place`, `data-slot`, và `data-part` cho ảnh hero, dải công trình, logo trên trang chứa chúng); mở sẵn menu toàn màn hình khi bản ghi Menu đang mở (`openMenu`); chữ có `data-text` hoặc slot chữ thì thành ô sửa tại chỗ (`type`, `stopTyping`), node của site chỉ trở lại khi khung nhận bản dựng mới (`settle`); trang card chỉ báo sẵn sàng khi script của site đã vẽ xong, và mỗi lúc có một ảnh (`data-media-ids`); `goneUp`, `topOf` cho bản đồ trang biết trang đã cuộn bao nhiêu và chỗ nào nằm ở đâu; chuyển phím kèm Ctrl hoặc Alt, và phím một chữ khi không ở ô gõ chữ, lên bảng phím của editor (`app/keymap.ts`).
- Thư mục con: [./canvas/README.md](./canvas/README.md) (canvas xem thử nhiều cỡ màn hình), [./ui/README.md](./ui/README.md) (token và bộ phận giao diện dùng chung), [./app/README.md](./app/README.md) (khung trang React), [./panels/README.md](./panels/README.md) (panel dock), [./media/README.md](./media/README.md) (panel Thư viện media), [./ops/README.md](./ops/README.md) (phần Tài khoản của panel Cài đặt), [./dock/README.md](./dock/README.md) (dock và bố cục).

## Invariants

- Chữ vào DOM qua `h()` hoặc text node, không dùng `innerHTML` cho nội dung.
- Mọi lệnh server đi qua `api.js:call`; không gọi `fetch` thẳng tới API admin.
- Bundle chỉ chứa file của `src/admin/`, `src/cms/`, danh sách module thuần của `src/site/advertising-products/` và `scripts/site/` ghi trong `build-admin.mjs`, gói `dockview`, `dockview-core`, và `react`, `react-dom`, `scheduler` lấy từ kho `node_modules/.pnpm/`; file khác, hoặc hai bản `dockview-core` hay `react`, làm build dừng (`bundleInputErrors`).
- Không import vào bản build public: `src/site/` không nạp code ở đây.

- Mã màu chỉ nằm trong `ui/tokens.css`; CSS và component khác dùng `var(--...)` (`tests/admin/admin-colors.test.mjs`).

## Side Effects

- Gọi admin API; ghi `localStorage` với tiền tố `tt-cms-` (bản nháp, theme, bản ghi mở cuối) và `sessionStorage` `tt-cms-client`. Đăng xuất xóa mọi khóa có tiền tố đó trừ nháp không thuộc tài khoản đang đăng xuất, nên khóa mới phải dùng nó.
- Tải stylesheet Dockview (`vendor/dockview/dockview.css`) và script `head-inline.js` của site vào trang; Dockview JS nằm trong bundle.

## Verification

- Run: `node --test tests/admin/*.test.mjs` (unit `slug`, `theme`, `keymap`, `store`, `session`, `presence`, `prefs`, `panel`, `preview-parity`, `dock-model`, `tokens`, `admin-colors`). `node tests/admin/ui-kit.e2e.mjs` kiểm bộ phận dùng chung, không cần build. Các file `tests/admin/*.e2e.mjs` chạy riêng bằng `node`, cần `pnpm cms:build` trước, rồi `pnpm qa:admin` (mỗi e2e tự chạy Worker local).
