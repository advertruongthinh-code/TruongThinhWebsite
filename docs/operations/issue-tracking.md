# Theo dõi việc bằng GitHub Issues

## Rule

1. Issues của repo private [`TruongThinhWebsite-ops`](https://github.com/advertruongthinh-code/TruongThinhWebsite-ops/issues) là backlog; mỗi issue là một card. Git `main` của repo site giữ spec sống, `PRODUCT.md`, `design-system/` và evidence (mô tả PR), thắng khi lệch. ADR, bản nháp, trạng thái làm việc và nhật ký triển khai nằm trong issue của repo ops, không vào repo site ([docs-system](../specs/docs-system.md#r1-cấu-trúc-tài-liệu)). Repo site là public: không đưa backlog hay trao đổi với owner vào Issues của repo site.
2. Mọi việc có card trước khi làm. Điều phối tạo card (hoặc chọn card có sẵn) và ghi link trong brief trước khi giao; việc owner giao thẳng trong thread thì thread tự tạo.
3. Thread làm tiếp việc cũ: tìm card cũ (`gh issue list -R advertruongthinh-code/TruongThinhWebsite-ops --search "<từ khóa>"`) và cập nhật, không tạo trùng, không để card đứng yên. Card mới tạo bằng `card.mjs create` hoặc [template](#template) ([Board](#board)).
4. Label `tier:0` tới `tier:3` là [tầng rủi ro](agent-rule-verification-roles.md#tầng-rủi-ro-gọi-vai-nào) của việc (owner 2026-11-23: một thang duy nhất). Tầng 0-1: card nhỏ, chỉ tiêu đề, label trạng thái, link PR. Tầng 2: card có sổ việc. Tầng 3: card là sub-issue của một issue Plan tổng có sổ việc; quyết định kiến trúc ghi thành issue có label `type:adr`. Task từ 200 LOC ghi estimate.
5. Thread cập nhật ba mốc: nhận việc (label `status:in-progress`, dòng `Agent: <thread>` và `Next action: <việc kế tiếp>` trong thân issue), mở PR (comment link PR), merge (đóng issue kèm comment evidence, hoặc ghi việc còn mở). Merge xong, workflow `Card close` (`scripts/ci/close-card.mjs`, ops#28; chạy khi push lên `main`, Automerge gọi sau mỗi lần merge) tự đóng card trong dòng `Card:`, gỡ nhãn `status:*`, `needs:*` và comment link PR; card còn bước chưa tick thì chỉ comment, để mở; card đã bị đóng khi còn bước chưa tick (không phải đóng kiểu not planned, duplicate) thì comment báo; `Card: chờ tạo` thì không làm gì. Card còn mở sau merge: owner duyệt kết quả thì thread tick ô, chạy `card.mjs move <số> done`. Card con của Plan tổng: thread vẫn tự tick bước tương ứng trên issue cha.
6. Kẹt chờ owner, thiết bị, PR khác: label `status:blocked`, dòng `Next action` ghi chờ gì và ai gỡ. Issue `status:in-progress` và `status:blocked` luôn có `Agent` và `Next action`.
7. Mọi PR ghi dòng `Card: https://github.com/advertruongthinh-code/TruongThinhWebsite-ops/issues/<số>` trong mô tả hoặc commit message; `qa-docs` fail khi thiếu ([docs-system R4](../specs/docs-system.md#r4-đổi-code-là-đổi-spec)).
8. Chưa tạo được issue: ghi `Card: chờ tạo` cùng tên, trạng thái, bước kế tiếp trong mô tả PR; gate cho qua, điều phối backfill. Không giả lập update.
9. Mỗi đêm workflow `card-report` liệt kê PR merge trong 24 giờ thiếu link card, card `status:in-progress` tầng 2-3 chưa có sổ việc (trên issue hoặc issue cha), card đóng trong ngày còn bước chưa tick, card `type:plan` đã tick hết mà còn mở, và PR có dòng `Owner đổi:` (đổi quyết định owner hoặc xóa assert) để điều phối đối chiếu với lời owner; điều phối đọc mỗi sáng, sửa card lệch và báo owner một dòng nếu có.
10. Tạo card, đổi label, gộp card trùng, đổi tiêu đề không cần hỏi lại; card bị gộp đóng với lý do duplicate và comment "Đã gộp vào #<số>", không xóa.
11. Card không chép spec, state, evidence hay log; chỉ link.
12. `LOC` là source/test viết tay thêm, sửa, xóa; trừ generated, vendor, lockfile, formatting-only, Markdown.
13. Label `status:up-next` cộng thứ tự owner yêu cầu (ghi trong issue Trạng thái website); thứ tự không chứng minh việc xong hay chưa, đối chiếu spec/evidence trước khi làm card cũ.
14. Lượt CI đêm đỏ (owner 2026-11-22: đỏ từ 2026-11-14 mà không ai thấy): job `nightly-card` (`scripts/ci/nightly-card.mjs`) mở issue "Nightly CI đỏ" (label `nightly-ci`, `status:up-next`, `type:bug`) hoặc comment vào issue đang mở một dòng ngày, các bộ đỏ, link run; lượt xanh comment "xanh lại" và đóng issue. Điều phối giao thread sửa khi thấy issue.
15. Trạng thái chung của project (phase, việc đang làm, blocker, demo) nằm trong một issue ghim tên "Trạng thái website"; lệch evidence repo thì evidence thắng, sửa issue.
16. Mỗi đêm workflow `Card sweep` (`scripts/ci/sweep-cards.mjs`, ops#32; chạy được tay với `pr_days` để backfill) dọn backlog bằng `OPS_TOKEN`: card đã đóng thì gỡ nhãn `status:*`, `needs:owner`; PR merge trong 14 ngày mà card còn mở thì chạy lại logic của `Card close`; card `status:in-progress` không động tĩnh quá 7 ngày, trừ card `needs:owner`, nhận một comment nhắc đổi `status:blocked` hoặc đóng; card mở thiếu `type:*` hoặc có tên label không phải ASCII được liệt kê theo số trong job summary (chỉ báo). Trước phần card, không cần `OPS_TOKEN`: lượt kiểm `main` (`mainAuditErrors`, gọi `mainChainErrors` của `scripts/ci/main-chain.mjs`, design ops#63) đi theo cha thứ nhất của `main` trong 26 giờ qua; mỗi commit phải là merge commit của một PR vào `main` đã merge mà head có `static-release` và `qa-docs` xanh. Commit sai thì job đỏ, summary ghi số commit đã kiểm và từng commit sai. Việc local theo cùng rule: mỗi card một branch, một PR gộp mọi commit của việc đó.
17. Ô tick phản ánh tiến độ (owner 2026-12-06): xong bước nào và đã kiểm thì tick ngay trong lượt đó, trên card và trên issue Plan cha; việc bị revert thì bỏ tick, ghi lý do một dòng. Chỉ dùng ô tick cho bước, không dùng cho lựa chọn.

## Sổ việc trên card

Card tầng 2 và issue Plan tổng của tầng 3. Thân issue: **Mục tiêu**, **Spec/Nguồn** (link Git);
heading `## Việc kỹ thuật` rồi mỗi bước một ô `- [ ]` (tầng 3: mỗi bước khớp một sub-issue của issue này), dòng `Plan đã duyệt: <link tin owner>`;
Plan tổng thêm gate owner, thứ tự phụ thuộc và việc owner cần làm ở cuối. Plan chốt (agent tự quyết, owner 2026-12-07) thì thread viết plan tạo sổ việc ngay trong lượt đó, không chờ PR; mỗi PR merge thì tick bước của mình. `qa:docs` đọc issue và chặn PR thiếu sổ việc ([docs-system R11](../specs/docs-system.md#r11-rule-agentsmd-máy-kiểm-được));
`## Quyết định` quyết định owner kèm ngày; `## Ghi chú` số đo, link phụ. Owner giao thêm thì thêm bước trước khi làm;
dòng chưa tick chỉ bỏ khi owner nói bỏ; trước khi báo xong, mở PR, merge, resolve: đọc lại issue, nêu từng dòng chưa tick.

## Mẫu issue và PR

Học từ PrintWork (owner 2026-12-06, [ops#67](https://github.com/advertruongthinh-code/TruongThinhWebsite-ops/issues/67)). Mẫu issue nằm ở `.github/ISSUE_TEMPLATE/` của repo ops: `plan.md`, `task.md`, `bug.md`, `qa.md`, `adr.md`, `batch.md` (card thường trực như "Sửa nhỏ chờ gom"); mẫu PR ở `.github/pull_request_template.md`. Hook HK13, HK14 và `qa:docs` kiểm cùng một bộ hàm ([hooks](hooks.md), [docs-system R11](../specs/docs-system.md#r11-rule-agentsmd-máy-kiểm-được)).

Thân issue, theo thứ tự:

1. Dòng đầu: `Mục tiêu`, `Thuộc Plan`, `Agent`, `Next action`, `Spec/Nguồn` (bug: `Hiện tượng`, `Mong đợi`, `Ảnh hưởng`, `Mức`, `Bằng chứng`).
2. `## Tiến độ`: đúng 5 ô, đúng chữ và thứ tự: `Đã rõ yêu cầu`, `Đã làm xong`, `Đã kiểm và review`, `Đã lên main`, `Owner nghiệm thu`. Ô cuối chỉ tick khi owner đồng ý, kèm comment trích lời và ngày (`card-tick.mjs --quote`).
3. `## Việc kỹ thuật`: mỗi việc kỹ thuật một ô; `Plan đã duyệt: <link>`. Việc đã nằm ở `Tiến độ` (review, owner duyệt) không lặp lại ở đây.
4. Task tier 2-3: `## Tệp sẽ sửa`, `## Rủi ro`, `## Cách hoàn tác`, `## Cách kiểm`.
5. `## Quyết định` (quyết định owner kèm ngày), `## Ghi chú`.

Tier 0-1 giữ rule ở mục trên: chỉ tiêu đề, label `type:*`, link PR; `Tiến độ` bắt buộc từ tier 2 và với mọi Plan. Tiêu đề issue giữ tiền tố (`Plan:`, `Lỗi:`, `ADR:`).

Tick ô ngay khi tiến độ đổi: `node scripts/tooling/card-tick.mjs <số> "<đoạn chữ của ô>" [--undo] [--quote "<câu owner>"]`; lệnh chỉ đổi đúng một ô và đọc lại `updatedAt` ngay trước khi ghi và dừng nếu card vừa đổi (giảm nguy cơ ghi đè, không loại trừ: GitHub không có ghi có điều kiện cho thân issue).

PR: tiêu đề `type(scope): mô tả` bằng tiếng Anh (type: feat, fix, docs, chore, test, refactor, ci, perf; `scope`: vùng như `site`, `cms`, `hook`, `tooling`, `docs`, `ci`). Thân: các dòng máy kiểm ở đầu (`Card:`, `Design:`, `Spec:`, `Route:`, `Review:`, ...), rồi `## Đã làm`, `## Còn mở cần kiểm` (không có thì "Không có"), `## Kiểm`, `## Review độc lập`. Commit: `type(scope): mô tả`, cuối thông điệp `Refs <link card>`. Không dùng `Closes`, `Fixes`, `Resolves` trong commit và mô tả PR (`qa:docs` kiểm): card nằm ở repo ops và `Card close` mới đóng khi hết ô chưa tick.

## Label và quyền

Mọi tên label, cột board và giá trị trạng thái bằng tiếng Anh; tiêu đề, thân card bằng tiếng Việt (owner 2026-12-06).

| Label | Nghĩa |
| --- | --- |
| `type:plan`, `type:task`, `type:bug`, `type:qa`, `type:adr` | Loại; mỗi issue và mỗi PR có đúng một |
| `status:up-next`, `status:in-progress`, `status:blocked` | Trạng thái card; issue đóng là xong |
| `needs:owner` | Card chờ owner duyệt, đi cùng `status:in-progress`. Chỉ cho card; PR chờ duyệt dùng `hold` |
| `tier:0` tới `tier:3` | Tầng rủi ro |
| `nightly-ci`, `priority:P1` | Card CI đêm |

Agent gắn `type:*` khi tạo (`gh pr create --label type:<loại>`; `card.mjs create` bắt buộc `--type`). Máy đỡ khi quên: workflow `Owner gate` gắn `type:task` cho PR thiếu (kể cả Dependabot), workflow `Issue label` (`.github/workflows/issue-label.yml`, cùng file ở repo ops) gắn `type:task` cho issue mới hoặc mở lại thiếu; thread đổi sang loại đúng khi cần.

Label của repo ops được dọn một lần theo bộ trên: gắn `type:*` trước, xuất danh sách label và issue đang mang ra file, owner xác nhận rồi mới xóa label mặc định của GitHub. Sau đợt dọn, label dùng chung chỉ thêm, không xóa hay đổi tên.

## Board

Board private [TruongThinh Website Roadmap](https://github.com/users/advertruongthinh-code/projects/3), gắn repo site và repo ops. Label là nguồn chuẩn (gate đọc); cột Status trên board là bản hiển thị, đổi cả hai bằng một lệnh `scripts/tooling/card.mjs`. Bảng trạng thái nằm ở `scripts/ci/card-states.mjs`.

| Trạng thái | Label | Cột |
| --- | --- | --- |
| `up-next` | `status:up-next` | Up next |
| `in-progress` | `status:in-progress` | In progress |
| `needs-owner` | `status:in-progress`, `needs:owner` | Needs owner |
| `blocked` | `status:blocked` | Blocked |
| `done` | đóng issue, không còn `status:*`, `needs:*` | Done |

- `node scripts/tooling/card.mjs move <số> <trạng thái>`: đổi label rồi cột; `done` đóng card và cảnh báo nếu còn bước chưa tick.
- `node scripts/tooling/card.mjs sync <số>...`: đưa card vào đúng cột theo label hiện có (card tạo trên web, hoặc đóng bởi workflow).
- `node scripts/tooling/card.mjs create --type <loại> --title "<tiêu đề>" --body-file <file> [--label tier:<n>]`: tạo card `status:up-next`, đưa vào board; frontmatter của template tự bỏ.
- Thread cloud: `gh api` REST đổi được label, không sửa được field board; lệnh in cảnh báo, chạy `sync` trên PC sau.
- Owner trả lời bằng tin nhắn hoặc comment, không kéo thẻ: kéo thẻ không đổi label.

## Template

Template ở `.github/ISSUE_TEMPLATE/` của repo ops: `plan.md` (`type:plan`), `task.md` (`type:task`), `bug.md` (`type:bug`; phát hiện QA đổi sang `type:qa`). Hai card thường trực: "Sửa nhỏ chờ gom", "Nợ kỹ thuật".

CI của repo site dùng hai fine-grained token, cả hai chỉ cho repo `TruongThinhWebsite-ops`:

- `OPS_TOKEN_READ` (Issues: chỉ đọc), secret của repo, cho `qa-docs` và `card-report`. `qa-docs` chạy code của branch PR,
  nên ai push được branch thì đọc được issue repo ops; quyền chỉ đọc giới hạn thiệt hại ở mức lộ nội dung. PR từ fork không
  nhận secret.
- `OPS_TOKEN` (Issues: đọc và ghi), secret của environment `ops` (Deployment branches: chỉ `main`), chỉ cho job
  `nightly-card` và workflow `Card close`. Branch sửa workflow không đọc được secret của environment này.

Log và job summary của repo site là public: script chỉ in số issue (`ops#<số>`), không in tiêu đề hay nội dung issue.
Thiếu secret: gate card chỉ cảnh báo, riêng tầng 2-3 fail.
Agent dùng `gh` (`gh issue view|create|edit|comment -R advertruongthinh-code/TruongThinhWebsite-ops`).

## Chú thích thuật ngữ

- **Card**: một issue trong repo `TruongThinhWebsite-ops`, đại diện một việc.
- **Sub-issue**: issue con gắn dưới một issue cha trên GitHub.
- **Sổ việc**: heading `Việc kỹ thuật` và danh sách ô tick trong thân issue.
- **Fine-grained token**: token GitHub giới hạn theo repo và quyền.
- **Board**: bảng Projects của GitHub, thẻ xếp theo cột.
- **Template**: khung thân issue có sẵn khi tạo card.
