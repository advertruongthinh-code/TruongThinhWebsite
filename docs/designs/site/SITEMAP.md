# Thiết kế site public

Spec sống của trang public (truongthinhads.vn): shell, các trang, Advertising, media, SEO. Mỗi spec mô tả code đang chạy; cột Thành phần là glob `source:` (gate sync, [docs-system R4](../shared/docs-system.md#r4-đổi-code-là-đổi-spec)).

Spec dùng chung: [shared](../shared/SITEMAP.md).

| Tài liệu | Trạng thái | Thành phần | Mô tả |
| --- | --- | --- | --- |
| [advertising-cta-center-parallax.md](advertising-cta-center-parallax.md) | live | `src/site/masonry/cta-batch.mjs`, `src/site/masonry/detour-path.mjs` | CTA Advertising giữa viewport, cỡ tiêu đề, footer cửa sổ nhỏ, parallax, CTA cuối related |
| [advertising-detail.md](advertising-detail.md) | live | `src/site/masonry/ask-price.mjs`, `src/site/masonry/suggestion-slideshow.mjs`, `src/site/masonry/push-rotator.mjs` | Detail Advertising |
| [advertising-inquiry.md](advertising-inquiry.md) | planned | spec con, không sở hữu file | Từ tìm kiếm tới hỏi giá: bỏ tên tỉnh, mẫu gần giống, Back qua từng câu, nút hỏi giá, số liệu ẩn danh |
| [advertising-masonry.md](advertising-masonry.md) | live | `src/site/advertising-products/index.html`, `src/site/advertising-products/catalog.mjs`, `src/site/masonry/runtime.mjs`, ... | Masonry Advertising |
| [advertising-search.md](advertising-search.md) | live | `src/search/**`, `src/site/search/**`, `scripts/search/**`, ... | Tìm kiếm theo nghĩa cho sản phẩm quảng cáo |
| [advertising-skeleton.md](advertising-skeleton.md) | live | `src/site/masonry/skeleton-flow.mjs`, `src/site/masonry/skeleton-flow-worker.mjs`, `scripts/site/image-palette.mjs` | Skeleton cuối masonry Advertising |
| [advertising-taxonomy.md](advertising-taxonomy.md) | live | `src/site/advertising-products/taxonomy.mjs` | Phân loại sản phẩm Advertising theo cụm, sản phẩm và tag |
| [advertising-viewer-touch-zoom.md](advertising-viewer-touch-zoom.md) | live | `src/site/masonry/detail-viewer.mjs` | Viewer Advertising theo cử chỉ tay |
| [detail-pages.md](detail-pages.md) | live | `src/site/residential/**`, `src/site/commercial/**`, `src/site/about/**`, ... | Trang Residential, Commercial và About |
| [first-load-parity.md](first-load-parity.md) | live | spec con, không sở hữu file | Mở trực tiếp giống chuyển trang, phần nhẹ hiện trước |
| [glass-surface.md](glass-surface.md) | live | `src/site/masonry/glass-surface.mjs`, `src/site/masonry/grain.mjs`, `src/site/masonry/grain-worker.mjs` | Kính dùng chung cho mọi bề mặt glass |
| [hero-typography.md](hero-typography.md) | live | spec con, không sở hữu file | Chữ hero kiểu espacio, xuống dòng chốt và khoảng cách dòng đều |
| [layout-library.md](layout-library.md) | live | `scripts/site/blocks.mjs` | Thư viện layout trang và khối |
| [loading-glass-and-page-entry.md](loading-glass-and-page-entry.md) | live | spec con, không sở hữu file | Skeleton chờ ảnh và kính mờ hiện ảnh |
| [logo-route-crossfade.md](logo-route-crossfade.md) | live | spec con, không sở hữu file | Logo đổi màu khi chuyển trang |
| [masonry-live-layout.md](masonry-live-layout.md) | live | `src/site/masonry/pack.mjs`, `src/site/masonry/replay.mjs`, `src/site/masonry/layout-worker.mjs`, ... | Masonry xếp trực tiếp |
| [masonry.md](masonry.md) | live | `src/site/masonry/host.mjs`, `src/site/masonry/mount-budget.mjs` | Masonry dùng chung |
| [media-card.md](media-card.md) | live | `src/site/masonry/strip.mjs`, `src/site/media-lib/media-queue.mjs` | Card nhiều media |
| [media-delivery.md](media-delivery.md) | live | `src/site/media-lib/responsive-image.mjs`, `scripts/site/build-image-variants.mjs`, `src/site/head-inline.js`, ... | Tải ảnh nội dung |
| [media-seo.md](media-seo.md) | live | spec con, không sở hữu file | SEO cho media của card |
| [news.md](news.md) | live | `src/site/content/news.json`, `src/site/home-news.mjs`, `scripts/site/home-news.mjs` | News |
| [page-home.md](page-home.md) | live | `src/site/index.html`, `src/site/content/client-logos.json`, `src/site/content/home-projects.json`, ... | Trang chủ |
| [phone-header-scroll.md](phone-header-scroll.md) | live | spec con, không sở hữu file | Header trên màn hình cảm ứng |
| [primary-video-player.md](primary-video-player.md) | live | spec con, không sở hữu file | Player video primary, khung media ngang và chữ nút gợi ý |
| [privacy-page.md](privacy-page.md) | live | `src/site/privacy/**` | Trang Chính sách bảo mật |
| [progressive-loading.md](progressive-loading.md) | live | `src/site/sw.js`, `src/site/media-lib/colors.mjs` | Ảnh JPEG XL progressive và thứ tự tải |
| [projects.md](projects.md) | live | `scripts/site/block-pages.mjs`, `scripts/site/project-list.mjs`, `src/site/content/projects.json`, ... | Công trình nhà ở và kinh doanh |
| [scroll-feel.md](scroll-feel.md) | live | spec con, không sở hữu file | Cảm giác cuộn chung theo trang chủ |
| [search-bar.md](search-bar.md) | planned | spec con, không sở hữu file | Thanh tìm kiếm, một khối ở ba chỗ |
| [seo.md](seo.md) | planned | spec con, không sở hữu file | SEO cho người, Google và AI |
| [site-shell.md](site-shell.md) | live | `src/site/motion.js`, `src/site/style.css`, `src/site/assets/brand/**`, ... | Shell website |
| [video-delivery.md](video-delivery.md) | live | `scripts/site/build-video-ladder.mjs`, `src/site/media-lib/video-source.mjs` | Video thích ứng mạng (adaptive bitrate) |
