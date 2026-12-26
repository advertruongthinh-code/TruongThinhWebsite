# Panel vận hành của editor

## Overview

Panel dành cho chủ CMS: Tài khoản, nơi owner thêm người bằng email, đổi vai trò, khóa hoặc mở lại. Spec sở hữu: [cms-editor-ops.md](../../../docs/designs/cms/cms-editor-ops.md) (R6); phần phiên và đăng xuất theo [cms-account.md](../../../docs/designs/cms/cms-account.md).

## Interface

- `accounts.js:mountAccounts(root, { toast })`: dựng nội dung phần Tài khoản; gọi các lệnh `account-*` của [src/worker/commands](../../worker/commands/README.md) qua `../api.js`; server từ chối (staff, 403) thì không vẽ gì. `ROLES`: tên tiếng Việt của vai trò. Panel Cài đặt (`../panels/settings/`) chỉ gọi nó cho owner.

## Invariants

- Email chỉ hiển thị trong panel này; không ghi vào `localStorage` hay bố cục dock.
- Quyền thật do Worker kiểm tra (lệnh `owner: true`); panel chỉ ẩn giao diện với staff.

## Side Effects

- Đổi tài khoản trên server, và qua đó danh sách email của chính sách Cloudflare Access.

## Verification

- Run: `node tests/admin/accounts.e2e.mjs` (cần `pnpm cms:build` trước; test tự chạy Worker local).
