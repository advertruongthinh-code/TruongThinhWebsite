---
title: Số phiên bản của site và CMS
status: planned
source:
  - src/cms/version.mjs
  - src/site/version.mjs
tests:
  - tests/tooling/version.test.mjs
updated: 2026-12-19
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
- Số build là số lần chạy của workflow dựng bản đó (`github.run_number`), tăng mỗi lần deploy, kể cả khi số phụ không đổi.
  Chạy trên máy (không qua workflow) thì số build là `dev`.
- Site và CMS đánh số riêng: hai số phụ tăng độc lập.
- Bản đầu tiên có số là `0.01` cho mỗi bên.

```gherkin
Given CMS đang ở số phụ 0.09 và workflow deploy CMS chạy lần thứ 347
When một PR tăng số phụ được gộp và workflow chạy lần thứ 348
Then CMS hiện "CMS 0.10+348"
```

### R2. Một chỗ ghi số

Số phụ và danh sách "Có gì mới" của CMS nằm ở `src/cms/version.mjs`; của site nằm ở `src/site/version.mjs` (site không
nạp code CMS, nên hai file tách nhau). Mỗi file xuất số phụ hiện tại và một mảng `{ v, date, items }`, bản mới nhất trước,
`items` là các câu ngắn người dùng đọc được. Lúc dựng, số build và commit ngắn gắn vào sau, không ghi tay. Site ghi số đầy
đủ vào `build-info.json` (trường `version`) cạnh `commit` và `snapshotId` có sẵn.

```gherkin
Given src/cms/version.mjs ghi số phụ 0.12
When bản CMS được dựng ở lần chạy 51 từ commit a1b2c3d
Then số CMS là "0.12+51" và trang Giới thiệu ghi commit a1b2c3d
```

### R3. Khi nào tăng số phụ

PR đổi điều người dùng thấy hoặc dùng được (nút, màn, quy tắc, lỗi được sửa mà người dùng gặp) thì tăng số phụ của bên đó
và thêm một mục vào "Có gì mới" trong cùng PR. PR chỉ đổi test, tài liệu, công cụ hay cấu trúc code không tăng. Một PR tăng
tối đa một số phụ cho mỗi bên. Nhiều PR có thể cùng một số phụ nếu gộp trong cùng bản: PR sau thêm mục vào bản đang mở
thay vì tăng tiếp (agent đề xuất).

```gherkin
Given một PR đổi src/admin và sửa spec CMS
When PR không đổi src/cms/version.mjs
Then qa:docs báo PR cần tăng số phụ CMS hoặc ghi dòng "Version: không đổi - <lý do>" trong mô tả PR
```

### R4. CMS hiện số và nhắc tải lại

- Cài đặt có mục Giới thiệu: số CMS, ngày, commit ngắn, số site đang chạy ở staging và ở site thật (đọc `build-info.json`
  của từng nơi), và danh sách "Có gì mới" theo bản.
- Rê chuột lên tên CMS trên thanh trên hiện tooltip "CMS 0.12+51".
- Lệnh `whoami` trả thêm `version` là số CMS server đang chạy. Bản trình duyệt khác số đó (deploy mới xong khi trang còn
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
| Data | `src/cms/version.mjs`, `src/site/version.mjs` | Số phụ hiện tại và mảng `{ v, date, items }` (R2) |
| Data | `build-info.json` của site | Thêm trường `version` cạnh `commit`, `snapshotId`, `snapshotAt` (R2) |
| Lệnh | `whoami` | Thêm trường `version` (R4) |
| Check | `qa:docs` | PR đổi code CMS hoặc site có hành vi mới thì phải tăng số hoặc ghi dòng `Version:` (R3) |

## UI

Mục Giới thiệu trong Cài đặt và thông báo tải lại theo [CMS design system](../cms/cms-ui-system.md): thông báo là toast
không chặn của R8, tooltip theo luật chữ giải thích.

## Kiểm tra

| R | Test hoặc command |
| --- | --- |
| R1, R2 | chưa có test; cần test đơn vị định dạng số (hai chữ số, `dev` khi không có số build) và đọc file số |
| R3 | chưa có test; cần test của `qa:docs` với PR đổi `src/admin` có và không có tăng số |
| R4 | chưa có test; cần test Worker cho `whoami.version` và e2e thông báo tải lại |

## Gate còn mở

- Chưa có code: mọi luật của spec này chờ gỡ đóng băng CMS (#1608).
- [CẦN LÀM RÕ: khi CI chạy trên PC (`CI_RUNNER`), workflow deploy có còn số `github.run_number` không; nếu không thì dùng
  số nào làm số build.]
- Luật "nhiều PR chung một số phụ" ở R3 và chữ của thông báo tải lại là đề xuất của agent.

## Chú thích thuật ngữ

- **Số phụ**: phần `xx` trong `0.xx`, tăng khi có thay đổi người dùng thấy.
- **Số build**: số lần chạy của workflow dựng bản đó.
- **Toast**: thông báo nhỏ hiện một lúc ở góc màn, không chặn thao tác.
- **`snapshotId`**: mã bản chụp nội dung CMS dùng cho một lần dựng site.
