# Thiết kế dùng chung

Spec sống dùng chung cho site và CMS: hệ thống tài liệu, Design System, bộ test CI, phát hành. Mỗi spec mô tả code đang chạy; cột Thành phần là glob `source:` (gate sync, [docs-system R4](docs-system.md#r4-đổi-code-là-đổi-spec)).

Mẫu spec mới: [_template.md](_template.md). Thư mục khác: [site](../site/SITEMAP.md), [CMS](../cms/SITEMAP.md).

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
