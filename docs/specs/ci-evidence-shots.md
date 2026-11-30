---
title: Evidence kiểm độc lập do CI tạo
status: live
source:
  - scripts/ci/evidence-shots.mjs
  - scripts/ci/ai-review.mjs
  - .github/workflows/ai-review.yml
tests:
  - tests/tooling/ai-review.test.mjs
updated: 2026-11-30
---

# Evidence kiểm độc lập do CI tạo

## Mục đích

Kiểm độc lập tầng 3 ([vai kiểm tra](../operations/agent-rule-verification-roles.md)) không chỉ dựa vào lời khai của
agent: CI tự chụp ảnh site của chính PR (merge commit của PR với `main`, như mọi job PR), để agent và owner nhìn. Bộ suite và gate tổng ở
[CI test suites](ci-test-suites.md).

## Hành vi

### R1. Chụp route chính ở sáu bề rộng

Owner 2026-11-30 (ops#9 PR3g): PR sẵn sàng (không nháp) đổi `src/site/` thì job `evidence` của `ci.yml` dựng site của
PR, mở preview (`withPreview` của `scripts/ci/suites.mjs`) và chụp mọi route trong `ROUTES` ở đủ sáu bề rộng của
harness bằng `qa:shots`. Ảnh (cùng `static-server.log`) lên artifact `evidence-shots`, giữ 30 ngày. Trang tràn ngang thì job đỏ, như `qa:shots`.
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

### R3. Review độc lập chạy trong CI

Owner 2026-11-30 ("PR3h, mở lại Card #3", ops#9, ops#3): PR sẵn sàng của repo này ở tầng 2 trở lên (mức cao hơn giữa
dòng `Kiểm độc lập` và tầng sàn tính từ file của PR, như `qa-docs`) thì workflow `AI review` (`pull_request_target`,
file workflow và script lấy từ `main`) chạy ba job. `gate` và `post` chạy `scripts/ci/ai-review.mjs` của `main` chỉ qua
API, không đụng file của PR. `review` là job duy nhất thấy PR (checkout vào `pr/`, không token trong `.git/config`, diff
ghi sẵn vào `pr-diff.txt`, symlink bị xóa), chỉ có quyền đọc và chỉ đọc được file trong thư mục làm việc (không shell, nên không đọc được
biến môi trường chứa token), mở phiên Claude mới (`anthropics/claude-code-action`, model opus) review năm trục cùng spec sở
hữu file đổi, trả kết luận qua `--json-schema`. `post` (giữ tối đa 600 ký tự mỗi trường, bỏ cả kết quả và báo failure nếu có chuỗi giống secret) comment lên PR và đặt commit status `ai-review` trên commit đầu
của PR: "đạt" là success kèm chữ ký HMAC của commit (khóa `AI_REVIEW_KEY`), còn lại là failure. Tầng dưới 2 thì success
có chữ ký ngay; commit đã qua không review lại; commit đã failure giữ failure dù sửa mô tả. Secret reviewer
(`CLAUDE_CODE_OAUTH_TOKEN` hoặc `ANTHROPIC_API_KEY`) và khóa ký nằm trong environment `ops` (chỉ `main`), nên workflow do
PR thêm vào không đọc được và không giả được status. Automerge xét mọi PR mở vào `main` sau mỗi lượt CI, Docs, AI review,
chỉ merge khi hai check xanh và status `ai-review` có chữ ký đúng.

```gherkin
Given PR sẵn sàng khai "Kiểm độc lập: tầng 3" và review trả "cần sửa" kèm một finding chặn merge
When workflow AI review chạy xong
Then PR có comment liệt kê finding, check ai-review đỏ và Automerge không merge
```

## Giao diện và dữ liệu

| Loại | Tên | Vai trò |
| --- | --- | --- |
| Script | `scripts/ci/evidence-shots.mjs` | `ROUTES`; `node scripts/ci/evidence-shots.mjs <out>` dựng site, chụp vào `<out>` (mặc định `.tmp/evidence-shots`) |
| Job | `evidence` trong `ci.yml` | Chạy script, upload artifact `evidence-shots`; output `site` của job `select` quyết định có chạy |
| Script | `scripts/ci/ai-review.mjs` | `gate`: tính tầng, bỏ qua commit đã "đạt", đặt status `ai-review` pending hoặc success; `post`: comment kết luận, đặt status success hoặc failure |
| Artifact | `evidence-shots` | `pr-<route>-<bề rộng>.png`, tải bằng `gh run download <run> -n evidence-shots` |

## Kiểm tra

| R | Cách kiểm |
| --- | --- |
| R1 | PR đổi `src/site/` bỏ nháp: run có job `evidence` xanh và artifact 48 ảnh |
| R2 | PR nháp hoặc chỉ đổi docs: job `evidence` bỏ qua |
| R3 | `tests/tooling/ai-review.test.mjs`: chỉ status success có chữ ký đúng của commit mới qua; tầng lấy mức cao hơn giữa dòng khai và tầng sàn của diff; kết luận hỏng hay lạ tính là "cần sửa"; comment có commit và finding |

## Chú thích thuật ngữ

- **Artifact**: file một run CI lưu lại để tải về.
- **Evidence**: bằng chứng kiểm được, ở đây là ảnh chụp của đúng commit.
