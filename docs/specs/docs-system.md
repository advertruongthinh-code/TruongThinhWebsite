---
title: Hệ thống tài liệu gọn, spec sống theo code
status: live
updated: 2026-12-06
source:
  - scripts/docs/check-docs.mjs
  - scripts/docs/agents-rules.mjs
  - scripts/docs/issue-pr-rules.mjs
  - scripts/tooling/issue-pr-guard.mjs
  - scripts/tooling/card-tick.mjs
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

Giữ agent-skills (đã cài, lifecycle trong `AGENTS.md`; ADR là issue label `adr` trong repo ops); không cài spec-kit.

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

Cây đích (mọi path khác dưới `docs/` bị xóa hoặc gộp). ADR và bản nháp nằm trong issue của repo ops; repo site chỉ giữ tài liệu sống đã duyệt, nên không có `docs/decisions/`:

```text
AGENTS.md, README.md             rule agent, lối vào
PRODUCT.md                        product truth (Impeccable đọc)
DESIGN.md                         GENERATED từ design-system/ (Impeccable đọc)
design-system/                    nguồn chuẩn visual, publish lên claude.ai
.impeccable/surfaces/             brief theo route, chỉ link design-system
docs/index.md                     bản đồ tài liệu
docs/goal.md, docs/terminology.md
docs/architecture.md              runtime, build, ranh giới CMS
docs/specs/<capability>.md        spec sống, một file một capability
docs/operations/*.md              runbook: tooling, release, thiết bị, theo dõi việc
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

Mỗi spec theo `docs/specs/_template.md` mới:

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
Given một spec trong docs/specs/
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
| card | Chạy trên PR (có `PR_NUMBER` hoặc `PR_BODY`) mà cả mô tả PR lẫn commit message trên branch không có dòng `Card: <link issue repo ops>` hoặc `Card: chờ tạo` ([theo dõi việc](../operations/issue-tracking.md#rule)) |
| budget | File agent nạp theo trigger quá ngân sách byte (R9); tài liệu không giới hạn số dòng (owner 2026-12-06) |
| links | Link Markdown nội bộ hoặc anchor gãy |

```gherkin
Given PR sửa src/site/masonry/layout.mjs
And không sửa docs/specs/advertising-masonry.md
And mô tả PR và commit message trên branch không có dòng "Spec: không đổi - ..."
When agent chạy pnpm qa:docs ở máy mình, hoặc CI chạy trên PR
Then check sync fail và nêu tên spec cần cập nhật
```

Spec tham gia ownership và sync qua danh sách glob `source:` trong frontmatter;
`_template.md` không tham gia. Ownership chỉ quét `src/site/`; source ngoài đó
(như `src/worker/` của `cms.md`) khai `source:` để sync áp dụng. Sync chạy trong workflow `docs.yml` trên mọi PR,
kể cả khi chỉ sửa mô tả PR, và khi gỡ nhãn hoặc PR rời draft, để gỡ `hold` kích lại Docs và Automerge; script đọc mô tả PR qua API lúc chạy, nên re-run một lần đỏ cũ sau khi sửa mô tả cũng
đọc bản mới. Chạy ở máy agent (không có `DOCS_BASE`, không có `CI`), sync so với `origin/main` và đọc commit message
trên branch, nên agent thấy spec nào cần sửa hoặc miễn trước khi push, không phải sau khi PR đỏ; `pnpm qa:suite --changed`
chạy check này trước ([ci-test-suites R6](ci-test-suites.md#r6-chạy-local-cùng-lệnh-với-ci)). Dòng miễn trong commit
message có hiệu lực cho cả PR và không mất khi mô tả PR bị viết lại. PR của Dependabot (chỉ nâng version action và npm) bỏ qua
sync. PR template có mục "Spec" để agent ghi spec đã cập nhật hoặc lý do không đổi. `docs.yml` chạy trên `ubuntu-latest` như CI ([R10 static-release](static-release.md#r10-gate-ci)).

### R5-R7. Design System, Impeccable và publish

Cấu trúc `design-system/`, preview component, `DESIGN.md` cho Impeccable và bước publish lên claude.ai thuộc
[Design System và Impeccable](design-system.md).

### R8. Lịch sử ra khỏi cây thư mục

Xóa `docs/verification/`, `docs/archive/`, `docs/reports/`, `tasks/archive/`
và spec cũ đã được thay. Git history giữ bản gốc. Gate
NOT PASS còn mở chuyển vào mục "Gate còn mở" của spec sở hữu. Evidence của mỗi
thay đổi mới nằm trong mô tả PR.

### R9. Trạng thái, index và rule agent

- Trạng thái làm việc (phase, việc đang làm, blocker, next action) nằm ở issue ghim Trạng thái website trong repo ops, không trong repo site.
- `docs/index.md`: bảng "việc cần làm" -> file.
- `AGENTS.md` và `docs/operations/agent-rule-*.md` cập nhật path mới; living-docs
  gate trỏ tới `pnpm qa:docs` thay vì checklist chữ.
- Ngân sách context: một task nạp trang Trạng thái + card + `AGENTS.md` + một rule module + một spec,
  không nạp cả thư mục. Rule module chia theo trigger, nội dung chỉ một loại task
  (ví dụ rule ảnh AI tách khỏi rule QA chung). File `docs/reference/` chia theo họ
  sản phẩm để brief chỉ nạp họ cần. Ngân sách byte trong `check-docs.mjs`:
  `AGENTS.md` 12000 (file duy nhất mọi task nạp; plan T26), `agent-rule-ad-images.md` 24000, `agent-rule-model-routing.md` 16000,
  module `agent-rule-*` khác 8000, mỗi file `docs/reference/` 24000; vượt thì tách, không nới số.
  Ngoại lệ (owner 2026-11-12): mỗi chủ đề một file rule duy nhất, không rải nhiều file, nên
  rule media AI và rule routing (Claude, OpenAI) gom một file với ngân sách riêng ở trên.

### R10. Issues repo ops chỉ giữ backlog

Card (issue repo `TruongThinhWebsite-ops`) gồm tiêu đề, label trạng thái, thứ tự ưu tiên, link spec, link PR và sổ việc:
plan và việc owner giao dạng ô tick ([sổ việc](../operations/issue-tracking.md#sổ-việc-trên-card),
owner 2026-10-25; chuyển sang Issues owner 2026-11-30). Không spec nháp hay evidence trong issue. Issues repo ops là backlog của điều phối và mọi worker; quyền tạo, cập
nhật, đóng card theo [theo dõi việc](../operations/issue-tracking.md#rule).

### R11. Rule AGENTS.md máy kiểm được

Mỗi lần sửa agent mà rule đó máy kiểm được thì thêm check, không chỉ thêm chữ (owner 2026-11-15). `pnpm qa:docs` chạy
các check trong `scripts/docs/agents-rules.mjs`; file nóng chung với PR mở khác chỉ cảnh báo. Hook `scripts/tooling/pre-tool-guard.mjs` chặn agent đọc secret, force-push trước khi chạy lệnh (lớp phụ); cùng hook gọi `scripts/tooling/issue-pr-guard.mjs` (HK13 cho `gh issue create|edit`, HK14 cho `gh pr create|edit`, [rule hook](../operations/hooks.md)) để bắt thân issue và PR sai trước khi tạo:

| Check | Fail khi |
| --- | --- |
| emoji | File text Git quản lý có emoji; chạy trên PR: mô tả PR có emoji (owner 2026-11-30, gồm icon của dòng attribution mặc định của Claude Code) |
| comment language | Comment trong code (trừ `design-system/` sinh ra) là câu tiếng Việt: từ 3 từ và 30% số từ có dấu tiếng Việt, sau khi bỏ phần trong ngoặc kép; trích chữ UI tiếng Việt trong câu tiếng Anh vẫn được |
| cms import | File trong `src/site/` import hoặc nạp `src/worker/`, `src/admin/`, `src/db/` |
| markdown name | File Markdown mới trên branch không phải slug chữ thường nối gạch, hoặc mở đầu bằng mã (F1, R4, P13), hoặc có năm/ngày |
| qa line | Chạy trên PR, branch đổi `src/site/` mà mô tả PR và commit message không có dòng `Ảnh QA ...:` đã điền (không còn `<...>` của template) |
| png goc | Ảnh master trong `src/site/assets/content` không có dòng trong `docs/operations/png-goc.csv`; hoặc branch thêm ảnh master mà dòng thiếu PNG và sha256, và PR không có dòng `PNG gốc: không có - <lý do>` |
| ssot | Git track `docs/decisions/**` hoặc `docs/STATE.md` (ADR, trạng thái làm việc nằm trong issue repo ops) |
| secret file | Git track `.env*` (trừ `.env.example`), `.dev.vars*`, keytab, khóa riêng, `*.pem`, `*.key`, `*.p12`, `*.pfx`, `*.sqlite`, `*.db` |
| secret text | File text có chuỗi dạng token (OpenAI, AWS, GitHub, Cloudflare, Slack, khối `PRIVATE KEY`); báo vị trí, không in giá trị |
| secret rule | Workflow có trigger `pull_request` hoặc `pull_request_target` (khóa của khối `on:`) có `secrets.<TÊN>` (trừ `OPS_TOKEN_READ` trong `docs.yml`), hoặc có `secrets: inherit` mà không phải `ci.yml` ([CI trên PC](../operations/pc-ci.md#secret)) |
| design line | PR đổi `src/site/`, `src/search/`, `src/worker/`, `src/admin/`, `src/db/` mà không có dòng `Design: <link https design đã qua review hoặc card>` (agent tự quyết design, owner 2026-12-07) hoặc `Design: lệnh trực tiếp - <link https tin owner> - <tóm tắt>` (dạng `Mức 0:` đã bỏ, plan T26) |
| review line | Chạy trên PR (`PR_NUMBER`; lượt pre-push với `PR_BODY` bỏ qua): diff có file ngoài Markdown, lockfile, thư mục sinh, file Design System sinh, ảnh mà mô tả PR và commit message không có dòng `Review: pass <SHA> <link https comment review>` (chỉ kiểm dạng link); hoặc diff code riêng của nhánh (từ merge-base, bỏ `*.md`, không dòng ngữ cảnh, so bằng `git patch-id --verbatim` nên sửa khoảng trắng cũng tính) ở SHA đó khác ở đầu nhánh; hoặc mô tả PR có dòng `Review: findings` (commit message không tính vì không sửa lại được) |
| egm line | Chạy trên PR: diff vượt ngưỡng task dài (`LONG_TASK`, không tính điều kiện CMS) mà không có dòng `EGM: <link https card Plan>` |
| remaining findings | Chạy trên PR: mục `Phát hiện còn lại` của mô tả PR có dòng không chứa link `https://` |
| ponytail line | Chạy trên PR: dòng mô tả PR mở đầu `Ponytail:` không có dạng `Ponytail: owner bỏ qua - <link https> - <mã diff 40 hoặc 64 hex>` |
| debt marker | Comment trong file code (cả dòng thân JSDoc) mà branch thêm hoặc sửa mở đầu `shortcut:` hoặc `ponytail:` mà không có chữ ở cả hai phía dấu phẩy đầu tiên (`<giới hạn>, <khi nào quay lại>`); file đổi có marker thì chỉ cảnh báo |
| one pr per card | Một PR đang mở khác có cùng card trong dòng `Card:` |
| owner lock | Branch bỏ hoặc sửa một câu trong `docs/specs/` có nhãn owner kèm ngày, hoặc xóa assert trong `tests/` mà không thêm assert nào cùng file (so cả câu, bỏ khoảng trắng đầu cuối; câu chỉ dời chỗ không tính), và không có dòng `Owner đổi: <link tin nhắn owner>`. Owner tự gõ "ok" cho câu cũ và câu mới thì thread mới thêm dòng (owner 2026-11-22) |
| card claim | Có secret `OPS_TOKEN_READ`: issue mở mà thiếu label `status:in-progress`, hoặc thân issue thiếu dòng `Agent:`; issue (mở hay đóng) không có đúng một label `type:*`; lời báo ghi lệnh thêm (`gh issue edit <n> --add-label type:task`) hoặc bỏ bớt label. Thiếu secret hoặc đọc issue lỗi: chỉ cảnh báo |
| tier line | PR chạm `src/site`, `src/search`, CMS, task dài, hoặc card có label `tier:` từ 1, mà không có dòng `Kiểm độc lập: tầng N`; hoặc N thấp hơn tầng sàn của diff hay label `tier:` (owner 2026-11-23) |
| pr title | Chạy trên PR: tiêu đề không có dạng `type(scope): mô tả` với type thuộc feat, fix, docs, chore, test, refactor, ci, perf (owner 2026-12-06, theo PrintWork); PR của `dependabot[bot]`, `github-actions[bot]` được miễn, bot khác bị kiểm như người |
| pr body | Chạy trên PR: thân thiếu heading `Đã làm`, `Còn mở cần kiểm` hoặc `Kiểm`, hoặc một mục rỗng (chỉ có chú thích HTML); không có gì để nói thì ghi "Không có"; PR của hai bot trên được miễn |
| closing keyword | Chạy trên PR: mô tả PR hoặc commit message trên branch có `Closes`, `Fixes` hoặc `Resolves` kèm số issue hoặc link issue; ghi `Refs <link card>` ( `Card close` mới đóng card khi hết ô chưa tick) |
| issue body | Hook HK13 và `qa:docs` dùng cùng hàm trong `scripts/docs/issue-pr-rules.mjs` (`card-tick.mjs` dùng chung danh sách 5 ô): issue tạo với số label `type:*` khác một; từ tier 2 hoặc `type:plan` thiếu mục `Tiến độ` đúng 5 ô theo thứ tự (`Đã rõ yêu cầu`, `Đã làm xong`, `Đã kiểm và review`, `Đã lên main`, `Owner nghiệm thu`) hoặc mục `Việc kỹ thuật` có ô tick; task tier 2-3 thiếu `Tệp sẽ sửa`, `Rủi ro`, `Cách hoàn tác`, `Cách kiểm` |
| card plan | Tầng từ 2: card thiếu heading `Việc kỹ thuật` kèm ô tick hoặc dòng `Plan đã duyệt:` có link; tầng 3: card không là sub-issue của issue Plan tổng hoặc issue cha thiếu hai thứ đó. Thiếu secret, đọc issue lỗi, `Card: chờ tạo` đều fail |

`OWNER_REVIEW` cùng file là danh sách đường dẫn PR cần owner duyệt; workflow `Owner gate` đọc nó từ `main` ([phát hành tĩnh R10](static-release.md#r10-gate-ci)).

## Ranh giới

- Luôn: viết tiếng Việt, giữ English technical term; dùng
  [tên gọi chuẩn](../terminology.md); mỗi bước một PR nhỏ vào `main`.
- Hỏi trước: đổi `PRODUCT.md`, đổi hành vi website để
  khớp spec.
- Không: xóa vĩnh viễn card (gộp thì đóng kèm comment); sửa source website trong
  đợt đại tu docs; chạy semantic Graphify khi chưa được yêu cầu; sửa sổ việc trên card mà thread khác đang giữ.

## Kiểm tra

| R | Cách kiểm |
| --- | --- |
| R1, R8 | `pnpm qa:docs` (links) và liệt kê thư mục |
| R2, R4, R9 | `pnpm qa:docs` (ownership, sync, budget) |
| R11 | `pnpm qa:docs`; `tests/tooling/agents-rules.test.mjs`, `tests/tooling/issue-pr-rules.test.mjs`, `tests/tooling/docs-sync-local.test.mjs` (lượt PR giả lập) |
| R3 | Agent đối chiếu từng requirement với source và test khi review PR |
| R5-R7 | Xem [Design System và Impeccable](design-system.md#kiểm-tra) |
| R10 | Owner xem Issues repo ops |
| Gate link | `tests/tooling/docs-malformed-link.test.mjs`: link mã hóa phần trăm hỏng thì gate báo rõ, không crash |

## Chú thích thuật ngữ

- **Spec sống**: spec luôn mô tả code đang chạy, đổi cùng PR với code.
- **Capability**: một phần website có ranh giới rõ, mỗi phần một spec.
- **Gherkin**: mẫu kịch bản Given/When/Then dùng làm tiêu chí kiểm.
- **Design System**: loại artifact claude.ai gồm README, token, component, asset.
- **Design drift**: giá trị trong CSS lệch với token đã ghi.
- **ADR**: bản ghi quyết định kiến trúc, lưu thành issue label `adr` trong repo ops.
- **OpenSpec**: chuẩn spec tách spec hiện hành và thay đổi đang đề xuất.
