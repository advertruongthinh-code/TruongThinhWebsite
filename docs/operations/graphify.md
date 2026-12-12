---
source:
  - scripts/tooling/*graphify*
  - scripts/tooling/hooks/graphify*
---

# Vận hành Graphify

Graphify chỉ dùng bản cài local (package `graphifyy` ghim trong `tooling-versions.json`, `setup.mjs` cài vào
`.tooling/venv-graphify-<bản>`), không dùng dịch vụ cloud hay repo upstream của Graphify Labs. Cài đặt, watcher nền và
Git hook theo [TOOLING](TOOLING.md#cài-và-cập-nhật); file này chỉ giữ cách query và cách xử lý khi lỗi.

## Query

```powershell
& ".\scripts\tooling\invoke-graphify.ps1" query "specific architecture question"
& ".\scripts\tooling\invoke-graphify.ps1" path "source" "target"
& ".\scripts\tooling\invoke-graphify.ps1" explain "node"
```

Linux, cloud: `scripts/tooling/invoke-graphify.sh query "..."` hoặc MCP `graphify`; thread cloud tự cài và build graph
trong sandbox, không commit `graphify-out/`.

Wrapper chặn query khi structural refresh lỗi và báo semantic lag riêng. Watcher đang chạy và đã xử lý save gần nhất thì
thêm `-SkipAstRefresh` trước lệnh để không tranh refresh lock; chưa chắc watcher đã xử lý thì không dùng switch đó.

## Semantic

Markdown vào graph theo cấu trúc (heading, link, tên code trong backtick), không cần LLM: `graphify update`, Git hook và
watcher (`scripts/tooling/hooks/graphify_hook.py watch`) build lại mỗi khi Markdown đổi, không ghi `needs_update`
(owner 2026-12-13). HTML, `.txt` không có extractor cấu trúc nên nằm trong `.graphifyignore`; repo không chạy semantic
pipeline (cần API key trả phí hoặc token agent mỗi lần đổi). Agent hook strict: [HK17](hooks.md#hk17-graphify-trước-khi-đọc-hoặc-tìm-thô).
Wrapper không còn bước khôi phục semantic cho `.vscode/tasks.json`, `tooling-versions.json` (cần prompt của skill
Graphify đã gỡ, nên mọi query qua wrapper đều lỗi); hai file đó không có node trong graph.

## Khắc phục sự cố

- Thiếu executable: `node scripts/tooling/setup.mjs` ở checkout chính.
- Hook: `pwsh -NoProfile -File scripts/tooling/graphify-git-hooks.ps1 -Action status` phải có `post-commit: installed`,
  `post-checkout: installed`, `merge driver: registered`; thiếu thì `-Action install`. Không sửa tay `.git/hooks/`.
- Watcher: PID và loại ở `graphify-out/.watch.pid` (`<pid> hk17`); `needs_update` còn thì watcher cũ đang chạy, dừng
  PID đó để launcher MCP bật watcher mới; chạy tay `scripts/tooling/watch-graphify.ps1`. Log Git hook:
  `%USERPROFILE%\.cache\graphify-rebuild.log`.
- Vẫn lỗi: đọc changelog bản `graphifyy` đang cài (<https://pypi.org/project/graphifyy/>) trước khi thêm workaround.

## Chú thích thuật ngữ

- **Structural AST**: graph cấu trúc source để truy vấn quan hệ mà chưa cần LLM.
- **Semantic pipeline**: pipeline trích xuất ý nghĩa từ tài liệu.
- **Allowlist**: danh sách path được phép xử lý.
- **Watcher**: tiến trình theo dõi thay đổi file và trigger refresh.
