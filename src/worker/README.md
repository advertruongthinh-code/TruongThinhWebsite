# CMS Blueprint

## System Overview

CMS của site Trường Thịnh là một Cloudflare Worker riêng (`truong-thinh-admin`, `wrangler.toml`) chạy tại `cms.truongthinhads.vn` sau Cloudflare Access. Nó phục vụ giao diện admin như asset tĩnh (binding `ASSETS`) và chỉ xử lý `/api/admin/*` (`run_worker_first`). Dữ liệu nằm trong D1 `truong-thinh-cms` (binding `DB`); file gốc của media nằm trong R2 `MEDIA_ORIGINALS`, bản đã xử lý trong `MEDIA_PUBLIC`. Site tĩnh công khai được xuất bản bằng cách dựng lại từ snapshot trong GitHub Actions: Worker chỉ gửi `workflow_dispatch`, không đẩy file lên site. Trang public không bao giờ import code CMS (`qa:docs` chặn `src/site/` import code CMS).

Spec sở hữu: [cms.md](../../docs/designs/cms/cms.md); dữ liệu và đường xuất bản: [cms-data.md](../../docs/designs/cms/cms-data.md); tài khoản và phiên: [cms-account.md](../../docs/designs/cms/cms-account.md); mục lục: [SITEMAP.md](../../docs/designs/cms/SITEMAP.md).

```text
Trình duyệt --Access--> Worker (router.mjs) --> commands/* --> D1, R2
                          |                          |
                          |                          +--> GitHub Actions (workflow_dispatch)
                          +-- Cron mỗi phút (cron.mjs): build, variants, backup, dọn dẹp
Bản dựng CI --service token--> /api/admin/snapshot, /api/admin/media-original
```

## Local Interface & Invariants

Entry: `index.js` xuất `{ fetch, scheduled }`, chuyển tới `router.mjs:route` và `cron.mjs:runCron`.

- `router.mjs:route`, `COMMANDS`: bảng lệnh và đường kiểm tra chung. Thứ tự cố định: đường không phải `/api/admin/` trả asset; lệnh lạ 404; `auth.mjs:requireActor` (403 hoặc 401 `signed-out`); khớp người hay service với cờ `service` của lệnh; method; với lệnh ghi: Origin, `Content-Type` JSON, rate limit (`ADMIN_WRITE_LIMIT`, `ADMIN_UPLOAD_LIMIT`), header `X-CMS-Client` và "một nơi soạn một tài khoản"; cờ `owner`; rồi mới `run`.
- `auth.mjs`: `requireActor`, `verifyAccessJwt`, `hasAllowedOrigin`, `bootstrapOwner` (chèn owner đầu tiên khi `accounts` còn trống).
- `access.mjs`: `readPolicyEmails`, `writePolicyEmails`, `addPolicyEmail`, `removePolicyEmail`, `revokeUser`, `checkAccessDrift` (đồng bộ chính sách Access với bảng `accounts`).
- `session.mjs`: `clientOf`, `alive`, `activeOf`, `readSession`, `retryRevokes`, `LEASE_SECONDS`.
- `http.mjs`: `json`, `HttpError`, `readJson`, `isPlainObject`, `auditStatement`.
- `records.mjs`: `loadContext`, `validationContext`, `guard`, `contentRevStatement`, `slugStatements`, `trashRefusal`, `FIXED_TYPES`.
- `media.mjs`: `MAX_UPLOAD_BYTES`, `MAX_VIDEO_BYTES`, `sniff`, `nextMediaId`, `patchAlt`, `originalResponse`.
- `dispatch.mjs`: `dispatchWorkflow`, `dispatchBuild`, `dispatchVariants`, `wantBuildStatement`, `flushBuild`, `cronStale`.
- `variants.mjs:settleVariants`: đánh dấu variant `ready` hoặc `error` theo `manifest.json` trong `MEDIA_PUBLIC`.
- `backup.mjs`: `exportDatabase`, `exportIfMissing`, `pruneBackups`, `latestBackupAt`; bản dump nằm dưới `backups/d1/` của `MEDIA_ORIGINALS`.
- `cron.mjs:runCron`: một trigger `* * * * *`; các việc hằng ngày chọn theo giờ UTC (bảng ở đầu file).

