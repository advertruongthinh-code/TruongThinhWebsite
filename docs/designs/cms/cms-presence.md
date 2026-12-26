---
title: CMS báo người khác đang sửa
status: live
source:
  - src/worker/commands/presence.ts
  - src/admin/app/presence.ts
  - src/admin/app/PresenceSlot.tsx
tests:
  - tests/worker/presence.test.mjs
  - tests/admin/presence.test.mjs
  - tests/admin/presence.e2e.mjs
updated: 2026-12-26
---

# CMS báo người khác đang sửa

## Mục đích

CMS chỉ có kiểu làm một mình (owner 2026-12-14: bỏ phòng làm việc nhóm, chủ phòng, khóa theo ô). Hai người vẫn có thể
sửa cùng một bản ghi. Spec này báo cho người đang mở bản ghi biết có người khác đang sửa nó, thay vì đợi tới lúc lưu
(owner 2026-12-14: phải báo ngay khi một tài nguyên đang bị phiên khác sửa). Thông báo không khóa gì và không chặn sửa.

Ranh giới:

- Phát hiện tranh chấp lúc lưu giữ nguyên: so `version` ở [CMS R4](cms.md#r4-phiên-bản-xung-đột-và-nhật-ký), hộp
  thoại xung đột ở [editor R8](cms-editor.md#r8-nháp-lưu-và-xung-đột).
- Thông báo chỉ giữa hai tài khoản khác nhau. Cùng một tài khoản mở ở nơi thứ hai thì theo luật một nơi sửa một lúc
  của [tài khoản CMS R3](cms-account.md#r3-một-nơi-sửa-một-lúc).
- Spec này đọc thứ đã có: nháp theo từng người trong bảng `drafts` ([tài khoản CMS R5](cms-account.md#r5-nháp-trên-server)),
  độ sống của phiên trong `account_session.active_at` ([tài khoản CMS R3](cms-account.md#r3-một-nơi-sửa-một-lúc)) và
  `version` của bản ghi. Không thêm bảng, không thêm cột, không migration.
- Người kia chỉ hiện khi nháp của họ lên được server. `draft-put` của họ lỗi (mất mạng, nháp quá lớn, đủ 100 nháp) thì
  người đang xem không thấy họ; lúc lưu vẫn có hộp thoại xung đột.

Mockup: [Mockup CMS mới](https://claude.ai/artifact/BptRPvyAKD48jRkpevs1kv), màn Editor.

## Hành vi

### R1. Ai đang sửa bản ghi nào

Tài khoản B **đang sửa** bản ghi X khi cả hai điều sau cùng đúng:

- B có một dòng trong `drafts` cho X với `updated_at` trong 30 phút gần nhất. Giới hạn này để một nháp bỏ quên nhiều
  ngày không bị báo là đang sửa.
- Phiên của B còn sống theo [tài khoản CMS R3](cms-account.md#r3-một-nơi-sửa-một-lúc).

Không có mức "đang mở": owner chỉ yêu cầu báo khi tài nguyên đang bị sửa.

Có code: server ở `src/worker/commands/presence.ts`, trang ở `presence.ts` và `PresenceSlot.tsx`. Editor hiện mở một bản ghi một lúc, nên `watch` có
nhiều nhất một mục; khi có nhiều tab bản ghi thì `watch` gồm mọi bản ghi đang mở.

Lệnh `presence` nhận thêm trường `watch`: danh sách `{ type, id }` của các bản ghi trang này đang mở. `watch` sai dạng
thì trả 400 `shape`, có một dòng nhật ký và không ghi `active_at`. `watch` dài hơn 20 mục thì server chỉ xét 20 mục đầu; lời gọi vẫn thành công. Trang gửi bản ghi dùng gần
nhất trước. Server trả thêm:

- `editing`: mỗi bản ghi trong `watch` có người khác đang sửa là một mục `{ type, id, by: [{ name, at }] }`. `name` là
  phần trước @ của email, không bao giờ là email đầy đủ; `at` là `updated_at` của nháp. Người gọi không thấy chính mình.
- `versions`: `version` hiện tại của từng bản ghi trong `watch`.

Server đọc phiên còn sống trước (trừ người gọi), rồi đọc `drafts` theo đủ khóa chính cho từng cặp tài khoản sống và bản
ghi trong `watch`, nên mỗi lần gọi đọc nhiều nhất số tài khoản sống nhân 20 dòng nháp, cộng 20 dòng bản ghi. Lệnh vẫn ghi
`active_at` như mọi lần `presence`, kể cả khi `watch` bị cắt, không ghi gì thêm và không ghi nhật ký
([CMS R4](cms.md#r4-phiên-bản-xung-đột-và-nhật-ký)).

B hết "đang sửa" X khi B Lưu X thành công, bỏ nháp X (dòng `drafts` bị xóa), nháp quá 30 phút không đổi, hoặc phiên
của B hết sống. Trang của B bị ẩn không làm B biến mất, vì trạng thái nằm ở `drafts` trên server.

Server không kiểm được bản ghi trong `watch` có đang mở thật không, nên mọi tài khoản CMS hỏi được ai đang sửa bản ghi
nào. Chấp nhận được: mọi tài khoản là người trong công ty và vốn đọc được mọi bản ghi.

```gherkin
Given tài khoản b@ có nháp card "X" sửa 2 phút trước và phiên của b@ còn sống
When tài khoản a@ gọi presence với watch có card "X" đứng đầu, sau đó 21 bản ghi khác
Then lời gọi thành công, editing có card "X" với by gồm name "b" và không chứa email đầy đủ
When phiên của b@ hết sống
Then lần gọi kế tiếp của a@ không còn card "X" trong editing
```

### R2. Nhịp hỏi và thời hạn thông báo

Trang giữ nhịp `presence` 60 giây của [tài khoản CMS R3](cms-account.md#r3-một-nơi-sửa-một-lúc). Khi có ít nhất một
bản ghi đang mở và trang đang hiện, trang gọi `presence` kèm `watch` mỗi 10 giây; lời gọi này thay cho lần gọi 60 giây,
không gọi trùng. Trang ẩn thì về nhịp 60 giây. Trang gọi thêm ngay khi người dùng bắt đầu sửa một bản ghi, đổi sang tab
của một bản ghi, hoặc trang hiện lại hay được focus lại; nhiều nhất một lần gọi như vậy giữa hai lần gọi theo nhịp. 10 giây và 60 giây
đều tính lại từ lần gọi gần nhất, và mỗi lúc chỉ một lần gọi: đổi bản ghi trong lúc một lần gọi chưa về thì trang gọi tiếp ngay khi nó về. Mỗi lần gọi tốn một
lượt trong hạn lệnh ghi mỗi phút của một tài khoản ([CMS R5](cms.md#r5-lệnh-admin-có-kiểu)): nhiều nhất 12 lần mỗi phút,
so với 1 lần ở nhịp 60 giây.

Nháp của người kia lên server 3 giây sau khi ngừng sửa và chậm nhất 30 giây một lần
([tài khoản CMS R5](cms-account.md#r5-nháp-trên-server)). Vì vậy thông báo tới chậm nhất 13 giây sau khi người kia ngừng
gõ lần đầu; người kia gõ liên tục không ngừng thì chậm nhất 40 giây. Spec này là chỗ duy nhất ghi hai con số 13 và 40
giây.

Thông báo tắt chậm nhất 10 giây sau khi người kia Lưu hoặc bỏ nháp, và chậm nhất 180 giây sau khi phiên của họ dừng báo.

Một lần gọi lỗi (mất mạng, 429, 5xx) thì ô báo ghi "Không kiểm được ai đang sửa" thay cho kết quả cũ, cho tới lần gọi
thành công kế tiếp.

Phương án còn lại: đẩy thông báo tức thì qua kết nối giữ lâu (WebSocket); bỏ vì cần Durable Object hoặc dịch vụ ngoài,
trong khi nhịp hỏi trên `presence` có sẵn đủ cho ba người dùng.

```gherkin
Given a@ và b@ cùng mở card "X", ô báo của a@ đang trống, trang của a@ đang hiện
When b@ gõ vào ô Tên card rồi ngừng gõ
Then chậm nhất 13 giây sau ô báo của a@ ghi "b đang sửa bài này"
And a@ vẫn gõ và bấm Lưu được
When b@ bấm Lưu thành công
Then chậm nhất 10 giây sau ô báo của a@ không còn tên b
When lần gọi presence kế tiếp của a@ bị lỗi mạng
Then ô báo của a@ ghi "Không kiểm được ai đang sửa"
```

### R3. Ô báo không làm nhảy giao diện

Thông báo nằm trong một ô rộng cố định trên thanh trên, luôn giữ chỗ (owner 2026-12-14: thông báo xuất hiện không được
đẩy hay làm nhảy giao diện). Ô theo bản ghi của tab đang chọn và ghi câu của dòng đầu tiên đúng trong bảng sau, từ trên
xuống:

| Trạng thái | Ô ghi |
| --- | --- |
| Lần gọi lỗi (R2) | "Không kiểm được ai đang sửa" |
| `version` trên server khác bản đang mở, người dùng có nháp chưa lưu của bản ghi | "Bài này đã có bản lưu mới hơn. Lưu sẽ hỏi giữ bản nào." |
| `version` trên server khác bản đang mở, người dùng không có nháp | "Bài này đã có bản lưu mới hơn. Đóng tab rồi mở lại." |
| Từ hai người sửa | "<tên người sửa gần nhất> +n đang sửa bài này" |
| Một người sửa | "<tên> đang sửa bài này" |
| Không ai khác sửa | Trống, vẫn giữ chỗ |

"Khác" ở bảng là lớn hơn: `version` chỉ tăng, và ngay sau khi trang này lưu thì câu trả lời gần nhất còn mang số cũ. Trong lúc một lần
lưu của trang này chưa về, hai dòng bản lưu mới hơn không áp dụng, vì số mới có thể là của chính nó. Câu trả lời không có gì mới thì trang
không vẽ lại gì. Trang đã mất chỗ sửa (dòng thay cho dock đang hiện) thì ô trống. Nút trong ô biến mất lúc đang có focus thì ô giữ focus. Lần gọi quá 20 giây
chưa có câu trả lời tính là lỗi, để nhịp giữ chỗ 60 giây không dừng.

Trong ô có một dòng ẩn `role="status"` để trình đọc màn hình đọc khi chữ đổi. Dòng ẩn và nhãn của dấu ghi đủ tên theo thứ tự chữ cái
("b, c đang sửa bài này"), nên hai người thay nhau gõ không làm nó đọc lại sau mỗi lần gọi. Thanh trên dưới 800px thì ô chỉ còn icon,
rê chuột hiện câu đầy đủ. Câu "Không kiểm được ai đang sửa" không bấm được vì không có gì để liệt kê. Bấm ô mở một popover đè lên trên, không đẩy nội dung.
Popover liệt kê các bản ghi đang mở có người khác sửa hoặc có bản lưu mới hơn. Mỗi người sửa là một dòng: "<tên> đang
sửa <tên bản ghi>. Ai lưu sau sẽ được hỏi giữ bản nào." Bản ghi có bản lưu mới hơn là một dòng: "<tên bản ghi> đã có bản
lưu mới hơn." rồi "Lưu sẽ hỏi giữ bản nào." khi có nháp, hoặc "Đóng tab rồi mở lại." khi không có nháp. Không
có nút xem bản của người kia: API hiện có không cho đọc nháp của người khác. Phương án còn lại là thêm một lệnh đọc nháp
chỉ đọc; chưa làm vì hộp thoại xung đột lúc lưu đã cho chọn bản.

Dòng bản ghi trên panel Nội dung và tab của bản ghi có một dấu cảnh báo khi có người khác đang sửa bản ghi đó. Chỉ bản
ghi nằm trong `watch` có dấu. Dấu nằm trong chỗ đã giữ sẵn: ở dòng là cuối tên, ở tab là chỗ của icon. Tooltip và nhãn cho trình đọc
màn hình (dòng: `aria-label`, tab: `aria-description`) ghi tên người sửa. Ô báo, dòng
bản ghi và tab đọc cùng một kết quả `presence`.

```gherkin
Given a@ đang mở card "X", không ai khác sửa, cửa sổ 1440 px
When câu trả lời presence có b@ đang sửa card "X"
Then ô báo ghi "b đang sửa bài này", tab card "X" và dòng card "X" trên panel Nội dung có dấu cảnh báo
And bề rộng thanh trên và vị trí mọi phần tử khác không đổi
When câu trả lời kế tiếp có thêm c@ đang sửa card "X"
Then ô báo ghi "c +1 đang sửa bài này"
When a@ bấm ô báo
Then popover hiện đè lên trên, có một dòng bắt đầu "b đang sửa X" và một dòng bắt đầu "c đang sửa X"
And không phần tử nào của trang đổi vị trí
```

## Giao diện và dữ liệu

| Loại | Tên | Vai trò |
| --- | --- | --- |
| Lệnh | `presence` | Nhận thêm `watch: [{ type, id }]`, chỉ xét 20 mục đầu; trả thêm `editing: [{ type, id, by: [{ name, at }] }]` và `versions: [{ type, id, version }]` (R1) |
| Bảng D1 | `drafts`, `account_session`, `records` | Đọc để lập `editing`, `versions`; chỉ ghi `active_at` như hiện nay; không đổi cấu trúc ([dữ liệu CMS R1](cms-data.md#r1-bảng-d1)) |
| Hàm | `src/admin/app/presence.ts` | Gọi `presence` kèm `watch` theo nhịp R2, ghi kết quả hoặc lỗi vào store của trang |
| DOM | `PresenceSlot` trên thanh trên, có dòng ẩn `role="status"` | Ô rộng cố định và popover (R3) |

## UI

Theo [design system R8](cms-ui-system.md#r8-thành-phần-dùng-chung): ô báo theo dòng "Ô báo người khác đang sửa", popover
theo dòng "Menu, popover"; luật không nhảy bố cục ở
[trạng thái, focus và chuyển động](cms-ui-system.md#r11-trạng-thái-focus-và-chuyển-động).

## Kiểm tra

| R | Test hoặc command |
| --- | --- |
| R1 | `tests/worker/presence.test.mjs` với email giả: B có nháp X và phiên sống thì A thấy B; hai người sửa thì người sửa gần nhất đứng đầu; phiên B từ 180 giây hoặc đã bị đá thì không; nháp quá 30 phút thì không; nháp bị xóa thì không; A không thấy chính mình; không trả email đầy đủ; 21 mục thì chỉ xét 20 mục đầu và vẫn ghi `active_at`; `versions` đúng `version` của bản ghi; `watch` sai dạng thì 400 và không ghi `active_at` |
| R2 | `tests/admin/presence.test.mjs` với đồng hồ giả: trang hiện và có bản ghi đang mở thì gọi mỗi 10 giây, trang ẩn hoặc không có bản ghi thì không, nhiều nhất một lần gọi theo sự kiện giữa hai lần gọi theo nhịp, mỗi lúc một lần gọi, đổi bản ghi lúc đang gọi thì gọi tiếp; `tests/admin/session.test.mjs`: 60 giây tính lại từ lần gọi gần nhất, `watch` được gửi, câu trả lời hoặc lỗi được chuyển đi |
| R3 | `tests/admin/presence.test.mjs`: câu của ô theo thứ tự bảng, dòng của popover, chữ cho trình đọc màn hình, câu trả lời không có gì mới thì không báo cho ai; `node tests/admin/presence.e2e.mjs` (sau `pnpm cms:build`) với câu trả lời `presence` giả, vì đăng nhập dev luôn là một email owner (luật hai tài khoản có test Worker của R1): chữ của ô, dấu ở dòng và tab, popover và Esc, sửa lần đầu thì gọi ngay, không phần tử nào đổi vị trí, câu trả lời lặp lại không đụng tới trang |

## Gate còn mở

- Nhiều tab bản ghi ([dock R5](cms-dock.md#r5-tab-bản-ghi-trong-workspace)) chưa có: khi có, `watch` gồm mọi bản ghi đang mở, gần nhất
  trước, popover liệt kê theo từng bản ghi, và mỗi tab có dấu của bản ghi của nó.

## Chú thích thuật ngữ

- **Bản ghi**: một mục nội dung trong CMS (bài News, công trình, card, trang chuẩn, dữ liệu chung, media).
- **Phiên**: một trang CMS đang mở của một tài khoản; còn sống khi đã gọi `presence` trong 180 giây qua.
- **Đang sửa**: tài khoản có nháp của bản ghi đó sửa trong 30 phút gần nhất và phiên còn sống.
- **Nháp**: bản chưa lưu của một bản ghi, mỗi người một bản, nằm trong bảng `drafts` trên server.
- **Ô báo**: chỗ rộng cố định trên thanh trên hiện thông báo người khác đang sửa.
- **Popover**: hộp nhỏ hiện đè lên trên khi bấm, không đẩy nội dung.
