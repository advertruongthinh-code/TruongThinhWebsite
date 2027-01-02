---
title: CMS design system
status: live
source:
  - src/admin/ui/**
  - src/admin/editor.css
tests:
  - tests/admin/editor.e2e.mjs
  - tests/admin/tokens.test.mjs
  - tests/admin/admin-colors.test.mjs
  - tests/admin/ui-kit.e2e.mjs
updated: 2027-01-02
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

Mọi màu trong CMS lấy từ token ở `src/admin/ui/tokens.css`; component và CSS khác không viết mã màu. Token viết bằng
`light-dark()` (Baseline Widely available từ 2026-11), chạy theo `color-scheme` mà `data-theme` trên `<html>` đặt. Ngoại lệ:
`overlay.css` vẽ lên trang public trong khung xem trước; `records.html`, `status.html` là trang tạm có style riêng.

| Token | Vai trò | Sáng | Tối |
| --- | --- | --- | --- |
| `--paper` | Nền trang, nền workspace | `#f8f8f8` | `#202020` |
| `--card` | Nền panel ở mép, thanh trên, dải icon | `#f2f2f2` | `#262626` |
| `--pop` (mới) | Nền lớp nổi: menu, popover, tooltip, ô nhập | `#fcfcfc` | `#333333` |
| `--stage` | Nền canvas xem thử, sau các viewport | `#eaeaea` | `#1a1a1a` |
| `--ink` | Chữ chính | đen 80% | trắng 82% |
| `--muted` | Chữ phụ, icon nghỉ | đen 60% | trắng 58% |
| `--line` | Viền chia vùng, viền lớp nổi | đen 12% | trắng 12% |
| `--line-soft` | Vạch chia trong một vùng | đen 8% | trắng 4% |
| `--line-strong` (mới) | Viền ô nhập, ô chọn | đen 45% | trắng 37% |
| `--hover` (mới) | Nền khi rê chuột | đen 5% | trắng 7,5% |
| `--selected` (mới) | Nền mục đang chọn, tab đang mở | đen 10% | trắng 13% |
| `--primary`, `--on-primary` (mới) | Nút chính và chữ trên nó | `#3a3a3a`, `#fcfcfc` | `#d4d4d4`, `#202020` |
| `--danger` | Chữ và viền lỗi, nút nguy hiểm | `#a42528` | `#f49090` |
| `--ok-text` | Chữ báo xong | `#006c10` | `#53c556` |
| `--warn-text` | Chữ cảnh báo | `#895902` | `#e49c06` |
| `--resize` (mới) | Vạch báo khi kéo đổi cỡ vùng, viền của chỗ thả | `#257de0` | `#257de0` |
| `--drop` (mới) | Nền của chỗ thả khi kéo tab | `--resize` pha 10% | `--resize` pha 10% |
| `--danger-fill` (mới) | Nền đặc báo sắp ẩn khi kéo vạch chia, chữ trên nó màu trắng | `#d63435` | `#d63435` |
| `--accent` | Màu nhấn, xem R2 | `#b25537` | `#d97757` |

Nền mềm của ba màu báo (`--danger-soft`, `--ok-soft`, `--warn-soft`) là màu chữ tương ứng pha 14% vào `--paper`, viết bằng
`color-mix()`; không thêm mã màu mới. Nền này đặc, không trong suốt: pha vào trong suốt thì chữ cảnh báo tối chỉ còn 4,46:1 trên
`--pop` và thấp hơn nữa trên dòng đang chọn. `--on-danger-fill` là chữ trắng trên `--danger-fill`; `--scrim` là lớp phủ sau hộp thoại (đen 32% sáng, 60% tối). `--crop-shade`
(đen 60%) và `--crop-line` (trắng 60%) là nền tối và lưới ba phần của khung crop, giống nhau ở hai nền.
Đã bỏ `--faint`, `--accent-solid`, `--accent-solid-hover`, `--accent-soft`, `--accent-text`, `--en-soft`, `--warn-line`; giữ `--en-text` (tím `#5b3a9b` sáng, `#c3aff0` tối) cho nhãn tiếng Anh và màu tím
của chip.

Giữ tên không có nghĩa là giữ chỗ dùng: ở theme sáng `--paper` nay sáng hơn `--card` (trước đây ngược lại), và menu,
popover hiện lấy nền từ `--card` phải chuyển sang `--pop`. Mỗi chỗ đang dùng `--paper`, `--card` phải gán lại theo cột
Vai trò khi panel đó được dựng lại.

Trong lúc chờ dựng lại, editor đang chạy đã dùng bộ token này cho màu, chữ và bo góc; bố cục của nó chưa đổi.

Độ tương phản giảm nhẹ ở cả hai theme để đỡ mỏi mắt khi làm lâu (owner 2026-12-26): không nền nào trắng hẳn, nền tối
sáng hơn claude.ai một bậc, chữ chính và nút chính quanh 11:1 tới 12:1 trên `--paper`. Không giảm chữ phụ, màu báo, viền ô
nhập và vòng focus, vì chúng đã gần mức tối thiểu.

Tương phản đã tính (WCAG 2.1): chữ chính 12,1:1 (sáng) và 11,3:1 (tối); chữ phụ 5,5:1 trên `--card` sáng, 6,3:1 trên
`--paper` tối, 5,4:1 trên `--pop` tối; ba màu báo từ 5,7:1 tới 7,4:1 trên `--paper`; `--line-strong` từ 3,1:1 tới 3,4:1
trên nền của nó. Trên nền `--selected` của lớp nổi tối, chữ phụ chỉ 4,1:1: mục đang chọn trong lớp nổi chỉ dùng chữ `--ink`. `--line` chỉ 1,3:1 tới 1,5:1 nên chỉ dùng để chia vùng, không dùng làm viền duy nhất của một ô nhập.

Trang trong viewport xem thử giữ giao diện của site public, không theo theme của CMS.

```gherkin
Given CMS đang ở theme tối
When người dùng chọn theme sáng
Then mọi panel, tab, nút, menu và vạch kéo đổi theo cột Sáng
And trang trong viewport xem thử không đổi
```

### R2. Màu nhấn

CMS có một màu nhấn và dùng nó ở đúng ba chỗ: vòng focus, link, chấm báo có thay đổi. Vạch kéo và chỗ thả dùng `--resize`;
mục đang chọn dùng nền trung tính, như claude.ai. Nút chính không dùng màu nhấn mà dùng `--primary` (trung tính), giống
claude.ai. Màu nhấn không dùng làm nền cho vùng lớn.

Màu nhấn lấy theo claude.ai cho cả hai theme (owner 2026-12-14): `#d97757` ở theme tối, `#b25537` ở theme sáng; màu
sáng đậm hơn claude.ai (`#ba5b3c`) một chút để link còn đủ 4,5:1 trên nền đã dịu.

| Theme | Màu nhấn | Tương phản trên nền |
| --- | --- | --- |
| Sáng | `#b25537` | 4,7:1 trên `#f8f8f8`; 4,4:1 trên `#f2f2f2` |
| Tối | `#d97757` | 5,2:1 trên `#202020`; 4,8:1 trên `#262626`; 4,0:1 trên `#333333` |

Hai chỗ dưới 4,5:1 là nền panel sáng (`--card`) và nền lớp nổi tối (`--pop`): ở đó màu nhấn không dùng cho chữ nhỏ, và
link có gạch chân: chữ link màu `--ink`, gạch chân màu nhấn. Vòng focus, vạch và viền chỉ cần 3:1 nên đạt ở mọi nền. Màu nhấn gần màu cảnh báo, nên chỗ nào dùng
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
| Nhãn điều khiển | 13px / 18px | 500; tooltip và dòng phụ, phím của mục menu: 400 | Chữ trên nút, tab, tooltip, dòng phụ của mục menu |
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
| Dải icon ở mép trái | rộng 52px, mỗi nút 32 x 32px bo 8px, nút cách nhau 2px |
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
lớp nổi có bóng (cụm nổi của canvas ở R8 cũng là lớp nổi), và chỉ hai mức:

| Mức | Dùng cho | Viền | Bóng (tối) | Bóng (sáng) |
| --- | --- | --- | --- | --- |
| Lớp nổi | Menu, popover, hộp thoại, thẻ nổi của dải mép | vòng trong 1px `--line-soft` | `0 8px 24px rgb(0 0 0 / .32), 0 2px 6px rgb(0 0 0 / .2)` | `0 8px 24px rgb(0 0 0 / .12), 0 2px 6px rgb(0 0 0 / .08)` |
| Tooltip | Tooltip | vòng trong 1px `--line-soft` (thiếu nó thì ở theme sáng tooltip trắng chìm vào nền trắng) | `0 2px 8px rgb(0 0 0 / .24)` | `0 2px 8px rgb(0 0 0 / .08)` |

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
nút chỉ icon. Mốc chung là vùng chứa dưới 96px; thanh có nhiều nút đặt mốc riêng, bằng bề rộng mà các nút của nó hết chỗ, trong CSS
của thanh đó ([ui/README](../../../src/admin/ui/README.md)). Bốn kiểu:

| Kiểu | Nghỉ | Rê chuột | Dùng cho |
| --- | --- | --- | --- |
| Chính | nền `--primary`, chữ `--on-primary` | nền nhạt đi 10% | Một nút mỗi vùng: Phát hành, Lưu |
| Phụ | viền `--line-strong`, nền trong suốt | nền `--hover` | Hành động thường |
| Ẩn | không nền, không viền, chữ `--muted` | nền `--hover`, chữ `--ink` | Toolbar, dải icon, nút đóng tab |
| Nguy hiểm | viền và chữ `--danger` | nền `--danger-soft` | Xóa, bỏ thay đổi |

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
tên tràn tab, phóng to) thay bằng icon cùng bộ, qua `defaultTabComponent`, `leftHeaderActionsComponent`,
`rightHeaderActionsComponent` và `disableTabsOverflowList`.

```gherkin
Given giao diện CMS đang mở với mọi loại panel
When soát mọi icon trên màn hình
Then không còn icon mặc định nào của Dockview
```

### R8. Thành phần dùng chung

| Thành phần | Luật |
| --- | --- |
| Dòng danh sách | Cao 32px, bo 8px, rê `--hover`, đang chọn `--selected` và chữ `--ink`; không vạch chia giữa các dòng. Dòng của panel Nội dung là một dòng chữ: tên bên trái, cắt bằng dấu ba chấm; bên phải là ngày sửa cuối kiểu `--muted` (giờ nếu là hôm nay, ngày/tháng trong năm, thêm năm nếu cũ hơn), hoặc nhãn "Lỗi media", "Đang xử lý media", "Chưa lưu" thay chỗ của ngày (owner 2026-12-26: "Một dòng, có ngày bên phải"). Bài nháp có một vòng nhỏ sau tên; tooltip của dòng ghi đủ tên, trạng thái, người sửa và giờ |
| Tay kéo của dòng | Sáu chấm ở cuối dòng, vùng bấm rộng 24px, hiện khi rê hoặc focus dòng, dùng chung cho mọi danh sách xếp được ở Nội dung và Thuộc tính (owner 2026-12-27: "tay kéo là vùng để kéo"). Chỉ tay kéo mới kéo được. Kéo thì dòng nhấc lên và đi theo chuột trong danh sách của nó, các dòng khác nhường chỗ như khi kéo tab; thả thì dòng trượt vào chỗ rồi thứ tự mới mới được ghi. Chuột ở gần đầu hoặc cuối vùng cuộn thì danh sách tự cuộn. Esc, hoặc chuyển sang cửa sổ khác, thì dòng về chỗ cũ. Danh sách một dòng, đang tìm hoặc đang lọc thì không có tay kéo. Bàn phím: Alt+mũi tên ở Nội dung, nút Lên và Xuống ở Thuộc tính |
| Phần gập được | `<details>` thật: tên phần, số mục, nút của phần ở bên phải; mũi tên quay khi mở. Dùng ở Asset và vùng "Chung của trang" của Thuộc tính (owner 2026-12-28) |
| Vạch chia trong panel | `role="separator"` có focus, kéo bằng chuột, dời bằng mũi tên từng 5%, Home và End tới 15% và 85%, bấm đúp về giữa; máy nhớ chỗ của vạch. Dùng ở Thuộc tính (owner 2026-12-28) |
| Ô nhập | Nền `--pop`, viền `--line-strong`, bo 8px; focus theo R11; lỗi: viền `--danger` và một dòng chữ lỗi ngay dưới |
| Ô bật tắt | `<input type="checkbox">` thật và nhãn trên một dòng, cách nhau 8px. Ô ghi vào dữ liệu có thể bị từ chối ("Hiện ở trang chủ" của bài News) thì câu lỗi nằm ngay dưới, chữ chú thích màu `--danger`, và cả ô cách ô kế tiếp 12px như ô nhập |
| Menu, popover | Nền `--pop`, bo 14px (đo trên claude.ai 2026-12-15), lề trong 6px, rộng tối thiểu 128px, lớp nổi theo R5. Mục: cao 28px, bo 8px, lề 4px 10px, chữ thân, dòng phụ 13px `--muted`, rê `--hover`; chữ tắt hoặc phím của mục canh phải, chữ 13px `--muted`, không khung. Vạch chia: 1px `--line-soft`, cách trên dưới 6px |
| Nút chưa bấm được mà có lý do | Nút Phát hành dùng `aria-disabled`, không dùng `disabled`: phím Tab vẫn dừng ở nút, tooltip và lời đọc màn hình nói lý do ([vận hành R2](cms-editor-ops.md)) |
| Cách dựng menu | `ui/Menu.tsx`: `popover="auto"` của trình duyệt lo Esc, bấm ra ngoài, trả focus và lớp trên cùng. Popover là Baseline Newly available (2025-01); Chrome, Edge, trình duyệt của CMS ([bảng phím R1](cms-keymap.md#r1-luật-chung)), có từ bản 116 nên không có đường lùi. Mở bằng phím thì focus vào mục đầu, mở bằng chuột thì chưa mục nào được chọn. Trình duyệt báo muộn rằng menu đã đóng: mở menu khác trong lúc đó thì menu mới vẫn hiện |
| Tooltip | Nền `--pop`, chữ 13px / 18px, lề 3px 8px, bo 6px, rộng tối đa 260px; hiện sau 500 ms (đang có một tooltip mở thì chuyển sang cái kế tiếp ngay), có phím tắt trong khung `kbd` nếu lệnh có. Nút đã hiện đủ chữ và không có phím thì không có tooltip |
| Hộp thoại | Cho việc khó lùi, xung đột lưu, tạo mới (bài, card, logo), đặt tên bố cục và bảng phím. Rộng tối đa 480px, bo 14px, nút chính bên phải. [Chưa đo trên claude.ai] |
| Badge | Chữ chú thích, lề 1px 8px, bo 6px, nền mềm của màu báo hoặc `--hover`; luôn có chữ, không chỉ có màu |
| Bảng dữ liệu | `<table>` thật; đầu cột chữ chú thích `--muted`, dòng cao 32px, vạch `--line-soft` giữa các dòng, rê `--hover` |
| Vùng thả file hoặc mục | Viền 1px nét đứt màu chữ pha 20%, bo 12px, cao 64px, một dòng chữ 13px `--muted` ở giữa |
| Bảng tìm nhanh | Hộp rộng 672px giữa màn hình, bo 20px, nền `--pop`. Trên cùng là ô tìm không viền chữ 16px và nút đóng; dưới là nhãn nhóm 12px `--muted`; dòng cao 36px, lề 8px 12px, bo 8px, icon 20px, dòng đang chọn nền `--selected`; đáy là một dòng gợi ý phím, mỗi phím trong khung cao 18px bo 4px viền 1px |
| Nút chọn một trong vài (segmented) | Khung cao 28px bo 8px nền `--hover`, lề trong 1px; mỗi lựa chọn cao 26px bo 6px; lựa chọn đang bật nền `--paper`, vòng trong 1px `--line-strong` vì nền của nó chỉ lệch 1,17:1 với nút bên cạnh (agent đề xuất). Dựng bằng `<input type="radio">` thật (`ui/Segmented.tsx`), nên trình duyệt lo phím mũi tên và một chỗ dừng của phím Tab |
| Chọn giao diện | Một cụm nút chọn một trong vài trên thanh trên, ba nút chỉ có icon: Sáng, Tối, Theo hệ thống; rê hiện tên (owner 2026-12-14) |
| Chữ giải thích | Giao diện không có dòng chữ giải thích nằm thường trực. Lời giải thích nằm trong tooltip của một icon thông tin 24px đặt cạnh thứ nó giải thích; rê chuột hoặc focus bằng phím thì hiện. Icon chỉ có mặt khi ngữ cảnh cần: ví dụ icon về mục đã xóa chỉ nằm ở dòng của mục đã xóa. Icon chỉ hiện khi rê chuột lên hoặc focus vào vùng chứa nó (dòng, tiêu đề, mục menu); lúc khác icon ẩn nhưng vẫn giữ chỗ, để bố cục không nhảy. Icon ở cụm công cụ của canvas thì luôn hiện (owner 2026-12-28). Trong menu, lời giải thích của một mục là icon cạnh tên mục, không phải dòng chữ cuối menu (owner 2026-12-14). Dữ liệu và trạng thái (số đếm, giờ, câu báo lỗi, câu báo vùng trống) không phải lời giải thích và vẫn hiện thẳng (owner 2026-12-14) |
| Cách dựng tooltip và icon giải thích | Cả trang có một phần tử tooltip, `popover="manual"` và `role="tooltip"`; nó đọc `data-tip`, `data-tip-keys` của phần tử đang được rê hoặc focus bằng phím, nên dock viết bằng JavaScript thuần dùng được. Icon giải thích là một `<button>` có `aria-label` nêu nó giải thích gì và `aria-describedby` trỏ tới lời giải thích; bấm hoặc Enter thì hiện ngay. Chuột phải rê lên được tooltip mà nó không biến mất, Esc đóng được và chỉ đóng nó (WCAG 1.4.13). Thiết bị không có rê chuột (`@media (hover: none)`) luôn hiện icon. Không dùng `interestfor`, `popover="hint"`, anchor positioning: chưa có ở mọi trình duyệt và cần thêm ba gói polyfill; vị trí tính bằng script (`ui/place.ts`) |
| Toolbar canvas | Màn editor nhiều viewport có thanh viewport ở trên và một thanh công cụ ở dưới (owner 2026-12-28). Thanh viewport nằm trên canvas, cao 44px, nút cỡ nhỏ 28px, các nhóm nút ngăn bằng vạch 1px `--line` cao 20px; nhóm Cả bản ghi canh phải, nhóm Ngữ cảnh chỉ hiện khi có chỗ đang chọn và nằm trong khoảng trống giữa hai bên nên không đẩy nút nào (agent đề xuất). Thanh viewport hẹp dưới 900px thì nút có icon chỉ còn icon. Thanh công cụ nổi giữa mép dưới canvas, cao 32px, các nhóm ngăn bằng vạch 1px cao 18px; là một chỗ dừng của phím Tab ở trình duyệt có `focusgroup`. Minimap rộng 168px, cao 108px ở góc dưới bên trái; canvas hẹp dưới 760px thì nằm trên thanh công cụ. Bản đồ trang rộng 88px ở mép phải canvas, nền `--paper`, đầu bản đồ cao 26px. Lớp nổi dùng nền `--pop`, vòng trong 1px `--line-soft`, bóng của lớp nổi, bo 8px. Hành vi ở [canvas R4, R5, R7](cms-viewports.md#r7-thanh-viewport-và-mở-viewport-thành-panel-riêng) |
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
`dockview-theme-tt`, khác nhau ở `colorScheme`. Class tự đặt không thừa hưởng theme có
sẵn nào, nên file theme phải khai đủ mọi biến nền mà `.dockview-theme-light` khai, không chỉ các biến trong bảng dưới. Mọi biến `--dv-*` đặt trong class đó và trỏ về token của R1, nên đổi
theme không cần bộ biến thứ hai và không dựng lại panel. Dockview không đặt `color-scheme` của CSS; CMS tự đặt. Kéo thả của
Dockview tắt bằng `disableDnd`; CMS tự kéo tab và tự vẽ chỗ thả (R10).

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
| `--dv-drag-over-background-color` | `transparent`; chỗ thả vẽ bằng selector (R10) |
| `--dv-drag-over-border-color`, `--dv-drag-over-border` | `transparent`, `0` |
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
| `--dv-tab-group-color-cyan`, `-orange`, `-pink` | Không dùng; option `tabGroupColors` chỉ khai sáu màu trên |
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
| Trạng thái tab | Mọi tab chữ `--ink`. Tab đang mở: nền `--paper` và viền 1px `--line` (viên có viền, không tô nền đậm); trong group không làm việc viền nhạt hơn (`--line-soft`). Tab khác: không nền, không viền; rê: nền `--hover`. Tab tạm (mở một lần bấm): tên in nghiêng. Có thay đổi chưa lưu: chấm 6px màu nhấn ở chỗ nút đóng, rê thì hiện nút đóng. Người khác đang sửa bản ghi: icon của tab đổi thành dấu cảnh báo màu `--warn-text` ([báo người khác đang sửa R3](cms-presence.md#r3-ô-báo-không-làm-nhảy-giao-diện)) | biến, selector |
| Nút đóng tab | 22 x 22px, bo 6px, icon 16px, cách mép phải của tab 5px. Ẩn lúc nghỉ, hiện khi rê tab hoặc tab đang focus; tab luôn chừa sẵn chỗ của nút nên nút không che tên (owner 2026-12-26) và tab không đổi bề rộng. Tab của nhóm mép không có nút đóng | selector |
| Tab ghim | Chỉ ở group workspace. Xếp trước các tab thường, chỉ còn icon, rộng 36px (tab gốc của một tab group thêm mũi tên và "+n"); rê hiện tooltip tên; không có nút đóng. Dãy tab bị tràn thì tab ghim vẫn đứng yên ở đầu dãy (`position: sticky`) | tự dựng |
| Tab group | Cả nền tab nhuốm màu của nhóm: 12%, rê 20%, tab đang mở 24% kèm viền 1px cùng màu; không có vạch màu dưới các tab trong nhóm (owner 2026-12-14). Mũi tên ở đầu tab gốc 24 x 24px, xoay ngang khi nhóm thu; "+n" chữ chú thích sau tên. Thu, mở: bề rộng tab chạy trong 160 ms, giảm chuyển động thì tức thì; trình duyệt không chuyển được `display` (Firefox) thì thu tức thì. Hành vi ở [bố cục CMS R9](cms-layout.md#r9-tab-group) | biến, selector |
| Tràn tab | Tab giữ bề rộng tự nhiên. Ngay sau tab cuối là một nút mũi tên xuống 28px bo 8px, tô nền `--selected` khi danh sách đang mở. Danh sách là một menu theo R8 rộng 320px, canh mép phải của nút; đầu menu là ô tìm (owner 2026-12-14), không khớp thì một dòng "Không có tab nào khớp". Mỗi dòng: icon 20px, tên tab, dòng phụ 12px `--muted` (loại bài) nếu có, nút đóng 22px ở mép phải; dòng hai dòng chữ cao 44px, dòng một dòng chữ cao 32px; tab đang mở và dòng đang rê có nền `--hover`. Hành vi ở [bố cục CMS R7](cms-layout.md#r7-tràn-tab-và-chuyển-tab-nhanh) (cỡ ước lượng từ ảnh chụp Claude app, chưa đo) | tự dựng |
| Chuyển tab nhanh | Vẽ như Bảng tìm nhanh của R8: ô tìm, nhóm "Mới dùng" liệt kê các tab, dòng cao 36px. Đáy là dải gợi ý phím như bảng tìm của claude.ai (owner 2026-12-15, theo claude.ai): Đóng (Esc), Chọn (Mũi tên lên, xuống), Mở (Enter). Hành vi ở [bố cục CMS R7](cms-layout.md#r7-tràn-tab-và-chuyển-tab-nhanh) | tự dựng |
| Sắp lại tab | Chính tab rời chỗ và trượt trong dãy theo con trỏ, giữ điểm nắm, không ra khỏi hai đầu dãy (owner 2026-12-26: "Chính tab trượt theo chuột", "khi reorder tab header, tôi muốn motion mượt như claude.ai"). Nó đi quá nửa một tab thì tab đó trượt sang nhường chỗ trong 200 ms `cubic-bezier(0.2, 0, 0, 1)`; thả ra thì nó trượt về đúng ô cũng trong 200 ms. Ở các dòng và icon mép trái: trượt dọc, cùng cách. Tab từ dãy khác vào thì dãy mở sẵn một chỗ. Bật giảm chuyển động: tab vẫn theo con trỏ, các tab khác đổi chỗ tức thì | tự dựng |
| Dòng panel ở mép trái | Mép trái mở: mỗi panel một dòng cao 32px, bo 8px, cách nhau 2px, icon 20px và tên panel, xếp dọc ở đầu nhóm mép, như sidebar của claude.ai (owner 2026-12-26: "Dòng có icon và chữ"). Rê: nền `--hover`; panel đang hiện: nền `--selected`. Dưới các dòng là một vạch `--line-soft`. Đáy của nhóm cuối là hai dòng cùng kiểu: Cài đặt, Đăng xuất | tự dựng, selector |
| Dải icon của mép trái | Rộng 52px, nền `--card`, một vạch `--line-soft` phía workspace. Nút 32 x 32px bo 8px, cách nhau 2px, icon 20px màu `--ink`, cùng chỗ với icon của dòng panel khi mép mở nên icon không nhảy. Rê: nền `--hover`. Không có vạch màu nhấn. Rê hoặc focus một icon: tooltip theo R8 ghi tên panel rồi phím của mép. | tự dựng |
| Nhóm mép phải | Dãy tab ngang như tab workspace (thanh 44px, tab 32px, icon kèm chữ) nhưng không nút đóng, không nút thu ở đầu mép (owner 2026-12-26: "nút này thừa"). Tắt hẳn thì không còn gì của mép | selector |
| Nút của mép ở thanh trên | Nút Ẩn chỉ có icon theo R7: khung cửa sổ có vạch ở phía của mép. Mép trái ở đầu thanh, trước tên CMS; mép phải ở cuối thanh, sau nút giao diện. Tooltip ghi việc sẽ làm và phím của mép. Không có bài trên màn hình thì nút mép phải mờ như nút tắt nhưng vẫn focus được, tooltip ghi "Mở một bài để dùng mép phải". Luật ở [bố cục CMS R5](cms-layout.md#r5-ba-trạng-thái-của-mép) | tự dựng |
| Thẻ nổi của dải | Lớp nổi theo R5, nền `--pop`, bo 14px, rộng 320px, cao theo nội dung tới tối đa 8 dòng; đặt sát cạnh dải về phía workspace, đầu thẻ ngang icon được rê. Đầu thẻ là tên panel kiểu Tiêu đề panel và phím trong khung `kbd`; dòng theo Dòng danh sách của R8. Hiện bằng mờ 120 ms, ẩn ngay như menu, không đẩy bố cục. Hành vi ở [bố cục CMS R5](cms-layout.md#r5-ba-trạng-thái-của-mép) (agent đề xuất cỡ) | tự dựng |
| Vùng mép trái | Vùng bắt chuột rộng 12px, dọc vạch của dải icon hoặc dọc cạnh cửa sổ khi mép tắt hẳn, trong suốt; rê thì hiện vạch 1px `--resize` và tooltip "Kéo để đổi cỡ, bấm để mở"; con trỏ đổi cỡ. Không chiếm chỗ của workspace | tự dựng |
| Vạch kéo | Vùng bắt chuột rộng 12px, trong suốt lúc nghỉ; có `role="separator"`, `aria-valuenow`, `aria-valuemin`, `aria-valuemax` và tên theo [bố cục CMS R4](cms-layout.md#r4-kéo-thả-và-dock-vào-mép), như claude.ai; giữa hai vùng luôn có vạch chia 1px `--line-soft`. Con trỏ trên vạch luôn là con trỏ đổi cỡ, kể cả khi một bên đang ở cỡ nhỏ nhất (owner 2026-12-26). Đang kéo thì con trỏ đó giữ nguyên dù chuột chạy trước vạch; chỉ còn kéo được một chiều thì con trỏ chỉ chiều đó. Rê hoặc đang kéo: hiện vạch 1px màu `--resize`, mờ dần vào trong 60 ms, không chờ. Dùng phím: focus vào vạch rồi mũi tên. Vạch của Dockview rộng 4px, không có `role` và không nhận focus, nên cả ba phần tự thêm | biến, tự dựng |
| Sắp ẩn | Khi kéo vạch chia làm một vùng nhỏ hơn cỡ tối thiểu, nội dung vùng đó trượt và mờ dần, vạch vẫn màu `--resize` ([bố cục CMS R15](cms-layout.md#r15-chia-mép-phải-và-kéo-để-ẩn)). Vào trạng thái sắp ẩn: phần còn lại của vùng phủ một lớp `--danger-fill` đậm 10%; vạch chia đổi sang `--danger-fill`; trong vùng đó có viên chữ "Ẩn", cách vạch 14px và ngang con trỏ, ở vạch nằm ngang thì giữa vùng: nền `--danger-fill`, chữ trắng (4,8:1), chữ thân 14px / 20px, lề 2px 8px, bo `999px`, không bóng, không nhận chuột, luôn cách cạnh cửa sổ ít nhất 8px. Lớp đỏ, viên và vạch luôn đi cùng nhau theo vùng, cả lúc kéo vào lẫn lúc kéo ngược ra (owner 2026-12-26, học mockup PrintWork). Lớp đỏ và viên hiện trong 120 ms; giảm chuyển động thì hiện ngay. Hết sắp ẩn hoặc thả chuột thì cả ba tắt ngay, không mờ dần tại chỗ cũ, vạch về `--resize` | tự dựng |
| Chỗ thả khi kéo tab | Mỗi lúc chỉ một chỗ nhận tab (owner 2026-12-26: "thiết kế lại các khung placeholder này"). Trong dãy tab, các dòng và icon mép trái: chính chỗ trống mà tab đang trượt trong đó, không vẽ khung. Trên nội dung: cả group kể cả đầu group, hoặc nửa group, cách cạnh 4px, nền `--drop`, viền liền 1.5px `--resize`, bo 8px, cùng kiểu với vùng chọn trên canvas (R8). Chỗ thả hiện trong 120 ms và trượt khi đổi nửa trong 200 ms; bật giảm chuyển động thì không trượt. Chỗ không nhận tab đó thì không hiện gì (agent đề xuất hình và màu) | tự dựng |
| Tab đang kéo | Trong dãy tab: cao và rộng như tab, nền `--paper`, viền 1px `--line`, bo 8px, không bóng; ở mép trái: rộng bằng dòng hoặc icon, nền `--pop`. Ra khỏi dãy: thẻ nổi nền `--pop`, bóng lớp nổi, đậm đủ 100%, không ra khỏi cửa sổ. Esc hoặc thả ở chỗ không nhận thì nó trượt về chỗ cũ | tự dựng |
| Menu chuột phải | Vẽ bằng component menu dùng chung của CMS (`ui/Menu.tsx`), không dùng menu của Dockview (quyết định của plan #1304). Theo Menu ở R8: mục cao 28px, chỉ có chữ, không icon đầu dòng; mục có menu con có mũi tên phải ở cuối dòng; chữ tắt hoặc phím canh phải; các cụm cách nhau bằng vạch chia. Không có kiểu mục làm mờ. Mục nào có ở chỗ bấm nào: [bố cục CMS R10](cms-layout.md#r10-menu-chuột-phải). Tab đang được bấm chuột phải giữ nền `--hover` khi menu mở. Bảng chọn màu của chip: sáu ô tròn 16px trong vùng bấm 24px | tự dựng |
| Phóng to group | Nút phóng to đổi icon và tooltip thành "Hiện lại bố cục" khi group đang phóng to, như nút "Show session" của claude.ai (owner 2026-12-15, theo claude.ai). Trước nó là nút chữ cỡ `s` kiểu `ghost` ghi số group đang ẩn, ví dụ "+2", có mũi tên và mở một menu. Hành vi ở [bố cục CMS R8](cms-layout.md#r8-phóng-to-group) | có sẵn, đổi icon |
| Watermark | Giữa vùng workspace khi không mở gì: dấu logo Trường Thịnh 48px, màu theo quy tắc của site public: nền sáng bốn màu thương hiệu, nền tối màu trắng (owner 2026-12-26), dưới là câu hướng dẫn chữ thân `--muted`, rồi danh sách panel mở được: mỗi dòng theo Dòng danh sách của R8, tên bên trái, phím trong khung `kbd` canh phải; danh sách rộng 280px, giữa vùng. Không có dòng mẹo đổi theo nhịp (owner 2026-12-15, theo claude.ai). Nội dung ở [bố cục CMS R13](cms-layout.md#r13-watermark) | tự dựng qua `watermarkComponent` |
| Cửa sổ rời | Cùng `tokens.css` và cùng theme với cửa sổ chính: trang của nó nạp cùng stylesheet và đổi theme theo cửa sổ chính; trên cùng là một dải 36px có tên panel và nút "Đưa về cửa sổ chính" | tự dựng |
| Thanh cuộn | Mảnh như claude.ai (`scrollbar-width: thin`), không có rãnh nền, tay nắm màu chữ của theme pha 25% vào trong suốt nên tự đổi theo theme (owner 2026-12-14). Chỉ hiện khi con trỏ nằm trong vùng cuộn hoặc khi cuộn bằng phím (owner 2026-12-26, như claude.ai), chỗ của nó vẫn giữ sẵn. Máy không có chuột và người bật tương phản cao thì luôn hiện. Không tự vẽ thanh cuộn | biến |
| Tương phản thanh cuộn | Tay nắm tương phản ít nhất 3:1 với nền phía sau ở cả hai theme (WCAG 1.4.11), vì rãnh trong suốt. Màu của dòng trên phải đạt mức này khi đo; không đạt thì tay nắm dùng `--line-strong`. Không cần nhánh `::-webkit-scrollbar` cho trình duyệt có `scrollbar-color` (Chrome, Edge 121+, Firefox, Safari 26.2+) | biến |

```gherkin
Given một group workspace đang mở bài "Bảng hiệu A" và có thay đổi chưa lưu
When người dùng nhìn tab của bài đó
Then tab là viên bo góc có viền mảnh, nền trùng nền workspace, có chấm màu nhấn ở chỗ nút đóng
When người dùng rê chuột lên tab
Then chấm đổi thành nút đóng
```

```gherkin
Given mép phải mở và người dùng đang kéo vạch chia của nó
When mép phải còn nửa cỡ tối thiểu
Then mép phải phủ lớp đỏ nhạt, vạch chia màu đỏ và trong mép có viên "Ẩn" ngang con trỏ
When người dùng kéo ngược ra
Then lớp đỏ, vạch đỏ và viên "Ẩn" theo mép rộng ra
When mép phải quá nửa cỡ tối thiểu
Then lớp đỏ, vạch đỏ và viên "Ẩn" mất, vạch kéo màu `--resize` hiện lại
```

```gherkin
Given panel "Chưa lưu" chỉ ở mép trái
When người dùng kéo dòng "Chưa lưu" về phía mép phải
Then không chỗ nào ở mép phải sáng
And thả ra thì panel về lại chỗ cũ
```

### R11. Trạng thái, focus và chuyển động

- Focus bằng bàn phím: viền ngoài 2px màu nhấn, cách 2px, trên mọi thứ bấm được, kể cả tab, vạch kéo và mục menu của
  Dockview. Không bỏ viền focus ở bất kỳ chỗ nào.
- Dockview bản miễn phí có sẵn: mỗi dãy tab một điểm dừng của phím Tab, mũi tên, Home, End, Enter, Space và Delete trên tab.
  CMS thêm: focus cho vạch kéo; mũi tên bỏ qua tab trong nhóm đã thu; chặn
  Delete ở tab mép và tab ghim. Câu đọc cho trình đọc màn hình của Dockview là tiếng Anh, CMS thay bằng tiếng Việt qua `messages`.
- Mọi điều khiển có đủ năm trạng thái: nghỉ, rê, focus, đang nhấn (nền `--selected`), tắt.
- Chuyển động chỉ để báo thay đổi trạng thái: 120 ms cho rê, nhấn và thẻ nổi của dải, 200 ms cho tab dịch chỗ và cho
  mờ chéo; đường cong `ease-out`. Chỉ đổi `opacity` và `transform`.
- `prefers-reduced-motion: reduce`: bỏ dịch chỗ, chỉ còn đổi tức thì hoặc mờ 120 ms.
- Không nhảy bố cục: thứ có thể xuất hiện rồi biến mất (ô báo người khác đang sửa, badge đếm, nút hiện khi rê, thanh cuộn) giữ
  sẵn chỗ của nó; lớp nổi không đẩy nội dung (owner 2026-12-14).
- Chế độ màu tương phản cao của hệ điều hành (`forced-colors`) bỏ mọi nền: mục đang chọn dùng cặp `Highlight`, `HighlightText`, vạch
  chia của menu là viền (agent đề xuất).
- Đang tải: khung xám `--hover` cỡ một dòng hay một ô ảnh, đứng ở chỗ nội dung sẽ hiện (`ui/Loading.tsx`); trình đọc màn hình đọc "Đang tải"; không vòng quay giữa panel. Ngoại lệ: cây Nội dung ghi chữ "Đang tải", cuối danh sách dài ghi "Đang tải thêm".

```gherkin
Given người dùng chỉ dùng bàn phím
When nhấn Tab đi qua thanh trên, mép trái, dãy tab và một vạch kéo
Then mỗi chỗ dừng đều có viền focus 2px màu nhấn
```

## Giao diện và dữ liệu

| Loại | Tên | Vai trò |
| --- | --- | --- |
| File | `src/admin/ui/tokens.css` | Token của R1 tới R5 cho hai theme. Cỡ của dock (dãy tab 44px, dải 52px) là biến của file theme Dockview |
| File | `src/admin/ui/ui.css` | Kiểu của thành phần dùng chung, vòng focus, thanh cuộn; `editor.css` nạp hai file này bằng `@import`, build gom thành một file |
| File | `src/admin/ui/dockview-theme.css` | Class `dockview-theme-tt`: đủ biến nền của Dockview, biến của R9 và selector của R10. File theme duy nhất |
| Component | `src/admin/ui/drag-list.ts`, `motion.ts` | Tay kéo của dòng (R8) và chuyển động dùng chung với kéo tab |
| Component | `src/admin/ui/Menu.tsx`, `Tooltip.tsx`, `Badge.tsx`, `Segmented.tsx`, `Field.tsx`, `Loading.tsx` | Thành phần dùng chung của R8 đã có |
| CSS | class `data-table` | Bảng dữ liệu của R8; mỗi panel tự viết `<table>` của nó |
| Component | `src/admin/ui/Button.tsx` | Ba dạng, ba cỡ, bốn kiểu; tự rút về chỉ icon (R6) |
| File | `src/admin/ui/icons.ts` | Đường nét icon chép từ Lucide (R7) |
| Component | watermark, dòng và dải icon của mép trái, nút của mép, tab ghim, tràn tab và chuyển tab nhanh (`TabList.tsx`), thẻ nổi của dải, vùng mép trái, lớp và viên của trạng thái sắp ẩn | Phần tự dựng của R10, nằm trong `src/admin/dock/` |

Thứ tự làm nằm ở [card thiết kế lại CMS](https://github.com/advertruongthinh-code/TruongThinhWebsite/issues/1510).

## UI

Spec này là nguồn của phần UI cho các spec CMS khác. Direction contract của
Impeccable (sáu khối) chưa viết: surface brief yêu cầu lập sau khi các quyết định còn mở của nó được chốt.

## Kiểm tra

| R | Test hoặc command |
| --- | --- |
| R1, R2 | `tests/admin/tokens.test.mjs` (tương phản từng cặp chữ và nền, viền ô nhập, vòng focus ở hai theme), `tests/admin/admin-colors.test.mjs` (không mã màu ngoài `tokens.css`); `tests/admin/editor.e2e.mjs` (đổi theme) |
| R3, R4 | chưa có test; cần e2e đo cỡ chữ, cỡ nút, dòng, tab |
| R6 | `tests/admin/ui-kit.e2e.mjs`: nút rút về chỉ icon khi vùng chứa hẹp mà vẫn có tên, nút đang chạy không bấm được và giữ bề rộng; `tests/admin/editor.e2e.mjs`: nút thanh trên rút về icon ở 1024px |
| R5, R8 | `tests/admin/ui-kit.e2e.mjs`: menu (phím, menu con, chữ tắt, trả focus, bấm ra ngoài, bấm vào khung, không ra khỏi cửa sổ), tooltip (rê, focus, trễ, Esc, rê lên tooltip, icon giải thích); `tests/admin/page-props.test.mjs`: ô nhập lỗi có dòng chữ lỗi, tay kéo của dòng, mục con của menu chỉ xếp trong mục lớn của nó; `tests/admin/editor.e2e.mjs`: kéo dòng ở Nội dung và Thuộc tính. Cần thêm: soát bóng đổ khi không có lớp nổi |
| R7 | kiểu `IconName` buộc `dock/panels.ts` chỉ dùng icon có trong `icons.ts`; cần e2e soát không còn icon mặc định của Dockview |
| R9, R10 | `tests/admin/editor.e2e.mjs` (một class theme cho hai giao diện, dock đổi màu theo; kéo panel vào mép không được phép; viên "Ẩn" hiện và tắt đúng mốc); cần e2e đọc màu của tab, vạch kéo, menu ở hai theme |
| R11 | `tests/admin/editor.e2e.mjs`: tên dài, nhãn chưa lưu, lúc đang lưu và chữ trong ô báo không làm phần nào của thanh trên đổi chỗ; cần thêm e2e đi bằng phím Tab và kiểm viền focus |

## Gate còn mở

- Cỡ danh sách tràn tab (R10) lấy từ ảnh chụp, chưa đo trên Claude app; đo cùng nhịp tự cuộn dãy tab khi có PC. Dòng phụ
  của danh sách (loại bài) chưa có: tab chưa mang loại bài.
- Đã có code: R1 tới R5 (token), R6, R7 (bộ icon), R9, menu, tooltip, icon giải thích, badge, ô nhập và nút chọn một trong vài của R8. Nút của các panel cũ chưa dùng `src/admin/ui/`.
- R9 đặt vạch chia giữa hai vùng là `--line`, dòng "Vạch kéo" của R10 ghi `--line-soft`; code theo R9 và mockup.
- Icon giải thích cạnh tên mục trong menu (R8, dòng Chữ giải thích) chưa có trong `Menu.tsx`: chưa menu nào ở
  [bố cục CMS R10](cms-layout.md#r10-menu-chuột-phải) cần; thêm cùng mục đầu tiên có lời giải thích.
- Chưa thử trên macOS và Linux: menu chuột phải khi `contextmenu` tới trước lúc nhả nút (test giả lập sự kiện này trên Windows).
- Đã kiểm trong `node_modules/dockview/dist/dockview.js` 8.11.1: mười một module thuộc gói trả phí (`AdvancedOverflow`,
  `AutoEdgeGroup`, `AutoHideEdgeGroup`, `DndCompass`, `KeyboardDocking`, `KeyboardNavigation`, `LayoutHistory`,
  `License`, `MultiRowTabs`, `PinnedTabs`, `SmartGuides`); bản miễn phí chỉ có CSS của chúng, không có code chạy.
- Chưa đo trên claude.ai: hộp thoại, ô nhập trong trang cài đặt, bóng của menu ở theme sáng, và mọi giá trị theme sáng
  của tab, vạch kéo, vùng thả (đang suy từ token). Cách claude.ai báo chỗ thả khi kéo một tab chưa quan sát được; hình
  của chỗ thả (R10) lấy theo mockup PrintWork và vùng chọn trên canvas.
- Sửa chữ tại chỗ trong vùng editor, panel cây Thành phần và thanh trạng thái (surface brief 2026-12-01) để đợt sau
  (owner 2026-12-14); spec này chưa có luật cho ba thứ đó.
