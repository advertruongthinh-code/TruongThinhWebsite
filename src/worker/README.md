# CMS Blueprint

## System Overview

CMS của site Trường Thịnh là một Cloudflare Worker riêng (`truong-thinh-admin`, `wrangler.toml`) chạy tại `cms.truongthinhads.vn` sau Cloudflare Access. Nó phục vụ giao diện admin như asset tĩnh (binding `ASSETS`) và chỉ xử lý `/api/admin/*` (`run_worker_first`). Dữ liệu nằm trong D1 `truong-thinh-cms` (binding `DB`); file gốc của media nằm trong R2 `MEDIA_ORIGINALS`, bản đã xử lý trong `MEDIA_PUBLIC`. Site tĩnh công khai được xuất bản bằng cách dựng lại từ snapshot trong GitHub Actions: Worker chỉ gửi `workflow_dispatch`, không đẩy file lên site. Trang public không bao giờ import code CMS (`qa:docs` chặn `src/site/` import code CMS).

Spec sở hữu: [cms.md](../../docs/designs/cms/cms.md); dữ liệu và đường xuất bản: [cms-data.md](../../docs/designs/cms/cms-data.md); tài khoản và phiên: [cms-account.md](../../docs/designs/cms/cms-account.md); mục lục: [SITEMAP.md](../../docs/designs/cms/SITEMAP.md).

```text
Trình duyệt --Access--> Worker (router.ts) --> commands/* --> D1, R2
                          |                          |
                          |                          +--> GitHub Actions (workflow_dispatch)
                          +-- Cron mỗi phút (cron.ts): build, variants, backup, dọn dẹp
Bản dựng CI --service token--> /api/admin/snapshot, /api/admin/media-original
```

## Local Interface & Invariants

Entry: `index.ts` xuất `{ fetch, scheduled }`, chuyển tới `router.ts:route` và `cron.ts:runCron`.

- `router.ts:route`, `COMMANDS`: bảng lệnh và đường kiểm tra chung. Thứ tự cố định: đường không phải `/api/admin/` trả asset; lệnh lạ 404; `auth.ts:requireActor` (403 hoặc 401 `signed-out`); khớp người hay service với cờ `service` của lệnh; method; với lệnh ghi: Origin, `Content-Type` JSON, rate limit (`ADMIN_WRITE_LIMIT`, `ADMIN_UPLOAD_LIMIT`), header `X-CMS-Client` và "một nơi soạn một tài khoản"; cờ `owner`; rồi mới `run`.
- `auth.ts`: `requireActor`, `verifyAccessJwt`, `hasAllowedOrigin`, `bootstrapOwner` (chèn owner đầu tiên khi `accounts` còn trống).
- `access.ts`: `readPolicyEmails`, `writePolicyEmails`, `addPolicyEmail`, `removePolicyEmail`, `revokeUser`, `checkAccessDrift`, `noteAccess` (ghi lần khóa mà Cloudflare chưa nhận) (đồng bộ chính sách Access với bảng `accounts`).
- `session.ts`: `clientOf`, `alive`, `activeOf`, `readSession`, `retryRevokes`, `LEASE_SECONDS`.
- `http.ts`: `json`, `HttpError`, `readJson`, `isPlainObject`, `auditStatement`; kiểu `Target`, `Guard`.
- Kiểu dùng chung, không có code chạy: `env.ts` (`Env`: mọi binding, biến, tên secret; `Ctx`), `command.ts` (`Command`, `Actor`, `ServiceActor`, `Session`), `rows.ts` (cột D1 mà Worker đọc).
- `records.ts`: `loadContext`, `validationContext`, `guard`, `contentRevStatement`, `slugStatements`, `trashRefusal`, `FIXED_TYPES`, `POOL_SQL` (card `published` của nhóm Advertising, lệnh `context` gửi cho trình duyệt). `usage` và `homeNews` của `validationContext` chỉ tính bản ghi `published`: nháp không giữ ảnh, không chặn bài đã đăng.
- `media.ts`: `MAX_UPLOAD_BYTES`, `MAX_VIDEO_BYTES`, `sniff`, `nextMediaId`, `patchAlt`, `originalResponse`, `LOOK` (khóa của một ảnh trong chỉ mục tìm media).
- `release.ts`: `readBuildInfo`, `siteMediaKeys` (key media public mà một site đang dùng), `readSettings`, `readRun`, `releaseState`, `releaseBlock`, `startLiveJob`, `isStagingBehind` (bản đang chạy của staging và site chính, lý do chặn phát hành); `changes.ts:changesSince` (thay đổi nội dung giữa hai bản chụp, từ nhật ký).
- `dispatch.ts`: `githubGet`, `dispatchWorkflow` (trả id của run), `dispatchBuild`, `dispatchVariants`, `wantBuildStatement`, `flushBuild`, `cronStale`.
- `variants.ts:settleVariants`: đánh dấu variant `ready` hoặc `error` theo `manifest.json` trong `MEDIA_PUBLIC`.
- `backup.ts`: `exportDatabase`, `exportIfMissing`, `pruneBackups`, `latestBackupAt`; bản dump nằm dưới `backups/d1/` của `MEDIA_ORIGINALS`.
- `public-files.ts`: `ownKeys`, `liveGuard`, `owePublicFiles`, `deletePublicFiles`, `settlePublicFiles`: xóa file public của media bị `purge`, không xóa khi site chính còn dùng.
- `cleanup.ts`: `purgeOldTrash` (thùng rác quá 30 ngày, dòng nhật ký email `cron`, lệnh `purge`), `removeOrphans` (file gốc của media đã xóa hẳn quá 30 ngày), `pruneAudit` (nhật ký quá 1 năm).
- `cron.ts:runCron`: một trigger `* * * * *`; các việc hằng ngày chọn theo giờ UTC (bảng ở đầu file).