Cấu hình đọc từ `env`: binding trong `wrangler.toml` (`DB`, `MEDIA_ORIGINALS`, `MEDIA_PUBLIC`, `ASSETS`, hai `ratelimits`), biến `[vars]` (`D1_DATABASE_ID`, `ACCESS_POLICY_ID`, `ADMIN_ORIGIN`, `STAGING_ORIGIN_PUBLIC`) và secret (`ACCESS_AUD`, `ACCESS_SERVICE_AUD`, `ACCESS_TEAM_DOMAIN`, `ACCESS_API_TOKEN`, `SERVICE_TOKEN_CLIENT_ID`, `CF_ACCOUNT_ID`, `D1_EXPORT_TOKEN`, `GITHUB_ACTIONS_TOKEN`, `CMS_BOOTSTRAP_OWNER`). `CMS_LOCAL_ADMIN_EMAIL` chỉ dùng cho `pnpm cms:dev` trên host loopback.

Invariants của lớp này:

- Mọi lệnh không phải GET bị router từ chối đều ghi một dòng `audit_log`, trừ 429 của lệnh `quiet` và 401 của phiên đã bị đăng xuất; dòng audit khi thành công do từng lệnh tự ghi.
- Lệnh service (`snapshot`, `media-original`) chỉ nhận service token qua GET; người dùng không gọi được, và ngược lại.
- Dump D1 chứa email tài khoản: mọi handler hoặc việc dọn dẹp trên `MEDIA_ORIGINALS` phải tránh khóa `backups/`, không phục vụ hay xóa chúng.
- Rollback và dựng site chạy trong GitHub Actions: Worker chỉ gửi dispatch, token triển khai Cloudflare nằm ở GitHub (`commands/rollback.mjs`).

## Subdirectories & System Boundaries

- commands: [./commands/README.md](./commands/README.md) - từng lệnh của admin API và cờ router đọc.
- admin: [../admin/README.md](../admin/README.md) - giao diện trình duyệt (editor dock) do Worker phục vụ qua `ASSETS`.
- db: [../db/README.md](../db/README.md) - migration D1; chi tiết bảng ở [../db/migrations/README.md](../db/migrations/README.md).
- cms: [../cms/README.md](../cms/README.md) - module thuần dùng chung cho Worker, bản dựng và editor.

## Global Invariants

- Một nguồn cho luật dữ liệu: Worker, bản dựng và editor gọi cùng hàm trong `src/cms/`, không chép luật.
- Public site không dùng D1, Access hay secret CMS; chiều phụ thuộc đi từ CMS sang site, không ngược lại.
- Lược đồ D1 chỉ thêm, không sửa migration cũ, để Worker bản trước vẫn chạy được sau rollback.
- Xuất bản đi qua `content_rev`/`build_wanted` trong bảng `settings`; Cron mới gửi dispatch `ci.yml`.

## Global Side Effects

- D1 `truong-thinh-cms`: bảng ở [migrations](../db/migrations/README.md).
- R2 `MEDIA_ORIGINALS` (file gốc, dump D1) và `MEDIA_PUBLIC` (variant, dấu triển khai).
- API Cloudflare (Access policy, `revoke_user`, D1 export) và API GitHub (`workflow_dispatch` các workflow `ci.yml`, `cms-variants.yml`, `rollback.yml`).
- Workflow `deploy-admin` (`.github/workflows/deploy-admin.yml`) triển khai Worker này.

## System Verification

- Run: `pnpm qa:worker` (Worker), `node --test tests/cms/*.test.mjs` (module chung), `node --test tests/admin/*.test.mjs` (admin, unit); `pnpm qa:docs` cho tài liệu.
- Chạy local: `pnpm cms:dev`.

## Chú thích thuật ngữ

- **Cloudflare Access**: lớp đăng nhập của Cloudflare đứng trước CMS; Worker kiểm tra JWT Access mỗi request.
- **Service token**: khóa máy-với-máy để bản dựng CI đọc snapshot và file gốc.
- **Snapshot**: bản chụp bản ghi đã đăng trong D1, đầu vào để dựng lại site tĩnh.
- **Cron Trigger**: lịch chạy của Worker; ở đây mỗi phút, làm việc dựng, variant, backup.
- **`workflow_dispatch`**: sự kiện GitHub cho phép chạy workflow theo yêu cầu qua API.
