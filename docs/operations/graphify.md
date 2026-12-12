# Vận hành Graphify

Graphify cài ở scope project, chỉ dùng bản cài local (package `graphifyy` ghim trong `tooling-versions.json`, bản phát
hành cũ ít nhất 7 ngày; `setup.mjs` cài vào `.tooling/venv-graphify-<bản>`), không dùng dịch vụ cloud của Graphify Labs. Đây là runbook setup/repair, không
phải checklist mỗi task. Normal task chỉ query wrapper; Git hook, watcher và wrapper sở hữu
structural freshness. Agent hook strict của Graphify: [HK17](hooks.md#hk17-graphify-trước-khi-đọc-hoặc-tìm-thô).

## Normal task

```powershell
& ".\scripts\tooling\invoke-graphify.ps1" query "specific architecture question"
& ".\scripts\tooling\invoke-graphify.ps1" path "source" "target"
& ".\scripts\tooling\invoke-graphify.ps1" explain "node"
```

Cloud/Linux không có PowerShell: `scripts/tooling/invoke-graphify.sh query "..."` hoặc MCP `graphify`.
Thread cloud (sandbox) không cài sẵn Graphify: wrapper tự cài nếu thiếu và tự build graph trong sandbox; không commit
`graphify-out/`, không nhờ PC. Không kết nối repo vào dịch vụ hay repo upstream của Graphify Labs.

Wrapper block query khi structural refresh fail, report semantic lag riêng. Query trả
kết quả cũ thì chờ watcher xử lý xong save gần nhất rồi query lại.

Khi **Graphify: Watch** đang chạy và đã xử lý save gần nhất, query graph hiện có
mà không tranh refresh lock:

```powershell
& ".\scripts\tooling\invoke-graphify.ps1" -SkipAstRefresh query "specific architecture question"
```

`-SkipAstRefresh` chỉ bỏ bước structural refresh của wrapper. Graph phải tồn tại;
semantic warning và command Graphify vẫn chạy. Không dùng switch khi chưa có
watcher hoặc chưa chắc save gần nhất đã được watcher xử lý.

## Setup hoặc repair

Chỉ clone hoặc approved repair:

```powershell
corepack enable
node scripts/tooling/setup.mjs
```

Inspect/repair official repository hook:

```powershell
pwsh -NoProfile -ExecutionPolicy Bypass -File scripts/tooling/graphify-git-hooks.ps1 -Action install
pwsh -NoProfile -ExecutionPolicy Bypass -File scripts/tooling/graphify-git-hooks.ps1 -Action status
```

Status kỳ vọng có `post-commit: installed`, `post-checkout: installed` và
`merge driver: registered`. Graphify quản lý các file này; không edit thủ công
`.git/hooks/post-commit` hoặc `.git/hooks/post-checkout`. Chỉ remove các hook được
quản lý bằng:

```powershell
pwsh -NoProfile -ExecutionPolicy Bypass -File scripts/tooling/graphify-git-hooks.ps1 -Action uninstall
```

## Theo dõi edit đang hoạt động

Launcher MCP tự bật một watcher ẩn cho mỗi repo có `.graphifyignore` hoặc `graphify-out/`, ghi PID ở
`graphify-out/.watch.pid`, chạy đến khi tắt máy và không tự dừng theo phiên. Dừng tay: kết thúc PID đó.
Chạy watcher thủ công: trong VS Code chạy **Tasks: Run Task** → **Graphify: Watch**,
hoặc dùng wrapper từ terminal:

```powershell
pwsh -NoProfile -ExecutionPolicy Bypass -File scripts/tooling/watch-graphify.ps1
```

Giữ task terminal mở và nhấn `Ctrl+C` để dừng. Watcher và Git hook build lại
structural AST graph cho code và Markdown đổi mà không cần LLM.

Agent không dừng watcher để query. Sau khi watcher xử lý save, agent dùng
`-SkipAstRefresh` theo mục Normal task.

## Corpus project content

`.graphifyignore` gồm meaningful non-media project content như source, Markdown,
spec, configuration, SQL, HTML, JSON, YAML, PDF và Office document. Nó loại
image, video, audio, font, generated output, runtime state và vendor tree. Raw
reference archive bị loại qua `.gitignore`: Graphify đọc `.gitignore` trừ khi chạy
`--no-gitignore`.

Markdown vào graph theo cấu trúc (heading, link, tên code trong backtick), không cần LLM: `graphify update`, Git hook
và watcher (`scripts/tooling/hooks/graphify_hook.py watch`) build lại mỗi khi Markdown đổi, không ghi
`graphify-out/needs_update` (owner 2026-12-13). HTML, `.txt` không có extractor cấu trúc nên nằm trong
`.graphifyignore`; repo không chạy semantic pipeline (cần API key trả phí hoặc token agent mỗi lần đổi).

Graphify (đo ở bản 0.9.74, lúc lập allowlist) detect ba project JSON file như code nhưng không emit AST node
cho chúng. `scripts/tooling/graphify-supplemental-files.txt` là minimal allowlist đã
verify. Shared query boundary restore semantic cache fresh của chúng sau
upstream update. Cache stale chỉ tạo semantic warning; AST query vẫn chạy và
không ghi cache/manifest. Không mở rộng allowlist nếu chưa
reproduce được zero-AST case.

## Khắc phục sự cố

- Thiếu executable: chạy `node scripts/tooling/setup.mjs` ở checkout chính.
- Hook status không đầy đủ: chạy lại `-Action install`; wrapper scope
  safe-directory override của Git vào Graphify process.
- Watcher idle: save supported code file và inspect dedicated terminal; filesystem
  event có debounce.
- Query đụng refresh lock khi watcher active: đợi watcher xử lý save, rồi gọi
  wrapper với `-SkipAstRefresh` trước command.
- `needs_update` còn: watcher cũ (trước HK17) đang chạy; dừng PID ở `graphify-out/.watch.pid` để launcher MCP bật
  watcher mới.
- Supplemental restore bị block: report ba path trong
  `scripts/tooling/graphify-supplemental-files.txt`, rồi chạy lại wrapper.
- Git-hook log: `%USERPROFILE%\.cache\graphify-rebuild.log`.

Nếu command vẫn fail, kiểm tra changelog của bản `graphifyy` đang cài trên PyPI
trước khi thêm workaround: <https://pypi.org/project/graphifyy/>.

## Chú thích thuật ngữ

- **Structural AST**: graph cấu trúc source để truy vấn quan hệ mà chưa cần LLM.
- **Semantic pipeline**: pipeline trích xuất ý nghĩa từ tài liệu.
- **Allowlist**: danh sách path được phép xử lý.
- **Fail closed**: gặp điều kiện không an toàn thì dừng thay vì tự đoán.
- **Watcher**: tiến trình theo dõi thay đổi file và trigger refresh.
- **Repair**: khắc phục tool đã lỗi, không phải bước thường nhật.
