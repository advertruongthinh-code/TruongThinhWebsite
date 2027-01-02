---
title: Hệ thống tài liệu gọn, spec sống theo code
status: live
updated: 2027-01-02
source:
  - scripts/docs/check-docs.mjs
  - scripts/docs/stale-docs.mjs
  - scripts/docs/agents-rules.mjs
  - scripts/docs/design-docs.mjs
  - scripts/docs/issue-pr-rules.mjs
  - scripts/tooling/card.mjs
  - .github/pull_request_template.md
  - .github/workflows/docs.yml
tests:
  - scripts/docs/check-docs.mjs
  - tests/tooling/docs-malformed-link.test.mjs
  - tests/tooling/issue-pr-rules.test.mjs
  - tests/tooling/docs-sync-local.test.mjs
  - tests/tooling/agents-rules.test.mjs
  - tests/tooling/docs-budget.test.mjs
---

# Hệ thống tài liệu gọn, spec sống theo code

## Mục đích

Owner đọc được toàn bộ tài liệu đang có hiệu lực; agent mới đọc một spec là
implement đúng, không phải lần qua lịch sử. Mỗi phần website có đúng một spec
mô tả code đang chạy; code đổi thì spec đổi trong cùng PR. Ngôn ngữ thiết kế
nằm trong một Design System dùng chung cho website, Impeccable và claude.ai.

## Yêu cầu

### R1. Cấu trúc tài liệu

Cây đích (mọi path khác dưới `docs/` bị xóa hoặc gộp). ADR và bản nháp nằm trong issue; file của repo chỉ giữ tài liệu sống đã duyệt, nên không có `docs/decisions/`:

```text
AGENTS.md, README.md             rule agent, lối vào
PRODUCT.md                        product truth (Impeccable đọc)
DESIGN.md                         GENERATED từ design-system/ (Impeccable đọc)
design-system/                    nguồn chuẩn visual, publish lên claude.ai
.impeccable/surfaces/             brief theo route, chỉ link design-system
docs/index.md                     bản đồ tài liệu
docs/goal.md, docs/terminology.md
docs/architecture.md              runtime, build, ranh giới CMS
docs/designs/site/<capability>.md spec sống của site public, một file một capability
docs/designs/cms/<capability>.md  spec sống của CMS
docs/designs/shared/<capability>.md spec dùng chung (docs, Design System, CI, phát hành)
docs/designs/*/SITEMAP.md         chỉ mục spec của từng thư mục (chuẩn EGM)
docs/reference/                   tài liệu tham khảo, không phải target
docs/third-party-notices.md       giấy phép thư viện, font
docs/hooks.md                     lời chặn của hook (mỗi HKn một mục)
src/**/README.md                  README Peanuts, Hay cạnh code (R12)
scripts/**/README.md, tests/README.md  runbook cạnh code: tooling, CI trên PC, CMS, thiết bị
```

```gherkin
Given cây tài liệu sau đại tu
When liệt kê file Markdown dưới docs/
Then không còn docs/verification/, docs/archive/, docs/reports/,
  docs/design/, docs/frontend/, docs/backend/
And mọi link Markdown nội bộ trỏ tới file và anchor tồn tại
```

### R2. Capability map và spec sống

Spec sở hữu có `source:` khớp file và tham gia gate sync (R4). Spec con có `source: []`, tả một lát hành vi trong
file của spec sở hữu; spec sở hữu link tới spec con trong bảng R hoặc Mục đích, và code hay test trích dẫn tên spec con.

Danh sách spec của từng thư mục nằm trong `SITEMAP.md` của nó; file nào thuộc spec nào đọc ở `source:` của spec.

Mỗi spec theo `docs/designs/shared/_template.md` mới:

1. Frontmatter: `title`, `status` (`live`, `planned`, `dormant`),
   `source` (glob file spec sở hữu), `tests` (file test), `updated`.
2. `## Mục đích`: capability làm gì cho ai, ranh giới với capability khác.
3. `## Hành vi`: requirement đánh số `R1..Rn`, mỗi requirement có ít nhất một
   scenario Gherkin; câu không chắc ghi `[CẦN LÀM RÕ: ...]`.
4. `## Giao diện và dữ liệu`: bảng DOM hook, attribute, data file, hàm public.
5. `## UI`: link tới component trong `design-system/`; không chép token.
6. `## Kiểm tra`: bảng `R` -> test hoặc command; requirement chưa có test ghi
   "chưa có test".
