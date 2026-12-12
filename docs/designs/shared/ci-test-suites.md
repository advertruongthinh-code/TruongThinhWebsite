---
title: Bộ test CI chia theo phần website
status: live
source:
  - .github/workflows/ci.yml
  - tests/ci-suites.json
  - scripts/ci/**
  - tests/site/harness.mjs
  - eslint.config.mjs
  - jsconfig.json
  - scripts/tooling/hooks/lint-changed.mjs
tests:
  - tests/tooling/ci-suites.test.mjs
  - tests/tooling/lint-changed.test.mjs
  - tests/tooling/type-diff.test.mjs
  - tests/tooling/stable-suites.test.mjs
  - tests/tooling/test-pattern-lint.test.mjs
  - tests/site/harness-input.test.mjs
  - tests/site/page-invariants.e2e.mjs
  - tests/tooling/audit.test.mjs
  - tests/site/live-selectors.test.mjs
  - tests/site/removed-features.test.mjs
  - tests/tooling/legacy-scan.test.mjs
updated: 2026-12-13
---

# Bộ test CI chia theo phần website

## Mục đích

CI chia thành nhiều bộ test nhỏ, mỗi bộ ứng với một phần website trong
[capability map](docs-system.md#r2-capability-map-và-spec-sống). PR nháp, merge vào `main` và Deploy demo chỉ chạy bộ `fast`; PR sẵn sàng thêm các bộ ổn định của phần mình sửa ([R4](#r4-chạy-song-song-và-độc-lập));
đủ mọi bộ chạy song song mỗi đêm trên `main` ([R4](#r4-chạy-song-song-và-độc-lập)). Agent chạy bộ của phần mình sửa ở local
trước khi push ([R6](#r6-chạy-local-cùng-lệnh-với-ci)). Spec này sở hữu cách chọn và chạy bộ; hành vi từng phần vẫn do spec của phần đó giữ.
Runner, Automerge và Deploy demo nằm ở [phát hành tĩnh R10](static-release.md#r10-gate-ci).

## Hành vi

### R1. Manifest bộ test

`tests/ci-suites.json` là nguồn duy nhất liệt kê bộ test. Mỗi bộ có `id`, `specs` (tên file spec trong `docs/designs/<site|cms|shared>/`
mà bộ bảo vệ) và `tests` (lệnh chạy, mỗi lệnh một file test hoặc một mode của `site.e2e.cjs`). Đường kích hoạt của bộ là
hợp các glob `source:` trong frontmatter của các spec đó cộng chính các file test của bộ, nên spec đổi `source:` thì
bộ tự theo. Hai bộ được cùng bảo vệ một spec (ví dụ `media` kiểm khung ảnh của trang chủ). Mục `ignore` là tài liệu (cả README cạnh code `src/**/README.md`),
`fastOnly` là file chỉ cần `fast`, `smoke` của một bộ (tùy chọn) là lệnh nhanh chạy một file test của bộ đó cho job smoke ([R4](#r4-chạy-song-song-và-độc-lập)), `shared` là file dùng chung cả website, `manual` là test không vào CI kèm lý do,
`pending` là script chưa chuyển vào bộ (rỗng khi xong việc). Mỗi file `tests/site/*.e2e.*` nằm ở đúng một chỗ trong
bộ, `manual` hoặc `pending`; riêng `site.e2e.cjs` chia theo mode: mỗi mode `TT_E2E_*_ONLY` trong source nằm đúng một
lần ở lệnh của bộ, `manual` hoặc `pending` (mục pending dạng `tests/site/site.e2e.cjs TT_E2E_X_ONLY`).

```gherkin
Given một file test e2e mới trong tests/site/
When chạy node --test tests/tooling/ci-suites.test.mjs
Then test fail nếu file chưa thuộc bộ nào và không nằm trong manual
And test fail nếu một file thuộc hai bộ, trừ các shard `*_SHARD=k/n` của cùng một file
And test fail nếu một mode mới của site.e2e.cjs chưa nằm ở đâu
```

### R2. Các bộ

| Bộ | Spec | Nội dung chính |
| --- | --- | --- |
| `fast` | static-release, cms, cms-editor | `qa:static`, kiểm lỗ hổng dependency ([R16](#r16-kiểm-lỗ-hổng-dependency)), unit `*.test.mjs`, test `tests/tooling/`, biến thể ảnh, kiểm nội dung (`qa:content`, [test không phụ thuộc nội dung](content-independent-tests.md#r2-bộ-kiểm-nội-dung)), worker security, `qa:client-assets`, preview self-test, smoke Chromium năm route, editor CMS (`tests/admin/`, [cms-editor R9](../cms/cms-editor.md#r9-dựng-admin-chạy-local-và-ci)); chạy với mọi PR có code |
| `shell` | site-shell, phone-header-scroll | header, menu, đổi ngôn ngữ, header màn cảm ứng |
| `pages` | site-shell, page-home, detail-pages, layout-library, projects, news, advertising-detail | bất biến mọi trang ([R18](#r18-bất-biến-mọi-trang)): mọi loại trang VI và EN trên đủ `DEVICES`, và mỗi đêm một phần bảy số trang trên điện thoại dọc, ngang |
| `route` | site-shell, logo-route-crossfade, static-release | chuyển trang: veil, logo đổi màu, mark lật màu, 404, reduced motion, route mềm ngay sau khi tải |
| `header` | site-shell, phone-header-scroll | hình học header ở các cỡ màn hình, navbar, history, chế độ ngôn ngữ |
| `brand` | site-shell, logo-route-crossfade | logo: màu, bbox, co giãn khi đổi cỡ màn hình |
| `shell-motion` | site-shell, logo-route-crossfade | menu, reduced motion, bfcache, nhịp chữ và logo kiểu Espacio, link nội bộ |
| `scroll` | scroll-feel | cảm giác cuộn, cuộn bằng nút giữa chuột |
| `footer` | site-shell, page-home, detail-pages, advertising-cta-center-parallax | footer chung mọi trang ở mười ba cỡ màn hình, footer khi chạy |
| `home` | page-home | hero (kể cả chuyển động zoom của slide), portal, marquee logo khách, scroll cue, wheel, media hover |
| `detail-pages` | detail-pages | Residential, Commercial, About: hero, carousel, detail chậm, boot chậm, ảnh lỗi tải lại |
| `block-pages` | layout-library, projects, news | trang công trình, bài News, danh sách News, trang Công trình, dải công trình: PC và phone, VI và EN, một h1, khối không tràn, link ngôn ngữ, link tới trang chi tiết; đầu trang News và đầu bài News: vị trí và motion mở trang (`news-head-motion.e2e.mjs`); hero trang công trình, nút tới khối Zalo, motion thân bài (`project-hero-motion.e2e.mjs`); lề và cột News trang chủ như Espacio từ 384 tới 1920 (`home-news-layout.e2e.mjs`); News trang chủ xoay theo sóng, không trùng bài, dừng từng ô khi rê chuột (`home-news-rotation.e2e.mjs`); gallery trang công trình ít ảnh vẫn kín hàng (`gallery-fill.e2e.mjs`) |
| `entry` | detail-pages, site-shell | chuyển trang Barba, hero detail, gallery, noscript, motion hỏng vẫn mở trang |
| `adv-grid` | advertising-masonry | hình học lưới, ảo hóa 3.000 card, bàn phím, lọc, card, không tiêu đề |
| `adv-browse` | advertising-masonry | lượt duyệt ngẫu nhiên, hero một lần, history, đổi ngôn ngữ, URL cũ, preload route, footer route, bấm filter khi cache xếp card đang tải, preload cache từ head |
| `adv-load` | advertising-masonry, advertising-skeleton, advertising-cta-center-parallax | SSR, skeleton cuối lưới, mạng chậm, reveal ngoài màn hình, card vào lại, lần dựng đầu chia task |
| `adv-detail` | advertising-detail, advertising-viewer-touch-zoom | `?photo=`: tiêu đề, related, gợi ý, slideshow, quay lại masonry, viewer cảm ứng |
| `adv-related` | advertising-detail, advertising-cta-center-parallax | related đi vòng primary, CTA cuối related (tách khỏi `adv-detail` 2026-11-11: gộp lại chạy gần 12 phút, chạm timeout job) |
| `masonry-hosts` | advertising-masonry, advertising-skeleton, advertising-cta-center-parallax, advertising-detail, progressive-loading, projects | ma trận chung cho mọi nơi có masonry (Advertising, Công trình, related): vuốt nhanh, vùng giữ card, không lên 4K, CTA chưa hiện trước khi vào view, F5 |
| `adv-viewer` | advertising-detail, advertising-viewer-touch-zoom | chuyển ảnh: morph, history Back/Forward, khóa cuộn, đổi ngôn ngữ khi đang mở ảnh |
| `adv-primary` | advertising-detail | ảnh primary: span, CTA, chữ vừa khung, reduced motion |
| `adv-view-1` tới `adv-view-6` | advertising-detail, advertising-viewer-touch-zoom | hình học detail và viewer ở 20 cỡ màn hình, hai ngôn ngữ, ba dạng ảnh; mỗi bộ một shard Chromium |
| `media` | media-delivery, loading-glass-and-page-entry, glass-surface, media-card, page-home, detail-pages | khung ảnh, CLS, skeleton chờ ảnh, kính mờ lộ ảnh, vệt chờ không tràn khỏi khung (`media-sweep-contained.e2e.mjs`) |
| `media-card` | media-card, glass-surface | card nhiều media (vuốt, chấm, video cover, tự phát), Kính dạng cung |
| `media-card-2` | media-card, video-delivery | card nhiều media (rect ổn định, slideshow, chờ ảnh, viewer), video thích ứng mạng (tách khỏi `media-card` 2026-11-23: gộp lại chạy quá 12 phút, job bị hủy mỗi đêm) |
| `search` | advertising-search | Worker `/api/*` và hàm thuần của tìm kiếm (`node --test tests/search/*.test.mjs`) |

Danh sách file test từng bộ nằm trong manifest, không chép vào đây. Bộ quá 5 phút trên runner CI thì tách đôi theo spec; bộ dưới 30 giây gộp vào bộ cùng phần để không tốn thời gian dựng job.

### R3. Chọn bộ theo file PR sửa

`suites.mjs --select` so file đổi với merge base của `main`; `pnpm qa:suite --changed` (R6) dùng kết quả này. Trên CI, PR và push chỉ dùng nó để biết có code hay không (R4):

1. File chỉ là tài liệu (`docs/**`, `research/**`, `*.md` ở root trừ `AGENTS.md`): không bộ nào chạy, kể cả `fast`; Docs workflow kiểm phần này.
2. File khớp `fastOnly` (`AGENTS.md`, cấu hình lint và kiểu của [R14](#r14-lint-và-kiểm-kiểu-trên-phần-đổi), `design-system/**`, `tests/tooling/**`, code CMS, workflow khác CI, `dependabot.yml`): chỉ `fast`.
3. File khớp `shared` (`src/site/motion.js`, `src/site/style.css`, `src/site/assets/brand/**`, `package.json`, `pnpm-lock.yaml`, `playwright.config.cjs`, `tooling-versions.json`, `scripts/site/**`, `scripts/tooling/serve-static-parity.mjs`, `scripts/ci/**`, `tests/ci-suites.json`, `.github/workflows/ci.yml`, helper dùng chung trong `tests/site/`): mọi bộ.
4. File khớp đường kích hoạt của một bộ: bộ đó.
5. File code không khớp quy tắc nào (ví dụ file mới trong `src/site/` chưa có spec sở hữu): mọi bộ.

Push vào `main` và `workflow_dispatch` so với commit `main` trước đó: chỉ có tài liệu (mục 1) thì không bộ nào được chọn, còn lại chọn mọi bộ. PR có code luôn có `fast`.

```gherkin
Given PR chỉ đổi src/site/residential/index.html
When job select chạy
Then chỉ fast, pages, footer, detail-pages, entry và media được chọn

Given PR đổi src/site/style.css
When job select chạy
Then mọi bộ được chọn

Given CI chạy do push vào main và merge có file code
Then mọi bộ được chọn

Given CI chạy do push vào main và merge chỉ đổi README.md
Then không bộ nào được chọn
```

### R4. Chạy song song và độc lập

Owner chọn 2026-10-26 ("Chỉ fast"): đủ bộ tốn khoảng 106 phút job và 11 đến 17 phút mỗi lượt mà ít bắt lỗi thật; lỗi
chủ yếu do owner và agent review tìm ra. Vì vậy:

- PR nháp, push và `workflow_dispatch` không có input: chỉ `fast` khi R3 chọn ít nhất một bộ, không thì không bộ nào. Mục tiêu: xong trong khoảng 3 phút.
- PR sẵn sàng (owner 2026-12-12, đề xuất B1, B3 của card #1379: "đồng ý cả B1-B4"; lý do cũ là phút runner GitHub, nay CI chạy trên PC): `fast` cộng các bộ R3 chọn mà **ổn định**, tức xanh ở cả 7 lượt đêm gần nhất có chạy (`scripts/ci/stable-suites.mjs` đọc Actions API; lượt bị hủy, chưa xong hoặc job `select` không qua thì không tính). Bộ chưa ổn định vẫn chạy mỗi đêm và vẫn báo đỏ ở đó, nhưng không chặn PR tới khi xanh đủ 7 đêm. PR chạm file `shared` chọn mọi bộ, nên thay vào đó chạy một job `smoke`: lệnh `smoke` của mỗi bộ ổn định (lệnh nhanh nhất của bộ theo số đo trên PC; bộ không khai thì lệnh đầu tiên), mỗi lệnh một lần, trên một preview (`SMOKE_SUITES`). Sáu shard `detail-view` chung một lượt `PHOTO_VIEW_QUICK=1`. Tổng khoảng 7 phút (số đo run 48937722933). Không đọc được lịch sử thì không bộ trình duyệt nào chặn PR.
- `schedule` mỗi đêm lúc 19:00 UTC (02:00 giờ Việt Nam) trên `main`, hoặc `workflow_dispatch` với `full: true`: mọi bộ. `workflow_dispatch` với `content: true` (admin CMS gọi sau khi lưu, [đường dựng CMS](../cms/cms-data.md#r6-đường-dựng-trong-ci)): không bộ nào vì code không đổi; run mang tên `CMS content build` (`run-name`), dùng nhóm concurrency `ci-content` thay cho `ci-<ref>`, chỉ job `content-deploy` chạy, trên runner GitHub, gọi `deploy-demo.yml` với `content: true` (chỉ staging); các job bộ test và `deploy-admin` bỏ qua.

Mỗi bộ được chọn là một job trong matrix, `fail-fast: false`, chạy trên `ubuntu-latest`, hoặc trên runner PC khi biến repo `CI_RUNNER` có giá trị và lượt chạy là lượt đêm theo lịch hoặc do tài khoản owner tạo (PR cũng do owner mở); PR của Dependabot vẫn chạy trên `ubuntu-latest` ([CI trên PC](../../operations/pc-ci.md)). Job tự build `.site-output/`, mở preview ở port trống riêng và đặt `BASE_URL`, nên các bộ không giẫm nhau. Một bộ đỏ không dừng bộ khác, và tên job là tên bộ để nhìn là biết phần nào hỏng. Job đỏ đính kèm log preview, `test-results/` và `.tmp/` (report, screenshot của test e2e) của bộ đó.

Push mới lên cùng PR hủy lượt CI đang chạy của PR đó; trên `main` lượt đang chạy không bị hủy để Deploy demo vẫn chạy khi merge dồn dập (lượt chờ mới nhất thay lượt chờ cũ hơn). Merge queue của GitHub không dùng được: chỉ có ở repo của tổ chức (public, hoặc private gói Enterprise Cloud).

```gherkin
Given PR nháp sửa `style.css`
When CI chạy
Then chỉ bộ fast chạy

Given PR sẵn sàng sửa `src/site/residential/index.html`, và trong 7 đêm gần nhất footer, detail-pages xanh cả 7, entry, media có đêm đỏ
When CI chạy
Then fast, footer và detail-pages chạy; entry và media chờ lượt đêm

Given PR sẵn sàng sửa `style.css`
Then fast và một job smoke chạy, smoke chạy lệnh smoke của mỗi bộ ổn định

Given lượt schedule đêm trên main
When CI chạy
Then mọi bộ chạy, kể cả khi đêm đó không có commit mới

Given lượt đêm chạy bộ home và bộ adv-grid
When adv-grid fail
Then home vẫn chạy hết và báo kết quả riêng
And check của PR ghi rõ bộ adv-grid đỏ
```

### R5. Check tổng giữ tên `static-release`

Job `static-release` chạy sau mọi bộ (`if: !cancelled()`), xanh khi mọi bộ được chọn xanh, đỏ khi có bộ đỏ hoặc bị hủy; nó cũng chờ `red-before`, [`evidence`](ci-evidence-shots.md) và `lint-types` ([R14](#r14-lint-và-kiểm-kiểu-trên-phần-đổi)), ba job này xanh hoặc bỏ qua mới tính xanh. Cả lượt CI bị hủy (push mới, PR rời nháp) thì check skipped, không đỏ; Automerge chỉ nhận `success`. Bộ không được chọn không tính là đỏ. Lượt PR nháp đặt tên check là `static-release-draft`; Automerge vẫn đọc check `static-release` và không merge PR nháp. Workflow `Owner gate` (`scripts/ci/owner-gate.mjs`) không thuộc bộ test nào; nó gắn `type:task` và ghi status `owner-gate`, không gắn `hold` ([phát hành tĩnh R10](static-release.md#r10-gate-ci)).

Trên PR nháp và push, `static-release` chính là kết quả `fast`, nên Deploy demo chờ `static-release` tức là chỉ chờ `fast`
(owner chọn 2026-10-26); trên PR sẵn sàng nó gồm cả các bộ ổn định hoặc job `smoke` (R4, owner 2026-12-12). Lần dựng nội dung không chọn bộ nào mà vẫn deploy staging (R4). Lượt đêm không deploy. Lượt đêm đỏ: GitHub đánh dấu workflow đỏ và job summary nêu id bộ, lệnh
đỏ; điều phối xem lượt đêm mỗi sáng và giao thread sở hữu bộ đó sửa. Không thêm kênh báo.

```gherkin
Given PR chỉ đổi tài liệu
When CI xong
Then static-release xanh dù không bộ browser nào chạy
And Automerge merge được khi qa-docs và owner-gate cũng xanh

Given push vào main và bộ fast xanh
Then Deploy demo chạy với commit đó

Given lượt đêm có bộ adv-viewer đỏ
Then workflow đỏ, job summary nêu adv-viewer và Deploy demo không chạy
```

### R6. Chạy local cùng lệnh với CI

`pnpm qa:suite <id>` chạy một bộ, `pnpm qa:suite --changed` chạy các bộ mà R3 chọn cho thay đổi hiện tại so với
`origin/main`. CI gọi đúng lệnh này nên agent và runner chạy cùng một thứ. Lệnh tự build, tự mở preview và tự dọn.
Lệnh trong manifest viết theo dạng POSIX (`TÊN=giá trị lệnh`): trên Windows (máy agent, runner PC) `suites.mjs` chạy chúng bằng Git Bash gọi theo đường dẫn, không qua `cmd.exe`.
`--changed` chạy `pnpm qa:docs` trước tiên, nên thiếu dòng `Spec: không đổi` hiện ở máy agent trước khi push
([docs-system R4](docs-system.md#r4-đổi-code-là-đổi-spec)).

```gherkin
Given agent vừa sửa src/site/about/index.html
When chạy pnpm qa:suite --changed
Then chạy fast, pages, footer, detail-pages, entry và media giống CI
```

### R7. Đưa test chạy tay vào bộ

Script e2e mới hoặc đang chạy tay vào bộ từng cái một; script phải xanh trên runner CI trước khi vào manifest. Script nát được sửa theo demo hiện tại: demo là chuẩn vì owner đã kiểm nhận trên đó; test và spec sở hữu
sửa theo demo trong cùng PR. Chỗ demo trông như lỗi (vỡ layout, lỗi console) thì gom lại hỏi owner một lần, không tự
quyết. Không skip, tắt hay quarantine test để lấy xanh. Script cứng cổng `8787` đổi sang đọc `BASE_URL` (qua `BASE_URL` của harness, [R12](#r12-harness-test-trình-duyệt)).

```gherkin
Given script shared-header-single-line đỏ vì test đòi hành vi demo đã đổi
When đưa vào bộ shell
Then test sửa theo hành vi trên demo và spec site-shell sửa cùng PR
```

### R8. Test ngoài CI

`manual` giữ test cần phần cứng thật hoặc ma trận quá lớn, chạy tay trên PC: đo FPS và WebGL
(`advertising-continuation`), phone Android (`mobile-viewport-android-record`), ma trận nhiều engine
(`mobile-layout-parity`, `mobile-viewport-stability`, `scrollbar-parity`), công cụ đo (`image-delivery-measure`,
`scroll-trace`, `related-scroll-device`, `advertising-solver-report`). Mode `site.e2e.cjs` chỉ gọi lại các hàm
mà mode trong bộ đã gọi (`HEADER`, `LOCALE`, `M2`...) cũng nằm ở `manual`, ghi rõ trùng mode nào, để một kiểm tra
không chạy hai lần. Phần độ phủ phụ thuộc
[phân loại Advertising](../site/advertising-taxonomy.md) chưa làm ở đây.

### R9. Lượt đêm chạy lại lệnh đỏ để phân loại

Lượt đêm chạy lại một lần mỗi lệnh đỏ để phân loại (owner 2026-12-12, đề xuất B2 của card #1379): đỏ rồi xanh là **chập chờn**, đỏ cả hai lần là **đỏ thật**. Lệnh chập chờn vẫn tính đỏ, job và workflow vẫn đỏ như cũ; chỉ khác là báo cáo nói rõ lệnh nào chập chờn. PR, push và dispatch không chạy lại.

- `ci.yml` đặt `TT_RERUN_RED=1` cho bước chạy bộ ở lượt `schedule`; `suites.mjs` chạy lại lệnh đỏ, bảng thời gian ghi `FLAKY` thay cho `FAIL`, và in annotation `flaky: <bộ>: <lệnh>` (`flakyAnnotation`).
- `nightly-card.mjs` đọc annotation của các job bộ đỏ (quyền `checks: read` trong `nightly-report.yml`) và thêm vào dòng của card "chập chờn (đỏ rồi xanh khi chạy lại): ...".

```gherkin
Given lượt đêm có lệnh masonry-live-layout của bộ adv-grid đỏ rồi xanh khi chạy lại, và bộ media đỏ cả hai lần
Then job adv-grid và media đều đỏ
And dòng card là "đỏ 2 suite (adv-grid, media); chập chờn (đỏ rồi xanh khi chạy lại): adv-grid: node tests/site/masonry-live-layout.e2e.mjs"
```

Workflow `card-report.yml` chạy cùng giờ lượt đêm, ngoài bộ test: `scripts/ci/card-report.mjs` liệt kê PR merge trong 24 giờ
và dòng `Card:` của từng PR vào job summary, đỏ khi PR thiếu link card hoặc còn `Card: chờ tạo`
([theo dõi việc](../../operations/issue-tracking.md#rule)), và liệt kê PR có dòng `Owner đổi:` ([owner lock](docs-system.md#r11-rule-agentsmd-máy-kiểm-được)) để điều phối đối chiếu với lời owner (mục này không làm đỏ). Không đọc issue: plan, ô tick trên card không có check. `scripts/ci/owner-gate.mjs` không gắn `hold`, `hold` chỉ khi owner yêu cầu ([phát hành tĩnh R10](static-release.md#r10-gate-ci)).

### R10. Đo thời gian từng lệnh

Job suite ghi vào job summary bảng bộ, lệnh, số giây, kết quả, và upload artifact `suite-timing-<bộ>` (cả khi xanh,
giữ 7 ngày; artifact `qa-failure-<bộ>` giữ 3 ngày; bước upload có `continue-on-error: true` nên kho artifact đầy không làm đỏ job). Số đo này dùng để xếp hạng test chậm và flaky; không dựng dashboard riêng.

### R11. Timeout

Job suite có `timeout-minutes: 20`: trên runner PC bốn slot chạy cùng lúc, `fast` mất 9 tới hơn 12 phút (2026-12-12, job bị hủy ở 12 phút dù mọi bước đạt). Bước cài trình duyệt chỉ chạy `playwright install` (tải từ CDN, không apt); runner
`ubuntu-latest` đã có hầu hết thư viện hệ thống. Chỉ khi trình duyệt không mở được mới chạy `playwright install-deps` bằng
`sudo timeout -k 10 240`, để timeout (root) kill được apt. Không dùng `--with-deps`: `apt-get update` từ mirror Azure treo
11 phút làm job `fast` bị hủy hai lần ở PR 581 (2026-10-26), và `timeout` chạy bằng user thường không kill được apt chạy bằng sudo.
Trước đó apt treo cũng đã làm một job `media-card` mất 20 phút mà chưa chạy test nào (PR 567).
Runner PC (Windows, [CI trên PC](../../operations/pc-ci.md)) có sẵn trình duyệt ở thư mục chỉ đọc và đặt `TT_CI_BROWSERS_READONLY=1`: bước cài chỉ thử mở trình duyệt, không cài, không apt.

### R12. Harness test trình duyệt

`tests/site/harness.mjs` là helper duy nhất cho test trình duyệt viết bằng ESM; tên không chứa `.e2e.` hay `.test.` nên runner không nhặt nó làm test, và nó nằm trong `shared` của manifest nên đổi nó chạy mọi bộ ([R3](#r3-chọn-bộ-theo-file-pr-sửa)).
Export đúng các tên sau:

| Export | Việc |
| --- | --- |
| `BASE_URL` | `process.env.BASE_URL`, mặc định `http://127.0.0.1:8787` (cổng `pnpm dev`); CI luôn đặt `BASE_URL` theo cổng preview của job |
| `VIEWPORTS` | Ba cỡ chuẩn, đóng băng: `desktop` 1440x900, `phone` 390x844 (cảm ứng), `a04s` 384x724 dpr 1.875 (máy đo Galaxy A04s) |
| `DEVICES` | Ma trận thiết bị của [R18](#r18-bất-biến-mọi-trang), đóng băng, mỗi mục có `name`: điện thoại 360x800, 390x844 (`rotate`), A04s, điện thoại ngang 844x390, 740x360, tablet cảm ứng 768x1024, 1024x768, máy bàn 1280x800, 1440x900, 1920x1080 |
| `SWEEP_WIDTHS`, `viewportAt(width, height = 900)` | Dải bề rộng bắt buộc cho việc giao diện web, đóng băng: 384, 768, 1024, 1280, 1440, 1920; viewport cho một bề rộng, dưới 600 là điện thoại cảm ứng |
| `launchBrowser({ engine, ...options })` | Đặt `PLAYWRIGHT_BROWSERS_PATH` (mặc định `.tooling/browsers`) trước khi nạp `playwright`, rồi mở `engine` headless (`chromium` mặc định, `webkit`, `firefox`); `PLAYWRIGHT_EXECUTABLE_PATH` đổi binary Chromium |
| `openPage(browser, viewport, contextOptions)` | Tách `width`, `height` khỏi option thiết bị của viewport, mở context và trang; trả `{ context, page }`. Với `TT_CPU_THROTTLE=<hệ số>`, mọi trang Chromium của context chạy chậm theo hệ số đó (R15) |
| `cpuThrottle()` | Hệ số đọc từ `TT_CPU_THROTTLE`, mặc định 1 |
| `throttleRate(page)` | Hệ số đã áp cho trang (1 khi không có): test kiểm cài đặt mà không đo giờ máy |
| `frames(page, count = 2)` | Chờ `count` lần `requestAnimationFrame` |
| `settleTransitions(page)` | Chờ hai frame rồi chờ tới khi không còn CSS transition đang chạy |
| `untilSettled(page, selector = null, timeout = 10000)` | Chờ tới khi trong `selector` (cả trang khi bỏ trống) không còn animation hay transition hữu hạn đang chạy; animation lặp vô hạn (marquee) không tính |
| `scrollByDistance(page, dy, { step = 40 })` | Lăn chuột thật từng bước tới khi vị trí cuộn logic (Locomotive, hoặc `scrollY`) đi đủ `dy` (âm là lên), dừng ở đầu hoặc cuối trang, rồi chờ cuộn mượt đứng yên; trả quãng đã đi |
| `quietFor(page, ms)` | Chờ cố định duy nhất được phép: test khẳng định một việc *không* xảy ra trong khoảng `ms` (không replay, không nhảy) |
| `holdCardSlideshow(context)` | Giữ slideshow card ([media-card R4](../site/media-card.md), owner 2026-11-13) đứng yên cho test đổi media bằng tay; slideshow có test riêng (`site-media-card-slideshow.e2e.mjs`) |
| `mouseDrag(page, from, to, steps = 12)` | Kéo chuột thật (`page.mouse`) giữa hai điểm viewport `{ x, y }` |
| `touchSwipe(page, from, to, steps = 12)` | Vuốt bằng touch event CDP; context cần `hasTouch` |
| `trackMotion(page, selector, act, ms = 1500)` | Đo hình hộp phần tử mỗi frame trong lúc `act` chạy; trả `jump`: bước lớn nhất giữa hai frame chia cho toàn biên độ (đổi tức thì là 1, morph nhỏ hơn nhiều) |

Test thao tác và motion dùng ba helper cuối, không dùng `locator.click()` hay đặt `scrollLeft` thay cho kéo, vuốt.
Test mới dùng harness thay cho tự mở trình duyệt, tự đọc `BASE_URL`, tự khai ba cỡ trên, dải quét hay ngưỡng điện thoại. Cỡ khác ba cỡ trên, hoặc cỡ
trùng kích thước nhưng khác cờ thiết bị, giữ literal tại chỗ. Test cũ chuyển sang harness khi một task đụng tới chính file đó,
không chuyển hàng loạt. `site.e2e.cjs` là CommonJS và giữ `launchBrowser` riêng.

```gherkin
Given test e2e mới cần trang 390x844 cảm ứng
When viết test
Then dùng openPage(browser, VIEWPORTS.phone) và BASE_URL của harness, không tự khai cỡ hay cổng

Given PR sửa harness.mjs
When chạy pnpm qa:suite --changed
Then mọi bộ được chọn vì harness nằm trong shared
```

### R13. Test đã thấy đỏ

PR sẵn sàng (không nháp) có code, đổi `src/site/` và thêm hoặc sửa file `tests/site/*.e2e.mjs`, `*.test.mjs`: job `red-before` dựng lại `src/site/` của `main` (giữ test của PR), build, mở preview rồi chạy từng file test đó, dừng ở file đỏ đầu tiên (owner 2026-11-23: một file đỏ là đủ; chạy hết thì `detail-view` đẩy job quá 12 phút ở PR 1098); mỗi file tối đa 4 phút, quá giờ thì ghi `timeout`, không tính đỏ, chạy file kế: `detail-view` một mình chạy hơn 11 phút ở PR 1130). Xanh khi ít nhất một file đỏ; mọi file xanh thì job đỏ, vì test chưa từng đỏ chưa chứng minh thay đổi. PR chỉ dời code hoặc chỉ sửa test cũ ghi dòng `Test đỏ trước: không áp dụng - <lý do>` (không tính dòng còn `<`). `static-release` cần job này xanh hoặc skipped.
Job giữ cả `src/site/content/` của PR: đó là dữ liệu script build của PR đọc, không phải code được kiểm (PR 1169). Test chạy tay (`manual`, `pending`) không tính. Local: `node scripts/ci/red-before.mjs` (so với `origin/main`; `src/site/` phải sạch, script trả lại bản của branch khi xong).

```gherkin
Given PR #1061 thêm test "Hiện tất cả (N)" và sửa src/site/search/
When job red-before chạy test đó trên src/site/ của main
Then advertising-search.e2e.mjs đỏ, job xanh
```

### R14. Lint và kiểm kiểu trên phần đổi

Job `lint-types` chạy ở mọi lượt `pull_request` (nháp hay sẵn sàng), checkout đủ lịch sử (`fetch-depth: 0`) để có merge base; push vào `main`, `workflow_dispatch` và lượt đêm bỏ qua nó, nên nó không chặn `deploy-demo`, `deploy-admin`. `static-release` cần job này xanh hoặc skipped (R5). Repo còn lỗi ESLint và lỗi `tsc` cũ, nên job chỉ chặn phần PR thêm; lỗi cũ dọn ở card riêng.

- ESLint: `eslint.config.mjs` dùng `@eslint/js` `recommended`, không luật định dạng, cho `**/*.{js,mjs,cjs}`; `.js`, `.mjs` đọc là module, `.cjs` là CommonJS. Globals theo thư mục: browser cho `src/site`, `src/admin`, `design-system`; browser và Node cho `tests/site`, `src/cms`, `src/search`; Node cho phần còn lại. Globals Node theo đuôi file: `.js`, `.mjs` chỉ nhận tên có trong ES module (`globals.nodeBuiltin`), `.cjs` thêm tên CommonJS (`require`, `module`, `exports`, `__dirname`, `__filename`). Bỏ qua `.wrangler`, `.site-output`, `.tmp`, `.tooling`, `.claude`, `graphify-out`, `research`. `.ts`, `.tsx` chưa khớp khối nào nên ESLint bỏ qua tới khi PR CMS thêm khối `typescript-eslint`. `scripts/tooling/hooks/lint-changed.mjs` lint file PR thêm hoặc sửa so với merge base, chỉ chặn lỗi nằm trên dòng đổi (`git diff -U0`); lỗi parse chặn ở mọi dòng vì nó che các luật khác của file. Git hook pre-push, khi có, dùng lại đúng script này. Giới hạn đã biết: lỗi mới nằm ở dòng không đổi (xóa khai báo làm chỗ dùng khác thành `no-undef`) không bị chặn; khối bị dời tính là dòng đổi.
- Kiểu: `jsconfig.json` gốc (`checkJs`, `strict: false`, file `.js`, `.mjs`, `.cjs`, `@types/node`; không kiểm file JS trong `node_modules`). `scripts/ci/type-diff.mjs` chạy `tsc --noEmit -p` trên `jsconfig.json` và mọi `tsconfig.json` có trong cây HEAD, trên hai checkout sạch tạm trong `.tmp/` của merge base và của HEAD, cả hai dùng cấu hình và `tsc` của HEAD; vì vậy chạy local cũng so hai commit, file chưa commit hay file ignored trên đĩa (`test-results/`, `_temp/`) không tính. Lỗi so theo file, mã, nội dung, không theo dòng, nên lỗi cũ dời dòng không chặn, lỗi cũ của file PR đổi tên (`git diff -M`) tính theo tên mới, thêm một bản nữa của cùng lỗi thì chặn. Dự án base chưa có (PR thêm `tsconfig.json` mới) vẫn chạy ở base, không có file thì tính 0 lỗi. `tsc` lỗi mà không in chẩn đoán nào thì job đỏ.

Local: `node scripts/tooling/hooks/lint-changed.mjs`, `node scripts/ci/type-diff.mjs` (so với `origin/main`; CI truyền `--base HEAD^1`).

```gherkin
Given PR sửa một dòng của file có lỗi no-undef cũ ở dòng khác
When job lint-types chạy
Then chỉ lỗi trên dòng PR sửa làm job đỏ

