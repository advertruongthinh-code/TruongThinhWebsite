# Thiết kế CMS

Spec sống của CMS (cms.truongthinhads.vn): Worker, admin, D1, dữ liệu và đường dựng. Mỗi spec mô tả code đang chạy; cột Thành phần là glob `source:` (gate sync, [docs-system R4](../shared/docs-system.md#r4-đổi-code-là-đổi-spec)).

Spec dùng chung: [shared](../shared/SITEMAP.md).

| Tài liệu | Trạng thái | Thành phần | Mô tả |
| --- | --- | --- | --- |
| [cms-account.md](cms-account.md) | live | `src/db/migrations/0003_account_settings.sql`, `src/worker/session.mjs`, `src/worker/commands/account-signout.mjs`, ... | CMS tài khoản, phiên và cài đặt |
| [cms-content.md](cms-content.md) | live | `src/site/content/**`, `scripts/site/**` | Nội dung CMS |
| [cms-data.md](cms-data.md) | live | `src/cms/**`, `src/db/migrations/**`, `scripts/cms/**`, ... | Dữ liệu và đường xuất bản của CMS |
| [cms-dock.md](cms-dock.md) | planned | `src/admin/panels/preview.js` | CMS dock: tab bản ghi, toolbar xem trước (phần còn lại đã thay bằng [cms-layout](cms-layout.md)) |
| [cms-editor-media.md](cms-editor-media.md) | planned | `src/admin/media/**` | CMS editor, media và khung crop |
| [cms-editor-ops.md](cms-editor-ops.md) | live | `src/admin/ops/**`, `.github/workflows/release.yml` | CMS editor, vận hành và phát hành |
| [cms-editor.md](cms-editor.md) | live | `src/admin/**`, `scripts/cms/**` | CMS editor |
| [cms-insights.md](cms-insights.md) | planned | spec con, không sở hữu file | CMS số liệu tìm kiếm và lượt hỏi giá |
| [cms-keymap.md](cms-keymap.md) | planned | `src/admin/app/keymap.ts` | CMS phím tắt: một bảng phím cho mọi lệnh |
| [cms-layout.md](cms-layout.md) | live | `src/admin/dock/**` | CMS bố cục: panel, group, mép, tab, cửa sổ rời |
| [cms-presence.md](cms-presence.md) | planned | `src/worker/commands/presence.mjs`, `src/admin/app/presence.ts`, ... | CMS báo người khác đang sửa |
| [cms-staging-hud.md](cms-staging-hud.md) | planned | `scripts/cms/staging-diff.mjs`, `src/staging-hud/**`, ... | CMS HUD trên trang staging |
| [cms-ui-system.md](cms-ui-system.md) | planned | `src/admin/ui/**` | CMS design system: token, nút, icon, theme Dockview |
| [cms-viewports.md](cms-viewports.md) | planned | `src/admin/canvas/**`, `src/worker/commands/viewport-profiles.mjs`, ... | CMS canvas xem thử và profile màn hình |
| [cms.md](cms.md) | live | `src/worker/**`, `src/db/migrations/**`, `src/admin/**`, ... | CMS xuất bản ra trang tĩnh |
