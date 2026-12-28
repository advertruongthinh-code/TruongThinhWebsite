# Runbook kho dữ liệu CMS

Lệnh vận hành D1, R2, Access và Worker admin `truong-thinh-admin` ([cms.md](../../docs/designs/cms/cms.md) R1, R2, R6). Mọi lệnh
chạy ở gốc repo trên PC của owner, có `CLOUDFLARE_API_TOKEN` và `CLOUDFLARE_ACCOUNT_ID` trong môi trường; không in hai
biến đó. File này không ghi email, AUD, id ứng dụng, id chính sách, id tài khoản hay `database_id` (id database chỉ nằm
trong `wrangler.toml`). Tên binding, biến và secret của Worker: `wrangler.toml` và [cms-data](../../docs/designs/cms/cms-data.md).

## Đường lùi

Gỡ Worker admin: `pnpm demo:wrangler delete --config wrangler.toml`, rồi tắt `deploy-admin.yml` (job `deploy-admin` của
`ci.yml` gọi nó). Tắt app Access của `cms.truongthinhads.vn` và chính sách Service Auth của staging. Site thật và staging
dựng từ repo khi biến `CMS_SNAPSHOT_URL` rỗng, nên không đổi. Xóa D1 và hai bucket trên dashboard chỉ khi không cần dữ liệu.

`deploy-admin` lỗi quyền: không thêm quyền đoán; báo owner dòng lỗi.

## Sao lưu và khôi phục

Ba lớp ([cms.md](../../docs/designs/cms/cms.md) R6):

| Lớp | Chạy | Giữ | Nơi |
| --- | --- | --- | --- |
| D1 Time Travel | Cloudflare tự làm | 7 ngày (D1 Free) | Trong D1 |
| Export hằng ngày | Cron Worker admin, `src/worker/backup.ts` | 30 ngày | Bucket private `truong-thinh-media-originals`, key `backups/d1/<YYYY-MM-DD>.sql` |
| Bản sao tuần | Task Scheduler trên PC owner, `scripts/cms/backup-pull.ps1` (chép thêm, không xóa) | Theo ổ PC và NAS | `E:\TruongThinhBackup\cms\originals`, rồi `<NAS>\cms-originals` |

`GET /api/admin/build-status` trả `backupAt`; quá 2 ngày là export hỏng: xem Workers Logs của `truong-thinh-admin`, dòng
`exportDatabase` (`token verify`, `account id is 32 hex` chỉ ra secret nào sai). Secret của export: `pnpm token:roll
d1-export` đặt `D1_EXPORT_TOKEN`; `CF_ACCOUNT_ID` owner nhập trên dashboard.

Đăng ký bản sao tuần (owner làm một lần): token R2 "Object Read only" cho bucket `truong-thinh-media-originals`; `rclone
config` remote `r2cms` (S3, provider Cloudflare, đặt mật khẩu file cấu hình; thư mục sao lưu chứa email, không chia sẻ);
rồi:

```powershell
schtasks /create /tn "TruongThinh CMS backup" /sc weekly /d SUN /st 02:00 /tr "pwsh -NoProfile -File E:\TruongThinh-Website\scripts\cms\backup-pull.ps1 -NasPath <đường dẫn NAS>"
```

### Khôi phục

- Lỗi trong 7 ngày gần: `pnpm demo:wrangler d1 time-travel info truong-thinh-cms --config wrangler.toml` xem bookmark;
  `pnpm demo:wrangler d1 time-travel restore truong-thinh-cms --timestamp=<ISO> --config wrangler.toml` (lệnh in bookmark
  cũ để quay lại nếu chọn sai).
- Cũ hơn 7 ngày hoặc mất database: nạp file export vào database mới theo bước a tới c của diễn tập dưới, đổi `database_id`
  trong `wrangler.toml`, merge để `deploy-admin` deploy lại.
- File export chứa bảng `accounts` (email): không in, không đính vào PR hay chat; xóa `.tmp/cms/restore.sql` khi xong.

### Diễn tập khôi phục

| Bước | Lệnh |
| --- | --- |
| a | `pnpm demo:wrangler r2 object get truong-thinh-media-originals/backups/d1/<ngày>.sql --file .tmp/cms/restore.sql --remote`; kiểm cỡ bằng `stat`, không in nội dung |
| b | `pnpm demo:wrangler d1 create truong-thinh-cms-restore --location apac` (không thêm vào `wrangler.toml`) |
| c | `pnpm demo:wrangler d1 execute truong-thinh-cms-restore --remote --file .tmp/cms/restore.sql --yes` |
| d | Trên cả hai database: `SELECT COUNT(*)` từng bảng và `SELECT SUM(LENGTH(data)) FROM records`, so từng số |
| e | `pnpm demo:wrangler d1 delete truong-thinh-cms-restore --skip-confirmation`; xóa `.tmp/cms/restore.sql` |
| f | `pnpm demo:wrangler d1 time-travel info truong-thinh-cms --config wrangler.toml` in được bookmark |

Lần diễn tập 2026-11-24 khớp mọi bảng, khoảng 12 giây từ lúc tải dump.

