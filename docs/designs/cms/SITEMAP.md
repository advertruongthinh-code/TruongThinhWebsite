# Thiết kế CMS

Spec sống của CMS (cms.truongthinhads.vn): Worker, admin, D1, dữ liệu và đường dựng. Mỗi spec mô tả code đang chạy; cột Thành phần là glob `source:` (gate sync, [docs-system R4](../shared/docs-system.md#r4-đổi-code-là-đổi-spec)).

Spec dùng chung: [shared](../shared/SITEMAP.md).

| Tài liệu | Trạng thái | Thành phần | Mô tả |
| --- | --- | --- | --- |
| [cms-account.md](cms-account.md) | live | `src/db/migrations/0003_account_settings.sql`, `src/worker/session.mjs`, `src/worker/commands/account-signout.mjs`, ... | CMS tài khoản, phiên và cài đặt |
| [cms-content.md](cms-content.md) | live | `src/site/content/**`, `scripts/site/**` | Nội dung CMS |
| [cms-data.md](cms-data.md) | live | `src/cms/**`, `src/db/migrations/**`, `scripts/cms/**`, ... | Dữ liệu và đường xuất bản của CMS |
| [cms-dock.md](cms-dock.md) | live | `src/admin/dock-tools.js` | CMS dock |
| [cms-editor-media.md](cms-editor-media.md) | planned | `src/admin/media/**` | CMS editor, media và khung crop |
| [cms-editor-ops.md](cms-editor-ops.md) | live | `src/admin/ops/**`, `.github/workflows/release.yml` | CMS editor, vận hành và phát hành |
| [cms-editor.md](cms-editor.md) | live | `src/admin/**`, `scripts/cms/**` | CMS editor |
| [cms-ui-system.md](cms-ui-system.md) | planned | `src/admin/ui/**` | CMS design system: token, nút, icon, theme Dockview |
| [cms.md](cms.md) | live | `src/worker/**`, `src/db/migrations/**`, `src/admin/**`, ... | CMS xuất bản ra trang tĩnh |

## Chú thích thuật ngữ

- **SITEMAP**: chỉ mục tài liệu thiết kế của một thư mục theo chuẩn EGM; skill `egm-draft` thêm dòng khi có spec mới.
- **Spec sống**: spec luôn mô tả code đang chạy, đổi cùng PR với code.
