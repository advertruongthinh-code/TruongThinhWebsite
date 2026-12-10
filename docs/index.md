# Tài liệu Trường Thịnh

Bắt đầu bằng issue ghim Trạng thái website trong repo ops ([`TruongThinhWebsite-ops`](https://github.com/advertruongthinh-code/TruongThinhWebsite-ops/issues)) và card của task, rồi chọn nguồn theo việc cần làm. Git `main` giữ kiến thức
đã chấp nhận; [Issues của repo ops](operations/issue-tracking.md) chỉ giữ backlog card. Evidence của mỗi thay đổi
nằm trong mô tả PR; report cũ đọc bằng `git log -- <path>` và `git show <commit>:<path>`.

## Tìm theo công việc

| Công việc | Nguồn bắt đầu |
| --- | --- |
| Mục tiêu và phase | [Goal](goal.md): static (đang ở), CMS (chưa mở) |
| Tech stack, runtime, ownership, deploy | [Architecture](architecture.md#tech-stack), [phát hành tĩnh](specs/static-release.md) |
| Sửa một phần website | [Capability map](specs/docs-system.md#r2-capability-map-và-spec-sống): mỗi phần một spec sống |
| Shell và các trang | [Shell](specs/site-shell.md), [trang chủ](specs/page-home.md), [Residential, Commercial, About](specs/detail-pages.md), [cảm giác cuộn và gate 60fps phone Android](specs/scroll-feel.md), [header trên màn cảm ứng](specs/phone-header-scroll.md), [logo đổi màu khi chuyển trang](specs/logo-route-crossfade.md), [mở trực tiếp giống chuyển trang](specs/first-load-parity.md), [chữ hero và khoảng cách dòng](specs/hero-typography.md), [bộ khối theo Espacio](specs/layout-library.md), [công trình](specs/projects.md), [News](specs/news.md), [Chính sách bảo mật](specs/privacy-page.md) |
| Advertising | [Masonry dùng chung](specs/masonry.md), [masonry Advertising](specs/advertising-masonry.md), [masonry xếp trực tiếp](specs/masonry-live-layout.md), [skeleton](specs/advertising-skeleton.md), [detail](specs/advertising-detail.md), [viewer zoom](specs/advertising-viewer-touch-zoom.md), [CTA cuối trang và related](specs/advertising-cta-center-parallax.md), [phân loại](specs/advertising-taxonomy.md), [tìm kiếm theo nghĩa](specs/advertising-search.md) |
| Ảnh, media, Kính | [Tải ảnh](specs/media-delivery.md), [card nhiều media](specs/media-card.md), [SEO media](specs/media-seo.md), [skeleton chờ ảnh](specs/loading-glass-and-page-entry.md), [Kính](specs/glass-surface.md), [player video primary](specs/primary-video-player.md), [video thích ứng mạng](specs/video-delivery.md), [ảnh JPEG XL progressive và thứ tự tải](specs/progressive-loading.md) (planned) |
| SEO, Google, bot AI | [SEO](specs/seo.md), planned, tạm dừng tới khi đủ feature website |
| Worker, admin, D1 (CMS đang chạy) | [CMS](specs/cms.md), [dữ liệu CMS](specs/cms-data.md), [editor](specs/cms-editor.md), [editor media](specs/cms-editor-media.md) (planned), [editor vận hành](specs/cms-editor-ops.md), [dock](specs/cms-dock.md), [tài khoản, phiên và cài đặt](specs/cms-account.md) |
| Thiết kế và reuse UI | [Design System](../design-system/README.md), [spec Design System và Impeccable](specs/design-system.md), [authority map](#authority-map) |
| Reference hành vi | [Nguồn tham khảo](../design-system/README.md#nguồn-tham-khảo), [Pinterest photo view](reference/pinterest-photo-view.md); không tự thành target |
| Brief ảnh khách hàng | [Hồ sơ 12 đối tác](reference/advertising-partners.md), [sản phẩm BEINCO, Betrimex, Dừa Cửu Long](reference/advertising-client-products.md), [tham khảo thị trường 13 họ sản phẩm](reference/advertising-market-references.md) (mỗi họ một file, chỉ nạp họ cần) |
| Gate NOT PASS còn mở | Mục "Gate còn mở" của spec sở hữu |
| Quyết định | ADR là issue label `adr` trong repo ops; quyết định đã duyệt nằm trong spec sở hữu |
| Tool, agent, test | [AGENTS](../AGENTS.md), [TOOLING](operations/TOOLING.md), [tests](../tests/README.md), [bộ test CI](specs/ci-test-suites.md), [CI trên PC](operations/pc-ci.md), [test không phụ thuộc nội dung](specs/content-independent-tests.md), [Android thật](operations/android-real-device-debugging.md), [vai kiểm tra](operations/agent-rule-verification-roles.md), [rule hook](operations/hooks.md) |
| Skill, tool, subagent theo loại việc | [web](operations/agent-rule-task-types-web.md), [code](operations/agent-rule-task-types-code.md), [quy trình, cỡ việc](operations/agent-rule-task-types-process.md), [model routing](operations/agent-rule-model-routing.md) |
| Nhánh, PR, tài nguyên chung, SSoT | [Nhánh, PR và SSoT](operations/agent-rule-branch-pr.md) |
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
| Node lá VI/EN, motion hook, file ảnh, loading, alt | [Ba trang con](specs/detail-pages.md#r4-nội-dung-vien-và-hook), [chuẩn file ảnh](specs/media-delivery.md#r5-chuẩn-file-ảnh) |
| Hướng ảnh sáu nhóm Advertising | [Ảnh Advertising](../design-system/advertising-images.md) |
| Tạo, chấm ảnh AI, chuỗi ảnh một không gian | [Tạo và chấm media AI](operations/agent-rule-ad-images.md), [chuỗi ảnh một không gian](operations/agent-rule-image-series.md) |
| Route, lifecycle, reuse contract | [Shell](specs/site-shell.md), [ba trang con](specs/detail-pages.md#r6-reveal-parallax-đổi-ngôn-ngữ-và-vòng-đời) |
| Masonry, catalog, renderer Advertising | [Masonry dùng chung](specs/masonry.md), [masonry Advertising](specs/advertising-masonry.md), [masonry xếp trực tiếp](specs/masonry-live-layout.md), [skeleton](specs/advertising-skeleton.md) |
| Implementation đang chạy | `src/site/`, `scripts/`, `tests/` |

Source chỉ cho thấy implementation hiện tại; owner hoặc spec đã duyệt mới nâng nó thành
target. Spec chỉ link contract ngoài phần của mình, không giữ bản sao thông số.

## Supersession

Quyết định đã duyệt đổi: ghi ADR mới thành issue label `adr` trong repo ops, sửa chính văn spec sở hữu
contract và mọi link trong cùng PR; Git history giữ bản cũ.
Source đổi mà target đã duyệt chưa đổi: ghi phần lệch vào "Gate còn mở", không tự sửa
yêu cầu thiết kế.

## Duy trì

Gate docs ở [AGENTS.md](../AGENTS.md#ssot-và-living-docs), [chi tiết SSoT](operations/agent-rule-branch-pr.md#ssot-và-living-docs) và `pnpm qa:docs`. Docs tổ chức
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
