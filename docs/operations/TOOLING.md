# Agent tooling

Repository chứa policy, wrapper, test và watcher của project; không vendor skill.
Runtime agent package nằm ở user scope; Claude Code và Codex dùng chung một stack trong
mọi workspace. Stack tự cập nhật (owner 2026-11-30): cài bản phát hành và commit mới nhất đã cũ ít nhất
7 ngày (độ trễ chống supply-chain), cập nhật hằng ngày; chỉ runtime `jq`, `libjxl` ghim SHA-256 trong
`tooling-versions.json`.

## Ownership

- [Scripts map](agent-rule-scripts.md) là canonical ownership/fallback. Rule chỉ nêu trigger/boundary.
- Hook, watcher, wrapper, launcher tự chạy normal mechanics. Git `pre-commit`/`pre-push` chạy `claude -p /ponytail-review` mức ultra, read-only trên diff code (bỏ qua `*.md`), chặn khi đề xuất cắt hơn 20 dòng hoặc review lỗi. Graphify `post-commit`/`post-checkout` là repository automation, không phải agent lifecycle hook.
- Agent hook là `scripts/tooling/pre-tool-guard.mjs` (secret guard owner 2026-11-21; thêm [hook phiên](#hook-phiên) owner 2026-11-30, Mức 4): chặn đọc `.env`, `.dev.vars`, keytab, khóa riêng và force-push, `reset --hard`, `--no-verify`. Nối ở `.claude/settings.json` (PC), `.agents/hooks.json` (Antigravity), `~/.claude/settings.json` do `cloud-setup.sh` ghi (cloud). Guard là lớp phụ; check secret của `qa:docs` mới là gate. Antigravity (probe `agy` 1.5.25, 2026-12-05): chạy lệnh hook từ thư mục `.agents/` nên lệnh là `node ../scripts/...`; guard không khởi động được thì tool vẫn chạy; matcher gồm `run_command` và ba tool file `read_file`, `write_file`, `edit_file` (tham số `Path`); `call_mcp_tool`, `mcp_*`, `read_resource`, `generate_image` không đi qua guard (ops#39), nên chưa nối MCP đọc được file vào Antigravity khi chưa phủ; mới probe CLI, chưa probe IDE, app. Codex bật `features.hooks = true` (owner 2026-11-30, ops#9; `bootstrap.ps1` ghi, doctor kiểm) và chạy guard qua `.codex/hooks.json` với `--codex`: chỉ tool `Bash` (nội dung `apply_patch` nhắc tên file secret sẽ bị chặn nhầm), không ghi phiên, không nhận lời nhắc JSON (Codex coi output có trường không hỗ trợ là hook lỗi và vẫn cho tool chạy). Lệnh hook gọi guard theo `git rev-parse --show-toplevel` vì Codex chạy hook ở thư mục phiên; guard không tìm thấy thì Codex cũng cho tool chạy. Codex chỉ nạp hook của project đã trust và hỏi trust lại khi hook đổi: đọc `.codex/hooks.json` trước khi trust, không dùng `--dangerously-bypass-hook-trust`. Skill đến từ plugin ở user scope (HEAD nhánh mặc định) (cloud: `cloud-setup.sh`, local: `local-setup.ps1`), repo không vendor skill; không persona, MCP definition project-local. Không tạo/sửa hook, helper ngoài approved tooling repair.

## Phiên bản

Owner đổi 2026-11-30 ([ops#5](https://github.com/advertruongthinh-code/TruongThinhWebsite-ops/issues/5)): bỏ chính sách ghim mọi version.

| Scope | Nội dung | Cập nhật |
| --- | --- | --- |
| User global | Graphify, Serena, chrome-devtools-mcp, uv, Impeccable CLI, skill plugin (gồm EGM), jq, native persona | Bản mới nhất cũ ít nhất 7 ngày; `update-tools.ps1` cập nhật hằng ngày ([Doctor và update](#doctor-và-update)); jq ghim SHA-256 |
| Project | pnpm (`packageManager`), Playwright, browser engine, static Node preview, `.graphifyignore`, Git hook, watcher và policy | `package.json`, `pnpm-lock.yaml` qua Dependabot (`cooldown` 7 ngày) |
| Encode ảnh | `cjxl`, `djxl` libjxl 0.11.1 Linux x86_64 (`scripts/tooling/install-jxl.sh` cài vào `.tooling/libjxl/`, kiểm SHA-256 ghim; chỉ cần khi sinh JXL) |

Năm plugin skill (agent-skills, caveman, ponytail, impeccable, i-have-adhd) cài
đúng commit `adopted` trong `tooling-skills.json` của nhánh `skills-state` (đọc qua `skills_state_url`,
raw.githubusercontent.com, timeout 30 giây), không fallback về HEAD; không đọc được thì local giữ checkout hiện tại,
cloud không link plugin, cả hai ghi log. Nguồn là `repository_urls`, `skills_state_url` trong `tooling-versions.json`
(`local-setup.ps1` đọc hai field này, `cloud-setup.sh` chép lại vì được dán trước khi có repo,
`tests/tooling/plugin-setup-sync.test.mjs` giữ hai bên khớp).

Workflow `.github/workflows/skill-bump.yml` (`scripts/ci/skill-bump.mjs`, hằng ngày và `workflow_dispatch`) đọc HEAD
nhánh mặc định của từng repo qua GitHub API. HEAD khác `candidate` thì ghi candidate mới với ngày job thấy nó
(`candidate_seen`), không dùng ngày commit vì người push tự đặt được. Candidate đã chờ đủ 7 ngày được adopt khi
compare API báo nó `ahead`/`identical` so với `adopted` và vẫn nằm trong lịch sử HEAD (không bị force-push viết
lại); adopt chạy trước khi thay candidate để repo commit liên tục vẫn tiến. State nằm trên nhánh orphan
`skills-state` (chỉ một file `tooling-skills.json`), không trên `main`: job checkout nhánh đó, có thay đổi thì commit
và push bằng `GITHUB_TOKEN` (`contents: write`), không PR, không cần CI. Lần chạy đầu (`workflow_dispatch`) tạo nhánh
từ `SEED` trong `skill-bump.mjs`, là các commit `main` đã ghim trước khi bỏ chính sách ghim. Ponytail bắt buộc `ultra`; skill caveman
chỉ chạy khi user gọi; `i-have-adhd` tự gọi.

Wrangler không cài thành dependency; `pnpm demo:wrangler` gọi bản pin qua `pnpm dlx` cho `pnpm deploy:demo`,
`pnpm release:site` ([phát hành demo](../specs/static-release.md#r11-phát-hành-demo-cloudflare)), `pnpm cms:dev`, `pnpm token:*`
và job `deploy-admin` (admin Worker CMS từ `wrangler.toml`).

## Path user-global

```text
~/.claude/skills/<plugin>  năm plugin skill (junction tới ~/.claude/agent-tools/src)
~/.agents/skills/          skill Codex (Codex tự cài khi cần; bootstrap chỉ giữ graphify)
~/.codex/agents/           bốn native persona review (Codex)
~/.codex/tooling/          Python, Node, jq, source, log, wrapper, backups/
~/.codex/config.toml       MCP global Codex và policy tắt hook
~/.codex/AGENTS.md         rule global ADHD, Ponytail ultra, Caveman chỉ khi user gọi
~/.claude/CLAUDE.md        import @~/.codex/AGENTS.md
~/.claude/agents/*.md      bốn persona review, chép từ ~/.codex/agents/*.toml
~/.claude.json             MCP user scope Claude: graphify, serena, chrome-devtools qua wrapper
```

Bootstrap gọi `local-setup.ps1` cho skill Claude. Persona Claude
là bản chép tay; đổi persona Codex thì chép lại. `global-mcp.ps1` (chép thành `mcp.ps1`)
chạy Graphify, Serena, Chrome DevTools MCP trên PC; đây là wrapper dùng chung với PrintWork, sửa thì giữ đủ ba service.

## Machine mới hoặc repair

```powershell
corepack enable
pnpm install --frozen-lockfile
pnpm tooling:bootstrap
```

Bootstrap backup managed config, verify repository commit và package version,
install global stack, project browser dependency, Graphify Git hook, Ponytail
review gate rồi chạy doctor. `-SkipBrowsers` chỉ khi
browser engine đã verify. Backup ở `~/.codex/tooling/backups/`; receipt ở
`.tooling/state/`.

## Claude Code: skill

Một nguồn skill duy nhất: năm plugin, cùng quy tắc ở mọi nơi (bỏ hook và MCP, caveman
chỉ user gọi, `i-have-adhd` tự gọi). Cloud cài bằng `cloud-setup.sh` (mục dưới),
máy local bằng `pwsh -NoProfile -File scripts/tooling/local-setup.ps1` (một lần mỗi
máy, restart Claude Code; `bootstrap.ps1` cũng gọi script này). Repo không còn
`.claude/skills`.
Trên Linux/cloud không có PowerShell: Graphify chạy qua
`scripts/tooling/invoke-graphify.sh`, tự cài Graphify (bản cũ ít nhất 7 ngày) lần đầu.

## Claude Code: cloud environment

Cloud session không đọc máy local, nên global stack cài qua setup script của
environment `Default` tại claude.ai/code. Nguồn chuẩn là
`scripts/tooling/cloud-setup.sh`; owner dán toàn bộ file vào ô **Setup script**.
Script chạy bằng root trước khi Claude Code khởi động; kết quả được cache
khoảng 7 ngày, nên áp dụng cho mọi cloud session, mọi repo.

Cơ chế: cloud chỉ có skill, command, agent, MCP và secret guard ở trên. Mỗi plugin là skills-directory plugin
`~/.claude/skills/<tên>`, symlink tới checkout commit `adopted` (đọc `tooling-skills.json` trên nhánh `skills-state`
qua raw.githubusercontent.com) trong `/opt/agent-tools/src`; script xóa `hooks/hooks.json`, `.mcp.json`, `.lsp.json`,
khóa `hooks`, `mcpServers`, `lspServers` của manifest và cùng các khóa đó trong frontmatter Markdown (khóa trần hay
có nháy, block hay flow, sau BOM) ngay trong checkout, rồi quét lại cùng danh sách: còn định nghĩa thì cloud ghi
`FAIL` và không link plugin đó (session vẫn chạy), local `throw`. Frontmatter flow một dòng
(`{name: x, hooks: ...}`) không gỡ được, chỉ bị phát hiện và chặn. Impeccable `engine-probe` chỉ chạy sau bước gỡ.
Cùng một đoạn script cho lần cài đầu và lần cập nhật hằng ngày. Sửa ngay trong checkout vì thư mục bọc bằng
symlink từng phần bị Claude Code từ chối ("Path escapes plugin directory"). Claude Code nạp
plugin dạng này mọi session, không cần `settings.json` (docs cloud ghi user
settings "not read"). Plugin local `cloud-stack` chỉ giữ MCP. Rule global ghi
vào `~/.claude/CLAUDE.md` của VM, chép nguyên khối `codex:global-stack` trong
`bootstrap.ps1`; đổi một bên thì đổi cả hai. CI chạy
`tests/tooling/global-rules-sync.test.mjs`: fail khi hai khối lệch nhau hoặc
pattern trong `doctor.ps1` không còn khớp khối đó. ADHD tự gọi, Ponytail ultra luôn bật,
Caveman chỉ chạy khi user gọi; bật qua rule này như local, không qua hook.

| Tool | Cài trên cloud |
| --- | --- |
| agent-skills | Plugin: 25 skill, 9 command, 4 agent, references |
| caveman | Plugin: 22 skill (chỉ user gọi, `disable-model-invocation: true`), 3 agent, `/caveman-init`; không cài CLI và MCP |
| ponytail | Plugin: 6 skill (bản 5 bỏ MCP `ponytail`) |
| impeccable | Plugin: skill, 4 agent; engine cache theo checkout, CLI npm `@latest` |
| i-have-adhd | Plugin: skill, tự gọi (script bỏ `disable-model-invocation`, giống override repo) |
| graphify | `graphifyy[all]` (`uv tool install -U`), skill global, MCP `graphify` |
| serena | `serena-agent` (`uv tool install -U`), MCP `serena`, context `claude-code` |
| chrome-devtools | `chrome-devtools-mcp@latest`, MCP `chrome-devtools`, không cửa sổ |
| find-skills | Skill thường trong `~/.claude/skills`. kie-models, kie-chat-agents đã bỏ khỏi bộ chuẩn (owner 2026-11-21): chỉ dùng kie.ai khi owner nêu tên ảnh |

Script cài bản mới nhất cũ ít nhất 7 ngày (`uv --exclude-newer`, `npm --before`) mỗi lần environment build
lại cache; marketplace trong `settings.json` được bật `autoUpdate`. Đổi script thì dán lại, cache tự build lại.

Không cài, có lý do:

- Mọi lifecycle hook upstream (mode của caveman, ponytail, i-have-adhd; hook
  Impeccable; graphify `hook-guard`; agent-skills `sdd-cache`,
  `simplify-ignore`, `session-start`): rule global cấm.
- CLI `@caveman-ai/cli` và MCP `caveman`, `caveman-browse`, `cavemem`: owner chốt 2026-10-31 chỉ giữ skill, PC và cloud như nhau; `caveman-learn` vì vậy không chạy được phần `caveman mem`.
- `caveman enable`/`caveman claude`: đổi `ANTHROPIC_BASE_URL` sang proxy
  local, làm hỏng session cloud.
- Statusline caveman/ponytail: app cloud không hiển thị status line terminal.
- `caveman-shrink` cần upstream MCP cụ thể. `caveman-cloud` cần login, đang
  đóng beta. `caveman-delegate` opt-in.
- Bước per-repo (`graphify claude install`, `graphify hook install`, build graph,
  `caveman-init`): ghi file vào repo, chạy khi repo cần.
- Git hook `ponytail-git-hooks.ps1`, `graphify-git-hooks.ps1`: cần PowerShell,
  không có trên cloud. Agent cloud chạy `ponytail-review` thủ công trước commit.

Kiểm tra trong session mới: `/opt/agent-tools/setup.log` có dòng `OK`/`FAIL`;
`claude plugin list` liệt kê sáu plugin `@skills-dir`. Script đổi thì owner dán lại vào environment.

## Hook phiên

Owner 2026-11-30 (Mức 4, plan ops#9): guard ghi theo phiên vào `.tmp/hooks/<session_id>.json` khi agent gọi
`mcp__graphify__*`, `mcp__serena__*` (tra cứu, không tính lệnh sửa của Serena) và `Agent` với vai review
(`code-reviewer`, `test-engineer`, `security-auditor`, `web-performance-auditor`, `ponytail-review`; ghi commit HEAD lúc gọi).
Sửa source `src/**/*.{js,mjs,cjs,ts,tsx,css,html}` khi phiên chưa tra cả Graphify lẫn Serena: guard cho qua và nhắc
agent qua `additionalContext`. Thiếu `graphify-out/` hay `.serena/` thì không nhắc phần đó. Tuần đầu chỉ nhắc (owner
2026-11-30: nhắc trước, chặn sau 1 tuần); mỗi lần nhắc ghi `.tmp/hooks/reminders.log` để đếm báo nhầm trước khi
chuyển sang chặn (ops#9 PR3f). Lỗi khi ghi phiên chỉ bỏ lời nhắc, không chặn tool.
Gọi `Agent` đọc code (Explore, Plan, general-purpose, `claude`, egm, cavecrew, vai review) mà `prompt` không chứa cả
`graphify` lẫn `serena`: guard nhắc thêm dòng đó vào brief (log loại `agent-brief`, ops#33); `fork` và agent chỉ đọc
docs được miễn.

Stop gate `scripts/tooling/stop-gate.mjs` (hook `Stop` trong `.claude/settings.json`; cloud dùng chung file này vì phiên
chạy trong checkout của repo) đọc tin cuối của agent và bản ghi phiên: emoji, khối thô trên 45 dòng, báo cáo trên
3200 ký tự (không tính emoji trong khối code trích), và sửa source sau lần review gần nhất (mỗi đợt sửa nhắc một lần). Cũng chỉ nhắc: owner thấy qua `systemMessage`, mỗi lần ghi
`reminders.log`; không chạy khi `stop_hook_active` để tránh vòng lặp. Không có luật "báo xong khi chưa review" vì lượt
thường kết thúc khi reviewer còn chạy nền; gate PR (`Kiểm độc lập`) vẫn là chỗ chặn.
Guard chỉ thấy tool sửa, nên sửa `src/` bằng Python, sed hay PowerShell qua shell lọt qua (ops#33). Stop gate đọc Git
trong `cwd` của phiên (worktree, không phải `CLAUDE_PROJECT_DIR`): file source đổi so với `merge-base HEAD origin/main`,
gồm file chưa commit và untracked. Có file mà phiên chưa tra Graphify/Serena hoặc chưa gọi reviewer nào thì nhắc, log
loại `stop-lookup`, mỗi tập file nhắc một lần. Git lỗi hoặc quá 3 giây thì bỏ luật này.
Dòng `Dùng:` (owner 2026-12-01, ops#33) nêu mọi skill, MCP, plugin, extension, subagent, tool built-in đã gọi. Stop gate đọc `transcript_path`, lấy mọi `tool_use` sau tin user cuối (skill
theo tên, subagent theo `subagent_type`, MCP theo server; bỏ `ToolSearch` và `mcp__ccd_*` của app) và nhắc khi reply
thiếu dòng `Dùng:` hay thiếu tên (log `stop-tools`). Hook `SubagentStop` chạy cùng script trên `agent_transcript_path`,
chỉ kiểm luật này. Brief subagent thiếu chữ `Dùng:` thì guard nhắc như trên.

## Git hook trên app desktop

- App desktop của owner chạy qua provider KIE.ai và đặt `ANTHROPIC_BASE_URL`, `CLAUDE_CODE_PROVIDER_MANAGED_BY_HOST` cho shell con; CLI trong hook kế thừa nên báo "Not logged in". Chạy `git commit`/`git push` với `env -u` các biến đó để hook dùng phiên claude.ai của CLI.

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

## Doctor và update

```powershell
pnpm tooling:doctor
pwsh -NoProfile -ExecutionPolicy Bypass -File scripts/tooling/doctor.ps1 -Mcp
pwsh -NoProfile -ExecutionPolicy Bypass -File scripts/tooling/update-tools.ps1
```

Doctor chỉ diagnose issue đã report. `update-tools.ps1` tự cập nhật stack user-global, mọi package và commit
cũ ít nhất 7 ngày (`Get-ToolCutoff` trong `common.ps1`): `uv pip` nâng `graphifyy[all]` trong Python global với
`--exclude-newer` rồi chạy lại `patch-graphify-query.ps1` (patch sửa package đã cài); `uv tool upgrade` riêng
`graphifyy`, `serena-agent` nếu có. Không chạy `uv self update` (không có độ trễ): uv chỉ được nâng khi chạy
`bootstrap.ps1`;
`pnpm update --latest` với `minimum-release-age` trong Node global (danh sách package là `package.json` do
bootstrap ghi, hiện là Impeccable CLI); `local-setup.ps1 -SkillsOnly` (cài `adopted` đọc từ nhánh `skills-state`); `claude plugin marketplace update` từng
marketplace đã biết; `winget upgrade --id GitHub.cli` khi gh cài qua winget. Thiếu command thì bỏ qua bước;
bước lỗi ghi log rồi chạy tiếp; exit khác 0 chỉ khi mọi bước lỗi. Log ở `.tooling/state/update-tools.log`
(xoay vòng ở 1 MB, gồm SHA cũ, mới của từng repo skill). `local-setup.ps1` đăng ký Scheduled Task hằng ngày
"TruongThinh tool update" (09:00, `StartWhenAvailable` chạy bù khi máy tắt lúc đó), trỏ vào checkout chính
(cha của `git rev-parse --git-common-dir`); chạy từ worktree phụ thì bỏ qua bước đăng ký. Fetch skill lỗi thì
giữ checkout cũ: script fetch commit `adopted` trước, chỉ reset khi fetch thành công.

Rủi ro còn lại: plugin cài qua marketplace có `autoUpdate` (`cloudflare`, `egm`) do Claude Code tự cập nhật,
không qua bước gỡ hook, MCP và không có độ trễ 7 ngày; hook hay MCP mới của upstream chạy ngay ở phiên sau.
`winget` và `claude plugin marketplace update` cũng không có độ trễ.

Plugin marketplace chỉ có skill (`marketplace_plugins` trong `tooling-versions.json`, `local-setup.ps1` cài cho Claude Code
và Codex, `cloud-setup.sh` cài cho Claude Code; test giữ hai danh sách khớp): Modern Web Guidance
(`modern-web-guidance@googlechrome`, owner 2026-11-30) của nhóm Chrome. Skill tự gọi đầu mọi việc HTML, CSS, JS phía
client, tra hướng dẫn web hiện đại qua `npx modern-web-guidance@latest`. Baseline target của site: Baseline Widely
available (mặc định của skill); dùng tính năng mới hơn thì cần fallback và ghi trong spec sở hữu. Owner đặt mục tiêu
khác thì ghi ở đây. Plugin không có hook, MCP; vẫn tính vào rủi ro marketplace ở trên.
Dependabot (`.github/dependabot.yml`) mở PR hằng tuần cho GitHub Actions và npm (gộp minor, patch), chỉ đề
xuất bản cũ ít nhất 7 ngày (`cooldown`); Automerge gộp khi CI xanh.
Sau khi đổi global config hoặc persona, start session mới để host nhận MCP.

Watcher Graphify là monitoring tùy chọn; xem
[graphify](graphify.md) và [scripts map](agent-rule-scripts.md).

## Impeccable

Impeccable 4 dùng engine binary; global Node bootstrap phải cài optional
dependency theo platform, không dùng `--no-optional`. Windows gọi
`%USERPROFILE%\.agents\skills\impeccable\scripts\impeccable.cmd` với verb
`context`, `doctor`, `detect` (khi nào chạy detect: [scripts map](agent-rule-scripts.md#ownership)). pnpm 12
dùng `--no-frozen-lockfile` khi cập nhật dependency; project/CI vẫn frozen.

## MCP

| MCP | Policy | Mục đích |
| --- | --- | --- |
| Graphify | required | Architecture, relationship, project-content graph |
| Serena | required | Declaration, reference, diagnostics trên working tree |
| Chrome DevTools | required | Debug browser không cửa sổ; QA gate vẫn là Playwright và CDP script |

Graphify là STDIO MCP host launch mỗi session; launcher giữ thêm một watcher nền cho mỗi repo ([graphify](graphify.md)).
Owner chốt 2026-10-31: ba MCP trên là bộ chuẩn cho mọi project, thay quyết định gỡ ngày 2026-10-19.
QA browser vẫn chạy bằng Playwright và CDP script; Chrome không được cướp focus trên PC.
Chromium của Playwright 1.64.1 (bản 153) chỉ giải mã JPEG XL khi bật cờ `JXLImageFormat`; `patches/playwright-core@1.64.1.patch`
(pnpm `patchedDependencies`) thêm cờ vào switch mặc định. Nâng Playwright thì bỏ phần cờ nếu Chromium mới đã bật JXL sẵn.
Patch cũng mặc định `serviceWorkers: "block"`: Service Worker chặn `page.route` và CDP Fetch; site không còn đăng ký
([tải theo nấc R3](../specs/progressive-loading.md#r3-ảnh-chỉ-hiện-khi-tải-xong)) nhưng phần này giữ khi nâng Playwright.

## Stack AI và media

Owner chốt 2026-10-18. Công cụ tạo ảnh, video, nhạc và rule dùng nằm ở
[Tạo và chấm media AI](agent-rule-ad-images.md#công-cụ). AI agent theo thứ tự fallback (CMS không có AI agent, [CMS](../specs/cms.md) mục "Bối cảnh và phương án"): Claude chính chủ, ChatGPT chính chủ, Claude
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

- **User-global**: cài một lần ở user scope để dùng cho nhiều repository.
- **Project-local**: chỉ thuộc repository hiện tại.
- **STDIO MCP**: MCP server giao tiếp qua standard input/output.
- **Pin**: version hoặc hash bị khóa để tái lập; ở đây chỉ còn runtime `jq`, `libjxl`.
- **Doctor**: lệnh health check của tooling.
- **Automation**: hook, watcher, wrapper hoặc launcher tự chạy mechanics.
- **Junction**: liên kết thư mục Windows, hai path cùng trỏ một nội dung.
- **Host agent**: Claude Code hoặc Codex.
- **Setup script**: Bash script của cloud environment, chạy trước khi Claude Code khởi động.
- **Skills-directory plugin**: thư mục plugin trong `~/.claude/skills/`, tự nạp mọi session.
- **Always-on**: mode tự bật đầu session qua hook, không cần gõ lệnh.
- **Repo secret**: biến bí mật lưu trong GitHub repository, chỉ workflow GitHub Actions đọc được.
