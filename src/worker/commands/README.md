# Lệnh admin API của CMS

## Overview

Mỗi file là một lệnh của admin API, phục vụ tại `/api/admin/<tên-file-không-đuôi>`. `src/worker/router.mjs:COMMANDS` là bảng đăng ký; lệnh chưa có trong bảng thì trả 404. Spec sở hữu: [cms.md](../../../docs/designs/cms/cms.md); các lệnh về tài khoản, phiên, nháp và cài đặt theo [cms-account.md](../../../docs/designs/cms/cms-account.md).

## Interface

Mỗi file `export default` một object `{ method, run(request, env, ctx, actor, url), ...cờ }`. Cờ do router đọc: `owner` (chỉ owner), `service` (chỉ service token của bản dựng), `upload` (body là file, không cần JSON), `quiet` (429 không ghi audit), `client` (bắt buộc header `X-CMS-Client`), `anyPlace` (chạy dù tài khoản đang mở ở nơi khác).

- Bản ghi: `list`, `get`, `create`, `save`, `trash`, `restore`, `purge` (owner), `reorder`, `context`.
- Media: `upload-media` (upload), `update-media`, `media-list`, `media-file`, `media-original` (service), `retry-variant`.
- Xuất bản: `build-status`, `rebuild`, `rollback` (owner), `resume-publish` (owner), `snapshot` (service, phân trang).
- Tài khoản và phiên: `whoami`, `account-list`, `account-add`, `account-update`, `account-delete` (đều owner), `account-signout` (`anyPlace`), `claim` và `presence` (`client`, `anyPlace`), `prefs-set`, `draft-put`, `draft-list`, `draft-delete`.
- Nhật ký: `audit-log`.
- Export dùng lại: `account-add.mjs:EMAIL`, `ROLES`; `build-status.mjs:readDeployments`, `isStagingBehind`; `draft-put.mjs:draftTarget`; `reorder.mjs:REORDER_TYPES`; `save.mjs:writeStatements`, `prepare`; `snapshot.mjs:PAGE_SIZE`, `LIVE_DATA_SQL`.

## Invariants

- Lệnh không tự kiểm danh tính, Origin, giới hạn tần suất hay "một nơi soạn một tài khoản": router làm trước khi gọi `run`. Lệnh chỉ làm nghiệp vụ và ném `HttpError` để trả lỗi.
- Ghi bản ghi là một batch D1 có điều kiện: các câu lệnh sau `UPDATE` đầu gắn `records.mjs:guard` nên chỉ ghi khi `UPDATE` đó đã ghi (xem `save.mjs:writeStatements`).
- Lệnh ghi bản ghi không gửi dispatch dựng site: chỉ đặt `build_wanted` (`dispatch.mjs:wantBuildStatement`), Cron gửi workflow `ci.yml`. Ngoại lệ là dựng tay (`rebuild`, `resume-publish`); `rollback` gửi `rollback.yml`. Việc tạo variant ảnh/video (`dispatchVariants`, workflow `cms-variants.yml`) do `save`, `create`, `update-media`, `upload-media`, `retry-variant` gửi qua `ctx.waitUntil`.
- Lệnh `snapshot` đọc JSON dạng chuỗi và ghép lại, không parse, để nằm trong giới hạn CPU của Workers Free; `context` làm tương tự.
- Thứ tự ghi tài khoản: `account-add`, `account-delete` và mở lại khóa trong `account-update` ghi Access policy trước, D1 sau; khóa trong `account-update` và `account-signout` ghi D1 trước rồi mới gọi Access (lỗi Access hoặc revoke được báo bằng `accessSynced: false` hoặc 502, xem đầu từng file).

## Side Effects

- Đọc và ghi D1 (`records`, `versions`, `variants`, `record_media`, `slug_history`, `settings`, `accounts`, `account_session`, `account_prefs`, `drafts`, `audit_log`).
- `upload-media` ghi vào bucket R2 `MEDIA_ORIGINALS`; `media-file`, `media-original` đọc từ đó.
- `account-*` gọi API Cloudflare Access; `rebuild`, `resume-publish`, `rollback`, `retry-variant` kích hoạt workflow GitHub Actions; `build-status` đọc dấu triển khai từ bucket `MEDIA_PUBLIC` (tiền tố `deploys/`) và các lần chạy CI từ GitHub.

## Verification

- Run: `pnpm qa:worker`

## Chú thích thuật ngữ

- **Actor**: người (email và vai trò) hoặc service token đã qua kiểm tra Access của một request.
- **Service token**: khóa máy-với-máy của Cloudflare Access, bản dựng site dùng để đọc `snapshot` và `media-original`.
- **Audit row**: một dòng `audit_log` ghi lại lệnh ghi hoặc lần bị từ chối.
- **Batch D1**: nhiều câu SQL chạy trong một lần gọi, thành công hoặc thất bại cùng nhau.