7. `## Gate còn mở`: chỉ việc NOT PASS chưa đóng; xóa dòng khi đóng.

Không có mục lịch sử, delta, correction hay evidence có ngày; Git log và PR giữ. Cụ thể:

- Spec chỉ tả hành vi hiện tại: không bảng "Hiện tại / Sau", không ngày, không số PR, không log đo; kết quả đo ghi một
  dòng "đạt trên <máy>" trong Kiểm tra.
- Việc chưa làm nằm ở "Gate còn mở" của spec sở hữu, không có file spec riêng cho kế hoạch.
- Một hành vi ghi ở một spec; chỗ khác link, không chép.
- Số đếm nội dung (card, slide, figure) chỉ ghi khi là luật, lấy từ data lúc viết và ghi "tính từ catalog".

```gherkin
Given một spec trong docs/designs/
When owner đọc file
Then mọi câu mô tả hành vi khớp source hiện tại hoặc nằm trong "Gate còn mở"
```

### R3. Spec được viết lại từ code

Spec mới viết từ source và test hiện tại, không chép từ spec cũ. Spec cũ chỉ
dùng để tìm intent owner đã duyệt. Khi intent đã duyệt khác code, ghi khác biệt
vào "Gate còn mở" và hỏi owner; không tự sửa code hoặc spec cho khớp.

### R4. Đổi code là đổi spec

