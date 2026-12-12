---
title: Hệ thống tài liệu gọn, spec sống theo code
status: live
updated: 2026-12-12
source:
  - scripts/docs/check-docs.mjs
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

## Chuẩn áp dụng

Giữ agent-skills (đã cài, lifecycle trong `AGENTS.md`; ADR là issue label `type:adr`); không cài spec-kit.

| Tiêu chí | agent-skills | spec-kit |
| --- | --- | --- |
| Đã có trong stack | Có, plugin pin | Không, cần CLI Python `specify` |
| Định dạng spec | Không ép, cho phép giữ format project | `specs/NNN-feature/` theo từng feature |
| Spec hiện hành theo phần website | Tự tổ chức được | Không có sẵn; spec tích theo feature |
| Command | `/spec`, `/plan`, `/build` | `/speckit-*` trùng vai trò |

Mượn từ spec-kit: marker `[CẦN LÀM RÕ: câu hỏi]` thay cho đoán. Mượn cách tách
của OpenSpec: spec mô tả sự thật hiện tại; thay đổi đang làm là diff của PR.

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
docs/operations/*.md              runbook: tooling, release, thiết bị, theo dõi việc
src/**/README.md                  README Peanuts, Hay cạnh code (R12)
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

| ID | Spec sở hữu | Source chính | Spec con |
| --- | --- | --- | --- |
| shell | `site-shell.md` | header, menu, footer, locale, chuyển trang; `style.css`, `motion.js`, `assets/brand/` | `scroll-feel.md`, `phone-header-scroll.md`, `logo-route-crossfade.md`, `first-load-parity.md`, `hero-typography.md` |
| home | `page-home.md` | `src/site/index.html`, logo khách, dải công trình | |
| detail-pages | `detail-pages.md` | residential, commercial, about; `detail.css`, `detail.js` | |
| masonry | `masonry.md` | phần chung mọi masonry: `masonry/host.mjs`, `masonry/mount-budget.mjs` | `advertising-masonry.md`, `advertising-detail.md`, `projects.md` (phần riêng từng trang) |
| adv-masonry | `advertising-masonry.md` | `advertising-products/index.html`, catalog, layout, random, media contract | `media-card.md`, `media-seo.md`, `loading-glass-and-page-entry.md` |
| adv-skeleton | `advertising-skeleton.md` | batch skeleton cuối masonry, `masonry/skeleton-flow.mjs`, `image-palette.mjs` | `advertising-cta-center-parallax.md` |
| adv-detail | `advertising-detail.md` | `masonry/suggestion-slideshow.mjs`; trang card `p/<id>`: primary, related, suggestion | `primary-video-player.md`, `advertising-cta-center-parallax.md` (R9, R10: CTA cuối related, card vòng primary) |
| adv-viewer | `advertising-viewer-touch-zoom.md` | `masonry/detail-viewer.mjs` | |
| adv-taxonomy | `advertising-taxonomy.md` | `taxonomy.mjs`: cụm, sản phẩm, tag, trang index | |
| adv-search | `advertising-search.md` | `src/search/`, `src/site/search/`, `scripts/search/`: tìm kiếm theo nghĩa | `search-bar.md` |
| glass | `glass-surface.md` | `masonry/glass-surface.mjs` | |
| media | `media-delivery.md` | biến thể ảnh, `media-lib/responsive-image.mjs`, `head-inline.js`, `build-image-variants.mjs` | |
| progressive | `progressive-loading.md` | `sw.js`, `media-lib/colors.mjs` | |
| video | `video-delivery.md` | `build-video-ladder.mjs`, `media-lib/video-source.mjs` | |
| release | `static-release.md` | `scripts/site/` (trừ biến thể ảnh), preview, `_headers`, `404.html`, demo Cloudflare | |
| ci-suites | `ci-test-suites.md` | `ci.yml`, `tests/ci-suites.json`, `scripts/ci/` | |
| ci-evidence | `ci-evidence-shots.md` | `scripts/ci/evidence-shots.mjs`, job `evidence`: ảnh evidence do CI chụp | `ci-test-suites.md` |
| content-tests | `content-independent-tests.md` | `content-contract.mjs` | |
| design-system | `design-system.md` | `scripts/docs/build-*`, `capture-*`, `stage-*` | |
| docs | `docs-system.md` | `check-docs.mjs`, PR template, `docs.yml` | |
| cms | `cms.md` | contract CMS; `src/worker/`, `src/db/migrations/`, `wrangler.toml` (admin Worker) | |
| cms-content | `cms-content.md` | nội dung CMS: kiểu nội dung, media, card, layout, menu, soạn chữ | |
| cms-data | `cms-data.md` | dữ liệu CMS: bảng D1, bản chụp, redirect slug, biến thể media, đường dựng CI, bảng lệnh | |
| cms-editor | `cms-editor.md` | `src/admin/`, `scripts/cms/`: khung editor, danh sách nội dung, xem trước, soạn bài và trang, nháp và lưu | |
| cms-editor-media | `cms-editor-media.md` | `src/admin/media/`: thư viện, upload ảnh và video, khung crop, card (planned) | |
| cms-account | `cms-account.md` | đăng xuất, đá phiên, một nơi sửa, cài đặt, bố cục và nháp theo tài khoản, phím tắt | `cms-dock.md`, `cms-editor.md` |
| cms-editor-ops | `cms-editor-ops.md` | `src/admin/ops/`, `release.yml`: trạng thái staging, phát hành, rollback, thùng rác, nhật ký, tài khoản | |
| seo | `seo.md` | SEO cho người, Google và AI (planned, tạm dừng) | |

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
8. `## Chú thích thuật ngữ`.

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

