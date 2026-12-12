# Agent tooling

Repository chứa policy, wrapper, test, watcher và lệnh cài; không commit bản cài skill. Một lệnh
`node scripts/tooling/setup.mjs` cài bộ tool của agent vào thư mục project (scope project). Mỗi host một thư mục skill:
Claude Code đọc `.claude/skills/`; Antigravity và Codex đọc `.agents/skills/` (Codex quét `.agents/skills` từ thư mục làm
việc lên gốc repo). Hai thư mục cùng bộ skill, khác đường dẫn EGM và lệnh nên không gộp bằng link (setup chặn link). Skill theo commit `adopted` của từng nguồn; runtime và CLI ghim bản phát hành cũ ít nhất 7 ngày trong
`tooling-versions.json`; không có lịch tự cập nhật trên máy (design 5.2, plan đã duyệt 2026-12-06).

## Ownership

- Hook, watcher, wrapper, launcher tự chạy normal mechanics. Git hook của agent chỉ còn `pre-push` ([Git hook](#git-hook)). Graphify `post-commit`/`post-checkout` là repository automation, không phải agent lifecycle hook.
- Agent hook là `scripts/tooling/pre-tool-guard.mjs`, nối ở `.claude/settings.json` (PC), `.agents/hooks.json` (Antigravity), `~/.claude/settings.json` do `cloud-setup.sh` ghi (cloud). Chặn gì, giới hạn biết trước: [hooks HK1](hooks.md#hk1-không-đọc-secret-không-in-token). Codex mở repo không có guard; `.codex/hooks.json` chỉ có hook ponytail [HK16](hooks.md#hk16-ponytail-luôn-ở-ultra).

## Cài đặt

Máy mới, repair, hoặc sau khi `main` đổi `tooling-versions.json`, chạy ở checkout chính:

```powershell
corepack enable
node scripts/tooling/setup.mjs            # thêm --skip-browsers khi browser engine đã có
node scripts/tooling/setup.mjs --check
```

`pnpm run setup`, `pnpm run setup:check` gọi cùng lệnh (`pnpm setup` không có `run` là lệnh riêng của pnpm).

| Nơi | Nội dung |
| --- | --- |
| `.claude/skills/`, `.claude/agents/`, `.claude/commands/`, `.claude/docs/`, `.claude/resources/`, `.claude/references/` | Skill, persona, lệnh và file tham chiếu của plugin, chép từ nguồn (Claude Code) |
| `.agents/skills/`, `.agents/agents/`, `.agents/docs/`, `.agents/resources/`, `.agents/references/` | Như trên cho Antigravity và Codex, trừ lệnh |
| `.mcp.json` | MCP `graphify`, `serena`, `chrome-devtools`, Cloudflare API (bật, tắt từng cái ở khối `mcp` của `tooling-versions.json`) |
| `.tooling/upstream/<nguồn>` | Bản clone từng nguồn skill ở commit ghim |
| `.tooling/uv-<bản>`, `.tooling/venv-graphify-<bản>`, `.tooling/uv-*`, `.tooling/serena/`, `.tooling/node/`, `.tooling/browsers/` | uv, Graphify, Serena, chrome-devtools-mcp, CLI `modern-web-guidance`, Impeccable CLI, Playwright browser |
| `.tooling/installed.json`, `.tooling/current.json`, `.tooling/update-status.json` | File đã cài và commit từng nguồn; đường dẫn Graphify cho script PowerShell; kết quả `--update` |

Mọi đường dẫn trên bị ignore. Ghi ngoài project chỉ: đăng nhập OAuth, cache package manager. Worktree do Claude Code tạo
trong `.claude/worktrees/` nạp skill, persona của checkout chính (thử TH-02 2026-12-06, ops#54); worktree tạo bằng
`git worktree add` thường thì không. Vì vậy `.worktreeinclude` không chép `.claude/skills/`, `.claude/agents/` (bản chép
chỉ trùng và lệch dần), chỉ chép `.claude/commands/` (chưa thử lệnh có nạp từ checkout chính không),
`.claude/resources/`, `.claude/docs/`, `.claude/references/` (persona, EGM gọi theo thư mục làm việc) và `.mcp.json`.

Nguồn skill là `repository_urls` trong `tooling-versions.json`; danh sách thứ mỗi nguồn góp (skill, persona, lệnh, chỉ
một phần như Cloudflare 7 skill, SEO) ở `scripts/tooling/setup/sources.mjs`. Commit cài là `adopted` trong
`tooling-skills.json` của nhánh `skills-state`, đọc bằng `git fetch origin skills-state` (có đăng nhập, chạy cả khi repo
private); nguồn nhánh đó chưa có thì dùng `SEED` của `scripts/ci/skill-bump.mjs`; không có cả hai thì cài fail. Bản
clone có sửa local thì dừng, không ghi đè.

`setup.mjs` chỉ sửa phần cơ học của file chép: đường dẫn EGM theo bố cục project (`../../` trong `SKILL.md`, `.claude/`
hay `.agents/` trong persona và tài liệu); giữ cờ `disable-model-invocation: true` sẵn có của 8
skill EGM; `i-have-adhd` tự gọi; persona giữ model của chính nó hoặc của phiên (không còn bảng routing, ops#81);
`npx -y modern-web-guidance@latest` thành CLI ghim trong `.tooling/node`; bỏ `hooks`, `mcpServers`, `lspServers`,
`permissionMode` trong frontmatter (còn sót, hay khóa cấp đầu viết kiểu không đọc được như escape `\u`, tag `!!`, khóa
`? `, anchor, alias, merge, cả mapping thụt lề, thì cài fail). Frontmatter đọc như Claude Code đọc
(`/^---\s*\n([\s\S]*?)---\s*\n?/`: dấu `---` đóng có thể nằm giữa dòng), cộng thêm BOM, dòng trống trước `---` mở; `--check`
đọc qua cùng hàm. Nguồn có link (symlink, junction) trong phần được chép thì cài fail, không chép theo link; mục chép (kể
cả thư mục gốc như `skills/`) phải nằm trong bản clone sau khi giải link; đường ghi, xóa trong `.claude/`, `.agents/`
đi qua link ra ngoài thư mục đó thì cài fail, không ghi gì. Giới hạn: chính bản clone hay `.claude/` là junction thì
theo junction đó. Hướng dẫn hành vi trong skill không sửa; rule repo ghi đè. Ponytail luôn ở `ultra` qua hook [HK16](hooks.md#hk16-ponytail-luôn-ở-ultra); `i-have-adhd` tự gọi. Không cài: skill
`egm-in-chat` (chỉ Codex), lệnh `/ship` (trùng cổng phát hành của repo). Ngân sách nạp sẵn của Antigravity 20k token
(byte frontmatter chia 4): vượt thì bớt skill theo `scripts/tooling/setup/budget.mjs`.

`--check` fail khi: skill thiếu hoặc thừa cờ tắt tự gọi; còn định nghĩa hook, MCP, LSP hay `permissionMode`; nguồn chưa
ghim hoặc bản clone lệch commit ghim; MCP không trả lời `initialize`; đường dẫn tương đối trong skill, persona gãy; CLI
`modern-web-guidance` lệch `--skill-version` của skill; rule ghi lệnh `/…` không có skill, lệnh nào cài; tên trùng skill
sẵn có của Claude Code; không liệt kê được skill Claude Code nạp (offline không chạy CLI `claude`, chỉ báo). Chỉ báo:
file trong thư mục cài mà `setup.mjs` không cài (ví dụ bản chép tay), link tới skill cùng nguồn không cài, skill, persona,
lệnh khai `allowed-tools` (mọi dạng: một dòng, danh sách, khóa có nháy); trùng tên ở
scope user, plugin hay marketplace còn đăng ký thuộc `setup.retired_marketplaces` (`egm`, `cloudflare`, `googlechrome`;
plugin `@synced` không tính) (`setup.user_duplicates` là `warn`; đổi `fail` sau khi xóa bộ cài cũ); `autoCompactWindow` khác
1.000.000, biến `CLAUDE_CODE_EFFORT_LEVEL`, `CLAUDE_CODE_SUBAGENT_MODEL_FORCE` (chỉ in tên). Skill, plugin Claude Code
thật sự nạp lấy từ `claude -p "/context" --tools "" --strict-mcp-config` (không tốn lượt model).

Graphify chạy qua `scripts/tooling/setup/graphify-mcp.mjs`: bật một watcher nền mỗi checkout rồi phục vụ MCP; script
PowerShell của Graphify (`common.ps1`) đọc đường dẫn ở `.tooling/current.json`; worktree đọc `.tooling` của checkout
chính (tìm qua `git rev-parse --git-common-dir`). Sau mỗi lần cài Graphify, `patch-graphify-query.ps1` vá lại package,
bản gốc lưu ở `.tooling/backups/`. uv cài bằng `pip install uv==<bản>`: pip không kiểm hash, chỉ dựa bản ghim; npm cài
với `--ignore-scripts` (không gói ghim nào cần script cài). `setup.mjs` cũng chạy `pnpm install --frozen-lockfile`, cài Playwright browser
vào `.tooling/browsers` và cài Git hook: Graphify (`graphify-git-hooks.ps1`) và [pre-push](#git-hook).
Watcher Graphify build lại graph khi code hoặc Markdown đổi; xem [graphify](graphify.md). Sau khi chạy
`setup.mjs` hoặc đổi persona, mở session mới để host nhận skill, MCP. Bản chép `~/.codex/tooling/bin/mcp.ps1` của
`global-mcp.ps1` cũ là wrapper dùng chung với PrintWork: không xóa khi chưa grep lại `E:PrintWork` (cửa sổ T22).

Modern Web Guidance (owner 2026-11-30) của nhóm Chrome: skill tự gọi đầu mọi việc HTML, CSS, JS phía client, tra hướng
dẫn web hiện đại qua CLI ghim. Baseline target của site: Baseline Widely available (mặc định của skill); dùng tính năng
mới hơn thì cần fallback và ghi trong spec sở hữu. Owner đặt mục tiêu khác thì ghi ở đây.

Không cài, có lý do:

- Lifecycle hook upstream (mode của ponytail, thay bằng hook riêng HK16; i-have-adhd; hook Impeccable; agent-skills
  `sdd-cache`, `simplify-ignore`, `session-start`): rule global cấm. Ngoại lệ owner 2026-12-13: graphify `hook-guard`
  và `serena-hooks` chạy qua [HK17, HK18](hooks.md#hk17-graphify-trước-khi-đọc-hoặc-tìm-thô).
- Nguồn `juliusbrussee/caveman` (22 skill chỉ chạy khi owner gọi, 3 persona `cavecrew-*`, một lệnh init, CLI,
  MCP): bỏ hẳn 2026-12-12 (owner "cắt tiếp", ops#88), thay quyết định 2026-10-31 giữ phần skill; không file nào trong
  repo dùng. Lần chạy `setup.mjs` kế tiếp xóa các file đã cài của nguồn này.
- Statusline ponytail.
- kie-models, kie-chat-agents đã bỏ khỏi bộ chuẩn (owner 2026-11-21): chỉ dùng kie.ai khi owner nêu tên ảnh.
- Bước per-repo (`graphify claude install`, build graph): ghi file vào repo, chạy khi repo cần.

`scripts/tooling/setup/backup.mjs` sao lưu cho cửa sổ xóa và cài lại (`create --paths <file> [--id]`, `verify <id>`,
`restore <id>`): chép từng đường dẫn kèm cỡ, sha256 vào `TruongThinh-Website-backup-<id>` cạnh checkout chính, bỏ file
bí mật (tên khớp `SECRET_FILE` của guard và tên, nội dung trông như token; danh sách đầy đủ trong script), ghi
`manifest.json`; `restore` kiểm sha256 và đường dẫn của mọi mục trước khi chép, một mục sai thì không chép gì.

## Cập nhật

`.github/workflows/skill-bump.yml` (`scripts/ci/skill-bump.mjs`, hằng ngày và `workflow_dispatch`) đọc HEAD
nhánh mặc định của từng repo qua GitHub API. HEAD khác `candidate` thì ghi candidate mới với ngày job thấy nó
(`candidate_seen`), không dùng ngày commit vì người push tự đặt được. Candidate đã chờ đủ 7 ngày được adopt khi
compare API báo nó `ahead`/`identical` so với `adopted` và vẫn nằm trong lịch sử HEAD (không bị force-push viết
lại); adopt chạy trước khi thay candidate để repo commit liên tục vẫn tiến. State nằm trên nhánh orphan
`skills-state` (chỉ một file `tooling-skills.json`), không trên `main`: job checkout nhánh đó, có thay đổi thì commit
và push bằng `GITHUB_TOKEN` (`contents: write`), không PR, không cần CI. Lần chạy đầu (`workflow_dispatch`) tạo nhánh
từ `SEED` trong `skill-bump.mjs`; nguồn thêm sau cũng bắt đầu từ `SEED` (một commit nhánh mặc định cũ ít nhất 7 ngày lúc
thêm).

`node scripts/tooling/setup.mjs --update` (chạy khi owner bảo hoặc khi CTA ghi): cài commit `adopted` mới, chạy
`--check`; fail thì cài lại commit cũ và ghi `.tooling/update-status.json` (`updated`, `current`, `rolled-back`; `failed`
khi chưa có bản cũ; `rollback-failed` kèm `rollbackError` khi cài lại bản cũ cũng lỗi). Tới PR đổi bản CLI, `--update`
ghim lại mọi nguồn cùng lúc theo `adopted`, chưa chọn từng nguồn. Runtime,
CLI đổi bản qua PR sửa `tooling-versions.json`; dependency của project, GitHub Actions qua Dependabot
(`.github/dependabot.yml`, `cooldown` 7 ngày; PR gộp như PR khác khi CI xanh).

Wrangler không cài thành dependency; `pnpm demo:wrangler` gọi bản pin qua `pnpm dlx` cho `pnpm deploy:demo`,
`pnpm release:site` ([phát hành demo](../designs/shared/static-release.md#r11-phát-hành-demo-cloudflare)), `pnpm cms:dev`, `pnpm token:*`
và job `deploy-admin` (admin Worker CMS từ `wrangler.toml`). `cjxl`, `djxl` libjxl 0.11.1 Linux x86_64
(`scripts/tooling/install-jxl.sh` cài vào `.tooling/libjxl/`, kiểm SHA-256 ghim) chỉ cần khi sinh JXL.

## Thread cloud

Thread cloud của Claude project không đọc máy local. Owner dán toàn bộ `scripts/tooling/cloud-setup.sh` vào ô **Setup
script** của environment (mỗi project một environment). Script chạy bằng root trước khi Claude Code khởi động, kết quả
được cache khoảng 7 ngày; repo có thể chưa clone lúc đó. Script ghi hook ở scope user của máy ảo
(`/root/.claude/settings.json`, lệnh `node "$CLAUDE_PROJECT_DIR/scripts/tooling/<hook>"`, thiếu file thì cảnh báo và cho
qua), đặt `core.hooksPath` global cho Git hook, và gọi `node <clone>/scripts/tooling/setup.mjs --cloud` khi đã có bản clone.

`setup.mjs --cloud` cài cùng bộ skill, persona, lệnh thành plugin scope user `~/.claude/skills/truongthinh-website/`
(đường dẫn EGM giữ `${CLAUDE_PLUGIN_ROOT}`), MCP `serena` và `chrome-devtools` trong `.mcp.json` của plugin đó (không cài
Graphify trên cloud), rồi ghi `.tooling/host.json` (`host: cloud`, MCP đã cài, có CLI `modern-web-guidance` hay không).
GitHub trên cloud
chỉ `gh api` REST (proxy chặn GraphQL nên `gh pr`, `gh issue` lỗi); repo site gắn vào Claude project.

## Hook phiên

Owner 2026-12-10 (ops#77): chỉ còn hook bảo vệ. `PreToolUse` chạy `scripts/tooling/pre-tool-guard.mjs` (secret, lịch sử
Git, tự gộp PR, ultracode); `SessionStart` in tổng quan backlog từ GitHub. Rule về hình thức, quy trình không có hook.
Danh sách đầy đủ, nguyên văn lời chặn: [hooks](hooks.md).

## Git hook

Hook `pre-push` viết bằng node (`scripts/tooling/hooks/pre-push.mjs`, HK7), không có `pre-commit`. `setup.mjs` cài vào
thư mục hook của clone, giữ hook Graphify; thread cloud dùng `core.hooksPath` global do `cloud-setup.sh` đặt. Các bước
chạy theo thứ tự:

1. `qa:docs` với `PR_BODY="(pre-push)"`: chưa có PR nên dòng `Card:` đọc từ commit message.
2. ESLint chỉ trên dòng đổi (`scripts/tooling/hooks/lint-changed.mjs`, dùng chung với job CI `lint-types`; `recommended`,
   không luật định dạng). Lỗi cũ ở dòng khác không chặn. Job `lint-types` thêm `tsc --noEmit` so lỗi mới với merge-base
   (`scripts/ci/type-diff.mjs`).

Tổng thời gian 8 phút. Thiếu script hay dependency (nhánh cũ): cảnh báo kèm lệnh sửa (merge `main`, `pnpm install`),
thoát 0. Agent chạy `git push` với thời gian chờ lệnh 600.000 ms, vì mặc định 2 phút giết hook giữa chừng.

## Browser QA trên cloud

Cloud environment cho phép `cdn.playwright.dev`,
`playwright.download.prss.microsoft.com` và `cdn.jsdelivr.net` (owner mở
04/10). Mỗi session mới cài engine vào cache user, không ghi vào repo:

```bash
PLAYWRIGHT_BROWSERS_PATH=$HOME/.cache/ms-playwright pnpm exec playwright install --with-deps firefox webkit chromium
```

Từ khi font và vendor tự host (PR #53), page test chỉ gọi origin local nên cả
Chromium, Firefox và WebKit chạy runner trực tiếp, không cần preload hay quyền
riêng:

```bash
PLAYWRIGHT_BROWSERS_PATH=$HOME/.cache/ms-playwright LAYOUT_ENGINES=firefox node tests/site/mobile-layout-parity.e2e.mjs --scope all
```

## Impeccable

Impeccable CLI cài trong `.tooling/node` (bản ghim, gồm engine binary theo platform qua optional dependency); gọi
`node .tooling/node/node_modules/impeccable/cli/bin/cli.js` với verb `context`, `doctor`, `detect`. pnpm 12 dùng `--no-frozen-lockfile` khi cập nhật dependency; project/CI
vẫn frozen.

## MCP

| MCP | Policy | Mục đích |
| --- | --- | --- |
| Graphify | required | Architecture, relationship, project-content graph |
| Serena | required | Declaration, reference, diagnostics trên working tree |
| Chrome DevTools | required | Debug browser không cửa sổ (`--headless`); QA gate vẫn là Playwright và CDP script |
| Cloudflare API | tùy chọn (`mcp.cloudflare.enabled`) | Đọc tài nguyên Cloudflare; owner đăng nhập OAuth, chỉ tick quyền đọc |

Graphify là STDIO MCP host launch mỗi session; launcher giữ thêm một watcher nền cho mỗi repo ([graphify](graphify.md)).
Owner chốt 2026-10-31: ba MCP trên là bộ chuẩn cho mọi project, thay quyết định gỡ ngày 2026-10-19.
QA browser vẫn chạy bằng Playwright và CDP script; Chrome không được cướp focus trên PC.
Chromium của Playwright 1.64.1 (bản 153) chỉ giải mã JPEG XL khi bật cờ `JXLImageFormat`; `patches/playwright-core@1.64.1.patch`
(pnpm `patchedDependencies`) thêm cờ vào switch mặc định. Nâng Playwright thì bỏ phần cờ nếu Chromium mới đã bật JXL sẵn.
Patch cũng mặc định `serviceWorkers: "block"`: Service Worker chặn `page.route` và CDP Fetch; site không còn đăng ký
([tải theo nấc R3](../designs/site/progressive-loading.md#r3-ảnh-chỉ-hiện-khi-tải-xong)) nhưng phần này giữ khi nâng Playwright.

## Stack AI và media

Owner chốt 2026-10-18. Công cụ tạo ảnh, video, nhạc và rule dùng nằm ở
[Tạo và chấm media AI](agent-rule-ad-images.md#công-cụ). AI agent của thread theo thứ tự fallback (CMS hiện chưa gọi AI, owner 2026-12-05 cho phép về sau, chờ design ops#50; [CMS](../designs/cms/cms.md) mục "Bối cảnh và phương án"): Claude chính chủ, ChatGPT chính chủ, Claude
trên kie.ai, ChatGPT trên kie.ai. Không ghi API key vào file trong repo, log, prompt hay
Library; chỗ lưu key theo [API key](#api-key).

## API key

Quy ước owner chốt 2026-10-18:

- Repo secret GitHub (Settings, Secrets and variables, Actions) là nơi lưu gốc mọi API key,
  mỗi key một tên viết hoa: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `KIE_API_KEY`,
  `RUNNINGHUB_API_KEY`.
- Repo secret chỉ workflow GitHub Actions đọc được. Máy chạy script ngoài Actions giữ bản sao
  cùng tên: PC là biến môi trường user (owner tự thêm qua "Edit environment variables for your
  account"), cloud là secret của cloud environment. Đổi key thì sửa repo secret trước, rồi bản sao.
- Script đọc key từ biến môi trường cùng tên. Agent không in, ghi log, commit hay chép giá trị
  key, không nhờ owner dán key vào chat; owner tự nhập key ở mọi nơi.

## Chú thích thuật ngữ

- **Scope project**: cài trong thư mục project; **scope user**: thư mục người dùng mà mọi project thấy.
- **Project-local**: chỉ thuộc repository hiện tại.
- **STDIO MCP**: MCP server giao tiếp qua standard input/output.
- **Pin**: version, commit hoặc hash bị khóa để tái lập.
- **`--check`**: lệnh kiểm kết quả cài của `setup.mjs`.
- **Automation**: hook, watcher, wrapper hoặc launcher tự chạy mechanics.
- **Host agent**: Claude Code, Antigravity hoặc Codex.
- **Setup script**: Bash script của cloud environment, chạy trước khi Claude Code khởi động.
- **Skills-directory plugin**: thư mục plugin trong `~/.claude/skills/`, tự nạp mọi session.
- **Adopted**: commit nguồn skill đã chờ đủ 7 ngày, được phép cài.
- **Repo secret**: biến bí mật lưu trong GitHub repository, chỉ workflow GitHub Actions đọc được.