`pnpm qa:docs` (chạy cả trong CI) chạy các check dưới đây (check riêng của Design System ở [design-system R1, R6](design-system.md#r6-dòng-nguồn-và-gate-component)):

| Check | Fail khi |
| --- | --- |
| ownership | File Git quản lý trong `src/`, `scripts/search/`, `scripts/site/` (trừ ảnh, video, font, icon) không thuộc `source` của spec nào; lỗi nêu từng file |
| sync | Branch đổi file thuộc `source` của spec mà không đổi spec đó, và cả mô tả PR lẫn commit message trên branch không có dòng `Spec: không đổi - <lý do>` |
| card | Chạy trên PR (có `PR_NUMBER` hoặc `PR_BODY`), trừ PR mức Nhẹ (chỉ Markdown ngoài spec, runbook, Design System, `PRODUCT.md`, rule agent, nội dung trong `src/` trừ README; owner 2026-12-15), mà cả mô tả PR lẫn commit message trên branch không có dòng `Card: <link issue>` hoặc `Card: chờ tạo` ([theo dõi việc](../../../AGENTS.md#card-label-board)) |
| done | Mô tả PR hoặc commit message có dòng `Done: <chữ ô>; <chữ ô>` (hoặc `Done: none`) mà một mục khớp 0 hoặc nhiều ô chưa tick của card trong dòng `Card:` (đọc card thật qua API, bỏ dấu câu, backtick, hoa thường; #1668); thiếu dòng `Card:` cũng fail; PR đã đóng hoặc đã gộp thì bỏ qua; chạy local không có `GH_TOKEN`, hoặc không đọc được card (thread cloud), chỉ cảnh báo |
| sync cap | Có dòng `Spec: không đổi` nhưng doc bị chạm đã trễ từ 5 commit nguồn tại merge base: PR phải sửa doc đó (owner 2026-12-14, card #1576) |
| tests | Mục `tests:` của spec không khớp file nào Git quản lý (spec `planned` được miễn) |
| suite | Chạy trên PR (trừ bot) đổi file `shared` của `tests/ci-suites.json` mà cả mô tả PR lẫn commit message không có dòng `Suite: <id bộ>` hợp lệ hoặc `Suite: không - <lý do>` ([bộ test CI R4](ci-test-suites.md#r4-chạy-song-song-và-độc-lập)) |
| budget | File agent nạp theo trigger quá ngân sách byte (R9); tài liệu không giới hạn số dòng (owner 2026-12-06) |
| links | Link Markdown nội bộ hoặc anchor gãy |

```gherkin
Given PR sửa src/site/masonry/layout.mjs
And không sửa docs/designs/site/advertising-masonry.md
And mô tả PR và commit message trên branch không có dòng "Spec: không đổi - ..."
When agent chạy pnpm qa:docs ở máy mình, hoặc CI chạy trên PR
Then check sync fail và nêu tên spec cần cập nhật
```

Spec tham gia ownership và sync qua glob `source:`; `_template.md`, `SITEMAP.md` không tham gia; ownership quét
`src/`, `scripts/search/`, `scripts/site/`. `docs/hooks.md`, `docs/architecture.md` và README dưới `scripts/` có `source:` cũng vào cổng sync (không vào
ownership). Glob `source:` không khớp file nào thì `qa:docs` đỏ, trừ spec `planned`.

Dòng miễn không chứng minh doc còn đúng. `node scripts/docs/stale-docs.mjs --min 5` in các doc có từ 5 commit vào source kể
từ lần doc đổi gần nhất (chỉ đọc Git, không phải gate); workflow `card-report.yml` ghi bảng này vào tóm tắt
lượt chạy đêm. Doc có tên trong bảng thì chạy skill `egm-drift-report` trên doc đó và sửa trong một PR. Spec con (`source: []`) không có dòng
riêng trong bảng vì code của nó nằm trong file của spec sở hữu; kiểm spec con cùng lượt với spec sở hữu. Dòng miễn trong commit message có hiệu lực cho cả PR; chạy local thì so với `origin/main` (`pnpm qa:suite
--changed` chạy nó trước). Trigger, runner và cách đọc mô tả PR nằm trong [`docs.yml`](../../../.github/workflows/docs.yml)
và [`check-docs.mjs`](../../../scripts/docs/check-docs.mjs). Sync chạy trong workflow `docs.yml` trên mọi PR,
kể cả khi chỉ sửa mô tả PR, và khi gỡ nhãn hoặc PR rời draft, để gỡ `hold` kích lại Docs và Automerge; script đọc mô tả PR qua API lúc chạy, nên re-run một lần đỏ cũ sau khi sửa mô tả cũng
đọc bản mới. Trên PR, gate so với nhánh đích mới nhất (`origin/main`), nên không đọc dòng của PR khác vừa gộp.

### R5-R7. Design System, Impeccable và publish

Cấu trúc `design-system/`, preview component, `DESIGN.md` cho Impeccable và bước publish lên claude.ai thuộc
[Design System và Impeccable](design-system.md).

### R9. Trạng thái, index và rule agent

- Trạng thái làm việc (phase, việc đang làm, blocker, next action) nằm ở issue ghim Trạng thái website, không trong file của repo.
- `docs/index.md`: bảng "việc cần làm" -> file.
- `AGENTS.md` giữ rule, routing, card và tool theo kiểu PrintWork, không link runbook; runbook nằm ở README cạnh code,
  lời chặn hook ở `docs/hooks.md`; không còn `docs/operations/` (owner 2026-12-19).
- Ngân sách context: một task nạp trang Trạng thái + card + `AGENTS.md` + một rule module + một spec,
  không nạp cả thư mục. File `docs/reference/` chia theo họ
  sản phẩm để brief chỉ nạp họ cần. Ngân sách byte trong `check-docs.mjs`:
  `AGENTS.md` 20000 (file duy nhất mọi task nạp; owner 2026-12-19 bảo hấp thụ `docs/operations/` vào AGENTS.md, agent chọn 20000 như PrintWork, dưới mức 24000 mà Antigravity cắt), mỗi file `docs/reference/` 24000; vượt thì tách.

### R10. Issues chỉ giữ backlog

Card, label và board theo [theo dõi việc](../../../AGENTS.md#card-label-board); issue không chứa spec nháp hay evidence.

### R11. Rule AGENTS.md máy kiểm được

Mỗi lần sửa agent mà rule đó máy kiểm được thì thêm check, không chỉ thêm chữ (owner 2026-11-15). `pnpm qa:docs` chạy
các check trong `scripts/docs/agents-rules.mjs`. Check chỉ giữ thứ bảo vệ sản phẩm, dữ liệu, secret; hình thức PR, card và plan không có check (owner 2026-12-10, #1365). Hook `scripts/tooling/pre-tool-guard.mjs` chặn agent đọc secret, force-push trước khi chạy lệnh (lớp phụ, [rule hook](../../hooks.md)):

PR bỏ hoặc viết lại câu spec có ngày owner, hay xóa assertion test, cần lời owner: dòng `Owner đổi: <link>` hoặc, khi owner duyệt trong chat agent, `Owner đổi: chat <ngày> "<lời owner nguyên văn>"` (owner 2026-12-13); `card-report` liệt kê các dòng này để điều phối đối chiếu.

Từ #1668, assertion bị sửa cũng bị khóa: dòng assertion cũ không còn nguyên văn (bỏ thụt lề) trong file mà file vẫn thêm assertion khác cần dòng `Test đổi: <lý do>`, trừ test gate trong `tests/tooling/` cần `Owner đổi:`; xóa assertion mà không thêm vẫn chỉ mở bằng `Owner đổi:`; `Test đổi:` không mở khóa câu spec. Dòng `Done:` là ngoại lệ có check của card (bảng R4); mục khớp ô có chữ owner bị từ chối, ô đó tick bằng `card.mjs tick --quote`.

Ratchet test bỏ qua (#1671): nhánh không được thêm test `skip`, `todo` (trong file test) hay dấu nợ `shortcut:` (trong code) nhiều hơn số bỏ đi, trừ khi mô tả PR hoặc commit có dòng `Skip: <lý do>` (`skipRatchetErrors`).

Mỗi check là một hàm `*Errors` trong `scripts/docs/agents-rules.mjs`; lời lỗi nêu điều kiện fail và dòng miễn (nếu có), test trong `tests/tooling/agents-rules.test.mjs`.

`hold` chỉ do owner gắn, hoặc agent gắn khi owner yêu cầu cụ thể cho một PR (owner 2026-12-13); không script nào tự gắn, PR có `hold` không tự gộp ([phát hành tĩnh R10](static-release.md#r10-gate-ci)).

### R12. README cạnh code

Mỗi thư mục code dưới `src/` có `README.md` theo chuẩn EGM, viết bằng skill `egm-bootstrap`: Peanuts (thư mục có file
code: Overview, Interface, Invariants, Side Effects, Verification) và Hay (thư mục gom: tổng quan hệ thống và link tới
README con). Hai Hay là lối vào: [CMS](../../../src/worker/README.md) (`src/worker`, `src/admin`, `src/db`, `src/cms`) và
[site](../../../src/site/README.md) (`src/site`, `src/search`). README link spec sở hữu trong `docs/designs/`, không chép
hành vi của spec; được commit như mọi file khác.

`pnpm qa:docs` (cùng lượt với sync R4) fail khi branch đổi file `.js`, `.mjs`, `.cjs`, `.ts`, `.sql` dưới `src/` mà không
đổi README gần nhất (thư mục của file, không có thì thư mục cha gần nhất tới `src/`), và cả mô tả PR lẫn commit message
không có dòng `README: không đổi - <lý do>`. README không thuộc spec nào (ownership bỏ qua), không vào bản dựng site hay
admin (`prepare-static-assets.mjs`, `build-admin.mjs` lọc tên `README.md`). PR chỉ đổi README không kích bộ test (`ignore` của `tests/ci-suites.json`) và không đòi dòng `Spec:`.

```gherkin
Given PR sửa src/site/masonry/layout.mjs
And không sửa src/site/masonry/README.md
And mô tả PR và commit message không có dòng "README: không đổi - ..."
When pnpm qa:docs chạy
Then check readme drift fail và nêu README cần cập nhật
```

## Ranh giới

- Luôn: viết tiếng Việt, giữ English technical term; dùng
  [tên gọi chuẩn](../../terminology.md); mỗi bước một PR nhỏ vào `main`.
- Hỏi trước: đổi `PRODUCT.md`, đổi hành vi website để
  khớp spec.
- Không: xóa vĩnh viễn card (gộp thì đóng kèm comment); chạy semantic Graphify khi chưa được yêu cầu; sửa card mà thread khác đang giữ.

## Kiểm tra

| R | Cách kiểm |
| --- | --- |
| R1 | `pnpm qa:docs` (links) và liệt kê thư mục |
| R2, R4, R9 | `pnpm qa:docs` (ownership, sync, budget) |
| R12 | `pnpm qa:docs`; `tests/tooling/docs-sync-local.test.mjs` (README gate), `tests/tooling/admin-output.test.mjs` (README không vào bản dựng) |
| R11 | `pnpm qa:docs`; `tests/tooling/agents-rules.test.mjs`, `tests/tooling/issue-pr-rules.test.mjs`, `tests/tooling/docs-sync-local.test.mjs` (lượt PR giả lập) |
| R3 | Agent đối chiếu từng requirement với source và test khi review PR |
| R5-R7 | Xem [Design System và Impeccable](design-system.md#kiểm-tra) |
| R10 | Owner xem Issues |
| Gate link | `tests/tooling/docs-malformed-link.test.mjs`: link mã hóa phần trăm hỏng thì gate báo rõ, không crash |