`pnpm qa:docs` (thêm vào CI) chạy năm check (check riêng của Design System ở [design-system R1, R6](design-system.md#r6-dòng-nguồn-và-gate-component)):

| Check | Fail khi |
| --- | --- |
| ownership | File Git quản lý trong `src/site/` (trừ ảnh, video, font, icon) không thuộc `source` của spec nào; lỗi nêu từng file |
| sync | Branch đổi file thuộc `source` của spec mà không đổi spec đó, và cả mô tả PR lẫn commit message trên branch không có dòng `Spec: không đổi - <lý do>` |
| card | Chạy trên PR (có `PR_NUMBER` hoặc `PR_BODY`) mà cả mô tả PR lẫn commit message trên branch không có dòng `Card: <link issue>` hoặc `Card: chờ tạo` ([theo dõi việc](../../operations/issue-tracking.md#rule)) |
| budget | File agent nạp theo trigger quá ngân sách byte (R9); tài liệu không giới hạn số dòng (owner 2026-12-06) |
| links | Link Markdown nội bộ hoặc anchor gãy |

```gherkin
Given PR sửa src/site/masonry/layout.mjs
And không sửa docs/designs/site/advertising-masonry.md
And mô tả PR và commit message trên branch không có dòng "Spec: không đổi - ..."
When agent chạy pnpm qa:docs ở máy mình, hoặc CI chạy trên PR
Then check sync fail và nêu tên spec cần cập nhật
```

Spec tham gia ownership và sync qua danh sách glob `source:` trong frontmatter;
`_template.md` và `SITEMAP.md` không tham gia. Ownership chỉ quét `src/site/`; source ngoài đó
(như `src/worker/` của `cms.md`) khai `source:` để sync áp dụng. Sync chạy trong workflow `docs.yml` trên mọi PR,
kể cả khi chỉ sửa mô tả PR, và khi gỡ nhãn hoặc PR rời draft, để gỡ `hold` kích lại Docs và Automerge; script đọc mô tả PR qua API lúc chạy, nên re-run một lần đỏ cũ sau khi sửa mô tả cũng
đọc bản mới. Chạy ở máy agent (không có `DOCS_BASE`, không có `CI`), sync so với `origin/main` và đọc commit message
trên branch, nên agent thấy spec nào cần sửa hoặc miễn trước khi push, không phải sau khi PR đỏ; `pnpm qa:suite --changed`
chạy check này trước ([ci-test-suites R6](ci-test-suites.md#r6-chạy-local-cùng-lệnh-với-ci)). Dòng miễn trong commit
message có hiệu lực cho cả PR và không mất khi mô tả PR bị viết lại. PR của Dependabot (chỉ nâng version action và npm) bỏ qua
sync. PR template có mục "Spec" để agent ghi spec đã cập nhật hoặc lý do không đổi. `docs.yml` chạy trên cùng runner với job PR của CI: `ubuntu-latest`, hoặc runner PC khi biến repo `CI_RUNNER` có giá trị và lượt chạy do owner tạo ([R10 static-release](static-release.md#r10-gate-ci), [CI trên PC](../../operations/pc-ci.md)).

### R5-R7. Design System, Impeccable và publish

Cấu trúc `design-system/`, preview component, `DESIGN.md` cho Impeccable và bước publish lên claude.ai thuộc
[Design System và Impeccable](design-system.md).

### R8. Lịch sử ra khỏi cây thư mục

Xóa `docs/verification/`, `docs/archive/`, `docs/reports/`, `tasks/archive/`
và spec cũ đã được thay. Git history giữ bản gốc. Gate
NOT PASS còn mở chuyển vào mục "Gate còn mở" của spec sở hữu. Evidence của mỗi
thay đổi mới nằm trong mô tả PR.

### R9. Trạng thái, index và rule agent

- Trạng thái làm việc (phase, việc đang làm, blocker, next action) nằm ở issue ghim Trạng thái website, không trong file của repo.
- `docs/index.md`: bảng "việc cần làm" -> file.
- `AGENTS.md` và `docs/operations/` cập nhật path mới; living-docs
  gate trỏ tới `pnpm qa:docs` thay vì checklist chữ. `docs/operations/` chỉ giữ kiến thức miền và runbook
  (ảnh AI, hook, CI trên PC, CMS, tool); quy trình làm việc không có file riêng (owner 2026-12-10, ops#77).
- Ngân sách context: một task nạp trang Trạng thái + card + `AGENTS.md` + một rule module + một spec,
  không nạp cả thư mục. File `docs/reference/` chia theo họ
  sản phẩm để brief chỉ nạp họ cần. Ngân sách byte trong `check-docs.mjs`:
  `AGENTS.md` 6000 (file duy nhất mọi task nạp; #1365), rule media AI `design-system/ai-media.md` 24000,
  chuỗi ảnh `design-system/image-series.md` 8000, mỗi file `docs/reference/` 24000; vượt thì tách, không nới số.
  Ngoại lệ (owner 2026-11-12): mỗi chủ đề một file rule duy nhất, không rải nhiều file, nên
  rule media AI gom một file với ngân sách riêng ở trên.

### R10. Issues chỉ giữ backlog

Card (issue repo `TruongThinhWebsite-ops`) gồm tiêu đề, label và link PR (owner 2026-12-10, ops#77; chuyển sang Issues
owner 2026-11-30). Không spec nháp hay evidence trong issue. Issues là backlog của điều phối và mọi worker; quyền tạo, cập
nhật, đóng card theo [theo dõi việc](../../operations/issue-tracking.md#rule). Từ 2026-12-12 card là issue của chính repo này: owner cho
chuyển hết card của repo ops về đây rồi xóa repo đó ("Chuyển rồi xóa"); số cũ tra ở `docs/operations/ops-card-map.json`.

### R11. Rule AGENTS.md máy kiểm được

Mỗi lần sửa agent mà rule đó máy kiểm được thì thêm check, không chỉ thêm chữ (owner 2026-11-15). `pnpm qa:docs` chạy
các check trong `scripts/docs/agents-rules.mjs`. Check chỉ giữ thứ bảo vệ sản phẩm, dữ liệu, secret; hình thức PR, card và plan không có check (owner 2026-12-10, ops#77). Hook `scripts/tooling/pre-tool-guard.mjs` chặn agent đọc secret, force-push trước khi chạy lệnh (lớp phụ, [rule hook](../../operations/hooks.md)):

| Check | Fail khi |
| --- | --- |
| emoji | File text Git quản lý có emoji; chạy trên PR: mô tả PR có emoji (owner 2026-11-30, gồm icon của dòng attribution mặc định của Claude Code) |
| comment language | Comment trong code (trừ `design-system/` sinh ra) là câu tiếng Việt: từ 3 từ và 30% số từ có dấu tiếng Việt, sau khi bỏ phần trong ngoặc kép; trích chữ UI tiếng Việt trong câu tiếng Anh vẫn được |
| cms import | File trong `src/site/` import hoặc nạp `src/worker/`, `src/admin/`, `src/db/` |
| markdown name | File Markdown mới trên branch không phải slug chữ thường nối gạch, hoặc mở đầu bằng mã (F1, R4, P13), hoặc có năm/ngày |
| png goc | Ảnh master trong `src/site/assets/content` không có dòng trong `docs/operations/png-goc.csv`; hoặc branch thêm ảnh master mà dòng thiếu PNG và sha256, và PR không có dòng `PNG gốc: không có - <lý do>` |
| ssot | Git track `docs/decisions/**` hoặc `docs/STATE.md` (ADR, trạng thái làm việc nằm trong issue) |
| secret file | Git track `.env*` (trừ `.env.example`), `.dev.vars*`, keytab, khóa riêng, `*.pem`, `*.key`, `*.p12`, `*.pfx`, `*.sqlite`, `*.db` |
| secret text | File text có chuỗi dạng token (OpenAI, AWS, GitHub, Cloudflare, Slack, khối `PRIVATE KEY`); báo vị trí, không in giá trị |
| secret rule | Workflow có trigger `pull_request` hoặc `pull_request_target` (khóa của khối `on:`) có `secrets.<TÊN>`, hoặc có `secrets: inherit` mà không phải `ci.yml` ([CI trên PC](../../operations/pc-ci.md#secret)) |
| debt marker | Comment trong file code (cả dòng thân JSDoc) mà branch thêm hoặc sửa mở đầu `shortcut:` hoặc `ponytail:` mà không có chữ ở cả hai phía dấu phẩy đầu tiên (`<giới hạn>, <khi nào quay lại>`); file đổi có marker thì chỉ cảnh báo |
| owner lock | Branch bỏ hoặc sửa một câu trong `docs/designs/` có nhãn owner kèm ngày, hoặc xóa assert trong `tests/` mà không thêm assert nào cùng file (so cả câu, bỏ khoảng trắng đầu cuối; câu chỉ dời chỗ hoặc chỉ đổi đích link không tính, file spec dời thư mục so với đường dẫn cũ), và không có dòng `Owner đổi: <link tin nhắn owner>`. Owner tự gõ "ok" cho câu cũ và câu mới thì thread mới thêm dòng (owner 2026-11-22) |
| closing keyword | Chạy trên PR: mô tả PR hoặc commit message trên branch có `Closes`, `Fixes` hoặc `Resolves` kèm số issue hoặc link issue; ghi `Refs <link card>` (`Card close` đóng card sau khi PR gộp) |

`OWNER_REVIEW` cùng file là danh sách đường dẫn PR mang `hold` (CMS, workflow, file giữ secret); agent gỡ `hold` khi việc xong, không cần review; workflow `Owner gate` đọc nó từ `main` ([phát hành tĩnh R10](static-release.md#r10-gate-ci)).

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
- Không: xóa vĩnh viễn card (gộp thì đóng kèm comment); sửa source website trong
  đợt đại tu docs; chạy semantic Graphify khi chưa được yêu cầu; sửa card mà thread khác đang giữ.

## Kiểm tra

| R | Cách kiểm |
| --- | --- |
| R1, R8 | `pnpm qa:docs` (links) và liệt kê thư mục |
| R2, R4, R9 | `pnpm qa:docs` (ownership, sync, budget) |
| R12 | `pnpm qa:docs`; `tests/tooling/docs-sync-local.test.mjs` (README gate), `tests/tooling/admin-output.test.mjs` (README không vào bản dựng) |
| R11 | `pnpm qa:docs`; `tests/tooling/agents-rules.test.mjs`, `tests/tooling/issue-pr-rules.test.mjs`, `tests/tooling/docs-sync-local.test.mjs` (lượt PR giả lập) |
| R3 | Agent đối chiếu từng requirement với source và test khi review PR |
| R5-R7 | Xem [Design System và Impeccable](design-system.md#kiểm-tra) |
| R10 | Owner xem Issues |
| Gate link | `tests/tooling/docs-malformed-link.test.mjs`: link mã hóa phần trăm hỏng thì gate báo rõ, không crash |

## Chú thích thuật ngữ

- **Spec sống**: spec luôn mô tả code đang chạy, đổi cùng PR với code.
- **Capability**: một phần website có ranh giới rõ, mỗi phần một spec.
- **Gherkin**: mẫu kịch bản Given/When/Then dùng làm tiêu chí kiểm.
- **Design System**: loại artifact claude.ai gồm README, token, component, asset.
- **Design drift**: giá trị trong CSS lệch với token đã ghi.
- **ADR**: bản ghi quyết định kiến trúc, lưu thành issue label `type:adr`.
- **OpenSpec**: chuẩn spec tách spec hiện hành và thay đổi đang đề xuất.
