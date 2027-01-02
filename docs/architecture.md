---
title: Kiến trúc runtime Trường Thịnh
type: architecture
status: living
updated: 2027-01-02
source:
  - pnpm-workspace.yaml
  - playwright.config.cjs
  - wrangler.static.toml
related_specs:
  - designs/site/detail-pages.md
  - designs/site/page-home.md
  - designs/cms/cms.md
---

# Kiến trúc runtime Trường Thịnh

Website hiện đi theo static-first. `src/site/` là source public canonical;
`scripts/site/prepare-static-assets.mjs` tạo `.site-output/`; Node static server
phục vụ local preview. Site public chạy ở `https://truongthinhads.vn`, vẫn là output tĩnh. CMS (admin Worker,
D1, R2, Access) đang chạy riêng và còn phát triển; trang public không cần nó để phục vụ.

Ranh giới repository theo runtime responsibility: production source ở `src/`; test nhóm theo subsystem trong `tests/`;
utility deploy và tham chiếu tách khỏi `scripts/tooling/` (trust boundary ổn định); file discovery/config quy ước ở root;
`.site-output` giữ public URL shape.

## Các lớp runtime

```mermaid
flowchart LR
  S["src/site\nHTML CSS JS media"] --> P["prepare:site"]
  P --> O[".site-output\ngenerated"]
  O --> V["serve-static-parity\nlocal preview"]
  C["catalog.mjs + layout-core"] --> P
  W["src/worker + src/admin\nadmin Worker CMS"] --> D["D1/R2/Access"]
  Q["tests/site + tests/worker"] --> S
```

| Lớp | Trạng thái | Nguồn và ranh giới |
| --- | --- | --- |
| Public static | Đang dùng | `src/site/`, local assets và shared CSS/JS; không cần D1, R2, Access hoặc CMS secret |
| Static build | Đang dùng | `scripts/site/prepare-static-assets.mjs` copy source/vendor, tạo catalog artifact, sáu trang tương thích và HTML VI/EN của mọi route trong `ROUTES` vào `.site-output/` |
| Local preview | Đang dùng | `pnpm dev` chạy `prepare:site` rồi `scripts/tooling/serve-static-parity.mjs --port 8787` |
| QA | Chỉ ở repository | `tests/` và scripts kiểm chứng source/build; không thuộc public output |
| Hosting public | Đang dùng | `pnpm deploy:demo` đẩy `.site-output/` lên bản thử staging, `pnpm release:site` lên `truongthinhads.vn`, cùng Workers static assets qua `wrangler.static.toml`; Worker script chỉ cho `/api/*` ([tìm kiếm](designs/site/advertising-search.md)) |
| Admin Worker | Đang dùng | `src/worker/` là admin Worker `truong-thinh-admin` (`wrangler.toml`): API admin, Cron gọi `ci.yml` dựng lại staging; job `deploy-admin` deploy từ `main` |
| Admin UI | Đang dùng, còn phát triển | `src/admin/` là giao diện CMS private ở `cms.truongthinhads.vn`, không copy vào public output |
| HUD staging | Đang dùng | `src/staging-hud/`, gom thành `staging-hud.js` chỉ trong bản dựng staging (`TT_STAGING_HUD=1`); bản thật không có ([HUD staging](designs/cms/cms-staging-hud.md)) |
| CMS data | Đang dùng | D1 `truong-thinh-cms`, R2 media gốc và media public, Access (Google, mã PIN email dự phòng) |

## Tech stack

Nguồn: `package.json`, `pnpm-workspace.yaml`, `wrangler*.toml`, `.github/workflows/`,
`playwright.config.cjs`. Version pin nằm ở các file đó; đổi stack thì sửa bảng này cùng PR.

