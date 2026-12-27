# Panel vận hành của editor

## Overview

Việc vận hành: Tài khoản (owner thêm người bằng email, đổi vai trò, khóa hoặc mở lại), phát hành lên site chính, quay về bản trước. Spec sở hữu: [cms-editor-ops.md](../../../docs/designs/cms/cms-editor-ops.md) (R2, R3, R6); phần phiên và đăng xuất theo [cms-account.md](../../../docs/designs/cms/cms-account.md).

## Interface

- `accounts.js:mountAccounts(root, { toast })`: dựng nội dung phần Tài khoản; gọi các lệnh `account-*` của [src/worker/commands](../../worker/commands/README.md) qua `../api.js`; server từ chối (staff, 403) thì không vẽ gì. `ROLES`: tên tiếng Việt của vai trò. Panel Cài đặt (`../panels/settings/`) chỉ gọi nó cho owner.
- `Release.tsx:ReleaseButton({ size })`: nút "Phát hành" kèm hộp thoại (R2), dùng ở thanh trên và panel Trạng thái.
- `Rollback.tsx:Rollback`, `Paused`: hai danh sách quay về bản trước và lời báo tạm dừng (R3), nằm trong panel Trạng thái.

## Invariants

- Email chỉ hiển thị trong panel này; không ghi vào `localStorage` hay bố cục dock.
- Quyền thật do Worker kiểm tra (lệnh `owner: true`); panel chỉ ẩn giao diện với staff.

## Side Effects

- `Release.tsx`, `Rollback.tsx` gọi `release`, `rollback`, `resume-publish`: Worker gửi workflow GitHub đổi staging hoặc site chính.
- Đổi tài khoản trên server, và qua đó danh sách email của chính sách Cloudflare Access.

## Verification

- Run: `node tests/admin/accounts.e2e.mjs` (cần `pnpm cms:build` trước; test tự chạy Worker local).
