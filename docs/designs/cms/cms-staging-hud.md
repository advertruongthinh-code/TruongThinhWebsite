---
title: CMS HUD trên trang staging
status: live
source:
  - scripts/cms/staging-diff.mjs
  - scripts/cms/live-baseline.mjs
  - scripts/cms/fetch-snapshot.mjs
  - src/staging-hud/**
  - scripts/site/staging-hud.mjs
  - src/worker/changes.*
  - src/worker/commands/snapshot.*
tests:
  - tests/worker/snapshot.test.mjs
  - tests/tooling/staging-diff.test.mjs
  - tests/tooling/fetch-snapshot.test.mjs
  - tests/tooling/live-output-clean.test.mjs
  - tests/site/staging-hud.e2e.mjs
updated: 2026-12-28
---

# CMS HUD trên trang staging

## Mục đích

Người dùng CMS mở staging.truongthinhads.vn thấy trang thử nhưng không biết nó khác site chính ở đâu (owner 2026-12-14).
HUD là một lớp bật tắt được ngay trên trang staging: đánh dấu nội dung khác site chính và thống kê các trang có thay đổi
(owner 2026-12-14). HUD chỉ đọc một file tĩnh ghi lúc dựng staging, không gọi CMS lúc chạy
([CMS R1](cms.md#r1-ranh-giới-public-và-admin)). Spec nằm trong `cms/` vì dữ liệu của HUD đến từ CMS, dù mã HUD chạy trong
bản dựng của site.

Ranh giới:

- Phát hành staging lên site chính thuộc [editor vận hành R2](cms-editor-ops.md#r2-phát-hành-lên-site-chính); HUD không
  có nút phát hành, chỉ có nút mở CMS.
- Ai vào được staging (sau Cloudflare Access) đều thấy HUD.
- Danh sách thay đổi lấy từ nhật ký theo editor vận hành R2, nên có ba chỗ hở: đổi thứ tự (`reorder`) không hiện, vì
  lệnh đó không ghi mã bản ghi; dòng nhật ký đã bị xóa sau một năm ([CMS R4](cms.md#r4-phiên-bản-xung-đột-và-nhật-ký)) thì mốc cũ
  hơn một năm thiếu mục; bản ghi lưu trước mốc mà ảnh xử lý xong sau mốc thì không hiện, vì job biến thể đưa bản mới lên
  trang mà không ghi nhật ký. Bản ghi lúc mốc chưa có trên site chính (nháp, hoặc đã ở thùng rác) mà bị xóa
  hay xóa hẳn sau mốc vẫn hiện Xóa, vì nhật ký sau mốc không cho biết trạng thái lúc mốc. Icon thông tin ở dòng tiêu đề
  của bảng có tooltip "Chưa hiện thay đổi thứ tự. Ở trang lưới, tab Trang này chỉ có card ở gần chỗ đang xem."
- Phương án còn lại: mỗi bản dựng ghi một bảng kê nội dung (`content-manifest.json`, mã băm từng bản ghi và vị trí), bản
  dựng staging so bảng kê của mình với bảng kê của site chính; bắt được cả đổi thứ tự. Chưa làm vì danh sách thay đổi
  của editor vận hành R2 (owner 2026-11-22) đã lấy từ nhật ký, và HUD dùng chung danh sách đó.

Mockup: [Mockup CMS mới](https://claude.ai/artifact/BptRPvyAKD48jRkpevs1kv), màn Staging.

## Hành vi

### R1. Hai chế độ ẩn và hiện

HUD có đúng hai chế độ (owner 2026-12-14). Ẩn: trang staging không có dấu nào, chỉ còn một thẻ hẹp ở mép trái, giữa
chiều cao màn hình, ghi "Hiện HUD" kèm tổng số thay đổi; thẻ không che thanh trên, nút liên hệ góc dưới phải và thanh tìm
của site. Hiện: có dấu trên trang (R2) và bảng thống kê (R3); nút "Ẩn HUD" nằm ở dòng tiêu đề của bảng.

Lần mở đầu tiên, khi trình duyệt chưa nhớ gì, HUD hiện và bảng thu về dòng tiêu đề, để thấy ngay mà che ít trang nhất
(agent chọn). Chế độ đang chọn và trạng thái thu, mở của bảng nhớ trong `localStorage` của trình duyệt. Tham số `?hud=0` hoặc
`?hud=1` trên URL đặt chế độ cho lần tải đó, không ghi vào `localStorage`.

HUD chỉ thêm vào trang một phần tử chủ cho shadow root và một stylesheet gắn qua `adoptedStyleSheets`; nút và bảng
vẽ trong shadow root, khung và nhãn của dấu (R2) là luật của stylesheet.

```gherkin
Given HUD đang hiện trên một trang staging
When người dùng bấm "Ẩn HUD"
Then mọi dấu và bảng biến mất, còn thẻ "Hiện HUD · n thay đổi so với site chính" ở mép trái
And vị trí các phần tử của trang không đổi và nút menu của site bấm được
When người dùng tải lại trang
Then HUD vẫn ẩn
```

### R2. Đánh dấu ở mức bản ghi

Danh sách thay đổi lấy từ nhật ký, mà nhật ký chỉ biết tới bản ghi, nên dấu ở mức bản ghi. Không đánh dấu tới từng ô
hay từng khối.

- Card có trong danh sách (card quảng cáo, và card công trình ở trang Công trình): khung nét đứt và nhãn "Mới" hoặc "Sửa" quanh
  phần tử có `data-masonry-card` hoặc `data-masonry-related-card` bằng mã của card.
- Bài News, công trình, trang chuẩn hoặc trang riêng của card có trong danh sách: một nhãn "Mới" hoặc "Sửa" ở đầu trang.
- Mục "Xóa" không còn trên trang nên chỉ nằm trong bảng (R3).

Hai loại khác nhau ở chữ nhãn, không chỉ ở màu. Khung nét đứt là một luật `outline` trong stylesheet gắn qua
`adoptedStyleSheets`, chọn theo mã card, nên đi theo card khi site cuộn mượt hay dời card bằng `transform`. Nhãn là
`::before` của link trong card đó, trong cùng stylesheet; nhãn của trang là `::before` của `[data-barba="container"]`, nằm dưới thanh
trên của site, trên điện thoại nằm dưới bảng đang thu. Nhãn của card nằm trong góc card, vì phần đầu trang lưới che những gì
nhô lên khỏi hàng card đầu; ở hàng đó cạnh trên của khung cũng bị che. Card đang có focus bàn phím thì khung nhường chỗ cho viền
focus của site. URL đổi mà không tải lại trang (Barba, `popstate`, hoặc trang lưới mở trang riêng của card bằng
`history.pushState`) thì nhãn của trang và tab "Trang này" đúng với URL mới: HUD tính lại khi DOM của trang đổi, và khi Barba đang giữ hai trang thì chỉ đếm card của trang mới. Không thêm
thuộc tính nào vào HTML của site.

```gherkin
Given staging có một card mới và một card đổi tên so với site chính, cả hai trên trang lưới card
When người dùng bật HUD trên trang đó rồi cuộn trang
Then card mới có khung nét đứt nhãn "Mới", card đổi tên có khung nét đứt nhãn "Sửa", khung và nhãn đi theo card
And HTML của trang không có thuộc tính nào mới
```

### R3. Bảng thống kê hai tab

Bảng nổi ở góc trên phải, dưới thanh trên của site, thu về còn dòng tiêu đề và mở ra lại được (owner 2026-12-14). Dòng
tiêu đề ghi số phiên bản của staging ([số phiên bản R4](../shared/versioning.md)), số trang có thay đổi, số thay đổi code và nút "Ẩn HUD". Bảng có hai tab (owner 2026-12-14):

| Tab | Nội dung |
| --- | --- |
| Trang này | Từng thay đổi của trang đang xem: nhãn, tên, người lưu, giờ. Gồm mục có trang là trang này và mọi card đang có trên trang; lưới card chỉ dựng card ở gần chỗ đang xem nên danh sách đổi theo khi cuộn |
| Các trang có thay đổi | Mỗi trang một dòng: tên, số mục Mới, Sửa, Xóa, nút mở trang đó; trang đang xem có nền đậm hơn. Dòng cuối là nhóm "Không gắn với một trang", ngay dưới là từng mục của nhóm đó |

Mục đã xóa hẳn chỉ có loại và mã, không có tên; mục đang chờ xử lý ảnh ghi thêm "đang chờ ảnh, trang vẫn hiện bản trước". Dưới hai tab là phần Code: tiêu đề các lần gộp đã lên staging mà
chưa lên site chính. Bảng ghi giờ của mốc so sánh, số phiên bản của staging và site chính, và có nút "Mở CMS". Mở một trang khác thì bảng mở ở tab "Trang này".
Mọi chữ lấy từ dữ liệu (tên bản ghi, tên người, tiêu đề lần gộp) chèn bằng `textContent`, không bằng `innerHTML`.

Bảng cuộn bên trong khi danh sách dài và chừa chỗ cho nút liên hệ góc dưới phải; lăn chuột, vuốt hoặc
bấm phím cuộn trong danh sách của bảng chỉ cuộn danh sách, không cuộn trang, kể cả ở đoạn hành trình của trang Giới thiệu.

```gherkin
Given HUD đang hiện, tab "Các trang có thay đổi"
When người dùng bấm nút mở ở dòng trang "Y"
Then trình duyệt tới trang "Y" của staging, HUD hiện, tab "Trang này" liệt kê thay đổi của trang "Y"
```

### R4. Dữ liệu ghi lúc dựng staging

Mốc so sánh là thời điểm nội dung của site chính. Mỗi bản dựng đã ghi `build-info.json` public gồm `commit`,
`snapshotId`, `snapshotAt`. Lần dựng staging đọc file đó của site chính, không gửi header Access: `snapshotAt` là mốc nội
dung, `commit` là mốc code. Mốc có ba trạng thái, mỗi trạng thái HUD ghi một câu:

| Trạng thái | Khi nào | HUD ghi |
| --- | --- | --- |
| `ok` | Đọc được, `snapshotAt` có giá trị | Giờ của mốc và đủ hai phần nội dung, Code |
| `no-cms` | Đọc được, `snapshotAt` trống: site chính chưa dựng từ nội dung CMS | Phần Code và "Site chính chưa dựng từ nội dung CMS, chưa so được nội dung" |
| `unknown` | Bất kỳ bước nào của HUD lỗi lúc dựng (đọc site chính, gọi danh sách thay đổi, ghi file); HUD không tải được `staging-diff.json` cũng ghi như vậy | "Lúc dựng không đọc được dữ liệu so sánh, chưa so được" |

Bước nào của HUD lỗi thì ghi `unknown` và bản dựng vẫn chạy tiếp tới deploy.

Danh sách thay đổi nội dung đến từ hàm `changesSince` (`src/worker/changes.ts`): các lệnh `create`, `save`, `trash`, `restore`,
`purge`, `update-media` thành công trong nhật ký sau mốc và không muộn hơn `takenAt` của bản chụp đang dựng, gộp theo `(type, id)`,
mới nhất trước. Mỗi mục là `{ type, id, name, kind, pending, by, at }`: `name` là tên bản ghi (`null` khi đã xóa hẳn), `kind` là
nhãn theo bảng dưới (`new`, `edit`, `delete`), `pending` là `true` khi bản mới còn chờ xử lý ảnh nên trang vẫn hiện bản trước,
`by` là phần trước @ của email người làm lệnh cuối, `at` là giờ lệnh cuối. `upload-media` không tính: ảnh mới chỉ lên site khi một
bản ghi dùng nó. Bản dựng gọi hàm này qua đường service đã có của lệnh
`snapshot` ([dữ liệu CMS R2](cms-data.md#r2-bản-chụp)), nhánh `snapshot?part=changes&since=<mốc>&until=<takenAt>`; không
đổi Access. Mỗi lần trả tối đa 1000 mục, có cờ `truncated`; danh sách bị cắt thì HUD ghi "Chỉ hiện 1000 thay đổi đầu".
Hộp thoại Phát hành và panel So với site chính dùng lại cùng hàm.

Nhãn của mỗi mục lấy từ lệnh của chính nó trong nhật ký:

| Lệnh trong nhật ký sau mốc | Nhãn |
| --- | --- |
| Lệnh đầu là `create` hoặc `restore`, lệnh cuối là `trash` hoặc `purge` (lúc mốc chưa có trên site chính, nay cũng không) | Không liệt kê |
| Lệnh cuối là `trash` hoặc `purge` | Xóa |
| Lệnh đầu là `create` hoặc `restore` | Mới |
| Còn lại | Sửa |

Với loại có trong bản chụp ([dữ liệu CMS R2](cms-data.md#r2-bản-chụp)), mục Mới hoặc Sửa còn phải có trong bản chụp đang
dựng, không có thì không liệt kê: `changesSince` bỏ bản ghi chưa `published`, `staging-diff.mjs` bỏ bài News, công trình,
card không có trong file nội dung của bản dựng (đăng sau khi lấy bản chụp). Media không có trong bản chụp nên chỉ theo bảng
trên.

Trang của mỗi mục Mới hoặc Sửa (mục Xóa không còn trang nên luôn vào nhóm "Không gắn với một trang"):

- Bài News và công trình: theo hàm `pageHref` của `scripts/site/block-pages.mjs`.
- Trang chuẩn: chính trang đó.
- Card quảng cáo: trang riêng của card, `/advertising-products/p/<mã card>/`, bản tiếng Anh thêm `/en` ở đầu (hàm
  `cardHref` của `scripts/site/lib-pure.mjs`). Card còn hiện ở trang lưới và lưới liên quan; ở đó tab "Trang này" liệt kê nó (R3).
- Loại khác (media, logo khách hàng, dữ liệu chung, cài đặt): nhóm "Không gắn với một trang".

Phần Code là tiêu đề các lần gộp giữa `commit` của site chính và commit đang dựng; checkout của `deploy-demo.yml` đã lấy
đủ lịch sử (`fetch-depth: 0`). Chỉ lấy commit trên nhánh chính: lần gộp PR lấy dòng đầu của thân commit gộp (GitHub ghi tiêu
đề PR ở đó) và số PR; commit thẳng lên `main` lấy tiêu đề commit, `pr` là `null`. Commit của site chính thiếu, sai dạng
hoặc không có trong lịch sử thì mốc là `unknown` và phần Code rỗng.

Mỗi trang ghi cả đường dẫn tiếng Việt và tiếng Anh, vì slug của hai bản có thể khác nhau.

Script `scripts/cms/staging-diff.mjs` chạy trong lần dựng đích staging, sau bước dựng site và trước deploy. Nó ghi
`staging-diff.json` và thêm `diffBaseline` (mốc đã dùng, đúng giá trị `baseline`) vào `build-info.json` của bản dựng staging.

Bước lấy bản chụp (`scripts/cms/fetch-snapshot.mjs`) chỉ bỏ qua lần dựng khi cả ba cùng đúng:

1. commit trùng commit staging đang chạy;
2. bản chụp trùng bản chụp staging đang chạy;
3. `diffBaseline` của staging đang chạy trùng mốc trong `build-info.json` hiện tại của site chính, hoặc site chính lúc
   này đọc không được.

Lần phát hành gọi lại lần dựng staging ở job cuối của workflow phát hành (`refresh-staging`), nên HUD lấy mốc mới ngay sau
mỗi lần phát hành. Ngoại lệ: phát hành không input từ một commit mới hơn staging (lần gộp chỉ sửa tài liệu không lên staging) thì
mốc là `unknown` và lần dựng không được bỏ qua, tới khi staging có code mới.

```gherkin
Given staging đang chạy commit C và bản chụp S với diffBaseline là mốc M1
And site chính vừa phát hành, build-info.json của nó đổi sang mốc M2
When lần dựng staging kế tiếp chạy, vẫn commit C và bản chụp S
Then lần dựng không bị bỏ qua
And staging-diff.json mới so với mốc M2, không còn liệt kê các mục đã lên site chính
```

### R5. HUD chỉ có ở staging

Bước dựng chỉ thêm script HUD, file dữ liệu và thẻ nạp khi `TT_STAGING_HUD=1`. Biến này chỉ đặt trong workflow dựng
staging, ở bước có điều kiện đích là staging; bước `staging-diff.mjs` cũng chỉ chạy khi đích là staging, vì workflow
phát hành gọi cùng workflow dựng với đích production. Bản dựng có `TARGET=production` mà còn biến này thì dừng ngay, và
`pnpm release:site` chạy tay cũng dừng khi biến còn trong cửa sổ lệnh, hoặc khi còn `TT_SITE_OUT` (bản dựng mới ra thư
mục khác, còn lệnh deploy đẩy `.site-output` cũ). Lệnh đó cũng dừng khi thiếu `TT_CONTENT_DIR`
([static-release](../shared/static-release.md)). Ngay trước lệnh deploy có một bước kiểm trên đúng thư mục sắp deploy:
đích production mà có `staging-hud.js`, `staging-diff.json` hoặc thẻ nạp thì dừng. HUD chỉ thêm thẻ nạp và hai file đó,
không đổi gì khác của bản dựng. Ngoài HUD, bản staging còn khác bản production cùng commit và bản chụp ở
`build-info.json` và [sản phẩm test](../shared/static-release.md).

Phương án còn lại cho thẻ nạp: chèn bằng HTMLRewriter trong Worker của staging, để hai bản dựng giống hệt nhau; chưa làm
vì Worker phải chạy trước mọi trang HTML của staging và cấu hình `assets` của production phải tách riêng.

Mã HUD không import code CMS (`src/worker`, `src/admin`, `src/db`): check ranh giới import ở
`scripts/docs/agents-rules.mjs`, chạy trong `pnpm qa:docs`, kiểm cả `src/staging-hud/`.

```gherkin
Given bản dựng không đặt TT_STAGING_HUD
When check chạy trên thư mục dựng
Then không có staging-hud.js, staging-diff.json và không trang nào có thẻ nạp HUD
```

## Giao diện và dữ liệu

| Loại | Tên | Vai trò |
| --- | --- | --- |
| File | `staging-diff.json` | `{ version, baseline: { state: 'ok' \| 'no-cms' \| 'unknown', commit?, snapshotAt?, version? }, builtAt, truncated, pages: [{ url, urlEn, name, items }], unplaced: [items], code: [{ title, pr }] }`; mỗi item `{ type, id, name, kind, pending, by, at }`, `kind` là nhãn Mới, Sửa hoặc Xóa của R4, `pr` là số PR của lần gộp (R4) |
| File | `build-info.json` của staging | Thêm `diffBaseline`, mốc mà `staging-diff.json` đã dùng (R4) |
| File | `staging-hud.js` | Gom từ `src/staging-hud/` bằng esbuild; vẽ nút và bảng trong shadow root, khung và nhãn của dấu bằng một stylesheet gắn vào trang; chỉ có ở staging (R1, R5) |
| File | `src/staging-hud/README.md` | Lối vào của vùng code HUD |
| File | `scripts/site/staging-hud.mjs` | Gom `staging-hud.js` và chèn thẻ nạp vào `<head>` của mỗi trang, trước script của site để HUD nhận lăn chuột, vuốt và phím trước; `prepare-static-assets.mjs` gọi khi `TT_STAGING_HUD=1` (R5) |
| Hàm | `changesSince(env, since, until)` | Danh sách thay đổi từ nhật ký, trả `{ items, truncated }`, mỗi item như trên (R4) |
| Lệnh | `snapshot?part=changes&since=<ISO>&until=<ISO>` | Đường service cho bản dựng; trả `{ since, until, truncated, items }`; `since`, `until` thiếu hoặc sai dạng thì 400 (R4) |
| Biến | `TT_STAGING_HUD` | Bật HUD trong bước dựng staging (R5) |
| Hằng số | `PUBLIC_ORIGIN` của `scripts/site/lib-pure.mjs` | Origin site chính để đọc `build-info.json` (R4) |
| Data | `localStorage` `tt-staging-hud` | Chế độ ẩn hoặc hiện, bảng thu hoặc mở (R1) |
| DOM | `data-masonry-card`, `data-masonry-related-card`, `[data-barba="container"]` của site | Chỗ HUD tìm card và vùng trang để đánh dấu; HUD chỉ đọc (R2) |

## UI

HUD dùng một theme tối cố định của riêng nó, khai báo một lần trong `src/staging-hud/hud.css`, để tách khỏi giao diện của
site; HUD không chép token của CMS, vì mã HUD không import `src/admin` (R5). Bảng theo dòng "Menu, popover", nhãn theo dòng "Badge" của
[design system R8](cms-ui-system.md#r8-thành-phần-dùng-chung).

## Kiểm tra

| R | Test hoặc command |
| --- | --- |
| R1, R3 | `tests/site/staging-hud.e2e.mjs` (bộ `staging-hud`, file mẫu, máy tính và điện thoại): lần đầu hiện và thu; mở bảng ra đủ danh sách Code dạng chữ thường; ẩn thì còn thẻ, vị trí phần tử không đổi, nút menu không bị che, tải lại vẫn ẩn; `?hud=` không ghi lại; chuyển trang mềm giữ một HUD; câu của ba trạng thái mốc |
| R2, phần nội dung của R3 | cùng file: mỗi card trên lưới có đúng nhãn của nó và nằm trong tab "Trang này"; ẩn HUD thì không còn nhãn; mở card từ lưới, nút mở trang và chuyển trang mềm thì nhãn của trang và tab đổi theo; tab "Các trang có thay đổi" đủ trang, đổi tab bằng phím mũi tên; mục Xóa có trong bảng. Khung nét đứt và việc dấu đi theo card khi cuộn: xem bằng mắt, không có test |
| R4 | `tests/worker/snapshot.test.mjs` (nhánh `part=changes`: tạo rồi sửa, hay khôi phục, ra một mục Mới; lệnh lỗi, `reorder`, mục ngoài `since`, `until` không có; `since`, `until` sai thì 400; không phải service thì 403); `tests/worker/release.test.mjs` (nhãn của từng mục, media sửa ra Sửa, bản đang chờ ảnh, quá 1000 mục thì `truncated`); `tests/tooling/staging-diff.test.mjs` (ba trạng thái mốc, phần Code, trang của từng loại, mục Xóa không có trang, `unknown` khi lệnh trả lỗi hoặc không trả lời); `tests/tooling/fetch-snapshot.test.mjs` (mốc của site chính đổi thì không bỏ qua) |
| R5 | `tests/tooling/live-output-clean.test.mjs` (dựng không cờ thì không có hai file và thẻ nạp; có cờ thì chỉ thêm đúng script và thẻ nạp; `TARGET=production` và `release:site` thì dừng); `tests/tooling/staging-diff.test.mjs` (đích production có một trong hai file hoặc thẻ nạp thì dừng trước lệnh deploy); `tests/tooling/pc-ci-workflows.test.mjs` (biến chỉ có ở đích staging); `tests/tooling/agents-rules.test.mjs` (ranh giới import) |

## Gate còn mở

- R1 tới R5 đã có code và test.
- Phần nội dung của HUD (danh sách, nhãn, dấu trên trang) chỉ có dữ liệu sau lần phát hành đầu tiên từ nội dung CMS
  ([editor vận hành R2](cms-editor-ops.md#r2-phát-hành-lên-site-chính)); tới lúc đó mốc là `no-cms` và HUD chỉ có phần Code. Sau lần đó
  mở staging kiểm lại một lần với dữ liệu thật.
- Chưa kiểm danh sách người vào staging có trùng tài khoản CMS không; không trùng thì bỏ cột người khỏi bảng. Đóng trước
  lần phát hành đầu tiên từ nội dung CMS (từ lúc đó `staging-diff.json` mới có tên người), bằng cách so chính sách Access của
  staging với bảng `accounts`; không trùng thì bỏ `by` cả trong file.

## Chú thích thuật ngữ

- **HUD**: lớp thông tin hiện đè lên trang, bật tắt được.
- **Staging**: bản web thử ở staging.truongthinhads.vn.
- **Site chính (live)**: truongthinhads.vn.
- **Bản ghi**: một mục nội dung trong CMS (bài News, công trình, card, trang chuẩn, dữ liệu chung, media).
- **Mốc so sánh**: thời điểm nội dung (`snapshotAt`) và commit của bản đang chạy trên site chính, đọc từ
  `build-info.json` của nó.
- **Bản chụp**: toàn bộ nội dung đã đăng của CMS tại một thời điểm, dùng để dựng site.
- **Shadow root**: vùng DOM tách riêng, CSS của trang không lọt vào và CSS của HUD không lọt ra.
- **Thẻ nạp**: thẻ `<script>` chèn vào trang để tải `staging-hud.js`.
