---
source:
  - scripts/tooling/card.mjs
  - .github/ISSUE_TEMPLATE/**
---

# Theo dõi việc bằng GitHub Issues

## Rule

Card, branch, PR, dòng `Card:` và `Refs` theo [AGENTS.md](../../AGENTS.md#bắt-đầu); phần dưới chỉ giữ cái AGENTS.md không nói.

1. [Issues của repo này](https://github.com/advertruongthinh-code/TruongThinhWebsite/issues) là backlog, mỗi issue một card. ADR, trạng thái làm việc nằm trong issue, không vào file của repo ([docs-system](../designs/shared/docs-system.md#r1-cấu-trúc-tài-liệu)). Số `ops#<số>` cũ tra ở [`ops-card-map.json`](ops-card-map.json).
2. Card gồm tiêu đề, label, link PR và một mục `## Tiến độ` chứa các bước dạng ô tick; tick bằng `card.mjs tick` khi bước xong (owner 2026-12-10, #1365, #1369). Không chép spec, evidence hay log vào card; chỉ link. Tìm card cũ trước khi tạo (`gh issue list --search "<từ khóa>"`).
3. Merge xong, workflow `Card close` (`scripts/ci/close-card.mjs`) đóng card trong dòng `Card:`; card còn ô chưa tick thì chỉ comment. Khi biến repo `CI_RUNNER` có giá trị, `Card close` tắt: thread tự chạy `card.mjs move <số> done` ([pc-ci](pc-ci.md)).
4. Máy chạy mỗi đêm: `card-report` (PR merge thiếu link card, PR có dòng `Owner đổi:`; kèm bảng doc nghi stale của `scripts/docs/stale-docs.mjs` trong tóm tắt lượt chạy), `nightly-card` (mở hoặc đóng issue "Nightly CI đỏ"), `Card sweep` (`scripts/ci/sweep-cards.mjs`: dọn nhãn card đóng, chạy lại `Card close`, nhắc card đứng quá 7 ngày, kiểm chuỗi merge của `main`). Hành vi chi tiết đọc trong script.
5. Trạng thái chung nằm trong issue ghim "Trạng thái website"; lệch evidence repo thì evidence thắng, sửa issue.

## Label

Tên label, cột board, trạng thái bằng tiếng Anh; tiêu đề, thân card bằng tiếng Việt (owner 2026-12-06).

| Label | Nghĩa |
| --- | --- |
| `type:plan`, `type:task`, `type:bug`, `type:qa`, `type:adr` | Loại; mỗi issue và mỗi PR có đúng một |
| `status:up-next`, `status:in-progress`, `status:blocked` | Trạng thái card; issue đóng là xong |
| `needs:owner` | Card chờ owner, đi cùng `status:in-progress`. `hold` trên PR chỉ khi owner yêu cầu; PR có `hold` không tự gộp |
| `nightly-ci`, `priority:P1` | Card CI đêm |

Agent gắn `type:*` khi tạo; quên thì `merge-gate`, `Owner gate` (PR) và `Issue label` (issue) gắn `type:task`. Mẫu card ở `.github/ISSUE_TEMPLATE/`.

## Board

Board private [TruongThinh Website Roadmap](https://github.com/users/advertruongthinh-code/projects/3). Label là nguồn chuẩn, cột Status là bản hiển thị; bảng trạng thái nằm ở `scripts/ci/card-states.mjs`. Đổi cả hai bằng `node scripts/tooling/card.mjs` (`move`, `sync`, `create`, `tick`; chạy không tham số để xem cách dùng). Thread cloud đổi được label, không đổi được cột: chạy `sync` trên PC sau.

## Chú thích thuật ngữ

- **Card**: một issue của repo, đại diện một việc.
- **Board**: bảng Projects của GitHub, thẻ xếp theo cột.
