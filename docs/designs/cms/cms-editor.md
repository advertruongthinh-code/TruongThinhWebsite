---
title: CMS editor
status: live
source:
  - src/admin/**
  - scripts/cms/**
tests:
  - tests/admin/slug.test.mjs
  - tests/admin/preview-parity.test.mjs
  - tests/admin/canvas-failure.test.mjs
  - tests/admin/theme.test.mjs
  - tests/admin/keymap.test.mjs
  - tests/admin/store.test.mjs
  - tests/admin/panel.test.mjs
  - tests/admin/page-props.test.mjs
  - tests/admin/page-parts.test.mjs
  - tests/admin/page-map.test.mjs
  - tests/admin/editor.e2e.mjs
  - tests/cms/page-model.test.mjs
  - tests/cms/draft-session.test.mjs
  - tests/cms/errors-vi.test.mjs
  - tests/cms/changed-places.test.mjs
  - tests/cms/site-model.test.mjs
  - tests/cms/mark-tools.test.mjs
  - tests/tooling/admin-output.test.mjs
updated: 2027-01-02
---

# CMS editor

## Mục đích

Giao diện ở gốc `cms.truongthinhads.vn/` (owner 2026-11-28: không có `/admin` trong địa chỉ; link `/admin/` cũ chuyển 301 về `/`) để owner và nhân viên tạo, sửa, xóa mọi nội dung của site ngay trên bản xem trước của trang thật, rồi lưu bằng lệnh của [CMS R5](cms.md#r5-lệnh-admin-có-kiểu). Spec này sở hữu khung làm việc, danh sách nội dung, xem trước, soạn bài và trang, nháp và lưu. Media, upload và khung crop ở [editor media](cms-editor-media.md); trạng thái dựng, phát hành, thùng rác, nhật ký, tài khoản ở [editor vận hành](cms-editor-ops.md); dock ở [dock](cms-dock.md). Editor chỉ gọi lệnh trong [dữ liệu CMS R7](cms-data.md#r7-bảng-lệnh-admin) và chạy bằng code cố định hiện nay; trạng thái gọi AI ở [CMS](cms.md#bối-cảnh-và-phương-án).

Ý định owner (2026-10-31): nhân viên dùng nhiều nhất, chỉ trên máy tính; owner 2026-11-28: chỉ máy tính mở được, tablet và điện thoại không. Thêm về sau: giao diện phải trực quan, sửa ngay trên bản xem trước, bấm chữ để sửa, bấm khung ảnh để kéo và phóng (owner 2026-11-15); lưu là lên staging ngay, thấy ổn thì bấm "Phát hành" để lên site chính (owner 2026-11-22).

Đã chạy trên dữ liệu thật: khung R1, panel Nội dung R2, Xem trước R3, panel Thuộc tính R4, R6, R7 (bài News, công trình, Card, trang chuẩn, dữ liệu chung), panel Chỗ cần sửa và Chưa lưu, lưu và xung đột R8, thư viện media và tìm media bằng câu mô tả hoặc bằng ảnh ([editor media R9](cms-editor-media.md#r9-tìm-media-theo-nghĩa)), upload ảnh, video và SVG, [khung crop](cms-editor-media.md#r4-khung-crop), thả ảnh vào khung trên trang, thêm logo khách hàng. Khung theo triết lý IDE (owner 2026-11-28: workspace, nhóm mép, tab bản ghi, toolbar, thanh đáy) đã có code theo [bố cục CMS](cms-layout.md) và [thanh viewport](cms-viewports.md#r7-thanh-viewport-và-mở-viewport-thành-panel-riêng), thanh đáy đã bỏ ([dock](cms-dock.md#gate-còn-mở)); mỗi panel chính mở được thành cửa sổ trình duyệt riêng ([bố cục R12](cms-layout.md#r12-cửa-sổ-rời)). Sửa chữ tại chỗ (R5) đã có trên bốn trang chuẩn, bài News, công trình và trang card. Chưa có code: nút định dạng chữ của R5 và gạch chân vàng của bộ kiểm chữ; card [#1921](https://github.com/advertruongthinh-code/TruongThinhWebsite/issues/1921) giữ hai việc này.

Trang tạm (2026-11-23, owner cần CRUD trước editor E12): `/admin/records.html` liệt kê bản ghi theo kiểu và trạng thái, sửa `data` dạng JSON rồi gọi `save`, `create`, `trash`, `restore`, `purge`, xem `audit-log`; `/admin/status.html` là trang vận hành của plan P1 (in `build-status`, nút "Lưu thử" đo CPU). Hai trang không dùng Design System, bị editor E12 tới E19 thay.

## Hành vi

### R1. Khung làm việc

`/admin/` là một trang tiếng Việt, `noindex`, chỉ mở trên máy tính (owner 2026-11-28, thay quyết định "máy tính và tablet" cùng ngày): máy có con trỏ chính là cảm ứng (`pointer: coarse`: điện thoại, tablet, iPad kể cả khi gắn bàn phím) hoặc cửa sổ rộng dưới 600px thấy "CMS chỉ dùng trên máy tính. Hãy mở lại bằng PC." thay cho editor. Laptop màn cảm ứng vẫn mở được vì con trỏ chính là chuột hoặc trackpad; máy 2 trong 1 ở chế độ tablet (tháo hoặc gập bàn phím) bị chặn, Android ở chế độ desktop (DeX) có chuột thì mở được (theo cách trình duyệt báo con trỏ chính); màn hình máy tính độ phân giải thấp không bị chặn. Cửa sổ PC hẹp mở mép trái, phải ở dạng thu theo [dock R3](cms-dock.md#r3-mở-thu-và-đổi-cỡ-nhóm-mép). Hai trang tạm `records.html` và `status.html` chưa chặn, hết khi editor thay. Thân trang là một dock của [Dockview](https://dockview.dev) (`dockview`, phiên bản ở `package.json`, theme theo [hệ giao diện CMS R9](cms-ui-system.md#r9-theme-dockview); owner chọn 2026-10-31): theo triết lý IDE của VS Code (owner 2026-11-28): workspace ở giữa chỉ chứa panel chính (tab trang đang sửa và Cài đặt), panel phụ nằm ở nhóm mép trái, phải và không đóng được, không còn menu "Bảng" ([tài khoản CMS](cms-account.md), owner 2026-11-29); workspace, nhóm mép, tab bản ghi, toolbar xem trước, ghim tab, lịch sử bố cục theo [dock](cms-dock.md).

| Panel | Nội dung | Ai thấy |
| --- | --- | --- |
| Nội dung | Bản ghi theo cây của site (R2) | Mọi người |
| Xem trước | Trang đang sửa (R3), một tab mỗi bản ghi trong workspace ([dock R5](cms-dock.md#r5-tab-bản-ghi-trong-workspace)) | Mọi người |
| Asset | Ảnh và video của trang đang mở, theo chỗ của chúng trên trang (R4) | Mọi người |
| Thuộc tính | Chỗ đang chọn, và những gì chung của trang (R4 tới R7) | Mọi người |
| Thư viện media | Thư viện ([editor media R1](cms-editor-media.md#r1-thư-viện-media)) | Mọi người |
| Chưa lưu | Thay đổi chưa lưu của tài khoản (R8) | Mọi người |
| Chỗ cần sửa | Chỗ còn thiếu để đăng của bản ghi đang mở (R4) | Mọi người |
| Tình trạng site, Thùng rác, Nhật ký | [Editor vận hành](cms-editor-ops.md) | Mọi người |
| Cài đặt | Cá nhân, Tài khoản ([editor vận hành R6](cms-editor-ops.md#r6-tài-khoản), chỉ owner), Phím tắt ([tài khoản CMS R4](cms-account.md#r4-cài-đặt-và-bố-cục)); panel chính trong workspace | Mọi người |

Panel Media là trang quản lý media (owner 2026-10-31): chi tiết ở [editor media](cms-editor-media.md). Bố cục mặc định (owner 2026-11-28): workspace một nhóm với tab xem trước; mép trái (bắt đầu ở dải icon, owner 2026-12-27; mở thì 280px) có Nội dung, Thư viện media, Chưa lưu, Tình trạng site, Nhật ký, Thùng rác; mép phải (320px) có hai nhóm, trên là Asset, dưới là Thuộc tính và Chỗ cần sửa (owner 2026-12-28), chỉ hiện khi có bài trên màn hình ([bố cục R5](cms-layout.md#r5-ba-trạng-thái-của-mép)); không có mép dưới (owner 2026-12-26). Cửa sổ dưới 1024px thì hai mép bên mở đầu ở dạng thu ([dock R3](cms-dock.md#r3-mở-thu-và-đổi-cỡ-nhóm-mép)). Đáy dải icon mép trái có nút bánh răng (mở Cài đặt) và dưới cùng là nút Đăng xuất, rê chuột hiện email ([tài khoản CMS R1](cms-account.md#r1-đăng-xuất)). Bố cục đang dùng và bố cục có tên lưu theo tài khoản trên server ([tài khoản CMS R4](cms-account.md#r4-cài-đặt-và-bố-cục)).

Thanh trên, từ trái sang: tên CMS, nút Hoàn tác, nút Bỏ thay đổi (R8), nút Lưu (cả ba tác động bài đang làm, [bố cục R5](cms-layout.md#r5-ba-trạng-thái-của-mép)), nút "Phát hành" (nhân viên chỉ phát hành nội dung, owner thêm được code; [editor vận hành R2](cms-editor-ops.md#r2-phát-hành-lên-site-chính)), số phiên bản của CMS và site chính ([số phiên bản R4](../shared/versioning.md)), pill giao diện (R10). Tên bản ghi nằm trên tab, không lặp trên thanh trên. Trước pill là ô báo người khác đang sửa, rộng cố định ([báo người khác đang sửa R3](cms-presence.md#r3-ô-báo-không-làm-nhảy-giao-diện)). Thanh dưới 1100px thì bốn nút đó chỉ còn icon. Có việc cần người xử lý thì dưới thanh trên có dải cảnh báo ([editor vận hành R7](cms-editor-ops.md#r7-cảnh-báo-vận-hành)). Thanh trạng thái ở đáy hoãn từ 2026-12-14 ([bố cục CMS](cms-layout.md)), nên hiện nay nhãn của bản ghi, người và giờ sửa cuối nằm ở tooltip của tab, trạng thái dựng nằm ở panel Tình trạng site. Thiết kế của thanh đó, khi làm lại: Thanh trạng thái mới ở đáy cửa sổ, một dòng mỏng (owner 2026-11-28): bên trái nhãn của bản ghi đang chọn (R8), người và giờ sửa cuối; bên phải trạng thái dựng staging và site chính ([editor vận hành R1](cms-editor-ops.md#r1-trạng-thái-staging-và-site-chính)). Mở lại editor thì mở lại các tab của lần trước ([dock R5](cms-dock.md#r5-tab-bản-ghi-trong-workspace)); không còn tab nào thì workspace trống hiện watermark, chỉ lần đầu tài khoản dùng CMS mới mở Trang chủ ([tài khoản CMS R4](cms-account.md#r4-cài-đặt-và-bố-cục)). Mở editor gọi `get` cho bản ghi đó và `list` cho nhóm đang mở; lệnh trả 403 thì trang hiện "Tài khoản của bạn chưa được mở trong CMS." và không hiện panel nào. Admin dùng `editor.css` riêng, không dùng token Design System ([CMS UI](cms.md#ui)).

```gherkin
Given nhân viên mở cms.truongthinhads.vn/ trên cửa sổ 1440px lần đầu
When trang tải xong
Then mép trái là dải icon, mép phải mở Thuộc tính, workspace có tab "Trang chủ" đang tải
And Cài đặt không có phần Tài khoản, và rê chuột lên nút Đăng xuất ở đáy mép trái hiện email đang đăng nhập
```

### R2. Panel Nội dung

Panel là một cây xếp bản ghi như sơ đồ của site, theo thứ tự cố định dưới đây; đổi menu của site không đổi cây. Mỗi bản ghi nằm đúng một chỗ. Mỗi trang là một lá (owner 2026-12-28: "ko cần có mục con, các trang là nút lá"): ảnh hero, Dải công trình và logo khách hàng là bản ghi riêng nhưng thuộc trang đang hiện chúng, và nằm ở panel Asset (R4). Tìm theo tên của chúng, hoặc tên một công trình trong dải, thì ra trang đó; nhãn của chúng gộp vào dòng của trang. Danh sách của một nhánh đọc bằng lệnh `list` khi mở nhánh; News tải thêm khi cuộn tới cuối.

| Dòng | Mở ra | Bấm tên | Nút + | Xếp thứ tự |
| --- | --- | --- | --- | --- |
| Trang chủ, Nhà ở, Kinh doanh (`page-copy`) | Không | Mở trang đó | Không | Không |
| Công trình (`project`) | Công trình nhà ở, Công trình kinh doanh, trong đó là công trình của mảng; công trình chưa chọn mảng ở cuối, dưới dòng "Chưa chọn mảng" | Mở, đóng nhánh | Tạo công trình | Trong một mảng |
| Sản phẩm quảng cáo (`advertising-card`) | Cụm, rồi sản phẩm, rồi card | Mở, đóng nhánh | Tạo card, ở dòng sản phẩm, chọn sẵn sản phẩm đó | Trong một sản phẩm |
| News (`news`) | Các bài | Mở, đóng nhánh | Tạo bài | Theo ngày đăng, mới trước |
| Giới thiệu (`page-copy`) | Không | Mở trang Giới thiệu | Không | Không |
| Chung cả site | Menu toàn màn hình (`menu`), Thông tin liên hệ (`contact`) | Mở, đóng nhánh | Không | Không |

Dòng theo cây của PrintWork: mũi tên và icon chung một chỗ ở đầu dòng. Nhánh đóng chỉ có mũi tên sang phải. Nhánh mở có icon; rê chuột hoặc focus vào dòng thì icon đổi thành mũi tên xuống. Lá có icon ở đúng chỗ đó. Bấm chỗ đó mở, đóng nhánh; bấm tên thì mở bản ghi, dòng không có bản ghi thì mở, đóng nhánh. Dòng con thụt vào, có đường nối dọc bo góc vào từng dòng và dừng ở dòng cuối của nhánh. Nhánh mở ghi số bản ghi bên trong; nút + hiện thay số khi rê chuột hoặc khi dòng có focus. Lần đầu mọi nhánh đóng; CMS nhớ nhánh đang mở theo tài khoản ([bố cục CMS R14](cms-layout.md#r14-bố-cục-mặc-định-và-lưu)). Trình đọc màn hình đọc là cây, đọc kết quả tìm và chỗ mới của dòng vừa xếp; Enter hoặc Space bấm dòng đang focus, phím khác ở [bảng phím](cms-keymap.md#r2-bảng-phím). Dòng đang focus mất đi thì dòng cha có focus.

Mỗi dòng ghi tên, email người sửa cuối (owner 2026-11-28) và giờ sửa, và các nhãn: "Chưa đăng" (`draft`), "Đang xử lý media" (`pending > 0`), "Lỗi media" (có biến thể `error`), "Chưa lưu" (tài khoản có nháp, trên máy này hoặc trên server). Email và giờ sửa nằm ở tooltip của dòng, cuối dòng chỉ hiện một thứ theo thứ tự: Lỗi media, Đang xử lý media, Chưa lưu, rồi ngày sửa ([design system R8](cms-ui-system.md#r8-thành-phần-dùng-chung)). Không có nhãn hay bộ lọc "Thiếu EN": EN bắt buộc ([nội dung CMS R2](cms-content.md#r2-hai-ngôn-ngữ), owner 2026-11-29), bài thiếu EN là "Chưa đăng". Ô tìm lọc theo tên, bỏ dấu; bộ lọc: Tất cả, Chưa đăng, Có lỗi. Trong CMS, "Chưa đăng" nói về bài chưa đủ để lên site, "Chưa lưu" và "nháp" nói về phần mình sửa mà chưa bấm Lưu. Đang tìm hoặc lọc thì cây tìm ở mọi danh sách và chỉ còn dòng khớp cùng các dòng cha, mở sẵn; bỏ tìm thì về đúng các nhánh đã mở. Bấm một dòng mở bản ghi đó trong workspace theo [dock R5](cms-dock.md#r5-tab-bản-ghi-trong-workspace) (một lần bấm là tab tạm, bấm đúp là tab giữ); Thuộc tính theo tab đang chọn. Menu chuột phải của dòng: "Mở trên staging", "Đưa lên", "Đưa xuống", "Đưa vào thùng rác" ([editor vận hành R4](cms-editor-ops.md#r4-thùng-rác)). Mục không áp dụng thì không có trong menu: bản chưa đăng chưa có trang trên staging nên không có "Mở trên staging", bản ghi cố định không có "Đưa vào thùng rác", dòng không xếp được hay đã ở đầu, cuối không có "Đưa lên", "Đưa xuống", và menu không còn mục nào thì không mở ([bố cục CMS R10](cms-layout.md#r10-menu-chuột-phải)). Mở một dòng thì focus ở lại dòng đó. Chữ tìm, bộ lọc và nhánh đang mở giữ nguyên khi đổi bố cục.

Tạo mới mở một hộp thoại: tên tiếng Việt (bắt buộc) và các trường phân loại bắt buộc của kiểu (News: nhóm tin; công trình: mảng và loại; card: sản phẩm chính). `id` và slug VI tự sinh từ tên (chữ thường, bỏ dấu, nối bằng gạch ngang), sửa được trong hộp thoại; `id` không đổi sau khi tạo. Bấm "Tạo" gọi `create`, mở bản ghi mới ở trạng thái Chưa đăng; 409 thì dưới ô "Định danh" ghi "Tên định danh này đã có, đổi tên khác." và hộp thoại giữ nguyên dữ liệu đã gõ. Mọi lỗi của một ô nằm ngay dưới ô đó; còn ô sai thì nút "Tạo" tắt.

Công trình trong một mảng và card trong một sản phẩm xếp được bằng tay kéo ở cuối dòng ([hệ giao diện CMS R8](cms-ui-system.md#r8-thành-phần-dùng-chung)), tay kéo thay chỗ của ngày sửa. Xếp xong thì gọi lệnh `reorder` với toàn bộ danh sách id theo thứ tự mới; công trình giữ một dãy chung cho cả site, nên xếp trong một mảng chỉ đổi chỗ các công trình của mảng đó với nhau. 409 (danh sách đã đổi ở máy khác) thì tải lại danh sách và báo "Danh sách vừa đổi, xếp lại giúp."; lỗi khác thì trả thứ tự cũ. Alt + mũi tên lên, xuống dời dòng đang focus. Đang tìm hoặc lọc thì không xếp được. Danh sách tải lỗi thì cuối nhánh có dòng "Chưa tải được danh sách. Thử lại", bấm là tải lại.

**Cụm và sản phẩm quảng cáo.** Dòng cụm và dòng sản phẩm có menu chuột phải riêng; luật của các thay đổi ở [phân loại R2](../site/advertising-taxonomy.md#r2-dữ-liệu-phân-loại-sửa-được).

| Dòng | Mục của menu |
| --- | --- |
| Cụm | Đổi tên (tên và tên ngắn trên thanh lọc, VI và EN), Đưa lên, Đưa xuống, Thêm sản phẩm |
| Sản phẩm | Đổi tên (VI và EN), Đưa lên, Đưa xuống trong cụm, Chuyển cụm |

- Alt + mũi tên lên, xuống cũng dời dòng đang focus, mỗi lần một chỗ. Hai loại dòng này không có tay kéo.
- Thêm sản phẩm hỏi tên, một câu giới thiệu và link, VI và EN; link tự theo tên tới khi người dùng gõ link riêng. Chuyển cụm ghi rõ link cũ tự chuyển tới link mới nào.
- Mỗi hộp thoại ghi rằng thay đổi lên staging ngay, không qua bản nháp. Xong thì dòng đó có focus, nhánh chứa nó mở sẵn.
- Người khác vừa sửa phân loại thì hộp thoại báo "Phân loại vừa được người khác sửa. Hãy làm lại." và giữ mọi chữ đã gõ.
- Dòng của sản phẩm chưa đủ card để có trang ghi "còn thiếu n card" thay cho số card.

**Tên gọi.** Mỗi tên một nghĩa trong cả CMS (bảng owner duyệt 2026-12-28):

| Tên | Nghĩa |
| --- | --- |
| Bài | Chỉ bài News. Công trình gọi là công trình, card gọi là card, trang chuẩn gọi là trang; câu không biết loại thì gọi là mục (`src/cms/nouns.ts`) |
| Công trình nhà ở, Công trình kinh doanh | Hai nhánh trong Công trình; "Nhà ở", "Kinh doanh" là hai trang chuẩn |
| Sản phẩm quảng cáo, Card | Nhánh của các card; một card. Trong nhánh: cụm, rồi sản phẩm |
| Nhóm tab, Nhóm tin, Loại máy, Group | Trang và các tab Viewport của nó; phân loại News; phân loại cỡ màn hình; một khung chứa tab của workspace |
| Chỗ cần sửa, Tình trạng site, So với site chính, Thư viện media | Tên bốn panel; câu cũ của owner ghi "Kiểm tra hiển thị", "Trạng thái", "So sánh", "Media" là bốn panel này |
| Cỡ màn hình | Một cỡ của viewport; trong code và spec còn gọi là profile |

```gherkin
Given panel Nội dung đang mở lần đầu
Then cây có Trang chủ, Nhà ở, Kinh doanh, Công trình, Sản phẩm quảng cáo, News, Giới thiệu, Chung cả site, mọi nhánh đóng
And bộ lọc là Tất cả, Chưa đăng, Có lỗi
When bấm + ở dòng News, gõ tên "Chọn màu gỗ cho phòng ngủ", chọn nhóm rồi bấm Tạo
Then bài mới có id "chon-mau-go-cho-phong-ngu", nhãn "Chưa đăng" và mở ở Xem trước
```

### R3. Xem trước

Khung xem trước là một `iframe` cùng origin, chạy cùng CSS, JS và motion của site ([CMS R7](cms.md#r7-xem-trước-gần-11-với-site)). Ba nguồn, không có renderer thứ hai:

| Trang | Nguồn HTML |
| --- | --- |
| Bài News, chi tiết công trình | Module thuần `renderBlockPage` mà build dùng, chạy trong trình duyệt trên dữ liệu đang sửa |
| Trang chuẩn | Trang nguồn có sẵn vỏ (`admin/pages/standard/<id>.html`), rồi `fillPageSource` và `renderStandardPage` của `scripts/site/page-source.mjs` mà build dùng: menu, liên hệ, logo khách hàng, slot (R6), dải công trình, tin mới, ảnh hero |
| Dữ liệu chung: menu, liên hệ, logo khách hàng, ảnh hero, dải công trình | Trang chuẩn đang dùng nó: ảnh hero hiện trên trang của nó, còn lại hiện trên trang chủ |
| Card | Trang của card: khuôn trang Advertising (`admin/pages/advertising.json`), rồi `fillPageSource` và `renderCardPage` của `scripts/site/advertising-card-page.mjs` mà build dùng. Script của trang đọc catalog của lần dựng gần nhất, thay card đang mở bằng dữ liệu đang sửa; card mới xếp cuối lưới. Card chưa có ảnh thì chưa có trang: panel ghi "Card chưa có ảnh nên chưa xem trước được." |

Dữ liệu của các bản ghi khác trên trang lấy từ lệnh `context`. Bài mới chưa có mô tả, ảnh bìa, ngày đăng hay khối nào vẫn xem được: chỗ thiếu để trống, ngày là hôm nay. Trang không dựng được thì khung không giữ trang của bản ghi mở trước đó. Trang nằm cùng origin với CMS, nên một bản ghi có thẻ HTML ở trường không cho phép, hoặc kích thước không phải số, thì xem trước dừng, dù bản ghi đó không phải bản đang mở. Mục thiếu EN (bản đang mở, hay một mục khác của trang như logo khách hàng) vẫn xem được, chỗ thiếu để trống ở bản English; chỉ lần dựng site mới dừng ([nội dung CMS R2](cms-content.md#r2-hai-ngôn-ngữ)). Trang không dựng được thì dòng báo ghi lý do và nói đó là lỗi của CMS khi panel Chỗ cần sửa không có mục nào; dữ liệu của xem trước tải lỗi thì CMS tự thử lại sau 5 giây.

Một bản ghi hiện cùng lúc ở nhiều cỡ màn hình trên một canvas; cỡ, zoom, thanh nút và nhịp cập nhật theo [canvas xem thử](cms-viewports.md) (owner 2026-12-14, duyệt 2026-12-27, thay thanh sáu mốc 384 tới 1920). Khung đang có chữ sửa tại chỗ thì đứng yên tới khi sửa xong (R5); các viewport khác vẫn theo. Nút "Tiếng Việt"/"English" đổi ngôn ngữ xem trước; bản nháp chưa đủ EN vẫn xem được bản English, chỗ trống hiện trống và panel Còn thiếu ghi chip. "Chế độ sửa"/"Chế độ xem" bật tắt overlay; chế độ xem tương tác như khách, link rời trang bị chặn kèm thông báo. "Mở trên staging" mở URL của trang trên staging trong tab mới, mờ khi bản ghi chưa `published`.

Media chưa có biến thể hiện bằng bản gốc qua lệnh `media-file`, với vùng crop áp bằng CSS, và góc khung ghi "bản xem trước". Lưới dưới trang card xếp như ở site thật: trang card trên site cũng không có thứ tự dựng sẵn cho điện thoại; thứ tự đó chỉ có ở trang danh sách.

```gherkin
Given đang sửa một bài News, canvas có viewport Điện thoại và Laptop
When đổi xem trước sang English rồi về Tiếng Việt
Then cả hai viewport tải lại, chữ vừa sửa chưa lưu vẫn còn, viewport đang chọn cuộn khối đang chọn vào giữa
And HTML của preview bằng HTML build sinh ra từ cùng dữ liệu
```

### R4. Soạn bài News và công trình

**Asset** liệt kê ảnh và video của trang đang mở thành các nhóm gập được, mỗi ảnh một ô nhỏ. Bấm một ô thì viewport đang chọn cuộn tới ảnh đó và Thuộc tính hiện nó; chọn ảnh trên trang thì ô của nó được viền và cuộn vào tầm nhìn.

| Trang | Nhóm | Làm được ở Asset |
| --- | --- | --- |
| Trang chủ | Ảnh hero, các phần có ảnh, Dải công trình, Logo khách hàng | Thêm ảnh hero, thêm logo, xếp logo |
| Nhà ở, Kinh doanh | Ảnh hero, các phần có ảnh | Thêm ảnh hero |
| Giới thiệu | Các phần có ảnh | Không |
| Công trình, News | Ảnh đầu trang (khi khối đầu là ảnh phủ kín), Ảnh trong bài | Thêm từ thư viện, xếp, gỡ |
| Card | Ảnh của card | Thêm từ thư viện, xếp, gỡ |
| Menu, Liên hệ | "Trang này không có ảnh." | Không |

Xếp bằng cách kéo ô, bằng Alt + mũi tên trên ô, hoặc bằng nút "Đưa lên trước", "Đưa ra sau" dưới nhóm; gỡ bằng nút "Gỡ" ở đó. Gỡ xong thì ô kế tiếp có focus. Logo xếp xong là ghi ngay như ở panel Nội dung (R2).

**Thuộc tính** có hai vùng, vạch chia kéo được hoặc dời bằng phím mũi tên, và máy nhớ chỗ của vạch (owner 2026-12-28: bỏ các tab). Vùng trên là chỗ đang chọn trên trang: tên, chữ của một khối, một ảnh với nút đổi, cắt, điểm giữ và alt; chưa chọn gì thì ghi "Bấm một chữ hoặc ảnh trên trang để sửa." Vùng dưới, "Chung của trang", có những gì không bấm được trên trang, trong các phần gập được:

| Phần | Trường |
| --- | --- |
| Phân loại và link | Nhóm tin, ngày đăng và ô "Hiện ở trang chủ" (News, [News R4](../site/news.md#r4-news-trên-các-trang-khác)); mảng, loại (công trình); slug VI, EN |
| Google | Tiêu đề SEO VI, EN (công trình) |
| Ảnh bìa | Chọn trong media của trang, điểm giữ |
| Layout | Hình thu nhỏ của từng layout thuộc kiểu ([News R3](../site/news.md#r3-trang-bài), [công trình R4](../site/projects.md#r4-ảnh-và-video-công-trình)) |
| Card ngoài danh sách | Công trình ([editor media R7](cms-editor-media.md#r7-card-công-trình)) |

Card có ở đây sản phẩm, tag và khung ([editor media R6](cms-editor-media.md)); trang chuẩn chỉ có ghi chú chữ mẫu (R6). Mô tả của bài News và công trình bấm được trên trang, nên sửa ở vùng trên. Tên hay mô tả còn trống thì trang không có chữ để bấm, nên vùng dưới có link "Thêm tên", "Thêm mô tả"; card chưa có ảnh thì chưa có trang, nên có cả "Sửa tên", "Sửa mô tả". Menu và Liên hệ chỉ có một biểu mẫu, không chia vùng (R7).

Phần Layout: mỗi layout một dòng, bên trái là hình thu nhỏ, bên phải là tên layout ("6 tới 11 media"), ô xanh kèm khoảng số ảnh, ô vàng kèm khoảng số ảnh slider (layout có slider mới có dòng này) và ở đáy là dòng "thêm n media" hoặc "bớt n media" (owner 2026-12-14). Hình thu nhỏ của mỗi layout là một trang đứng thu nhỏ đọc từ trên xuống (owner 2026-11-28), mọi layout cùng cỡ, không ghi số, trích dẫn là dấu ngoặc kép (owner 2026-12-14, 2026-12-26): khối media vẽ thành ô đúng kiểu xếp theo số media của bài (kẹp vào khoảng của layout), ô ảnh màu xanh, ô slider màu vàng; khối chữ là đường kẻ xám; nghĩa của hình và màu nằm trong icon giải thích ở đầu phần; khối cuối chung của mọi layout (liên hệ nhanh, tin khác, nút kêu gọi, slider công trình) không vẽ; trích dẫn chỉ vẽ khi bài có. Layout có mức media thấp nhất không vượt số media của bài thì mở; layout cao hơn mờ và ghi "thêm n media để mở"; layout có mức cao nhất nhỏ hơn số media ghi "bớt n media hoặc chọn layout lớn hơn". Trang `legacy` hiện một ô "Layout riêng (trang có trước CMS)", không chọn được cho bài khác. Chọn layout thì editor chia media vào khối bằng `assignMedia` theo thứ tự trong Asset và dựng lại preview. Người soạn không thêm, bớt hay đổi thứ tự khối; khối `quote` có một công tắc "Có trích dẫn" ở cuối phần Layout (khối chưa có thì chưa chọn được để bật).

Trên preview: bấm một chữ để sửa tại chỗ (R5); bấm một khung ảnh để mở khung crop ([editor media R4](cms-editor-media.md#r4-khung-crop)); bấm ảnh hoặc video thì thanh viewport có nút đổi và gỡ ([canvas R7](cms-viewports.md#r7-thanh-viewport-và-mở-viewport-thành-panel-riêng)); kéo một ảnh từ panel Thư viện media thả vào một khung để đổi ảnh của khung đó. Khối `facts-grid` sửa từng ô nhãn và giá trị tại chỗ.

Panel Chỗ cần sửa (mép phải, tên tab kèm số mục) chạy `shapeErrors` và `fullErrors` của `src/cms/contract.ts` ngay trong trình duyệt sau mỗi thay đổi; mỗi dòng ghi lỗi bằng tiếng Việt và bấm vào thì chọn đúng chỗ trên preview hoặc đúng trường. Trường chữ, link, alt còn trống hiện thành chip đầu panel, sau nhãn "Còn trống:", mỗi trường một chip ghi ngôn ngữ và chỗ, ví dụ "EN: Tên", "EN: Mô tả", "EN: Link", "VI: Khối 4, chữ", "EN: Khối 3 mục 2, tiêu đề", "EN: Alt ảnh" (owner 2026-11-29); chip EN màu tím, chip VI màu vàng; bấm chip chọn chỗ đó như một dòng; chữ của một khối thì con trỏ vào đúng ô chữ, và ô đó cũng có dòng lỗi. Lỗi khác vẫn là dòng, kể cả lỗi phải so với bản ghi khác (ảnh đã nằm ở trang khác, card làm nhóm Advertising thiếu khung): panel đọc nơi dùng ảnh và card đã đăng từ lệnh `context`, nên báo giống lúc lưu. Ô có lỗi thì có dòng lỗi ngay dưới ô; thiếu tiếng Anh thì lỗi nằm ở ô EN. Đầu vùng "Chung của trang" có badge "Thiếu n". Hai ô slug của bài đã `published` có icon giải thích "Bài đã đăng mà đổi link thì link cũ sẽ tự chuyển sang link mới."

Bản đồ trang nằm cạnh canvas, không còn trong Thuộc tính ([canvas R5](cms-viewports.md#r5-một-thanh-công-cụ-minimap-và-bản-đồ-trang)).

```gherkin
Given bài News có 5 media, đang ở layout "2 tới 5 media"
When mở phần Layout ở Thuộc tính
Then layout "6 tới 11 media" mờ và ghi "thêm 1 media để mở"
When thêm 1 media rồi chọn layout "6 tới 11 media"
Then preview dựng lại với chuỗi khối của layout đó, media đặt theo thứ tự trong Asset
```

```gherkin
Given Trang chủ đang mở, chưa có gì chưa lưu
When bấm một ảnh hero trong Asset rồi đổi điểm giữ, và sửa một chữ trên trang
Then tab "Trang chủ" ghi "Chưa lưu 2 thay đổi", vùng trên của Thuộc tính hiện chữ vừa bấm
When bấm Lưu
Then cả ảnh hero và chữ được lưu, dấu chưa lưu mất
```

### R5. Soạn chữ

Bấm một chữ trên preview thì chữ đó thành ô sửa tại chỗ (`contentEditable="plaintext-only"`), ở mọi viewport của canvas và ở panel Viewport riêng, không cần chọn trước (owner 2026-12-27). Chữ sửa được là slot chữ của bốn trang chuẩn, chữ trong khối, tên và mô tả của bài News, công trình, mô tả và tên của card (tên nằm ở dòng dưới nút Zalo); ảnh của card có tên hay mô tả riêng thì trang hiện chữ đó, chữ của card lúc ấy sửa ở Thuộc tính. Chữ của menu sửa tại chỗ khi mở menu ở Nội dung (R7, owner 2026-12-28). Liên hệ, Logo, Dải công trình sửa ở Thuộc tính. Ô Thuộc tính hiện cùng chữ đó ở hai ô VI và EN.

- Ô sửa hiện chữ của ngôn ngữ đang xem, kèm dấu như lúc lưu (`Nội thất *gỗ*`); xong thì chữ trở lại chữ nghiêng, chữ đậm. Đoạn văn nhiều đoạn là một ô, cách nhau một dòng trống. Dán chỉ nhận chữ thuần.
- Bấm trong khung của một dòng chữ là bấm vào chữ đó, cả khi chữ còn đang chạy vào trên một tấm ảnh.
- Mỗi phím vào nháp ngay như gõ ở Thuộc tính; các viewport khác theo sau 300 ms, viewport đang gõ đứng yên tới khi sửa xong. Bấm vào rồi ra mà không gõ thì nháp không đổi.
- Kết thúc bằng Esc, bấm ra ngoài, hoặc Enter ở chữ một dòng. Chữ nhiều dòng thì Enter xuống dòng. Enter và Esc khi bộ gõ đang ghép chữ là của bộ gõ. Sang cửa sổ của chương trình khác thì ô sửa còn nguyên.
- Ctrl+Z trong ô là hoàn tác chữ của ô. Nút Hoàn tác kết thúc ô sửa trước rồi hoàn tác bước của nháp. Mỗi lần mở ô là một bước riêng, dù mở lại ngay.
- Bấm chữ của link hoặc nút thì sửa chữ, không mở link.
- Chữ đã gõ không mất khi sửa xong. VI và EN chưa cùng dãy dấu thì trang vẫn hiện dấu của ngôn ngữ đang xem, Chỗ cần sửa vẫn báo. Lỗi khác, như dấu mở thiếu dấu đóng, thì trang chưa dựng được: chữ vừa gõ ở lại chỗ của nó với viền đỏ.
- Số đoạn đổi thì các khung tải lại và giữ vị trí cuộn.

Bộ nút chữ cũng đứng trên hai ô VI và EN ở vùng trên của Thuộc tính, sau tên kiểu chữ của chỗ đang chọn (Tiêu đề, Đoạn chữ, Trích dẫn, Nhãn, Chữ hero), và tác động vào ô vừa dùng (owner 2026-12-28 phân loại thành từng dạng văn bản). Tên và Mô tả của trang cũng là hai kiểu như vậy. Nút tác động vào phần đang bôi; không bôi thì vào từ ở con trỏ, riêng Chỉ số trên thì vào số vừa gõ. Ctrl+B, Ctrl+I, Ctrl+U là Đậm, Nghiêng, Gạch chân khi đang gõ chữ nhận dấu đó. Ctrl+Z trong ô bỏ được cả lần bấm nút.

Khi đang sửa chữ, cụm ngữ cảnh của toolbar xem trước ([dock R6](cms-dock.md#r6-toolbar-trong-panel-xem-trước)) hiện đúng các nút chỗ đó cho phép ([nội dung CMS R8](cms-content.md#r8-soạn-chữ)); không có thanh nổi cạnh chữ (owner 2026-11-28):

| Nút | Dữ liệu lưu | Hiện trên site |
| --- | --- | --- |
| Đậm | `**chữ**` | `<strong>` |
| Nghiêng | `*chữ*` (dấu sẵn có của dòng hero) | `<em>` |
| Gạch chân | `__chữ__` | `<u>` |
| Chỉ số trên | `^2^` | `<sup>` |
| Link | `[chữ](page:<id trang>)` hoặc `[chữ](https://…)` | `<a>`; link nội bộ chọn trang trong danh sách, không gõ URL |
| Xuống dòng chủ ý | ký tự xuống dòng trong đoạn | `<br>` |
| Không tách dòng | dấu cách không ngắt (U+00A0) giữa các từ | giữ cụm trên một dòng |
| Danh sách | dòng bắt đầu bằng "• " hoặc "1. " | `<ul>`, `<ol>` (khối `paragraph` và slot cho phép); ở mô tả thì mỗi dòng một hàng, dấu đầu dòng treo |
| Thụt đầu dòng | ký tự tab ở đầu dòng | hàng thụt vào một tab (chỉ mô tả; tắt khi dòng đang là danh sách) |

Dữ liệu là chuỗi thuần kèm các dấu trên; một hàm thuần `inlineMarks` dùng chung cho build, preview và validator đổi dấu thành thẻ và thoát mọi ký tự HTML khác, nên không HTML, CSS hay script thô nào tới được trang. Đoạn mới trong khối `paragraph` là một dòng trống như dữ liệu hiện có. Mỗi chỗ có đúng một kiểu đoạn do khối hoặc slot quyết định; người soạn không chọn cỡ, màu, font. Dấu `\` đứng trước `*`, `_`, `^`, `[`, `\` biến ký tự đó thành chữ thường. Một chữ mang được nhiều kiểu Đậm, Nghiêng, Gạch chân cùng lúc, luôn ghi theo một thứ tự (đậm ngoài, nghiêng giữa, gạch chân trong: `***__chữ__***`); ngoài ca đó dấu không lồng nhau, nút không đổi chữ của link và chỉ số trên. Chữ trên trang vốn đã ở độ đậm 600, mức cao nhất của site, thì không có nút Đậm; dấu mở thiếu dấu đóng trên cùng dòng là lỗi. VI và EN của một chỗ phải có cùng dãy dấu và ngắt dòng, vì site ghép từng đoạn VI với đoạn EN tương ứng. Bộ kiểm chữ (chữ mồ côi, dòng ngắt chủ ý kết thúc bằng dấu câu) chạy khi rời ô và ghi lý do dưới hai ô VI, EN, không chặn lưu; mô tả và các dòng của danh sách không tính; `save` vẫn từ chối theo validator.

| Kiểu chỗ chữ | Dấu nhận |
| --- | --- |
| `title`: tiêu đề mục trong khối, slot tiêu đề | Đậm, nghiêng, gạch chân, xuống dòng, không tách dòng |
| `body`: khối `paragraph`, slot thân bài | Đậm, nghiêng, gạch chân, chỉ số trên, link, xuống dòng, không tách dòng, danh sách |
| `quote` | Đậm, nghiêng, gạch chân, xuống dòng, không tách dòng |
| `small`: ô `facts-grid`, chú thích, slot nhãn, link, chữ ngắn | Đậm, nghiêng, gạch chân, chỉ số trên, không tách dòng |
| Dòng hero của bài | Nghiêng, không tách dòng; mỗi dòng nhiều nhất một chỗ nghiêng |
| `name`: tên của bài News, công trình | Đậm, nghiêng, gạch chân, không tách dòng |
| `card`: mô tả của bài News, công trình, card | Đậm, nghiêng, gạch chân, xuống dòng, không tách dòng, danh sách, thụt đầu dòng |
| `plain`: tên card, tiêu đề SEO, alt, slug, mọi tên khác | Không dấu nào |

```gherkin
Given đang sửa một khối paragraph của bài News
When bôi "25 m2", sửa thành "25 m" rồi gõ 2 và bấm Chỉ số trên
Then dữ liệu lưu "25 m^2^", preview hiện m² bằng thẻ sup
When dán một đoạn có thẻ <b> từ trang web khác
Then chỉ chữ thuần được dán, không thẻ nào vào dữ liệu
```

```gherkin
Given đang gõ "Gỗ sồi cho phòng khách" vào một đoạn chữ ở viewport Laptop
When bôi "Gỗ sồi", bấm Gạch chân rồi nhấn Ctrl+B
Then chữ thành "**__Gỗ sồi__** cho phòng khách", mép trái của CMS đứng yên
When nhấn Ctrl+Z
Then chữ còn "__Gỗ sồi__ cho phòng khách"
```

```gherkin
Given trang Nhà ở mở ở ba viewport, bản tiếng Việt
When bấm một đoạn chữ ở viewport Tablet rồi gõ thêm " mới"
Then ô VI của Thuộc tính và hai viewport kia có chữ mới, không khung nào tải lại
When nhấn Esc
Then viewport Tablet hiện đoạn chữ như trên site
When gõ "Nhà *gỗ" vào một tiêu đề rồi bấm ra ngoài
Then tiêu đề giữ chữ vừa gõ với viền đỏ, Chỗ cần sửa báo dấu mở thiếu dấu đóng
```

### R6. Trang chuẩn

Trang chủ, Nhà ở, Kinh doanh, Giới thiệu sửa theo slot ([nội dung CMS R6](cms-content.md#r6-trang-chuẩn)). Mỗi chỗ sửa được trong `<main>` của bốn trang mang thuộc tính `data-slot="<id>"` viết sẵn trong HTML nguồn; `id` có dạng `<section>.<tên>` (ví dụ `hero.title-1`, `intro.body`, `process.step-3.image`), duy nhất trong trang và không đổi khi HTML quanh nó đổi. Kiểu `page-copy` có đúng bốn bản ghi cố định `home`, `residential`, `commercial`, `about`, mỗi bản ghi là `{ slots: { <id>: { vi, en } } }` cho chữ và `{ slots: { <id>: { mediaId, crop } } }` cho media; slot không có trong bản ghi thì trang giữ nội dung viết sẵn trong HTML. Hàm thuần `fillSlots(html, record, locale)` dùng chung cho build và preview điền slot. Một slot chữ là một phần tử khối (tiêu đề, đoạn, chú thích, mục danh sách, nút đứng riêng): phần nghiêng trong tiêu đề là dấu của cùng slot, không phải slot riêng; khối có chữ con gắn chuyển động riêng thì mỗi chữ con là một slot `small`. Tên theo thẻ: `h1` tới `h6` là `title`, đoạn là `body`, còn lại `label`, `caption`, `link`, `text`. Khóa gán một lần bằng `scripts/cms/assign-slots.mjs` rồi sống trong HTML, đóng băng bằng `tests/site/fixtures/slots.json`: PR thêm hay đổi chỗ sửa được trên bốn trang tự đặt `data-slot` và sửa fixture trong cùng PR (`assign-slots.mjs --check` báo khi lệch).

Overlay vẽ viền khi rê chuột lên một slot, viền đậm khi chọn; chữ sửa theo R5, media theo khung crop. Xóa hết chữ của một slot thì slot hiện chữ mẫu, xóa media thì hiện `placeholder-ngang` hoặc `placeholder-doc` theo khung; lưu được, site hiện đúng chữ mẫu đó, và editor ghi ở vùng "Chung của trang" của Thuộc tính "n chỗ đang hiện chữ mẫu trên site" kèm link tới từng slot. Bấm một slot trên preview thì vùng trên của Thuộc tính hiện slot đó, với tên phần của trang chứa nó; ảnh của trang nằm ở Asset theo từng phần, tên phần là tiêu đề của phần đó, và bấm một ảnh ở Asset thì preview cuộn tới nó (R11). Bấm một ảnh thì khung cắt mở và giữ focus; nút Cắt ở ô thì chờ trang tải xong nếu nó đang tải lại ([editor media R4](cms-editor-media.md#r4-khung-crop)). Ảnh đổi hay gỡ ngay ở ô, hoặc bằng nút trên thanh viewport ([canvas R7](cms-viewports.md#r7-thanh-viewport-và-mở-viewport-thành-panel-riêng)); ảnh mới tự cắt giữa theo tỉ lệ của slot. Số mục của một cụm (portal, bước quy trình, mốc thời gian, cam kết, ảnh gallery) là layout: bản đầu không thêm, không bớt. Header, menu, footer, floating CTA nằm ngoài `<main>` nên không chọn được trên preview; chúng sửa ở R7.

```gherkin
Given đang sửa trang Nhà ở
When xóa hết chữ của slot intro.body rồi bấm Lưu
Then lưu được, Thuộc tính ghi "1 chỗ đang hiện chữ mẫu trên site", lần dựng sau slot đó hiện chữ mẫu đúng khung
When gõ lại chữ rồi Lưu
Then lần dựng sau trang Nhà ở hiện chữ mới ở đúng slot, phần còn lại của trang không đổi
```

### R7. Menu, liên hệ và danh sách của trang

Các phần không nằm trong `<main>` hoặc là danh sách dữ liệu sửa bằng biểu mẫu trong panel Thuộc tính; preview dựng lại sau mỗi thay đổi. Ảnh hero, Dải công trình và logo mở cùng trang chứa chúng: bấm chúng trên trang hoặc ở Asset thì biểu mẫu hiện ở vùng trên của Thuộc tính (R4), và chúng lưu cùng trang (R8).

| Mục | Sửa được | Luật |
| --- | --- | --- |
| Menu | Tên, tên đầy đủ VI/EN, link, thứ tự của 6 mục lớn; mục con thêm, xóa, sửa, kéo thả | Luôn đủ 6 mục lớn; link chọn trong danh sách trang, bài đã đăng, kênh liên hệ, hoặc gõ địa chỉ trang web khác ([nội dung CMS R7](cms-content.md#r7-menu-liên-hệ-và-cta)); bấm tên một mục để mở ô sửa, mỗi lúc một mục mở; mục con trỏ công trình hay tin để trống tên thì hiện tên bài |
| Liên hệ | Zalo, hotline, văn phòng, mạng xã hội; kênh và chữ của từng nút CTA | Một nguồn `contact`, mọi nút trên site đọc từ đó; hotline và văn phòng gõ số như hiện trên site, link gọi tự theo số (số 0 đầu thành +84); nút dùng kênh chưa có link được ghi ở Chỗ cần sửa |
| Ảnh hero của Trang chủ, Nhà ở, Kinh doanh | Thêm từ thư viện, đổi ảnh, gỡ, điểm giữ, chuyển động trên điện thoại (lùi ra, hoặc lia về một phía), alt | Mỗi trang còn ít nhất một ảnh; thứ tự do site xáo nên không xếp, và ảnh đang sửa đứng yên ở trước trong mọi viewport, chọn chỗ khác thì slideshow chạy tiếp; lia bắt đầu từ điểm giữ; ảnh mới là nháp tới khi bấm Lưu; ảnh hero có sẵn của Trang chủ là ảnh trang trí nên không có ô alt. Ảnh hero của trang công trình có cùng ô Điểm giữ và Chuyển động trên điện thoại (owner 2026-12-28), lưu trong khối của bài |
| Dải công trình trang chủ | Mỗi chỗ trong dải: chọn công trình `published`, chọn một ảnh của công trình đó, cắt ảnh; kéo thả thứ tự | Luôn đúng 5 công trình (owner 2026-12-28), nên không có nút gỡ, và chọn một công trình là thay công trình đang ở chỗ đó; chưa chọn ảnh thì hiện ảnh bìa; đổi công trình thì ảnh đã chọn mất theo; đổi ảnh ở đây không đổi trang công trình; bấm ảnh trên site vẫn mở trang của công trình |
| Logo khách hàng | Thêm (nút + ở nhóm Logo khách hàng của Asset: file SVG và tên VI, EN; bấm Lưu thì lên trang), đổi file, tên, gỡ, kéo thả thứ tự | Còn ít nhất 6 logo (owner 2026-12-28): đủ 6 thì nút gỡ tắt và ghi lý do; SVG qua kiểm an toàn ([editor media R2](cms-editor-media.md#r2-upload-ảnh)); xếp thứ tự ở Asset |

Menu sửa được ngay trên viewport (owner 2026-12-28):

- Mở dòng "Menu toàn màn hình" ở Nội dung → Chung cả site thì mọi viewport hiện menu đang mở trên Trang chủ. Tên của 6 mục lớn và tên riêng của mục con gõ được tại chỗ như chữ khác của trang (R5), Enter là xong. Mục con để trống tên thì trang hiện tên của bài mà nó trỏ tới, nên không gõ được ở đây.
- Bấm một mục trên viewport thì mục đó mở ở Thuộc tính. Vào một ô ở Thuộc tính thì viewport đang chọn cuộn menu tới mục đó.
- Thêm, gỡ, xếp mục con, đổi link và sửa tên đầy đủ vẫn ở Thuộc tính. Ba bài mới nhất ở nhóm Tin tức do site tự thêm, không có trong biểu mẫu.
- Ở chế độ xem, nút đóng và mở menu chạy như trên site. Về chế độ sửa thì menu mở lại.
- Ở mọi trang khác, nút menu của trang mở menu chỉ để xem: bấm một mục không sửa gì và không rời trang. Trên canvas không có nút riêng để mở menu.

```gherkin
Given menu có 6 mục lớn
When mở biểu mẫu Menu
Then mục lớn không có nút xóa; mục con có nút xóa và kéo thả được
When gỡ ảnh hero cuối cùng của trang Kinh doanh
Then lệnh trả 409, biểu mẫu ghi "Trang phải còn ít nhất một ảnh hero"
When đổi chỗ thứ hai của Dải công trình sang công trình khác rồi chọn một ảnh của nó
Then dải vẫn có 5 công trình, thẻ thứ hai trên trang hiện ảnh vừa chọn
```

### R8. Nháp, lưu và xung đột

Mọi thay đổi ghi ngay vào nháp trên máy, với `baseVersion` là `version` của bản đã tải, rồi lên server theo tài khoản; khóa, nhịp gửi, chỗ báo đã lên server hay chưa và hộp thoại hai bản nháp ở [tài khoản CMS R5](cms-account.md#r5-nháp-trên-server). Nhãn ở tooltip của tab (R1): "Chưa đăng" hoặc "Đã đăng" theo bản ghi của tab đang chọn, thêm "Chưa lưu · n thay đổi" khi có nháp; tab có nháp hiện chấm chưa lưu ([dock R5](cms-dock.md#r5-tab-bản-ghi-trong-workspace)). Hoàn tác theo từng thao tác, gõ liên tục một ô gộp một mốc. Panel Chưa lưu liệt kê mọi bản ghi có nháp của tài khoản, mỗi dòng có "Mở" và "Bỏ thay đổi"; nút này hỏi trước như nút trên thanh trên.

Nút "Bỏ thay đổi" cạnh nút Lưu đưa bài đang làm về bản đã lưu, cả khi các bước hoàn tác đã mất vì tải lại trang (owner 2026-12-28). Nó hỏi trước, nêu tên bài, hai nút "Giữ lại" và "Bỏ thay đổi", vì phần đã bỏ không lấy lại được; bài không có gì chưa lưu thì nút tắt. Bỏ xong là bài về bản đã lưu ngay, cả khi mất mạng.

Nháp và hoàn tác đi theo bản ghi, còn lưu đi theo trang: Trang chủ gồm chính nó, các ảnh hero, dải công trình và logo; Nhà ở, Kinh doanh gồm ảnh hero của mình.

- Dấu chưa lưu và số thay đổi của tab cộng mọi bản ghi của trang.
- Lưu gửi lần lượt từng bản ghi có thay đổi. Bản ghi bị từ chối thì giữ nháp, trở thành chỗ đang chọn và thông báo có tên của nó; các bản ghi khác vẫn được lưu. Hộp thoại 409 hỏi từng bản ghi, có tên của nó.
- Hoàn tác tác động lên bản ghi của chỗ đang chọn.
- "Bỏ thay đổi" hỏi một lần rồi bỏ nháp của mọi bản ghi của trang.
- Mở trang thì chỉ tải những bản ghi của trang đang có nháp; bản ghi khác tải khi được chọn.
- Thêm ảnh hero hoặc logo tạo một bản ghi Chưa đăng, bấm Lưu mới lên staging. Gỡ chúng và xếp logo thì ghi ngay, không chờ Lưu, không vào Hoàn tác; gỡ thì hỏi trước và vào Thùng rác.

Bấm Lưu gọi `save` với `baseVersion`. Editor chỉ gửi `mediaId`, `crop`, `focal` và `phoneMove` cho chỗ đặt media. Lưu không đổi site chính: site chính chỉ nhận nội dung qua phát hành, và lần phát hành dừng khi có người vừa lưu thêm so với bản staging đang hiện ([dữ liệu CMS R6](cms-data.md#r6-đường-dựng-trong-ci)). Quay site chính hay staging về bản trước chỉ đổi bản đang chạy, không đổi bản ghi trong CMS ([editor vận hành R3](cms-editor-ops.md#r3-quay-về-bản-trước)).

| Trả về | Editor làm |
| --- | --- |
| 200, `published`, `pending` bằng 0 | Bỏ nháp; ghi "Đã lưu. Đang đưa lên staging." |
| 200, `published`, `pending` lớn hơn 0 | Bỏ nháp; ghi "Đã lưu. Đang xử lý n media, xong sẽ tự lên staging." |
| 200, `draft` | Bỏ nháp; ghi "Đã lưu, chưa đăng. Còn thiếu n mục." và mở panel Chỗ cần sửa |
| 400 | Giữ nháp; đánh dấu từng trường lỗi theo danh sách trả về |
| 409 version | Hộp thoại ghi người và giờ lưu bản kia, hai nút: "Lấy bản mới" (bỏ nháp, tải bản kia) và "Giữ bản của tôi" (lưu lại trên `version` mới) |
| 409 slug (kèm `locale` `vi` hoặc `en`) | Giữ nháp; ô slug của ngôn ngữ đó ghi "Link này đã có bài khác dùng." tới lần sửa sau |
| 400, 413 quá cỡ; 409 `trashed`, `slug-history-full` | Giữ nháp; ghi đúng lý do: bài quá dài, bài đang ở thùng rác, hoặc đã hết chỗ nhớ link cũ |
| 401 hết phiên | Giữ nháp; hỏi đăng nhập lại |
| 403 | Giữ nháp; ghi "Tài khoản không có quyền này." |
| 429, 503, mất mạng | Giữ nháp; ghi "Chưa lưu được, nháp vẫn ở máy này. Thử lại sau." |

Câu trả lời chỉ đổi nháp và trạng thái của bản ghi đã gửi. Người dùng đã mở bản ghi khác thì bản ghi đang mở giữ nguyên, thông báo kèm tên bài đã gửi; phần sửa sau khi bấm Lưu ở lại trong nháp của bài đó, trên `version` vừa lưu.

Mở một bản ghi có nháp mà `baseVersion` nhỏ hơn `version` hiện tại thì hộp thoại 409 hiện ngay, trước khi sửa tiếp. Rời trang khi còn nháp không hỏi lại; Đăng xuất khi còn nháp chưa lên server thì hỏi ([tài khoản CMS R1](cms-account.md#r1-đăng-xuất)).

```gherkin
Given owner và nhân viên cùng mở một bài ở version 4
When owner lưu, rồi nhân viên bấm Lưu
Then nhân viên thấy hộp thoại ghi tên owner và giờ lưu, nháp của nhân viên chưa mất
When nhân viên chọn "Giữ bản của tôi"
Then bài lên version 6 với nội dung của nhân viên, nhật ký có đủ hai lần lưu
```

### R9. Dựng admin, chạy local và CI

`scripts/cms/build-admin.mjs` ghi thư mục `.admin-output/` cho Worker admin (`wrangler.toml` `[assets]`): bản chép đủ `.site-output` trừ `sw.js` (để preview tải CSS, JS, ảnh của site ở đúng URL gốc), cộng `admin/` gồm bundle `admin/app.js` (kèm `app.js.map`) do esbuild gom từ `src/admin/main.ts` và mọi module nó import (ESM, minify; JSX tự động; Dockview import từ gói `dockview`, không qua biến global). `main.ts` chỉ import `app/main.tsx`: React vẽ khung trang (thanh trên, thông báo, hộp thoại xung đột, trang chặn) vào `#app` của `index.html`, dock ở `src/admin/dock/` vẽ các panel trong khung đó ([README app](../../../src/admin/app/README.md)). Cùng thư mục có file tĩnh của admin (`editor.css`, `page-editor.css`, `overlay.js`, `overlay.css`, `records.*`, `status.*`), stylesheet Dockview (`admin/vendor/dockview/dockview.css`), trang vỏ rỗng `admin/preview.html` cho iframe, trang nguồn và script thứ tự ảnh hero cho xem trước (`admin/pages/`) và `admin/repo-files.json` (file nội dung có trong repo). Guard metafile chặn build khi bundle có file ngoài `src/admin/`, `src/cms/`, danh sách module thuần của `src/site/advertising-products/` và của `scripts/site/` ghi trong `build-admin.mjs`, gói `dockview`, `dockview-core`, gói `react`, `react-dom`, `scheduler` ngoài kho `node_modules/.pnpm/` (lời báo `admin bundle imports <file>: not allowed`), hoặc có hơn một bản `dockview-core` hay `react`. Trang editor thay trang chủ của bản chép thành `index.html` ở gốc, có `<base href="/admin/">` để đường dẫn tương đối vẫn trỏ vào `admin/`; `_redirects` chuyển `/admin` và `/admin/` về `/`. Route public không đổi và không có file admin. `pnpm cms:dev` dựng site, dựng admin rồi chạy Worker admin local với D1 local đã seed, mở `http://127.0.0.1:8788/`. Bộ `fast` chạy test đơn vị của các module thuần và `pnpm cms:typecheck`; e2e editor phần nội dung nằm ở bộ `cms-editor`, phần bố cục cùng e2e Tài khoản và e2e báo người đang sửa nằm ở bộ `cms-layout` mà bộ kia kéo theo, chạy đêm hoặc khi PR ghi `Suite: cms-editor` ([ci-test-suites](../shared/ci-test-suites.md#r4-chạy-song-song-và-độc-lập)). Lệnh có tên: `pnpm cms:build` (dựng site rồi dựng admin), `pnpm qa:admin` (e2e editor và e2e Tài khoản, mỗi e2e tự chạy một Worker local với D1 riêng đã seed qua `tests/admin/local-worker.mjs`), `pnpm cms:typecheck` (kiểu của code CMS, [ci-test-suites R14](../shared/ci-test-suites.md#r14-lint-và-kiểm-kiểu-trên-phần-đổi)). Nguồn `src/admin/` (cả `tsconfig.json`) không được chép vào `.admin-output`, chỉ file tĩnh kể trên.

```gherkin
Given pnpm cms:dev đang chạy
When GET / và /admin/app.js
Then 200 với editor và bundle; GET /admin/ là 301 về /; site public không chứa file nào của admin
```

### R10. Giao diện sáng, tối hoặc theo hệ thống

Chỉ đổi giao diện của admin, không đổi site public và không đổi trang trong khung Xem trước (preview giữ UI public). Thanh trên có một nút pill ở mép phải, ba nút chỉ có icon, không có chữ: mặt trời (sáng), mặt trăng (tối), màn hình (theo hệ thống). Cả cụm là một nhóm radio: một chỗ dừng của phím Tab, mũi tên đổi lựa chọn. Mỗi nút có `aria-label` và tooltip tiếng Việt ("Giao diện sáng", "Giao diện tối", "Theo hệ thống"). Lựa chọn lưu theo tài khoản trên server ([tài khoản CMS R4](cms-account.md#r4-cài-đặt-và-bố-cục)), `localStorage` `tt-cms-theme` (`light`, `dark`, `system`) là bộ đệm để áp trước lần vẽ đầu; giá trị khác hoặc không đọc được thì là `system`, lần đầu cũng là `system`. `system` theo `prefers-color-scheme` và đổi ngay khi hệ điều hành đổi. Thuộc tính `data-theme` trên `<html>` giữ lựa chọn và được đặt trước khi vẽ để trang tối không nháy sáng; màu của admin là token `light-dark()` trong `ui/tokens.css` ([hệ giao diện CMS R1](cms-ui-system.md#r1-token-màu-của-hai-theme)), dock đổi giữa `themeLight` và `themeDark` của Dockview. Chữ và nhãn trạng thái ở cả hai giao diện đạt tương phản 4.5:1.

```gherkin
Given hệ điều hành đang ở chế độ tối và nhân viên chưa chọn giao diện
When mở trang gốc /
Then nút "Theo hệ thống" đang chọn, admin tối, dock theo themeDark
When nhân viên bấm "Giao diện sáng" rồi tải lại trang
Then admin vẫn sáng, nút "Giao diện sáng" đang chọn
```

### R11. Nhảy hai chiều và một cửa vào

Trang đang xem và Thuộc tính luôn chỉ cùng một chỗ của bản ghi (owner 2026-12-27). Một chỗ là một khối, một ảnh của khối, một slot, hoặc một mục của dữ liệu chung có mặt trên trang (ảnh hero, công trình của Dải công trình, logo, mục lớn của Menu, kênh và nút của Liên hệ).

| Người dùng làm | Kết quả |
| --- | --- |
| Bấm chữ hoặc ảnh trên trang, ở canvas hay ở panel Viewport riêng | Vùng trên của Thuộc tính hiện chỗ đó, cuộn tới ô của nó và viền ô; là ảnh thì ô của nó ở Asset cũng được viền. Focus ở lại trang, chữ thành ô sửa (R5). Mọi viewport viền chỗ đó, không viewport nào cuộn. Bấm chữ nằm trên ảnh thì không tính là bấm ảnh |
| Bấm một ảnh ở Asset | Viewport đang chọn cuộn tới ảnh đó, mọi viewport viền nó, Thuộc tính hiện nó |
| Đặt con trỏ vào một ô ở Thuộc tính | Viewport đang chọn cuộn tới, mọi viewport viền chỗ đó. Ô vẫn giữ con trỏ |
| Bấm một mục ở Chỗ cần sửa | Như trên, Thuộc tính mở ra và ô nhận con trỏ |
| Bấm một dòng chỗ dùng ở chi tiết của Media | Mở trang chứa bản ghi, tới đúng ảnh ở cả trang và Thuộc tính. Bản ghi dùng ảnh nhiều lần thì tới lần đầu có mặt trên trang |

- Mép phải đang ẩn thì bấm trên trang không mở nó ra; mở lại thì Thuộc tính ở đúng ô đó.
- Mỗi viewport giữ chỗ cuộn riêng (owner 2026-12-28: "mỗi 1 viewport trên editor figma lưu trạng thái cuộn riêng"): chỉ viewport được bấm hay chọn gần nhất cuộn tới chỗ được chọn. Bỏ chọn viewport thì vẫn tính viewport chọn sau cùng. Chỗ cuộn không giữ qua lần tải lại trang.
- Chỗ đã thấy trọn trong khung thì trang không cuộn. Trang dựng lại sau khi sửa thì không cuộn lần nữa. Mỗi bản ghi nhớ chỗ đang chọn của nó khi đổi tab.
- Ảnh của khối phủ `hero-project` tới ô Điểm giữ, cạnh ô Chuyển động trên điện thoại; ảnh khác của bài hiện ở vùng trên của Thuộc tính. Trang chủ, Nhà ở, Kinh doanh hiện mỗi lúc một ảnh hero: chọn một ảnh ở Asset thì mọi viewport chỉ hiện ảnh đó. Trang card cũng hiện mỗi lúc một ảnh: bấm một ảnh ở Asset thì trang chuyển sang ảnh đó; ở chế độ sửa, hàng ảnh nhỏ và nút trước, sau vẫn chuyển ảnh.
- Trường không có chỗ trên trang (slug, SEO) thì trang đứng yên.
- Mọi đường dẫn tới một chỗ đi qua một lệnh, `src/admin/app/record.ts:goTo`; nơi chỉ biết bản ghi (Nội dung, Chưa lưu, Nhật ký, chuyển tab nhanh, thẻ nổi) thì chỉ mở bản ghi.

```gherkin
Given bài công trình đang mở, canvas có ba viewport
When bấm một đoạn chữ ở viewport Laptop
Then Thuộc tính cuộn tới ô của đoạn đó và viền ô, focus ở lại trang, cả ba viewport viền đoạn đó và không viewport nào cuộn
When bấm ảnh cuối ở Asset
Then viewport Laptop cuộn tới ảnh đó, hai viewport kia ở yên
```

## Giao diện và dữ liệu

| Loại | Tên | Vai trò |
| --- | --- | --- |
| File | `src/admin/` ([README](../../../src/admin/README.md)) | Khung, panel, overlay (R1 tới R8, R11), giao diện sáng tối (R10) |
| Module thuần | `src/cms/page-model.ts`, `draft-session.ts`, `preview-data.ts`, `errors-vi.ts`, `place.ts`, `texts.ts` | Chia media vào khối theo layout, phiên nháp và lưu, dữ liệu và HTML preview, câu lỗi tiếng Việt (R3, R4, R8), chỗ của một ô trên trang (R11), chữ sửa được tại chỗ và dấu của hai ngôn ngữ (R5) |
| Hàm | `renderBlockPage`, `fillSlots`, `inlineMarks`, `assignMedia`, `shapeErrors`, `fullErrors` | Module thuần dùng chung với build và Worker (R3 tới R6) |
| DOM hook | `data-slot` trên bốn trang chuẩn; `data-place`, `data-part`, `data-text` chỉ có trong preview; `data-field` ở ô của Thuộc tính; iframe `data-cms-preview` | Khóa slot (R6); mốc của một chỗ và ô của nó, `data-part` có khóa bản ghi vì ảnh hero, dải công trình và logo là bản ghi riêng (R7, R11); mốc của một chữ sửa tại chỗ (R5); khung preview |
| Lệnh | `list`, `get`, `context`, `media-list`, `create`, `save`, `reorder`, `media-file`; `whoami`, `claim`, `presence`, `prefs-set`, `draft-put`, `draft-delete`, `draft-list` | [Dữ liệu CMS R7](cms-data.md#r7-bảng-lệnh-admin) |
| Storage | `localStorage` `tt-cms-draft:<accountKey>:<kiểu>:<id>`, `tt-cms-open`, `tt-cms-theme` | Nháp (R8), bản ghi mở lần cuối (R1), giao diện (R10); theo [tài khoản CMS](cms-account.md) bố cục và giao diện nằm trên server, `tt-cms-theme` là bộ đệm; `tt-cms-open` sẽ bỏ |
| Thư viện | `dockview` (gói ESM, gom vào bundle) | Dock (R1) |
| Thư viện | `react`, `react-dom` (gom vào bundle) | Khung trang (R1, R8, R10) |

## UI

Admin không thuộc Design System ([CMS UI](cms.md#ui)): nền sáng hoặc tối trung tính theo [R10](#r10-giao-diện-sáng-tối-hoặc-theo-hệ-thống), màu, chữ, nút và menu theo [hệ giao diện CMS](cms-ui-system.md); chỗ còn thiếu viền đỏ đứt kèm chữ nhắc; nhãn trạng thái là chữ, không chỉ là màu. Mọi nút có nhãn chữ tiếng Việt, trừ nút giao diện của R10 và nút đã rút về icon ([hệ giao diện CMS R6](cms-ui-system.md#r6-nút)): các nút này có `aria-label` và tooltip. Preview giữ nguyên UI của trang public.

## Kiểm tra

| R | Test hoặc command |
| --- | --- |
| R8 | `tests/admin/editor.e2e.mjs`: lưu 400 giữ nháp và chỉ gửi `mediaId`, `crop`; 409 version với hộp thoại và "Giữ bản của tôi"; mất mạng giữ nháp; panel Chưa lưu và tải lại; "Bỏ thay đổi" hỏi trước rồi hiện bản đã lưu; một lần Lưu cho ảnh hero và chữ của một trang; bộ nhớ trình duyệt đầy, nháp sửa ở tab thứ hai, bài mở đầu trả lời muộn không thay bài vừa bấm, nút Lưu tắt trong lúc lưu, link trùng báo ở đúng ô; `tests/cms/draft-session.test.mjs` (bảng R8, hoàn tác gộp, nháp cũ, câu trả lời lưu về khi đã mở bản ghi khác) |
| R3 | `tests/admin/preview-parity.test.mjs` (HTML preview bằng HTML build, từng bài News và công trình của repo, bốn trang chuẩn, trang card đại diện cho mỗi số ảnh, hai ngôn ngữ; dòng catalog của mọi card; sửa chưa lưu ở từng loại dữ liệu chung hiện trên trang); `tests/cms/preview-safety.test.mjs`; e2e: chữ chưa lưu hiện ở mọi viewport và còn sau khi đổi ngôn ngữ, trang chủ, menu và card hiện trong khung; `tests/admin/preview-parity.test.mjs` (logo, chữ, alt thiếu EN vẫn xem được, bản English để trống); `tests/admin/canvas-failure.test.mjs` (câu báo ghi lý do, tải lỗi thì thử lại, hết phiên thì không) |
| R4 | `tests/admin/editor.e2e.mjs` (layout mờ kèm "thêm n media để mở", thêm media rồi chọn layout, chọn khối, Còn thiếu và chip EN, VI; lưu xong khi đang gõ thì ô giữ con trỏ; Asset: thêm, gỡ, focus sau khi gỡ, xếp bằng phím và nút); `tests/admin/page-props.test.mjs` (gõ giữ nguyên ô, giá trị đổi từ ngoài, lỗi ở ô EN, khoảng số ảnh của layout, khối đang chọn, công tắc trích dẫn); `tests/cms/page-model.test.mjs` (`relayout`, `layoutChoices`, `fitCrops`); `tests/cms/errors-vi.test.mjs`; bản đồ trang: `tests/admin/page-map.test.mjs` (vị trí, bấm, kéo), `tests/cms/changed-places.test.mjs` (chỗ chưa lưu và tên), `editor.e2e.mjs` (theo viewport bấm gần nhất, bấm, kéo, phím, vạch chưa lưu); đơn vị `assignMedia` ở phần 1 |
| R5 | `tests/cms/inline-marks.test.mjs` (từng dấu, thoát HTML, chuỗi ngẫu nhiên); `tests/cms/texts.test.mjs` (tên và đường dẫn của từng chữ, hai bên lệch dấu); `tests/site/description.test.mjs` (từng dòng của mô tả, chữ thuần cho Google); `tests/admin/preview-parity.test.mjs` (mốc `data-text` chỉ có ở chế độ sửa; mục menu giữ đúng tên khi mục trước nó không có trang); `tests/admin/editor.e2e.mjs` (gõ ở viewport bất kỳ, Ctrl+Z, Esc, bấm ra ngoài, tiêu đề tách dòng, nhiều đoạn, bản English, dấu thiếu, chữ của nút, chữ của card, nút chữ ở tên và mô tả); cần thêm: e2e dán chữ thuần |
| R6, R7 | `tests/site/slots.test.mjs` (`fillSlots`, `data-slot` duy nhất, chữ mẫu); `tests/site/contact-menu.test.mjs` (menu, CTA); `tests/cms/site-model.test.mjs` (tên tùy chọn, số điện thoại, lời báo thiếu của Menu, Liên hệ, slot và dải công trình; slot rỗng hợp lệ); `tests/admin/editor.e2e.mjs` (6 mục lớn không có nút gỡ, thêm mục con, đổi thứ tự, sửa số và link, lưu; bấm slot trên preview tới đúng ô mà khung quanh preview đứng yên, đổi và gỡ ảnh, ghi chú chữ mẫu; dải công trình: đổi công trình, chọn ảnh, cắt ảnh; thêm ảnh hero, lia, lưu, gỡ ảnh cuối bị từ chối; lia ảnh hero của trang công trình; sửa tên, đổi file, gỡ logo, nút gỡ tắt ở 6 logo; menu mở ở mọi viewport, gõ tên mục tại chỗ, bấm một mục thì mở ở Thuộc tính, trang khác chỉ xem); `tests/cms/site-model.test.mjs`, `tests/site/home-projects.test.mjs` (đúng 5 công trình, ảnh thuộc công trình của nó) |
| R1, R2 | `tests/admin/editor.e2e.mjs` (Worker local, D1 seed): bố cục mặc định, panel theo vai, ba bộ lọc (không có Thiếu EN), tìm bỏ dấu, tạo bài, tạo card và 409, tải thêm khi cuộn, xếp bằng tay kéo rồi tải lại, các dòng nhường chỗ, Esc trả về, kéo phần khác của dòng thì không có gì, danh sách tự cuộn, xếp thứ tự bị từ chối, danh sách tải lỗi rồi thử lại, chữ tìm và nhánh đang mở sau khi đổi bố cục, cây lúc đầu, phím của cây, tìm mở nhánh, xếp trong một mảng, nhánh mở còn sau khi tải lại, focus của dòng, menu chuột phải, 403, phiên hết hạn, cửa sổ 900px, thứ tự Esc, phím khi gõ bộ gõ, Ctrl+S (từ ô nhập, từ khung xem trước, lúc đang lưu, lúc có hộp thoại), thanh trên đứng yên với tên dài và rút nút về icon ở 1024px, panel giữ phần tử sau hoàn tác bố cục, số lần tải khung xem trước; `tests/admin/content-tree.test.mjs` (cây, dòng báo của nhánh, tìm); `tests/admin/slug.test.mjs`; `tests/admin/keymap.test.mjs`, `tests/admin/store.test.mjs`, `tests/admin/panel.test.mjs` (panel React lỗi không kéo theo panel khác) |
| R11 | `tests/cms/place.test.mjs`, `tests/cms/media-ref.test.mjs` (chỗ của ô, của ảnh); `tests/admin/preview-parity.test.mjs` (mốc `data-place`, HTML build không có mốc); `tests/admin/page-props.test.mjs` (ô được viền, focus chỉ khi được yêu cầu); `tests/admin/editor.e2e.mjs`: bấm trên trang, bấm ảnh ở Asset, viewport không chọn thì ở yên, chỗ của dữ liệu chung, Chỗ cần sửa khi mép phải đang ẩn, chỗ dùng của Media ở trang chưa mở |
| R10 | `tests/admin/theme.test.mjs` (chọn, lưu, theo hệ thống, lưu trữ lỗi); `tests/admin/editor.e2e.mjs` (nhãn nút, phím mũi tên, màu và dock đổi, giữ sau tải lại) |
| R9 | `tests/tooling/admin-output.test.mjs` (output public không có admin; editor ở gốc, `/admin/` chuyển về `/`; chỉ nạp bundle `admin/app.js`, không còn `admin/lib`, nguồn `src/admin` hay `dockview.min.js`; guard metafile; không `sw.js`); `tests/admin/editor.e2e.mjs` (301 của `/admin/` trên Worker local) |

## Gate còn mở

- Phần 2 của plan CMS viết lại code theo spec này. CMS mở cho người dùng một lần khi mọi nhóm nội dung đã xong, không mở từng đợt (owner 2026-11-22).
- Số mục của các cụm trên trang chuẩn (ảnh gallery, mốc thời gian, cam kết) cố định ở bản đầu; thêm, bớt mục cần đổi `page-copy` thành danh sách và là việc sau bản đầu.
- Motion trong bản xem trước giữ nguyên (owner 2026-10-31): preview chạy cùng JS và motion của site; sửa chữ tại chỗ gộp dòng đã tách rồi tách lại.
- Editor trên điện thoại: ngoài phạm vi.
- Nút định dạng chữ của R5: chỗ đặt chưa quyết ([canvas xem thử](cms-viewports.md#gate-còn-mở)).
