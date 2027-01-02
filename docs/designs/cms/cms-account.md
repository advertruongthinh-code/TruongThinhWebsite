---
title: CMS tài khoản, phiên và cài đặt
status: live
source:
  - src/db/migrations/0003_account_settings.sql
  - src/worker/session.ts
  - src/worker/commands/account-signout.ts
  - src/worker/commands/account-delete.ts
  - src/worker/commands/claim.ts
  - src/worker/commands/presence.ts
  - src/worker/commands/prefs-set.ts
  - src/worker/commands/draft-put.ts
  - src/worker/commands/draft-delete.ts
  - src/worker/commands/draft-list.ts
  - src/admin/app/session.ts
  - src/admin/app/account.ts
  - src/admin/app/prefs.ts
  - src/admin/app/draft-sync.ts
  - src/admin/panels/Drafts.tsx
  - src/admin/panels/settings/**
tests:
  - tests/admin/session.test.mjs
  - tests/admin/prefs.test.mjs
  - tests/admin/draft-sync.test.mjs
  - tests/worker/account-settings.test.mjs
  - tests/worker/accounts.test.mjs
  - tests/worker/auth.test.mjs
updated: 2026-12-28
---

# CMS tài khoản, phiên và cài đặt

## Mục đích

Đăng xuất, đá phiên, mỗi tài khoản một nơi sửa một lúc, và cài đặt, bố cục, nháp lưu theo tài khoản trên server, cộng
bảng phím tắt chung của editor (owner duyệt 2026-11-29, card trong frontmatter), và xóa tài khoản (R7, owner duyệt
2026-11-29 17:54 ICT). Hợp đồng
từng lệnh nằm ở [dữ liệu CMS R7](cms-data.md#r7-bảng-lệnh-admin); dock ở [cms-dock](cms-dock.md), khung editor ở
[editor R1](cms-editor.md#r1-khung-làm-việc). Không lệnh nào ở đây dùng AI ([CMS](cms.md)).

## Hành vi

### R1. Đăng xuất

Có code ở `src/admin/app/session.ts`. Đáy mép trái có nút bánh răng (mở Cài đặt) và dưới cùng là nút Đăng xuất, có chữ khi mép mở và chỉ có icon khi mép ở dải; rê chuột hiện
"Đăng xuất (email)"; nút tròn Tài khoản bị bỏ. Đăng xuất máy này không cần lệnh Worker: gửi nốt nháp và bố cục đang chờ (tối đa
10 giây cho cả hai), xóa mọi khóa `tt-cms-*` trong `localStorage` và `sessionStorage` trừ nháp không thuộc tài khoản này, rồi điều hướng tới
`/cdn-cgi/access/logout?returnTo=<gốc CMS>`. Còn nháp chưa lên server (R5) thì hỏi "Còn N nháp chưa lên server. Đăng
xuất bây giờ sẽ mất phần đó." với "Ở lại" và "Vẫn đăng xuất". Phiên staging trên trình duyệt đó cũng hết, vì Access dùng
chung một phiên. N chỉ đếm nháp chưa lên server, và đếm sau khi gửi xong vì trang vẫn sửa được trong lúc chờ. Bị đăng xuất vì `moved` (R3) hoặc `signed-out` (R2) thì giữ nguyên các khóa `tt-cms-draft:*`, chỉ xóa khóa còn lại
của CMS; khóa nháp có `accountKey` (R5), nên người đăng nhập sau trên trình duyệt đó không thấy và không xóa được nháp chưa lên server của người trước.
Lúc trang rời đi thì xóa thêm một lần, vì lần lưu trả lời muộn có thể ghi lại nháp; bấm Back về trang CMS cũ thì trang tải lại từ đầu, không hiện
lại nội dung cũ. Trang sau đăng xuất là trang đăng nhập Access (Google, mã PIN gửi qua email dự phòng) `[CẦN LÀM RÕ: returnTo có dẫn về trang đăng nhập
không; bước 0 của PR 2 kiểm]`. Phiên Access hết hạn vẫn tới client dạng chuyển hướng như hiện nay, không phải 401.

```gherkin
Given mất mạng, owner sửa thêm bài A, đầu panel Chưa lưu và tab bài A báo "Nháp chưa đồng bộ"
When bấm nút Đăng xuất
Then hộp thoại "Còn 1 nháp chưa lên server..." hiện ra
And bấm "Ở lại" thì giữ nguyên; có mạng lại thì nháp tự gửi và cả hai chỗ đổi sang "Nháp đã lên server"
```

### R2. Đá phiên

Server có code (`account-signout.ts`, `session.ts`), nút "Đăng xuất khỏi mọi máy" của chính mình có code (`src/admin/panels/settings/`), nút ở từng dòng người dùng có ở `src/admin/ops/Accounts.tsx`. Lệnh `account-signout` `{ email }`: owner gọi cho mọi email, nhân viên
chỉ cho chính mình (người khác thì 403 `role`), email không có trong `accounts` thì 404. Cùng một batch ghi
`account_session.signed_out_before` bằng giờ hiện tại (giây Unix), xóa `active_client`, đặt `revoke_pending = 1` và
một dòng nhật ký; sau batch gọi Cloudflare `POST /accounts/{account_id}/access/organizations/revoke_user` với `{ email }`
(thời gian chờ 10 giây, thành công là HTTP 200 kèm `success: true`), thành công thì `revoke_pending = 0`, lỗi thì thêm
dòng `access-not-synced` như `account-update`. Lệnh trả `{ accessSynced }`. Không khóa tài khoản.

Hai lớp: `requireActor` đọc mốc trong cùng câu SELECT với `accounts` (`LEFT JOIN account_session`); tài khoản bị khóa vẫn
403 trước, rồi JWT có `iat` không phải số nguyên hoặc `iat < signed_out_before` thì router trả 401 `{ error:
"signed-out" }`, không ghi nhật ký; JWT cấp trong cùng giây với mốc vẫn qua. Service token bỏ qua bước này; đăng nhập
dev (`localDevAdmin`) bỏ qua JWT và mốc nhưng vẫn đọc `account_session`. Lớp Cloudflare thu hồi phiên thật để máy kia
phải đăng nhập lại (đã kiểm trên CMS thật 2026-11-29: sau `account-signout` lệnh kế tiếp 401 `signed-out`, tải lại trang
về trang đăng nhập Access có `redirect_url` về CMS, staging cũng phải đăng nhập lại). Cron mỗi phút ([CMS](cms.md)) thêm việc ở các phút chia hết cho 5
(trừ phút của việc hằng ngày): gọi lại `revoke_user` cho dòng `revoke_pending = 1` có mốc cũ hơn 60 giây và mới hơn 24
giờ; thành công thì `revoke_pending = 0` và một dòng nhật ký email `cron`, lệnh `access-synced`, `detail` là email bị đá.
Lần thử lại thành công thu hồi cả phiên đăng nhập lại sau mốc, nên cảnh báo ghi "Khi thu hồi xong, mọi máy phải đăng
nhập lại". Token `ACCESS_API_TOKEN` thêm quyền "Access: Organizations Revoke" qua `pnpm token:roll cms-access`, không tạo token
thứ hai. Bấm "Đăng xuất khỏi mọi máy" thì máy này gửi nốt bố cục và nháp, gọi lệnh, rồi đăng xuất và giữ các khóa nháp trên máy
(agent đề xuất; còn nháp chưa lên server thì hộp xác nhận thêm "N nháp chưa lên server vẫn ở máy này, chỉ thấy lại khi đăng nhập đúng tài khoản này trên máy này."); lệnh lỗi thì hiện "Chưa đăng xuất được các máy. Thử lại sau." và ở lại. Client nhận 401 `signed-out` thì điều hướng tới trang logout như R1, không hỏi (đã có code).

```gherkin
Given owner đăng nhập CMS trên laptop A và PC B
When trên PC B owner bấm "Đăng xuất khỏi mọi máy" ở Cài đặt, phần Cá nhân, và xác nhận
Then lệnh kế tiếp từ laptop A bị từ chối và laptop A về trang đăng nhập, chỉ vào lại khi đăng nhập lại bằng Google hoặc mã PIN
And Nhật ký có dòng đá phiên, và PC B cũng về trang đăng nhập

Given như trên nhưng API Cloudflare trả lỗi
When owner bấm "Đăng xuất khỏi mọi máy"
Then phiên cũ của laptop A vẫn bị CMS từ chối
And phần Tài khoản hiện "Chưa thu hồi ở Cloudflare, đang thử lại" tới khi Cron thử lại thành công
When quá 24 giờ mà chưa thu hồi được
Then dòng đó đổi thành "Chưa thu hồi được ở Cloudflare." kèm nút "Thử lại"

Given nhân viên X đang mở CMS
When owner bấm "Đăng xuất người này khỏi mọi máy" ở dòng X và xác nhận
Then lệnh kế tiếp của X bị từ chối, X về trang đăng nhập, tài khoản X vẫn hoạt động và Nhật ký ghi owner đá phiên X
```

### R3. Một nơi sửa một lúc

Có code: server ở `claim.ts`, `presence.ts`, kiểm ở `router.ts`; client ở `src/admin/app/session.ts`. Một nơi là một trang CMS đang mở, có `clientId`
(`crypto.randomUUID()`) trong `sessionStorage` `tt-cms-client`, gửi bằng header `X-CMS-Client` ở mọi lệnh; tab nhân bản dò bằng
`BroadcastChannel` và tạo id mới; cửa sổ tách ra (R4) dùng cùng id. Nơi đang giữ là `account_session.active_client`,
còn sống khi `active_at` cách hiện tại dưới 180 giây. `whoami` trả `active: { mine, free, at }`; `mine` hoặc `free` thì
trang gọi `claim` ngay (`whoami` và `claim` quá 20 giây không trả lời thì báo chưa kết nối được), còn lại hỏi "CMS đang mở ở nơi khác. Dùng ở đây?" (bấm "Không" thì không mở dock, chỉ còn dòng
"CMS đang mở ở nơi khác" và nút "Dùng ở đây"). `claim` ghi nơi giữ, chỉ ghi nhật ký khi lấy chỗ từ nơi khác còn sống,
rồi trang tải lại bản ghi, nháp và bố cục. Nơi đang giữ gọi `presence` mỗi 60 giây kể cả khi trang ẩn hoặc thu nhỏ, và khi
cửa sổ được focus lại (có bản ghi đang mở thì theo [nhịp của báo người đang sửa](cms-presence.md#r2-nhịp-hỏi-và-thời-hạn-thông-báo)); trường `watch` theo [báo người đang sửa](cms-presence.md#r1-ai-đang-sửa-bản-ghi-nào), trường lạ khác trong body bị bỏ qua.

Router kiểm sau rate limit, trước vai trò: header sai dạng thì 400 `client`; lệnh POST khi nơi giữ khác header thì 409 `moved`,
kể cả khi nơi giữ đã im quá 180 giây (trang vừa ngủ dậy phải `claim` trước khi ghi), có ghi nhật ký (không áp cho `claim`, `presence`, `account-signout`, `media-search`); `claim`, `presence` thiếu header thì 400 `client`. Lệnh khác thiếu header thì cho qua:
hai trang tạm `records.*`, `status.*` không gửi header và router không biết lệnh đến từ trang nào; xóa hai trang đó thì bỏ quy tắc này. Nơi cũ bị thay (owner 2026-11-29) thì tự đăng
xuất: hiện "CMS đã mở ở nơi khác, máy này đăng xuất" khoảng 3 giây rồi làm bước xóa khóa và điều hướng của R1, không hỏi
về nháp, không có chế độ chỉ xem; phần sửa vài giây cuối chưa lên server vẫn ở máy đó, đăng nhập lại đúng tài khoản sẽ thấy (owner 2026-12-26). Nơi thay là một tab khác của cùng trình duyệt
thì tab cũ không đăng xuất, vì hai tab chung một phiên Access và tab mới sẽ bị đăng xuất theo: tab cũ bỏ dock, chỉ còn dòng
"CMS đang mở ở nơi khác" và nút "Dùng ở đây"; tab mới báo cho nó qua `BroadcastChannel` (owner 2026-12-26). Các tab của một trình duyệt gửi `claim` lần lượt (`navigator.locks`), nên tab
được báo cuối đúng là tab server ghi nhận. Nơi cũ đã đóng hoặc máy đã ngủ quá 3
phút thì trang mới tự nhận, không hỏi. Không có khóa từng bài: hai tài khoản mở cùng một bài thì cả hai sửa được, người lưu sau
được hỏi giữ bản nào ([CMS R4](cms.md#r4-phiên-bản-xung-đột-và-nhật-ký)) (owner 2026-12-14).

```gherkin
Given CMS đang mở ở một tab, có nháp trên máy
When nhân bản tab đó rồi bấm "Dùng ở đây" ở tab mới
Then tab mới mở CMS với nháp đó, tab cũ chỉ còn "CMS đang mở ở nơi khác" và nút "Dùng ở đây", không tab nào bị đăng xuất

Given owner đang sửa bài News A trên PC B, hai tab mở, mép phải thu, giao diện tối, nháp đã lên server
When mở CMS trên PC C và chọn "Dùng ở đây"
Then PC C hiện đúng hai tab, mép phải thu, giao diện tối, bài A có chấm chưa lưu và đúng nội dung nháp
And chậm nhất 60 giây hoặc khi PC B được focus lại, PC B hiện "CMS đã mở ở nơi khác, máy này đăng xuất" và về trang đăng nhập

Given owner đóng trình duyệt trên PC B lúc tối
When sáng hôm sau mở CMS trên PC B hoặc PC C
Then CMS mở thẳng, không hỏi "Dùng ở đây?"
```

### R4. Cài đặt và bố cục

Có code: server ở `prefs-set.ts`, `whoami.ts`; client ở `src/admin/app/prefs.ts` (lịch lưu) và `src/admin/panels/settings/`. Panel Cài đặt là panel chính trong workspace, thay tab Tài khoản,
gồm năm phần. Phần cuối, Giới thiệu, ở [số phiên bản](../shared/versioning.md). Cá nhân: email, vai trò, giao diện sáng, tối hoặc theo hệ thống ([editor R10](cms-editor.md#r10-giao-diện-sáng-tối-hoặc-theo-hệ-thống)),
danh sách bố cục có tên, "Đăng xuất khỏi mọi máy" (xác nhận "Mọi máy, kể cả máy này, phải đăng nhập lại. Staging trên
các máy đó cũng đăng xuất."; xong thì máy này làm như R1). Tài khoản (chỉ owner): nội dung của
[editor vận hành R6](cms-editor-ops.md#r6-tài-khoản), mỗi dòng thêm "Đăng xuất người này khỏi mọi máy" và cảnh báo khi
`revokePending`. Phím tắt: bảng R6 có ô tìm theo tên lệnh hoặc phím. Profile màn hình:
[canvas R8](cms-viewports.md#r8-profile-màn-hình).

`account_prefs` giữ `theme`, `workspace` (bố cục đang dùng) và `layouts` (bố cục có tên); `prefs-set` thay nguyên giá
trị của khóa có trong body. Bố cục đang dùng gồm tab đang mở, cách chia workspace, cỡ mép và nhóm, canvas của từng loại nội dung (ngôn ngữ và chế độ
không lưu, [canvas R7](cms-viewports.md#r7-thanh-viewport-và-mở-viewport-thành-panel-riêng)); dạng lưu và luật đọc ở [bố cục CMS R14](cms-layout.md#r14-bố-cục-mặc-định-và-lưu); tự lưu 3 giây sau
thay đổi cuối khi khác lần gửi trước, gửi nốt khi trang ẩn và lúc `pagehide`; mọi lần gửi dùng `fetch` `keepalive` khi body dưới
60.000 byte; lần gửi nốt chồng lên lần đang gửi thì gửi lại một lần sau 3 giây nếu trang còn mở; bố cục lúc mở trang không lưu tới khi người dùng đổi gì, trừ lần đầu dùng CMS; trang đã mất chỗ (R3) thì không gửi nữa, kể cả lúc rời trang. Lần lưu lỗi hay về muộn không đổi bố cục trên màn hình và
không hiện trang chặn; phần đó gửi lại ở lần lưu sau. Khác major.minor dockview thì dùng Mặc định. Bố cục có tên (tối đa 20, tên trim 1 tới 40 ký tự, không trùng
không phân biệt hoa thường, khác "Mặc định") chỉ giữ khung: panel phụ ở mép nào, thứ tự, mở hay thu, cỡ mép;
áp không đóng tab. Lưu trùng tên có sẵn thì nút thành "Ghi đè"; danh sách trên màn hình chỉ đổi khi server đã nhận
(agent đề xuất). "Mặc định" luôn đứng đầu, không sửa và không xóa được; khung sai hoặc thiếu panel
thì panel về mép mặc định; cửa sổ dưới 1024px vẫn mở mép bên ở dạng thu ([dock R3](cms-dock.md#r3-mở-thu-và-đổi-cỡ-nhóm-mép)).
Theme: `index.html` vẫn áp `tt-cms-theme` trước lần vẽ đầu, giá trị server thắng khi `whoami` về; chưa có dòng cài đặt
thì client gửi giao diện đang dùng lên. Bố cục và nháp cũ trong `localStorage` không chuyển lên server: lần đầu sau PR 3
bố cục về Mặc định, và owner Lưu hoặc bỏ hết nháp trước khi PR 3 lên production (owner 2026-11-29).

Panel chính tách được ra cửa sổ trình duyệt riêng (chuột phải tab, "Mở thành cửa sổ riêng", mở `/admin/preview.html` cùng host theo
[bố cục CMS R12](cms-layout.md#r12-cửa-sổ-rời)); đóng cửa sổ hoặc tải lại CMS thì panel về chỗ cũ. Workspace trống hiện watermark logo mờ và "Chọn một trang ở
panel Nội dung để mở"; tải lại vẫn trống; chỉ lần đầu tài khoản dùng CMS (`firstUse`) mới tự mở Trang chủ.

```gherkin
Given owner kéo Chưa lưu lên đầu mép trái và chia mép phải thành hai nhóm
When ở Cài đặt, phần Cá nhân, bấm "Lưu thành...", đặt tên "Viết bài", rồi chọn "Mặc định", rồi chọn lại "Viết bài"
Then chọn "Mặc định" đưa panel phụ về chỗ gốc, các tab trang vẫn mở
And chọn "Viết bài" đưa khung về như đã lưu
```

### R5. Nháp trên server

Có code: server ở `draft-put.ts`, `draft-delete.ts`, `draft-list.ts`, `get`, `save`, `purge`; client ở `src/admin/app/draft-sync.ts`. Mỗi người một nháp cho mỗi bản ghi trong bảng `drafts` (tối đa 100
nháp mỗi người, không tính bản ghi trong thùng rác; đủ rồi thì nháp mới chỉ ở trên máy và nhãn của nó ghi "Đã đủ 100 bài chưa lưu, hãy Lưu hoặc bỏ bớt"); thay [editor R8](cms-editor.md#r8-nháp-lưu-và-xung-đột) ở chỗ nháp chỉ nằm trên máy. Mỗi thay đổi ghi
`localStorage` `tt-cms-draft:<accountKey>:<kiểu>:<id>` ngay (kèm `rev` và cờ `dirty`), rồi `draft-put` 3 giây sau khi
ngừng sửa và chậm nhất 30 giây một lần; lỗi mạng, 429, 503 thì thử lại sau 10, 30, 60 giây và khi trình duyệt báo
`online`; trang ẩn thì gửi nốt. `accountKey` là 16 ký tự hex đầu của SHA-256 email, không phải bí mật; client chỉ đọc
khóa của tài khoản đang đăng nhập và xóa bản sao không `dirty` của tài khoản khác. Đầu panel Chưa lưu và tab bản ghi (mô tả của tab; chấm rỗng khi chưa lên
server) báo "Nháp đã lên server" hoặc "Nháp chưa đồng bộ"; 413 thì báo "Nháp quá lớn để lên server, hãy Lưu", giữ nháp trên máy và chỉ gửi lại khi nháp nhỏ hơn.
Trang mất chỗ (R3) hoặc đang đăng xuất thôi ghi nháp, cả trên máy lẫn lên server. Nháp trên 60.000 byte có thể không gửi kịp khi đóng tab; bản trên máy vẫn `dirty` và lên server ở lần mở CMS sau
trên máy đó. Nháp khóa cũ `tt-cms-draft:<kiểu>:<id>` nằm yên trên máy: không hiện, không gửi, không bị xóa kể cả khi đăng xuất.

`draft-put` so và ghi theo `rev`: nháp mới gửi `rev = 0`, mỗi lần ghi tăng 1; `rev` lệch thì 409 `stale` kèm `rev` của
server, không ghi nhật ký. Worker không parse body (D1 kiểm `json_valid`). Mở bản ghi: bản trên máy không `dirty` thì dùng
bản server; `dirty` và server còn đúng `rev` thì dùng bản trên máy và gửi lên; `rev` đã khác thì hỏi "Giữ bản trên máy
này" hay "Lấy bản trên server", không ghi đè mà không hỏi; chưa chọn thì không gửi nháp và không Lưu. Mỗi lần gửi kèm một mã `put`, nên bản server do chính máy này gửi mà mất câu trả lời thì không hỏi. Mỗi bản ghi chỉ một `draft-put` đang gửi; Lưu hủy lần chờ, đợi
lần đang gửi xong rồi mới `save`. `save` thành công xóa nháp của người gọi trong cùng batch, 409 `version` thì giữ; `save` và `draft-delete` gửi kèm `draft` `{ rev, puts }` mà trang đang biết và chỉ xóa đúng nháp đó, nên lệnh tới muộn không xóa nháp mới hơn;
`purge` xóa nháp của mọi người cho bản ghi đó. "Bỏ thay đổi", "Lấy bản mới" và hoàn tác hết gọi `draft-delete` hoặc `draft-put`
tương ứng; "Bỏ thay đổi" gửi ngay; bỏ lúc mất mạng thì `localStorage` giữ dấu đã bỏ (chỉ `rev`, không có nội dung) và trang mở sau gửi tiếp, trừ khi nơi khác đã ghi nháp mới hơn: khi đó nháp mới hơn được giữ. Panel Chưa lưu đọc `draft-list` cộng nháp chưa lên server của máy này. Sự kiện `storage` giữa hai tab bị bỏ vì mỗi lúc một nơi sửa (R3).

```gherkin
Given owner sửa bài A, nháp đã lên server với rev 3
When nơi khác của cùng tài khoản đã ghi rev 4 rồi owner mở lại bài A ở máy có bản dirty dựa trên rev 3
Then hộp thoại hỏi "Giữ bản trên máy này" hoặc "Lấy bản trên server" và không bản nào bị ghi đè trước khi chọn
```

### R6. Phím tắt

Bảng đang chạy là [bảng phím](cms-keymap.md#r2-bảng-phím), gom ở `src/admin/app/keymap.ts` (khung xem trước chuyển phím lên bảng này theo [luật chung](cms-keymap.md#r1-luật-chung), ở `src/admin/overlay.js`); phần Phím tắt của Cài đặt là `src/admin/app/Shortcuts.tsx`. Bảng dưới đây là bản đầu. Một bảng phím duy nhất cho cả CMS (bảng của kế hoạch React từ bước B3a), mỗi dòng `{ command, keys,
label, when }`; nút ghi `title` "Tên (phím)", phần Phím tắt của Cài đặt đọc bảng, một bộ nghe phím gắn ở trang chính và
mỗi cửa sổ tách. Owner 2026-11-29 thay quyết định "Không thêm phím tắt cho mép" (cms-dock, 2026-11-28). Menu Bảng bị bỏ
(task I2); hoàn tác, làm lại bố cục chỉ qua phím.

| Lệnh | Phím | Khi nào |
| --- | --- | --- |
| Hoàn tác nội dung | Ctrl+Z | Đang sửa bản ghi |
| Lưu | Ctrl+S (chặn hộp thoại "Lưu trang" của trình duyệt) | Tab bản ghi đang chọn |
| Đổi thứ tự dòng | Alt+mũi tên lên, xuống | Panel Nội dung |
| Zoom xem trước | Ctrl+lăn chuột | Trên bản xem trước |
| Hoàn tác, làm lại bố cục | Ctrl+Alt+Z, Ctrl+Alt+Y | Mọi lúc |
| Ghim, bỏ ghim tab | Ctrl+Shift+Enter | Tab panel chính |
| Thu mở mép trái, phải | Ctrl+B, Ctrl+Alt+B | Mọi lúc |
| Mở Cài đặt | Ctrl+, | Mọi lúc |
| Đóng tab đang chọn | Ctrl+Alt+W | Tab panel chính |

Phím nào Chrome không cho trang chặn thì đổi trước khi chốt PR 3 `[CẦN LÀM RÕ: Ctrl+B, Ctrl+S, Ctrl+, trên
Chrome; Playwright kiểm ở PR 3]`. Ctrl+Alt+W thay Ctrl+W vì Ctrl+W nhiều khả năng bị Chrome giữ (suy luận, chưa kiểm).

```gherkin
Given đang sửa bài A, mép trái mở
When bấm Ctrl+B, rồi Ctrl+S, rồi mở Cài đặt, phần Phím tắt, gõ "lưu"
Then mép trái thu, bài A được lưu như khi bấm nút Lưu
And danh sách còn dòng "Lưu" với phím "Ctrl+S", và rê chuột lên nút Lưu hiện "Lưu (Ctrl+S)"
```

### R7. Thêm và xóa tài khoản

Có code: server ở `account-delete.ts`, `account-list` kèm `drafts`; nút ở `src/admin/ops/Accounts.tsx`. Owner duyệt 2026-11-29 17:54
ICT. Thêm giữ như [cms-editor-ops R6](cms-editor-ops.md#r6-tài-khoản): gõ email, người đó thành nhân viên, email phải đúng
dạng và không trùng (400 `shape`, 409 `exists`). Người vừa thêm đăng nhập bằng Google ngay, không cần mã PIN; PIN vẫn là
đường dự phòng (thread đăng nhập Google đưa app Google sang chế độ chính thức).

Chỉ owner xóa được, và chỉ dòng nhân viên, đang mở hay đã khóa; dòng owner không có nút Xóa (409 `owner`), email lạ 404.
Lệnh `account-delete` `{ email }`: bỏ email khỏi policy Access trước (lỗi thì 502 `access`, D1 không đổi, bấm Xóa lại), rồi một batch
xóa dòng `accounts`, `account_session`, `account_prefs`, `drafts` của email đó và ghi một dòng nhật ký; Worker từ chối
người đó (403) ngay từ lệnh kế tiếp. Sau batch gọi `revoke_user` như R2; lỗi thì trả `accessSynced: false` và thêm dòng
`access-not-synced`, không thử lại vì tài khoản đã hết (policy không còn email, Worker vẫn chặn). Lịch sử giữ email dạng
chữ: `created_by`, `updated_by`, `versions.saved_by`, nhật ký. Thêm lại đúng email đó là một tài khoản mới, trống:
`account-add` xóa cài đặt, nháp còn sót và đặt mốc đá phiên bằng giờ thêm, nên JWT cũ không dùng lại được. Xóa hai lần cùng
lúc thì lần sau 404.

Nút Xóa mở hộp "Xóa tài khoản <email>? Không hoàn tác được. Còn N nháp chưa lưu của người này sẽ mất." (N là `drafts`
của dòng trong `account-list`; N = 0 thì bỏ câu sau) với "Hủy" và nút đỏ "Xóa"; không bắt gõ lại email.

```gherkin
Given nhân viên X đang mở CMS và có 2 nháp trên server
When owner bấm "Xóa" ở dòng X và xác nhận
Then dòng X biến mất khỏi phần Tài khoản, lệnh kế tiếp của X bị từ chối và nháp, cài đặt của X bị xóa
And Nhật ký ghi owner xóa X, các bài X từng sửa vẫn hiện email X là người sửa cuối

Given X vừa bị xóa
When owner thêm lại email X
Then X là nhân viên mới, chưa có nháp, cài đặt hay bố cục nào
```

## Giao diện và dữ liệu

| Loại | Tên | Vai trò |
| --- | --- | --- |
| Bảng D1 | `account_session`, `account_prefs`, `drafts` | Mốc đá phiên, nơi giữ; cài đặt và bố cục; nháp ([dữ liệu CMS R1](cms-data.md#r1-bảng-d1)) |
| Lệnh | `account-signout`, `account-delete`, `claim`, `presence`, `prefs-set`, `draft-put`, `draft-delete`, `draft-list`; thêm trường cho `whoami`, `get`, `account-list` | [Dữ liệu CMS R7](cms-data.md#r7-bảng-lệnh-admin) |
| Header | `X-CMS-Client` | `clientId` của nơi gửi (R3) |
| Storage | `sessionStorage` `tt-cms-client` (`clientId`); `localStorage` `tt-cms-draft:<accountKey>:<kiểu>:<id>`, `tt-cms-theme` (bộ đệm), `tt-cms-crop-plain` ([khung crop](cms-editor-media.md#r4-khung-crop)); đăng xuất thì xóa | R3, R5, R4 |
| Biến và token | `ACCESS_API_TOKEN` thêm quyền thu hồi; `pnpm token:roll cms-access` | R2 |

## UI

Theo [CMS UI](cms.md#ui) và [editor](cms-editor.md#ui); bánh răng, Đăng xuất và panel Cài đặt dùng `editor.css`, không
dùng token Design System. Ảnh 1440px cho owner duyệt trước khi bỏ draft PR 3.

## Kiểm tra

| R | Test hoặc command |
| --- | --- |
| R2 | `tests/worker/auth.test.mjs` (không có `iat` khi đã đá phiên thì 401, `iat` trước mốc 401, bằng mốc qua, khóa vẫn 403, dev bỏ qua); `tests/worker/accounts.test.mjs` (`account-signout` theo vai trò, 404, URL và body thu hồi, lỗi Cloudflare, Cron thử lại); `tests/tooling/tokens.test.mjs` (đủ hai nhóm quyền) |
| R7 | `tests/worker/accounts.test.mjs` (`account-delete` xóa khỏi Access và D1 cùng phiên, cài đặt, nháp; nhật ký còn email; nhân viên đã khóa; xóa hai lần thì 404; thêm lại ngay và trống, có mốc đá phiên; owner 409, 404, 400, Access lỗi 502 không đổi gì, revoke lỗi vẫn xóa; `account-list` đếm `drafts`); `tests/worker/auth.test.mjs` (tài khoản bị xóa 403 ngay, JWT cũ sau khi thêm lại 401); `tests/admin/accounts.e2e.mjs` (hộp hỏi, xóa, bị từ chối) |
| R3, R4, R5 | `tests/worker/account-settings.test.mjs` (thiếu header cho qua, header sai 400, 409 `moved` có nhật ký, hết hạn 180 giây thì nhận chỗ được mà chưa ghi được, `prefs-set` từng phần, giới hạn đúng và vượt một đơn vị, `quiet` khi 429, `draft-put` 409 `stale`, `limit`, 404, nháp riêng từng người, `save` và `purge` xóa nháp) |
| R1, R2, R3 | `tests/admin/session.test.mjs` (`BroadcastChannel` và đồng hồ giả: tab nhân bản nhận id mới, `claim` theo `whoami.active`, `presence` 60 giây và khi focus, `moved` rồi đăng xuất sau 3 giây và giữ nháp, tab cùng trình duyệt không đăng xuất, hai tab mở cùng lúc, `claim` lỗi, xóa thêm lần nữa khi trang rời đi, header và ba lý do mất phiên của `api.js`); `tests/admin/editor.e2e.mjs` (tab thứ hai và máy thứ hai cùng tài khoản, hỏi trước khi mất nháp, xóa khóa, "Đăng xuất khỏi mọi máy") |
| R4 | `tests/admin/prefs.test.mjs` (đồng hồ giả: 3 giây, chỉ gửi giá trị đã đổi, gửi nốt và `keepalive`, lỗi thì gửi lại, hai lần gửi chồng nhau, mất chỗ thì thôi gửi); `tests/admin/layouts.test.mjs` (hai lần đổi bố cục có tên liền nhau); `tests/admin/dock-model.test.mjs` (khung của bố cục có tên); `tests/admin/editor.e2e.mjs` (bố cục và giao diện về từ server, lưu, ghi đè, áp, xóa bố cục có tên, lưu lỗi không hiện trang chặn, trang mất chỗ không ghi đè) |
| R5 | `tests/admin/draft-sync.test.mjs` (đồng hồ và server giả: 3 giây, 30 giây, thử lại 10, 30, 60 giây, 413, `keepalive`; `put`, Lưu, Bỏ nháp, mở bài khác chồng nhau, bỏ nháp lúc mất mạng rồi tải lại; hai bản nháp; mất câu trả lời; mất chỗ; đăng xuất; tài khoản khác và khóa cũ; 400 thứ tự ngẫu nhiên không mất chữ; một ca trên Worker thật); `tests/admin/editor.e2e.mjs` (trình duyệt mới cùng tài khoản thấy nháp, hộp hai bản nháp, focus sau "Bỏ nháp") |
| R4 tới R7 | cần: phím trên Chrome |
| Không dùng AI | `rg -n "anthropic\|openai\|ai\.run" src/worker/commands` không có kết quả trong các lệnh của spec này |

## Gate còn mở

- Phím Chrome chưa kiểm (PR 3).
