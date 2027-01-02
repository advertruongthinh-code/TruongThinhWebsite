---
title: Từ tìm kiếm tới hỏi giá một mẫu
status: live
source:
  - src/site/masonry/ask-price.mjs
tests:
  - tests/search/keywords.test.mjs
  - tests/search/rank.test.mjs
  - tests/site/advertising-search.e2e.mjs
  - tests/site/advertising-search-slow.e2e.mjs
  - tests/site/advertising-ask-price.e2e.mjs
updated: 2027-01-02
---

# Từ tìm kiếm tới hỏi giá một mẫu

## Mục đích

Khách ở Vĩnh Long, Bến Tre và miền Tây gõ nhu cầu trên trang Sản phẩm quảng cáo, thấy mẫu đúng hoặc gần giống, mở mẫu rồi nhắn Zalo hỏi giá đúng mẫu đó. Spec này tả phần thêm lên
[Tìm kiếm](advertising-search.md), [Thanh tìm kiếm](search-bar.md), [chế độ tìm kiếm của lưới](masonry-live-layout.md#r6-chế-độ-tìm-kiếm) và [Detail](advertising-detail.md). Các spec đó link tới đây
cho phần thêm, không chép lại. Báo cáo cho owner thuộc [Số liệu tìm kiếm trong CMS](../cms/cms-insights.md).

Ngoài phạm vi (owner 2026-12-25): gợi ý khi đang gõ, giá trên site, chatbot, nội dung SEO.

Từ dùng: **mẫu đúng** là card đạt điều kiện vào kết quả ở [Tìm kiếm R5](advertising-search.md#r5-chấm-điểm-và-gộp-input); **mẫu gần giống** là card chọn theo mức thấp hơn khi không có mẫu đúng nào (R2); **bộ lọc** là
nhóm hoặc sản phẩm đang chọn trên rail; **chế độ kết quả** là lúc lưới hiện card của câu đang tìm; K là điểm khớp từ khóa ở [Tìm kiếm R2](advertising-search.md#r2-lớp-từ-khóa).

## Hành vi

### R1. Bỏ tên địa phương và chữ hỏi giá

Card không gắn tỉnh, nên tên tỉnh trong câu chỉ làm trượt cả lớp từ khóa lẫn lớp vector. Trước khi tính K và trước khi gửi câu lên máy chủ, bỏ tên địa phương cùng các từ chỉ chỗ đứng sát nó, kể cả khi ghép nhau
("ở tỉnh", "tại TP"). So cả bản có dấu và không dấu; cụm dài khớp trước; bỏ xong mà câu rỗng thì giữ nguyên câu. Câu trên màn hình và trong địa chỉ vẫn là câu khách gõ.

| Ngôn ngữ | Đứng trước | Đứng sau |
| --- | --- | --- |
| VI | ở, tại, khu vực, tỉnh, thành phố, tp | Không có |
| EN | in, at, near | city, province |

Chữ "in" chỉ bỏ ở bản EN vì tiếng Việt "in" là in ấn. Danh sách địa phương ở `src/search/places.json`, dùng chung cho hai ngôn ngữ: miền tây, miền nam, vĩnh long, bến tre, trà vinh, cần thơ, đồng tháp, tiền giang, an giang,
long an, kiên giang, hậu giang, sóc trăng, bạc liêu, cà mau, sài gòn, hồ chí minh, hcm, tphcm. Địa danh khác ra mẫu gần giống; bổ sung theo báo cáo câu chưa có mẫu đúng. "báo giá" là [từ đệm](advertising-search.md#r2-lớp-từ-khóa) tiếng Việt.

Giới hạn: tên tỉnh gõ kiểu Telex chưa đổi dấu không được bỏ; "đặc sản miền tây" được tìm như "đặc sản".

```gherkin
Given trang đang ở "Tất cả"
When khách tìm "bảng hiệu tại tỉnh Vĩnh Long"
Then lưới hiện cùng danh sách, cùng thứ tự với câu "bảng hiệu", và ô chữ vẫn là câu khách gõ
```

### R2. Mẫu gần giống

Câu chỉ có chữ mà không có mẫu đúng nào thì lấy mẫu gần giống: điểm card cao nhất từ `nearMin` (0,57) thì lấy các card có điểm từ `textRelativeMin` lần điểm cao nhất, xếp theo điểm, lọc theo bộ lọc đang chọn, rồi giữ `nearMax` (12) card
đầu. Tìm có ảnh không có mẫu gần giống. Trên lưới không có nút hay lời mời Zalo; trang mẫu mở từ đó vẫn có nút hỏi giá (R5) (owner 2026-12-25).

| Tình huống | Lưới | Dòng số kết quả (R3) | Thanh | Kết cục (R6) |
| --- | --- | --- | --- | --- |
| Có mẫu đúng trong bộ lọc | Mẫu đúng | "N kết quả cho “câu”" | Hàng chip | `exact` |
| Mẫu đúng chỉ có ngoài bộ lọc | Danh sách của bộ lọc | Không có | "Nhóm này chưa có" kèm "Tìm tất cả" | `exact` |
| Không có mẫu đúng, có mẫu gần giống trong bộ lọc | Mẫu gần giống | "Chưa có mẫu đúng với “câu”. Đây là N mẫu gần giống." | Hàng chip theo mẫu gần giống | `near` |
| Mẫu gần giống chỉ có ngoài bộ lọc | Danh sách của bộ lọc | Không có | "Nhóm này chưa có" kèm "Tìm tất cả"; bấm thì hiện mẫu gần giống của cả danh mục | `near` |
| Không có cả hai | Danh sách của bộ lọc | Không có | "Chưa thấy mẫu nào" tới khi khách gõ hoặc tìm lại, không có hàng chip | `none` |
| Máy chủ lỗi, có card khớp từ khóa trong bộ lọc | Các card đó | "N kết quả cho “câu”" | "Kết quả có thể còn thiếu" và Thử lại, có hàng chip | `error` |
| Máy chủ lỗi, card khớp từ khóa chỉ có ngoài bộ lọc | Danh sách của bộ lọc | Không có | "Nhóm này chưa có" kèm "Tìm tất cả" | `error` |
| Máy chủ lỗi, không card khớp từ khóa | Danh sách của bộ lọc | Không có | "Lỗi tìm kiếm" và Thử lại, không có hàng chip | `error` |

- "Tìm tất cả" mở kết quả của cả danh mục tại chỗ, địa chỉ không đổi. Hàng chip chỉ hiện ở chế độ kết quả.
- Trong lúc chờ, lưới, dòng số kết quả và hàng chip của lần trước giữ nguyên, lưới mờ ([Tìm kiếm R6](advertising-search.md#r6-chờ-dự-phòng-và-lỗi)). Chữ "gần giống" và "Chưa thấy mẫu nào" chỉ hiện sau khi máy chủ đã trả lời.
- Tìm bằng chữ mà máy chủ không trả lời trong 10 giây thì tính là lỗi, kể cả khi đã hiện kết quả từ khóa; các card đó giữ nguyên.
- Kết quả đầu tiên của một lần tìm bằng chữ luôn hiện ngay và trang trượt về đầu lưới. Mẫu gần giống không đi qua nút "Có thêm kết quả gợi ý".

Hai loại câu có điểm chồng nhau, nên mức nào cũng sai một phần: "biển trường mầm non" vẫn không ra mẫu, còn "tủ bếp" ra mẫu gần giống. Bộ câu thử có loại `near` (nhu cầu thật, không có mẫu đúng) và `off` (lạc đề).
`pnpm search:calibrate` tách hai loại này khỏi mọi phép tính mốc và ngưỡng, chỉ in tỉ lệ câu `near` có mẫu, tỉ lệ câu `off` không có mẫu và điểm cao nhất từng câu; người chạy tự chỉnh `nearMin`.

```gherkin
Given trang gốc ở 384px
When khách tìm "bảng hiệu nha khoa"
Then lưới hiện tối đa 12 card, dòng trên lưới ghi "Chưa có mẫu đúng với “bảng hiệu nha khoa”. Đây là 12 mẫu gần giống.", và trên lưới không có nút Zalo

Given không câu nào khớp và không có mẫu gần giống
When khách tìm "xqzw vbnk"
Then lưới về danh sách của bộ lọc, thanh báo "Chưa thấy mẫu nào" và không có hàng chip
```

### R3. Dòng số kết quả

Ở chế độ kết quả, một dòng chữ nằm ngay trên lưới và cuộn cùng lưới. Lưới vẽ và cập nhật dòng này, số luôn bằng số card đang có sau khi lọc theo nhóm hoặc chip; câu chữ do thanh tìm kiếm đưa. Rời chế độ kết quả thì dòng mất
(owner 2026-12-25, thay "không có dòng trạng thái trên màn hình" của 2026-11-17).

| Loại tìm | Có mẫu đúng | Gần giống |
| --- | --- | --- |
| Có chữ, kèm ảnh hay không | "37 kết quả cho “hộp đèn”" / "37 results for “light box”" | "Chưa có mẫu đúng với “…”. Đây là 12 mẫu gần giống." / "No exact match for “…”. Here are 12 similar samples." |
| Chỉ có ảnh | "12 kết quả cho ảnh vừa chọn" / "12 results for your image" | Không có |

- Bản EN có dạng số ít khi N là 1: "1 result for “…”", "Here is 1 similar sample."
- Câu của khách luôn chèn dạng chữ thuần, dài hơn 60 ký tự thì rút còn 60 cộng "…". Phần chữ còn lại không bị cắt ở màn hẹp nào.
- Vùng `aria-live` của thanh đọc đúng câu này một lần cho mỗi lần tìm, không đọc lại khi bấm chip; dòng trên lưới không có `aria-live`.
- Tìm xong, trang trượt để dòng này, thay cho mép trên của lưới, nằm dưới header một khoảng bằng lề lưới ([Thanh tìm kiếm R9](search-bar.md#r9-tìm-xong-về-đầu-lưới)).

```gherkin
Given khách tìm "hộp đèn" và dòng ghi "37 kết quả cho “hộp đèn”"
When khách bấm một chip có 24 kết quả
Then dòng ghi "24 kết quả cho “hộp đèn”"

Given khách vừa tìm "bảng hiệu"
When khách tìm tiếp "bảng hiệu Vĩnh Long" và danh sách card không đổi
Then dòng vẫn đổi sang câu mới
```

### R4. Back và Forward qua từng câu

Mỗi khi lịch sử dừng ở một mục là lưới, câu đang tìm phải là câu trong `#q=` của mục đó, dù khách về từ câu khác, từ trang mẫu, từ một nhóm, từ trang khác của site hay nhảy lùi nhiều mục (owner 2026-12-25, thay cách ghi đè của 2026-11-18).

- **Thêm mục** khi khách tự tìm (Enter, kính lúp) một câu chữ khác câu của mục hiện tại, ngay lúc gửi. Chỗ cuộn của mục cũ được lưu trước.
- **Không thêm mục** khi tìm lại câu cũ, Thử lại, "Tìm tất cả", khôi phục sau tải lại hay đổi ngôn ngữ, chỉ có ảnh, bấm chip, hoặc đang xử lý Back.
- **Esc, nút xóa, tìm chỉ bằng ảnh** xóa `#q=` khỏi mục hiện tại. Ảnh không nằm trong lịch sử: Back về lần tìm có chữ và ảnh thì tìm lại bằng chữ.
- **Khi lịch sử dừng ở một mục lưới:** hủy yêu cầu đang chờ, đặt ô chữ theo địa chỉ, rồi so với câu mà lưới đang hiện kết quả. Giống thì giữ lưới, khác thì tìm lại, không có câu thì bỏ tìm. Lưới về chỗ cuộn đã lưu, không trượt về đầu lưới;
  không ghi lịch sử, không ghi số liệu.
  - Tìm lại theo bộ lọc duyệt của mục đó, không theo chip của lần tìm vừa rời. Mục có câu chữ thì ảnh đang nằm trong thanh bị bỏ.
  - Kết quả tìm chỉ bằng ảnh không có câu trong địa chỉ: Back từ trang mẫu về đúng mục đã tìm ảnh thì giữ lưới và ảnh; về mục khác thì bỏ tìm.
- **Trang mẫu đang mở** (từ trang khác Back về một mẫu mở từ kết quả): kết quả của lưới phía sau được cập nhật, chỗ cuộn của trang mẫu không đổi.
- **Nhận ra mục của lưới** bằng trạng thái duyệt trong `history.state`, không bằng phần `#`, nên đúng cả khi hai mục liền nhau có địa chỉ giống hệt (tìm, Esc, Back). Link nhảy trong trang không có trạng thái đó nên không bị ảnh hưởng.
  Barba đang chạy chuyển trang thì không áp luật này: `motion.js` tải lại cứng và cất `#q=` trước khi tải.
- Điểm của 10 câu chữ gần nhất giữ trong bộ nhớ của trang, để Back hiện ngay và không tốn lượt gọi máy chủ.

```gherkin
Given khách tìm "hộp đèn", cuộn xuống, rồi tìm "standee"
When bấm Back
Then ô chữ, lưới và chỗ cuộn về lần tìm "hộp đèn"; Back lần nữa về lưới chưa tìm; Back lần nữa mới rời trang

Given lưới đang hiện "hộp đèn" và khách vừa gửi "standee"
When bấm Back trước khi máy chủ trả lời
Then lưới và ô chữ vẫn là "hộp đèn", kết quả "standee" không hiện

Given khách tìm "hộp đèn", rồi tìm "standee" và bấm một chip
When bấm Back
Then lưới hiện đủ kết quả "hộp đèn", không bị lọc theo chip đó

Given khách tìm chỉ bằng một ảnh và mở một mẫu trong kết quả
When bấm Back
Then lưới vẫn là kết quả của ảnh đó

Given khách tìm "hộp đèn", sang trang Công trình
When bấm Back
Then lưới hiện lại kết quả "hộp đèn" ở chỗ cuộn cũ
```

### R5. Nút hỏi giá ở trang mẫu

- Chữ nút: "Hỏi giá mẫu này qua Zalo" / "Ask for a price on Zalo", khóa `advertising-2` của `contact.json`. Nút cuối lưới (`advertising-1`) không đổi.
- Ngay dưới nút có một dòng chữ nhỏ luôn hiện, bôi đen chọn được: "Bấm nút để chép và dán vào Zalo: Hộp đèn tròn inox cho cà phê rang xay, ảnh 2/4." / "The button copies this to paste into Zalo: …, photo 2/4."
  Không dán được thì khách vẫn có tên mẫu để gõ lại hoặc chụp màn hình. Card có một media thì không có số; video cũng đếm là ảnh; card gộp nhiều mẫu thì ghi tên của mẫu đang xem. Dòng đổi theo media đang xem. Chỉ một câu, để chữ phóng 200% không ép ảnh.
- Bấm nút thì link Zalo mở như link thường, đồng thời chép "Tôi muốn hỏi giá mẫu “<tên>”, ảnh 2/4: <link>" / "I would like a price for “<name>”, photo 2/4: <link>". Link là địa chỉ đầy đủ của trang mẫu, không có `#`. Link mở ảnh bìa, nên số ảnh
  là cách chỉ đúng ảnh. Trình duyệt không cho chép thì bỏ qua, nút vẫn mở Zalo.
- Không dựa vào tin nhắn điền sẵn của Zalo: chưa tìm thấy tài liệu chính thức nói link Zalo hỗ trợ.

```gherkin
Given khách mở một mẫu có 4 ảnh và đang xem ảnh thứ 2
When bấm "Hỏi giá mẫu này qua Zalo"
Then Zalo mở ở tab mới, và bộ nhớ tạm có tên mẫu, "ảnh 2/4" và link trang mẫu

Given trình duyệt không cho chép
When khách mở trang mẫu và bấm nút
Then Zalo vẫn mở, tên mẫu vẫn hiện dưới nút, console không có lỗi
```

### R6. Ghi số liệu ẩn danh

Trình duyệt gửi `POST /api/tally` khi một lần tìm có kết cục và khi khách bấm nút hỏi giá (owner 2026-12-25). `/api/search` vẫn không lưu gì ([Tìm kiếm R4](advertising-search.md#r4-không-lưu-vết)).

| Trường | `type: "search"` | `type: "ask"` |
| --- | --- | --- |
| `text` | Câu khách gõ, tối đa 300 ký tự; rỗng khi chỉ có ảnh | Không có |
| `outcome` | `exact`, `near`, `none`, `error` theo bảng R2, tính trên cả danh mục | Không có |
| `card` | Không có | Mã card, dạng `[a-z0-9-]{1,80}` |
| `fromSearch` | Không có | `true` khi lưới phía sau trang mẫu đang ở chế độ kết quả |

- **Một lần tìm, nhiều nhất một sự kiện,** gửi khi máy chủ trả lời, báo lỗi hoặc hết 10 giây; tìm có ảnh không có mốc 10 giây; câu 1 tới 2 ký tự gửi ngay. Kết quả từ khóa hiện tạm không phải kết cục.
- **Không gửi khi** khôi phục, Back, Thử lại, "Tìm tất cả", bỏ ảnh rồi tự tìm lại, tìm lại đúng cặp chữ và ảnh vừa gửi, khách đổi câu trước khi có kết cục, hoặc `navigator.webdriver` là `true`. Không gửi ảnh, mã phiên hay mã khách.
- Gửi bằng `navigator.sendBeacon`; lỗi thì bỏ qua, không ảnh hưởng việc tìm hay mở Zalo.
- **Worker** kiểm theo thứ tự: khác `POST` 405; quá 2 KB 413; `Sec-Fetch-Site` có mà khác `same-origin` 403; quá 30 lần mỗi phút theo IP 429; sai dạng 400. Hợp lệ thì ghi và trả 204. Thiếu binding ghi hoặc ghi lỗi cũng trả 204.
- **Che trước khi ghi,** ở Worker, theo thứ tự: chuẩn NFC, chữ thường, gộp khoảng trắng; email thành `[email]`; địa chỉ web thành `[link]`; dãy từ 8 chữ số trở lên, kể cả có dấu cách, chấm, gạch, ngoặc ở giữa, thành `[số]`; cắt còn 100 ký tự.
- **Kho** là Workers Analytics Engine: `index1` là loại sự kiện; `blob1` tới `blob4` là kết cục, câu đã che, mã card, `1` khi hỏi giá từ tìm kiếm; ô không dùng là chuỗi rỗng. Không có IP, quốc gia hay loại trình duyệt. Cloudflare tự thêm giờ ghi,
  hệ số lấy mẫu và tự xóa sau ba tháng. Site thật ghi vào `tt_search_site`, staging vào `tt_search_staging`.
- **Rủi ro còn lại:** câu tìm có thể chứa tên người mà bộ che không nhận ra; giờ ghi có thể so với giờ một khách nhắn Zalo. Vì vậy không đối chiếu như vậy, báo cáo và câu SQL mẫu chỉ gộp theo ngày trở lên, và kho gốc chỉ mở bằng tài khoản
  Cloudflare của owner. Ai cũng gọi được `/api/tally`, nên số liệu chỉ để tham khảo.
- **[Trang Chính sách bảo mật](privacy-page.md#r1-nội-dung-theo-đúng-việc-code-đang-làm)** đổi trong cùng PR, owner duyệt chữ trước khi merge.

```gherkin
Given khách gõ "gọi 0949 000 000 làm hộp đèn" rồi tìm
When kết quả về
Then kho có đúng một bản ghi, câu là "gọi [số] làm hộp đèn", không có IP

Given khách bấm Back về một lần tìm cũ
When lưới hiện lại kết quả
Then không có bản ghi mới
```

### R7. Câu gợi ý khi ô còn trống

Ô trống hiện sẵn một câu tìm bằng chữ mờ, làm như app Claude gợi ý câu tiếp theo; không mở bảng gợi ý nào (owner 2026-12-25, thay bảng năm nút cùng ngày). Khách nhận câu bằng một trong ba cách:

- Bấm kính lúp, hoặc phím Tìm khi ô trống: tìm ngay câu đang hiện. Đây là cách trên điện thoại. Câu vừa đổi chưa quá 0,6 giây thì tìm câu trước đó, là câu khách đang nhắm.
- Phím → trong ô: chữ mờ thành chữ thật để sửa tiếp, chưa tìm.
- Phím Tab trong ô: như phím →, chỉ khi khách vào ô bằng chuột hoặc đã gõ; lúc đó có chữ "Tab" nhỏ ở cuối ô (cửa sổ từ 481px). Khách đi qua ô bằng Tab thì Tab đi tiếp, ô vẫn trống (suy luận: WCAG 2.1.2, không giữ người dùng bàn phím).

Gõ chữ khác thì chữ mờ mất. Câu lấy theo nhóm đang chọn trên trang; trang gốc thì lấy theo nhóm của sản phẩm có nhiều kết quả nhất trong lần tìm vừa rồi, chưa tìm thì lấy danh sách chung. Câu vừa tìm không gợi ý lại. Đang có kết quả mà xóa hết chữ thì nút xóa vẫn còn, bấm là thoát tìm. Danh sách viết sẵn ở `ghosts` của `COPY` trong `bar.mjs`, mỗi câu có mẫu trong nhóm của nó.

```gherkin
Given trang gốc ở 384px, ô trống đang hiện "chữ nổi inox"
When khách bấm kính lúp
Then ô chữ là "chữ nổi inox", lưới hiện kết quả của câu đó

Given khách bấm chuột vào ô trống ở 1440px
When bấm Tab
Then chữ mờ thành chữ thật, con trỏ vẫn ở trong ô
```

### R8. Tên mẫu dưới ảnh kết quả

Khi lưới đang hiện kết quả tìm kiếm (kể cả mẫu gần giống), tên từng mẫu hiện dưới ảnh, ở cả điện thoại và máy tính (owner 2026-12-25). Chữ 14px/600 màu `ink`, không in hoa, cách ảnh 6px, tối đa hai dòng rồi dấu ba chấm.
Lưới chừa `2.75rem` dưới mọi ảnh, dù tên dài một hay hai dòng, nên ảnh giữ nguyên cỡ; chữ to theo cài đặt trình duyệt thì chỗ chừa to theo. Bấm vào tên cũng mở mẫu. Rời tìm kiếm thì lưới về như lúc duyệt: ảnh sạch, tên theo [media-card R3](media-card.md#r3-đổi-media-trên-card).

```gherkin
Given khách tìm "hộp đèn" ở 384px
When lưới kết quả hiện
Then dưới mỗi ảnh có tên mẫu, không tên nào bị ảnh dưới che, và chạm vào tên thì mở mẫu đó
```

## Giao diện và dữ liệu

| Loại | Tên | Vai trò |
| --- | --- | --- |
| Data | `src/search/places.json` | Tên địa phương và từ chỉ chỗ (R1) |
| Data | `src/search/score-config.json`: `nearMin`, `nearMax` | Mức điểm và số card gần giống (R2) |
| Hàm public | `withoutPlace(query, locale)` (`keywords.mjs`), `nearMatches({ inputs, keyword, config, catalogOrder })` (`rank.mjs`) | R1; R2, trả `{ top, ids }` |
| Hàm lưới | `setResults(ids, { scope, describe, scrollY })`, `clearResults({ scrollY })`, `offerResults(ids, { describe, onShow })`, `countInScope(ids)`, `idsInScope(ids, scope)`, `pushSearch(href)`, `syncHref()` | R2, R3, R4 |
| DOM hook | `[data-masonry-summary]`, `[data-ask-sample]` | Dòng số kết quả (R3); dòng dưới nút (R5) |
| Sự kiện | `masonry:history-grid` trên `window`, `detail: { href, scrollY }` | Lịch sử vừa dừng ở một mục lưới (R4) |
| Endpoint | `POST /api/tally` | R6; 204, 400, 403, 405, 413, 429 |
| Cấu hình | `wrangler.static.toml`: `[[analytics_engine_datasets]]` binding `TALLY` và rate limit `TALLY_LIMIT` cho staging và `[env.production]` | R6 |

## UI

Dòng số kết quả dùng chữ thân bài; dòng dưới nút dùng chữ chú thích của [Primary](../../../design-system/components/Primary/README.md). Thanh theo [SearchBar](../../../design-system/components/SearchBar/README.md), không đổi.

## Kiểm tra

| R | Test hoặc command |
| --- | --- |
| R1 | `node --test tests/search/keywords.test.mjs` (bỏ tên địa phương, danh sách từ khóa như câu không có tên tỉnh) |
| R2 | `node --test tests/search/rank.test.mjs`, `tests/search/calibrate.test.mjs` (bộ câu `near`, `off`); `node --test --test-name-pattern="advertising-inquiry" tests/site/advertising-search.e2e.mjs tests/site/advertising-search-slow.e2e.mjs` |
| R3 | cùng lệnh e2e của R2; chỗ trang dừng: ca `search-bar R9` (soft) |
| R4 | chưa có test; sẽ vào `tests/site/advertising-search.e2e.mjs`, `tests/site/advertising-products-history.test.mjs` |
| R5 | `node --test tests/site/advertising-ask-price.e2e.mjs` |
| R7 | `advertising-inquiry R7` trong `tests/site/advertising-search.e2e.mjs`; mỗi câu có mẫu: `node --test tests/search/keywords.test.mjs` |
| R8 | `advertising-inquiry R8` trong `tests/site/advertising-search.e2e.mjs`; khoảng chừa: `tests/site/masonry-live-layout.e2e.mjs` mục 7, `node --test tests/site/masonry-replay.test.mjs` |
| R6 | chưa có test; sẽ vào `tests/search/tally.test.mjs` và hai file e2e trên |

## Gate còn mở

- R4, R6 chưa có code. `scrollY`, `pushSearch`, `syncHref`, `masonry:history-grid`, `/api/tally` ở bảng trên thuộc các phần này.
- R5: bản ghi `contact` trong CMS phải đổi cùng chữ nút, người có tài khoản CMS làm ngay sau khi PR vào `main`; chưa đổi thì staging hiện chữ cũ và không chạy workflow `cms-pull`.
- R5: chưa thử chép rồi mở Zalo trong trình duyệt nhúng của Facebook, của Zalo và trên Safari iOS; thử trên staging.
- R6: owner duyệt chữ mới của trang Chính sách bảo mật.
