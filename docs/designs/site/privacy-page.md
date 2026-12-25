---
title: Trang Chính sách bảo mật
status: live
source:
  - src/site/privacy/**
  - src/site/partials/privacy.json
tests:
  - tests/site/static-locales.test.mjs
  - tests/site/blocks.test.mjs
  - tests/site/shared-header-bottom-p7-1.e2e.mjs
updated: 2026-12-25
---

# Trang Chính sách bảo mật

## Mục đích

Trang `/privacy/` và `/en/privacy/` nói site và CMS thu thập gì, dùng vào việc gì, người dùng có quyền gì. Google bắt
buộc link trang này (cùng link trang chủ) để app đăng nhập Google của Cloudflare Access chuyển sang chế độ chính thức,
nên mọi tài khoản CMS đăng nhập Google được mà không cần danh sách test user. Owner duyệt nội dung và bố cục 2026-11-29.

## Hành vi

### R1. Nội dung theo đúng việc code đang làm

Mỗi câu khớp hành vi hiện tại: site không có tài khoản, cookie quảng cáo hay công cụ theo dõi; trình duyệt lưu ngôn ngữ
(`localStorage['tt-lang']`), vị trí xem và phiên tìm kiếm (`sessionStorage`); chữ và ảnh tìm kiếm gửi qua `/api/search`
tới Cloudflare Workers AI, Worker không lưu ([advertising-search R4](advertising-search.md)); Cloudflare ghi nhật ký kỹ
thuật; đăng nhập Google của CMS chỉ nhận email và tên, CMS ghi email vào nhật ký sửa và Access đặt cookie đăng nhập. Số
điện thoại lấy từ `contact.json` qua `data-channel`. Đổi một trong các hành vi đó (thêm analytics, biểu mẫu, scope Google)
thì sửa trang này trong cùng PR và đưa owner duyệt nội dung mới.

```gherkin
Given một PR thêm công cụ đo lượng truy cập vào site
When PR mở
Then PR sửa cả nội dung trang (src/site/partials/privacy.json hoặc src/site/privacy/index.html) và có owner duyệt nội dung
```

### R2. Công khai hai ngôn ngữ

Trang có ở cả VI và EN, tự canonical và hreflang, có trong `sitemap-pages.xml`, không `noindex`. Bố cục chỉ chữ: đầu
trang như bài News (`.blk-article-head--post`), tiêu đề mục `.blk-title`, đoạn `.blk-paragraph`; không ảnh, không thành
phần mới. Tiêu đề mục và đoạn là block `section-title`, `paragraph` của bộ khối News trong `src/site/partials/privacy.json`,
trang giữ mốc `<!-- blocks:privacy -->` và `renderDataParts` (`scripts/site/shell.mjs`) render bằng `renderBlocks`; đầu trang
và nhóm "Quyền của anh chị" (số điện thoại qua `data-channel`) viết trong trang; namespace `privacy` có chuyển động chữ và khoảng cách điện thoại như News. Footer các trang khác không có
link tới trang này.

Nhóm "Quyền của anh chị" là [khu cuối trang](site-shell.md#r14-khu-cuối-trang) (`data-page-end`, owner 2026-12-25): cuộn hết trang thì giữa navbar và footer chỉ
có nhóm này, canh giữa theo chiều dọc, mục phía trên đã trôi hẳn. Màn thấp thì tiêu đề (phone) và khoảng giữa tiêu đề với đoạn co theo `svh` để nhóm vẫn vừa một
màn từ 360×640; đoạn chữ dài hơn chỗ trống (320×568, chữ phóng to) thì khu cao theo chữ.

```gherkin
Given site đã build
When mở /privacy/ và /en/privacy/
Then mỗi trang có h1 đúng ngôn ngữ và cả hai URL có trong sitemap-pages.xml
```

```gherkin
Given /privacy/ hoặc /en/privacy/ ở 360×640 trở lên
When cuộn hết trang
Then dưới navbar chỉ có mục "Quyền của anh chị" hiện trọn, không dòng nào của mục trước
```

## Giao diện và dữ liệu

| Loại | Tên | Vai trò |
| --- | --- | --- |
| Route | `/privacy/`, `/en/privacy/` | Khai báo trong `ROUTES` (`scripts/tooling/serve-static-parity.mjs`), `SHELL_PAGES`, `MENU_PAGES` |
| Liên kết ngoài | Google Auth Platform, Branding | Ô privacy policy URL trỏ `https://truongthinhads.vn/privacy/` |

## UI

Dùng lại [Footer](../../../design-system/components/Footer/README.md) và khối chữ của [News](news.md); không có component riêng.

## Kiểm tra

| R | Test hoặc command |
| --- | --- |
| R1 | Owner duyệt nội dung trong PR; chưa có test máy |
| R2 | `tests/site/static-locales.test.mjs`; `tests/site/blocks.test.mjs` (chữ từ `privacy.json`, chỉ nhóm quyền viết tay); `tests/site/shared-header-bottom-p7-1.e2e.mjs` (khu cuối) |

## Gate còn mở

Không có.
