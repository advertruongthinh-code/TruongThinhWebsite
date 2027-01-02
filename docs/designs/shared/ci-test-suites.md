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
  - tsconfig.base.json
  - scripts/tooling/hooks/lint-changed.mjs
tests:
  - tests/tooling/ci-suites.test.mjs
  - tests/tooling/lint-changed.test.mjs
  - tests/tooling/type-diff.test.mjs
  - tests/tooling/stable-suites.test.mjs
  - tests/tooling/test-pattern-lint.test.mjs
  - tests/site/harness-input.test.mjs
  - tests/site/page-invariants.e2e.mjs
  - tests/site/motion-integrity.e2e.mjs
  - tests/tooling/audit.test.mjs
  - tests/site/live-selectors.test.mjs
  - tests/site/removed-features.test.mjs
  - tests/tooling/legacy-scan.test.mjs
  - tests/tooling/hooks-prepush.test.mjs
updated: 2027-01-02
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

[`tests/ci-suites.json`](../../../tests/ci-suites.json) là nguồn duy nhất: mỗi bộ có `id`, `specs` (tên spec mà bộ bảo vệ),
`tests` (lệnh chạy), `smoke` tùy chọn (`false`: bộ không vào job `smoke`) và `with` tùy chọn (bộ luôn chạy cùng khi dòng `Suite:` ghi bộ này); `ignore`, `fastOnly`, `shared`, `manual`, `pending` phân loại file, `soft` đánh dấu bộ chỉ báo cáo (R20). Đường kích hoạt
của bộ là glob `source:` của các spec đó cộng file test của bộ, nên spec đổi `source:` thì bộ tự theo. Mỗi file
`tests/site/*.e2e.*` (và mỗi mode `TT_E2E_*_ONLY` của `site.e2e.cjs`) nằm đúng một chỗ trong gate hard; file hoặc mode có `if (SOFT)` chạy thêm đúng một lần ở một bộ soft (R20); `tests/tooling/ci-suites.test.mjs` kiểm.

```gherkin
Given một file test e2e mới trong tests/site/
When chạy node --test tests/tooling/ci-suites.test.mjs
Then test fail nếu file chưa thuộc bộ nào và không nằm trong manual
```

### R2. Các bộ

Danh sách bộ, spec và lệnh từng bộ nằm trong manifest, không chép vào đây. Bộ quá 5 phút trên runner CI thì tách đôi
theo spec; bộ dưới 30 giây gộp vào bộ cùng phần để không tốn thời gian dựng job.

### R3. Chọn bộ theo file PR sửa

`scripts/ci/suites.mjs --select` so file đổi với merge base của `main`: chỉ tài liệu (`ignore`) thì không bộ nào, `fastOnly`
chỉ `fast`, `shared` hoặc file code không khớp bộ nào thì mọi bộ, còn lại các bộ có đường kích hoạt khớp. Push vào `main`
và `workflow_dispatch`: có code thì mọi bộ.

```gherkin
Given PR chỉ đổi src/site/residential/index.html
When job select chạy
Then chỉ fast và các bộ có spec hoặc test chạm trang Residential (pages, footer, detail-pages, entry, media, motion) được chọn
```

### R4. Chạy song song và độc lập

Owner chọn 2026-10-26 ("Chỉ fast"): đủ bộ tốn khoảng 106 phút job và 11 đến 17 phút mỗi lượt mà ít bắt lỗi thật; lỗi
chủ yếu do owner và agent review tìm ra. Vì vậy:

