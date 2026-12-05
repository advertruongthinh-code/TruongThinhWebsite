# Scripts map

Path đều relative repository root. Dùng entrypoint này; helper/private launcher ở cuối không gọi trực tiếp nếu không tool-maintenance task được user approve.

## Ownership

- Rule chọn trigger/boundary/fallback; entrypoint, hook, watcher, launcher chạy mechanics.
- Graphify hook/watcher và wrapper tự refresh structural AST. Normal task chỉ query wrapper.
- Impeccable provider hook active tự chạy detector; context báo `MANUAL_DETECTOR_REQUIRED` thì UI task chạy detector một lần sau khi xong.

## Site và QA

| Need | Entrypoint | Boundary |
| --- | --- | --- |
| Copy static source | `pnpm prepare:site` | Generate `.site-output/`; không edit output. |
| Image variants | `node scripts/site/build-image-variants.mjs [--originals map.json] [--force] [--check] [--jobs N]` | Ghi AVIF full + AVIF/WebP 240/480/960 và JXL progressive kèm `jxl-thresholds.json` (cần `cjxl`, `djxl` từ `scripts/tooling/install-jxl.sh`) cạnh WebP public trong `src/site/assets/content`; bỏ qua file đã có. `--originals` map đường dẫn WebP sang PNG gốc trên PC (chỉ dùng khi cùng tỉ lệ). Bỏ qua danh sách `scripts/site/non-public-source-assets.mjs`. |
| Local web | `pnpm dev` | Static Node server; không Worker, không deploy. |
| Deploy demo | `pnpm deploy:demo` | Bản thử staging.truongthinhads.vn; workflow `Deploy demo` tự chạy khi CI xanh trên `main`, agent chỉ `--dry-run`. Bản thật: `pnpm release:site` qua workflow `Release site` khi owner nói "ok phát hành". [R11](../specs/static-release.md#r11-phát-hành-demo-cloudflare). |
| Static contract | `pnpm qa:static` | Current static QA evidence. |
| Ảnh QA 6 cỡ | `pnpm qa:shots <route...> [--widths 384,1440] [--full] [--label truoc]` | Cần `pnpm dev` (hoặc `BASE_URL`); chụp mỗi route ở `SWEEP_WIDTHS` vào `.tmp/qa-shots/`, báo tràn ngang (fail khi có). Agent tự xem ảnh. |
| Docs gate | `pnpm qa:docs` | Link, anchor, ngân sách dòng, byte, ownership (chỉ báo cáo), sync code-spec (CI so với base của PR; máy agent so với `origin/main`, đọc dòng miễn trong commit message và `PR_BODY`), design-drift và preview Design System; workflow `docs.yml` chạy trên PR. Bỏ qua lịch sử chờ xóa và evidence local theo [spec docs](../specs/docs-system.md). |
| Sinh Design System | `node scripts/docs/build-design-system.mjs` | Sinh lại preview component, `components/bundle.css` và ảnh preview trong `design-system/` sau khi sửa HTML hoặc CSS website; không sửa tay file sinh. |
| Sinh DESIGN.md cho Impeccable | `node scripts/docs/build-design-md.mjs` | Sinh `DESIGN.md` và `.impeccable/design.json` từ `design-system/tokens.json` và `design-system/README.md` sau khi sửa hai file đó; `qa:docs` fail nếu lệch. Không sửa tay, không chạy `impeccable document` ghi đè; `impeccable init` chỉ ghi `PRODUCT.md` khi owner cho. Đổi token hay state: sửa `design-system/`, sinh lại, cập nhật `.impeccable/surfaces/<slug>.md` liên quan. |
| Dựng bản publish Design System | `node scripts/docs/stage-design-system.mjs` | Ghi `.tmp/design-system-publish/project/` và in danh sách file cho công cụ Artifact; fail nếu ảnh preview chưa có id upload trong `design-system.json`. Cách publish ở [Design System](../../design-system/README.md#overview). |
| Chụp Advertising cho Design System | `node scripts/docs/capture-design-system.mjs [baseUrl]` | Cần `pnpm dev`; Playwright chụp DOM runtime Advertising vào `scripts/docs/captures/`, sau đó chạy lệnh sinh ở trên. Chạy lại khi đổi markup runtime Advertising hoặc khi `qa:docs` báo class không còn. `PLAYWRIGHT_EXECUTABLE_PATH` đổi browser. |
| Related scroll emulator + Android | `pnpm qa:related-scroll [-- --skip-emulator|--skip-device|--cards 16,first|--rotate]` | Preview8792 tự bật nếu tắt; tap thật qua `adb shell input tap` sau một tap calibration. `--rotate` khóa landscape thật qua `settings put system user_rotation 1` rồi trả giá trị cũ khi thoát; agent tự chạy, phiên PC chặn đổi system setting thì kiểm landscape bằng CDP viewport emulation, không nhờ owner xoay máy. Raw ở `.tmp/site-media-card/related-scroll-*`. |
| Seed D1 của CMS | `pnpm cms:seed --out .tmp/cms/seed.sql [--content <thư mục>] [--force]` | Chỉ in file SQL từ nội dung repo; nạp lên D1 ở task S4 khi owner duyệt gate. `--force` chỉ dùng sau khi liệt kê bản ghi không do seed tạo vào PR hoặc card. |
| Admin Worker contract | `pnpm qa:worker` (`pnpm qa:worker:security` chỉ phần xác thực) | Chạy trong Node với D1 giả, không cần Wrangler. |
| Browser suite | `pnpm qa:site`, `pnpm qa:cross-browser` | Live server cần sẵn. |
| Direct Playwright | `pwsh -File scripts/tooling/run-playwright.ps1 -Suite <full|smoke>` | Chỉ khi cần runner wrapper. |

## Tooling

| Need | Entrypoint | Boundary |
| --- | --- | --- |
| Clone, approved repair | `pnpm tooling:bootstrap` | Cài stack user-global, project browser. |
| Skill Claude local | `pwsh -NoProfile -File scripts/tooling/local-setup.ps1` | Cài skill `adopted` (nhánh `skills-state`), task update hằng ngày; `-SkillsOnly` chỉ skill; cloud: `cloud-setup.sh`. |
| Approved repair từng phần | `pwsh -NoProfile -File scripts/tooling/bootstrap.ps1 -Components Skills` | Chọn `Python`, `Node` hoặc `Skills`; không chạy full bootstrap, đổi host agent config hay cài Git hook. |
| Graphify Linux/cloud | `scripts/tooling/invoke-graphify.sh query|path|explain ...` | Tự cài Graphify khi thiếu, refresh AST khi tree đổi. |
| Token Cloudflare, GitHub | `pnpm token:setup`, `pnpm token:roll <tên>`, `pnpm token:list` | Chỉ chạy trên PC; tạo, đặt và liệt kê hạn token ([runbook](cms-storage-runbook.md#token-tự-động)). Agent chạy được, không đọc giá trị. |
| Health | `pnpm tooling:doctor`, `pnpm tooling:doctor -- -Mcp` | Diagnose reported setup/MCP issue. |
| Update tool | `pwsh -File scripts/tooling/update-tools.ps1` | Task hằng ngày tự chạy ([TOOLING](TOOLING.md#doctor-và-update)). |
| Impeccable Windows | `& "$env:USERPROFILE\.agents\skills\impeccable\scripts\impeccable.cmd" context|doctor|detect` | `context` một lần mỗi session, `doctor` cho maintenance; không cài agent lifecycle hook. |
| Graphify query | `& ".\scripts\tooling\invoke-graphify.ps1" query|path|explain ...`; khi watcher active: thêm `-SkipAstRefresh` trước command | Mặc định refresh fail closed; switch chỉ dùng graph hiện có sau save đã được watcher xử lý. |
| Graph hook | `pwsh -File scripts/tooling/graphify-git-hooks.ps1 -Action status` | Diagnose/approved repair; hook tự refresh khi active. |
| Ponytail Git gate | `pwsh -File scripts/tooling/ponytail-git-hooks.ps1 -Action install` | `pre-push` chạy `pnpm qa:docs` trước (khoảng 2 giây, ops#9 PR3e); `pre-commit`/`pre-push` gọi `claude -p /ponytail-review` mức ultra, chặn khi net cắt > 20 dòng hoặc lỗi; install chỉ approved repair, gỡ bằng xóa `.git/hooks/pre-*`. |
| Graph watcher | `pwsh -File scripts/tooling/watch-graphify.ps1` | Opt-in monitoring, không là bước mỗi task. |

## Managed/helper

- MCP launcher: `global-mcp.ps1` (bootstrap chép thành `mcp.ps1`). Host agent launch MCP mỗi session; không chạy như Windows daemon.
- Internal: `common.ps1`, `graphify-freshness.ps1`, `graphify-semantic-status.py`, `graphify_supplemental.py`, `mcp_probe.py`, patch. Chỉ tool-maintenance task được user approve mới gọi.

## Chú thích thuật ngữ

- **Entrypoint**: command/script agent được phép gọi trực tiếp.
- **Helper**: script phục vụ entrypoint khác, không là public command.
- **Automation**: hook, watcher, wrapper hoặc launcher tự chạy mechanics.
- **Notify-only**: chỉ báo thông tin, không tự cài update.
