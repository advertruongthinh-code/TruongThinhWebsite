# Thiết kế dùng chung

Spec sống dùng chung cho site và CMS: hệ thống tài liệu, Design System, bộ test CI, phát hành. Mỗi spec mô tả code đang chạy; cột Thành phần là glob `source:` (gate sync, [docs-system R4](docs-system.md#r4-đổi-code-là-đổi-spec)).

Mẫu spec mới: [_template.md](_template.md).

## Bản đồ tài liệu

Lối vào duy nhất từ `AGENTS.md` cùng hai README Hay; mọi tài liệu khác đi từ đây.

| Cần | Nguồn |
| --- | --- |
| Code site public, CMS | README Hay [site](../../../src/site/README.md), [CMS](../../../src/worker/README.md); README con link từ đó |
| Spec theo phần | [site](../site/SITEMAP.md), [CMS](../cms/SITEMAP.md), bảng dưới (dùng chung) |
| Mục tiêu, kiến trúc, tên gọi, authority map | [Goal](../../goal.md), [Architecture](../../architecture.md), [tên gọi](../../terminology.md), [index](../../index.md#authority-map) |
| Product, khách hàng | [PRODUCT.md](../../../PRODUCT.md), [reference](../../reference/advertising-partners.md) |
| Hình thức, token, component, ảnh AI | [Design System](../../../design-system/README.md), [Tạo media AI](../../../design-system/ai-media.md), [chuỗi ảnh](../../../design-system/image-series.md) |
| Tool, hook, card | [TOOLING](../../operations/TOOLING.md), [hooks](../../operations/hooks.md), [theo dõi việc](../../operations/issue-tracking.md), [Graphify](../../operations/graphify.md) |
| CI, phát hành, CMS vận hành, thiết bị | [CI trên PC](../../operations/pc-ci.md), [phát hành tĩnh](static-release.md), [runbook CMS](../../operations/cms-storage-runbook.md), [Android thật](../../operations/android-real-device-debugging.md), [test](../../../tests/README.md) |

## Spec dùng chung

| Tài liệu | Trạng thái | Thành phần | Mô tả |
| --- | --- | --- | --- |
| [ci-evidence-shots.md](ci-evidence-shots.md) | live | `scripts/ci/evidence-shots.mjs` | Ảnh evidence do CI chụp |
| [ci-test-suites.md](ci-test-suites.md) | live | `.github/workflows/ci.yml`, `tests/ci-suites.json`, `scripts/ci/**`, ... | Bộ test CI chia theo phần website |
| [content-independent-tests.md](content-independent-tests.md) | live | `scripts/ci/content-contract.mjs` | Test không phụ thuộc nội dung |
| [design-system.md](design-system.md) | live | `scripts/docs/build-design-system.mjs`, `scripts/docs/capture-design-system.mjs`, `scripts/docs/stage-design-system.mjs`, ... | Design System và Impeccable |
| [docs-system.md](docs-system.md) | live | `scripts/docs/check-docs.mjs`, `scripts/docs/agents-rules.mjs`, `scripts/docs/issue-pr-rules.mjs`, ... | Hệ thống tài liệu gọn, spec sống theo code |
| [static-release.md](static-release.md) | live | `scripts/site/prepare-static-assets.mjs`, `scripts/site/lib.mjs`, `scripts/site/non-public-source-assets.mjs`, ... | Phát hành tĩnh |

## Chú thích thuật ngữ

- **SITEMAP**: chỉ mục tài liệu thiết kế của một thư mục theo chuẩn EGM; skill `egm-draft` thêm dòng khi có spec mới.
- **Spec sống**: spec luôn mô tả code đang chạy, đổi cùng PR với code.
