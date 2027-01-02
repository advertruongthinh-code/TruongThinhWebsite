---
title: CMS editor, vận hành và phát hành
status: live
source:
  - src/admin/ops/**
  - src/admin/panels/Trash.tsx
  - src/admin/panels/trash-list.ts
  - src/admin/panels/Log.tsx
  - src/admin/panels/log-words.ts
  - src/admin/panels/Status.tsx
  - src/admin/panels/status-words.ts
  - src/admin/panels/status-store.ts
  - src/admin/app/Warnings.tsx
  - .github/workflows/release.yml
  - src/worker/release.ts
  - src/worker/changes.ts
  - src/worker/commands/release.ts
  - src/worker/commands/release-changes.ts
tests:
  - tests/worker/release.test.mjs
  - tests/admin/editor.e2e.mjs
  - tests/admin/ops-panels.test.mjs
  - tests/admin/accounts.e2e.mjs
updated: 2027-01-02
---

# CMS editor: vận hành và phát hành

## Mục đích

Phần vận hành của [editor](cms-editor.md): xem nội dung đã lên staging chưa, phát hành lên site chính, quay về bản
trước, thùng rác, nhật ký, tài khoản và cảnh báo cho owner. Quyền, trạng thái và lệnh thuộc [CMS R2 tới R6](cms.md);
đường dựng thuộc [dữ liệu CMS R6](cms-data.md#r6-đường-dựng-trong-ci). Spec này định giao diện, thứ tự gọi lệnh và
hợp đồng của chức năng "Phát hành". Mọi thao tác ở đây là lệnh chạy bằng code cố định; không bước nào cần agent hay
AI ([CMS](cms.md#bối-cảnh-và-phương-án)). Đã có code: panel Tài khoản (R6, `src/admin/ops/accounts.js`), là phần Tài khoản của panel Cài đặt (owner 2026-11-29, [tài khoản CMS R4](cms-account.md#r4-cài-đặt-và-bố-cục)). File đó nay là `src/admin/ops/Accounts.tsx`. Trang tạm `/admin/status.html` của phần 1 sẽ bị thay bằng các
panel này.

## Hành vi

### R1. Trạng thái staging và site chính

Thanh trạng thái ở đáy hoãn từ 2026-12-14, nên hiện nay hai mục dưới đây nằm đầu panel Tình trạng site.
Bên phải thanh trạng thái ở đáy editor ([editor R1](cms-editor.md#r1-khung-làm-việc), owner 2026-11-28) luôn có hai mục ngắn, bấm vào thì mở panel Trạng thái ở mép trái (nội dung xếp dọc, đọc được ở 280px):

| Dòng | Giá trị | Nguồn (`build-status`) |
| --- | --- | --- |
| Staging | "Đã lên lúc <giờ>", "Đang dựng", "Đang chờ", "Lỗi: <lý do>", "Tạm dừng" | Run dựng gần nhất, dấu deployment mới nhất, `paused` |
| Site chính | "Bản phát hành lúc <giờ>", thêm "· staging có thay đổi chưa phát hành" khi hai bên khác nhau | `live` so với `staging`: `build-info.json` của hai bản đang chạy. Dấu trong R2 chỉ là lịch sử: sau khi quay về bản trước, dấu mới nhất vẫn là bản lỗi |

Staging "chậm hơn lần lưu cuối" (`stagingBehind`: gọi dựng bị lỗi, run dựng nội dung bị lỗi, hoặc run đã tạo quá 10 phút mà chưa xong) thì
dòng Staging ghi thêm điều đó. Panel Trạng thái hiện đủ: 5 run dựng gần nhất kèm link sang GitHub, lần dựng hỏng thì báo hỏng kèm link sang run (bản ghi và
trường lỗi đọc ở đó), nút "Dựng lại" (lệnh `rebuild`), danh sách bản ghi đang bị giữ
lại vì media chưa xong (`held`), link "Mở staging". Editor hỏi lại `build-status` mỗi 15 giây khi tab đang mở và
staging đang chờ hoặc đang dựng, mỗi 60 giây khi không; tab ẩn thì không hỏi.

Đã có code: panel Tình trạng site (`src/admin/panels/Status.tsx`). Cả editor dùng chung một lần hỏi (`src/admin/panels/status-store.ts`); panel hiện ra thì hỏi lại ngay. Thanh đáy hoãn theo [bố cục CMS](cms-layout.md)
(owner 2026-12-14), nên hai mục Staging và Site chính nằm đầu panel; lý do lỗi chi tiết đọc ở run trên GitHub. CMS chưa bật hẳn thì
panel ghi nội dung lưu chưa lên hai nơi đó và ẩn nút "Dựng lại". Lần phát hành hay quay về gần nhất đang chạy hoặc lỗi thì dưới dòng Site chính có link sang run và lý do lỗi.

```gherkin
Given nhân viên vừa lưu một bài News
When lần dựng nội dung đang chạy
Then panel Tình trạng site ghi "Staging: Đang dựng"
When lần dựng xong
Then panel Tình trạng site ghi "Staging: Đã lên lúc <giờ>" và "Site chính: … · staging có thay đổi chưa phát hành", không cần tải lại trang
```

### R2. Phát hành lên site chính

Lưu là lên staging ngay; người dùng xem staging thấy ổn thì bấm "Phát hành" (owner 2026-11-22). Nhân viên phát hành phần nội
dung, owner phát hành được nội dung và cả code (owner 2026-12-26):

| Kiểu (`scope`) | Ai bấm được | Lên site chính |
| --- | --- | --- |
| Nội dung (`content`) | Nhân viên và owner | Nội dung đang có trên staging, dựng bằng code site chính đang chạy. Code mới ở lại staging |
| Nội dung và code (`all`) | Chỉ owner | Đúng bản staging đang hiện |

Nút nằm trên thanh trên, trong panel Tình trạng site và panel So với site chính. Trường `releaseBlock` của `build-status` cho lý do chặn của từng kiểu,
`null` thì nút sáng; nút mờ ghi lý do theo mã đầu tiên, cùng thứ tự với lệnh `release`:

| Mã | Khi nào | Lý do ghi khi mờ |
| --- | --- | --- |
| `cms-not-live` | CMS chưa bật hẳn | "CMS chưa bật" |
| `paused` | Tự đăng đang tạm dừng | "Đang tạm dừng sau khi quay về bản trước" |
| `staging-unreadable` | Không đọc được bản staging đang chạy, hoặc bản đó chưa dựng từ CMS | "Chưa đọc được staging, thử lại sau" |
| `staging-behind` | Một lần dựng nội dung đang chờ hoặc đang chạy. Lần đưa code lên staging không chặn: phát hành vẫn lấy đúng bản đang hiện | "Chờ staging cập nhật xong" |
| `staging-failed` | Lần dựng nội dung gần nhất lỗi, và staging chưa có nội dung nào mới hơn lần đó | "Lần dựng gần nhất bị lỗi" |
| `live-unreadable` | Chỉ kiểu nội dung: không đọc được bản site chính đang chạy | "Chưa đọc được site chính, thử lại sau" |
| `already-released` | Site chính đang chạy đúng bản đích | Nội dung: "Site chính đã có nội dung mới nhất"; nội dung và code: "Site chính đã là bản này" |
| `needs-code` | Chỉ kiểu nội dung: luật nội dung của hai bản khác nhau (`contract`, [dữ liệu CMS R6](cms-data.md#r6-đường-dựng-trong-ci)), hoặc site chính chưa từng dựng từ CMS | "Cần owner phát hành code mới trước" |
| `release-running` | Một lần phát hành hoặc quay về của site chính chưa xong | "Site chính đang phát hành hoặc quay về bản trước" |

Người khác lưu hoặc dựng lại liên tục, hay một run chờ máy quá lâu, có thể giữ nút của owner ở `staging-behind` hoặc `release-running`.
Lối ra: hủy run ở link trong panel Tình trạng site, hoặc khóa tài khoản đang bấm; mọi lần bấm đều có trong nhật ký.

Bấm nút mở hộp thoại xác nhận: giờ của bản staging, link "Mở staging", và danh sách thay đổi từ lệnh `release-changes`
([HUD staging R4](cms-staging-hud.md#r4-dữ-liệu-ghi-lúc-dựng-staging): nhãn Mới, Sửa, Xóa, tên bản ghi, người, giờ; gộp theo bản
ghi; quá 50 bản ghi thì ghi tổng số). Hai bản khác code (`codeChanged`) thì hộp thoại ghi thêm "Kèm code mới của site" với kiểu
nội dung và code, và "Code mới chưa lên lần này, trang có thể trông hơi khác staging" với kiểu nội dung. `since` trống thì ghi
đây là lần phát hành đầu tiên từ CMS. Danh sách rỗng mà hai bản vẫn khác nhau thì ghi "Có thay đổi thứ tự hoặc ảnh vừa xử lý
xong, danh sách này không hiện". Bấm "Phát hành lên site chính" gọi lệnh `release` với `scope`, và `commit`, `snapshotId` của bản
staging mà hộp thoại đang hiện. Điều kiện đổi trong lúc hộp thoại đang mở thì nút mờ đi và hộp thoại ghi lý do.

Hợp đồng của `release`, để cùng đầu vào luôn cho cùng kết quả:

1. Worker kiểm theo thứ tự bảng trên, dừng ở mã đầu tiên và không gọi gì; `staging-changed` (`snapshotId` khác bản staging
   đang chạy, với kiểu nội dung và code thì cả `commit`) kiểm ngay sau `staging-unreadable`. Mã trả về và khóa chống bấm hai lần
   ở [dữ liệu CMS R7](cms-data.md#r7-bảng-lệnh-admin).
2. Qua hết thì Worker ghi nhật ký và gọi `workflow_dispatch` của `release.yml` với `commit` của bản đích (Worker tự tính, người
   gọi không chọn được) và `snapshotId`; trả 202.
3. `release.yml` checkout đúng `commit`, lấy bản chụp, tính `snapshotId`. Khác input (có người vừa lưu) thì dừng trước
   khi build, site chính giữ bản cũ, run ghi `snapshot changed`. Bằng thì chạy đúng các bước kiểm và build của staging
   rồi deploy đích `production`, và ghi dấu phát hành `releases/<khóa>.json` cùng dạng dấu deployment.
4. Hai lần `release` với cùng `commit` và `snapshotId` cho cùng một site; lần thứ hai bị chặn ở điều kiện thứ tư,
   Worker cũng trả 409 `already-released`.
5. Phát hành dựng lại từ cùng `commit` và `snapshotId`, không chép bản dựng của staging: trang HTML giống staging,
   riêng chỉ mục tìm kiếm (được dựng lại), HUD staging, sản phẩm test và `build-info.json` khác nhau.

Trước khi CMS bật hẳn (`cms_live` khác `1`), nút mờ kèm "CMS chưa bật" và `release` trả 409 `cms-not-live`.

Sau khi bấm, hộp thoại đổi thành tiến độ theo `liveJob` của `build-status`: "Đang phát hành" (`running`) rồi "Đã lên site chính
lúc <giờ>" (`done`) kèm link mở site, hoặc "Phát hành lỗi: <lý do>" (`failed`) kèm "Thử lại". Lý do `snapshot-changed` ghi là "Nội dung vừa có thay đổi mới. Chờ staging cập
nhật rồi phát hành lại." Lý do `build` ghi là "Dựng hoặc deploy lỗi, thử lại; vẫn lỗi thì báo owner", vì bước lỗi có thể chỉ là mạng. Từ khi CMS bật hẳn, mọi lần phát hành, kể cả phát hành code mới, đi qua lệnh này; `release.yml`
không còn chạy không kèm input.

Đã có code (`src/admin/ops/Release.tsx`). Owner chọn một trong hai kiểu ngay trong hộp thoại; kiểu đang bị chặn thì mờ kèm lý do,
kiểu nội dung được chọn sẵn khi bấm được. Nút mờ trên thanh trên nói lý do của kiểu nội dung và code với owner, của kiểu nội dung với
nhân viên. Danh sách thay đổi không tải được thì hộp thoại nói vậy và vẫn cho phát hành. Đóng hộp thoại giữa chừng thì lần phát hành
vẫn chạy, tiến độ xem ở panel Tình trạng site.

Panel So với site chính (`src/admin/ops/Compare.tsx`, một tab của workspace theo [bố cục R2](cms-layout.md#r2-panel-chính)) mở từ nút "So với site chính" của panel
Trạng thái hoặc từ workspace trống. Nó cho xem trước khi bấm Phát hành: hai bên đang ở bản nào, vì sao chưa phát hành được,
và bảng thay đổi từ `release-changes`, mỗi bản ghi một dòng (Mới, Sửa hoặc Xóa, tên, loại, người, giờ). Bấm tên thì mở bản ghi; bản ghi đã
xóa và media không bấm được. Bên cạnh là hai danh sách của R3, mở sẵn. Bảng đọc lại khi panel hiện ra, khi một bên đổi bản và khi
chọn "Làm mới" ở menu của tab.

```gherkin
Given staging đã lên bản có bài News mới, site chính còn bản cũ
When nhân viên bấm Phát hành rồi xác nhận
Then nhật ký ghi lệnh release kèm email nhân viên, site chính có bài News mới, dải trạng thái ghi giờ phát hành mới
Given hộp thoại xác nhận đang mở, một người khác vừa lưu một bài
When bấm "Phát hành lên site chính"
Then lệnh trả 409 hoặc run dừng với "snapshot changed"; site chính không đổi; hộp thoại ghi chờ staging cập nhật
Given staging có cả code mới lẫn nội dung mới, luật nội dung của hai bản như nhau
When nhân viên phát hành
Then site chính có nội dung mới trên code cũ, code mới ở lại staging, nút của owner vẫn sáng
```

### R3. Quay về bản trước

Đã có code (`src/admin/ops/Rollback.tsx`): hai danh sách gập lại ở cuối panel Tình trạng site, mở sẵn ở panel So với site chính. Chỉ owner. Panel Trạng thái có hai danh sách, mỗi danh sách 10 bản gần nhất (giờ, 7 ký tự đầu của commit, 8 ký tự
đầu của `snapshotId`):

| Danh sách | Nút | Kết quả |
| --- | --- | --- |
| Staging | "Quay staging về bản này" | Lệnh `rollback` đích `staging`; tự đăng tạm dừng tới khi bấm "Tiếp tục đưa lên staging" ([CMS R6](cms.md#r6-xuất-bản-và-rollback)) |
| Site chính | "Quay site chính về bản này" | Lệnh `rollback` đích `production`; không tạm dừng gì, vì site chính chỉ đổi khi có người bấm Phát hành |

Mỗi nút mở hộp thoại xác nhận (`<dialog>`, không dùng `confirm()`) ghi rõ bản sẽ quay về và điều xảy ra sau đó. Sau khi
quay site chính về bản trước, dòng Site chính ghi "Đã quay về bản lúc <giờ>" và nút Phát hành sáng lại vì staging khác
site chính. Nhân viên thấy hai danh sách nhưng không có nút. Bản đang chạy cũng không có nút. Mọi lần deploy site chính đều ghi dấu phát hành, kể cả
lần dựng từ repo trước khi CMS bật, nên lần phát hành đầu từ CMS vẫn có bản để quay về.

Đang phát hành, từ CMS hay chạy tay trên GitHub, thì chưa quay site chính về được (409 `release-running`): chờ xong, hoặc hủy run ở
link của nó rồi bấm lại. Lần phát hành chạy tay không có link trong CMS: hủy ở trang GitHub Actions. Khi GitHub không trả lời lúc bấm thì không có link và khóa giữ 30 phút; gấp thì owner chạy workflow
`Rollback` trên GitHub Actions với `target: production`. Lần quay về ghi `cancelled` (một lần phát hành chạy tay chen vào hàng đợi) thì bấm lại.
Workflow chỉ nhận bản nằm trong 10 deployment gần nhất của Cloudflare, mà mỗi lần quay về cũng là một deployment không có dấu mới,
nên bản cũ nhất trong danh sách có thể bị từ chối; chọn bản mới hơn. Danh sách
của site chính là `releases`, bản đang chạy là `live` của `build-status`; tiến độ xem ở `liveJob` (`kind` là `rollback`).

```gherkin
Given owner quay site chính về bản phát hành trước
When run rollback xong
Then site chính chạy bản trước, staging không đổi, tự đăng lên staging không tạm dừng
```

### R4. Thùng rác

"Đưa vào thùng rác" (menu chuột phải của panel Nội dung, và chi tiết media, đã có code), "Gỡ ảnh này" của ảnh hero và "Gỡ logo này" (vùng trên của Thuộc tính, đã có code) gọi `trash`; bản ghi cố định (trang chuẩn, dải công trình, menu, liên hệ) không có mục đó. Trước khi gọi, hộp thoại ghi tên bản ghi và, nếu là
bản ghi đang `published`, câu "Trang này sẽ biến mất khỏi staging ở lần dựng sau, và khỏi site chính ở lần phát hành
sau." Người xóa có nháp của bản đó thì hộp thoại nói nháp cũng mất. Đang mở bản đó thì workspace về trang chuẩn. Kết quả có `referencedBy` thì editor liệt kê chỗ bị ảnh hưởng (menu, dải công trình trang chủ). Các mã 409
(`in-use`, `home-projects-min`, `home-news-min`, `last-slide`, `pool-min`) hiện bằng một câu tiếng Việt nêu việc phải làm trước.

Panel Thùng rác (đã có code) đọc `list` với `status=trashed` mỗi lần hiện ra và sau mỗi lần xóa, khôi phục; liệt kê bản ghi `trashed` theo kiểu, mới xóa trước: tên, người xóa, ngày xóa, số ngày còn lại trong 30 ngày. "Khôi
phục" gọi `restore`, bản ghi về trạng thái trước khi xóa; về nháp vì vướng luật ([CMS R3](cms.md#r3-trạng-thái-và-thùng-rác)) thì ghi "Đã khôi phục, chưa đăng." kèm lỗi đầu tiên; 409 slug thì ghi "Link của bài này đã có bài khác dùng, đổi
link bài kia trước." Owner có thêm "Xóa hẳn": hộp thoại bắt gõ lại đúng tên bản ghi rồi mới gọi `purge`; site chính còn dùng ảnh đó thì bị từ chối bằng câu "Site chính còn dùng media này. Phát hành bản không còn nó trước." Nhân viên
không thấy nút đó.

```gherkin
Given nhân viên đưa một công trình đang có trong menu vào thùng rác
When lệnh trash xong
Then editor ghi "Công trình này đang có trong: Menu" và panel Thùng rác có nó với "còn 30 ngày"
When owner bấm Xóa hẳn và gõ sai tên
Then nút xác nhận vẫn mờ, không lệnh nào được gọi
```

### R5. Nhật ký

Panel Nhật ký đọc `audit-log`, mới nhất trước, tải thêm khi cuộn: giờ, người, lệnh bằng tiếng Việt ("Lưu", "Tạo",
"Đưa vào thùng rác", "Phát hành", "Quay về bản trước"…), tên bản ghi hiện nay (bấm để mở; đang trong thùng rác thì mở panel Thùng rác; đã xóa hẳn thì hiện định danh, không bấm được), kết quả. Dòng bị từ chối tô nhạt
kèm lý do bằng chữ, không hiện mã lỗi. Owner thấy mọi người và có bộ lọc theo người, theo lệnh; nhân viên chỉ thấy dòng của mình.

```gherkin
Given nhân viên mở panel Nhật ký
When danh sách tải xong
Then mọi dòng mang email của nhân viên đó, không có bộ lọc theo người
```

### R6. Tài khoản

Chỉ owner thấy phần Tài khoản của panel Cài đặt ([tài khoản CMS R4](cms-account.md#r4-cài-đặt-và-bố-cục); đọc `account-list`): email, vai trò, trạng thái, lần sửa cuối. "Thêm tài khoản" nhận
email rồi gọi `account-add` với vai trò nhân viên, vì CMS chỉ có một owner (owner 2026-11-29; server từ chối owner thứ hai bằng 409 `one-owner`); mỗi dòng có "Khóa" hoặc "Mở lại" (`account-update`) và "Đăng xuất người này khỏi mọi máy" (`account-signout`, hỏi lại trước, không khóa tài khoản; dòng của chính owner không có nút này, phần Cá nhân đã có "Đăng xuất khỏi mọi máy"; `revokePending` thì dòng ghi "Chưa thu hồi ở Cloudflare, đang thử lại", [tài khoản CMS R2](cms-account.md#r2-đá-phiên)); dòng nhân viên còn có "Xóa" (`account-delete`, hộp hỏi lại có số nháp sẽ mất, [tài khoản CMS R7](cms-account.md#r7-thêm-và-xóa-tài-khoản)).
502 (API Access lỗi) thì ghi "Chưa đổi được quyền đăng nhập, thử lại sau", danh sách không đổi. `accessSynced: false`
sau khi khóa thì dòng đó ghi "Đã khóa trong CMS, chưa gỡ được khỏi đăng nhập" kèm "Thử lại", còn cả sau khi tải lại trang (`accessDrift`). 409 owner cuối thì ghi
"Phải còn ít nhất một owner đang mở." Email chỉ nằm trong bảng `accounts`, `account_session`, `account_prefs`, `drafts`, các cột `created_by`, `updated_by` của `accounts` và `records`, `versions.saved_by`, `settings.access_drift` và nhật ký; panel Nội dung hiện email người sửa cuối trên mỗi dòng ([editor R2](cms-editor.md#r2-panel-nội-dung), owner 2026-11-28). Email đó nằm ở tooltip của dòng.

```gherkin
Given chỉ còn một owner đang mở
When owner đó bấm Khóa trên dòng của mình
Then lệnh trả 409, panel ghi "Phải còn ít nhất một owner đang mở", không dòng nào đổi
```

### R7. Cảnh báo vận hành

Owner thấy một dải cảnh báo dưới thanh trên khi `build-status` báo một trong các việc sau; mỗi dòng nêu việc cần làm
và tự mất khi hết nguyên nhân. Nhân viên chỉ thấy dòng đầu. Thứ chưa đọc được (chưa có file export, GitHub không trả lời, Cron chưa từng
chạy) thì không cảnh báo. Đã có code (`src/admin/app/Warnings.tsx`).

| Nguyên nhân | Chữ hiện |
| --- | --- |
| Lần dựng gần nhất lỗi | "Lần đưa lên staging gần nhất bị lỗi. Xem lý do." (mở panel Tình trạng site) |
| `dispatchError` có giá trị | "CMS chưa gọi được lần dựng, đang tự thử lại mỗi 5 phút." |
| `cronStale` (Cron không chạy quá 5 phút, [CMS R6](cms.md#r6-xuất-bản-và-rollback)) | "Cron của CMS không chạy từ <giờ>: lần lưu tự gọi dựng thay Cron. Kiểm tra Triggers của Worker." |
| Token GitHub còn dưới 14 ngày | "Token GitHub hết hạn ngày <ngày>. Tạo token mới và nhập lại secret." |
| File export D1 mới nhất quá 2 ngày | "Bản sao lưu gần nhất đã <n> ngày. Kiểm tra sao lưu." |
| `accessDrift` không rỗng | "Danh sách đăng nhập lệch với bảng tài khoản: <n> email." (mở panel Tài khoản) |

```gherkin
Given file export D1 mới nhất đã 3 ngày
When owner mở editor
Then dải cảnh báo có dòng sao lưu ghi "3 ngày"; nhân viên mở editor thì không thấy dòng đó
```

## Giao diện và dữ liệu

| Loại | Tên | Vai trò |
| --- | --- | --- |
| File | `src/admin/ops/Accounts.tsx` (Tài khoản); `src/admin/panels/Trash.tsx`, `Log.tsx`, `Status.tsx` (R1); `src/admin/ops/Release.tsx`, `Compare.tsx` (R2), `Rollback.tsx` (R3); `src/admin/app/Warnings.tsx` (R7) | R1 tới R7 |
| Lệnh | `build-status`, `rebuild`, `release`, `rollback`, `resume-publish`, `trash`, `restore`, `purge`, `audit-log`, `account-list`, `account-add`, `account-update` | [Dữ liệu CMS R7](cms-data.md#r7-bảng-lệnh-admin) |
| Workflow | `release.yml` với input `commit`, `snapshot_id`; `rollback.yml` với input `version_id`, `target` | R2, R3 |
| Data | Dấu phát hành `releases/<khóa>.json` trong bucket public | R1 tới R3 |

## UI

Theo [editor](cms-editor.md#ui). Nút chính trên thanh trên là Lưu; "Phát hành" là nút thường đứng sau nó và luôn qua hộp thoại; nút quay về bản trước và "Xóa
hẳn" mang màu cảnh báo và luôn qua hộp thoại xác nhận có chữ mô tả hậu quả.

## Kiểm tra

| R | Test hoặc command |
| --- | --- |
| R1 | `tests/admin/editor.e2e.mjs` (panel đổi theo `build-status` giả, Dựng lại), `node --test tests/admin/ops-panels.test.mjs` (từng câu trạng thái) |
| R7 | `node --test tests/admin/ops-panels.test.mjs` (từng nguyên nhân, theo vai trò), `tests/admin/editor.e2e.mjs` (hiện, mở panel, tự mất) |
| R2 | `node --test tests/worker/release.test.mjs` (từng mã theo thứ tự, hai kiểu, hai lần bấm cùng lúc, trạng thái, danh sách thay đổi), `tests/tooling/release-workflow.test.mjs`; `tests/admin/editor.e2e.mjs` (hộp thoại với câu trả lời giả: danh sách, 409, tiến độ, xong; panel So với site chính: bảng, mở bản ghi, Làm mới, staging đổi bản); cần: một lần phát hành thật ở task bật hẳn |
| R3 | `node --test tests/worker/rollback.test.mjs` (hai đích), `tests/tooling/release-workflow.test.mjs`; `tests/admin/editor.e2e.mjs` (quay staging về, tiếp tục đưa lên staging); cần: diễn tập rollback site chính ở task bật hẳn |
| R6 | `node tests/admin/accounts.e2e.mjs` (sau `pnpm cms:build`, tự chạy Worker local, lệnh giả trong trang): thêm, 502, khóa qua hộp thoại, `accessSynced: false` và Thử lại, owner cuối 409, mở lại, đăng xuất một người, xóa kèm số nháp sẽ mất, xóa bị từ chối thì dòng còn, không email trong `localStorage`, nhân viên không thấy panel |
| R4, R5 | `tests/admin/editor.e2e.mjs` (gỡ logo, gỡ ảnh hero cuối bị từ chối; đưa công trình vào thùng rác, khôi phục, xóa hẳn phải gõ đúng tên; nhật ký tải thêm, lọc theo việc, mở bản ghi; nhân viên không có bộ lọc), `node --test tests/admin/ops-panels.test.mjs tests/worker/records.test.mjs tests/worker/read-extras.test.mjs` (tên lệnh, lý do, ngày còn lại; `referencedBy`; tên trong nhật ký) |

## Gate còn mở

- Chưa code: lệnh và panel báo cáo tìm kiếm, theo spec con [Số liệu tìm kiếm trong CMS](cms-insights.md).
- Chưa code, theo [HUD staging](cms-staging-hud.md): bản staging khác bản site chính thêm ở thẻ nạp HUD và
  `staging-diff.json` (R2 bước 5); hộp thoại Phát
  hành và panel So với site chính dùng chung hàm `changesSince` (`src/worker/changes.ts`, đã có).
- Phát hành và rollback site chính chạm Cloudflare: task của phần 2 chạy sau gate owner duyệt như mọi task deploy.
- [#1858](https://github.com/advertruongthinh-code/TruongThinhWebsite/issues/1858) muốn GitHub đòi owner duyệt mọi lần deploy site chính. Đặt cho cả lần phát hành từ CMS thì nhân viên bấm xong vẫn phải chờ owner duyệt trên GitHub, trái R2 (owner 2026-12-26); owner chọn 2026-12-27: chỉ lượt `Release site` ngoài CMS chờ duyệt ([phát hành tĩnh R11](../shared/static-release.md#r11-phát-hành-demo-cloudflare)).
- Tới khi CMS bật hẳn, site chính vẫn phát hành bằng "ok phát hành" theo [phát hành tĩnh](../shared/static-release.md).
- `release.yml` đã nhận `commit`, `snapshot_id` của R2, ghi dấu phát hành và gọi dựng lại staging ([dữ liệu CMS R6](cms-data.md#r6-đường-dựng-trong-ci)); lệnh `release`, `release-changes`, `rollback` hai đích và trạng thái phát hành của `build-status` đã có, giao diện cũng đã có (R2, R3).
