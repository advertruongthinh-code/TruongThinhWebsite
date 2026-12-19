---
title: CMS design system
status: planned
source:
  - src/admin/ui/**
  - src/admin/editor.css
tests:
  - tests/admin/editor.e2e.mjs
updated: 2026-12-15
---

# CMS design system

## Mục đích

Một bộ luật giao diện riêng cho CMS, tách khỏi Design System của site public (`DESIGN.md`, `design-system/`): CMS là
công cụ làm việc, không mang nhịp editorial và chữ lớn của site (owner 2026-12-01, surface brief CMS). Giao diện học
theo claude.ai (owner 2026-12-14): nền xám trung tính, ít viền, ít khung, nút chính màu trung tính, màu nhấn dùng rất ít.
Mọi phần giao diện có sẵn của Dockview (tab, vạch kéo, vùng thả, menu, chip, watermark) phải được tùy biến lại theo
cùng bộ token, không để giao diện mặc định của thư viện lộ ra (owner 2026-12-14).

Học từ claude.ai là học tỷ lệ, cỡ và độ tương phản bằng cách đo; không chép source, font hay bộ icon của
claude.ai (rule research của repo); riêng màu nhấn owner chọn lấy theo claude.ai (R2). Spec này thay phần màu và nút của
[editor R10](cms-editor.md#r10-giao-diện-sáng-tối-hoặc-theo-hệ-thống); cách chọn sáng, tối hoặc theo hệ thống giữ ở đó.

Người dùng và việc cần làm xong lấy từ surface brief `.impeccable/surfaces/src-admin-index-html.md` (chế độ Operate):
nhân viên văn phòng dùng vài lần mỗi tuần, owner dùng sâu; chỉ PC và laptop.

## Hành vi

### R1. Token màu của hai theme

Mọi màu trong CMS lấy từ token ở `src/admin/ui/tokens.css`; component và CSS khác không viết mã màu. Giữ tên token đang
có trong `src/admin/editor.css` và cách viết `light-dark()`, chỉ đổi giá trị và thêm bảy token mới (đánh dấu "mới").

| Token | Vai trò | Sáng | Tối |
| --- | --- | --- | --- |
| `--paper` | Nền trang, nền workspace | `#ffffff` | `#191919` |
| `--card` | Nền panel ở mép, thanh trên, dải icon | `#fafafa` | `#1f1f1f` |
| `--pop` (mới) | Nền lớp nổi: menu, popover, tooltip, ô nhập | `#ffffff` | `#303030` |
| `--stage` | Nền canvas xem thử, sau các viewport | `#f3f3f3` | `#141414` |
| `--ink` | Chữ chính | đen 90% | trắng 93% |
| `--muted` | Chữ phụ, icon nghỉ | đen 60% | trắng 57% |
| `--line` | Viền chia vùng, viền lớp nổi | đen 12% | trắng 12% |
| `--line-soft` | Vạch chia trong một vùng | đen 8% | trắng 4% |
| `--line-strong` (mới) | Viền ô nhập, ô chọn | đen 45% | trắng 36% |
| `--hover` (mới) | Nền khi rê chuột | đen 5% | trắng 7,5% |
| `--selected` (mới) | Nền mục đang chọn, tab đang mở | đen 10% | trắng 15% |
| `--primary`, `--on-primary` (mới) | Nút chính và chữ trên nó | `#191919`, `#ffffff` | `#efefef`, `#191919` |
| `--danger` | Chữ và viền lỗi, nút nguy hiểm | `#a42528` | `#f49090` |
| `--ok-text` | Chữ báo xong | `#006c10` | `#53c556` |
| `--warn-text` | Chữ cảnh báo | `#895902` | `#e49c06` |
| `--resize` (mới) | Vạch báo khi kéo đổi cỡ vùng | `#257de0` | `#257de0` |
| `--accent` | Màu nhấn, xem R2 | `#ba5b3c` | `#d97757` |

Nền mềm của ba màu báo (`--danger-soft`, `--ok-soft`, `--warn-soft`) là màu chữ tương ứng pha 14% vào nền, viết bằng
`color-mix()`; không thêm mã màu mới. Bỏ `--faint`, `--accent-solid`, `--accent-solid-hover`, `--en-soft` sau khi chỗ
dùng cuối cùng chuyển sang token trên; giữ `--en-text` (tím `#5b3a9b` sáng, `#c3aff0` tối) cho nhãn tiếng Anh và màu tím
của chip.

Giữ tên không có nghĩa là giữ chỗ dùng: ở theme sáng `--paper` nay sáng hơn `--card` (trước đây ngược lại), và menu,
popover hiện lấy nền từ `--card` phải chuyển sang `--pop`. Mỗi chỗ đang dùng `--paper`, `--card` phải gán lại theo cột
Vai trò khi panel đó được dựng lại.

Tương phản đã tính (WCAG 2.1): chữ chính 17,6:1 (sáng) và 15,3:1 (tối); chữ phụ 5,7:1 trên `--card` sáng, 6,4:1 trên
`--paper` tối, 5,4:1 trên `--pop` tối; ba màu báo từ 6,0:1 tới 7,9:1 trên `--paper`; `--line-strong` từ 3,1:1 tới 3,4:1
trên nền của nó. `--line` chỉ 1,3:1 tới 1,4:1 nên chỉ dùng để chia vùng, không dùng làm viền duy nhất của một ô nhập.

Trang trong viewport xem thử giữ giao diện của site public, không theo theme của CMS.

```gherkin
Given CMS đang ở theme tối
When người dùng chọn theme sáng
Then mọi panel, tab, nút, menu và vạch kéo đổi theo cột Sáng
And trang trong viewport xem thử không đổi
```

### R2. Màu nhấn

CMS có một màu nhấn và dùng nó ở đúng ba chỗ: vòng focus, link, chấm báo có thay đổi. Vạch kéo dùng `--resize`; mục
đang chọn và vùng thả dùng nền trung tính, như claude.ai. Nút chính không dùng màu nhấn mà dùng `--primary` (trung tính), giống
claude.ai. Màu nhấn không dùng làm nền cho vùng lớn.

Màu nhấn lấy theo claude.ai cho cả hai theme (owner 2026-12-14): `#ba5b3c` ở theme sáng, `#d97757` ở theme tối.

| Theme | Màu nhấn | Tương phản trên nền |
| --- | --- | --- |
| Sáng | `#ba5b3c` | 4,5:1 trên `#ffffff`; 4,3:1 trên `#fafafa` |
| Tối | `#d97757` | 5,6:1 trên `#191919`; 5,3:1 trên `#1f1f1f`; 4,2:1 trên `#303030` |

Hai chỗ dưới 4,5:1 là nền panel sáng (`--card`) và nền lớp nổi tối (`--pop`): ở đó màu nhấn không dùng cho chữ nhỏ, và
link có gạch chân. Vòng focus, vạch và viền chỉ cần 3:1 nên đạt ở mọi nền. Màu nhấn gần màu cảnh báo, nên chỗ nào dùng
màu để phân biệt trạng thái thì có thêm chữ, icon hoặc kiểu viền.

```gherkin
Given một thông báo lỗi và một thông báo thành công cạnh nhau
When xem ở chế độ không phân biệt được đỏ và xanh lá
Then hai thông báo vẫn phân biệt được nhờ icon và chữ nhãn
Given một link nằm trong menu ở theme tối
Then link có gạch chân
```

### R3. Chữ

Chữ hệ thống của máy, giữ chuỗi font đang có (`ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif`);
không nạp font web, không dùng font của site public hay của claude.ai. Bốn vai trò, ba cỡ, không thêm cỡ khác:

| Vai trò | Cỡ / dòng | Độ đậm | Dùng ở đâu |
| --- | --- | --- | --- |
| Tiêu đề panel | 14px / 20px | 600 | Tên panel, tiêu đề hộp thoại |
| Thân | 14px / 20px | 400 | Dòng danh sách, trường, mục menu |
| Nhãn điều khiển | 13px / 18px | 500 | Chữ trên nút, tab, tooltip, dòng phụ của mục menu |
| Chú thích | 12px / 16px | 400 | Nhãn trường, badge, chip, đầu cột bảng |

Số trong bảng và trong ô kích thước dùng `font-variant-numeric: tabular-nums`. Không viết hoa toàn bộ, không giãn chữ.
Chữ dài hơn chỗ chứa thì cắt bằng dấu ba chấm và có `title` đủ chữ.

```gherkin
Given một panel có tiêu đề, dòng danh sách, nút và nhãn trường
When đo cỡ chữ của mọi phần tử chữ trong panel
Then chỉ có ba cỡ 14px, 13px và 12px
And font là font hệ thống, không có yêu cầu tải font nào
```

### R4. Khoảng cách, cỡ và bo góc

Thang khoảng cách: 4, 6, 8, 12, 16, 24px. Thang bo góc: 4px (ô chọn, nút 24px), 6px (tooltip, chip, badge), 8px (nút,
ô nhập, dòng danh sách, tab), 14px (menu, popover, hộp thoại), `999px` bo tròn hai đầu (chỉ viên "Ẩn" khi kéo để ẩn, R10). Vùng chia bằng vạch kéo của Dockview không bo góc.

| Thứ | Cỡ |
| --- | --- |
| Thanh trên | cao 48px |
| Dãy tab của group workspace | thanh cao 44px, tab cao 32px, tab cách nhau 4px |
| Dải icon ở mép trái, phải | rộng 52px, mỗi nút 32 x 32px bo 8px, nút cách nhau 2px |
| Dòng danh sách | cao 32px, lề 6px 12px, khoảng 8px giữa icon và chữ |
| Mục menu một dòng | cao 28px, lề 4px 10px, khoảng 8px giữa icon và chữ |
| Nút | nhỏ 28px, vừa 32px, lớn 36px |
| Ô nhập | cao 32px |
| Icon | 16px trong nút và dòng; 20px ở dải icon, trong tab và trong dòng của bảng chuyển tab nhanh |
| Vùng bấm tối thiểu | 24 x 24px (WCAG 2.2 mục 2.5.8); riêng vạch kéo 4px vì có đường dùng phím thay thế |

```gherkin
Given toolbar của một panel và một danh sách bài
When đo các nút và các dòng
Then nút toolbar cao 28px, dòng danh sách cao 32px, mọi vùng bấm từ 24 x 24px trở lên
```

### R5. Độ nổi

Giao diện phẳng: vùng tách nhau bằng khác biệt nền (`--paper`, `--card`) và một vạch `--line` 1px, không bằng bóng. Chỉ
lớp nổi có bóng, và chỉ hai mức:

| Mức | Dùng cho | Viền | Bóng (tối) | Bóng (sáng) |
| --- | --- | --- | --- | --- |
| Lớp nổi | Menu, popover, hộp thoại, thẻ nổi của dải mép | vòng trong 1px `--line-soft` | `0 8px 24px rgb(0 0 0 / .32), 0 2px 6px rgb(0 0 0 / .2)` | `0 8px 24px rgb(0 0 0 / .12), 0 2px 6px rgb(0 0 0 / .08)` |
| Tooltip | Tooltip | không | `0 2px 8px rgb(0 0 0 / .24)` | `0 2px 8px rgb(0 0 0 / .08)` |

Thứ tự lớp: nội dung, lớp phủ của Dockview (999, giá trị mặc định của thư viện), menu và popover của CMS (2100, giá trị
hiện có), hộp thoại, tooltip trên cùng.

```gherkin
Given màn hình editor không có menu, popover hay hộp thoại nào mở
When soát bóng đổ của mọi phần tử
Then không phần tử nào có bóng
When mở một menu
Then chỉ menu đó có bóng và vòng viền trong
```

### R6. Nút

Ba dạng: chỉ icon, chỉ chữ, icon kèm chữ. Dạng chọn theo công năng và theo chỗ chứa (owner 2026-12-14):

| Dạng | Dùng ở đâu |
| --- | --- |
| Chỉ icon | Dải icon của mép, toolbar của panel, thao tác trên dòng bảng, chỗ chứa hẹp dưới 96px. Luôn có tooltip và `aria-label` |
| Icon kèm chữ | Hành động chính của một màn hình hoặc panel: Phát hành, Lưu, Tạo mới, Thêm |
| Chỉ chữ | Nút trong hộp thoại và hành động ít gặp chưa có icon quen mắt |

Nút icon kèm chữ tự rút về chỉ icon khi vùng chứa hẹp lại (container query); lúc đó nó có tooltip và `aria-label` như
nút chỉ icon. Bốn kiểu:

| Kiểu | Nghỉ | Rê chuột | Dùng cho |
| --- | --- | --- | --- |
| Chính | nền `--primary`, chữ `--on-primary` | nền nhạt đi 10% | Một nút mỗi vùng: Phát hành, Lưu |
| Phụ | viền `--line-strong`, nền trong suốt | nền `--hover` | Hành động thường |
| Ẩn | không nền, không viền, chữ `--muted` | nền `--hover`, chữ `--ink` | Toolbar, dải icon, nút đóng tab |
| Nguy hiểm | viền và chữ `--danger` | nền `--danger-soft` | Xóa, bỏ nháp |

Nút đang tắt: mờ 50%, không đổi khi rê, con trỏ thường. Nút đang chạy việc: giữ nguyên bề rộng, icon đổi thành vòng
quay, không bấm được.

```gherkin
Given thanh viewport rộng đủ, nút "Tự xếp" hiện icon và chữ
When panel bị kéo hẹp tới mức thanh không đủ chỗ
Then nút "Tự xếp" chỉ còn icon, rê chuột hiện tooltip "Tự xếp"
```

### R7. Icon

Một bộ icon duy nhất: Lucide (giấy phép ISC). Đường nét từng icon chép vào `src/admin/ui/icons.ts`, không thêm gói
`lucide-react` (quyết định KT1 ở [card thiết kế lại CMS](https://github.com/advertruongthinh-code/TruongThinhWebsite/issues/1510)). Lưới 24, nét 1,75px, màu theo `currentColor`. Icon chưa có trong
Lucide thì vẽ theo cùng lưới và nét. Icon trang trí có `aria-hidden="true"`. Icon mặc định của Dockview (đóng tab, mũi
tên tràn tab, phóng to) thay bằng icon cùng bộ [CẦN LÀM RÕ: thử trên Dockview thật, thay qua component tab và action riêng].

```gherkin
Given giao diện CMS đang mở với mọi loại panel
When soát mọi icon trên màn hình
Then không còn icon mặc định nào của Dockview
```

### R8. Thành phần dùng chung

| Thành phần | Luật |
| --- | --- |
| Dòng danh sách | Cao 32px, bo 8px, rê `--hover`, đang chọn `--selected` và chữ `--ink`; không vạch chia giữa các dòng |
| Ô nhập | Nền `--pop`, viền `--line-strong`, bo 8px; focus theo R11; lỗi: viền `--danger` và một dòng chữ lỗi ngay dưới |
| Menu, popover | Nền `--pop`, bo 14px (đo trên claude.ai 2026-12-15), lề trong 6px, rộng tối thiểu 128px, lớp nổi theo R5. Mục: cao 28px, bo 8px, lề 4px 10px, chữ thân, dòng phụ 13px `--muted`, rê `--hover`; chữ tắt hoặc phím của mục canh phải, chữ 13px `--muted`, không khung. Vạch chia: 1px `--line-soft`, cách trên dưới 6px |
| Tooltip | Nền `--pop`, chữ 13px / 18px, lề 3px 8px, bo 6px; hiện sau 500 ms, có phím tắt nếu lệnh có |
| Hộp thoại | Chỉ cho việc khó lùi và xung đột lưu (surface brief). Rộng tối đa 480px, bo 14px, nút chính bên phải. [Chưa đo trên claude.ai] |
| Badge | Chữ chú thích, lề 1px 8px, bo 6px, nền mềm của màu báo hoặc `--hover`; luôn có chữ, không chỉ có màu |
| Bảng dữ liệu | `<table>` thật; đầu cột chữ chú thích `--muted`, dòng cao 32px, vạch `--line-soft` giữa các dòng, rê `--hover` |
| Vùng thả file hoặc mục | Viền 1px nét đứt màu chữ pha 20%, bo 12px, cao 64px, một dòng chữ 13px `--muted` ở giữa |
| Bảng tìm nhanh | Hộp rộng 672px giữa màn hình, bo 20px, nền `--pop`. Trên cùng là ô tìm không viền chữ 16px và nút đóng; dưới là nhãn nhóm 12px `--muted`; dòng cao 36px, lề 8px 12px, bo 8px, icon 20px, dòng đang chọn nền `--selected`; đáy là một dòng gợi ý phím, mỗi phím trong khung cao 18px bo 4px viền 1px |
| Nút chọn một trong vài (segmented) | Khung cao 28px bo 8px nền `--hover`, lề trong 1px; mỗi lựa chọn cao 26px bo 6px; lựa chọn đang bật nền `--paper` |
| Chọn giao diện | Một cụm nút chọn một trong vài trên thanh trên, ba nút chỉ có icon: Sáng, Tối, Theo hệ thống; rê hiện tên (owner 2026-12-14) |
| Chữ giải thích | Giao diện không có dòng chữ giải thích nằm thường trực. Lời giải thích nằm trong tooltip của một icon thông tin 24px đặt cạnh thứ nó giải thích; rê chuột hoặc focus bằng phím thì hiện. Icon chỉ có mặt khi ngữ cảnh cần: ví dụ icon về mục đã xóa chỉ nằm ở dòng của mục đã xóa. Icon chỉ hiện khi rê chuột lên hoặc focus vào vùng chứa nó (dòng, tiêu đề, mục menu, canvas); lúc khác icon ẩn nhưng vẫn giữ chỗ, để bố cục không nhảy. Trong menu, lời giải thích của một mục là icon cạnh tên mục, không phải dòng chữ cuối menu (owner 2026-12-14). Dữ liệu và trạng thái (số đếm, giờ, câu báo lỗi, câu báo vùng trống) không phải lời giải thích và vẫn hiện thẳng (owner 2026-12-14) |
| Cách dựng icon giải thích | Icon là một `<button>` có `aria-label` nêu nó giải thích gì, mở lời giải thích bằng hai đường: `interestfor` (rê chuột, focus, nhấn giữ) và `popovertarget` với `popovertargetaction="show"` (bấm, chạm, Enter). Lời giải thích là phần tử `popover="hint"` đặt ngay sau nút, có `role="tooltip"`, neo vào nút bằng anchor positioning. Không vẽ lời giải thích bằng `::after`: chuột phải rê lên được lời giải thích mà nó không biến mất, Esc đóng được (WCAG 1.4.13). Thiết bị không có rê chuột (`@media (hover: none)`) luôn hiện icon. `interestfor`, `popover="hint"` và anchor positioning chưa có ở mọi trình duyệt: nạp polyfill có điều kiện theo hướng dẫn của modern-web-guidance (`interest-triggered-tooltips`) |
| Toolbar canvas | Màn editor nhiều viewport có ba khối tách nhau (owner 2026-12-14). Thanh viewport nằm trên canvas, cao 44px, nút cỡ nhỏ 28px, các nhóm nút ngăn bằng vạch 1px `--line` cao 20px; nhóm Cả bản ghi canh phải, nhóm Ngữ cảnh chỉ hiện khi có chỗ đang chọn và nằm trong khoảng trống giữa hai bên nên không đẩy nút nào (agent đề xuất). Cụm điều hướng nổi ở góc dưới phải canvas, cách mép 12px, rộng 168px: hàng nút cao 32px nằm trên minimap cao 108px, cách nhau 6px. Cụm công cụ nổi giữa mép dưới canvas, cao 32px. Hai cụm nổi dùng nền `--pop`, vòng trong 1px `--line-soft`, bóng của lớp nổi, bo 8px. Hành vi ở [canvas R4, R5, R7](cms-viewports.md#r7-thanh-viewport-và-mở-viewport-thành-panel-riêng) |
| Vùng chọn trên canvas | Chọn nằm trọn: viền liền 1.5px `--resize`, nền `--resize` pha 10% vào trong suốt. Chọn cắt ngang: viền nét đứt 6px 4px màu `--ok-text`, nền `--ok-text` pha 10%. Nét và khoảng đứt giữ cỡ màn hình khi zoom. Viewport trong vùng chọn: viền 1.5px `--resize`. Viewport chính (nhận chuột như trang thật): viền 2px và nhãn màu nhấn, để phân biệt được trong vùng chọn nhiều viewport (agent đề xuất). Hành vi ở [canvas R4](cms-viewports.md#r4-chọn-nhiều-viewport) |
| Vùng trống | Một dòng tiêu đề, một dòng hướng dẫn việc làm tiếp, tối đa một nút; không hình minh họa |
| Ô báo người khác đang sửa | Ô rộng cố định trên thanh trên; không có ai thì ô trống nhưng vẫn giữ chỗ (R11). Câu chữ và trạng thái ở [CMS báo người khác đang sửa](cms-presence.md#r3-ô-báo-không-làm-nhảy-giao-diện) |
| Phím trong khung | Mỗi phím trong khung `kbd` cao 18px, bo 4px, viền 1px `--line`, chữ 12px `--muted`, lề 0 5px; tổ hợp phím viết liền bằng dấu cộng (agent đề xuất) |

```gherkin
Given một ô nhập đang báo lỗi
When xem ô đó
Then ô có viền màu lỗi và một dòng chữ lỗi ngay dưới, không chỉ đổi màu
Given một panel chưa có dữ liệu
Then panel hiện một dòng tiêu đề, một dòng hướng dẫn và nhiều nhất một nút
```

### R9. Theme Dockview

CMS đăng ký hai theme riêng với Dockview thay cho `themeLight` và `themeDark` của thư viện, cùng một class
`dockview-theme-tt`, khác nhau ở `colorScheme`; object theme có thêm `tabAnimation: 'smooth'` (sắp lại tab có chuyển
động là trường của theme, không phải option của dock (đã kiểm `dockview.js` 8.11.1)). Class tự đặt không thừa hưởng theme có
sẵn nào, nên file theme phải khai đủ mọi biến nền mà `.dockview-theme-light` khai, không chỉ các biến trong bảng dưới. Mọi biến `--dv-*` đặt trong class đó và trỏ về token của R1, nên đổi
theme không cần bộ biến thứ hai [CẦN LÀM RÕ: thử trên Dockview thật, `updateOptions({ theme })` nhận object có `className` tự đặt; trong bản 8.11.1 đã
thấy theme là object `{ name, className, colorScheme }`].

| Biến Dockview | Giá trị |
| --- | --- |
| `--dv-group-view-background-color` | `var(--paper)`; trong nhóm mép: `var(--card)` |
| `--dv-tabs-and-actions-container-background-color` | `var(--paper)`; trong nhóm mép: `var(--card)` |
| `--dv-tabs-and-actions-container-height` | `44px` |
| `--dv-tabs-and-actions-container-font-size`, `--dv-tab-font-size` | `14px` |
| `--dv-activegroup-visiblepanel-tab-background-color` | `var(--paper)`, kèm viền 1px `--line` đặt bằng selector |
| `--dv-inactivegroup-visiblepanel-tab-background-color` | `var(--paper)`, kèm viền 1px `--line-soft` |
| `--dv-activegroup-hiddenpanel-tab-background-color`, `--dv-inactivegroup-hiddenpanel-tab-background-color` | `transparent` |
| Bốn biến màu chữ tab | `var(--ink)` cho mọi tab; tab không đổi màu chữ theo trạng thái |
| `--dv-tab-divider-color` | `transparent` |
| `--dv-tab-margin` | `6px 2px` |
| `--dv-border-radius` | `0px` |
| `--dv-separator-border` | `var(--line)` |
| `--dv-sash-color` | `transparent` |
| `--dv-active-sash-color` | `var(--resize)` |
| `--dv-active-sash-transition-delay`, `-duration` | `0ms`, `60ms` |
| `--dv-drag-over-background-color` | `var(--hover)` |
| `--dv-drag-over-border-color` | màu chữ pha 20% (`color-mix(in srgb, var(--ink) 20%, transparent)`), nét đứt đặt bằng selector |
| `--dv-edge-dock-indicator-color` | `var(--resize)` |
| `--dv-edge-drop-strip-size` | `8px` (mặc định) |
| `--dv-icon-hover-background-color` | `var(--hover)` |
| `--dv-context-menu-background-color`, `--dv-context-menu-color` | `var(--pop)`, `var(--ink)` |
| `--dv-floating-box-shadow` | bóng lớp nổi của R5 |
| `--dv-floating-border`, `--dv-floating-group-border` | `1px solid var(--line)` |
| `--dv-scrollbar-background-color`, `--dv-tabs-container-scrollbar-color` | `var(--line-strong)` |
| `--dv-tab-group-chip-border-radius`, `-font-size`, `-padding` | `6px`, `12px`, `2px 8px` |
| `--dv-tab-group-line-height` | `2px` |
| `--dv-tab-group-color-grey`, `-blue`, `-green`, `-yellow`, `-red`, `-purple` | `var(--muted)`, `var(--resize)`, `var(--ok-text)`, `var(--warn-text)`, `var(--danger)`, `var(--en-text)` |
| `--dv-tab-group-color-cyan`, `-orange`, `-pink` | Không dùng; ba màu này ẩn khỏi bảng chọn màu của chip [CẦN LÀM RÕ: thử trên Dockview thật] |
| `--dv-transition-duration` | `160ms` |
| `--dv-overlay-z-index` | `999` (mặc định) |

Bốn biến `--dv-tab-border-radius`, `--dv-tab-close-icon-size`, `--dv-dropdown-border-radius`, `--dv-spacing-padding` chỉ
được đọc dưới class `.dockview-spaced` (đã kiểm `dockview.css`); CMS không dùng class đó, nên bo góc tab, cỡ icon đóng và bo
menu đặt bằng selector ở R10.

Biến không đặt vì CMS không dùng phần đó: `--dv-paneview-*`, `--dv-floating-titlebar-*` (CMS dùng cửa sổ rời, không
dùng nhóm nổi trong trang), `--dv-smart-guides-*`, `--dv-dnd-compass-*`, `--dv-max-tab-rows`, `--dv-pinned-sticky-left`,
`--dv-wrap-vertical-tab-height` (các phần này thuộc gói trả phí). Các bảng màu `--dv-color-*` của theme có sẵn không dùng.

```gherkin
Given CMS đang mở với hai group workspace và ba nhóm mép
When đổi theme từ sáng sang tối
Then mọi tab, vạch kéo, vùng thả và menu của Dockview đổi theo token tối
And không phần nào còn màu của theme mặc định Dockview
```

### R10. Tùy biến từng phần của Dockview

Cột Cách làm: "biến" là đặt biến ở R9; "selector" là CSS của CMS ghi đè lên class `dv-*`; "tự dựng" là component của
CMS (tính năng thuộc gói trả phí, owner chốt tự làm 2026-12-14). Phần tự dựng đặt class theo tiền tố `dock-` đang có
của CMS, không dùng lại class `dv-*` của tính năng trả phí: file CSS miễn phí có sẵn luật cho các class đó
(`dv-pinned-tab`, `dv-edge-peek`, `dv-tabs-overflow-search`), dùng lại thì luật của thư viện sẽ chen vào ngoài ý muốn.

| Phần | Luật | Cách làm |
| --- | --- | --- |
| Dãy tab của group workspace | Thanh cao 44px, nền `--paper`, một vạch `--line-soft` phía dưới. Tab cao 32px, bo 8px, lề trái 9px và phải 10px, icon 20px rồi tên chữ thân 14px, cách nhau 6px; tên dài bị cắt bằng cách mờ dần ở cuối, không dùng dấu ba chấm; tab cách nhau 4px; không vạch chia giữa các tab. Bên phải thanh là nút phóng to của group, kiểu Ẩn 28px | biến; cỡ và lề bằng selector `.dockview-theme-tt .dv-tab` |
| Trạng thái tab | Mọi tab chữ `--ink`. Tab đang mở: nền `--paper` và viền 1px `--line` (viên có viền, không tô nền đậm); trong group không làm việc viền nhạt hơn (`--line-soft`). Tab khác: không nền, không viền; rê: nền `--hover`. Tab tạm (mở một lần bấm): tên in nghiêng. Có thay đổi chưa lưu: chấm 6px màu nhấn ở chỗ nút đóng, rê thì hiện nút đóng | biến, selector |
| Nút đóng tab | 22 x 22px, bo 6px, icon 16px, cách mép phải của tab 5px. Ẩn lúc nghỉ, hiện khi rê tab hoặc tab đang focus, và đè lên phần cuối của tên (tên bị cắt, tab không đổi bề rộng). Tab của nhóm mép không có nút đóng | selector |
| Tab ghim | Chỉ ở group workspace. Xếp trước các tab thường, chỉ còn icon, rộng 36px; rê hiện tooltip tên; không có nút đóng | tự dựng [CẦN LÀM RÕ: thử trên Dockview thật] |
| Chip của tab group | Bo 6px, chữ chú thích, nền là màu nhóm pha 14% vào nền, chữ màu nhóm; không có vạch màu dưới các tab trong nhóm (owner 2026-12-14). Sáu màu theo R9 | biến, selector |
| Tràn tab | Tab giữ bề rộng tự nhiên. Ngay sau tab cuối là một nút mũi tên xuống 28px bo 8px, tô nền `--selected` khi danh sách đang mở. Danh sách là một menu theo R8 rộng 320px, canh mép phải của nút; đầu menu là ô tìm (owner 2026-12-14), không khớp thì một dòng "Không có tab nào khớp". Mỗi dòng: icon 20px, tên tab, dòng phụ 12px `--muted` (loại bài) nếu có, nút đóng 22px ở mép phải; dòng hai dòng chữ cao 44px, dòng một dòng chữ cao 32px; tab đang mở và dòng đang rê có nền `--hover`. Hành vi ở [bố cục CMS R7](cms-layout.md#r7-tràn-tab-và-chuyển-tab-nhanh) [CẦN LÀM RÕ: cỡ ước lượng từ ảnh chụp Claude app, đo lại khi dựng] | tự dựng |
| Chuyển tab nhanh | Vẽ như Bảng tìm nhanh của R8: ô tìm, nhóm "Mới dùng" liệt kê các tab, dòng cao 36px. Đáy là dải gợi ý phím như bảng tìm của claude.ai (owner 2026-12-15, theo claude.ai): Đóng (Esc), Chọn (Mũi tên lên, xuống), Mở (Enter). Hành vi ở [bố cục CMS R7](cms-layout.md#r7-tràn-tab-và-chuyển-tab-nhanh) | tự dựng |
| Sắp lại tab | Tab dịch chỗ trong 160 ms; tab đang kéo mờ 60% | thuộc tính `tabAnimation` của theme, biến |
| Dải icon của nhóm mép trái, phải | Rộng 52px, nền `--card`, một vạch `--line-soft` phía workspace. Nút 32 x 32px bo 8px xếp dọc, cách nhau 2px, lề trên 4px; các cụm cách nhau 14px. Icon 20px màu `--ink`; rê: nền `--hover`; panel đang mở: nền `--selected`. Không có vạch màu nhấn. Rê hoặc focus một icon: tooltip theo R8 ghi tên panel rồi phím của mép. Mép trái có nhiều nhóm mép thì mỗi nhóm là một cụm, theo thứ tự từ trên xuống; panel đang hiện của mỗi nhóm có nền `--selected` | selector |
| Nhóm mép dưới | Dãy tab ngang như tab workspace (thanh 44px, tab 32px) nhưng không nút đóng; thu lại còn một dải 28px chỉ có tên tab. Mép dưới có nhiều nhóm mép thì dải thu có mọi tab theo thứ tự nhóm, hai nhóm cách nhau một vạch 1px `--line-soft` cao 16px (agent đề xuất) | selector |
| Đầu panel ở mép | Cao 44px. Tên panel kiểu Tiêu đề panel, bên phải là các nút riêng của panel rồi nút "Thu mép", kiểu Ẩn cỡ 28px bo 8px; tooltip của nút "Thu mép" có phím của mép. Không có nút ghim ở đầu panel (owner 2026-12-14). Luật ở [bố cục CMS R5](cms-layout.md#r5-ba-trạng-thái-của-mép) | tự dựng |
| Thẻ nổi của dải | Lớp nổi theo R5, nền `--pop`, bo 14px, rộng 320px, cao theo nội dung tới tối đa 8 dòng; đặt sát cạnh dải về phía workspace, đầu thẻ ngang icon được rê; mép dưới: thẻ ở phía trên dãy tab. Đầu thẻ là tên panel kiểu Tiêu đề panel và phím trong khung `kbd`; dòng theo Dòng danh sách của R8. Hiện và ẩn bằng mờ 120 ms, không đẩy bố cục. Hành vi ở [bố cục CMS R5](cms-layout.md#r5-ba-trạng-thái-của-mép) (agent đề xuất cỡ) | tự dựng |
| Vùng mép khi mép tắt hẳn | Vùng bắt chuột rộng 12px dọc cạnh cửa sổ, trong suốt; rê thì hiện vạch 1px `--resize` và tooltip "Kéo để đổi cỡ, bấm để mở"; con trỏ đổi cỡ. Không chiếm chỗ của workspace | tự dựng [CẦN LÀM RÕ: thử trên Dockview thật] |
| Vạch kéo | Vùng bắt chuột rộng 12px, trong suốt lúc nghỉ; có `role="separator"`, `aria-valuenow`, `aria-valuemin`, `aria-valuemax` và tên theo [bố cục CMS R4](cms-layout.md#r4-kéo-thả-và-dock-vào-mép), như claude.ai; giữa hai vùng luôn có vạch chia 1px `--line-soft`. Rê hoặc đang kéo: hiện vạch 1px màu `--resize`, mờ dần vào trong 60 ms, không chờ. Dùng phím: focus vào vạch rồi mũi tên [CẦN LÀM RÕ: thử trên Dockview thật, phần đi bằng phím của Dockview thuộc gói trả phí, có thể phải tự dựng] | biến, tự dựng |
| Sắp ẩn | Khi kéo vạch chia của mép trái, mép dưới hoặc giữa hai nhóm mép làm một vùng nhỏ hơn cỡ tối thiểu ([bố cục CMS R15](cms-layout.md#r15-chia-mép-trái-mép-dưới-và-kéo-để-ẩn)): vạch `--resize` tắt; vùng sắp ẩn phủ một lớp `--danger` pha 12% vào trong suốt (`color-mix(in srgb, var(--danger) 12%, transparent)`); mép trong của vùng, phía giáp vạch chia, có vạch 1px `--danger`; cạnh con trỏ, cách 8px, có viên chữ "Ẩn": nền `--danger`, chữ `--paper`, chữ Chú thích 12px / 16px, lề 2px 8px, bo `999px`, không bóng, không nhận chuột. Chữ `--paper` thay cho chữ trắng: ở theme sáng nó là trắng (7,3:1 trên `#a42528`); ở theme tối `--danger` là hồng nhạt `#f49090`, chữ trắng chỉ 2,3:1 nên dùng `#191919` (7,7:1). Kéo lại quá cỡ tối thiểu thì lớp, vạch đỏ và viên tắt ngay, vạch `--resize` hiện lại | tự dựng [CẦN LÀM RÕ: thử trên Dockview thật, đọc được cỡ vùng trong lúc kéo vạch chia không] |
| Vùng thả khi kéo panel | Vùng sẽ nhận: nền `--hover`, viền 1px nét đứt màu chữ pha 20%, bo 12px, như vùng thả ở R8. Mép không được phép với panel đó thì không hiện vùng thả | biến, selector, phần "mép được phép" tự dựng |
| Menu chuột phải | Vẽ bằng component menu dùng chung của CMS (`ui/Menu.tsx`), không dùng menu của Dockview (quyết định của plan #1304). Theo Menu ở R8: mục cao 28px, chỉ có chữ, không icon đầu dòng; mục có menu con có mũi tên phải ở cuối dòng; chữ tắt hoặc phím canh phải; các cụm cách nhau bằng vạch chia. Không có kiểu mục làm mờ. Mục nào có ở chỗ bấm nào: [bố cục CMS R10](cms-layout.md#r10-menu-chuột-phải). Tab đang được bấm chuột phải giữ nền `--hover` khi menu mở. Bảng chọn màu của chip: sáu ô tròn 16px trong vùng bấm 24px | tự dựng |
| Phóng to group | Nút phóng to đổi icon và tooltip thành "Hiện lại bố cục" khi group đang phóng to, như nút "Show session" của claude.ai (owner 2026-12-15, theo claude.ai). Hành vi ở [bố cục CMS R8](cms-layout.md#r8-phóng-to-group) | có sẵn, đổi icon |
| Watermark | Giữa vùng workspace khi không mở gì: dấu logo Trường Thịnh 48px một màu `--muted` mờ 40%, dưới là câu hướng dẫn chữ thân `--muted`, rồi danh sách panel mở được: mỗi dòng theo Dòng danh sách của R8, tên bên trái, phím trong khung `kbd` canh phải; danh sách rộng 280px, giữa vùng. Không có dòng mẹo đổi theo nhịp (owner 2026-12-15, theo claude.ai). Nội dung ở [bố cục CMS R13](cms-layout.md#r13-watermark) | tự dựng qua `watermarkComponent` |
| Cửa sổ rời | Cùng `tokens.css` và cùng theme với cửa sổ chính [CẦN LÀM RÕ: thử trên Dockview thật, cửa sổ rời có nhận stylesheet và đổi theme theo cửa sổ chính không]; trên cùng là một dải 36px có tên panel và nút "Đưa về cửa sổ chính" | có sẵn, dải trên tự dựng [CẦN LÀM RÕ: thử trên Dockview thật] |
| Thanh cuộn | Mảnh như claude.ai (`scrollbar-width: thin`), không có rãnh nền, tay nắm màu chữ của theme pha 25% vào trong suốt nên tự đổi theo theme (owner 2026-12-14). Không tự vẽ thanh cuộn; tay nắm không đổi màu khi rê vì thuộc tính chuẩn không có trạng thái đó | biến |
| Tương phản thanh cuộn | Tay nắm tương phản ít nhất 3:1 với nền phía sau ở cả hai theme (WCAG 1.4.11), vì rãnh trong suốt. Màu của dòng trên phải đạt mức này khi đo; không đạt thì tay nắm dùng `--line-strong`. Không cần nhánh `::-webkit-scrollbar` cho trình duyệt có `scrollbar-color` (Chrome, Edge 121+, Firefox, Safari 26.2+) | biến |

```gherkin
Given một group workspace đang mở bài "Bảng hiệu A" và có thay đổi chưa lưu
When người dùng nhìn tab của bài đó
Then tab là viên bo góc có viền mảnh, nền trùng nền workspace, có chấm màu nhấn ở chỗ nút đóng
When người dùng rê chuột lên tab
Then chấm đổi thành nút đóng
```

```gherkin
Given mép trái mở và người dùng đang kéo vạch chia của nó
When mép trái nhỏ hơn cỡ tối thiểu
Then mép trái phủ lớp đỏ nhạt, mép trong có vạch đỏ 1px và cạnh con trỏ có viên "Ẩn"
When người dùng kéo lại quá cỡ tối thiểu
Then lớp đỏ, vạch đỏ và viên "Ẩn" mất, vạch kéo màu `--resize` hiện lại
```

```gherkin
Given panel "Nháp" chỉ được phép ở mép phải và trái
When người dùng kéo tab "Nháp" về phía mép dưới
Then mép dưới không sáng vùng thả
And thả ra thì panel về lại chỗ cũ
```

### R11. Trạng thái, focus và chuyển động

- Focus bằng bàn phím: viền ngoài 2px màu nhấn, cách 2px, trên mọi thứ bấm được, kể cả tab, vạch kéo và mục menu của
  Dockview. Không bỏ viền focus ở bất kỳ chỗ nào. [CẦN LÀM RÕ: thử trên Dockview thật, bản miễn phí có cho phím Tab dừng ở tab và vạch kéo không;
  module `KeyboardNavigation` và `KeyboardDocking` thuộc gói trả phí.]
- Mọi điều khiển có đủ năm trạng thái: nghỉ, rê, focus, đang nhấn (nền `--selected`), tắt.
- Chuyển động chỉ để báo thay đổi trạng thái: 120 ms cho rê, nhấn và thẻ nổi của dải, 160 ms cho tab dịch chỗ, 200 ms cho
  mờ chéo; đường cong `ease-out`. Chỉ đổi `opacity` và `transform`.
- `prefers-reduced-motion: reduce`: bỏ dịch chỗ, chỉ còn đổi tức thì hoặc mờ 120 ms.
- Không nhảy bố cục: thứ có thể xuất hiện rồi biến mất (ô báo người khác đang sửa, badge đếm, nút hiện khi rê, thanh cuộn) giữ
  sẵn chỗ của nó; lớp nổi không đẩy nội dung (owner 2026-12-14).
- Đang tải: khung xám `--hover` đúng cỡ nội dung sẽ hiện; không vòng quay giữa panel.

```gherkin
Given người dùng chỉ dùng bàn phím
When nhấn Tab đi qua thanh trên, dải icon, dãy tab và một vạch kéo
Then mỗi chỗ dừng đều có viền focus 2px màu nhấn
```

## Giao diện và dữ liệu

| Loại | Tên | Vai trò |
| --- | --- | --- |
| File | `src/admin/ui/tokens.css` | Token của R1 tới R5 cho hai theme |
| File | `src/admin/ui/dockview-theme.css` | Class `dockview-theme-tt`: đủ biến nền của Dockview, biến của R9 và selector của R10. File theme duy nhất |
| Component | `src/admin/ui/Menu.tsx`, `Tooltip.tsx`, `Field.tsx`, `Badge.tsx`, `DataTable.tsx` | Thành phần dùng chung của R8 |
| Component | `src/admin/ui/Button.tsx` | Ba dạng, ba cỡ, bốn kiểu; tự rút về chỉ icon (R6) |
| File | `src/admin/ui/icons.ts` | Đường nét icon chép từ Lucide (R7) |
| Component | watermark, đầu panel mép, tab ghim, tràn tab, thẻ nổi của dải, vùng mép khi mép tắt hẳn, lớp và viên của trạng thái sắp ẩn | Phần tự dựng của R10, nằm trong `src/admin/dock/` |

Thứ tự làm nằm ở [card thiết kế lại CMS](https://github.com/advertruongthinh-code/TruongThinhWebsite/issues/1510).

## UI

Spec này là nguồn của phần UI cho các spec CMS khác. Direction contract của
Impeccable (sáu khối) chưa viết: surface brief yêu cầu lập sau khi các quyết định còn mở của nó được chốt.

## Kiểm tra

| R | Test hoặc command |
| --- | --- |
| R1, R2 | chưa có test; cần một test tính tương phản từng cặp chữ và nền của hai theme từ `tokens.css`, và một check không có mã màu ngoài `tokens.css` trong `src/admin/` |
| R3, R4, R6 | chưa có test; cần e2e đo cỡ chữ, cỡ nút, dòng, tab và kiểm nút rút về chỉ icon khi hẹp |
| R5, R8 | chưa có test; cần e2e soát bóng đổ khi không có lớp nổi, và ô nhập lỗi có dòng chữ lỗi |
| R7 | chưa có test; cần e2e soát không còn icon mặc định của Dockview |
| R9, R10 | chưa có test; cần e2e đổi theme rồi đọc màu tính được của tab, vạch kéo, menu; e2e kéo panel vào mép không được phép; e2e kéo vạch chia qua cỡ tối thiểu rồi đọc màu lớp, vạch và viên "Ẩn" ở hai theme |
| R11 | chưa có test; cần e2e đi bằng phím Tab và kiểm viền focus, và e2e ô báo người khác đang sửa không làm thanh trên đổi bề rộng |

## Gate còn mở

- Mọi dòng "CẦN LÀM RÕ: thử trên Dockview thật" chờ spike B0 của plan chuyển React: theme tự đặt class, thay icon mặc
  định, ẩn ba màu chip, tab ghim, tràn tab, chuyển tab nhanh, vùng mép khi mép tắt hẳn, trạng thái sắp ẩn, dải trên và stylesheet của cửa sổ rời, đi bằng phím trên
  tab và vạch kéo.
- Chưa có code: mọi luật của spec này.
- Đã kiểm trong `node_modules/dockview/dist/dockview.js` 8.11.1: mười một module thuộc gói trả phí (`AdvancedOverflow`,
  `AutoEdgeGroup`, `AutoHideEdgeGroup`, `DndCompass`, `KeyboardDocking`, `KeyboardNavigation`, `LayoutHistory`,
  `License`, `MultiRowTabs`, `PinnedTabs`, `SmartGuides`); bản miễn phí chỉ có CSS của chúng, không có code chạy.
- Chưa đo trên claude.ai: hộp thoại, ô nhập trong trang cài đặt, bóng của menu ở theme sáng, và mọi giá trị theme sáng
  của tab, vạch kéo, vùng thả (đang suy từ token). Cách claude.ai báo chỗ thả khi kéo một tab chưa quan sát được; luật
  vùng thả lấy theo vùng thả file của nó.
- Sửa chữ tại chỗ trong vùng editor, panel cây Thành phần và thanh trạng thái (surface brief 2026-12-01) để đợt sau
  (owner 2026-12-14); spec này chưa có luật cho ba thứ đó.
- File dấu logo Trường Thịnh dạng một màu cho watermark: chưa kiểm có trong repo.