Given PR thêm hai dòng phía trên một lỗi tsc cũ và thêm một file có lỗi kiểu
When job lint-types chạy
Then chỉ lỗi của file mới làm job đỏ
```

### R15. Mẫu test bị cấm

Test trình duyệt chờ trạng thái, không chờ thời gian. Ngày 2026-12-12 owner đồng ý bộ đề xuất của card #1379 ("đồng ý cả B1-B4"): đỏ lượt đêm phần lớn do test bám tốc độ máy hay nền tảng (lăn chuột cố định trên Windows ở #1282, mốc giờ trên runner 2 core ở #1272). `eslint.config.mjs` (`TEST_PATTERN_BANS`, rule `no-restricted-syntax`) chặn trong `tests/site/**`, trừ `harness.mjs`:

| Mẫu | Thay bằng |
| --- | --- |
| `page.waitForTimeout(...)`, `new Promise((r) => setTimeout(r, ...))`, `sleep(<số>)`, `pause(<số>)`, `delay(<số>)` | `page.waitForFunction` theo trạng thái, `settleTransitions`, `untilSettled`; khẳng định "không xảy ra" trong một khoảng thì `quietFor` |
| `page.mouse.wheel(...)` | `scrollByDistance(page, dy)` |
| `chromium.launch`, `webkit.launch`, `firefox.launch` | `launchBrowser({ engine })` |

Lint chạy trên dòng đổi ([R14](#r14-lint-và-kiểm-kiểu-trên-phần-đổi)): test cũ không đỏ, dòng nào PR sửa phải theo mẫu mới. Trường hợp thật sự cần chờ cứng ghi `// eslint-disable-next-line no-restricted-syntax -- <lý do>`.

`TT_CPU_THROTTLE=4 node tests/site/<file>` chạy một test như trên runner tải nặng (chỉ trang mở qua `openPage`, chỉ Chromium).

```gherkin
Given PR thêm dòng await page.waitForTimeout(800) vào tests/site/advertising-search.e2e.mjs
When job lint-types chạy
Then job đỏ với lời "Fixed sleep: wait for the state instead"

Given dòng đó nằm trong tests/site/harness.mjs
Then không đỏ
```

### R16. Kiểm lỗ hổng dependency

Bộ `fast` chạy `node scripts/ci/audit.mjs`: `pnpm audit --prod` trên dependency mà bản build dùng. Mọi advisory ghi vào log và job summary (mức, package, đường phụ thuộc, link). Chỉ mức `critical` làm bộ đỏ, để một advisory `moderate` mới công bố không làm mọi PR đỏ dù code không đổi. pnpm không trả JSON (mất mạng, registry lỗi) thì bỏ qua lượt đó và báo cảnh báo. Advisory mức `high` thì điều phối giao sửa khi đọc job summary; Dependabot vẫn đề xuất bản vá hằng tuần.

```gherkin
Given lockfile có css-what 8.0.0 (advisory moderate GHSA-4x64-245j-54h4)
When bộ fast chạy
Then job summary liệt kê advisory đó và bộ vẫn xanh

Given một dependency có advisory critical
Then bộ fast đỏ với lời "critical advisory(ies) in shipped dependencies"
```

### R17. Mẫu web cũ trên file site đổi

Job `lint-types` chạy [`scripts/ci/legacy-scan.mjs`](../../../scripts/ci/legacy-scan.mjs): `legacy-scan` của Modern Web Guidance (bản ghim trong `tooling-versions.json`) chặn phát hiện trong file `src/site/` PR đổi, trừ dòng đó hoặc dòng trên có `legacy-scan-exempt <ruleId>: <lý do>`; mục tiêu trình duyệt là Baseline Widely available (`.mwgrc`), tính năng mới hơn phải dò hỗ trợ trước khi dùng.

### R18. Bất biến mọi trang

`tests/site/page-invariants.e2e.mjs` (bộ `pages`) kiểm điều đúng dù thiết kế đổi (owner 2026-12-12: "trên các thiết bị di động còn test cả màn ngang và dọc, test mọi trang trên public site"). Danh sách trang là các `<loc>` trong sitemap của bản build (`sitemap-*.xml`), nên trang và loại trang mới tự vào test; trang chuyển hướng, `noindex` không có trong sitemap. Mỗi trang phải:

- trả HTTP 200 (đường dẫn không có trả 404 và vẫn dựng trang 404);
- không có lỗi script (`pageerror`);
- không có phần tử lòi ra mép trái, phải (thành phần tự cắt tràn như track, carousel, marquee và lớp `fixed` tự lo mép của mình);
- không có chữ bị cắt: dòng chữ nằm trong hộp ẩn tràn dọc gần nhất mà lòi ra quá 1px (cộng `overflow-clip-margin`) nhưng dưới 40% chiều cao dòng, kiểu dấu tiếng Việt bị xén. Dòng lòi ra xa hơn là nội dung hộp đó cuộn hoặc mờ dần có chủ ý. Line clamp, hộp cuộn (`overflow: auto`, `scroll`), mask mờ dần, chữ chỉ cho trình đọc màn hình không tính;
- trên điện thoại 390x844 (`rotate`): xoay ngang rồi dọc lại trên cùng trang, sau mỗi lần xoay vẫn đạt các điều trên, đọc khi bố cục đứng yên (hai lần đọc cách 10 frame giống nhau, tối đa 3 giây).

Hai lệnh:

| Lệnh | Trang | Thiết bị |
| --- | --- | --- |
| `node tests/site/page-invariants.e2e.mjs` | Mỗi loại trang VI, EN: trang tiêu đề ngắn nhất, dài nhất và trang đầu; cộng trang 404. Loại trang là đường dẫn với slug thay bằng `*`; đoạn một hai chữ như `/p/` giữ nguyên | Đủ `DEVICES` |
| `PAGE_SWEEP_SHARD=auto node ...` (`k/n` chọn phần cố định) | Mọi trang trong sitemap, phần thứ (thứ trong tuần UTC + 1) của 7, nên một tuần phủ hết | Điện thoại dọc (có xoay) và ngang |

Chạy với `reducedMotion: reduce` để đọc trạng thái cuối của motion. `layout-sweep.e2e.mjs` (chỉ 8 loại trang, 6 bề rộng cao 900, chỉ kiểm tràn ngang) bỏ, phần đó nằm trong test này.

```gherkin
Given một trang mới /projects/ten-moi/ vào sitemap-pages.xml
When bộ pages chạy
Then trang đó thuộc loại projects/* và được chọn nếu tiêu đề ngắn nhất hoặc dài nhất, và chạy trong lượt quét tuần

Given h1 của trang 404 có overflow: hidden và line-height 0.85
Then page-invariants đỏ với "clipped text: h1 in h1"

Given footer rộng 130vw
Then page-invariants đỏ với "past the screen edge: footer.site-footer"
```

### R19. Test chỉ hỏi tên site còn sinh ra

Test trình duyệt tìm một class hay thuộc tính `data-*` mà không file nào của site sinh ra thì không bao giờ đỏ được: "đếm bằng 0" luôn đúng, probe đo phần tử đã gỡ luôn đọc rỗng. Rà ngày 2026-12-12 thấy khoảng 25 assert như vậy trong 20 file (nút zoom của viewer, Kính reveal, bản sao morph, nút phát video card...).

- `tests/site/live-selectors.test.mjs` (bộ `fast`): mọi selector trong lời gọi `querySelector`, `querySelectorAll`, `closest`, `matches`, `locator`, `$`, `$$`, `$eval`, `$$eval`, `waitForSelector` của file test thuộc bộ CI phải có nơi sinh ra trong `src/site` hoặc `scripts/site` (cùng cách đọc với `orphan-selectors.test.mjs`, helper chung `tests/site/selector-producers.mjs`). Tên chính test tự tạo (fixture, `setAttribute`) và tên thư viện tạo lúc chạy (`c-scrollbar*`, `swiper-*`) được tính. Test trong `manual` được kiểm khi chuyển vào bộ.
- Phần owner đã gỡ phải không quay lại: `tests/site/removed-features.test.mjs` giữ danh sách `REMOVED` (tên, lý do, ngày) và đỏ khi site sinh lại một tên trong đó. Một lần quét tĩnh vài giây thay cho các assert trình duyệt đếm tên đó trên từng trang.

```gherkin
Given test e2e mới có assert page.locator("[data-detail-close]").count() bằng 0
When bộ fast chạy
Then live-selectors đỏ và chỉ tên data-detail-close
And cách sửa: xóa assert, vì REMOVED đã giữ data-detail-close

Given một PR thêm lại data-glass-reveal vào src/site
Then removed-features đỏ với lý do "photos reveal through frosted glass on the Flow canvas"
```

## Giao diện và dữ liệu

| Loại | Tên | Vai trò |
| --- | --- | --- |
| Data | `tests/ci-suites.json` | Bộ, spec, lệnh test, `shared`, `manual`; agent sửa khi thêm test |
| Script | `scripts/ci/suites.mjs` | `--select`: nhận file đổi hoặc sự kiện CI, in JSON id bộ cho matrix. `<id>`: build, mở preview port trống, chạy lệnh của bộ (ghi thời gian, R10), dọn server; exit khác 0 khi có lệnh đỏ |
| Lệnh | `pnpm qa:suite` | Gọi script trên, dùng chung cho local và CI |
| Helper | `tests/site/harness.mjs` | `BASE_URL`, `VIEWPORTS`, mở trình duyệt và trang, chờ frame và transition, kéo, vuốt, đo motion cho test ESM (R12) |
| Script | `scripts/ci/red-before.mjs` | R13: chạy test PR đổi trên `src/site/` của `main`; `plan()` chọn file hoặc lý do bỏ qua |
| Script | `scripts/tooling/hooks/lint-changed.mjs` | R14: ESLint file đổi, chỉ trả lỗi trên dòng đổi; `changedLines()` đọc `git diff -U0` |
| Script | `scripts/ci/type-diff.mjs` | R14: `tsc` ở merge base và HEAD, trả lỗi mới; `parseTsc()`, `newErrors()`, `parseRenames()` |
| Config | `eslint.config.mjs`, `jsconfig.json` | R14: luật ESLint, globals theo thư mục; dự án `tsc` cho file JS |
| Check | `static-release` | Check tổng mà Automerge (hoặc `merge-gate` khi `CI_RUNNER` có giá trị) đọc; `nightly-report.yml` lúc 23:00 UTC chạy `cms-cron` rồi `nightly-card`, đọc lượt `schedule` mới nhất của `ci.yml` (chưa xong hoặc không có trong 24 giờ thì đỏ): đỏ thì mở hoặc comment một card, xanh thì đóng ([theo dõi việc rule 6](../../operations/issue-tracking.md#rule), `tests/tooling/nightly-card.test.mjs`) |

## Kiểm tra

| R | Test hoặc command |
| --- | --- |
| R1, R3 | `tests/tooling/ci-suites.test.mjs`: mọi e2e thuộc đúng một bộ, bảng chọn bộ theo file mẫu |
| R9 | `tests/tooling/ci-suites.test.mjs` (`resultOf`, `flakyAnnotation`, bảng `FLAKY`), `tests/tooling/nightly-card.test.mjs` (`flakyFrom`, dòng card) |
| R10 | Job summary và artifact `suite-timing` của một run CI thật |
| R11 | `timeout-minutes` trong `ci.yml` |
| R4 | `tests/tooling/ci-suites.test.mjs` (`prSuites`, `commandsOf`), `tests/tooling/stable-suites.test.mjs` (đủ 7 đêm xanh, đêm không chạy không tính) |
| R4, R5 | Run CI thật trên một PR docs-only, một PR có code (chỉ `fast`), một lượt `workflow_dispatch` với `full: true` |
| R6 | `pnpm qa:suite --changed` cho cùng danh sách bộ với job `select` |
| R12 | Bốn test mẫu dùng harness (`image-loading-frame`, `masonry-hosts`, `site-media-card-m01b`, `hero-text-shadow`) xanh như trước; `tests/tooling/ci-suites.test.mjs` xanh khi harness nằm trong `shared` |
| R12, R13 | `tests/site/harness-input.test.mjs`: chuột không cuộn hàng tràn thường, vuốt thì cuộn; morph `jump` tối đa 0,5, đổi tức thì 1. `ci-suites.test.mjs`: `plan()` của red-before |
| R7 | Mỗi bộ xanh trên runner CI tại PR đưa nó vào |
| R2 | Thời gian từng job trong log Actions, ghi vào mô tả PR |
| R12, R15 | `tests/site/harness-input.test.mjs`: `scrollByDistance` đi đủ quãng hai chiều, dừng ở đầu trang; `untilSettled` chờ hết transition, bỏ qua animation vô hạn; `TT_CPU_THROTTLE` áp hệ số cho trang `openPage` trả về và cho trang mở sau trong cùng context, trước khi trang được dùng (kiểm bằng `throttleRate`, không so mili giây). `tests/tooling/test-pattern-lint.test.mjs`: mỗi mẫu cấm đỏ trong `tests/site` (cả `.cjs`), không đỏ trong harness và thư mục khác |
| R16 | `tests/tooling/audit.test.mjs`: moderate, high được liệt kê, không chặn; critical chặn; báo cáo sạch không có dòng bảng |
| R18 | Bộ `pages` trên runner CI. Đỏ trước: thêm `h1 { overflow: hidden; line-height: 0.85 }` hoặc `footer { width: 130vw }` vào `style.css` thì test đỏ đúng lời |
| R19 | `tests/site/live-selectors.test.mjs`, `tests/site/removed-features.test.mjs` trong bộ `fast` |
| R14 | `tests/tooling/lint-changed.test.mjs`: lỗi trên dòng đổi chặn, lỗi cũ dòng khác không chặn, `.ts`, `.tsx` và file xóa không lint, file có dấu cách trong tên vẫn lint, `__dirname` trong ES module là lỗi, trong `.cjs` thì không. `tests/tooling/type-diff.test.mjs`: lỗi mới chặn, lỗi cũ dời dòng hay nằm trong file đổi tên không chặn, file ignored trên đĩa không tính, dự án base chưa có vẫn chạy, hai checkout tạm được dọn |

## Gate còn mở

- File dùng chung: 25 trong 60 PR gần nhất trên `main` sửa `motion.js` hoặc `style.css` (đếm từ `git log`), nên gần một nửa PR code vẫn chạy đủ mọi bộ. Tách hai file này theo phần là việc riêng, không thuộc spec này.
- Bộ browser chưa ổn định không chặn PR: lỗi của phần đó chỉ thấy ở lượt đêm, sau khi đã merge và deploy demo. `Release site` vẫn chỉ đọc `static-release` của commit trên `main` (tức `fast`); trước khi lên production cần xem lại.
- Repo public từ 2026-10-15 nên CI chạy trên runner GitHub-hosted; số job cùng lúc là giới hạn gói Free. Đo 2026-10-26 với 25 job: wall time đủ bộ median 10,8 phút, p90 16,8; khoảng 30% là hàng đợi runner. Lượt đêm chạy một mình nên hàng đợi không ảnh hưởng ai. - WebKit desktop là sàn theo [phát hành tĩnh](static-release.md#gate-còn-mở). CI chỉ chạy WebKit ở bộ `adv-browse` (`advertising-random-browse.e2e.mjs`, job đó cài thêm WebKit); các bộ khác chạy Chromium (`LIFECYCLE_ENGINES`);
  Firefox và phần WebKit còn lại chạy tay.
- Harness (R12) mới có bốn file dùng: các test còn lại (khoảng 70 file ESM) vẫn tự gọi `chromium.launch` và tự khai cỡ; mỗi task sau chuyển file nó đụng tới.

## Chú thích thuật ngữ

- **Harness**: file helper dùng chung cho test trình duyệt, không tự là test.
- **Bộ test (suite)**: nhóm test bảo vệ một phần website, chạy thành một job CI.
- **Manifest**: file JSON liệt kê bộ và test của từng bộ.
- **Matrix**: một job GitHub Actions nhân thành nhiều job theo danh sách giá trị.
- **Merge base**: commit chung gần nhất giữa nhánh PR và `main`.
- **Check tổng**: job gom kết quả mọi bộ thành một check duy nhất.
- **Runner**: máy chạy job GitHub Actions; ở đây là `ubuntu-latest` do GitHub cấp.
- **Quarantine**: tạm cách ly test đỏ khỏi CI; spec này cấm. **Flaky** (chập chờn): test lúc xanh lúc đỏ dù code không đổi.
- **Test đã thấy đỏ**: test chạy đỏ khi bỏ thay đổi và xanh khi có; chỉ test như vậy mới chứng minh thay đổi.
- **Chờ cứng**: chờ một số mili giây cố định thay vì chờ trạng thái; xanh trên máy nhanh, đỏ trên máy chậm.
- **CPU throttle**: làm chậm CPU giả lập (CDP) để chạy test như trên máy yếu.
- **Advisory**: thông báo công khai về lỗ hổng của một phiên bản package.
- **Bộ ổn định**: bộ test xanh ở cả 7 lượt đêm gần nhất; chỉ bộ này chặn PR sẵn sàng.
- **Smoke**: lượt chạy một lệnh nhanh của mỗi bộ, thay cho chạy đủ.
- **Globals**: tên biến có sẵn của môi trường chạy (`document` trên trình duyệt, `process` trên Node) mà ESLint không coi là biến chưa khai.
- **Lỗi parse**: lỗi cú pháp làm ESLint không đọc được file, nên không luật nào khác chạy trên file đó.
- **Job summary**: trang tóm tắt của một job GitHub Actions, ghi từ `$GITHUB_STEP_SUMMARY`.
