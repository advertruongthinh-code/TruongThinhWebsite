# src/staging-hud Blueprint

## System Overview

HUD trên staging.truongthinhads.vn: cho biết staging khác site chính ở đâu. Hành vi, dữ liệu và ranh giới ở spec [CMS HUD trên trang staging](../../docs/designs/cms/cms-staging-hud.md).

- `scripts/site/staging-hud.mjs` gom `main.ts` thành `staging-hud.js` và chèn thẻ nạp vào `<head>` của mỗi trang, chỉ khi `TT_STAGING_HUD=1`. `deploy-demo.yml` đặt biến này cho đích staging; bản dựng production không có HUD.
- HUD đọc `staging-diff.json` do `scripts/cms/staging-diff.mjs` ghi lúc dựng; không gọi CMS.

## Local Interface & Invariants

| File | Vai trò |
| --- | --- |
| `main.ts` | Đọc dữ liệu, vẽ thẻ "Hiện HUD" và bảng hai tab trong shadow root, nhớ trạng thái ở `localStorage` `tt-staging-hud`; tính lại "Trang này" khi DOM của trang đổi |
| `marks.ts` | Khung và nhãn trên card, nhãn của trang: một stylesheet gắn vào `document.adoptedStyleSheets`, không thêm phần tử hay thuộc tính |
| `hud.css` | Theme tối riêng của HUD, khai báo một lần; esbuild nạp thành chuỗi |

- Không import `src/worker`, `src/admin`, `src/db` (`pnpm qa:docs` chặn).
- Chữ lấy từ dữ liệu chỉ vào trang bằng text node, không bằng `innerHTML`.
- HUD thêm vào trang đúng một phần tử `[data-staging-hud]`, đặt cuối `body`, ngoài vùng Barba thay khi chuyển trang.

## Verification

- Kiểm kiểu: `pnpm cms:typecheck`.
- Trình duyệt: bộ `staging-hud` (`tests/site/staging-hud.e2e.mjs`).
- Không lọt sang production: `tests/tooling/live-output-clean.test.mjs`.
- Xem bản chạy: `TT_STAGING_HUD=1 pnpm prepare:site && node scripts/cms/staging-diff.mjs && node scripts/tooling/serve-static-parity.mjs --port 8787`.
