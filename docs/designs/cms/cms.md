---
title: CMS xuất bản ra trang tĩnh
status: live
source:
  - src/worker/**
  - src/db/migrations/**
  - src/admin/**
  - scripts/cms/**
  - wrangler.toml
tests:
  - tests/worker/auth.test.mjs
  - tests/worker/snapshot.test.mjs
  - tests/worker/bundle.test.mjs
  - tests/worker/cleanup.test.mjs
updated: 2026-12-28
---

# CMS xuất bản ra trang tĩnh

## Mục đích

Owner và nhân viên tự đăng, sửa mọi nội dung VI/EN của site (Card, công trình, News, chữ và ảnh trang
chuẩn) qua trang admin; khách chỉ nhận file tĩnh, CMS ghi nội dung rồi dựng lại site. Spec này là phần nền tảng: ranh
giới, quyền, trạng thái, lệnh admin, xuất bản, xem trước; kiểu nội dung, media, layout, menu, soạn chữ ở
[nội dung CMS](cms-content.md); số phiên bản của CMS và site ở [số phiên bản](../shared/versioning.md).

## Bối cảnh và phương án

Quyết định cũ "phát hành chính thức trên `truongthinhads.vn` cần xong CMS" (owner 2026-10-18) đã qua: site đã phát hành, CMS đang chạy và còn phát triển. Hiện CMS chạy hoàn toàn bằng code cố định: chưa lệnh admin, Cron hay workflow nào của CMS gọi AI hay AI agent, cùng dữ liệu vào thì cùng kết quả. Owner 2026-12-05 cho phép CMS gọi AI về sau; tính năng đó chờ design riêng (#1338) (thay câu CMS không gọi AI owner 2026-11-22). Chỗ duy nhất trên đường dựng có gọi model là `pnpm search:index` tính vector tìm kiếm ([nội dung CMS R9](cms-content.md#r9-tìm-kiếm-ngữ-nghĩa)); lỗi ở đó không chặn deploy.
Kiến trúc xuất bản tĩnh owner duyệt 2026-11-15.
Quyết định owner trước đây vẫn giữ:

- Media gốc (owner 2026-10-03): giữ gốc ở storage private, public chỉ dùng biến thể cùng chuẩn site tĩnh
  ([tải ảnh R1](../site/media-delivery.md#r1-biến-thể-ảnh-nội-dung)); media cần alt ([nội dung CMS R3](cms-content.md#r3-media)).
- SEO media ([media-seo](../site/media-seo.md), owner 2026-10-18): nhân viên chỉ nhập tên, mô tả card và alt VI/EN từng media;
  hệ thống tự sinh trang card, canonical, og:image, JSON-LD, image sitemap và tên file upload theo tên sản phẩm.
  Dấu đậm, nghiêng, gạch chân, danh sách trong tên và mô tả chỉ hiện trên trang; các phần sinh ra này nhận chữ thường.

| Chọn | Thay cho | Lý do |
| --- | --- | --- |
| Dựng tĩnh từ bản chụp | SSR từ D1 | CMS hỏng thì site vẫn chạy; route trang không cần Worker |
| D1 giữ nội dung | Commit file chiếu vào repo | Lưu là lên web, không qua Git và PR; bot commit thẳng `main` bỏ qua CI review, đụng PR đang sửa cùng file |
| GitHub Actions dựng, sinh biến thể | Cloudflare Queues, Workflows, Images | Build và bộ kiểm phát hành đã chạy ở Actions; sharp không chạy trong Worker |
| Access đăng nhập bằng Google, mã PIN gửi qua email dự phòng | Tự làm đăng nhập | Không giữ mật khẩu; Access chặn trước Worker |
| 404 tĩnh cho bài trong thùng rác | 410 | Route trang không cần Worker |

Ngoài phạm vi bản đầu: khôi phục phiên bản cũ, hẹn giờ đăng (owner 2026-11-15; owner 2026-12-06: thêm vào kế hoạch, chờ design riêng, #1338), tìm kiếm bản ghi `draft` trong CMS, hỗ trợ nhập bằng AI (owner 2026-12-05: sẽ làm, chờ design riêng, #1338), sửa bảng đồng nghĩa
trong CMS, page builder đa dụng. Rủi ro chính và chỗ xử lý: GitHub hay token hỏng (R6), Access lệch D1 (R2), mất nội
dung (R3, sao lưu R6), bản chụp lỗi chặn deploy (R6), test CI không liên quan
chậm hay chập chờn làm chậm lần lưu (R6).

## Hành vi

### R1. Ranh giới public và admin

Route trang public (trang tiếng Việt ở gốc `/`, `/en/*`, ảnh, sitemap; `/vi/*` cũ trả 301) là Workers static assets, không chạy Worker, không đọc D1. Worker
public duy nhất là tìm kiếm ở `/api/*` ([tìm kiếm Advertising](../site/advertising-search.md)); nó không đọc D1 của CMS.
Admin là một Worker riêng ở `cms.truongthinhads.vn`, sau một
ứng dụng Access team `truongthinh` đăng nhập bằng Google, mã PIN gửi qua email dự phòng. Media public ở `media.truongthinhads.vn` (R2 custom domain). CMS
hỏng, D1 hết hạn mức hay admin tắt thì site vẫn chạy bản dựng cuối.

```gherkin
Given admin Worker đang tắt
When khách mở / và một trang công trình
Then trang trả 200 từ static assets, không request nào tới D1
```

### R2. Tài khoản và vai trò

Hai vai trò, không có vai trò admin riêng: admin là owner (owner 2026-11-22). Lưu trong D1 (bảng tài khoản theo email, chữ thường). Email owner đầu tiên nằm ở secret
`CMS_BOOTSTRAP_OWNER`, không ghi trong repo; lần chạy đầu tạo tài khoản owner từ secret nếu bảng trống; email này được thêm vào chính sách Access một lần lúc dựng
admin.

| Việc | Owner | Nhân viên |
| --- | --- | --- |
| Tạo, sửa, lưu (lưu là lên web) | Có | Có |
| Upload media, sửa alt, tag | Có | Có |
| Xóa vào thùng rác | Có | Có |
| Khôi phục từ thùng rác | Có | Có |
| Xóa hẳn: dọn thùng rác, hoặc xóa thẳng không qua thùng rác | Có | Không |
| Trang tài khoản: thêm, xóa nhân viên, khóa, đá phiên người khác ([tài khoản CMS R2, R7](cms-account.md#r7-thêm-và-xóa-tài-khoản)) | Có | Không |
| Phát hành nội dung của staging lên site chính, trên code đang chạy (owner 2026-12-26) | Có | Có |
| Phát hành cả nội dung và code của staging (owner 2026-12-26) | Có | Không |
| Quay staging hoặc site chính về bản trước | Có | Không |
| Xem nhật ký thao tác | Có | Chỉ thao tác của mình |

Worker cho qua khi JWT Access hợp lệ và email có tài khoản đang mở trong D1; thiếu một trong hai thì 403. JWT cấp trước mốc đá phiên của tài khoản thì 401 `signed-out` ([tài khoản CMS R2](cms-account.md#r2-đá-phiên)). Riêng
`GET /api/admin/snapshot` và `GET /api/admin/media-original` nằm sau chính sách Service Auth riêng: chỉ nhận service
token của workflow, chỉ đọc, không qua bảng tài khoản. CMS có đúng một
owner (owner 2026-11-29): không lệnh nào tạo owner mới (409 `one-owner`), lệnh khóa hay hạ vai trò owner cuối cùng trả 409. Danh sách email của chính sách Access phải khớp bảng
tài khoản, vì Access tính seat ở lần đăng nhập đầu và chặn người mới khi hết seat (suy luận theo tài liệu Access). Trang tài khoản tự thêm, gỡ email
trong chính sách Access qua API Cloudflare (owner 2026-11-15): token chỉ có quyền Access, nằm ở secret, Worker chỉ sửa
đúng chính sách của app admin (id trong secret). Thêm hoặc mở lại: gọi API Access trước, thành công mới ghi D1; API lỗi
thì trả 502, không đổi gì. Khóa: ghi D1 trước để Worker từ chối ngay, rồi gỡ khỏi Access; API lỗi thì báo lệch. Nhật ký ghi cả lần lỗi. Cron Trigger hằng ngày của admin Worker so chính sách Access với bảng
tài khoản, lệch thì admin báo owner, không tự sửa.

```gherkin
Given nhân viên đã đăng nhập
When gọi lệnh thêm tài khoản
Then trả 403, không dòng nào đổi, nhật ký ghi lần bị từ chối
```

### R3. Trạng thái và thùng rác

| Trạng thái | Trên site | Ai đặt |
| --- | --- | --- |
| `draft` | Không | Tạo mới chưa đủ trường bắt buộc |
| `published` | Có, từ lần dựng sau | Lưu khi đủ trường bắt buộc (owner 2026-11-15: lưu là lên web, không bước duyệt) |
| `trashed` | Không | Lệnh xóa của owner hoặc nhân viên; owner chọn xóa thẳng thì bản ghi mất luôn (owner 2026-11-15) |

Chỉ lệnh `save` tạo phiên bản; nháp tự lưu theo [tài khoản CMS R5](cms-account.md#r5-nháp-trên-server). Thùng rác giữ bản ghi và mọi phiên bản 30 ngày, khôi phục về đúng trạng thái trước khi xóa, trừ khi bản đã đăng không còn qua được luật lúc lưu (ảnh của nó đã sang bài khác, News trang chủ đã đủ 9 bài): nó về `draft` và chưa lên web; quá 30 ngày hoặc owner xóa
hẳn thì mất. Xóa hẳn cần gõ lại tên bản ghi để xác nhận; nhật ký giữ phiên bản cuối 1 năm; bản gốc media
của bản ghi chờ hết 30 ngày orphan ([nội dung CMS R3](cms-content.md#r3-media)) rồi mới dọn, còn file public của nó bị xóa ngay ([dữ liệu CMS R7](cms-data.md#r7-bảng-lệnh-admin)). Id của media đã xóa hẳn không cấp lại. URL của bài trong thùng rác rơi về trang 404 tĩnh: xem bảng phương án. Cron Trigger
hằng ngày của admin Worker dọn thùng rác quá 30 ngày, orphan, nhật ký quá 1 năm và chạy export D1 (R6). Xóa nội dung đang được nội dung khác trỏ tới (menu, `home-projects`) thì lần dựng
bỏ tham chiếu đó và admin báo chỗ bị ảnh hưởng. Công trình đang ở Dải công trình trang chủ thì phải đổi sang công trình khác trước, vì dải luôn có 5 (owner 2026-12-28).

```gherkin
Given nhân viên xóa một công trình đang có trong menu
When lần dựng xong
Then trang công trình không còn, menu không còn mục đó, owner hoặc nhân viên khôi phục được trong 30 ngày
```

### R4. Phiên bản, xung đột và nhật ký

Mỗi lần lưu tạo một phiên bản mới có số `version` tăng dần; lệnh lưu gửi kèm `version` đang sửa và
ghi bằng một câu `UPDATE` có điều kiện `version`. Lệch thì trả 409 kèm
bản đang có, admin cho chọn giữ bản nào, không ghi đè im lặng. Mỗi lệnh ghi (thành công hay bị từ chối) thêm một dòng nhật ký, trừ các lệnh nền `media-search`, `prefs-set`, `presence`, `draft-put`, `draft-delete` và 409 `stale` ([tài khoản CMS](cms-account.md)).
Dòng nhật ký gồm email, lệnh, kiểu, id, thời điểm, kết quả; giữ 1 năm. Dòng nhật ký của `purge` giữ thêm JSON phiên bản cuối để
đối chiếu, CMS không khôi phục từ đó.

Kiểu danh sách (`news`, `project`, `advertising-card`, `hero-slide`, `client-logo`, media) đi đủ vòng R3. Kiểu đơn (`menu`,
`contact`, `page-copy`, `home-projects`) chỉ có `get`, `save`: luôn `published`, không `create`, thùng rác hay `draft`.
Trường bắt buộc của mỗi kiểu là trường validator ở [nội dung CMS R1](cms-content.md#r1-kiểu-nội-dung-và-file-chiếu) đánh dấu bắt buộc (VI và EN, cover, alt VI và EN, số media tối
thiểu). `save` trả 400 khi dữ liệu sai dạng (kiểu, id, `layoutKey`, layout đang khóa, tỷ lệ khung); thiếu trường bắt buộc thì bản ghi giữ
`draft`, riêng bản ghi đã `published` thì trả 400.

```gherkin
Given owner và nhân viên cùng mở bài ở version 4
When owner lưu (version 5) rồi nhân viên lưu với version 4
Then nhân viên nhận 409 kèm bản version 5, bài vẫn là bản của owner
```

### R5. Lệnh admin có kiểu

API admin chỉ có các lệnh ghi dưới, lệnh hỏi `media-search` và các lệnh đọc `list`, `get`, `whoami`, `context`, `release-changes`, `draft-list`, `media-list`, `media-file`, `account-list`, `audit-log`, `build-status`, `snapshot`, `media-original` (thân, query, mã trả về ở [dữ liệu CMS R7](cms-data.md#r7-bảng-lệnh-admin)); mỗi lệnh validate bằng module dùng chung ở
[nội dung CMS R1](cms-content.md#r1-kiểu-nội-dung-và-file-chiếu), kiểm quyền theo R2, ghi nhật ký theo R4.

Media đang dùng ở đâu chỉ do server tính, từ bản đã lưu: `get`, `media-list` trả từng bản ghi kèm từng vị trí ([media R1](cms-editor-media.md#r1-thư-viện-media)), bộ lọc của `media-list` áp lên cả thư viện.

| Lệnh | Kết quả | Lỗi |
| --- | --- | --- |
| `create` | Bản ghi `draft` | 400 dữ liệu sai, 409 id hoặc slug trùng |
| `save` | Phiên bản mới; đủ trường (kể cả số media tối thiểu) thì `published` và xếp lần dựng, chưa đủ thì giữ `draft` | 400 khi bản ghi đã `published` mà bản lưu chưa đủ, 409 version lệch |
| `trash`, `restore` | Đổi trạng thái R3, áp cho cả bản ghi media | 404, 409 khi slug đã bị bài khác dùng lúc khôi phục |
| `purge` | Xóa hẳn từ thùng rác hoặc thẳng (chỉ owner) | 403, 404 |
| `upload-media`, `update-media` | Bản ghi media theo [nội dung CMS R3](cms-content.md#r3-media) | 415 sai loại, 400 cỡ sai, 413 quá cỡ |
| `account-add`, `account-update`, `account-delete` | Theo R2 (chỉ owner); xóa theo [tài khoản CMS R7](cms-account.md#r7-thêm-và-xóa-tài-khoản) | 403, 409 owner cuối, 409 `one-owner`, 409 `owner` |
| `rollback`, `resume-publish` | Quay site về deployment trước; mở lại tự đăng (chỉ owner) | 403 |
| `rebuild` | Dựng lại từ bản chụp hiện tại sau lần dựng lỗi | 409 khi đang tạm dừng tự đăng |
| `release` | Đưa nội dung của staging, hoặc cả nội dung và code (chỉ owner), lên site chính ([editor vận hành R2](cms-editor-ops.md#r2-phát-hành-lên-site-chính)) | 403, 409 kèm mã lý do, 502, 503 |
| `viewport-profiles-set` | Thay danh sách [profile màn hình](cms-viewports.md#r8-cỡ-màn-hình) (chỉ owner) | 400 kèm lý do, 403 |
| `account-signout`, `claim`, `presence`, `prefs-set`, `draft-put`, `draft-delete` | Đá phiên, một nơi sửa, cài đặt và nháp theo [tài khoản CMS](cms-account.md); `presence` còn [báo người khác đang sửa](cms-presence.md) | 400 `client`, 403 `role`, 409 `moved`, 409 `stale` |
| `reorder`, `retry-variant` | Xếp lại thứ tự công trình, card, logo hoặc ảnh hero; gọi lại job biến thể lỗi | 409 danh sách đã đổi; 404 |

Request ghi chỉ nhận `application/json` (upload gửi byte file làm thân, `Content-Type` là loại của file, 415 nếu khác); mọi request không phải GET
thiếu `Origin` hay `Origin` khác origin admin trả 403; GET không bao giờ đổi dữ liệu. Không dùng CSRF token riêng (suy
luận: Access chặn request không có JWT, `Origin` chặn form từ site khác, thân upload không phải kiểu form nên luôn preflight). Email chỉ lấy
từ JWT đã kiểm chữ ký, `aud`, `iss`, `exp`; không đọc header `Cf-Access-Authenticated-User-Email`. Lỗi D1 hay R2 trả 503 cho admin, không chạm site public.
Rate limit dùng binding `[[ratelimits]]` của Workers như Worker tìm kiếm (`wrangler.static.toml`), quá hạn mức trả 429.

```gherkin
Given admin đã xác thực
When POST lệnh save với Origin của site khác
Then trả 403, không phiên bản nào được tạo
When POST lệnh save đúng Origin nhưng Content-Type text/plain
Then trả 415, không phiên bản nào được tạo
```

### R6. Xuất bản và rollback

Lần lưu `published` không tự gọi GitHub: nó đánh dấu cần dựng trong cùng batch ghi, và Cron mỗi phút của admin Worker gọi `workflow_dispatch` của `ci.yml` trên `main` nhiều nhất một lần khi có dấu mới (`ci.yml` gọi `Deploy demo`, workflow này chỉ có `workflow_call`), nên nhiều lần lưu trong một phút thành một lần dựng và staging chậm thêm tối đa khoảng một phút (owner 2026-11-23: "Giữ Free, tối ưu lệnh lưu", "CMS không cần cập nhật ngay nội dung trên site"; để CPU lệnh lưu dưới hạn Workers Free). Cron chết (owner 2026-11-23: "nếu dùng cron thì phải có fallback, kiểm tra khi cron chết"): mỗi phút Cron ghi `cron_at`; quá 5 phút thì lần lưu `published` và lần mở trang trạng thái tự gọi dựng, trang trạng thái cảnh báo, và lượt CI đêm đỏ (job `cms-cron`) nên có card trong Issues.
Gọi lỗi thì thử lại 3 lần rồi gọi lại mỗi 5 phút, trong lúc đó admin báo chưa gọi được lần dựng, đang tự thử lại ([dữ liệu CMS R7](cms-data.md#r7-bảng-lệnh-admin)), kèm nút "Dựng lại". Không
có hàng đợi riêng: nhóm `concurrency` của `ci.yml` và `Deploy demo` giữ một run chạy và một run chờ, run chờ mới thay run
chờ cũ, và job deploy lấy bản chụp lúc bắt đầu, nên lưu dồn dập được gom (hành vi dự kiến).
Lần dựng nội dung dựng trên commit đang chạy trên site ([dữ liệu CMS R6](cms-data.md#r6-đường-dựng-trong-ci)).
Token GitHub fine-grained chỉ quyền Actions trên repo này, nằm ở secret; admin cảnh báo owner 14 ngày trước khi token hết
hạn. Job deploy lấy bản chụp qua `GET /api/admin/snapshot` bằng service token, chạy validator dùng chung và bộ kiểm phát
hành hiện có, rồi deploy. **Từ khi CMS bật hẳn (2026-12-27), site thật chỉ phát hành bằng nút "Phát hành" trong CMS; lượt `Release site` từ repo dừng ở bước `inputs`.** Trước đó: `Deploy demo` chỉ đưa lên bản thử staging; site thật chỉ cập nhật qua `Release site` khi owner nói
"ok phát hành" (owner 2026-11-22, [phát hành tĩnh](../shared/static-release.md)); lần lưu CMS vì vậy lên staging ngay, staging là bản thử cho mọi thao tác thêm, sửa, xóa trên CMS; người dùng thấy ổn thì dùng chức năng "Phát hành" trong CMS để đưa đúng bản staging đang hiện lên site thật, chạy bằng code cố định như mọi lệnh khác của CMS (owner 2026-11-22; phần 2 làm nút này, tới đó site thật dựng từ repo), theo hợp đồng ở [editor vận hành R2](cms-editor-ops.md#r2-phát-hành-lên-site-chính). CMS chỉ có một bộ dữ liệu, staging không có D1 hay R2 riêng. Mục tiêu: lên staging trong 10 phút sau lần lưu cuối, cộng thời
gian job biến thể nếu có media mới (suy luận theo thời gian `Deploy demo` hiện tại).

Khi bật dựng từ bản chụp (biến `CMS_SNAPSHOT_URL` có giá trị; đặt ngày 2026-12-27 (#1915): staging dựng từ CMS, site thật giữ bản dựng từ repo tới lần phát hành đầu tiên từ CMS), mọi lần dựng kể cả merge code vào `main` đều lấy bản chụp mới nhất; file chiếu trong repo là seed và
fixture (workflow `cms-pull.yml` kéo bản chụp về dạng file chiếu), nên merge code không ghi đè nội dung CMS. Endpoint bản
chụp không trả lời thì lần dựng lỗi, không dùng file trong repo. Lỗi bước nào thì không deploy, site giữ bản cũ, admin báo
lần dựng hỏng kèm link sang run (lý do đọc ở đó) và nút "Dựng lại"; lần lưu kế tiếp cũng dựng lại. Admin đọc trạng thái run qua API GitHub bằng cùng token: chờ,
đang dựng, đã lên, lỗi.

Owner quay staging hoặc site chính về deployment trước bằng lệnh `rollback` (nút trong admin vì owner không chạy lệnh shell; lệnh
`pnpm demo:wrangler rollback` ở [phát hành tĩnh](../shared/static-release.md) là đường dự phòng): admin Worker gọi workflow `rollback.yml`
(input `version_id`, `target`), workflow chỉ nhận id một trong 10 deployment gần nhất và dùng token deploy Cloudflare sẵn có của `Deploy
demo`; admin Worker không giữ token deploy. D1 không đổi theo, nên rollback staging đặt cờ tạm dừng trong D1 (rollback site chính thì không, vì site chính chỉ đổi khi có người bấm); trong lúc dừng,
`snapshot` trả 423 nên mọi lần dựng, kể cả merge code, dừng ở bước lấy bản chụp. Owner sửa hoặc đưa bản ghi lỗi vào
thùng rác rồi bấm "Tiếp tục đưa lên staging"; bản sửa code khẩn cũng chờ tới lúc đó. Bản đầu không dọn biến thể public tự động: biến thể chỉ bị xóa khi
`purge` bản gốc của nó, nên deployment cũ vẫn có đủ ảnh khi rollback, trừ media đã `purge`.

```gherkin
Given một biến thể đã mất khỏi bucket public
When bộ kiểm phát hành chạy
Then không deploy, site giữ bản trước, log của run nêu biến thể thiếu
```

Sao lưu: D1 Time Travel 7 ngày (suy luận); Cron Trigger hằng ngày export D1 ra R2 private qua REST
API D1 (token D1 trong secret; suy luận); mỗi tuần một tác vụ hẹn giờ trên PC owner chép export và
bản gốc media về PC rồi NAS (plan viết, không báo về admin). Admin xem tuổi file export mới nhất trong R2, quá 2 ngày thì
cảnh báo owner. Diễn tập khôi phục: [runbook lưu trữ CMS](../../../scripts/cms/README.md#diễn-tập-khôi-phục).

### R7. Xem trước gần 1:1 với site

Khung xem trước cập nhật trong lúc người soạn gõ hay đổi media và giống trang thật (owner 2026-11-15), trừ hai chỗ: media
chưa có biến thể dùng bản tạm trên R2 private qua admin, khung ghi "bản xem trước"; lưới card xếp như PC và tablet, lưới
đầu dựng sẵn của phone chỉ có ở lần dựng thật. Không có renderer thứ hai: trang khối (News, công trình) gọi đúng hàm
render mà build dùng (`renderBlocks`, `renderBlockPage`) trong trình duyệt; trang chuẩn, và menu, liên hệ, logo khách hàng, ảnh hero, dải công trình trên trang đó, gọi
`fillPageSource` và `renderStandardPage` (`scripts/site/page-source.mjs`) mà build gọi; trang card gọi `renderCardPage`
(`scripts/site/advertising-card-page.mjs`) (bảng nguồn: [editor R3](cms-editor.md#r3-xem-trước)). Các hàm này
là module thuần (không `node:fs`, `node:path`) chạy được ở Node lẫn trình duyệt; phần kiểm file ảnh, đọc JSON ở lại
adapter của build. Preview chạy với cùng CSS, JS, motion của site trong một `iframe` có khung trang thật.
Ở chế độ sửa, HTML preview có thêm mốc `data-text`, `data-place` để trình soạn biết đang bấm vào chữ hay ảnh nào
([editor R5](cms-editor.md#r5-soạn-chữ), [R11](cms-editor.md#r11-nhảy-hai-chiều-và-một-cửa-vào)); HTML của site không có mốc này.

Nháp tự lưu ghi `localStorage` trước rồi lên server theo tài khoản ([tài khoản CMS R5](cms-account.md#r5-nháp-trên-server)); đổi máy vẫn có
phần đã lên server. Bản ghi `draft` hiện trong CMS là "Chưa đăng". Cách soạn (owner 2026-11-15): sửa ngay trên
preview, bấm chữ để sửa, bấm khung ảnh để kéo, phóng; layout khóa hiện hình thu nhỏ kèm số ảnh còn thiếu; xem
nhiều cỡ màn hình cùng lúc theo [canvas xem thử](cms-viewports.md) (owner 2026-12-14).

```gherkin
Given người soạn sửa tiêu đề một khối section-title
When gõ xong một ký tự
Then preview hiện HTML bằng đúng hàm renderBlocks mà build dùng, không gọi lần dựng
And test so HTML preview và HTML build của cùng dữ liệu trả kết quả giống nhau
```

## Giao diện và dữ liệu

| Loại | Tên | Vai trò |
| --- | --- | --- |
| Data | `src/site/content/*.json` | File chiếu ([nội dung CMS](cms-content.md)); build tĩnh đọc như hiện tại |
| Module | `src/cms/*.ts` | Hợp đồng và luật dùng chung cho Worker, bản dựng site và admin; không import `node:`, gói ngoài hay code Worker, admin |
| Module | `src/worker/**/*.ts` | Admin Worker: `index.ts` là lối vào, `router.ts` giữ bảng lệnh R5, mỗi file trong `commands/` là một lệnh; Wrangler gói thẳng từ TypeScript, Node chạy test không cần bước dựng |
| File sinh | `.admin-output/admin/app.js` | Code admin gom thành một file từ `src/admin/main.ts` ([editor R9](cms-editor.md#r9-dựng-admin-chạy-local-và-ci)) |
| File sinh | `.admin-output/admin/editor.css` | CSS admin gom từ `src/admin/editor.css` và các file `src/admin/ui/*.css` nó nạp; font hoặc file từ nguồn khác làm build dừng |
| Binding | `DB` (D1, `apac`), `MEDIA_ORIGINALS`, `MEDIA_PUBLIC` (Cloudflare R2), `ADMIN_WRITE_LIMIT`, `ADMIN_UPLOAD_LIMIT`, `ADMIN_SEARCH_LIMIT` (`[[ratelimits]]`), `AI` (Workers AI, chỉ `media-search`) | Chỉ ở admin Worker; khai và chốt hạn mức ở slice Storage |
| Secret | `CMS_BOOTSTRAP_OWNER`, `ACCESS_TEAM_DOMAIN`, `ACCESS_AUD`, token Access API, id chính sách Access, service token, token GitHub Actions, token D1 export; ở CI: token R2 chỉ ghi bucket public | R2, R6; không ghi trong repo |
| Header | `Cf-Access-Jwt-Assertion`, `Origin` | Đầu vào R2, R5 |
| Endpoint | `/api/admin/<lệnh>`; sau service token: `GET /api/admin/snapshot`, `GET /api/admin/media-original` | R5, R6; không có API public của CMS |
| Workflow | `ci.yml` (dispatch dựng), workflow biến thể, `rollback.yml` | R6, [nội dung CMS R3](cms-content.md#r3-media) |

## UI

Admin là [editor](cms-editor.md), theo [hệ giao diện CMS](cms-ui-system.md), không thuộc Design System, không đưa token admin vào route public
([Design System](../../../design-system/README.md#dont)). Trang public giữ UI của spec từng trang.

## Kiểm tra

| R | Test hoặc command |
| --- | --- |
| R1 | chưa có; cần: route trang không chạy Worker, trang mở được khi admin tắt |
| R2, R5 | `node --test tests/worker/auth.test.mjs` kiểm JWT, service token, bootstrap owner, Origin, Content-Type, vai trò, 401 khi đã đá phiên; `node --test tests/worker/accounts.test.mjs` kiểm tài khoản: Access trước khi thêm, 502 không đổi D1, khóa ghi D1 trước, owner cuối 409, giữ quy tắc khác của policy, lệch Access; `node --test tests/worker/roles.test.mjs` kiểm quyền của nhân viên và owner trên từng lệnh, lệnh mới phải khai ai được gọi |
| R3, R4, R6 | `node --test tests/worker/records.test.mjs` (lưu, version lệch 409, thùng rác, khôi phục, xóa hẳn), `tests/worker/publish.test.mjs` (lưu không gọi GitHub, một lần dựng cho nhiều lần lưu, thử lại, tạm dừng), `tests/worker/cleanup.test.mjs` (Cron 18:10 UTC xóa hẳn mục quá 30 ngày trong thùng rác, đúng 30 ngày thì còn; nhật ký quá 1 năm), `tests/worker/rollback.test.mjs` (rollback tạm dừng, `snapshot` 423), `tests/cms/actions-build.test.mjs` (xóa, khôi phục, tạo bài, sửa menu qua lệnh của Worker rồi dựng cả site bằng các bước kiểm của `deploy-demo.yml`), `tests/tooling/release-workflow.test.mjs` (dựng lỗi thì không đăng, site giữ bản cũ) |
| R6 sao lưu | `node --test tests/worker/backup.test.mjs`; diễn tập khôi phục 2026-11-24 ở [runbook lưu trữ CMS](../../../scripts/cms/README.md#diễn-tập-khôi-phục) |
| R7 | `tests/admin/preview-parity.test.mjs` (HTML preview bằng HTML build, từng bài News và công trình, bốn trang chuẩn, trang card) |

## Gate còn mở

Không activate Worker, nối Wrangler cho CMS, deploy, tạo hay đọc secret, nối domain khi owner chưa duyệt slice tương ứng.

Khóa slot `page-copy` đã chốt ở [editor R6](cms-editor.md#r6-trang-chuẩn). Video upload: [dữ liệu CMS R5](cms-data.md#r5-media-crop-và-biến-thể).
Plan chi tiết đã chốt bảng D1, bản chụp, redirect 301 khi đổi slug, preview URL, đường dựng và bảng lệnh ở
[dữ liệu CMS](cms-data.md); chuỗi khối cố định ở [News R3](../site/news.md#r3-trang-bài), [công trình R4](../site/projects.md#r4-ảnh-và-video-công-trình).

Phần 2 (editor nối API theo [cms-editor](cms-editor.md), build đọc ảnh R2 qua `CMS_MEDIA_ORIGIN`) đã xong: biến repo `CMS_SNAPSHOT_URL` và `CMS_MEDIA_ORIGIN` đã đặt (2026-12-27, #1915) nên staging dựng từ CMS; `cms_live` đã bật cùng ngày nên site thật chỉ phát hành bằng nút trong CMS, và "ok phát hành" từ repo dừng ở bước `inputs`.

Admin đã chạy trên React + TypeScript (card #1304) và giao diện mới (card #1510): khung trang, bộ giao diện, dock hai mép ([bố cục](cms-layout.md)), panel Nội dung, Thuộc tính, Chỗ cần sửa, Thư viện media, Chưa lưu, Tình trạng site, Nhật ký, Thùng rác, Cài đặt; [canvas xem thử](cms-viewports.md) hiện nhiều cỡ màn hình cùng lúc thay cho sáu mốc bề rộng, ảnh cắt ngay trên canvas ([editor media R4](cms-editor-media.md#r4-khung-crop)). Mỗi tài khoản một nơi sửa, giao diện, bố cục và nháp lưu theo tài khoản trên server ([tài khoản CMS](cms-account.md)); thanh trên báo người khác đang sửa cùng bản ghi ([báo người đang sửa](cms-presence.md)). Panel Thư viện media có thư viện, tải ảnh và video lên, sửa mô tả, mở đúng chỗ đang dùng ([editor media R1, R2](cms-editor-media.md#r1-thư-viện-media)). Mở nhiều bài cùng lúc, mỗi bài một nháp; bài và viewport tách được ra cửa sổ trình duyệt riêng ([bố cục R12](cms-layout.md#r12-cửa-sổ-rời)); có [bảng phím](cms-keymap.md). Hẹn giờ đăng có card riêng #1352.
