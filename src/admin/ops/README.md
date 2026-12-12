# Panel vận hành của editor

## Overview

Panel dành cho chủ CMS: Tài khoản, nơi owner thêm người bằng email, đổi vai trò, khóa hoặc mở lại. Spec sở hữu: [cms-editor-ops.md](../../../docs/designs/cms/cms-editor-ops.md) (R6); phần phiên và đăng xuất theo [cms-account.md](../../../docs/designs/cms/cms-account.md).

## Interface

- `accounts.js:mountAccounts(root, { toast })`: dựng panel Tài khoản; gọi các lệnh `account-*` của [src/worker/commands](../../worker/commands/README.md) qua `../api.js`; trả `false` khi server từ chối (staff, 403) để editor bỏ panel khỏi menu.

## Invariants

- Email chỉ hiển thị trong panel này; không ghi vào `localStorage` hay bố cục dock.
- Quyền thật do Worker kiểm tra (lệnh `owner: true`); panel chỉ ẩn giao diện với staff.

## Side Effects

- Đổi tài khoản trên server, và qua đó danh sách email của chính sách Cloudflare Access.

## Verification

- Run: `node tests/admin/accounts.e2e.mjs` (cần `node scripts/cms/build-admin.mjs` và server preview trước; xem đầu file test).

## Chú thích thuật ngữ

- **Owner, staff**: hai vai trò tài khoản CMS; CMS chỉ có một owner.
- **Access policy**: danh sách email được Cloudflare Access cho vào CMS.
