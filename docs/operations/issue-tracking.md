# Theo dõi việc bằng GitHub Issues

## Rule

1. [Issues của repo này](https://github.com/advertruongthinh-code/TruongThinhWebsite/issues) là backlog; mỗi issue là một card. Git `main` giữ spec sống, `PRODUCT.md`, `design-system/` và evidence (mô tả PR), thắng khi lệch. ADR, trạng thái làm việc nằm trong issue, không vào file của repo ([docs-system](../designs/shared/docs-system.md#r1-cấu-trúc-tài-liệu)). Tới 2026-12-12 card nằm ở repo riêng `TruongThinhWebsite-ops`; owner cho chuyển hết về đây rồi xóa repo đó ("Chuyển rồi xóa"). Ghi chú `ops#<số>` trong docs, code và card cũ là số cũ: số mới tra ở [`ops-card-map.json`](ops-card-map.json).
2. Card gồm tiêu đề, label, link PR và một mục duy nhất `## Tiến độ` chứa các bước kỹ thuật dạng ô tick; tick bằng `card.mjs tick` khi bước xong (owner 2026-12-10, ops#77, ops#81). Không chép spec, evidence hay log vào card; chỉ link. Tìm card cũ trước khi tạo (`gh issue list --search "<từ khóa>"`).
3. Mỗi việc một card, một branch, một PR. PR ghi dòng `Card: https://github.com/advertruongthinh-code/TruongThinhWebsite/issues/<số>` trong mô tả hoặc commit message (link cũ của repo ops vẫn qua, `close-card.mjs` đổi sang số mới); `qa-docs` fail khi thiếu ([docs-system R4](../designs/shared/docs-system.md#r4-đổi-code-là-đổi-spec)). Chưa tạo được issue: ghi `Card: chờ tạo`, điều phối backfill.
4. Commit ghi `Refs <link card>`, không `Closes`, `Fixes`, `Resolves` (`qa-docs` kiểm). Merge xong, workflow `Card close` (`scripts/ci/close-card.mjs`, ops#28) đóng card trong dòng `Card:`, gỡ nhãn `status:*`, `needs:*` và comment link PR; card còn ô chưa tick thì chỉ comment, để mở. Khi biến `CI_RUNNER` có giá trị (hiện nay), `Card close` tắt: thread tự đóng card sau khi PR merge bằng `card.mjs move <số> done` ([pc-ci](pc-ci.md#hai-giai-đoạn-theo-ci_runner)).
5. Mỗi đêm workflow `card-report` liệt kê PR merge trong 24 giờ thiếu link card và PR có dòng `Owner đổi:`; điều phối đọc mỗi sáng.
6. Lượt CI đêm đỏ: job `nightly-card` (`scripts/ci/nightly-card.mjs`) mở issue "Nightly CI đỏ" (label `nightly-ci`, `status:up-next`, `type:bug`) hoặc comment vào issue đang mở; lượt xanh comment "xanh lại" và đóng issue.
7. Trạng thái chung của project nằm trong issue ghim "Trạng thái website"; lệch evidence repo thì evidence thắng, sửa issue.
8. Mỗi đêm workflow `Card sweep` (`scripts/ci/sweep-cards.mjs`, ops#32) dọn backlog bằng token của chính workflow: card đã đóng thì gỡ nhãn `status:*`, `needs:owner`; PR merge trong 14 ngày mà card còn mở thì chạy lại `Card close`; card `status:in-progress` không động tĩnh quá 7 ngày, trừ card `needs:owner`, nhận một comment nhắc. Trước phần card: lượt kiểm `main` (`mainAuditErrors`, `scripts/ci/main-chain.mjs`, design ops#63) đi theo cha thứ nhất của `main` trong 26 giờ qua; mỗi commit phải là merge commit của một PR đã merge mà head có `static-release` và `qa-docs` xanh, sai thì job đỏ.

## Label và quyền

Mọi tên label, cột board và giá trị trạng thái bằng tiếng Anh; tiêu đề, thân card bằng tiếng Việt (owner 2026-12-06).

| Label | Nghĩa |
| --- | --- |
| `type:plan`, `type:task`, `type:bug`, `type:qa`, `type:adr` | Loại; mỗi issue và mỗi PR có đúng một |
| `status:up-next`, `status:in-progress`, `status:blocked` | Trạng thái card; issue đóng là xong |
| `needs:owner` | Card chờ owner, đi cùng `status:in-progress`. `hold` trên PR chỉ khi owner yêu cầu; PR có `hold` không tự gộp |
| `nightly-ci`, `priority:P1` | Card CI đêm |

Agent gắn `type:*` khi tạo (`gh pr create --label type:<loại>`; `card.mjs create` bắt buộc `--type`). Máy đỡ khi quên: `merge-gate` (hoặc workflow `Owner gate` khi `CI_RUNNER` rỗng) gắn `type:task` cho PR thiếu, workflow `Issue label` (`.github/workflows/issue-label.yml`) gắn `type:task` cho issue mới hoặc mở lại thiếu. Mẫu card nằm ở `.github/ISSUE_TEMPLATE/`.

Job `nightly-card`, workflow `Card close` và `Card sweep` ghi card bằng `GITHUB_TOKEN` của chính lượt chạy (`permissions: issues: write`), không cần secret. Log và job summary chỉ in số issue (`#<số>`), không in tiêu đề hay nội dung issue.

## Board

Board private [TruongThinh Website Roadmap](https://github.com/users/advertruongthinh-code/projects/3), gắn repo này. Label là nguồn chuẩn; cột Status trên board là bản hiển thị, đổi cả hai bằng một lệnh `scripts/tooling/card.mjs`. Bảng trạng thái nằm ở `scripts/ci/card-states.mjs`.

| Trạng thái | Label | Cột |
| --- | --- | --- |
| `up-next` | `status:up-next` | Up next |
| `in-progress` | `status:in-progress` | In progress |
| `needs-owner` | `status:in-progress`, `needs:owner` | Needs owner |
| `blocked` | `status:blocked` | Blocked |
| `done` | đóng issue, không còn `status:*`, `needs:*` | Done |

- `node scripts/tooling/card.mjs move <số> <trạng thái>`: đổi label rồi cột; `done` đóng card và cảnh báo nếu còn ô chưa tick.
- `node scripts/tooling/card.mjs sync <số>...`: đưa card vào đúng cột theo label hiện có.
- `node scripts/tooling/card.mjs create --type <loại> --title "<tiêu đề>" --body-file <file>`: tạo card `status:up-next`, đưa vào board.
- `node scripts/tooling/card.mjs create --type plan --from-plan <file>`: card từ plan của Claude Code (plan mode lưu ở `~/.claude/plans/*.md`, không vào backlog): tiêu đề `# ` đầu tiên (`--title` thay được), đoạn sau đó thành dòng `Mục tiêu:`, mỗi bước đánh số cấp ngoài cùng (dòng list hoặc heading) thành một ô của `## Tiến độ`; phần còn lại của plan không chép vào card.
- `node scripts/tooling/card.mjs tick <số> "<chữ trong ô>" [--undo] [--quote "<câu owner>"]`: tick (hoặc bỏ tick) đúng một ô; `--quote` đăng câu owner kèm ngày thành comment.
- Thread cloud: `gh api` REST đổi được label, không sửa được field board; lệnh in cảnh báo, chạy `sync` trên PC sau.

Agent dùng `gh` (`gh issue view|create|edit|comment` trong clone của repo).

## Chú thích thuật ngữ

- **Card**: một issue của repo, đại diện một việc.
- **Fine-grained token**: token GitHub giới hạn theo repo và quyền.
- **Board**: bảng Projects của GitHub, thẻ xếp theo cột.
