---
title: Số phiên bản của site và CMS
status: live
source:
  - src/cms/version.ts
  - src/site/version.mjs
  - scripts/site/build-version.mjs
  - src/admin/app/version.ts
  - src/admin/panels/settings/About.tsx
tests:
  - tests/tooling/version.test.mjs
  - tests/tooling/staging-diff.test.mjs
  - tests/worker/release.test.mjs
  - tests/admin/ops-panels.test.mjs
  - tests/site/staging-hud.e2e.mjs
updated: 2027-01-02
---

# Số phiên bản của site và CMS

## Mục đích

Owner, nhân viên và agent biết site public và CMS đang chạy bản nào, bản đó có gì mới, và trình duyệt có đang dùng bản cũ
không. Kiểu số `0.xx+build` (owner 2026-12-19, chọn kiểu A ở card #1336, theo plan đại tu #1326 mục H14 tới H16). Spec này
chỉ đánh số code; nội dung đã có mã bản chụp `snapshotId` ([dữ liệu CMS R6](../cms/cms-data.md)) và không đánh số theo kiểu
này.

## Hành vi

### R1. Kiểu số

Số phiên bản gồm số chính, số phụ và số build: `0.07+347`.

- Số chính là `0` cho tới khi đợt thiết kế lại CMS xong bước G4 (#1510); lúc đó CMS lên `1.00`. Site lên `1.00` khi owner
  nói.
- Số phụ luôn hai chữ số (`0.07`, `0.10`), để `0.09` đứng trước `0.10` khi đọc lướt. Tới `0.99` thì bản kế tiếp lên số
  chính mới.
- Số build là số lần gộp trên `main` tính tới commit của bản đó (`git rev-list --count --first-parent`), do
  `scripts/site/build-version.mjs` đếm lúc dựng. Cùng một commit thì staging và site chính có cùng số build, nên so được hai
  bên; lần dựng lại chỉ vì nội dung không đổi số. Không dùng `github.run_number`: staging, site chính và CMS deploy từ các
  workflow khác nhau nên cùng một commit sẽ ra số khác nhau. Dựng trên máy (không có `TT_BUILD_COMMIT`) thì số build là `dev`.
- Site và CMS đánh số riêng: hai số phụ tăng độc lập.
- Bản đầu tiên có số là `0.01` cho mỗi bên.

```gherkin
Given CMS đang ở số phụ 0.09 và main có 347 lần gộp
When một PR tăng số phụ được gộp và CMS deploy
Then CMS hiện "CMS 0.10+348"
```

### R2. Một chỗ ghi số

Số phụ và danh sách "Có gì mới" của CMS nằm ở `src/cms/version.ts`; của site nằm ở `src/site/version.mjs` (site không
nạp code CMS, nên hai file tách nhau). Mỗi file xuất đúng một mảng `{ v, date, items }` (`CMS_RELEASES`, `SITE_RELEASES`), bản
mới nhất trước; số phụ hiện tại là `v` của dòng đầu, không ghi ở chỗ nào khác. `items` là các câu ngắn người dùng đọc
được, không có dấu chấm cuối câu: mục Giới thiệu nối các câu của một bản bằng dấu chấm phẩy. Lúc dựng, số build và commit ngắn gắn vào sau, không ghi tay. Site ghi số đầy
đủ vào `build-info.json` (trường `version`) cạnh `commit` và `snapshotId` có sẵn. Bản dựng của CMS là bản sao của site nên
cũng có `/build-info.json`; CMS lấy số build và commit ở đó, ghép với số phụ của `src/cms/version.ts`.

```gherkin
Given src/cms/version.ts ghi số phụ 0.12
When bản CMS được dựng từ commit a1b2c3d, lần gộp thứ 51 của main
Then số CMS là "0.12+51" và mục Giới thiệu ghi commit a1b2c3d
```

### R3. Khi nào tăng số phụ

PR đổi điều người dùng thấy hoặc dùng được (nút, màn, quy tắc, lỗi được sửa mà người dùng gặp) thì tăng số phụ của bên đó
và thêm một mục vào "Có gì mới" trong cùng PR. PR chỉ đổi test, tài liệu, công cụ hay cấu trúc code không tăng. Một PR tăng
tối đa một số phụ cho mỗi bên. Nhiều PR có thể cùng một số phụ nếu gộp trong cùng bản: PR sau thêm mục vào bản đang mở
thay vì tăng tiếp (agent đề xuất).

```gherkin
Given một PR đổi src/admin và sửa spec CMS
When PR không đổi src/cms/version.ts
Then qa:docs báo PR cần tăng số phụ CMS hoặc ghi dòng "Version: không đổi - <lý do>" trong mô tả PR
```

### R4. CMS và staging hiện số, CMS nhắc tải lại

Số phải thấy được trên CMS (số CMS và số site public) và trên staging (số site public) (owner 2026-12-28).

- Thanh trên của CMS luôn hiện "CMS 0.12+51 · Site chính 0.07+48", sau nút Phát hành; thanh hẹp dưới 1100px thì ẩn dòng này.
- Panel Tình trạng site ghi phiên bản dưới dòng Staging và dòng Site chính.
- Cài đặt có mục Giới thiệu: số và commit ngắn của CMS, của site đang chạy ở staging và ở site chính (`build-status` đọc
  `build-info.json` của từng nơi), và danh sách "Có gì mới" của CMS theo bản kèm ngày.
- Trên staging, dòng tiêu đề của [HUD](../cms/cms-staging-hud.md) ghi "Bản 0.07+51", thấy cả khi bảng đang thu; mở bảng ra có
  câu "Phiên bản: staging 0.07+51, site chính 0.07+48."
- Bản dựng trước khi có số thì ghi "chưa đánh số"; không đọc được bản đang chạy thì ghi "chưa đọc được".
- Chưa có code: lệnh `whoami` trả thêm `version` là số CMS server đang chạy. Bản trình duyệt khác số đó (deploy mới xong khi trang còn
  mở) thì một thông báo không chặn hiện ở góc: "CMS đã có bản mới. Tải lại để dùng." kèm nút Tải lại. Nháp chưa lên server
  vẫn giữ theo [tài khoản CMS R5](../cms/cms-account.md).

```gherkin
Given trang CMS đang mở ở bản 0.12+51
When CMS deploy bản 0.13+52 và lệnh whoami kế tiếp trả version 0.13+52
Then góc màn hiện "CMS đã có bản mới. Tải lại để dùng." và không có gì bị chặn
```

## Giao diện và dữ liệu

| Loại | Tên | Vai trò |
| --- | --- | --- |
| Data | `src/cms/version.ts`, `src/site/version.mjs` | Mảng `{ v, date, items }`; dòng đầu là bản hiện tại (R2) |
| Data | `build-info.json` của site và của CMS | Trường `version` cạnh `commit`, `snapshotId`, `snapshotAt` (R2) |
| Data | `staging-diff.json` | `version` của bản staging, `baseline.version` của site chính (R4) |
| Lệnh | `build-status` | `staging.version`, `live.version` (R4) |
| Lệnh | `whoami` | Thêm trường `version` (R4, chưa có code) |
| Check | `qa:docs` | PR đổi code CMS hoặc site có hành vi mới thì phải tăng số hoặc ghi dòng `Version:` (R3, chưa có code) |

## UI

Mục Giới thiệu trong Cài đặt và thông báo tải lại theo [CMS design system](../cms/cms-ui-system.md): thông báo là toast
không chặn của R8, tooltip theo luật chữ giải thích.

## Kiểm tra

| R | Test hoặc command |
| --- | --- |
| R1, R2 | `tests/tooling/version.test.mjs`: đếm lần gộp, `dev`, dừng khi thiếu lịch sử Git, dạng của hai file số, workflow lấy đủ lịch sử |
| R3 | chưa có test; cần test của `qa:docs` với PR đổi `src/admin` có và không có tăng số |
| R4, phần hiện số | `tests/worker/release.test.mjs` (`build-status`), `tests/admin/ops-panels.test.mjs` (chữ), `tests/tooling/staging-diff.test.mjs` (dữ liệu của HUD), `tests/site/staging-hud.e2e.mjs` (HUD) |
| R4, phần nhắc tải lại | chưa có test; cần test Worker cho `whoami.version` và e2e thông báo tải lại |

## Gate còn mở

- Chưa có code (#1336): check của `qa:docs` (R3), thông báo tải lại và `whoami.version` (R4).
- Site chính ghi "chưa đánh số" tới lần phát hành "Nội dung và code" đầu tiên sau 2026-12-28; phát hành chỉ nội dung dùng lại
  code cũ nên chưa có số.
- Luật "nhiều PR chung một số phụ" ở R3 và chữ của thông báo tải lại là đề xuất của agent.

## Chú thích thuật ngữ

- **Số phụ**: phần `xx` trong `0.xx`, tăng khi có thay đổi người dùng thấy.
- **Số build**: số lần gộp trên `main` tính tới commit của bản đó.
- **Toast**: thông báo nhỏ hiện một lúc ở góc màn, không chặn thao tác.
- **`snapshotId`**: mã bản chụp nội dung CMS dùng cho một lần dựng site.