Cấu hình đọc từ `env`, kiểu khai một lần ở `env.ts`: binding trong `wrangler.toml` (`DB`, `MEDIA_ORIGINALS`, `MEDIA_PUBLIC`, `ASSETS`, service binding `SITE_STAGING`, `SITE_LIVE`, ba `ratelimits`, `AI`), biến `[vars]` (`D1_DATABASE_ID`, `ACCESS_POLICY_ID`, `ADMIN_ORIGIN`, `STAGING_ORIGIN_PUBLIC`) và secret (`ACCESS_AUD`, `ACCESS_SERVICE_AUD`, `ACCESS_TEAM_DOMAIN`, `ACCESS_API_TOKEN`, `SERVICE_TOKEN_CLIENT_ID`, `CF_ACCOUNT_ID`, `D1_EXPORT_TOKEN`, `GITHUB_ACTIONS_TOKEN`, `CMS_BOOTSTRAP_OWNER`). `CMS_LOCAL_ADMIN_EMAIL` chỉ dùng cho `pnpm cms:dev` trên host loopback.

Invariants của lớp này:

- Thêm binding, biến hay secret thì thêm vào `env.ts`; query bắt đầu đọc một cột mới thì thêm cột vào `rows.ts`. Hai file này chỉ khai kiểu, TypeScript không tự so với `wrangler.toml` hay D1. `@cloudflare/workers-types` tả runtime mới nhất, nên trước khi dùng API Workers mới, so với `compatibility_date`.
- Body từ `readJson<T>` chưa được kiểm: trường nào lệnh tự kiểm bằng `typeof`, `isPlainObject` thì khai `unknown` để `tsc` bắt lỗi quên kiểm. Trường kiểm bằng cách `tsc` không theo được (`includes`, `Number.isInteger`, `every`) khai kiểu cuối, nên bỏ phép kiểm đó `tsc` không báo.
- Mọi lệnh không phải GET bị router từ chối đều ghi một dòng `audit_log`, trừ 429 của lệnh `quiet` và 401 của phiên đã bị đăng xuất; dòng audit khi thành công do từng lệnh tự ghi.
- Lệnh service (`snapshot`, `media-original`) chỉ nhận service token qua GET; người dùng không gọi được, và ngược lại.
- Dump D1 chứa email tài khoản: mọi handler hoặc việc dọn dẹp trên `MEDIA_ORIGINALS` phải tránh khóa `backups/`, không phục vụ hay xóa chúng.
- `package.json` ở đây chỉ khai `"type": "module"`, để Node (test, `scripts/cms/check-cron.mjs`) đọc file `.ts` là ES module mà không báo cảnh báo.
- Rollback và dựng site chạy trong GitHub Actions: Worker chỉ gửi dispatch, token triển khai Cloudflare nằm ở GitHub (`commands/rollback.ts`).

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
- API Cloudflare (Access policy, `revoke_user`, D1 export) và API GitHub (`workflow_dispatch` các workflow `ci.yml`, `cms-variants.yml`, `rollback.yml`, `release.yml`).
- Workflow `deploy-admin` (`.github/workflows/deploy-admin.yml`) triển khai Worker này.

## System Verification

- Run: `pnpm qa:worker` (Worker), `node --test tests/cms/*.test.mjs` (module chung), `node --test tests/admin/*.test.mjs` (admin, unit); `pnpm qa:docs` cho tài liệu.
- Chạy local: `pnpm cms:dev`.