## Quay staging về bản cũ

`status.html`, mục "Quay về bản cũ" (chỉ owner): Worker tạm dừng tự đăng rồi gọi `rollback.yml` ([cms-editor-ops](../../docs/designs/cms/cms-editor-ops.md)).
Xong việc bấm "Tiếp tục đăng". Nút này chỉ đổi staging; lệnh `rollback` với `target: production` đã có, nút của nó làm cùng panel Trạng thái. Khi `CMS_SNAPSHOT_URL` rỗng, lần merge code kế tiếp deploy từ
repo và đè bản đã quay về. Run rollback bị hủy (deploy khác chen vào) thì bấm lại; đỏ ở bước `grep` là bản chọn đã ra khỏi
10 deployment gần nhất của Wrangler: chọn bản mới hơn.

## So khớp và diễn tập dựng từ bản chụp (J1)

- So khớp: chạy tay `CMS parity` trên `main` (bản dựng từ repo và từ bản chụp D1 phải giống hệt, trừ `build-info.json`),
  ngay sau mỗi lần seed lại D1; đỏ thì sửa `snapshotToFiles` hoặc seed, không thêm ngoại lệ vào `diff`.
- Kéo nội dung D1 về repo: chạy tay `CMS pull`, tải artifact `cms-content`, chép JSON cần vào `src/site/content/`, mở PR thường.
- Biến repo `CMS_SNAPSHOT_URL`, `CMS_MEDIA_ORIGIN` được đọc lúc run được tạo: từ chối lượt `Release site` còn chờ owner duyệt trước khi đặt biến (duyệt sau thì nó có thể đưa nội dung cũ từ repo lên site chính), đặt hay xóa biến xong thì dispatch một run CI
  trên `main` và kiểm `build-info.json` của staging.

## Chỉ mục tìm media

`CMS media index` (`scripts/cms/index-media.mjs`) chạy mỗi đêm 01:30 giờ Việt Nam và sau mỗi lần xử lý ảnh; chạy tay lần đầu
sau khi merge. Đỏ là model ngừng nhận ảnh, hoặc file chỉ mục đọc không được: phần đã tính vẫn được ghi, đêm sau tự làm tiếp. File chỉ mục hỏng thì xóa `search/media-index.bin` ở bucket public rồi chạy lại. Log chỉ có 16 ký tự đầu của mã băm ảnh, không có địa chỉ ảnh. Đổi model thì
mọi ảnh được tính lại ở lần chạy kế tiếp. Chạy tay với `measure: true` thì log in kết quả của các câu mẫu (`scripts/cms/measure-media.mjs`, câu ở `sample-sentences.mjs`), để kiểm cách chọn ảnh của ô tìm. Sửa câu mẫu xong thì xóa file chỉ mục để phần chung được tính lại.

## Khác biệt của staging so với site thật

`deploy-demo.yml` chạy `node scripts/cms/staging-diff.mjs` sau build, chỉ cho đích staging, ghi `.site-output/staging-diff.json`
([HUD staging R4](../../docs/designs/cms/cms-staging-hud.md#r4-dữ-liệu-ghi-lúc-dựng-staging)). Mốc `unknown` không chặn deploy: lý do
nằm ở dòng `staging-diff:` trong log của run. Phần nội dung hỏi CMS bằng cùng service token với `fetch-snapshot.mjs`, chỉ khi
site chính đã dựng từ nội dung CMS. Chạy tay: `pnpm prepare:site` rồi lệnh trên.

## Migration D1

- Migration sau `0001` chỉ thêm (bảng, cột, index), không xóa, đổi tên hay đổi kiểu, để Worker bản cũ vẫn chạy.
- PR có file mới trong `src/db/migrations/` để draft tới khi đã áp tay (`merge-gate` không merge PR draft): thread áp
  migration (`pnpm demo:wrangler d1 migrations apply truong-thinh-cms --remote --config wrangler.toml`) trước khi merge
  code cần lược đồ mới, rồi chuyển PR sang sẵn sàng. CI không áp migration: token CI không có quyền D1.

## Token tự động

`scripts/tooling/tokens.mjs` (bảng `TOKENS`: tên, quyền, đích) chạy trên PC, không in giá trị token.

- Một lần: owner tạo token gốc `tt-token-admin` (template "Create additional tokens", TTL 1 năm) và chạy `pnpm token:setup`.
- `pnpm token:roll <tên>`: tạo token mới đúng quyền, hạn 1 năm, đặt vào đích, xóa token cũ; đặt đích lỗi thì giữ token cũ.
- `pnpm token:list`: mọi token kèm hạn, cả token nhập tay trong sổ `%USERPROFILE%\.truongthinh\token-registry.json`.

Không tự động: service token Access `tt-cms-ci` (hết hạn 2027-11-23, gia hạn ở Zero Trust, Service Auth; hết hạn thì mọi
lần dựng từ bản chụp dừng), token R2, token GitHub fine-grained `tt-cms-dispatch` (GitHub không có API tạo; owner tạo rồi
dán vào `pnpm token:roll cms-dispatch`).
