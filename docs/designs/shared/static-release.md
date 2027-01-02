---
title: Phát hành tĩnh
status: live
source:
  - scripts/site/prepare-static-assets.mjs
  - scripts/site/lib.mjs
  - scripts/site/vendor-assets.mjs
  - scripts/site/non-public-source-assets.mjs
  - scripts/site/sync-brand-lockup.mjs
  - scripts/tooling/serve-static-parity.mjs
  - src/site/_headers
  - src/site/robots.txt
  - src/site/404.html
  - wrangler.static.toml
  - .github/workflows/deploy-demo.yml
  - .github/workflows/release.yml
  - .github/workflows/owner-gate.yml
  - scripts/ci/owner-gate.mjs
  - .github/workflows/automerge.yml
  - .github/workflows/deploy-admin.yml
  - scripts/ci/merge-gate.mjs
  - scripts/ci/deploy-paths.mjs
  - scripts/ci/staging-commit.sh
tests:
  - tests/site/static-locales.test.mjs
  - tests/site/vendor-assets.test.mjs
  - tests/site/advertising-products-detail-routes.test.mjs
  - tests/site/advertising-products-static.test.mjs
  - tests/site/advertising-pages.test.mjs
  - tests/site/cross-browser.smoke.spec.cjs
  - tests/site/client-logo-assets-contract.cjs
  - tests/site/orphan-selectors.test.mjs
  - tests/site/not-found-routes.e2e.mjs
  - tests/tooling/owner-gate.test.mjs
  - tests/tooling/automerge.test.mjs
  - tests/tooling/merge-gate.test.mjs
  - tests/tooling/deploy-paths.test.mjs
  - tests/tooling/pc-ci-workflows.test.mjs
  - tests/tooling/release-workflow.test.mjs
updated: 2027-01-02
---

# Phát hành tĩnh

## Mục đích

Biến `src/site/` thành `.site-output/` tĩnh VI/EN, phục vụ local preview cổng 8787 và đẩy cùng output lên demo
Cloudflare khi CI xanh trên `main`. Không cần D1, Access hay CMS secret; `/api/*` theo [tìm kiếm](../site/advertising-search.md). Hành vi từng trang thuộc spec của capability đó;
spec này giữ build, preview, cache header, CI và deploy demo. CMS Worker nằm ngoài.

## Hành vi

### R1. Build `.site-output/` từ `src/site/`

