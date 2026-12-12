# Migrations D1 của CMS

## Overview

Lược đồ D1 `truong-thinh-cms` của CMS, viết thành các file SQL đánh số tăng dần. Wrangler áp chúng qua `migrations_dir = "src/db/migrations"` trong `wrangler.toml`. Spec sở hữu: [cms-data.md](../../../docs/designs/cms/cms-data.md); phần phiên, cài đặt và nháp của tài khoản theo [cms-account.md](../../../docs/designs/cms/cms-account.md).

## Interface

Bảng theo từng migration (mọi bảng là `STRICT`):

- `0001_cms.sql`: `accounts`, `records` (khóa `(type, id)`), `versions`, `variants`, `record_media`, `slug_history`, `audit_log`, `settings`. Chỉ mục duy nhất `records_slug_vi` và `records_slug_en` bỏ qua bản ghi `trashed`.
- `0002_en_missing.sql`: cột `records.en_missing`.
- `0003_account_settings.sql`: `account_session`, `account_prefs`, `drafts`.

## Invariants

- Chỉ thêm migration mới, không sửa file đã áp. `0003_account_settings.sql` chỉ thêm bảng để Worker cũ chạy lại được sau khi rollback.
- Email luôn chữ thường (`CHECK (email = lower(email))` ở `accounts`, `account_session`, `account_prefs`, `drafts`).
- `records.data` là JSON hợp lệ (`json_valid`); `records.status` chỉ nhận `draft`, `published`, `trashed`; `accounts.role` chỉ nhận `owner`, `staff`.
- Bảng phiên và nháp tính thời gian bằng giây Unix, so được với `iat` của Access JWT.
- Tên bảng và cột là hợp đồng với câu lệnh SQL trong [src/worker](../../worker/README.md); đổi tên thì sửa code và test cùng PR.

## Side Effects

- Áp migration làm đổi lược đồ của D1 thật. Workflow `deploy-admin` không áp migration (token CI không có quyền D1); migration được áp tay ở một cổng duyệt, agent không áp.

## Verification

- Run: `pnpm qa:worker` (test của Worker nạp mọi file `.sql` ở đây vào D1 giả, xem `tests/worker/d1-fake.mjs` và `tests/worker/schema.test.mjs`).

## Chú thích thuật ngữ

- **D1**: cơ sở dữ liệu SQLite do Cloudflare quản lý, dùng làm kho dữ liệu của CMS.
- **STRICT**: chế độ bảng SQLite kiểm kiểu cột chặt.
- **Migration**: một file SQL đánh số, áp đúng một lần theo thứ tự để đưa lược đồ lên phiên bản mới.
- **Trashed**: trạng thái bản ghi đã chuyển vào thùng rác, chưa xóa hẳn.
