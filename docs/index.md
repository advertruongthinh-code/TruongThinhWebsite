# Tài liệu Trường Thịnh

Bắt đầu bằng issue ghim Trạng thái website trong [Issues](https://github.com/advertruongthinh-code/TruongThinhWebsite/issues) và card của task, rồi chọn nguồn theo việc cần làm. Git `main` giữ kiến thức
đã chấp nhận; [Issues](operations/issue-tracking.md) chỉ giữ backlog card. Evidence của mỗi thay đổi
nằm trong mô tả PR; report cũ đọc bằng `git log -- <path>` và `git show <commit>:<path>`.

## Tìm theo công việc

| Công việc | Nguồn bắt đầu |
| --- | --- |
| Mục tiêu và phase | [Goal](goal.md): static (đang ở), CMS (chưa mở) |
| Tech stack, runtime, ownership, deploy | [Architecture](architecture.md#tech-stack), [phát hành tĩnh](designs/shared/static-release.md) |
| Sửa một phần website | Chỉ mục spec: [site](designs/site/SITEMAP.md), [CMS](designs/cms/SITEMAP.md), [dùng chung](designs/shared/SITEMAP.md); [capability map](designs/shared/docs-system.md#r2-capability-map-và-spec-sống): mỗi phần một spec sống |
| Shell và các trang | [Shell](designs/site/site-shell.md), [trang chủ](designs/site/page-home.md), [Residential, Commercial, About](designs/site/detail-pages.md), [cảm giác cuộn và gate 60fps phone Android](designs/site/scroll-feel.md), [header trên màn cảm ứng](designs/site/phone-header-scroll.md), [logo đổi màu khi chuyển trang](designs/site/logo-route-crossfade.md), [mở trực tiếp giống chuyển trang](designs/site/first-load-parity.md), [chữ hero và khoảng cách dòng](designs/site/hero-typography.md), [bộ khối theo Espacio](designs/site/layout-library.md), [công trình](designs/site/projects.md), [News](designs/site/news.md), [Chính sách bảo mật](designs/site/privacy-page.md) |
| Advertising | [Masonry dùng chung](designs/site/masonry.md), [masonry Advertising](designs/site/advertising-masonry.md), [masonry xếp trực tiếp](designs/site/masonry-live-layout.md), [skeleton](designs/site/advertising-skeleton.md), [detail](designs/site/advertising-detail.md), [viewer zoom](designs/site/advertising-viewer-touch-zoom.md), [CTA cuối trang và related](designs/site/advertising-cta-center-parallax.md), [phân loại](designs/site/advertising-taxonomy.md), [tìm kiếm theo nghĩa](designs/site/advertising-search.md) |
| Ảnh, media, Kính | [Tải ảnh](designs/site/media-delivery.md), [card nhiều media](designs/site/media-card.md), [SEO media](designs/site/media-seo.md), [skeleton chờ ảnh](designs/site/loading-glass-and-page-entry.md), [Kính](designs/site/glass-surface.md), [player video primary](designs/site/primary-video-player.md), [video thích ứng mạng](designs/site/video-delivery.md), [ảnh JPEG XL progressive và thứ tự tải](designs/site/progressive-loading.md) (planned) |
| SEO, Google, bot AI | [SEO](designs/site/seo.md), planned, tạm dừng tới khi đủ feature website |
| Worker, admin, D1 (CMS đang chạy) | [CMS](designs/cms/cms.md), [dữ liệu CMS](designs/cms/cms-data.md), [editor](designs/cms/cms-editor.md), [editor media](designs/cms/cms-editor-media.md) (planned), [editor vận hành](designs/cms/cms-editor-ops.md), [dock](designs/cms/cms-dock.md), [tài khoản, phiên và cài đặt](designs/cms/cms-account.md) |
| Thiết kế và reuse UI | [Design System](../design-system/README.md), [spec Design System và Impeccable](designs/shared/design-system.md), [authority map](#authority-map) |
| Reference hành vi | [Nguồn tham khảo](../design-system/README.md#nguồn-tham-khảo), [Pinterest photo view](reference/pinterest-photo-view.md); không tự thành target |
| Brief ảnh khách hàng | [Hồ sơ 12 đối tác](reference/advertising-partners.md), [sản phẩm BEINCO, Betrimex, Dừa Cửu Long](reference/advertising-client-products.md), [tham khảo thị trường 13 họ sản phẩm](reference/advertising-market-references.md) (mỗi họ một file, chỉ nạp họ cần) |
| Gate NOT PASS còn mở | Mục "Gate còn mở" của spec sở hữu |
| Quyết định | ADR là issue label `type:adr`; quyết định đã duyệt nằm trong spec sở hữu |
| Tool, agent, test | [AGENTS](../AGENTS.md), [TOOLING](operations/TOOLING.md), [tests](../tests/README.md), [bộ test CI](designs/shared/ci-test-suites.md), [CI trên PC](operations/pc-ci.md), [test không phụ thuộc nội dung](designs/shared/content-independent-tests.md), [Android thật](operations/android-real-device-debugging.md), [rule hook](operations/hooks.md), [Graphify](operations/graphify.md), [thư mục local trên PC](operations/local-layout.md) |
| Card, label, board | [Theo dõi việc](operations/issue-tracking.md) |
| Tên gọi | [Tên gọi chuẩn](terminology.md) |
| Giấy phép bên thứ ba | [Thông báo](third-party-notices.md) |
| Nguồn ảnh, provenance | Máy owner, ngoài Git (`source-assets/` bị ignore) |

## Authority map

| Contract | Nguồn chuẩn |
| --- | --- |
| Product, user, claim, owner fact, khách hàng, danh mục | [PRODUCT.md](../PRODUCT.md) |
| Token, visual role, component, motion | [Design System](../design-system/README.md), [Motion](../design-system/motion.md); [DESIGN.md](../DESIGN.md) sinh từ đó, không sửa tay |
| Câu chuyện thương hiệu, logo: tỷ lệ, màu, motion, state | [Brand guideline](../design-system/brand.md) |
| Giọng văn, copy hero, mạch route, crop ảnh | [Content và media](../design-system/content.md) |
| Node lá VI/EN, motion hook, file ảnh, loading, alt | [Ba trang con](designs/site/detail-pages.md#r4-nội-dung-vien-và-hook), [chuẩn file ảnh](designs/site/media-delivery.md#r5-chuẩn-file-ảnh) |
| Hướng ảnh sáu nhóm Advertising | [Ảnh Advertising](../design-system/advertising-images.md) |
| Tạo, chấm ảnh AI, chuỗi ảnh một không gian | [Tạo và chấm media AI](operations/agent-rule-ad-images.md), [chuỗi ảnh một không gian](operations/agent-rule-image-series.md) |
| Route, lifecycle, reuse contract | [Shell](designs/site/site-shell.md), [ba trang con](designs/site/detail-pages.md#r6-reveal-parallax-đổi-ngôn-ngữ-và-vòng-đời) |
| Masonry, catalog, renderer Advertising | [Masonry dùng chung](designs/site/masonry.md), [masonry Advertising](designs/site/advertising-masonry.md), [masonry xếp trực tiếp](designs/site/masonry-live-layout.md), [skeleton](designs/site/advertising-skeleton.md) |
| Implementation đang chạy | `src/site/`, `scripts/`, `tests/` |

Source chỉ cho thấy implementation hiện tại; owner hoặc spec đã duyệt mới nâng nó thành
target. Spec chỉ link contract ngoài phần của mình, không giữ bản sao thông số.

## Supersession

Quyết định đã duyệt đổi: ghi ADR mới thành issue label `type:adr`, sửa chính văn spec sở hữu
contract và mọi link trong cùng PR; Git history giữ bản cũ.
Source đổi mà target đã duyệt chưa đổi: ghi phần lệch vào "Gate còn mở", không tự sửa
yêu cầu thiết kế.

## Duy trì

Gate docs ở [AGENTS.md](../AGENTS.md#ssot-và-living-docs) và `pnpm qa:docs`. Docs tổ chức
theo phần website, không tạo folder theo ngày hoặc task. Link tới `.tmp/`, `research/` và
`source-assets/` là evidence local trên máy owner, không nằm trong gói website; thiếu raw
artifact thì dùng kết luận trong spec và PR, không tự tạo lại.
HTML, bundle và media của web tham khảo chỉ để research, nằm ngoài Git (`research/reference-site/`), production không load,
Graphify bỏ qua; thông số motion lấy từ [Motion](../design-system/motion.md), không nhập từ bundle đó.

## Chú thích thuật ngữ

- **Contract**: yêu cầu hoặc giao diện có hiệu lực.
- **Authority**: nguồn chuẩn khi có nhiều bản ghi.
- **Supersession**: decision mới thay decision cũ.
- **Provenance**: nguồn gốc có thể truy nguyên.
