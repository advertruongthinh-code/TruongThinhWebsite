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

Owner 2026-11-30 ("PR3h", ops#9): PR sẵn sàng khai `Kiểm độc lập: tầng 2` trở lên thì workflow `AI review` mở một phiên
Claude mới (`anthropics/claude-code-action`, model opus), review diff trên năm trục cùng spec sở hữu file đổi, ghi
`.tmp/ai-review.json`; `scripts/ci/ai-review.mjs post` comment kết quả lên PR (marker `<!-- ai-review sha=... -->`) và
check `ai-review` đỏ trừ khi kết luận là "đạt". Tầng dưới 2 thì check xanh ngay. Automerge chờ `ai-review` cùng
`static-release`, `qa-docs`. Thread implementer không viết hay bỏ qua được review này. Credential: secret
`CLAUDE_CODE_OAUTH_TOKEN` (hoặc `ANTHROPIC_API_KEY`); thiếu thì PR tầng 2-3 đỏ. Không chạy lại khi chỉ sửa mô tả PR.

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
| Script | `scripts/ci/ai-review.mjs` | `tier`: in tầng khai trong mô tả PR; `post <file>`: comment kết luận, exit 1 trừ khi "đạt" |
| Artifact | `evidence-shots` | `pr-<route>-<bề rộng>.png`, tải bằng `gh run download <run> -n evidence-shots` |

## Kiểm tra

| R | Cách kiểm |
| --- | --- |
| R1 | PR đổi `src/site/` bỏ nháp: run có job `evidence` xanh và artifact 48 ảnh |
| R2 | PR nháp hoặc chỉ đổi docs: job `evidence` bỏ qua |
| R3 | `tests/tooling/ai-review.test.mjs`: kết luận đọc từ file, file hỏng hay kết luận lạ tính là "cần sửa"; comment có commit và finding |

## Chú thích thuật ngữ

- **Artifact**: file một run CI lưu lại để tải về.
- **Evidence**: bằng chứng kiểm được, ở đây là ảnh chụp của đúng commit.
