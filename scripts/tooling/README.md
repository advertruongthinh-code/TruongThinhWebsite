---
source:
  - scripts/tooling/setup.mjs
  - scripts/tooling/setup/**
  - scripts/tooling/*graphify*
  - scripts/tooling/uses.mjs
  - scripts/tooling/hooks/graphify*
  - scripts/tooling/cloud-setup.sh
  - tooling-versions.json
  - scripts/tooling/pins/**
---

# scripts/tooling

Cài, kiểm, cập nhật bộ tool của agent; hook; Graphify; thread cloud. Rule và routing ở [AGENTS.md](../../AGENTS.md), lời
chặn của hook ở [hooks](../../docs/hooks.md), CI trên PC ở [pc-ci](pc-ci/README.md).

## Cài và cập nhật

Máy mới, repair, hoặc sau khi `main` đổi `tooling-versions.json` hay `scripts/tooling/pins/`, chạy ở checkout chính:

```powershell
corepack enable
node scripts/tooling/setup.mjs            # thêm --skip-browsers khi browser engine đã có
node scripts/tooling/setup.mjs --check
```

`setup.mjs` cài skill, persona, lệnh, MCP (`.mcp.json`), Graphify, Serena, Playwright browser, dependency (`pnpm install
--frozen-lockfile`) và Git hook vào thư mục project; mọi đường dẫn cài bị ignore. Việc nó sửa trong file chép, điều
`--check` kiểm và nguồn nào góp gì nằm trong `setup.mjs`, `setup/sources.mjs`. Sau khi chạy, mở session mới để host nhận
skill và MCP. Claude Code đọc `.claude/skills/`, Codex và Antigravity đọc `.agents/skills/`: cùng bộ skill, khác đường dẫn
EGM và lệnh nên không gộp bằng link.

Skill chỉ owner gọi (`OWNER_ONLY` trong `setup/skills.mjs`, [routing](../../AGENTS.md#routing)): Claude Code ẩn với model qua
`skillOverrides` `user-invocable-only` trong `.claude/settings.json`, vẫn giữ `/tên`; Codex qua `agents/openai.yaml` có
`policy: allow_implicit_invocation: false` mà `setup.mjs` ghi cho các skill đó và mọi skill EGM; Antigravity qua
`disable-model-invocation: true` trong bản `.agents/skills/` (skill đó không còn trong prompt; xem ở Antigravity Settings,
Projects, tên project). `--check` lỗi khi skill trong danh sách thiếu override hoặc policy, hoặc `.codex/hooks.json`, `.agents/hooks.json`
không chạy `pre-tool-guard.mjs`.

Worktree do Claude Code tạo trong `.claude/worktrees/` nạp skill, persona của checkout chính; `.worktreeinclude` chỉ chép
phần còn thiếu (lý do ghi trong file đó).

Ba app dùng chung một bộ, `setup.mjs` sinh file riêng cho từng app từ cùng dữ liệu (Git bỏ qua):

| | Claude desktop | Codex (ChatGPT desktop) | Antigravity (IDE, VS Code) |
| --- | --- | --- | --- |
| MCP | `.mcp.json` | `.codex/config.toml` | `.agents/mcp_config.json` |
| Skill | `.claude/skills/` | `.agents/skills/` | `.agents/skills/` |
| Subagent | `.claude/agents/` | `.codex/agents/*.toml` | `.agents/agents/` |
| Hook (trong Git) | `.claude/settings.json` | `.codex/hooks.json` | `.agents/hooks.json` |
| Rule | `AGENTS.md` | `AGENTS.md` | `AGENTS.md`, `.agents/rules/` |

MCP giống nhau: Graphify, Serena (mỗi app một `--context`), Chrome DevTools, Cloudflare. Riêng Cloudflare trên Antigravity đi qua
plugin scope user của owner. `--check` lỗi khi file của app nào thiếu hoặc lệch.

Mỗi app cần owner làm một lần: Codex trust project và trust từng hook (hook đổi thì trust lại), đăng nhập Cloudflare;
Antigravity trust thư mục project, chưa trust thì MCP, hook, subagent bị chặn.

Antigravity bỏ rule không có `trigger:` và persona có `tools:` kiểu Claude Code, nên `setup.mjs` thêm và gỡ hai khóa đó. MCP
của project ở Antigravity chỉ khởi động khi có hội thoại trong project đó, nên trang cài đặt chưa thấy chúng trước lúc ấy.

Worktree: Claude Code tạo thì chép theo `.worktreeinclude`, Codex cũng đọc file đó (theo tài liệu, chưa thử); worktree của
Antigravity và `pnpm worktree:new` không có bản chép, nên mở hai app đó ở checkout chính.

Cập nhật skill: workflow `skill-bump.yml` (`scripts/ci/skill-bump.mjs`) ghi commit mới mỗi nguồn lên nhánh `skills-state`,
adopt sau 7 ngày chờ; `node scripts/tooling/setup.mjs --update` cài bản adopted, `--check` lỗi thì tự cài lại bản cũ.

Cập nhật tool: bản ghim của tool npm và PyPI (Graphify, Serena, uv, Chrome DevTools MCP, impeccable, Modern Web Guidance,
ripgrep) nằm ở `pins/package.json` và `pins/requirements.txt`, vì đó là hai dạng file Dependabot đọc được. Mỗi tuần
Dependabot mở PR cho bản đã ra đủ 7 ngày, CI xanh thì tự gộp như PR khác (owner 2026-12-25). CI không chạy thử bản mới,
nên 7 ngày chờ là lớp chặn duy nhất: gộp xong thì chạy `setup.mjs` ở checkout chính, lỗi thì revert PR kèm mục `ignore`
cho bản hỏng trong `dependabot.yml` (thiếu nó, tuần sau Dependabot mở lại đúng bản đó); thread cloud tự cài bản mới ở
lần dựng kế tiếp. Python và libjxl vẫn nâng tay.

`cjxl`, `djxl` (libjxl, cài bằng `install-jxl.sh`) chỉ cần khi sinh JXL.

Không cài: lifecycle hook của upstream (ponytail `ultra` qua cổng riêng HK16 khi sửa code; graphify `hook-guard`,
`serena-hooks` bỏ từ #1671, Graphify và Serena chỉ là rule trong `AGENTS.md`), statusline ponytail, bước per-repo
`graphify claude install`.

## Handoff

`node scripts/tooling/handoff.mjs save --done "<đã xong>" --next "<bước tiếp>"` ghi ghi chú của nhánh vào `.dev/handoff/` của
checkout chính và sửa một comment trên card; `overview`, `resume`, `status`. Hook và cổng sửa tệp heavy: [HK23](../../docs/hooks.md#hk23-ghi-chú-handoff-trước-khi-sửa-tệp-heavy).

## Graphify

Chỉ dùng bản cài local (package `graphifyy` ghim trong `pins/requirements.txt`, cài vào `.tooling/venv-graphify-<bản>`),
không dùng dịch vụ cloud hay repo upstream của Graphify Labs.

```powershell
& ".\scripts\tooling\invoke-graphify.ps1" query "slideshow"
& ".\scripts\tooling\invoke-graphify.ps1" callers "isHeavyFile"
& ".\scripts\tooling\invoke-graphify.ps1" outline "src/site/masonry/runtime.mjs"
& ".\scripts\tooling\invoke-graphify.ps1" affected "isHeavyFile"
& ".\scripts\tooling\invoke-graphify.ps1" path "source" "target"
& ".\scripts\tooling\invoke-graphify.ps1" explain "node"
```

Linux, cloud: `invoke-graphify.sh`; thread cloud tự build graph trong sandbox, không commit
`graphify-out/`. Wrapper hỏi thẳng graph của checkout chính; watcher và Git hook giữ graph mới. Code của worktree chưa
vào `main` thì không có trong graph.

Chọn lệnh nào: mục "Tìm code" trong [AGENTS.md](../../AGENTS.md).

`uses.mjs` tìm theo chữ (`git grep`, cả file mới chưa commit, không đọc file bị ignore) và in riêng code, dòng chỉ có comment, tài liệu.
Nó cũng tìm cách viết kia của data attribute (`cardState` và `data-card-state`). Số đo 2026-12-22 trên 20 ca khó ở hai repo (import
đổi tên, `window.X`, HTML, XAML, macro): `callers` và Serena gộp lại thấy 45/60 file, tìm theo chữ thấy đủ 60. Vẫn sót: tên ghép lúc
chạy (`api[name]`) và re-export đổi tên (`export { a as b }`, phải chạy thêm với tên mới); vì vậy vẫn cần test sau khi sửa.

Số đo trước đó trong ngày (#1741), Graphify 0.9.132, Serena 2.1.0, tỉ lệ file
dùng symbol được tìm ra:

| Câu hỏi | `callers` | Graph (MCP, `affected`) | Serena |
| --- | --- | --- | --- |
| Import tĩnh `import {}` | 79/105 | 1897/1897 | đủ mẫu |
| `const {} = await import()` | 23/28 | 67/137 | 28/29 |

- `callers` chỉ thấy lời gọi hàm; hằng số, tên trùng nhau thì sót. Nó đối chiếu bằng `rg` (`@vscode/ripgrep` trong
  `.tooling/node`), mất khoảng 1 đến 2 giây mỗi lần.
- `callers` in `ambiguous` khi nhiều symbol trùng tên và không liệt kê nơi gọi: truyền `FILE:NAME`.
- `query` hỏi cả câu thì từ chung như "card", "image" kéo theo kết quả lạc đề.
- Rule và hook có sẵn của Graphify (`graphify claude install`, `hook-guard`) viết cho repo bất kỳ: bảo dùng graph trước mọi lần
  tìm và không grep lại sau `callers`. Repo này không dùng vì hai điều đó sai với số đo trên, và hook nhắc ở mỗi lần Read, Grep
  (bỏ từ #1671). Lệnh `file:line` thì lấy từ đó.

Markdown vào graph theo cấu trúc (heading, link, tên code trong backtick), không cần LLM: `graphify update`, Git hook và
watcher (`hooks/graphify_hook.py watch`) build lại khi Markdown đổi (owner 2026-12-13). HTML, `.txt` nằm trong
`.graphifyignore`; repo không chạy semantic pipeline (cần API key trả phí hoặc token agent mỗi lần đổi).

Khắc phục:

- Thiếu executable: `node scripts/tooling/setup.mjs` ở checkout chính.
- Git hook: `pwsh -NoProfile -File scripts/tooling/graphify-git-hooks.ps1 -Action status` phải có `post-commit: installed`,
  `post-checkout: installed`, `merge driver: registered`; thiếu thì `-Action install`. Không sửa tay `.git/hooks/`.
- Rebuild chạy nền: hook upstream bỏ qua worktree phụ (chỉ checkout chính rebuild); trong một checkout, Git hook và
  watcher dùng chung khóa `graphify-out/.rebuild.lock` của `graphifyy`, tiến trình không lấy được khóa ghi thay đổi vào
  `.pending_changes` cho tiến trình đang giữ khóa, nên repo không thêm khóa riêng.
- Watcher bỏ qua sự kiện file trong thư mục graph không đọc (`SKIP` trong `hooks/graphify_hook.py`), vì tạo một worktree
  từng làm nó chiếm một nhân CPU nhiều phút.
- Watcher: PID và loại ở `graphify-out/.watch.pid` (`<pid> hk17b-<bản>`, đổi `hk17b` khi sửa watcher; nâng Graphify thì phiên sau tự thay watcher cũ); `needs_update` còn thì watcher cũ đang chạy, dừng PID
  đó để launcher MCP bật watcher mới; chạy tay `watch-graphify.ps1`. Log Git hook: `%USERPROFILE%\.cache\graphify-rebuild.log`.
- Vẫn lỗi: đọc changelog bản `graphifyy` đang cài (<https://pypi.org/project/graphifyy/>) trước khi thêm workaround.

## Thread cloud

Chuẩn bị environment, owner làm trong hộp thoại sửa environment ở claude.ai/code:

1. **Setup script**: dán nguyên file `cloud-setup.sh`, dán lại mỗi khi file này đổi. Chỉ owner dán, vì script
   chạy bằng root và cài lớp chặn của agent.
2. **Network access**: `Limited`, giữ `Allow package managers`, thêm `cdn.playwright.dev` và
   `playwright.download.prss.microsoft.com` (engine Playwright). Kiểm site thật thì thêm
   `truongthinhads.vn`; staging nằm sau Cloudflare Access, trình duyệt cloud không đăng nhập được.
3. Mở một thread, đọc `/opt/agent-tools/setup.log`: mỗi bước một dòng `OK` hoặc `FAIL`, dòng cuối là
   `DONE` (thiếu là script bị ngắt vì quá giờ).

Script chạy bằng root sau khi clone repo, trước phiên, và luôn exit 0. Kết quả được chụp lại; script chạy lại khi nó hoặc danh
sách tên miền đổi, hoặc sau khoảng hai ngày ([tài liệu](https://code.claude.com/docs/en/cloud-environments)). Bốn bước: (1)
runtime `uv` và Python cho Serena; (2) hook scope user cho mọi sự kiện của `.claude/settings.json`, vì thread Projects chỉ
chạy hook scope user, và biến `PLAYWRIGHT_BROWSERS_PATH`; (3) `core.hooksPath` toàn cục với `pre-push` gọi
`hooks/pre-push.mjs` của repo; (4) `setup.mjs --cloud` trong mỗi clone dưới `/home/user`: bộ skill thành plugin scope user,
Serena, Chrome DevTools, `pnpm install`, engine Playwright (không cài Graphify). Setup script chỉ có khoảng năm phút: sau
270 giây (`CLOUD_SETUP_DEADLINE`) bước đang chạy của (4) bị ngắt, ghi `FAIL`, các bước sau cũng `FAIL` nhưng `.mcp.json` và `host.json` vẫn được ghi; chạy tay thì không giới hạn. Logic cài nằm ở `setup.mjs`, đổi ở đó không cần dán lại.

Trước các bước cài, `setup.mjs --cloud` lấy `origin/main` (clone nông thì lấy đủ lịch sử), vì `qa:docs` và `pre-push` so với nó.

Bước nào `FAIL`, log thiếu `DONE`, hoặc clone chưa có `node_modules`: chạy lại `node scripts/tooling/setup.mjs --cloud` trong clone.

Ô Setup script nhận tối đa 100 dòng, mỗi dòng tối đa 200 byte, không ký tự điều khiển trừ tab;
`tests/tooling/cloud-setup.test.mjs` kiểm. Script chỉ giữ chú thích ngắn, lý do ghi ở mục này. Biến cho test:
`CLOUD_SETUP_ROOT` thêm tiền tố cho mọi đường dẫn máy, `CLOUD_SETUP_OFFLINE=1` bỏ bước cài qua mạng; thiếu
`CLOUD_SETUP_ROOT` thì script chỉ chạy trên Linux bằng root.

Khác PC:

- GitHub: `gh api` REST chạy, GraphQL thì không, nên `gh pr`, `gh issue` hỏng: dùng tool GitHub có sẵn của Claude hoặc `gh api`.
- Nhận việc dở của máy khác: `git fetch origin <nhánh>:<nhánh>`, `git switch <nhánh>` (đang ở nhánh đó: `git pull origin <nhánh>`), rồi
  `node scripts/tooling/handoff.mjs resume` (thêm `--card <số>` khi commit không có dòng `Card:`): in comment trên card khi nó mới
  hơn ghi chú local.
- Skill nằm ở `~/.claude/skills/truongthinh-website/skills/`; `${CLAUDE_PLUGIN_ROOT}` trong skill EGM là
  `~/.claude/skills/truongthinh-website`.
- Graphify: chỉ `invoke-graphify.sh`, không có MCP. `setup.mjs --check` là của PC, trên cloud đọc `setup.log`.
  `worktree-clean` không dọn được trên cloud (cần `gh pr`), máy ảo tự mất nên không cần dọn.
- Owner không mở được `127.0.0.1` của cloud, nên PR cần owner xem bản chạy thì để nháp và ghi vào card; owner xem trên PC (hoặc
  bản xem thử ở #1333 khi có).
- Chỉ chạy trên PC: `pnpm token:*`, `tests/README.md` phần điện thoại và lệnh PowerShell có đường dẫn `E:/`. Trên cloud không
  tự đặt `PLAYWRIGHT_BROWSERS_PATH`.
- Việc video (`build-video-ladder.mjs`, `build-variants.mjs`) cần ffmpeg: `apt-get install -y ffmpeg` trong thread.
- Không có: điện thoại đo (A05s), file ngoài Git trên PC (`.dev/`, `.local/`), memory của PC. Việc cần chúng thì ghi vào card,
  để PC làm.
