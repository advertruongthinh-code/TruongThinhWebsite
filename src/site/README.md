# src/site Blueprint

## System Overview

Nguồn của site public tĩnh truongthinhads.vn. `scripts/site/prepare-static-assets.mjs` build `src/site/` thành `.site-output/`, rồi Cloudflare Workers static assets phục vụ (`wrangler.static.toml`; đặc tả phát hành ở [static-release](../../docs/designs/shared/static-release.md)). Không sửa `.site-output/`.

- Thư mục trang (`about/`, `commercial/`, `residential/`, `privacy/`, `advertising-products/index.html`, cùng `index.html`, `404.html`) chỉ chứa HTML; `partials/` là mảnh HTML ghép vào trang lúc build (cùng `galleries.json`, dữ liệu gallery Residential, Commercial thay marker `<!-- gallery:NAME -->`, và `portal-cards.json`, dữ liệu card cam kết thay marker `<!-- portal-cards:NAME -->`; `editorial-digits.html` là sprite chữ số dải quy trình, mốc `<!-- shell:editorial-digits -->`; `privacy.json`, block chữ trang privacy thay marker `<!-- blocks:privacy -->`); `content/` là dữ liệu JSON; `assets/` là ảnh, font, vendor.
- Nội dung sửa trong CMS (từ 2026-12-27, #1915): staging và các lần phát hành sau lấy bài, công trình, card, slide, logo khách, menu, liên hệ và chữ, ảnh trong slot của trang chuẩn từ D1. Sửa các JSON đó trong `content/` hay chữ trong slot HTML ở repo thì web không đổi; repo chỉ còn là seed và dữ liệu thử ([CMS](../../docs/designs/cms/cms.md)).
- Trang public không import code CMS (`src/worker`, `src/admin`, `src/db`); `pnpm qa:docs` chặn việc này. Không dùng D1, Access hay secret.
- Vào site: `partials/scripts.html` nạp `detail.js` rồi `motion.js` (defer); `head-inline.js` được nhúng inline vào `<head>` mỗi trang lúc build; nó định nghĩa `preloadHero(slides)`, trang hero gọi một dòng trước CSS để preload slide đầu. `motion.js` điều khiển chuyển trang mềm (Barba) và gọi `window.TruongThinhDetail.mount` của `detail.js` cho từng trang; `detail.js` nạp runtime masonry cho trang Advertising và Công trình.
- Hợp đồng từng trang và khối nằm trong [SITEMAP](../../docs/designs/site/SITEMAP.md) (spec sống).

## Local Interface & Invariants

Chỉ các file `.js` và `.mjs` trực tiếp trong thư mục này; spec sở hữu theo glob `source:`.

| File | Vai trò | Spec |
| --- | --- | --- |
| `motion.js` | Runtime của shell trong một IIFE: header, menu, cuộn mượt (Locomotive), chuyển trang Barba có route veil, đổi ngôn ngữ, mount và unmount từng trang | [site-shell](../../docs/designs/site/site-shell.md) |
| `detail.js` | Lớp mount theo trang: runtime masonry, carousel, hiệu ứng GSAP và SplitText, hành trình About, nạp động `/advertising-products/search.mjs` | [detail-pages](../../docs/designs/site/detail-pages.md) |
| `head-inline.js` | Script `<head>` nhúng inline: `window.TruongThinhEnv`, chọn veil (`route-enter`) hay hiện chữ ngay (`data-content-first`) khi mở trực tiếp, cổng media (shimmer, lỗi, thử lại), nâng cấp ảnh gốc theo ngưỡng, chuyển ảnh lazy ngoài masonry sang eager sau `load`, sửa tap trên màn cảm ứng | [site-shell](../../docs/designs/site/site-shell.md), [media-delivery](../../docs/designs/site/media-delivery.md) |
| `hero-order-inline.js` | Xáo thứ tự slide hero mỗi lần tải; build nhúng vào mốc `<!-- hero-order -->` | [page-home](../../docs/designs/site/page-home.md) |
| `home-news.mjs` | Khối News trang chủ: `nextFreeIndex`, `mountHomeNews(section, signal)`; `motion.js` import động khi có `.home-news` | [news](../../docs/designs/site/news.md) |
| `version.mjs` | `SITE_RELEASES`: số phiên bản và "Có gì mới" của site; chỉ dùng lúc build, không phát hành | [versioning](../../docs/designs/shared/versioning.md) |
| `sw.js` | Service Worker dọn dẹp: `install` gọi `skipWaiting`, `activate` tự `unregister`; site không đăng ký SW | [progressive-loading](../../docs/designs/site/progressive-loading.md) |

Cùng thư mục còn `_headers` (header bảo mật và cache, thuộc [static-release](../../docs/designs/shared/static-release.md)), `style.css`, `detail.css`, `robots.txt`.

Invariants:

- Global do các file này đặt: `window.TruongThinhEnv` (`head-inline.js`: truy vấn môi trường, `loadedUrl` là URL document đã tải, `locale()`, hàm chờ `tick`), `window.TruongThinhMotion` (`motion.js`), `window.TruongThinhDetail` (`detail.js`); masonry đọc `TruongThinhEnv`, `motion.js` gọi `TruongThinhDetail` và `TruongThinhMasonry`.
- Fail-open: mount lỗi thì `motion.js` gọi `hardNavigate` (tải đầy đủ trang) và đặt `html.motion-fallback`; GSAP, SplitText lỗi chỉ cảnh báo, chữ vẫn hiện; thiếu Swiper thì carousel cuộn native (`data-masonry-carousel-state="native"`).
- `detail.js` gọi `unmount` trước mỗi `mount`; mọi listener, observer, frame của một trang gỡ qua `AbortController` khi unmount.
- `head-inline.js` không nâng cấp ảnh trên điện thoại và nâng từng ảnh một khi trang rảnh; chỉ masonry và detail view giữ lazy, ảnh khác chuyển eager từng 3 ảnh, gần viewport trước, khi trang đã `load` và ảnh trong viewport tải xong; `sw.js` được `_headers` đặt `no-cache`.
- Giảm chuyển động (`TruongThinhEnv.reducedMotion`) tắt hiệu ứng ở mọi module.

Side effects chính của nhóm file này: `localStorage` khóa `tt-lang` (ngôn ngữ, `motion.js`); `sessionStorage` khóa `tt-locale-scroll:<đường dẫn>`, `tt-left-scroll:<đường dẫn>` (`motion.js`) và `tt-search-hash` (`head-inline.js`); `history.scrollRestoration = "manual"` và `replaceState`; tải script vendor (`gsap`, `SplitText`, `lazysizes`, Swiper, `hls.light`) từ `/assets/vendor/`; `fetch /assets/content/jxl-thresholds.json` (`head-inline.js`).

## Subdirectories & System Boundaries

- advertising-products: [./advertising-products/README.md](./advertising-products/README.md) - danh mục Advertising ở phía build: taxonomy, tag, pool card, validator, artifact cho trình duyệt.
- masonry: [./masonry/README.md](./masonry/README.md) - bộ máy lưới masonry, trang chi tiết, skeleton Flow, viewer, kính glass.
- media-lib: [./media-lib/README.md](./media-lib/README.md) - chọn định dạng ảnh, hàng đợi tải, nguồn video HLS, bảng màu giữ chỗ.
- search: [./search/README.md](./search/README.md) - giao diện tìm kiếm trên trang Advertising (thanh, dock, ảnh, phiên).
- src/search: [../search/README.md](../search/README.md) - lõi tìm kiếm theo nghĩa dùng chung với Worker và build (từ khóa, xếp hạng, index).

## Global Invariants

- Thư mục trang chỉ chứa HTML (ngoại lệ `advertising-products/`, thư mục mã có thêm `index.html`); logic nằm ở các file trong `src/site/` hoặc script build `scripts/site/`.
- Trình duyệt chỉ nạp dữ liệu Advertising từ artifact sinh khi build (`/advertising-products/catalog-artifact.mjs`), không nạp `advertising-products/*.mjs` nguồn; `scripts/site/non-public-source-assets.mjs` liệt kê file nguồn không phát hành.
- Ảnh nội dung chỉ hiện khi tải xong (không hiện từng phần theo ngưỡng); R2 chỉ chứa ảnh, video công khai.
- Đổi file thuộc `source:` của một spec thì sửa spec cùng PR, hoặc ghi `Spec: không đổi - <lý do>`.

## Global Side Effects

- Build ghi `.site-output/` (kể cả bản gộp `/advertising-products/search.mjs` từ `src/site/search/index.mjs`, index tìm kiếm do `scripts/search/build-index.mjs` tạo).
- Runtime gọi `POST /api/search` tới Worker `src/search/worker.mjs`; ngoài ra chỉ tải tài nguyên tĩnh và media từ R2.

## System Verification

- Run: `pnpm qa:docs`
- Run: CI trên GitHub chạy suite theo thay đổi của PR (`pnpm qa:suite --changed` là lệnh tương ứng); toàn bộ suite xem `tests/ci-suites.json`.
- Run: `pnpm qa:suite fast` (gồm `node --test tests/site/*.test.mjs` và `tests/search/*.test.mjs`)
- Suite theo vùng: `shell`, `route`, `home`, `pages`, `detail-pages`, `block-pages`, `entry`, `media`, `adv-grid`, `adv-load`, `search`.