| Phần | Công nghệ | Ghi chú |
| --- | --- | --- |
| Frontend | HTML, CSS, JavaScript thuần (ES module) | Không framework, không bundler, không TypeScript; mọi route tĩnh dùng chung `style.css`, `motion.js`, `detail.css`, `detail.js` |
| Thư viện runtime | GSAP và SplitText, Locomotive Scroll, Barba, Swiper, hls.js, lazysizes | `prepare:site` chép từ `node_modules` vào `assets/vendor/` |
| Font | Plus Jakarta Sans (`@fontsource-variable`) | Self-host, không gọi CDN |
| Build | Node.js 22+, pnpm qua Corepack, script `scripts/site/prepare-static-assets.mjs` | `sharp` xử lý ảnh; output `.site-output/` |
| Hosting public | Cloudflare Workers static assets (`wrangler.static.toml`) | Worker script chỉ cho `/api/*` ([tìm kiếm](designs/site/advertising-search.md)), binding AI, ASSETS, rate limit |
| CMS | React, TypeScript, Dockview (`src/admin/`), Cloudflare Worker, D1, R2, Access (`wrangler.toml`, `src/worker/`, `src/db/migrations/`) | Đang chạy, xem [CMS](designs/cms/cms.md) |
| Test | Playwright (Chromium, Firefox, WebKit), `node --test`, contract script `.cjs` | [Bộ test CI](designs/shared/ci-test-suites.md), [tests](../tests/README.md) |
| CI/CD | GitHub Actions trên `ubuntu-latest`: `ci.yml`, `docs.yml`, `automerge.yml`, `card-close.yml`, `deploy-demo.yml`, `release.yml` | [Gate CI](designs/shared/static-release.md#r10-gate-ci) |
| Tooling agent | Graphify, Serena, bộ skill (EGM, agent-skills, ponytail) | Ghim bản, skill chờ 7 ngày mới adopt, xem [tooling](../scripts/tooling/README.md) |

## Route canonical

Các route dưới đây là public static contract. Tiếng Việt ở gốc, tiếng Anh ở `/en/` (owner 2026-11-22): `{en}` là rỗng hoặc `/en`; `/vi/...` cũ trả 301.

| Route | Source hiện tại | Ghi chú |
| --- | --- | --- |
| `{en}/` | `src/site/index.html` | Homepage |
| `{en}/residential/` | `src/site/residential/index.html` | Detail nhà ở |
| `{en}/commercial/` | `src/site/commercial/index.html` | Detail kinh doanh, horizontal gallery |
| `{en}/advertising-products/` | `src/site/advertising-products/index.html` | Catalog, filter, masonry |
| `{en}/advertising-products/{cụm}/`, `{cụm}/{sản phẩm}/`, `p/{id}/` | `scripts/site/prepare-static-assets.mjs` + `catalog.mjs` | Trang cụm, sản phẩm, card; sáu URL cũ chuyển về trang cụm |
| `{en}/about/` | `src/site/about/index.html` | About/detail |
| `{en}/projects/`, `{en}/projects/{slug}/` | `scripts/site/block-pages.mjs` (`projects/<id>/index.html`) | Danh sách, trang loại và trang công trình dựng từ khối |
| `{en}/news/`, `{en}/news/{slug}/` | `scripts/site/block-pages.mjs` (`news/<id>/index.html`) | News: danh sách, nhóm và bài |

Worker CMS chỉ phục vụ API admin, không phục vụ route public nào.

## Luồng public hiện tại

1. `src/site/` giữ markup, content, CSS, runtime và media local.
2. `pnpm prepare:site` chạy generator; script tạo catalog artifact, trang cụm,
   sản phẩm, card, công trình và News.
3. `src/site/motion.js` giữ locale, route veil, header/menu, scroll và motion;
   `src/site/detail.js` mount detail behavior và điều phối catalog lifecycle.
4. `src/site/masonry/runtime.mjs` validate artifact,
   compile geometry, mount filter/masonry, virtualization, media replay và cleanup.
5. `scripts/tooling/serve-static-parity.mjs` phục vụ `.site-output/`; output
   generated không được edit.

Chi tiết từng phần website nằm trong spec theo
[capability map](designs/shared/docs-system.md#r2-capability-map-và-spec-sống). Worker,
admin, D1 và việc CMS còn mở nằm trong [spec CMS](designs/cms/cms.md); spec dẫn tới
nguồn sở hữu contract thay vì chép lại toàn bộ requirement.

## Trust boundary và fallback

| Boundary | Dữ liệu/capability | Khi lỗi |
| --- | --- | --- |
| Source → build | Catalog, layout, template, local media | Generator throw khi thiếu hero/media hoặc block kind/source không hợp lệ; output lỗi không được coi là release |
| Artifact → catalog runtime | `catalog-artifact.mjs`, version, category/card invariant | `masonry/runtime.mjs` fail-closed khi artifact/version/dependency không hợp lệ; no-script card shell vẫn là fallback markup |
| Runtime dependency | Lazysizes, GSAP, Swiper, hls.js | Nội dung đọc được; catalog enhancement hoặc motion không được phép làm mất content; gallery giữ cuộn native khi Swiper lỗi |
| Public static → CMS | Static HTML và dữ liệu published tương lai | Static output giữ vai trò fallback/rollback; CMS incident không được làm mất static route |
| Admin write | Access JWT, asserted email, allowlist, origin và input validation | Từ chối request; không lộ admin state ra public |

Static runtime không đọc D1/R2. Không ghi production runtime PASS, deploy PASS
hoặc CMS provider decision từ tài liệu này; các claim đó cần evidence riêng.

## Deployment và kiểm chứng

Hosting public theo [phát hành demo Cloudflare](designs/shared/static-release.md#r11-phát-hành-demo-cloudflare);
admin Worker CMS deploy qua job `deploy-admin` của `ci.yml` ([CMS](designs/cms/cms.md#gate-còn-mở)).

Các command có trong repository:

```powershell
pnpm install --frozen-lockfile
pnpm prepare:site
pnpm dev
pnpm qa:static
pnpm qa:site
```

`pnpm qa:worker` chỉ cần khi Worker source bị tác động; admin Worker do job `deploy-admin` deploy. Browser evidence phải ghi route,
viewport, console/network và accessibility theo [tests README](../tests/README.md).

## Canonical documents

- Route và i18n: [phát hành tĩnh](designs/shared/static-release.md#r5-văn-bản-song-ngữ-và-route-locale), [ba trang con](designs/site/detail-pages.md).
- Trang chủ: [page-home](designs/site/page-home.md).
- CMS và việc còn mở: [spec CMS](designs/cms/cms.md).
- Từng phần website: [capability map](designs/shared/docs-system.md#r2-capability-map-và-spec-sống).
- Project-wide phase/blocker: issue ghim Trạng thái website trong [Issues](https://github.com/advertruongthinh-code/TruongThinhWebsite/issues).
