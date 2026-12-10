---
title: Ảnh evidence do CI chụp
status: live
source:
  - scripts/ci/evidence-shots.mjs
tests:
  - .github/workflows/ci.yml
updated: 2026-11-30
---

# Ảnh evidence do CI chụp

## Mục đích

Kiểm độc lập tầng 3 ([vai kiểm tra](../operations/agent-rule-verification-roles.md)) không chỉ dựa vào lời khai của
agent: CI tự chụp ảnh site của chính PR (merge commit của PR với `main`, như mọi job PR), để agent và owner nhìn. Bộ suite và gate tổng ở
[CI test suites](ci-test-suites.md).

## Hành vi

### R1. Chụp route chính ở sáu bề rộng

Owner 2026-11-30 (ops#9 PR3g): PR sẵn sàng (không nháp) đổi `src/site/` thì job `evidence` của `ci.yml` dựng site của
PR, mở preview (`withPreview` của `scripts/ci/suites.mjs`) và chụp mọi route trong `ROUTES` ở đủ sáu bề rộng của
harness bằng `qa:shots`. Ảnh (cùng `static-server.log`) lên artifact `evidence-shots`, giữ 3 ngày (quota artifact 500 MB của repo private, [CI trên PC](../operations/pc-ci.md#ngân-sách)). Trang tràn ngang thì job đỏ, như `qa:shots`.
`static-release` chờ job này: xanh hoặc bỏ qua mới cho merge. Dòng `Ảnh QA` của PR trỏ tới run có artifact đó.

```gherkin
Given PR sẵn sàng đổi src/site/style.css
When CI chạy
Then job evidence upload 48 ảnh (8 route, 6 bề rộng) của merge commit PR với main, và static-release chờ nó
```

### R2. Không chụp khi không cần

PR nháp, PR không đổi `src/site/`, lượt push lên `main` và lượt đêm bỏ qua job; `static-release` coi bỏ qua là xanh.

```gherkin
Given PR nháp đổi src/site/motion.js
When CI chạy
Then job evidence bị bỏ qua và static-release-draft không chờ ảnh
```

## Giao diện và dữ liệu

| Loại | Tên | Vai trò |
| --- | --- | --- |
| Script | `scripts/ci/evidence-shots.mjs` | `ROUTES`; `node scripts/ci/evidence-shots.mjs <out>` dựng site, chụp vào `<out>` (mặc định `.tmp/evidence-shots`) |
| Job | `evidence` trong `ci.yml` | Chạy script, upload artifact `evidence-shots`; output `site` của job `select` quyết định có chạy |
| Artifact | `evidence-shots` | `pr-<route>-<bề rộng>.png`, tải bằng `gh run download <run> -n evidence-shots` |

## Kiểm tra

| R | Cách kiểm |
| --- | --- |
| R1 | PR đổi `src/site/` bỏ nháp: run có job `evidence` xanh và artifact 48 ảnh |
| R2 | PR nháp hoặc chỉ đổi docs: job `evidence` bỏ qua |

## Chú thích thuật ngữ

- **Artifact**: file một run CI lưu lại để tải về.
- **Evidence**: bằng chứng kiểm được, ở đây là ảnh chụp của đúng commit.