`pnpm prepare:site` (`scripts/site/prepare-static-assets.mjs`, cũng chạy đầu `pnpm dev` và `pnpm deploy:demo`) dừng
nếu source hoặc output ra ngoài project. Thứ tự: đồng bộ brand lockup, preflight (R2; dải công trình, [trang chủ R8](../site/page-home.md#r8-dải-công-trình)), xóa `.site-output/`, chép
`src/site/` rồi chèn card rail vào `index.html`, vendor (R4), xóa asset không public (R3), artifact (R2),
trang tương thích (R7), minify JS app (esbuild: `motion.js`, `detail.js`, `advertising-products/*.mjs`; giữ dòng đầu `//# allFunctionsCalledOnLoad`;
-53 KB brotli, 8 card đầu nhanh hơn khoảng 0,3 s), `modulepreload` runtime, artifact và mọi module runtime import tĩnh vào trang Advertising (đọc từ câu `import`, không viết tay; gộp ba đợt mạng, 8 card đầu nhanh hơn khoảng 0,2 s; script cuối `<head>` chèn các thẻ này khi hai CSS đã tải xong, vì thẻ viết sẵn trong HTML tranh băng thông với CSS chặn vẽ: FCP điện thoại 1,6 Mbps từ 1,6 s còn 1,0 s), xử lý HTML (R5, R6), route locale (R5). Menu và navbar không nằm trong source: `readPageSource` (`sync-site-menu.mjs`) dựng chúng từ `content/menu.json` khi build vào đầu ra ([Shell R4](../site/site-shell.md#r4-full-menu)). Khung chung (header, menu, footer...) cũng không nằm trong trang nguồn: `renderShell` chèn từ `src/site/partials/` ([Shell R1](../site/site-shell.md#r1-markup-chung-và-thứ-tự-lớp)); thư mục `partials/` không lên đầu ra (R3). Bước đầu `sync-brand-lockup.mjs` ghi vào source:
chép hình học `assets/brand/truong-thinh-lockup.svg` vào hai lockup inline của `partials/header.html` và `partials/menu.html`; SVG gốc sai số `path` của mark, còn `text` hoặc thiếu nhóm chữ
title, subtitle `vi`, subtitle `en` thì build dừng.

```gherkin
Given src/site/ và node_modules đã cài
When chạy pnpm prepare:site
Then .site-output/ được tạo lại từ đầu chỉ từ src/site/ và vendor khai báo
```

### R2. Preflight masonry và catalog artifact

Trước khi xóa output cũ, build tạo artifact (`buildAdvertisingArtifact()`); bố cục masonry không tính lúc build, máy người xem tự xếp, trừ lưới đầu điện thoại nằm sẵn trong từng trang lưới ([masonry xếp trực tiếp R3](../site/masonry-live-layout.md#r3-worker-và-luồng-chính)). Artifact chỉ nằm ở output:
`advertising-products/catalog-artifact.mjs`, export `ADVERTISING_CATALOG_ARTIFACT`; mô tả và `related` của card tách sang `catalog-detail.mjs` và `source`, `sha256`, `provenance` của media bỏ khỏi output (bớt 46 KB brotli trên đường tới 8 card đầu). Build thay
`<!-- advertising-cluster-filters -->` trong `advertising-products/index.html` bằng rail sáu cụm từ `taxonomy.mjs`. Từ HTML đó
build sinh trang cụm, sản phẩm (`ADVERTISING_PAGES`, [taxonomy R4](../site/advertising-taxonomy.md#r4-url-và-trang-index)) vào
`advertising-products/<slug VI>/` và `en/advertising-products/<slug EN>/`: title, meta, canonical, hreflang vi, en,
x-default (path gốc, chưa có origin), mục rail đang chọn, link ngôn ngữ trỏ path trang ở từng locale, `<noscript>` có đoạn giới thiệu và link mọi trang;
mỗi thư mục cụm có `404.html` dạng trang R7 trỏ trang cụm, cho URL sản phẩm đã mất trang.

```gherkin
Given dữ liệu Advertising có card không hợp lệ
When chạy pnpm prepare:site
Then build dừng trước khi xóa output cũ
And .site-output/ của lần build trước vẫn còn nguyên
```

### R3. Loại asset không public

`scripts/site/non-public-source-assets.mjs` liệt kê các path trong `src/site/`
chỉ dùng cho build, test hoặc làm nguồn: module catalog, dữ liệu `content/*.json`, `partials/`, `search/`, script inline nguồn, SVG lockup gốc, ảnh cover và
process cũ. Build xóa chúng khỏi output (WebP không còn tham chiếu thì xóa khỏi repo), trừ một file sinh ra từ SVG lockup gốc (`access-login-logo.mjs`): `assets/brand/truong-thinh-mark-color.svg`, chỉ mark, tĩnh (owner 2026-11-28, ngoại lệ ngoài favicon), bốn màu CMYK, trắng đơn sắc khi OS tối, không biến CSS, để trang đăng nhập Cloudflare Access tải làm ảnh; file brand public duy nhất, không sửa tay.

```gherkin
Given src/site/advertising-products/catalog.mjs nằm trong danh sách non-public
When build xong
Then .site-output/advertising-products/catalog.mjs không tồn tại
And .site-output/advertising-products/catalog-artifact.mjs tồn tại
```

### R4. Font và thư viện tự host

Build chép từ `node_modules` vào `/assets/vendor/`, tên file mang đúng version đang cài: build sửa số trong HTML, CSS, JS của output theo `package.json` của gói, nên nâng gói là trình duyệt tải file mới (danh sách ở `vendorAssets` của `scripts/site/vendor-assets.mjs`): lazysizes, GSAP, SplitText, Locomotive Scroll, Barba, Swiper (ESM, `swiper.css` ghép ba file, bỏ `:root`, `:host`, `@keyframes`
preloader vì chèn lúc cuộn làm style recalc toàn document), hls.js (bản light, trang Advertising nạp cùng lúc tải
artifact khi trình duyệt có Media Source, [video-delivery R3](../site/video-delivery.md#r3-runtime-chọn-nguồn)) và Plus Jakarta Sans (latin, latin-ext, vietnamese,
normal và italic, kèm LICENSE). `@font-face` đầu `style.css` dùng `font-display: swap`;
vietnamese khai báo sau latin-ext để chữ Việt (vùng `unicode-range` chồng nhau) không kéo thêm file latin-ext (22 KB
brotli); `partials/head.html` preload hai file normal latin, vietnamese. HTML không trỏ Google Fonts, jsDelivr.

```gherkin
Given build từ src/site/
When mở bất kỳ route VI/EN nào với cache trống
Then không có request tới fonts.googleapis.com, fonts.gstatic.com hoặc cdn.jsdelivr.net
And chữ hiển thị bằng Plus Jakarta Sans tự host, đủ dấu tiếng Việt
```

### R5. Văn bản song ngữ và route locale

Mọi HTML output: phần tử có `data-en` mà chưa có `data-vi` được thêm `data-vi`
từ chữ của chính nó; đếm lệch thì build dừng và nêu file. Rồi build ghi mọi
route trong `ROUTES` (trang chính, trang tương thích, cụm, sản phẩm, card, công trình, News; VI và EN) bằng
`localeHtml(html, locale)`: đặt `lang`, `data-route-locale`; bản EN thay chữ
`data-en` và `alt`, `aria-label`, `content`, `href` từ `data-en-*` (runtime đổi ngôn ngữ cũng vậy), giữ bản Việt ở
`data-vi-*`; link nội bộ đổi sang path của locale, trừ `[data-language-option]`.
Preview (R8) dùng cùng hàm nên host tĩnh không cần rewrite.
Đường dẫn (owner 2026-11-22): tiếng Việt ở gốc (`/`, `/about/`, `/advertising-products/...`), tiếng Anh dưới `/en/`; một hàm `localePrefix` (`scripts/site/lib-pure.mjs`) dựng mọi URL. URL `/vi/...` cũ trả 301 về path không tiền tố: `_redirects` ghi trang đã dời đi thẳng tới đích cuối (một bước), sau đó `/vi` và `/vi/*` về gốc (`/vi/about/?topic=process` sang `/about/?topic=process`); preview (R8) trả cùng 301. Canonical, hreflang và sitemap không còn `/vi/`.

```gherkin
Given output đã build
When so .site-output/en/about/index.html với localeHtml(.site-output/about/index.html, "en")
Then hai chuỗi bằng nhau
And thẻ html có lang="en" và data-route-locale="en"
```

### R6. Ảnh nội dung bọc `<picture>`

`<img>` có `src` hoặc `data-src` là WebP dưới `/assets/content/` được bọc
`<picture>` với source JXL khi có `.jxl` cùng tên; `<img>` giữ WebP. Có `width` thì cả hai mang
`srcset` (hoặc `data-srcset`) gồm các cỡ nhỏ hơn `width` cộng bản gốc, và `sizes`. Ảnh đã có `srcset`,
có attribute `data-masonry-*` hoặc thiếu JXL giữ nguyên. Pipeline: [tải ảnh R1](../site/media-delivery.md#r1-biến-thể-ảnh-nội-dung).

```gherkin
Given <img src="/assets/content/a.webp" width="1600"> có a.jxl, a-240.*, a-480.*, a-960.* cạnh nó
When build
Then ảnh nằm trong <picture> có source JXL với srcset 240w, 480w, 960w, 1600w
And <img> giữ src a.webp với srcset WebP 240w, 480w, 960w, 1600w
And <img data-detail-background> giữ nguyên, không bọc
```

### R7. Sáu trang tương thích Advertising

Mỗi nhóm cũ trong `ADVERTISING_LEGACY_CATEGORIES` có `advertising-products/<slug>/index.html`
cùng bản VI, EN: tiêu đề, mô tả, `<main data-masonry-compatibility-route>`
với một link, canonical là trang cụm mới, không ảnh hay carousel. Script đầu trang gọi
`location.replace` tới trang cụm `/advertising-products/<slug VI>/` hoặc `/en/advertising-products/<slug EN>/`: bỏ `category`, `photo`,
`tag` cũ, giữ query khác; locale theo path, không khớp thì theo `lang`. Không JavaScript thì `<noscript>` refresh về
trang cụm đó. `/en/advertising-products/mobile-retail/` trùng slug EN của cụm nên là trang cụm, không phải trang tương thích.

```gherkin
Given URL /en/advertising-products/print-decals/?utm=a&photo=x&tag=y
When trang tương thích chạy script
Then trình duyệt thay URL bằng /en/advertising-products/printing-decals/?utm=a
And không thêm history entry
```

### R8. Preview local cổng 8787

`pnpm dev` chạy build rồi `serve-static-parity.mjs --port 8787` (host `127.0.0.1`, root `.site-output`). Path
trong `ROUTES` (gồm trang cụm, sản phẩm R2) dựng bằng `localeHtml` mỗi request, kèm `Content-Language`; `localeHtml` bản EN
đổi `alt`, `aria-label`, `content`, `href` sang giá trị `data-en-*`; path khác phục vụ file dưới root, còn path
kết thúc bằng `/` mà không có trong `ROUTES`, không phải file hoặc ra ngoài root trả 404 kèm trang 404 như demo (R11). Mọi response
có `Cache-Control: no-store`, hỗ trợ `Range`; không nén, không áp `_headers`, nên số đo tốc độ local không thay số đo
demo. CI chạy server này trên port trống riêng mỗi job.

```gherkin
Given pnpm dev đang chạy
When request http://127.0.0.1:8787/en/about/
Then status 200, Content-Language là en, Cache-Control là no-store
And request http://127.0.0.1:8787/ trả 200 trang chủ tiếng Việt, còn http://127.0.0.1:8787/khong-co-trang/ trả 404 kèm trang 404
```

### R9. Cache header

`src/site/_headers` vào output; Workers static assets đọc, không phục vụ file này. Mọi path (`/*`) thêm `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin` (chặn đoán MIME, lộ URL đầy đủ sang site khác) và header bảo mật tĩnh theo guide `security` của Modern Web Guidance (owner 2026-11-30): `Content-Security-Policy: frame-ancestors 'self'; object-src 'none'; base-uri 'self'` cùng `X-Frame-Options: SAMEORIGIN` (chặn nhúng iframe origin khác, cả trình duyệt chỉ đọc XFO; chặn plugin; `<base>` chỉ trỏ cùng origin), `Cross-Origin-Opener-Policy: same-origin-allow-popups` (trang origin khác mở site không giữ `window.opener`), `Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()` (site không dùng các quyền này). CMS editor phục vụ cùng file này (`scripts/cms/build-admin.mjs` chép cả `.site-output`) và dùng `<base href="/admin/">`, nên `base-uri` là `'self'`, không phải `'none'`. Chưa đặt CSP `script-src`: site dùng script inline, và CMS chưa tách header riêng; hoãn tới sau bước B1 của việc chuyển CMS sang React (card ops #16). Build còn sinh (SEO audit 2026-11-15): `_redirects` từ `legacyRedirects` (`scripts/site/redirects.mjs`: card đã gộp, slug lọc công trình đổi tên, trang năm News, link nhóm EN cũ sang slug chữ Anh) và `OLD_SITE_PATHS` (URL site Sapo cũ, [SEO R4](../site/seo.md#r4-thay-site-cũ-trên-truongthinhadsvn)) để Workers static assets trả 301 thật; trang HTML chuyển hướng `noindex` vẫn có cho máy preview, trừ URL site Sapo cũ; `sitemap.xml` là sitemap index gồm `sitemap-pages.xml` (mọi route tự canonical, không `noindex`, trừ trang card) và `sitemap-advertising.xml`; `src/site/robots.txt` trỏ `Sitemap:` về sitemap index. Mọi trang có `og:title`, `og:description`, `og:url`, `og:locale`, `twitter:card` lấy từ title, mô tả, canonical của chính trang (`socialMeta`).

| Path | `Cache-Control` | Lý do |
| --- | --- | --- |
| `/assets/vendor/*` | `public, max-age=31536000, immutable` | Tên có version |
| `/assets/content/*`, `/assets/brand/*` | `public, max-age=86400, stale-while-revalidate=604800` | Tên không có hash: ảnh thay cùng tên vẫn hiện bản cũ tới hết `max-age` và lượt mở kế tiếp, nên thay ảnh phải đổi tên file ([media-delivery](../site/media-delivery.md)) |
| `/sw.js` | `no-cache` | Bản mới có hiệu lực ngay |
| HTML, CSS, JS app, `*.mjs` | Mặc định Cloudflare (`max-age=0, must-revalidate`, ETag) | Đổi mỗi deploy, tên không có version |

```gherkin
Given demo đã deploy bản có _headers
When request /assets/vendor/gsap-3.15.1.min.js
Then Cache-Control là public, max-age=31536000, immutable
And / vẫn trả Cache-Control max-age=0, must-revalidate
```

### R10. Gate CI

Workflow `CI` (`.github/workflows/ci.yml`, mọi pull request và push vào `main`) chạy các bộ test theo phần website
song song rồi gom thành check `static-release`; cách chọn bộ, danh sách bộ và lệnh `pnpm qa:suite` thuộc
[bộ test CI](ci-test-suites.md).
Trên PR, `static-release` còn chờ `red-before`, `evidence` và `lint-types` ([bộ test CI R5](ci-test-suites.md#r5-check-tổng-giữ-tên-static-release)).
CI, Docs, Automerge và Deploy demo chạy trên runner `ubuntu-latest` của GitHub; repo public nên không tốn phút Actions và không phụ thuộc PC owner. Mỗi job runner trắng: CI tải Chromium bằng `playwright install` (system deps chỉ cài khi trình duyệt không mở được, [R11](ci-test-suites.md#r11-timeout)), cache pnpm qua `setup-node`. Mọi action ghim theo commit SHA (comment ghi tag), dependabot đề xuất cập nhật. Chỉ workflow `Owner gate` dùng `pull_request_target`: nó checkout `main`, không checkout code PR, ghi status `owner-gate` và không bao giờ gắn `hold` (owner 2026-12-13: `hold` chỉ do owner gắn, hoặc agent gắn khi owner yêu cầu cụ thể cho một PR), chạy lại khi PR đổi base, rời draft hoặc bị gỡ nhãn, để lượt đó kích Automerge cho PR đã xanh từ trước; Automerge bỏ qua `workflow_run` từ fork, Deploy demo và Release site chỉ chạy từ `main`, nên PR từ fork không chạm secret Cloudflare; Settings > Actions > General đặt "Require approval for all external contributors". Từ 2026-12-02 GitHub chặn `pull_request_target` mặc định ở repo public, trừ khi một Actions event policy cho phép ([workflow execution protections](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/actions-policies/workflow-execution-protections)): owner tạo policy ở Settings > Actions > Policies, Restrict events cho phép `pull_request_target` chỉ cho workflow `.github/workflows/owner-gate.yml`; agent không đổi setting repo. Chưa có policy thì `Owner gate` không chạy và Automerge không merge PR nào; xong khi PR đầu tiên sau khi gộp workflow có lượt `Owner gate` và status `owner-gate`. Sau mỗi lần tự merge vào `main`, Automerge dispatch `card-close.yml` với số PR để đóng card trong dòng `Card:` ([card](../../../AGENTS.md#card-label-board)). `pnpm qa:release-regressions` chạy tay ([danh sách](../../../tests/README.md#gate-regression-trước-release)). Workflow `Automerge` (`.github/workflows/automerge.yml`) tự merge PR khi `static-release`, `qa-docs` xanh và có một lượt `pull_request_target` của `.github/workflows/owner-gate.yml` cho đúng PR, base và head hiện tại (`run-name` đúng chuỗi `Owner gate #<số> <base> <head sha>`) kết thúc `success`, không cần agent; lượt chạy trước khi PR đổi base mang base cũ nên không tính, lượt có `run-name` dạng khác cũng không; lượt nào `success` cũng tính, không chỉ lượt mới nhất (sửa mô tả PR tạo lượt skipped cùng `run-name`); không tin check hay status tên `owner-gate`, vì workflow khác có `statuses: write` cũng ghi được context đó. Automerge nhận cả lượt `Owner gate` xong, tìm PR qua `run-name`: `head_sha` của lượt `pull_request_target` là head PR nhưng danh sách PR của lượt rỗng khi PR đã đóng hoặc từ fork; PR từ fork không bao giờ tự merge; PR draft hoặc nhãn `hold` không merge, và Automerge đọc lại PR ngay trước mỗi lần gọi merge (cả lần thử lại sau 405), dừng nếu PR đã có `hold`, thành draft, đóng, hoặc đổi head hay base. Không có lượt `Owner gate` hợp lệ thì Automerge ghi warning và không merge; cách gỡ: đóng rồi mở lại PR hoặc push commit mới để `Owner gate` chạy lại với base và head hiện tại; re-run một lượt `Owner gate` chỉ có ích với lượt tạo sau khi `run-name` có base và head, vì re-run dùng lại `GITHUB_SHA` của lượt gốc ([re-run](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/re-run-workflows-and-jobs)), tức commit `main` cũ với `run-name` cũ. Rollback thay đổi Automerge hay Owner gate: PR revert cũng cần một lượt `Owner gate` thành công; `Owner gate` hỏng thì owner merge tay PR revert (ruleset chỉ bắt buộc `static-release` và `qa-docs`). Gặp 405 "Required status check ... is expected" (check vừa re-run xanh, ruleset chưa ghi nhận) thì thử lại backoff 10s, 20s, 40s; merge xong tự xóa branch của PR (merge bằng `GITHUB_TOKEN` không kích hoạt xóa tự động của repo). Ruleset của repo bắt buộc `static-release` và `qa-docs` xanh trước khi merge vào `main` theo tên check (admin bypass được khi khẩn cấp; đổi tên hoặc thêm check bắt buộc thì sửa ruleset cùng lúc, nếu không PR chờ mãi check cũ); không bật auto-merge gốc của GitHub trên PR, vì Automerge vẫn merge khi thread đã dừng. PR nháp và push chạy bộ `fast`, PR sẵn sàng thêm các bộ ổn định, đủ bộ chạy mỗi đêm; PR draft có check tên `static-release-draft` ([bộ test CI R4](ci-test-suites.md#r4-chạy-song-song-và-độc-lập)). Merge bằng `GITHUB_TOKEN` không kích hoạt CI push nên workflow dispatch `ci.yml` trên `main` để job `deploy-demo` của `ci.yml` (chờ bộ `fast`; gọi `deploy-demo.yml` bằng `workflow_call`, không dùng `workflow_run` vì lượt CI dispatch bằng `GITHUB_TOKEN` không kích hoạt nó) chạy tiếp. `Owner gate` cũng gắn `type:task` cho PR chưa có label `type:*` (kể cả Dependabot), trước khi ghi status; lời gọi đó lỗi thì không có status (owner 2026-12-06: mọi PR đều có label).
Các câu trên tả đường hiện nay, khi biến repo `CI_RUNNER` rỗng. Biến có giá trị (design #1351) thì job của `ci.yml` do owner tạo chạy trên runner PC, `Automerge` và `Owner gate` bỏ qua, và tiến trình Windows `merge-gate` (`scripts/ci/merge-gate.mjs`) gate rồi merge: cùng hàm `gate()` của `scripts/ci/owner-gate.mjs`, tin `gated.json` của nó thay cho lượt `Owner gate`, merge PR đã gate ở lượt trước khi `static-release` và `qa-docs` xanh, đọc lại PR ngay trước khi merge, và ngừng merge khi chuỗi `main` có commit lạ ([CI trên PC](../../../scripts/tooling/pc-ci/README.md#merge-gate)).
Từ #1668, `Automerge`, `merge-gate` và lượt kiểm chuỗi `main` chỉ tin `static-release` từ lượt chạy của `.github/workflows/ci.yml` và `qa-docs` từ `.github/workflows/docs.yml` (theo `path` của workflow run, `REQUIRED_WORKFLOW` trong `scripts/ci/main-chain.mjs`); job cùng tên ở workflow khác không tính. Cả hai tắt auto-merge gốc của GitHub trên PR đang bật (kể cả PR có `hold`), vì auto-merge gốc bỏ qua `hold`. Chỉ lượt `pull_request` được tính (lượt `workflow_dispatch` chạy code của nhánh), và `Automerge` chỉ xét lượt `pull_request` mới nhất của mỗi workflow trên head. Lượt `pull_request` chạy `ci.yml`, `docs.yml` của chính PR, nên luật theo `path` không che PR sửa hai file đó; `Owner gate` không chặn PR như vậy (không gắn `hold`), lớp che là review và lượt kiểm chuỗi `main`. Không tắt được auto-merge gốc thì `Automerge` bỏ qua PR đó và run đỏ. Sau lần merge vào `main` của chính nó, `merge-gate` chạy `scripts/ci/close-card.mjs` cho PR đó (tick dòng `Done:`, đóng card).
```gherkin
Given pull request đổi src/site/
When workflow CI chạy
Then check static-release fail nếu một bộ test được chọn fail
And không bước nào gọi Wrangler hoặc deploy
```

```gherkin
Given PR đổi src/worker/
When Owner gate chạy
Then PR có status owner-gate và không mang nhãn hold; chỉ owner gắn hold
```

### R11. Phát hành demo Cloudflare

`wrangler.static.toml` có hai Worker cùng asset, script chỉ cho `/api/*`, `[assets] directory = ".site-output"`,
`not_found_handling = "404-page"`, `main` và binding theo [spec tìm kiếm](../site/advertising-search.md#giao-diện-và-dữ-liệu). Path không có file trả 404 kèm `404.html` gần nhất:
`/en/*` dùng `en/404.html`, path khác dùng `404.html` bản VI; build dựng hai file từ `src/site/404.html` qua `localeHtml`.
Hai bản (owner 2026-11-22): "demo" là bản thử `truong-thinh-staging` ở <https://staging.truongthinhads.vn/> (cấu hình gốc); bản thật `truong-thinh-site` (`[env.production]`, owner đổi từ `truong-thinh-demo` 2026-11-29; apex được chuyển một lần trên dashboard, bộ đếm rate limit giữ nguyên nhờ `namespace_id`) ở <https://truongthinhads.vn/>. Cả hai `workers_dev = false`, `preview_urls = false`; binding `ai`, `ratelimits` khai lại trong env (env không kế thừa), rate limit tách namespace (staging 7303/7304, thật 7301/7302).
`pnpm build:demo` build rồi dựng chỉ mục tìm kiếm (`pnpm search:index`, [R1](../site/advertising-search.md#r1-chỉ-mục-vector-lúc-deploy)); `pnpm deploy:demo` chạy nó rồi `pnpm demo:wrangler deploy --config wrangler.static.toml --env=""` lên staging; `pnpm release:site` làm y vậy với `--env production`, và dừng ngay khi không có bản chụp CMS (`TT_CONTENT_DIR`), để nội dung trong repo không đè nội dung CMS trên site chính; khi CMS tắt thì phát hành bằng workflow `Release site`. Build ghi `build-info.json` ở gốc site: `{ commit, snapshotId, snapshotAt }` từ `TT_BUILD_COMMIT`, `TT_SNAPSHOT_ID`, `TT_SNAPSHOT_AT` (thiếu thì `null`), thêm `contract` ([đường dựng CMS](../cms/cms-data.md#r6-đường-dựng-trong-ci)) và `version` ([số phiên bản](versioning.md)). `demo:wrangler` gọi `wrangler@4.124.0` qua `pnpm dlx`, không vào lockfile. Workflow `Deploy demo` (`.github/workflows/deploy-demo.yml`, input `target`)
chạy khi bộ `fast` của CI xanh trên `main` ([R5 bộ test CI](ci-test-suites.md#r5-check-tổng-giữ-tên-static-release)) và ở lần dựng nội dung CMS (input `content`, [đường dựng CMS](../cms/cms-data.md#r6-đường-dựng-trong-ci)); workflow `Release site` (`.github/workflows/release.yml`, chạy tay `workflow_dispatch`, chỉ từ `main`) gọi nó với `target: production`. Job (`timeout-minutes: 15`) chạy `pnpm qa:content`, `pnpm prepare:site`, `pnpm search:index`, `pnpm qa:static` rồi `pnpm demo:wrangler deploy` với cờ `--env` của target (các bước của `pnpm build:demo`, tách ra để token Cloudflare chỉ vào bước `search:index`, cần Workers AI, và bước deploy; build và các bước kiểm chạy không có token, #1357 PR-0); đích staging còn đọc bản chụp CMS khi biến `CMS_SNAPSHOT_URL` có giá trị và ghi `staging-diff.json` ([HUD staging R4](../cms/cms-staging-hud.md#r4-dữ-liệu-ghi-lúc-dựng-staging)); đích `production` dựng từ repo đúng commit được gọi, hoặc từ commit và bản chụp mà lần phát hành từ CMS nêu ([đường dựng CMS](../cms/cms-data.md#r6-đường-dựng-trong-ci)), và dừng trước lệnh deploy nếu `.site-output/` có file hoặc thẻ nạp của HUD staging ([HUD staging R5](../cms/cms-staging-hud.md#r5-hud-chỉ-có-ở-staging)). Cả hai đích ghi dấu deployment. Hàng đợi `concurrency` tách theo target. Secret `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` không nằm trong repo hay chat; log Actions ghi commit và Worker version ID. Merge vào `main` là đồng ý deploy staging; bản thật phát hành bằng nút trong CMS. Chỉ khi CMS tắt (`CMS_SNAPSHOT_URL` trống) mới phát hành từ repo: owner nói "ok phát hành" thì agent dispatch `Release site`, hoặc owner bấm Run workflow. Agent không deploy tay, chỉ `--dry-run`; owner deploy tay staging được bằng `wrangler login` qua task VS Code `Demo: Deploy Cloudflare (main)` (chỉ chạy trên `main` sạch). Rollback: `pnpm demo:wrangler rollback --config wrangler.static.toml [--env production]` hoặc dashboard.
Hai chế độ theo biến repo `CI_RUNNER` ([CI trên PC](../../../scripts/tooling/pc-ci/README.md#deploy)): rỗng thì `ci.yml` gọi `Deploy demo` như trên; có giá trị thì `Deploy demo` tự chạy trên runner PC khi `push` lên `main` chạm danh sách `on.push.paths` (không gồm `package.json`, lockfile, `patches/`), ở lượt mỗi tuần Chủ nhật 21:00 UTC và khi `workflow_dispatch`; biến `STAGING_DEPLOY=batched` đổi lượt `push` thành lượt mỗi 6 giờ chỉ deploy khi có file site đổi so với commit của staging. Lần dựng nội dung CMS luôn đi qua job `content-deploy` của `ci.yml` (runner PC khi owner chạy trên `main`, không thì runner GitHub). Lượt không có input lấy `target` là `staging`; hàng đợi `concurrency` đặt ở mức job. `Release site` chờ job `check-main`: lượt `static-release` mới nhất (bỏ lượt `skipped`) của commit phải `success`; phát hành từ CMS thì cần một lượt `success`. Phát hành xong, `Release site` gọi dựng lại staging.
Lượt `Release site` không có input đứng ở environment GitHub `production` cho tới khi owner duyệt trên GitHub, rồi `check-main` mới kiểm (#1858, owner chọn 2026-12-27: nhân viên phát hành từ CMS không chờ, chỉ lần phát hành ngoài CMS chờ). Environment này không giữ secret, chỉ có luật Required reviewers là owner (tắt "Prevent self-review", vì lượt chạy mang tài khoản của owner); luật nằm trong Settings của repo, ngoài code, và gói Free chỉ có nó khi repo public: thiếu luật hoặc repo private thì lượt chạy không dừng. Từ chối thì không deploy. Lượt đang chờ duyệt giữ hàng đợi `release-site`, chặn cả quay về bản cũ của site chính, nên không phát hành nữa thì bấm từ chối. Bước duyệt chặn lượt chạy nhầm, không chặn người giữ quyền GitHub của owner: họ duyệt được, và chạy được `rollback.yml`, lượt có input hoặc workflow đã sửa trên nhánh khác.
Tên miền đăng ký ở Sapo, nameserver trỏ về Cloudflare (`brad`, `linda.ns.cloudflare.com`, owner 2026-11-22); zone `truongthinhads.vn` gói Free cùng tài khoản. `[[routes]]` `custom_domain = true` gắn apex vào bản thật, trùng host của `PUBLIC_ORIGIN` (`scripts/site/lib.mjs`) mà canonical, hreflang, sitemap, `og:url` dùng, và `staging.` vào bản thử. Cấu hình zone nằm ở dashboard, ngoài repo: Redirect Rule `www to truongthinhads.vn` trả 301 `*://www.truongthinhads.vn/*` về `https://truongthinhads.vn/${2}` giữ query (bản ghi `www` là A `192.0.2.0` proxied), Always Use HTTPS bật; HSTS 12 tháng áp cả tên miền phụ, không preload (owner 2026-11-23); domain không nhận mail (MX null, SPF `-all`, DMARC reject); Cloudflare Access khóa `staging.truongthinhads.vn` bằng đăng nhập email owner, Response Header Transform Rule gắn `X-Robots-Tag: noindex` cho host đó. Trang chính sách quyền riêng tư cho app Pinterest đã gỡ (owner 2026-11-14: không còn dùng Pinterest API).

Sản phẩm test (owner 2026-12-24): bản staging có thêm 11 sản phẩm tên bắt đầu bằng "TEST" trong lưới Quảng cáo (nhóm Trưng bày) để owner thử card ảnh và video: hỗn hợp, chỉ ảnh, chỉ video ở khung ngang, dọc, vuông, một video đơn và 10 media, có tiếng và không tiếng. Dữ liệu và media ở `tests/site/fixtures/staging-cards/` (clip dựng bằng ffmpeg từ ảnh đã có trên site, bậc cao nhất 960 như detail của video thật; mỗi segment HLS một file, khác [video-delivery R1](../site/video-delivery.md#r1-thang-chất-lượng-cho-mỗi-video), vì Workers static assets bỏ qua `Range` và trả cả file, còn video thật nằm trên R2), ngoài `src/site/`. `media-manifest.mjs` chỉ ghép chúng khi `TT_TEST_CARDS=1`, biến này `deploy-demo.yml` chỉ đặt cho `staging`; build với `TARGET=production` mà có biến đó thì dừng. `pnpm release:site` chạy tay cũng dừng khi biến còn trong cửa sổ lệnh. Xem trên máy (PowerShell): `$env:TT_TEST_CARDS=1; pnpm dev`, xong thì `Remove-Item Env:TT_TEST_CARDS`.

```gherkin
Given một push vào main và bộ fast của CI xanh
When workflow Deploy demo chạy
Then .site-output/ của đúng commit đó lên Worker truong-thinh-staging, truongthinhads.vn không đổi; CI đỏ, PR hoặc fork không deploy
And qa:content hoặc qa:static đỏ thì không deploy; /build-info.json của staging ghi commit đó
And bấm phát hành trong CMS thì workflow Release site đưa đúng commit và bản chụp đã chọn lên truongthinhads.vn; chạy Release site tay không input khi CMS đang bật thì dừng ở bước inputs; staging chưa đăng nhập không xem được, có X-Robots-Tag noindex
And request www.truongthinhads.vn hoặc http:// trả 301 về https://truongthinhads.vn cùng path, query; không còn URL workers.dev public
```

### R12. Ranh giới với CMS

`wrangler.toml` là admin Worker `truong-thinh-admin` của CMS (`main = "src/worker/index.ts"`, chỉ chạy Worker cho
`/api/*`), do job `deploy-admin` của `ci.yml` deploy từ `main`; trong `package.json`, `token:*` đặt secret cho nó và
`cms:dev` chạy bản local `scripts/cms/wrangler.local.toml`. Build chỉ chép `src/site/`, không lấy `src/worker/`, `src/admin/`, `src/db/`.
Redirect `/` sang `/vi/` và redirect `projects-products` không chuyển sang static assets (owner 2026-11-22: giữ
trang gốc như hiện tại). Sau đó owner chọn tiếng Việt ở gốc (R5): `/` là trang chủ tiếng Việt. Sitemap là file tĩnh do
`prepare-static-assets.mjs` sinh. Worker CMS chỉ còn API admin; hai redirect đó đã bỏ cùng Worker cũ.
Khi biến repo `CI_RUNNER` có giá trị, `deploy-admin.yml` không còn do `ci.yml` gọi mà chạy mỗi đêm 20:00 UTC (03:00 giờ Việt Nam) và khi dispatch. PR đổi `src/worker/**`, `src/admin/**`, `src/db/**`, `src/cms/**`, `scripts/cms/**` hoặc `wrangler.toml` mà owner cần dùng ngay thì sau merge thread chạy `gh workflow run deploy-admin.yml` (merge vào `main` vốn là đồng ý deploy, R11); không gấp thì chờ lượt đêm ([CI trên PC](../../../scripts/tooling/pc-ci/README.md#deploy)).

```gherkin
Given build và QA site public
When chạy bất kỳ script nào trong package.json trừ deploy:demo, release:site, demo:wrangler, cms:dev, qa:admin, qa:suite và token:*
Then không lệnh nào khởi động Wrangler
And .site-output/ không chứa file từ src/worker/, src/admin/ hoặc src/db/
```

### R13. Công cụ asset chạy tay

`build-image-variants.mjs` sinh biến thể theo [tải ảnh R1](../site/media-delivery.md#r1-biến-thể-ảnh-nội-dung),
bỏ qua danh sách R3; `--check` liệt kê biến thể thiếu, exit 1. Logo SVG khách hàng trong
`assets/content/client-logos/` chỉ giữ hình học, làm sạch trên máy owner trước khi commit; script không nằm trong repo.

```gherkin
Given thêm một WebP nội dung mới mà chưa sinh biến thể
When CI chạy build-image-variants.mjs --check
Then job fail và liệt kê file biến thể còn thiếu
```

## Giao diện và dữ liệu

| Loại | Tên | Vai trò |
| --- | --- | --- |
| Command | `pnpm prepare:site`, `pnpm dev`, `pnpm build:demo`, `pnpm deploy:demo`, `pnpm release:site`, `pnpm demo:wrangler` | Build, preview, build kèm chỉ mục tìm kiếm, deploy staging, phát hành bản thật, rollback |
| Data | `nonPublicSourceAssets`, `catalog-artifact.mjs` | Path không public (R3) từ `non-public-source-assets.mjs`; artifact build sinh trong output, runtime Advertising import |
| Hàm public | `ROUTES`, `localeHtml(html, locale)`; `projectRoot`, `siteRoot`, `PUBLIC_ORIGIN`, `IMAGE_SRC`, `escapeHtml`, `readJson`, `walk`, `validateImage(image, root, where)` | Hai nhóm: `ROUTES` export từ `serve-static-parity.mjs` và `localeHtml` ở `lib-pure.mjs` (build, preview, test dùng chung); phần còn lại là helper chung của `scripts/site/` ở `lib.mjs`, chỉ import built-in Node (job Docs import được khi chưa cài `node_modules`), `sharp` nạp lúc gọi `validateImage`; script mới dùng lại, không chép lại |
| Input | `ADVERTISING_CATEGORIES`, `ADVERTISING_LEGACY_CATEGORIES`, `buildAdvertisingArtifact` | Từ `src/site/advertising-products/catalog.mjs`, spec masonry sở hữu |
| DOM hook | `[data-masonry-compatibility-route]` | `main` của trang tương thích |
| Attribute | `data-en`, `data-vi`, `data-en-*`, `data-vi-*`, `data-route-locale` | Build và runtime đổi ngôn ngữ |

## UI

Không có UI riêng; giao diện trang thuộc spec capability và [Design System](../../../design-system/README.md).

## Kiểm tra

| R | Test hoặc command |
| --- | --- |
| R1 | `pnpm prepare:site`; loại template và đồng bộ lockup chưa có test riêng |
| R2 | `tests/site/advertising-products-static.test.mjs` |
| R3 | Chưa có test (màu logo Access là hình thức, không vào hard gate, card #1672) |
| R4 | `tests/site/vendor-assets.test.mjs` (tên file theo version đang cài); `pnpm qa:static` (không host ngoài, thứ tự vendor); preload, subset font chưa có test |
| R5 | `tests/site/static-locales.test.mjs` |
| R6 | chưa có test |
| R7 | `tests/site/advertising-products-detail-routes.test.mjs` |
| R8 | `node scripts/tooling/serve-static-parity.mjs --self-test` |
| R9 | `tests/site/static-locales.test.mjs` (header bảo mật trong `_headers` build); `Cache-Control` và header thật trên demo kiểm tay `curl -I` sau deploy |
| R10 | [bộ test CI](ci-test-suites.md#kiểm-tra); `tests/tooling/ci-suites.test.mjs` |
| R11 | workflow `Deploy demo`, `Release site`; `pnpm deploy:demo --dry-run`; `tests/tooling/wrangler-config.test.mjs` (cờ `--env`, khi nào lấy bản chụp), `tests/tooling/release-workflow.test.mjs`; host và workers.dev: trang 404: `tests/site/static-locales.test.mjs`, `tests/site/not-found-routes.e2e.mjs` |
| R12 | `pnpm qa:worker` |
| R13 | `build-image-variants.mjs --check` trong CI; `pnpm qa:client-assets` |

## Gate còn mở

Owner chốt: một phone Android thật nối adb là máy đo chuẩn, không có gate Galaxy A54; Safari iPhone thật là việc theo dõi sau
phát hành, không chặn, WebKit desktop là sàn; Feral Flow chỉ là tham khảo. Mục iPhone trong spec khác thuộc nhóm này.

- LCP residential mobile đóng (owner 2026-11-15: motion giữ đúng contract, không cắt để đạt LCP): demo 2026-11-14 VI median
  3,01 s, p90 3,22 s; EN 5,14 s là ngoại lệ đã chấp nhận, do chữ title phone phóng sau lần vẽ đầu và hiện cuối reveal.
- Đóng 2026-11-22: `/`, `/residential/`, `/commercial/`, `/advertising-products/`, `/about/` là trang tiếng Việt đã qua locale (R5); preview
  và site trả 200 cho `/`. Owner 2026-11-22: giữ như hiện tại, không
  redirect về `/vi/`.
