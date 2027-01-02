---
title: Dữ liệu và đường xuất bản của CMS
status: live
source:
  - src/cms/**
  - src/db/migrations/**
  - scripts/cms/**
  - .github/workflows/cms-variants.yml
  - .github/workflows/cms-media-index.yml
  - .github/workflows/rollback.yml
tests:
  - tests/cms/projection.test.mjs
  - tests/tooling/fetch-snapshot.test.mjs
  - tests/tooling/deploy-marker.test.mjs
  - tests/tooling/release-workflow.test.mjs
  - tests/tooling/content-rules-hash.test.mjs
  - tests/worker/schema.test.mjs
  - tests/worker/taxonomy.test.mjs
updated: 2027-01-02
---

# Dữ liệu và đường xuất bản của CMS

## Mục đích

Hợp đồng dữ liệu mà plan chi tiết đã chốt cho [CMS](cms.md) và [nội dung CMS](cms-content.md): bảng D1, bản chụp,
redirect khi đổi slug, preview URL, media và biến thể, đường dựng trong CI, bảng lệnh admin. Quyền, trạng thái và
luật nội dung vẫn thuộc hai spec kia. Việc còn lại ở mục Gate còn mở.

Không thuộc bản đầu (owner 2026-11-22): tính vector lúc lưu, tìm bản ghi `draft`, khôi phục phiên
bản cũ, hẹn giờ đăng; trạng thái hỗ trợ nhập bằng AI ở [CMS](cms.md#bối-cảnh-và-phương-án).

## Hành vi

### R1. Bảng D1

Database `truong-thinh-cms` (vùng `apac`, binding `DB`), migration `src/db/migrations/0001_cms.sql`, `0002_en_missing.sql` (thêm cột) và `0003_account_settings.sql` (ba bảng của [tài khoản CMS](cms-account.md)), mọi bảng
`STRICT`, thời điểm là chuỗi ISO 8601 UTC, trừ ba bảng mới dùng giây Unix (so được với `iat` của JWT).

| Bảng | Khóa chính | Cột |
| --- | --- | --- |
| `accounts` | `email` (chữ thường) | `role` (`owner`, `staff`), `status` (`active`, `locked`), `created_at`, `created_by`, `updated_at`, `updated_by` |
| `records` | `type`, `id` | `status` (`draft`, `published`, `trashed`), `prev_status`, `version`, `live_version`, `pending`, `position`, `name`, `slug_vi`, `slug_en`, `data` (JSON), `write_id`, `created_at`, `created_by`, `updated_at`, `updated_by`, `trashed_at`, `en_missing` (không còn đọc hay ghi; chờ gỡ ở PR riêng) |
| `versions` | `type`, `id`, `version` | `status`, `data`, `saved_at`, `saved_by` |
| `variants` | `key` (32 ký tự hex) | `media_id`, `crop` (`x,y,w,h`), `status` (`pending`, `ready`, `error`), `error` (lý do: `timeout`, `size`), `run_id`, `created_at`, `settled_at` |
| `record_media` | `type`, `id`, `media_id`, `variant_key` | Media và biến thể mà phiên bản mới nhất của bản ghi dùng |
| `slug_history` | `type`, `locale`, `slug` | `id`, `changed_at` |
| `audit_log` | `seq` | `at`, `email`, `command`, `type`, `id`, `result`, `detail` (JSON phiên bản cuối, chỉ lệnh `purge`) |
| `account_session` | `email` | `signed_out_before` (mốc đá phiên), `revoke_pending` (0, 1: Cloudflare chưa thu hồi), `active_client` (UUID nơi đang giữ), `active_at` |
| `account_prefs` | `email` | `theme` (`light`, `dark`, `system`), `workspace` (JSON bố cục đang dùng, tối đa 48.000 ký tự), `layouts` (mảng JSON bố cục có tên, tối đa 40.000 ký tự) |
| `drafts` | `email`, `type`, `id` | `base_version`, `rev` (từ 1), `changes`, `body` (JSON nháp, Worker không parse), `updated_at`; tối đa 100 dòng mỗi email |
| `settings` | `key` | `value`; khóa `viewport-profiles` ([profile màn hình](cms-viewports.md#r8-cỡ-màn-hình)), `publish_paused`, `dispatch_error:<tên workflow>`, `build_wanted`, `build_sent` (Cron gọi dựng khi hai giá trị khác nhau, [CMS R6](cms.md#r6-xuất-bản-và-rollback)), `content_rev` (tăng trong mọi batch ghi `records` hoặc `slug_history`), `last_save_at` (lần `reorder` cuối), `cron_at` (nhịp tim Cron), `access_drift`, `cms_live`, `build_run` (id run GitHub của lần dựng nội dung cuối, ghi cùng câu với `build_sent`), `live_job` (JSON của việc cuối làm đổi site chính, là khóa chung cho phát hành và quay về: `kind`, `scope`, `commit`, `snapshotId`, `versionId`, `by`, `at`, `runId`) |

`records.type` là một trong `media`, `news`, `project`, `advertising-card`, `hero-slide`, `client-logo`,
`home-projects`, `menu`, `contact`, `page-copy`; kiểu đơn có đúng một dòng `id = 'main'`, không tạo, không xóa.
`page-copy` có bốn bản ghi cố định `home`, `residential`, `commercial`, `about`, không tạo thêm, không xóa
([editor R6](cms-editor.md#r6-trang-chuẩn)). Mọi kiểu trên đã mở (`OPEN_TYPES` trong `src/cms/contract.ts`).
Ngoài các kiểu đó, `records` có một dòng `ad-taxonomy`, id `main`: cụm và sản phẩm quảng cáo ([phân loại R2](../site/advertising-taxonomy.md#r2-dữ-liệu-phân-loại-sửa-được)). Chỉ lệnh `taxonomy` ghi nó; các lệnh khác coi như không có. Chưa ai sửa phân loại thì chưa có dòng này, và mọi nơi đọc phân loại trong repo.
Media là một kiểu bản ghi, cùng trạng thái, phiên bản và thùng rác; media là `published` khi có đủ `altVi`, `altEn`
([nội dung CMS R2](cms-content.md#r2-hai-ngôn-ngữ)). `data` có đúng hình dạng một phần tử file chiếu. Slug duy nhất theo kiểu trong
các bản ghi chưa vào thùng rác (index duy nhất một phần), nên khôi phục bài trùng slug trả 409; `create`, `save` cũng vậy (409 `slug` kèm `locale` là `vi` hoặc `en`). `save` ghi bằng một câu
`UPDATE ... WHERE version = ?`; mọi câu khác của cùng `batch` chỉ chạy khi câu đó đã ghi (so `write_id`).
`live_version` là phiên bản `published` gần nhất có đủ biến thể; `pending` là số biến thể của phiên bản mới nhất chưa
`ready`. `record_media` có một dòng cho mỗi cặp media và biến thể, dù bản ghi dùng cặp đó nhiều lần. File seed chỉ
xóa `records`, `versions`, `record_media`, `slug_history`; nó từ chối chạy khi `settings.cms_live = '1'`, và khi D1 có
bản ghi không do seed tạo trừ khi người chạy ép. Bảng không đặt `CHECK` cho `type`; migration sau `0001` chỉ được thêm
(bảng, cột, index) và PR của nó để draft tới khi đã áp bằng tay.

```gherkin
Given bài news A đang published với slug_vi "a" và bài B trong thùng rác cũng có slug_vi "a"
When khôi phục bài B
Then lệnh trả 409, bài B vẫn ở thùng rác
```

### R2. Bản chụp

Bản chụp là `{ schema: 1, takenAt, records: { <kiểu>: [data, ...] }, redirects: [...], held: [...] }`. Mỗi mảng gồm `data`
của bản ghi `published`, xếp theo `position` rồi `id`; bản ghi còn `pending` dùng `data` của `live_version`, chưa có
`live_version` thì vào `held`. Kiểu `media` không vào bản chụp. Worker trả theo trang để mỗi lần gọi dưới 10 ms CPU của
Workers Free (S4 đo cả bản 1,26 MB: 17 tới 38 ms): `GET /api/admin/snapshot` trả mục lục `{ schema, takenAt, stamp,
pageSize, types: { <kiểu>: số bản ghi }, redirects, held, cronAt }`, `?type=<kiểu>&page=<n>` trả `{ stamp, type, page, records }`
với 40 bản ghi mỗi trang. `stamp` ghép `settings.content_rev`, số bản ghi và `updated_at` mới nhất; mọi batch ghi `records`
hoặc `slug_history` (lệnh, Cron) tăng `content_rev` trong cùng batch. Hàm thuần `collectSnapshot`
(`src/cms/collect-snapshot.ts`) đọc mục lục, đọc mọi trang, đọc lại mục lục, và đọc lại từ đầu khi `stamp` khác (tối đa
ba lần), kiểm số bản ghi từng kiểu bằng mục lục. `?part=changes&since=<ISO>&until=<ISO>` trả `{ since, until, truncated, items }`: danh sách
thay đổi giữa hai `takenAt` cho HUD của staging ([HUD staging R4](cms-staging-hud.md#r4-dữ-liệu-ghi-lúc-dựng-staging)); `since`, `until`
thiếu hoặc khác dạng của `takenAt` thì 400. `?part=media` trả mọi ảnh của thư viện (id, 16 ký tự đầu và cả mã băm, nơi lưu, kích thước; không có video, SVG, thùng rác) cho [chỉ mục tìm media](cms-editor-media.md#r9-tìm-media-theo-nghĩa), cả khi đang tạm dừng. Các lần đọc khác khi đang tạm dừng tự đăng thì trả 423. Worker ghép chuỗi, không phân tích từng bản ghi. Phía build, hàm thuần `snapshotToFiles` (`src/cms/projection.ts`)
đổi bản chụp thành file chiếu, chỉ cho kiểu đang mở; file khác trong thư mục nội dung lấy từ repo:

| Kiểu | File | Cách chiếu |
| --- | --- | --- |
| `news`, `project` | `news.json`, `projects.json` | Mảng nguyên |
| `advertising-card` | `advertising-cards.json` | Mảng, thêm `sourceOrder` theo `position` trong từng `category` |
| `hero-slide` | `hero-slides.json` | Nhóm theo trường `page` |
| `home-projects` | `home-projects.json` | Bản ghi `main` (`{ ids, photos }`), bỏ id công trình không còn `published`, ảnh chọn riêng mà công trình không còn dùng thì về ảnh bìa; thiếu bản ghi thì lỗi |
| `menu` | `menu.json` | Bản ghi `main`, bỏ mục liên kết tới công trình hay bài News không còn `published`, mục lớn trỏ thẳng vào nó chuyển sang trang danh sách; thiếu bản ghi thì lỗi |
| `page-copy` | `page-copy.json` | Đối tượng `{ <id trang>: data }` |
| `contact` | `contact.json` | Bản ghi `main`, thiếu bản ghi thì lỗi |
| `client-logo` | `client-logos.json` | Mảng, thêm `order` theo thứ tự |
| `redirects` | `redirects.json` | Mảng nguyên (R3) |

`snapshotToFiles` ghép origin của bucket public vào `src` dạng `/v/...`; D1 không lưu origin. `snapshotId` là SHA-256
của bản chụp bỏ `takenAt`.

```gherkin
Given D1 vừa seed từ file chiếu trong repo
When lấy bản chụp, chạy snapshotToFiles rồi dựng site
Then bản dựng giống bản dựng từ repo từng byte, trừ build-info.json
```

### R3. Redirect 301 khi đổi slug

Chỉ `news` và `project` đổi được slug. Khi `save` đổi slug của bản ghi đã từng `published`, Worker ghi slug cũ vào
`slug_history`. Mỗi lần một bản ghi thành `published` (lưu hoặc khôi phục), Worker xóa dòng lịch sử trùng slug hiện tại
của nó: redirect luôn được theo kể cả khi có trang trùng path, nên slug của trang đang sống không được nằm trong lịch
sử. Build: `slugRedirects(redirects, content)` trong `scripts/site/redirects.mjs` sinh một dòng 301 từ mỗi slug cũ tới
slug hiện tại của bài còn trong file chiếu; bài trong thùng rác không có redirect và rơi về 404 tĩnh. `redirectsFile`
dừng build khi quá 1.900 dòng (giới hạn 2.000 redirect tĩnh của Workers static assets); Worker trả 409
`slug-history-full` cho lần đổi slug khi `slug_history` đã có 1.200 dòng. Mỗi dòng lịch sử sinh đúng một dòng
redirect: slug cũ không có bản `/vi/…` riêng (path `/vi/` đã bỏ trước khi CMS chạy; `/vi/*` chung bỏ tiền tố rồi tới
dòng slug), nên 1.200 dòng cộng phần cố định vẫn dưới 1.900.

Link của sản phẩm quảng cáo đã chuyển cụm không nằm trong `slug_history` mà trong bản ghi `ad-taxonomy` ([phân loại R4](../site/advertising-taxonomy.md#r4-url-và-trang-index)).

```gherkin
Given bài news đang published đổi slugVi từ "a" sang "b" rồi sang "c"
When lần dựng xong
Then /news/a/ và /news/b/ trả 301 thẳng tới /news/c/
```

### R4. Preview URL của `workers.dev`

`wrangler.static.toml` và `wrangler.toml` đều ghi `preview_urls = false`. Admin Worker chỉ chạy ở custom domain
`cms.truongthinhads.vn` (hai ứng dụng Access "Người dùng" và "Máy" phủ hostname này), `workers_dev = false` nên URL
`workers.dev` cũ tắt (owner 2026-11-23).

```gherkin
Given một Worker vừa deploy bản mới
When mở URL preview theo version của Worker đó trên workers.dev
Then không trả 200
```

### R5. Media, crop và biến thể

Media có hai nguồn: `repo` (file `.webp` trong `src/site/assets/content/`, trường `path`) và `r2` (bản gốc ở bucket
private, key `originals/<mediaId>/<writeId>.<ext>`, ghi ở `data.originalKey`; mỗi lần upload một key nên hai upload chạy đua không ghi đè nhau). Bản gốc giữ nguyên byte, không bao giờ phát ra ngoài; ảnh upload
là JPEG, PNG, WebP, AVIF, tối đa 25 MB. Logo SVG (tối đa 200 KB, qua bộ kiểm an toàn `isSafeSvg`) không cắt, không cần job biến thể: `upload-media` kiểm
xong thì ghi luôn `v/<key>/<mediaId>.svg` ở bucket public kèm manifest và đặt biến thể `ready`, kích thước lấy từ `viewBox` làm tròn; có script, link ngoài hay khai mã chữ khác UTF-8 thì 400 `svg`. Kích thước media là kích thước sau khi xoay theo EXIF; job
biến thể xoay trước khi cắt. Chỗ đặt media trong nội dung là `{ mediaId, crop: [x, y, w, h] }`, ảnh phủ có thêm điểm giữ `focal` ([layout-library R7](../site/layout-library.md#r7-khung-ảnh-cố-định-từng-khối)); Worker tự ghi `src`,
`width`, `height`, `altVi`, `altEn`, không tin giá trị client gửi. Chỗ đặt có `legacySrc` (chỉ dữ liệu seed, ví dụ file
cắt riêng của card công trình) giữ nguyên `src` và alt cho tới khi người soạn đặt lại crop: chỗ đặt gửi lên có cả
`legacySrc` và `crop` thì bỏ `legacySrc` và tính như chỗ đặt thường, ở mọi kiểu.

Key biến thể là 32 ký tự hex đầu của SHA-256 trên `<hash bản gốc>|<x,y,w,h>|<số công thức>`. Media `repo` với crop
nguyên khung dùng thẳng `path`; còn lại dùng object `v/<key>/<mediaId>[-<bề rộng>].<webp|avif|jxl>` ở bucket public, cùng
cỡ và chất lượng với [tải ảnh R1](../site/media-delivery.md#r1-biến-thể-ảnh-nội-dung), không có EXIF. `v/<key>/manifest.json` ghi
sau cùng (kích thước, danh sách file, màu, ngưỡng JXL); có manifest nghĩa là biến thể đủ. Workflow `cms-variants.yml`
sinh biến thể, rồi gọi `cms-media-index.yml` tính vector cho ảnh mới; admin Worker có một Cron Trigger mỗi phút (việc hằng ngày chạy theo giờ UTC trong cùng trigger), thấy
manifest thì đặt `ready`, và khi bản ghi `published` hết `pending` thì đặt `live_version` rồi gọi lần dựng. Biến thể `pending` quá 45 phút (video: 90 phút), hoặc manifest ghi kích thước gốc khác
bản ghi media, thành `error` kèm lý do; lần lưu kế tiếp dùng key đó gọi lại job. Job upload từng biến thể ngay khi
sinh xong, mỗi lần gọi tối đa 8 biến thể.

Video upload là MP4 tối đa 95 MB qua cùng lệnh upload (Cloudflare gói Free từ chối thân request trên 100 MB), kèm
`duration` và `posterId`: một media ảnh cùng tỷ lệ, lệch không quá 1%, không xóa được khi video còn. Video không cắt
nên có đúng một biến thể: job chạy `build-video-ladder.mjs` ([tải video R1](../site/video-delivery.md#r1-thang-chất-lượng-cho-mỗi-video)),
bỏ metadata của bản gốc, ghi `v/<key>/master.m3u8`, `<bậc>.m3u8`, `<bậc>.mp4` rồi `manifest.json`. Mỗi video một lần gọi
job; hạn `pending` của video là 90 phút. Chỗ đặt media video (khối `media-single` có ô video, media của Card) chỉ gửi `mediaId`, không có crop;
Worker ghi `hlsSrc`, kích thước, alt và poster (trong bài là `poster`; trong card là `posterSrc`, `posterWidth`, `posterHeight`, kèm `durationSeconds`), và bản ghi chờ cả biến thể của video lẫn của ảnh poster rồi mới lên. Build chọn
bậc MP4 (`src` tối đa 960, `cardSrc` tối đa 480) và `hasAudio` từ manifest của biến thể. Video sai khung là lỗi `video-ratio`: trong bài chỉ 16:9, trong card đúng từng pixel một trong 8 khung card.

Lần dựng từ bản chụp (`fetch-snapshot.mjs`) đọc `manifest.json` của mọi biến thể có trong nội dung từ gốc media công khai (không gửi token
Access) và ghi vào `variants.json`; thiếu một manifest thì lần dựng lỗi và nêu key. Hai media cùng một ảnh (cùng byte) chung key, nên chung bộ file mang id của media được xử lý; lần dựng lấy tên file theo `mediaId` của manifest.

```gherkin
Given bài published có một media vừa upload, biến thể còn pending
When lần dựng chạy trước khi biến thể đủ
Then bản chụp dùng phiên bản published trước của bài, bài khác vẫn lên bình thường

Given một video MP4 quay dọc 1080 x 1920 vừa upload kèm poster cùng tỷ lệ
When job biến thể chạy xong
Then bucket public có master.m3u8 và các bậc 240, 480, 960 tính theo bề rộng hiển thị 1080
And không file nào còn thẻ vị trí của bản gốc
```

### R6. Đường dựng trong CI

`ci.yml` có input `content`: lần dựng nội dung không chạy bộ test code, dùng nhóm concurrency riêng `ci-content`, mang
tên run `CMS content build`, chỉ deploy lên staging, và dựng trên commit của bản đang chạy trên staging (đọc
`build-info.json` bằng service token vì staging nằm sau Access; commit phải là 40 ký tự hex và nằm trên `main`), không lấy `main` mới nhất; staging chưa có `build-info.json` thì job lỗi và không deploy. Biến repo
`CMS_SNAPSHOT_URL` có giá trị thì mọi lần dựng staging lấy bản chụp; lấy không được thì lần dựng lỗi. Đích `production` của `Deploy demo` chỉ lấy bản chụp khi có `snapshot_id` ([CMS R6](cms.md#r6-xuất-bản-và-rollback)); không có thì dựng từ repo. Trước deploy chạy
`pnpm qa:content`, build, `pnpm qa:static`. Bản staging đang chạy có cùng `commit`, `snapshotId` và mốc so sánh còn khớp site chính ([HUD staging R4](cms-staging-hud.md#r4-dữ-liệu-ghi-lúc-dựng-staging)) thì bỏ qua deploy. Sau mỗi
lần deploy staging, job ghi dấu `deploys/<khóa>.json` (version id, commit, `snapshotId`, thời điểm) vào bucket public; admin đọc
10 dấu gần nhất để hiện trạng thái và cho rollback. Job `content-deploy` của `ci.yml` (không `needs`; runner PC khi `CI_RUNNER` có giá trị và owner chạy trên `main`, không thì runner GitHub) gọi `deploy-demo.yml`; `scripts/ci/staging-commit.sh` đọc `build-info.json` ([CI trên PC](../../../scripts/tooling/pc-ci/README.md)). Workflow rollback đích staging hủy lần deploy đang chạy để chạy ngay. Token deploy
của CI nằm trong environment GitHub `cloudflare-deploy` chỉ nhánh `main` dùng được, không có quyền D1; migration áp
bằng tay ở gate. Cron của admin Worker gọi dispatch dựng mỗi phút khi có lần lưu cần dựng; lần dispatch lỗi thì Cron gọi lại mỗi 5 phút.

Phát hành từ CMS: `release.yml` nhận input `commit`, `snapshot_id` (cả hai hoặc không cái nào). Admin Worker đọc tên bước bị đỏ làm lý do dừng:

| Bước | Dừng khi |
| --- | --- |
| `inputs` | Input sai dạng, chỉ có một cái, hoặc `CMS_SNAPSHOT_URL` rỗng. Không input mà biến đó có giá trị cũng dừng: từ lúc CMS bật, dựng từ repo sẽ đè nội dung cũ lên site chính |
| `staging-changed` | `snapshot_id` khác bản staging đang chạy, hoặc `commit` không phải commit của staging hay của site chính đang chạy |
| `ci-red` | `commit` chưa có lượt `static-release` nào xanh. Lượt đêm trên cùng commit hay đỏ nên không tính; không input thì lượt mới nhất phải xanh |
| `snapshot-changed` | Bản chụp vừa lấy có `snapshotId` khác `snapshot_id` (có người vừa lưu); kiểm trước khi dựng |

Lượt có input không chờ owner duyệt trên GitHub; lượt không input thì chờ, trừ khi `CMS_SNAPSHOT_URL` có giá trị: lúc đó nó đi thẳng tới chỗ dừng của bước `inputs`, không giữ hàng đợi của các lần phát hành từ CMS ([phát hành tĩnh R11](../shared/static-release.md#r11-phát-hành-demo-cloudflare)).

Qua hết thì `deploy-demo.yml` dựng đúng `commit` (phải nằm trên `main`) với bản chụp đó, chạy cùng bước kiểm như staging, deploy đích `production`. `commit` có thể cũ hơn file workflow nhiều tuần, nên mọi bước của `deploy-demo.yml` phải chạy được trên commit mà site chính đang chạy. Sau `check-main` xanh, kể cả khi lần phát hành đỏ, job `refresh-staging` gọi `ci.yml` với `content`: HUD lấy mốc mới, và staging có nội dung mới sau một lần dừng ở `snapshot-changed`.

Mỗi lúc chỉ một lần `Release site` chạy (`concurrency` ở cấp workflow), lần sau chờ rồi mới kiểm, nên bước kiểm luôn đọc bản đang chạy thật. Lần phát hành đã đỏ thì mở một lần mới, không chạy lại run cũ: job deploy đích `production` dừng khi `GITHUB_RUN_ATTEMPT` khác 1, vì chạy lại riêng job đó sẽ bỏ qua các bước kiểm.

Mọi lần deploy site chính, kể cả không input, ghi dấu `releases/<khóa>.json` cùng dạng dấu deployment.

`build-info.json` có trường `contract`: mã băm của luật nội dung (`scripts/site/content-rules-hash.mjs`), gồm `contract.ts` và `projection.ts` sau khi gom mọi file chúng dùng, thêm chữ nguyên văn của `contract.ts`, `media-ref.ts`, `home-news.mjs`, `collect-snapshot.ts`, `fetch-snapshot.mjs`. Hai bản cùng mã thì nội dung làm cho bản này dựng được bằng code của bản kia. Khác mã thì không: code cũ có thể bỏ qua một trường mới mà không báo lỗi.

Quay về bản trước: `rollback.yml` nhận `version_id` và `target` (`staging` là mặc định, hoặc `production`), chỉ nhận id trong 10 deployment gần nhất của Worker đó. Đích `staging` dùng hàng đợi `deploy-staging` và hủy lần deploy đang chạy. Đích `production` dùng hàng đợi `release-site` của `release.yml` và chờ lần phát hành đang chạy, không hủy nó; chạy lại run cũ thì dừng như lần phát hành; xong thì job `refresh-staging` dựng lại staging để HUD lấy mốc mới (tự đăng đang tạm dừng thì lần dựng đó đỏ ở 423 và HUD giữ mốc cũ, site chính không bị gì).

```gherkin
Given staging đang chạy commit X và main đã có commit Y chưa deploy xong
When một lần lưu nội dung gọi lần dựng
Then lần dựng đó dùng code của commit X với nội dung mới
```

### R7. Bảng lệnh admin

Đường dẫn `/api/admin/<lệnh>`; lệnh ghi `POST`, lệnh đọc `GET`. Mã lỗi chung theo [CMS R5](cms.md#r5-lệnh-admin-có-kiểu).

| Lệnh | Thân hoặc query | Thành công |
| --- | --- | --- |
| `create` | `{ type, id, data }` | 201, bản ghi `draft` version 1 |
| `save` | `{ type, id, version, data, draft? }` | 200 `{ version, status, missing, pending }` |
| `trash`, `restore` | `{ type, id }` | 200; `trash` trả `referencedBy`: `menu` có công trình hay bài News đó; công trình đang ở Dải công trình trang chủ thì 409 `in-strip` |
| `purge` | `{ type, id, confirm }` | 200; `confirm` phải bằng tên bản ghi. Id của media đã xóa hẳn không cấp lại cho file khác, nên phiên bản cũ của bài không trỏ nhầm ảnh |
| `upload-media` | Thân là byte file; query `slugBase`, `width`, `height`, `altVi`, `altEn` (SVG không cần `width`, `height`) | 201, media và biến thể `pending` (SVG: `ready`); file trùng từng byte với file có biến thể lỗi thì biến thể đó chạy lại, gắn với media vừa gửi |
| `update-media` | `{ id, version, altVi, altEn, tags }` | 200; alt mới ghi vào mọi bản ghi dùng media; 400 `alt-dup` kèm `usedBy` khi alt mới trùng alt của media khác trong cùng card |
| `account-add`, `account-update` | `{ email, role, status }`; `account-add` không nhận `status`, luôn là `active` | 201, 200; 409 `one-owner` khi lệnh tạo owner thứ hai (CMS có đúng một owner); `account-add` xóa cài đặt, nháp còn sót của email và đặt mốc đá phiên ([tài khoản CMS R7](cms-account.md#r7-thêm-và-xóa-tài-khoản)) |
| `account-delete` | `{ email }`; chỉ owner, chỉ dòng nhân viên | 200 `{ email, accessSynced }`; 409 `owner`, 404 email lạ, 502 `access` ([tài khoản CMS R7](cms-account.md#r7-thêm-và-xóa-tài-khoản)) |
| `account-signout` | `{ email }`; nhân viên chỉ cho chính mình | 200 `{ accessSynced }`; 403 `role`, 404 email lạ ([tài khoản CMS R2](cms-account.md#r2-đá-phiên)) |
| `claim` | `{}`; header `X-CMS-Client` bắt buộc | 200 `{ active }`; 400 `client` ([tài khoản CMS R3](cms-account.md#r3-một-nơi-sửa-một-lúc)) |
| `media-search` | `{ text }` (tối đa 300 ký tự) hoặc `{ images: [JPEG base64] }` (một ảnh, tối đa 300 KB, cạnh dài 768 px) | 200 `{ ids }`, tối đa 100 ảnh gần nhất cùng video dùng chúng làm bìa ([media R9](cms-editor-media.md#r9-tìm-media-theo-nghĩa)); 400, 413 body sai hoặc quá cỡ; 503 `search` khi model hoặc chỉ mục lỗi |
| `presence` | `{ watch? }`, `watch` là `[{ type, id }]`; header `X-CMS-Client` bắt buộc; bỏ qua trường lạ khác | 200 `{ active, editing, versions }` ([báo người đang sửa R1](cms-presence.md#r1-ai-đang-sửa-bản-ghi-nào)); 400 `client`, 400 `shape` |
| `prefs-set` | `{ theme?, workspace?, layouts? }`, khóa có mặt thì thay nguyên | 200; 400 kèm tên trường, 400 `empty` ([tài khoản CMS R4](cms-account.md#r4-cài-đặt-và-bố-cục)) |
| `viewport-profiles-set` | `{ profiles }`, cả danh sách; chỉ owner | 200 `{ profiles }`; 400 `profiles` (sai dạng), `name`, `side`, `open` (quá 4 mở sẵn), `none-open` ([profile màn hình](cms-viewports.md#r8-cỡ-màn-hình)) |
| `draft-put` | Thân là JSON nháp (tối đa 600.000 byte); query `type`, `id`, `rev`, `baseVersion`, `changes` | 200 `{ rev }`; 404 bản ghi không có hoặc trong thùng rác, 409 `stale` kèm `rev`, 409 `limit`, 413 ([tài khoản CMS R5](cms-account.md#r5-nháp-trên-server)) |
| `draft-delete` | `{ type, id, draft? }` | 200 cả khi không có nháp; có `draft` `{ rev, puts }` thì chỉ xóa đúng nháp đó, `save` cũng vậy |
| `rollback` | `{ versionId, target }`; `target` là `staging` (mặc định) hoặc `production`; `versionId` là một trong 10 dấu gần nhất của đích đó, trừ dấu mới nhất (staging) hoặc bản đang chạy (site chính) | 202; đích `staging` thì tự đăng tạm dừng. 400 `version`; đích `production` dùng khóa `live_job` nên 409 `release-running` khi một việc khác của site chính chưa xong, kể cả `Release site` chạy tay; 502 `dispatch` |
| `release` | `{ scope, commit, snapshotId }`; `scope` là `content` hoặc `all`, hai trường sau là bản staging mà người bấm đang xem | 202; 403 `role` khi nhân viên gửi `all`; 409, 502, 503 theo bảng dưới |
| `reorder` | `{ type, ids }`, `type` là `project`, `advertising-card`, `client-logo` hoặc `hero-slide` (kiểu khác 400 `type`): mọi id chưa vào thùng rác của kiểu, theo thứ tự mới; Card thêm `scope` (id sản phẩm chính), chỉ xếp card của sản phẩm đó | 200; 409 khi tập id khác hiện tại |
| `taxonomy` | `{ version, change }`; `version` là bản đang xem, 0 khi phân loại còn là của repo; `change` là `{ op: "rename", id, words }`, `{ op: "move", id, step: 1 hoặc -1 }`, `{ op: "add", cluster, words }` hoặc `{ op: "transfer", id, cluster }` | 200 `{ version, data }`; 400 `shape`; 404 `not-found`; 409 `version` khi người khác vừa sửa, `slug` kèm `locale`, `pool-min` kèm `missing` (loại khung mà cụm cũ sẽ thiếu) |
| `retry-variant` | `{ key }` của một biến thể `error` | 202, biến thể về `pending` |
| `resume-publish`, `rebuild` | `{}` | 200, 202 |
| `list`, `get`, `media-list`, `account-list`, `audit-log`, `build-status`, `draft-list` | query | 200; `draft-list` trả `[{ type, id, name, changes, updatedAt }]` nháp của người gọi; `account-list` kèm `revokePending` và `drafts` (số nháp của dòng); `list` kèm `sector` của công trình, `product` của card, `page` của ảnh hero, `mediaId`, `src`, `legacySrc` của ảnh hero và logo (ô ảnh ở Asset, [editor R4](cms-editor.md)); `get` kèm `draft` (`{ baseVersion, rev, body, updatedAt }` của người gọi hoặc `null`), `variants` (`key`, `status`, `error` của từng biến thể bản ghi đang dùng) và `media` (bản ghi media mà bản ghi đang đặt, khóa theo `id`, để editor kiểm và dựng preview bản nháp), riêng `type=media` thêm `usedBy` (`type`, `id`, `name`, `status` của từng bản ghi đang dùng media, `page` của ảnh hero, `sector` của công trình, `product` của card, và `places`: từng vị trí trong bản ghi kèm `name`, tên của nó ở Thuộc tính, rỗng khi cả bản ghi là một ảnh; ảnh bìa của video là một vị trí rỗng); `media-list` nhận `q`, `ids` (tối đa 100 id), `words` (trả id, alt, tag của mọi media, không kèm gì khác), `filter` (`image`, `video`, `used`, `unused`, `alt`, `error`), `in` (tối đa 40 mục cách nhau bằng dấu phẩy: `type`, `type/id`, hoặc `type@` kèm trang của ảnh hero, mảng của công trình, sản phẩm của card) và `cursor`, trả mỗi media kèm `variant`, `usedBy` như trên và `usedByCount` (tổng số vị trí); `build-status` trả `paused`, `dispatchError`, `lastSaveAt`, `stagingBehind`, `held`, `cronAt`, `cronStale`, `deployments` (10 dấu staging), `cmsLive`, `staging`, `live`, `releaseBlock`, `releases` (10 dấu phát hành), `liveJob` (xem dưới), `runs`, `rollbackRuns`, `tokenExpiresAt`, `backupAt`, và `accessDrift` (chỉ owner) |
| `whoami`, `context`, `release-changes` | không | 200: `{ email, role, stagingOrigin, accountKey, prefs, firstUse, profiles, active }` của người gọi (`stagingOrigin` từ biến `STAGING_ORIGIN_PUBLIC`, cho link "Mở trên staging"; bốn trường sau theo [tài khoản CMS](cms-account.md)); `{ news, projects, shared, uses, pool, taxonomy }` cho preview và panel Chỗ cần sửa: `data` của mọi News và công trình `published`; `shared` là `data` của trang chuẩn, menu, liên hệ, logo khách hàng, ảnh hero, dải công trình `published`; `uses` là `[media, kiểu, id]` của các bản ghi `published`, `pool` là khung và media của mọi card `published`, `taxonomy` là `{ version, data }` hoặc `null` khi phân loại còn là của repo; `release-changes` trả `{ since, until, truncated, items, codeChanged }` (xem dưới) |
| `media-file` | `?id=&small` | Byte bản gốc cho người đã đăng nhập, dùng cho xem trước; kèm `nosniff` và CSP `sandbox`. Có `small` thì là bản rộng 480px của ảnh, trình duyệt giữ một năm; chưa có bản đó thì là bản gốc, không giữ |
| `snapshot`, `media-original` | chỉ service token | R2; byte bản gốc kèm `X-Hash` |

`save` phân loại lỗi bằng hai hàm dùng chung của `src/cms/contract.ts`: `shapeErrors` (sai dạng, trả 400) và
`fullErrors` (thiếu trường bắt buộc: bản ghi giữ `draft`, đã `published` hoặc là kiểu đơn thì 400; riêng `contact` có kênh để trống thì vẫn lưu và vẫn `published`, nút trỏ kênh đó mờ). Dòng nhật ký của
lệnh thành công nằm trong cùng `batch` với câu ghi dữ liệu; lệnh bị từ chối do `Origin`, `Content-Type`, rate limit,
vai trò hoặc lỗi 4xx cũng có một dòng; ngoại lệ: lệnh có cờ `quiet` (`media-search`, `prefs-set`, `presence`, `draft-put`, `draft-delete`) không có dòng khi thành công hay bị 429, còn 409 `stale` và 401 `signed-out` không bao giờ có dòng. Mọi lệnh trả 401 `signed-out` khi JWT cấp trước mốc đá phiên, và lệnh POST trả 409 `moved` khi nơi khác của cùng tài khoản đang giữ ([tài khoản CMS](cms-account.md)). `media-search` tính vào hạn mức riêng 60 lần mỗi phút (`asks`), không vào hạn mức ghi. `upload-media` có thêm hạn mức 20 lần mỗi 60 giây. Lệnh xóa giữ luật cả bộ:
`home-projects` luôn lưu đúng 5 công trình nên công trình trong dải không vào thùng rác được (409 `in-strip`), logo khách hàng còn từ 6 logo `published` (409 `logos-min`), khối News trang chủ còn từ 3 bài (409 `home-news-min`), mỗi trang còn ít nhất một slide hero `published`. `restore` trả `{ status }`; bản đã đăng không còn qua `fullErrors` thì về `draft`, kèm các lỗi trong `missing`. Khóa tài khoản ghi D1 trước rồi
mới gỡ khỏi chính sách Access. `list` nhận `status=trashed` và trả `variantError`, `slugVi` khi có, `published` (ngày đăng của News) và `product` (sản phẩm chính của Card) cho panel Nội dung của editor, và với bản ghi trong thùng rác thì `trashedBy`, `trashedAt` (`trash` ghi `updated_by`,
`trashed_at`, nên không cần đọc nhật ký); `audit-log` lọc theo `email`, `command`, mỗi dòng kèm `name`, `status` hiện nay của bản ghi (và `page` của ảnh hero), `null` khi đã xóa hẳn. `reorder` ghi mọi `position` bằng một câu
`UPDATE` (nguyên tử, không giới hạn số câu của D1; câu đó kiểm lại tập id nên tập đổi giữa lúc đọc và ghi thì 409, không ghi
gì), không tăng `version`; khi tập có bản ghi `published` thì đặt `build_wanted` và ghi `settings.last_save_at` để
`build-status` tính `lastSaveAt`, và `contentBuild` (`pending`, `failed`, `idle`) kèm `buildRun` của lần dựng nội dung gần nhất; Card giữ đúng các `position` mà card của sản phẩm đó đang chiếm. `build-status` giữ phần đọc GitHub 30 giây trong Cache API. `trash` một Card làm cụm thiếu loại khung thì 409
`pool-min` kèm `missing` (các cụm mất loại khung); `purge` media mà site chính còn dùng thì 409 `live-on-production`.

**Xóa hẳn media** (owner 2026-12-28) xóa luôn file public của nó, tức các thư mục `v/<key>/` mà không media nào khác có cùng byte đang dùng. Site chính tự khai nó dùng những key nào trong `mediaKeys` của `build-info.json`; trúng một key thì 409 `live-on-production`. Không đọc được site chính, hoặc bản dựng từ CMS không có `mediaKeys`, thì 503 `live-unreadable`; đang phát hành hoặc rollback site chính thì 409 `release-running`. Media không có file public riêng (SVG đã gửi có một thư mục) thì không cần hỏi site chính. Một bài vừa lưu có dùng ảnh trong lúc đang hỏi site chính thì 409 `changed`. Staging không được hỏi: sau rollback nó có thể thiếu ảnh tới lần dựng sau (agent đề xuất). Dòng `variants` ở lại với `status` `error`, `error` `purge`; sau ít nhất hai giờ, Cron 18:15 UTC xóa lại thư mục (job biến thể chạy muộn có thể vừa ghi vào) rồi đổi thành `purged`. Gửi lại đúng file đó thì biến thể được làm lại. Cron dọn thùng rác theo cùng luật: media mà site chính còn dùng thì để lại ngày sau.

**Phát hành.** Worker đọc `/build-info.json` của staging và site chính qua hai service binding `SITE_STAGING`, `SITE_LIVE` (không qua
tên miền nên không gặp Cloudflare Access; `pnpm cms:dev` không có hai binding này, đọc ra `null`). Bản đích: `all` lấy `commit` của
staging, `content` lấy `commit` của site chính đang chạy, cả hai lấy `snapshotId` của staging. `release` dừng ở mã đầu tiên:

| Thứ tự | Mã | Điều kiện |
| --- | --- | --- |
| 1 | 409 `cms-not-live` | `cms_live` khác `1` |
| 2 | 409 `paused` | `publish_paused` là `1` |
| 3 | 503 `staging-unreadable` | Không đọc được staging, hoặc bản đó thiếu `commit`, `snapshotId` |
| 4 | 409 `staging-changed` | `snapshotId` khác bản staging đang chạy; với `all` thì cả `commit` |
| 5 | 409 `staging-behind` | `build_wanted` khác `build_sent`, hoặc run `build_run` chưa xong |
| 6 | 409 `staging-failed` | Run `build_run` kết thúc `failure`, `timed_out`, `startup_failure` và `snapshotAt` của staging không mới hơn lúc run đó được tạo |
| 7 | 503 `live-unreadable` | Chỉ `content`: không đọc được site chính. `all` bỏ qua cả dòng 8, vì phát hành lại cùng một bản không gây hại |
| 8 | 409 `already-released` | Site chính đang chạy đúng bản đích |
| 9 | 409 `needs-code` | Chỉ `content`: `contract` của hai bản khác nhau, hoặc site chính thiếu `contract`, `commit` hay `snapshotId` |
| 10 | 409 `release-running` | Run của `live_job` chưa kết thúc; không có `runId` hoặc không đọc được GitHub thì coi là đang chạy trong 30 phút |

Qua hết thì `live_job` được ghi bằng một câu có điều kiện "giá trị còn đúng như lúc đọc", cùng batch với dòng nhật ký, nên hai lần
bấm cùng lúc chỉ một lần qua. GitHub trả lỗi thì xóa khóa và trả 502 `dispatch`, không tự gọi lại (trừ 429). GitHub không trả lời trong 5 giây hoặc trả 502, 504 thì có thể run đã được tạo: khóa giữ nguyên, trả 202, và dòng 10 coi là đang chạy trong 30 phút. Không đọc được run dựng thì không chặn:
workflow kiểm lại trước khi deploy (R6). `releaseBlock` là `{ content, all }`, mỗi trường là mã đầu tiên đang chặn (trừ
`staging-changed`) hoặc `null`, tính bằng cùng hàm với `release`.

`rollback` đích `production` không cần `cms_live` và vẫn chạy khi không đọc được site chính, vì đó là lúc cần nó nhất.

`liveJob` là `null` hoặc `{ kind, scope, phase, reason, by, at, url }`. `phase` là `running`, `done` (run xanh, hoặc site chính đang
chạy đúng bản đã gửi dù một bước sau deploy lỗi) hoặc `failed`. `reason` của `failed`: tên bước dừng ở R6 (`staging-changed`, `ci-red`,
`snapshot-changed`), `cancelled` khi run bị hủy, `unknown` khi hết 30 phút mà không đọc được run, còn lại là `build`.

`stagingBehind` là `true` khi gọi dựng bị lỗi, khi `staging-failed`, hoặc khi run dựng đã tạo quá 10 phút mà chưa xong. Không so giờ
lưu với dấu deployment: một lần lưu không đổi nội dung thì lần dựng bị bỏ qua và không có dấu mới.

`release-changes`: `since`, `until` là `snapshotAt` của site chính và staging; `items` lấy từ `changesSince`
([HUD staging R4](cms-staging-hud.md#r4-dữ-liệu-ghi-lúc-dựng-staging)); `codeChanged` là `true` khi hai bản khác `commit`. Site chính chưa
từng dựng từ CMS thì `since` là `null`, `items` rỗng. Không đọc được bản nào thì 503 với mã của bản đó.

## Giao diện và dữ liệu

| Loại | Tên | Vai trò |
| --- | --- | --- |
| Hàm | module thuần của `src/cms/` ([README](../../../src/cms/README.md)) | Worker, build và editor gọi chung |
| Data | `redirects.json`, `page-copy.json` trong thư mục nội dung của bản chụp | File chiếu chỉ sinh khi dựng, không commit vào repo |
| Code | `src/cms/layouts.ts`, `src/cms/legacy-layouts.ts` | Bảng layout khóa; chuỗi khối đóng băng của trang có trước CMS |
| Biến môi trường | `TT_CONTENT_DIR` | Thư mục nội dung build đọc, mặc định `src/site/content` |
| Biến và secret CI | `CMS_SNAPSHOT_URL`, `CMS_MEDIA_ORIGIN`, `SITE_ORIGIN`, `CMS_ADMIN_ORIGIN`, `R2_PUBLIC_BUCKET`; service token, token R2 chỉ ghi bucket public | R6 |
| File sinh | `build-info.json` ở gốc site | `commit`, `snapshotId`, `snapshotAt`, `contract` (R6), `mediaKeys` (key các thư mục media public bản đó dùng, R7) của bản đang chạy; bản staging thêm `diffBaseline` ([HUD staging R4](cms-staging-hud.md#r4-dữ-liệu-ghi-lúc-dựng-staging)) |

## UI

Không có UI public. Trang vận hành tạm `/admin/status.html` (trạng thái dựng, lưu thử, dựng lại, rollback, tài khoản)
cho owner tới khi [editor](cms-editor.md) có panel Tình trạng site, Nhật ký và Tài khoản; lúc đó trang tạm bị xóa.
Trang tạm có style riêng, không theo [hệ giao diện CMS](cms-ui-system.md#r1-token-màu-của-hai-theme).

## Kiểm tra

| R | Test hoặc command |
| --- | --- |
| R1 | `node --test tests/worker/schema.test.mjs` (đủ bảng của mọi migration); seed: `node --test tests/cms/seed.test.mjs`; `tests/worker/records.test.mjs` (lệnh ghi) |
| R2, R3 | `node --test tests/cms/projection.test.mjs` (khứ hồi, `snapshotId`), `tests/worker/snapshot.test.mjs`; redirect: `tests/worker/records.test.mjs` (lịch sử slug) |
| R4 | `node --test tests/tooling/wrangler-config.test.mjs` |
| R5 | `node --test tests/cms/build-variants.test.mjs tests/worker/variants.test.mjs tests/worker/media.test.mjs tests/cms/video-ref.test.mjs` |
| R6 | `tests/tooling/fetch-snapshot.test.mjs` (bản chụp chia trang, 423, 500, bỏ qua bản trùng), `tests/tooling/deploy-marker.test.mjs` (khóa dấu deployment, dấu phát hành), `tests/tooling/wrangler-config.test.mjs` (khi nào lấy bản chụp, ghi dấu), `tests/tooling/release-workflow.test.mjs` (từng bước dừng của lần phát hành), `tests/tooling/content-rules-hash.test.mjs` (`contract`); còn một lần đo thật trên CI |
| R7 | `pnpm qa:worker` (`node --test tests/worker/*.test.mjs`; phát hành: `tests/worker/release.test.mjs`); lệnh của [tài khoản CMS](cms-account.md) theo bảng Kiểm tra của spec đó |

## Gate còn mở

Code CMS đang chạy (`src/cms/`, `src/worker/`, `src/db/`). Staging dựng từ bản chụp D1 từ 2026-12-27 (biến
`CMS_SNAPSHOT_URL`, `deploy-demo.yml`); site thật giữ bản dựng từ repo tới lần phát hành đầu tiên từ CMS. Việc còn mở theo [CMS](cms.md#gate-còn-mở). Việc còn mở: editor ([spec editor](cms-editor.md)); đặt `cms_live` sau khi owner xem staging (#1915).
Video upload có thang chất lượng trên R2 từ phần 1 (owner 2026-11-22); khối của bài và Card dùng được video đó, card công trình chưa.
