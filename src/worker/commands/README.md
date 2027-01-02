# Lệnh admin API của CMS

## Overview

Mỗi file là một lệnh của admin API, phục vụ tại `/api/admin/<tên-file-không-đuôi>`. `src/worker/router.ts:COMMANDS` là bảng đăng ký; lệnh chưa có trong bảng thì trả 404. Spec sở hữu: [cms.md](../../../docs/designs/cms/cms.md); các lệnh về tài khoản, phiên, nháp và cài đặt theo [cms-account.md](../../../docs/designs/cms/cms-account.md).

## Interface

Mỗi file `export default` một object `{ method, run(request, env, ctx, actor, url), ...cờ } satisfies Command` (`../command.ts`), nên tham số của `run` tự có kiểu. Cờ do router đọc: `owner` (chỉ owner), `service` (chỉ service token của bản dựng), `upload` (body là file, không cần JSON), `quiet` (429 không ghi audit), `client` (bắt buộc header `X-CMS-Client`), `anyPlace` (chạy dù tài khoản đang mở ở nơi khác).

- Bản ghi: `list` (kèm ảnh của ảnh hero và logo), `get`, `create`, `save`, `trash`, `restore` (bản đã đăng không còn qua luật lúc lưu thì về nháp, trả `missing`), `purge` (owner), `reorder`, `taxonomy` (cụm và sản phẩm quảng cáo, không qua nháp), `context` (kèm nơi dùng media và card của nhóm Advertising).
- Media: `upload-media` (upload), `update-media`, `media-list`, `media-search` (`asks`: hỏi model, không ghi gì), `media-file`, `media-original` (service), `retry-variant`.
- Xuất bản: `build-status`, `rebuild`, `release` (nhân viên chỉ `scope: "content"`, lệnh tự kiểm), `release-changes`, `rollback` (owner), `resume-publish` (owner), `snapshot` (service, phân trang; `?part=changes` trả thay đổi giữa hai bản chụp cho HUD của staging, `?part=media` trả mọi ảnh cho chỉ mục tìm media).
- Tài khoản và phiên: `whoami`, `account-list`, `account-add`, `account-update`, `account-delete` (đều owner), `account-signout` (`anyPlace`), `claim` và `presence` (`client`, `anyPlace`), `prefs-set`, `viewport-profiles-set` (owner; profile màn hình, đọc ở `whoami`), `draft-put`, `draft-list`, `draft-delete`. `presence` nhận thêm `watch` (các bản ghi trang đang mở) và trả `editing` (người khác đang sửa, chỉ tên trước @) cùng `versions` ([cms-presence.md](../../../docs/designs/cms/cms-presence.md) R1).
- Nhật ký: `audit-log`.
- Export dùng lại: `account-add.ts:EMAIL`, `ROLES`; `build-status.ts:readMarkers`; `draft-put.ts:draftTarget`; `draft-delete.ts:dropDraft`; `reorder.ts:REORDER_TYPES`; `save.ts:writeStatements`, `prepare`; `snapshot.ts:PAGE_SIZE`, `LIVE_DATA_SQL`.

## Invariants

- Lệnh không tự kiểm danh tính, Origin, giới hạn tần suất hay "một nơi soạn một tài khoản": router làm trước khi gọi `run`. Lệnh chỉ làm nghiệp vụ và ném `HttpError` để trả lỗi.
- Ghi bản ghi là một batch D1 có điều kiện: các câu lệnh sau `UPDATE` đầu gắn `records.ts:guard` nên chỉ ghi khi `UPDATE` đó đã ghi (xem `save.ts:writeStatements`).
- `save` và `draft-delete` có `draft` `{ rev, puts }` thì chỉ xóa đúng nháp mà trang biết; lệnh tới muộn không xóa nháp mới hơn.
- Lệnh ghi bản ghi không gửi dispatch dựng site: chỉ đặt `build_wanted` (`dispatch.ts:wantBuildStatement`), Cron gửi workflow `ci.yml`. Ngoại lệ là dựng tay (`rebuild`, `resume-publish`); `rollback` gửi `rollback.yml`, `release` gửi `release.yml`.
- `purge` một media xóa luôn file public của nó trong `MEDIA_PUBLIC` qua `../public-files.ts`; dòng `variants` ở lại với `error` `purge` để Cron xóa nốt.
- `release` và `build-status` lấy lý do chặn từ cùng hàm `../release.ts:releaseBlock`. `settings.live_job` là khóa chung của mọi việc làm đổi site chính: `release` và `rollback` đích `production` chỉ ghi nó qua `../release.ts:startLiveJob` (câu có điều kiện "còn đúng giá trị đã đọc").
- Việc tạo variant ảnh/video (`dispatchVariants`, workflow `cms-variants.yml`) do `save`, `create`, `update-media`, `upload-media`, `retry-variant` gửi qua `ctx.waitUntil`.
- Lệnh `snapshot` đọc JSON dạng chuỗi và ghép lại, không parse, để nằm trong giới hạn CPU của Workers Free; `context` làm tương tự.
- Thứ tự ghi tài khoản: `account-add`, `account-delete` và mở lại khóa trong `account-update` ghi Access policy trước, D1 sau; khóa trong `account-update` và `account-signout` ghi D1 trước rồi mới gọi Access (lỗi Access hoặc revoke được báo bằng `accessSynced: false` hoặc 502, xem đầu từng file; khóa lỗi còn nằm trong `accessDrift` của `account-list`).

## Side Effects

- Đọc và ghi D1 (`records`, `versions`, `variants`, `record_media`, `slug_history`, `settings`, `accounts`, `account_session`, `account_prefs`, `drafts`, `audit_log`).
- `upload-media` ghi vào bucket R2 `MEDIA_ORIGINALS`, logo SVG ghi thêm bản public vào `MEDIA_PUBLIC`; `media-file`, `media-original` đọc từ đó; `media-file` có `small` đọc bản 480px trong `MEDIA_PUBLIC`.
- `account-*` gọi API Cloudflare Access; `rebuild`, `resume-publish`, `rollback`, `release`, `retry-variant` kích hoạt workflow GitHub Actions; `build-status` đọc dấu từ bucket `MEDIA_PUBLIC` (tiền tố `deploys/`, `releases/`) và các lần chạy từ GitHub; `build-status`, `release`, `release-changes` đọc `build-info.json` của hai Worker site.

## Verification

- Run: `pnpm qa:worker`