- PR nháp, push và `workflow_dispatch` không có input: chỉ `fast` khi R3 chọn ít nhất một bộ, không thì không bộ nào. Mục tiêu: xong trong khoảng 3 phút.
- PR sẵn sàng thêm bộ `soft-changed` khi sửa baseline soft ([R20](#r20-hard-gate-và-soft-gate)), và (owner 2026-12-12, đề xuất B1, B3 của card #1379: "đồng ý cả B1-B4"; lý do cũ là phút runner GitHub; CI từng chuyển sang PC, nay chạy trên máy GitHub, R21): `fast` cộng các bộ R3 chọn mà **ổn định**, tức xanh ở cả 7 lượt đêm gần nhất có chạy (`scripts/ci/stable-suites.mjs` đọc Actions API; lượt bị hủy, chưa xong hoặc job `select` không qua thì không tính). Bộ chưa ổn định vẫn chạy mỗi đêm và vẫn báo đỏ ở đó, nhưng không chặn PR tới khi xanh đủ 7 đêm, trừ PR sửa test của chính bộ đó ([R21](#r21-test-trình-duyệt-chạy-trên-máy-github)). PR chạm file `shared` chọn mọi bộ, nên thay vào đó chạy một job `smoke`: lệnh `smoke` của mỗi bộ ổn định (lệnh nhanh nhất của bộ theo số đo trên PC; bộ không khai thì lệnh đầu tiên), mỗi lệnh một lần, trên một preview (`SMOKE_SUITES`). Job smoke chỉ cài Chromium, nên lệnh smoke của mọi bộ phải chạy bằng Chromium: bộ có lệnh đầu cần WebKit hoặc Firefox phải khai `smoke` riêng (`tests/tooling/ci-suites.test.mjs`, card #1662). Ba shard `detail-view` chung một lượt `PHOTO_VIEW_QUICK=1`. Tổng khoảng 7 phút (số đo run 48937722933). Không đọc được lịch sử, hoặc không bộ nào xanh đủ 7 đêm, thì không bộ trình duyệt nào chặn PR và job `select` hiện cảnh báo. Bộ `cms-editor` (test trình duyệt của CMS, owner 2026-12-22) chỉ chạy đêm hoặc khi dòng `Suite:` ghi tên nó; trên PR, ESLint chặn `innerHTML` và các cách chèn HTML tương tự ở dòng đổi của `src/admin/` (file `.ts`, `.tsx`, `.jsx` do `qa:docs` chặn, vì ESLint không đọc cú pháp đó). Bộ này luôn kéo theo `cms-layout` (khóa `with` trong manifest): hai phần của một bộ test, chạy song song trên hai job.
- Dòng `Suite:`: smoke không biết file dùng chung làm vỡ bộ nào (test header cũ lọt qua PR #1419, #1431, #1469, chỉ lộ ở lượt đêm 2026-12-13). PR sửa file `shared` của manifest phải ghi trong mô tả PR hoặc commit message một dòng `Suite: <id, cách nhau dấu phẩy>` (id trong `tests/ci-suites.json`, trừ `fast`) hoặc `Suite: không - <lý do>`; `qa:docs` đỏ khi thiếu, rỗng hoặc có id lạ, PR của bot được miễn. PR sẵn sàng chạy đủ các bộ được ghi bên cạnh smoke, dù ổn định hay chưa. Cơ chế: `declaredSuites`, `sharedFiles`, `prSuites` trong `scripts/ci/suites.mjs`, bước `select` của `ci.yml`. `pnpm qa:suite --changed` đọc cùng dòng này từ commit message của nhánh (`localSuites`): có dòng hợp lệ thì file `shared` chạy `fast`, smoke của mọi bộ và đủ bộ được ghi, thay vì mọi bộ; không có dòng thì như cũ (owner 2026-12-14, card #1576).
- `schedule` mỗi đêm lúc 19:00 UTC (02:00 giờ Việt Nam) trên `main`, hoặc `workflow_dispatch` với `full: true`: mọi bộ. `workflow_dispatch` với `content: true` (admin CMS gọi sau khi lưu, [đường dựng CMS](../cms/cms-data.md#r6-đường-dựng-trong-ci)): không bộ nào vì code không đổi; run mang tên `CMS content build` (`run-name`), dùng nhóm concurrency `ci-content` thay cho `ci-<ref>`, chỉ job `content-deploy` chạy (runner PC khi `CI_RUNNER` có giá trị và owner chạy trên `main`, không thì runner GitHub), gọi `deploy-demo.yml` với `content: true` (chỉ staging); các job bộ test và `deploy-admin` bỏ qua.

Mỗi bộ được chọn là một job matrix `fail-fast: false`, tự build và mở preview ở cổng trống; job đỏ đính kèm log và `.tmp/`.
Runner theo biến `CI_RUNNER` ([CI trên PC](../../../scripts/tooling/pc-ci/README.md)); concurrency, smoke và cách chạy cụ thể nằm trong
[`ci.yml`](../../../.github/workflows/ci.yml) và [`scripts/ci/stable-suites.mjs`](../../../scripts/ci/stable-suites.mjs).

```gherkin
Given PR sẵn sàng sửa `src/site/residential/index.html`, và trong 7 đêm gần nhất footer, detail-pages xanh cả 7, entry, media có đêm đỏ
When CI chạy
Then fast, footer và detail-pages chạy; entry và media chờ lượt đêm
```

### R5. Check tổng giữ tên `static-release`

Job `static-release` chạy sau mọi bộ (`if: !cancelled()`), xanh khi mọi bộ được chọn xanh, đỏ khi có bộ đỏ hoặc bị hủy; nó cũng chờ `red-before`, [`evidence`](ci-evidence-shots.md) và `lint-types` ([R14](#r14-lint-và-kiểm-kiểu-trên-phần-đổi)), ba job này xanh hoặc bỏ qua mới tính xanh. Cả lượt CI bị hủy (push mới, PR rời nháp) thì check skipped, không đỏ; Automerge chỉ nhận `success`. Bộ không được chọn không tính là đỏ. Lượt PR nháp đặt tên check là `static-release-draft`; Automerge vẫn đọc check `static-release` và không merge PR nháp. Workflow `Owner gate` (`scripts/ci/owner-gate.mjs`) không thuộc bộ test nào; nó gắn `type:task` và ghi status `owner-gate`, không gắn `hold` ([phát hành tĩnh R10](static-release.md#r10-gate-ci)).

Trên PR nháp và push, `static-release` chính là kết quả `fast`, nên Deploy demo chờ `static-release` tức là chỉ chờ `fast`
(owner chọn 2026-10-26); trên PR sẵn sàng nó gồm cả các bộ ổn định hoặc job `smoke` (R4, owner 2026-12-12). Lần dựng nội dung không chọn bộ nào mà vẫn deploy staging (R4). Lượt đêm không deploy. Lượt đêm đỏ: GitHub đánh dấu workflow đỏ, job summary nêu id bộ, lệnh
đỏ, và `scripts/ci/nightly-card.mjs` mở hoặc cập nhật card "Nightly CI đỏ" (đóng khi lượt đêm xanh); điều phối giao thread sở hữu bộ đó sửa.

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

`pnpm qa:suite <id>` chạy một bộ, `pnpm qa:suite --changed` chạy các bộ R3 chọn so với `origin/main` (chạy `qa:docs`
trước rồi mới chạy bộ); CI gọi đúng lệnh này. Mặc định để CI chạy, không chạy trên PC ([R21](#r21-test-trình-duyệt-chạy-trên-máy-github)). Trên Windows `suites.mjs` chạy lệnh của manifest bằng Git Bash.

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

Test cần phần cứng thật hoặc ma trận quá lớn nằm ở `manual` của manifest kèm lý do, chạy tay trên PC.

### R9. Lượt đêm chạy lại lệnh đỏ để phân loại

Lượt đêm chạy lại một lần mỗi lệnh đỏ để phân loại (owner 2026-12-12, đề xuất B2 của card #1379): đỏ rồi xanh là **chập chờn**, đỏ cả hai lần là **đỏ thật**. Lệnh chập chờn vẫn tính đỏ, job và workflow vẫn đỏ như cũ; chỉ khác là báo cáo nói rõ lệnh nào chập chờn. PR, push và dispatch không chạy lại.
Cơ chế: `TT_RERUN_RED` trong `ci.yml`, `suites.mjs` (`flakyAnnotation`), `nightly-card.mjs`.

Comment của card "Nightly CI đỏ" kèm **PR nghi gây đỏ** cho mỗi bộ đỏ: các PR gộp từ lượt đêm gần nhất bộ đó còn xanh (tìm trong 10 lượt đêm), chia PR chạm file `src/site/` của bộ và PR chạm file dùng chung của site; test, tooling và file không thuộc bộ nào không tính. Không đỏ, chỉ để thread sửa biết xem PR nào trước (`touch`, `suspectLine` trong `nightly-card.mjs`).

`card-report.yml` mỗi đêm báo PR thiếu link card ([theo dõi việc](../../../AGENTS.md#card-label-board)) và liệt kê PR có dòng `Owner đổi:` ([owner lock](docs-system.md#r11-rule-agentsmd-máy-kiểm-được)) để điều phối đối chiếu với lời owner, cùng PR có dòng `Test đổi:` kèm việc PR có sửa spec khai test đó (`tests:`) hay không (mục này không làm đỏ); thêm dung lượng artifact, run đỏ trên `main` và dự báo ngân sách ([CI trên PC](../../../scripts/tooling/pc-ci/README.md#ngân-sách)). Ngoài issue trạng thái #1325 (đoạn dưới), không đọc issue; ô tick trên card chỉ có cổng `Done:` của `qa:docs` ([docs-system R4](docs-system.md#r4-đổi-code-là-đổi-spec)). `scripts/ci/owner-gate.mjs` không gắn `hold`, `hold` chỉ khi owner yêu cầu ([phát hành tĩnh R10](static-release.md#r10-gate-ci)).
Từ #1668, `card-report` còn sửa một comment có dấu `<!-- daily-report -->` trên issue trạng thái #1325 (PR merge trong 24 giờ, tỉ lệ lượt `ci.yml` xanh, hàng chờ `needs:owner`; `scripts/ci/daily-report.mjs`) và gắn nhãn `stale` cho #1325 khi không có lượt `ci.yml` theo lịch trong 48 giờ (gỡ khi có lại; lúc đó run đỏ). `merge-gate` comment và gắn `needs:owner` cho PR có 3 lượt `ci.yml` đỏ liên tiếp (lượt hủy không tính).

### R10. Đo thời gian từng lệnh

Job suite ghi bảng thời gian vào job summary và artifact `suite-timing-<bộ>` (`timingTable` trong `suites.mjs`).

### R11. Timeout

`timeout-minutes` của job suite và cách cài trình duyệt (không `--with-deps`, vì apt treo làm job bị hủy ở PR 581) nằm
trong `ci.yml` và [`scripts/ci/install-browsers.sh`](../../../scripts/ci/install-browsers.sh).

### R12. Harness test trình duyệt

[`tests/site/harness.mjs`](../../../tests/site/harness.mjs) là helper duy nhất cho test trình duyệt ESM (nằm trong `shared`).
Test mới dùng harness thay cho tự mở trình duyệt, tự đọc `BASE_URL` hay tự khai cỡ màn hình; test cũ chuyển khi một task đụng
tới chính file đó. Thao tác và motion dùng `mouseDrag`, `touchSwipe`, `trackMotion`, không `locator.click()` hay đặt `scrollLeft`.

| Export | Việc |
| --- | --- |
| `BASE_URL`, `VIEWPORTS`, `DEVICES`, `SWEEP_WIDTHS`, `viewportAt` | Cổng preview và các cỡ màn hình chuẩn, đóng băng |
| `launchBrowser`, `openPage`, `cpuThrottle`, `throttleRate` | Mở trình duyệt, trang; trang mở với `reducedMotion: "reduce"`, test có chủ đề là motion truyền `MOTION` (card #1672); `TT_CPU_THROTTLE` làm chậm CPU (R15) |
| `watchHealth`, `assertHealthy`, `INTEGRITY_VIEWPORTS` | `openPage` trả `health` gom `pageerror`, `console.error`, response cùng origin mã từ 400; `assertHealthy` thêm ảnh đã tải có `naturalWidth` 0; kiểm ở 390x844, 768x1024, 1440x900 |
| `horizontalOverflow`, `isShown` | Tràn ngang khi đã ẩn thanh cuộn (Windows và Linux đo như nhau); phần tử có hộp trong viewport và nằm trên cùng ở tâm, tức thấy và bấm được |
| `SOFT` | `TT_SOFT=1`: assertion baseline owner đã duyệt (px, chữ, màu, nhịp motion) chỉ chạy ở soft gate |
| `frames`, `settleTransitions`, `untilSettled`, `scrollByDistance`, `quietFor` | Chờ theo trạng thái; `quietFor` là chờ cố định duy nhất được phép |
| `holdCardSlideshow(context)` | Giữ slideshow card ([media-card R4](../site/media-card.md), owner 2026-11-13) đứng yên cho test đổi media bằng tay; slideshow có test riêng (`site-media-card-slideshow.e2e.mjs`) |
| `routeWithCache` | Chặn request như `page.route` nhưng giữ cache: `page.route` tắt cache, và từ Chromium 161 trang tải lại cả ảnh đang giữ trong bộ nhớ, điều khách không gặp. Dùng khi test đếm request hoặc hiện lại cùng một ảnh |
| `mouseDrag`, `touchSwipe`, `trackMotion` | Kéo chuột, vuốt, đo bước nhảy của motion |

### R13. Test đã thấy đỏ

PR sẵn sàng (không nháp) có code, đổi `src/site/` và thêm hoặc sửa file `tests/site/*.e2e.mjs`, `*.test.mjs`: job `red-before` dựng lại `src/site/` của `main` (giữ test của PR), build, mở preview rồi chạy từng file test đó, dừng ở file đỏ đầu tiên (owner 2026-11-23: một file đỏ là đủ; chạy hết thì `detail-view` đẩy job quá 12 phút ở PR 1098); mỗi file tối đa 4 phút, quá giờ thì ghi `timeout`, không tính đỏ, chạy file kế: `detail-view` một mình chạy hơn 11 phút ở PR 1130). Xanh khi ít nhất một file đỏ; mọi file xanh thì job đỏ, vì test chưa từng đỏ chưa chứng minh thay đổi. PR chỉ dời code hoặc chỉ sửa test cũ ghi dòng `Test đỏ trước: không áp dụng - <lý do>` (không tính dòng còn `<`). `static-release` cần job này xanh hoặc skipped.
Job giữ cả `src/site/content/` của PR: đó là dữ liệu script build của PR đọc, không phải code được kiểm (PR 1169). Test chạy tay (`manual`, `pending`) không tính. File mà PR sửa một khối `if (SOFT)` thì chạy với `TT_SOFT=1`, nên baseline mới cũng được thấy đỏ. File quá giờ mà đã có ca đỏ thì tính là đỏ. PR sửa `scripts/site/` làm `src/site/` của `main` không build được thì job bỏ qua kèm cảnh báo; PR không sửa chỗ đó mà build gãy thì job đỏ. Local: `node scripts/ci/red-before.mjs` (so với `origin/main`; `src/site/` phải sạch, script trả lại bản của branch khi xong).

```gherkin
Given PR #1061 thêm test "Hiện tất cả (N)" và sửa src/site/search/
When job red-before chạy test đó trên src/site/ của main
Then advertising-search.e2e.mjs đỏ, job xanh
```

### R14. Lint và kiểm kiểu trên phần đổi

Job `lint-types` (mỗi lượt `pull_request`) chỉ chặn lỗi PR thêm: ESLint trên dòng đổi
([`lint-changed.mjs`](../../../scripts/tooling/hooks/lint-changed.mjs), cấu hình `eslint.config.mjs`) và lỗi `tsc` mới so
với merge base ([`type-diff.mjs`](../../../scripts/ci/type-diff.mjs), mọi `tsconfig.json`). Lỗi cũ
dọn ở card riêng. `jsconfig.json` chỉ để editor gợi ý, không chặn PR (owner 2026-12-22, card #1718: 35 lượt đỏ trong 10 ngày, không lượt nào là lỗi sản phẩm). Code CMS và HUD staging (`src/cms`, `src/admin`, `src/worker`, `src/staging-hud`,
chung `tsconfig.base.json`, `strict`) thì chặt hơn: `pnpm cms:typecheck` chạy trong bộ `fast` và phải không còn lỗi nào.

Bước cuối của job chạy actionlint (bản release ghim theo SHA-256 trong `ci.yml`) trên mọi workflow và chặn mọi lỗi, không
chỉ lỗi PR thêm. shellcheck và pyflakes tắt (`-shellcheck= -pyflakes=`): runner PC không có hai tool đó, và kiểm chỉ chạy
trên một runner thì lỗi lọt ở runner kia.

```gherkin
Given PR sửa một dòng của file có lỗi no-undef cũ ở dòng khác
When job lint-types chạy
Then chỉ lỗi trên dòng PR sửa làm job đỏ
```

### R15. Mẫu test bị cấm

Test trình duyệt chờ trạng thái, không chờ thời gian. Ngày 2026-12-12 owner đồng ý bộ đề xuất của card #1379 ("đồng ý cả B1-B4"): đỏ lượt đêm phần lớn do test bám tốc độ máy hay nền tảng (lăn chuột cố định trên Windows ở #1282, mốc giờ trên runner 2 core ở #1272). `eslint.config.mjs` (`TEST_PATTERN_BANS`, rule `no-restricted-syntax`) chặn trong `tests/site/**`, trừ `harness.mjs`:

Mẫu cấm và helper thay thế: `TEST_PATTERN_BANS` trong `eslint.config.mjs`. Cần chờ cứng thật thì ghi
`// eslint-disable-next-line no-restricted-syntax -- <lý do>`.

Test trình duyệt của CMS (`tests/admin/*.e2e.mjs`) chỉ bị cấm `waitForTimeout` (card #1956: bộ `cms-editor` đỏ 37 trên 126 lượt CI từ 24 đến 28 tháng 12): dùng `settled(page, ms)` của `editor.e2e.mjs`, chờ tới khi trang đứng yên đủ `ms`. Ca có tên nào của bộ này đỏ thì ca sau vẫn chạy, cuối lượt nêu đủ tên; hỏng năm ca thì dừng.

Từ card #1672 (Testing Contract của owner), `CSS_READ_BANS` cấm thêm trong test hard mọi cách đọc CSS đã tính (`getComputedStyle`, `computedStyleMap`, `toHaveCSS`, kể cả qua alias hay code dạng chuỗi), `toHaveClass`, snapshot và biến `SOFT` không lấy từ harness (card #1693): không áp cho `harness.mjs`, `tests/site/soft/` và nhánh `if (SOFT) ...` hay `if (SOFT && ...)`. Như mọi luật ESLint ở đây, luật chỉ chặn dòng đổi (`lint-changed.mjs`): các lần đọc CSS có sẵn trên dòng chưa sửa còn lại tới khi dòng đó bị sửa.

```gherkin
Given PR thêm dòng await page.waitForTimeout(800) vào tests/site/advertising-search.e2e.mjs
When job lint-types chạy
Then job đỏ với lời "Fixed sleep: wait for the state instead"
```

### R16. Kiểm lỗ hổng dependency

Bộ `fast` chạy [`scripts/ci/audit.mjs`](../../../scripts/ci/audit.mjs) (`pnpm audit --prod`): mọi advisory vào job summary,
chỉ mức `critical` làm bộ đỏ; mức `high` thì điều phối giao sửa.

```gherkin
Given một dependency có advisory critical
Then bộ fast đỏ với lời "critical advisory(ies) in shipped dependencies"
```

### R17. Mẫu web cũ trên file site đổi

Job `lint-types` chạy [`scripts/ci/legacy-scan.mjs`](../../../scripts/ci/legacy-scan.mjs): `legacy-scan` của Modern Web Guidance (bản ghim trong `scripts/tooling/pins/package.json`) chặn phát hiện trong file `src/site/` PR đổi, trừ dòng đó hoặc dòng trên có `legacy-scan-exempt <ruleId>: <lý do>`; mục tiêu trình duyệt là Baseline Widely available (`.mwgrc`), tính năng mới hơn phải dò hỗ trợ trước khi dùng.

### R18. Bất biến mọi trang

`tests/site/page-invariants.e2e.mjs` (bộ `pages`) kiểm điều đúng dù thiết kế đổi (owner 2026-12-12: "trên các thiết bị di động còn test cả màn ngang và dọc, test mọi trang trên public site"). Danh sách trang là các `<loc>` trong sitemap của bản build (`sitemap-*.xml`), nên trang và loại trang mới tự vào test; trang chuyển hướng, `noindex` không có trong sitemap. Mỗi trang phải: trả 200 (404 vẫn dựng trang), không lỗi script, không lòi mép trái phải, trang không cuộn ngang, không từ nào bị bẻ giữa chừng, không chữ bị cắt (cỡ nhỏ nhất 320px), và trên điện thoại
xoay ngang rồi dọc vẫn đạt. Lệnh mặc định chạy mỗi loại trang trên đủ `DEVICES`; `PAGE_SWEEP_SHARD=auto` quét mọi trang
trong sitemap, mỗi đêm một phần bảy.

```gherkin
Given footer rộng 130vw
Then page-invariants đỏ với "past the screen edge: footer.site-footer"
```

### R19. Test chỉ hỏi tên site còn sinh ra

Test trình duyệt hỏi một class hay `data-*` mà site không sinh ra thì không bao giờ đỏ được. Bộ `fast` chạy
`tests/site/live-selectors.test.mjs` (mọi selector của test thuộc bộ CI, hard và soft, phải có nơi sinh trong `src/site` hoặc `scripts/site`)
và `tests/site/removed-features.test.mjs` (danh sách `REMOVED`: phần owner đã gỡ không được quay lại).

```gherkin
Given một PR thêm lại data-glass-reveal vào src/site
Then removed-features đỏ với lý do "photos reveal through frosted glass on the Flow canvas"
```

### R20. Hard gate và soft gate

Card #1672 (owner duyệt Pha 2 ngày 2026-12-20). Hard gate chỉ kiểm hành vi và toàn vẹn runtime: build, lỗi JS và `console.error`, request cùng origin dưới 400, ảnh đã tải có `naturalWidth` lớn hơn 0, luồng tương tác chính, nội dung chính hiện ra, không tràn ngang (390x844, 768x1024, 1440x900, đã ẩn thanh cuộn). Hard gate không kiểm font, màu, px cụ thể, class, cấu trúc div, nhịp animation hay DOM snapshot.

Baseline owner đã duyệt (px, chữ, màu, nhịp motion) chạy ở soft gate: bộ có `"soft": true` trong manifest, chỉ chạy ở lượt đêm và dispatch `full` với `TT_SOFT=1` (thêm `red-before`, R13, khi PR sửa chính baseline đó). PR sẵn sàng sửa một file `tests/site/soft/`, hay dòng cách chữ `SOFT` không quá 75 dòng trong file test khác, thì chạy và bị chặn bởi lệnh soft chứa file đó trên site của PR (bộ `soft-changed`, `softChanged` trong `suites.mjs`, owner 2026-12-22: #1740 sửa test mà hai ca soft lỗi thời vẫn lọt); `site.e2e.cjs` chỉ chạy `TT_E2E_STATIC_ONLY`. PR đổi site mà không sửa test soft thì lượt đêm báo: lệnh vừa lệch so với báo cáo trước có tên trong mục "Mới lệch" tới khi khớp lại, kèm các PR gộp ở giữa chạm site, script dựng hoặc test của bộ (`driftLines` trong `soft-report.mjs`); baseline lệch kiểu đó còn lại trên `main` sẽ chặn PR kế tiếp sửa phần soft của cùng file, PR đó sửa luôn. File chỉ chứa baseline nằm ở `tests/site/soft/`; file vừa có hành vi vừa có baseline giữ ở `tests/site/` và đặt assertion baseline sau `if (SOFT)` của harness, bộ soft chạy lại file đó (test manifest đỏ khi file đọc `SOFT` mà không bộ soft nào chạy). Mode của `site.e2e.cjs` chỉ toàn baseline chạy hẳn ở bộ soft và có tên trong `SOFT_ONLY_MODES` của test manifest (hiện chỉ `BRAND_COLOR`). Mode trong `HARD_AND_SOFT_MODES` của test manifest chạy hard (lỗi runtime, tràn ngang, control không chồng nhau, navbar không bị ẩn, nội dung chính, luồng tương tác) và đặt px, chữ, màu, class, nhịp sau `if (SOFT)`. Phần đọc chữ của `style.css`, `detail.css`, `motion.js`, `detail.js` và copy hero (`assertOwnerSourceBaselines`) chỉ chạy khi `TT_SOFT=1`; `TT_E2E_STATIC_ONLY` ở `fast` giữ khung HTML, logo, script và phần đã gỡ, các mode khác không chạy lại nó (card #1718). Lệnh soft chỉ chạy file dưới `tests/site/`; bộ `fast` không bao giờ soft. Ngoài `soft-changed`, soft gate không làm đỏ CI: job `soft` continue on error, `static-release` không chờ nó, `nightly-card` bỏ qua job `soft <bộ>`; `soft-report.mjs` ghi bảng kết quả vào job summary và sửa một comment trên issue #1325. Không PR nào chọn bộ soft.

Trang mở với `reducedMotion: "reduce"` (R12); bộ `motion` (`motion-integrity.e2e.mjs`) là bộ hard duy nhất quét mọi loại trang chính với motion bật (file hard nào có motion là chủ đề, như slideshow hay timeline About, vẫn truyền `MOTION`): tràn ngang, lỗi runtime, và mọi khối chính của `main` hiện ra, bấm được sau khi lăn chuột tới (ít nhất nửa khối vào khung nhìn; mỗi lần lăn là một cử chỉ riêng). Bộ chạy một shard mỗi khổ (`MI_SHARD=k/3`) để lượt chạy lại khi đỏ vừa timeout của job.

```gherkin
Given lượt đêm có soft-detail lệch baseline primary height 749px so với 739.99px
Then workflow vẫn xanh, job summary và comment soft gate trên #1325 ghi soft-detail FAIL
```

### R21. Test trình duyệt chạy trên máy GitHub

Owner 2026-12-25 (card #1833): "chạy trên máy github đc ko?, máy pc đang làm rất nhiều việc -> test sẽ ko ổn định", rồi "Áp dụng hết". Vì vậy `pre-push` không còn đòi test nhánh sửa phải xanh trên PC (luật cũ 2026-12-24, card #1718).

CI chạy các test đó thay cho PC: PR sẵn sàng luôn thêm mọi bộ có file `tests/site/` mà PR sửa (`editedSuites` trong `suites.mjs`), chạy đủ bộ, dù bộ ổn định hay chưa (R4). Baseline soft mà PR sửa chạy ở `soft-changed` ([R20](#r20-hard-gate-và-soft-gate)). PR nháp vẫn chỉ chạy `fast`.

Trên PC chỉ chạy một ca để tìm lỗi khi log CI không đủ, và test `manual` (R8). Khi repo chuyển sang private thì xem lại luật này cùng biến `CI_RUNNER`.

Giới hạn, PR ghi dòng `Suite: <id>` (R4) để bộ liên quan chạy đủ: sửa `site.e2e.cjs` chỉ chắc chắn chạy mode `TT_E2E_STATIC_ONLY` trong `fast`; sửa helper dùng chung như `harness.mjs` không thêm bộ nào; sửa `tests/admin/` cần `Suite: cms-editor`. Test trong `manual` không thuộc bộ nào, vẫn chạy tay (R8).

```gherkin
Given PR chỉ sửa tests/site/masonry-live-layout.e2e.mjs, bộ adv-grid có đêm đỏ trong 7 đêm gần nhất
When PR rời nháp
Then CI chạy fast và adv-grid
And PR nháp với cùng thay đổi chỉ chạy fast
```

## Giao diện và dữ liệu

| Loại | Tên | Vai trò |
| --- | --- | --- |
| Data | `tests/ci-suites.json` | Bộ, spec, lệnh test, phân loại file |
| Script | `scripts/ci/suites.mjs`, `pnpm qa:suite` | Chọn bộ, chạy bộ, đo thời gian; dùng chung local và CI |
| Script | `scripts/ci/stable-suites.mjs`, `red-before.mjs`, `lint-changed.mjs`, `type-diff.mjs`, `audit.mjs`, `legacy-scan.mjs` | R4, R13, R14, R16, R17 |
| Helper | `tests/site/harness.mjs` | R12, R20 |
| Script | `scripts/ci/soft-report.mjs` | Báo cáo soft gate (R20) |
| Check | `static-release` | Check tổng (R5); `nightly-report.yml` báo lượt đêm đỏ lên card ([theo dõi việc](../../../AGENTS.md#card-label-board)) |

## Kiểm tra

| R | Test hoặc command |
| --- | --- |
| R1, R3, R4, R9, R13 | `tests/tooling/ci-suites.test.mjs`, `tests/tooling/stable-suites.test.mjs`, `tests/tooling/nightly-card.test.mjs` |
| R5, R10, R11 | Run CI thật, `ci.yml` |
| R6 | `pnpm qa:suite --changed` cho cùng danh sách bộ với job `select` |
| R12, R15 | `tests/site/harness-input.test.mjs`, `tests/tooling/test-pattern-lint.test.mjs` |
| R14 | `tests/tooling/lint-changed.test.mjs`, `tests/tooling/type-diff.test.mjs` |
| R16 | `tests/tooling/audit.test.mjs` |
| R17 | `tests/tooling/legacy-scan.test.mjs` |
| R18 | Bộ `pages`; đỏ trước: `footer { width: 130vw }` trong `style.css` |
| R19 | `tests/site/live-selectors.test.mjs`, `tests/site/removed-features.test.mjs` |
| R20 | `tests/tooling/ci-suites.test.mjs`, bộ `motion`; lượt đêm có job `soft` và comment trên #1325 |
| R21 | `tests/tooling/ci-suites.test.mjs` |

## Gate còn mở

- File dùng chung: 14 trong 60 PR gần nhất trên `main` sửa `motion.js` hoặc `style.css` (đếm từ `git log`); PR chạm file `shared` chạy job `smoke` thay vì đủ bộ (R4). Tách hai file này theo phần là việc riêng, không thuộc spec này.
- Bộ browser chưa ổn định không chặn PR: lỗi của phần đó chỉ thấy ở lượt đêm, sau khi đã merge và deploy demo. `Release site` vẫn chỉ đọc `static-release` của commit trên `main` (tức `fast`); trước khi lên production cần xem lại.
- WebKit desktop là sàn theo [phát hành tĩnh](static-release.md#gate-còn-mở). CI chỉ chạy WebKit ở bộ `adv-browse` (`advertising-random-browse.e2e.mjs`, job đó cài thêm WebKit); các bộ khác chạy Chromium (`LIFECYCLE_ENGINES`);
  Firefox và phần WebKit còn lại chạy tay.
- Harness (R12): còn nhiều file test ESM tự gọi `chromium.launch` và tự khai cỡ; mỗi task sau chuyển file nó đụng tới.
