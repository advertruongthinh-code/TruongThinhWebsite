# Rule của các hook

Mỗi hook cưỡng chế một rule trong [AGENTS.md](../../AGENTS.md) hoặc module rule; mã `HKn` đi cùng rule đó. Mỗi lời chặn hoặc nhắc có một dòng ở đây: đoạn đầu nguyên văn, chặn gì, làm thế nào cho đúng. Mọi lời chặn, nhắc kết thúc bằng `docs/operations/hooks.md#HKn`. Thêm hoặc đổi hook thì sửa dòng ở đây trong cùng PR; `tests/tooling/hooks-doc.test.mjs` đỏ khi một đoạn đầu viết sẵn trong script hook không có dòng ở đây.

## Nơi đăng ký

| Nơi | Hook | Đăng ký ở |
| --- | --- | --- |
| Claude Code trên PC, thread local | HK1-HK6, HK8-HK12, HK13, HK14 | `.claude/settings.json`: `PreToolUse` (`pre-tool-guard.mjs`), `PostToolUse` và `PostToolUseFailure` (`hooks/post-tool.mjs`), `UserPromptSubmit` (`hooks/prompt.mjs`), `SessionStart` và `SubagentStart` (`hooks/session-start.mjs`), `Stop` và `SubagentStop` (`stop-gate.mjs`) |
| Git trên PC | HK7 | `pre-push` trong thư mục hook chung của clone, do `node scripts/tooling/setup.mjs` cài (`hooks/install.mjs`); chạy `scripts/tooling/hooks/pre-push.mjs` của chính nhánh đang push; nhánh chưa có file thì in `pre-push: ... is not in this branch yet` và cho qua |
| Antigravity | HK1-HK3 | `.agents/hooks.json`: `run_command`, `read_file`, `write_file`, `edit_file`, `call_mcp_tool`, `mcp_*`, `list_resources`, `read_resource`, `invoke_subagent`, `define_subagent`, `generate_image` |
| Thread cloud | như PC, HK7 qua `core.hooksPath` | `scripts/tooling/cloud-setup.sh` ghi cùng bảng hook vào `~/.claude/settings.json` mức user; clone thiếu script thì in `cloud-setup: scripts/tooling/<file> missing in this clone` và cho qua. Đổi bảng hook thì owner dán lại script vào environment |

Biến `TT_NESTED_REVIEW=1` (lần gọi `claude -p` lồng của HK7) tắt HK5, HK10; HK1, HK2 vẫn chạy.

## HK1: không đọc secret, không in token

Hook `PreToolUse` của `scripts/tooling/pre-tool-guard.mjs`. Đọc tên file trong lệnh và đường dẫn của tool đọc, sửa, tìm.

| Đoạn chặn | Chặn gì | Làm đúng |
| --- | --- | --- |
| `Blocked HK1 secret: the command names a secret file` | Lệnh nhắc `.env`, `.dev.vars`, keytab, khóa riêng, token bootstrap, file đăng nhập, thư mục sao lưu tool | Không đọc; cần giá trị thì hỏi owner |
| `Blocked HK1 secret: the command names a file by an 8.3 short name` | Tên ngắn 8.3 (`CREDEN~1.JSO`) che tên file bí mật | Dùng đường dẫn dài |
| `Blocked HK1 secret: secret files are never read by agents` | Tool đọc, sửa, tìm trỏ vào file bí mật | Không đọc |
| `Blocked HK1 secret: an NTFS stream or 8.3 short name can hide a secret file name` | Đường dẫn có stream NTFS hoặc tên ngắn | Dùng đường dẫn dài |
| `Blocked HK1 secret: a search over a home, credential or root folder can print secret files` | Grep, Glob ở thư mục home, thư mục đăng nhập, gốc ổ | Tìm trong thư mục project |
| `Blocked HK1 token: the command prints the GitHub token or a stored credential` | `gh auth token`, `gh auth git-credential`, `gh auth status` có `-t` (kể cả trong cụm cờ) hoặc `--show-token`, `git credential fill`/`get`, chữ `oauth_token`, `printenv GH_TOKEN`/`GITHUB_TOKEN`, `$GH_TOKEN` | `gh auth status` không cờ |
| `Blocked HK1 guard: the command or path is longer than the guard checks in time` | Lệnh và đường dẫn quá 65.536 ký tự | Ghi nội dung dài ra file, truyền đường dẫn |

## HK2: không phá lịch sử Git, không tắt Git hook

Cùng hook. Đọc `git` theo subcommand sau các cờ chung (`-C`, `-c key=value`, `--no-pager`), nên thứ tự cờ, cụm cờ (`-uf`), cờ viết tắt (`--har`, `--forc`, `--no-veri`) và lệnh lồng trong `bash -c '...'` không che được. Chữ trong ngoặc chỉ được đọc như lệnh khi đứng sau một trình chạy lệnh (`bash`, `sh`, `zsh`, `pwsh`, `powershell`, `cmd`, `ssh`, `eval`, `iex`, `Invoke-Expression`, `sudo`, `env`, `xargs`, `wsl` và tương tự); thân heredoc là chữ, trừ khi lệnh có một trình chạy lệnh ở bất kỳ đâu (`| bash`, `( ... ) | sh`, `source`, `.`); `push --dry-run`, `push -n` không phải push.

| Đoạn chặn | Chặn gì | Làm đúng |
| --- | --- | --- |
| `Blocked HK2 git: --no-verify skips the Git hooks` | `--no-verify` ở mọi lệnh | Sửa lỗi hook báo rồi chạy lại |
| `Blocked HK2 git: commit -n skips the Git hooks` | `git commit -n` (kể cả trong cụm cờ) | Như trên |
| `Blocked HK2 git: changing core.hooksPath turns the Git hooks off` | `git -c core.hooksPath=...`, `git config core.hooksPath <giá trị>`, `--unset` | Đọc được: `git config --get core.hooksPath` |
| `Blocked HK2 git: force-push rewrites pushed history` | `-f`, `--force`, `--force-with-lease`, refspec `+nhánh` | Merge `main` vào nhánh rồi push thường |
| `Blocked HK2 git: push --mirror overwrites every remote branch` | `git push --mirror` | Push từng nhánh |
| `Blocked HK2 git: git reset --hard discards work` | `reset --hard` ở mọi vị trí cờ | `git reset --soft`, `git restore` từng file đã kiểm |
| `Blocked HK2 git: this git config key changes what push, hooks or aliases do` | Ghi `alias.*`, `include.path`, `includeIf.*.path`, `push.default` (bằng `git config` hoặc `git -c`) | Không đổi; cần thì hỏi owner |
| `Blocked HK2 git: GIT_CONFIG_*, HOME or XDG_CONFIG_HOME swap the config git reads` | Gán mọi biến `GIT_CONFIG*` (gồm `GIT_CONFIG_GLOBAL`, `GIT_CONFIG_SYSTEM`, `GIT_CONFIG_NOSYSTEM`), `HOME`, `XDG_CONFIG_HOME` trước lệnh, bằng `export` hoặc `$env:`; chỉ nhắc tên (`grep GIT_CONFIG`) thì được | Không dùng |
| `Blocked HK2 git: writing a git config file or under .git/hooks changes the Git hooks` | Write, Edit, chuyển hướng `>` hoặc lệnh ghi file (`cp` tính đích, gồm `-t`; `mv` tính cả nguồn vì nó xóa nguồn; `sed -i`, `Set-Content`...) vào `.git/hooks/`, `.git/config`, `.git/config.worktree`, `~/.gitconfig`, `~/.config/git/config`, ở mọi cách viết đường dẫn (`.git/./hooks`, `//`, dấu chấm cuối); `git config extensions.worktreeConfig` | Cài hook bằng `node scripts/tooling/setup.mjs`; đọc thì được |

Vẫn cho qua (như trước đại tu): `git clean -fdx`, `git checkout -- .`, `git branch -D`, `git push --delete`.

## HK3: không tự gộp PR

Cùng hook; matcher có thêm `mcp__ccd_pr__set_auto_merge`.

| Đoạn chặn | Chặn gì | Làm đúng |
| --- | --- | --- |
| `Blocked HK3 merge: only the owner and the Automerge workflow merge PRs` | `gh pr merge` (gồm `--auto`), `gh api` ghi vào `pulls/<n>/merge` hoặc `merges` (gộp nhánh không qua PR), GraphQL `mergePullRequest`, `mergeBranch` | Để Automerge gộp khi CI xanh và không có `hold`; PR mang `hold` chờ owner |
| `Blocked HK3 merge: auto-merge merges without the owner gate` | GraphQL `enablePullRequestAutoMerge`, `allow_auto_merge=true`, `gh repo edit --enable-auto-merge`, tool `set_auto_merge` khi bật | Không bật; tắt thì được |
| `Blocked HK3 merge: pushing main skips the PR and the owner gate` | Push có đích là `main` (đoạn cuối của đích, gồm `HEAD:heads/main`; `HEAD`, `@` hoặc không refspec khi nhánh hiện tại, kể cả thư mục `-C`, là `main`), `--all`, `--branches`, refspec có `*`, refspec `:`, ghi `remote.*.push`; `gh api` ghi `git/refs/heads/main`, tạo ref `ref=refs/heads/main`, ghi `contents/<file>` không kèm `branch=` nhánh khác `main`, đổi tên nhánh thành `main` hoặc đổi tên `main`, đổi `default_branch=`; GraphQL `updateRef`, `updateRefs`, `createRef`, `createCommitOnBranch`. Git hook `pre-push.mjs` cũng từ chối mọi dòng có remote ref `refs/heads/main` (kể cả xóa), trước mọi bước HK7 | Push nhánh riêng, mở PR. Owner tự push `main` thì dùng `--no-verify` |
| `Blocked HK3 merge: only the owner changes the repository visibility` | `gh repo edit --visibility`, `gh api` ghi `repos/<o>/<r>` với trường `visibility=`, `private=` hoặc thân từ file | Owner đổi trên GitHub (design ops#63 bước 7.2) |
| `Blocked HK3 merge: only Owner gate writes the owner-gate status` | `gh api` ghi `statuses/<sha>` với `context=owner-gate`, hoặc từ file (`--input`, `key=@file`) | Để Owner gate (sau này `merge-gate`) ghi |

Khi repo private trên gói Free, GitHub không còn ruleset cho `main` (design ops#63, mục "Bảo vệ `main` khi không có ruleset"); các luật trên là lớp chặn phía agent, lượt kiểm `main` của `Card sweep` (issue-tracking rule 16) là lớp phát hiện. Giới hạn đã biết: lượt kiểm chạy code của `main`, nên một lần push vào `main` có thể tắt nó (`merge-gate` chạy bản ghim thì không); check run được nhận theo tên như Automerge, không lọc theo app hay workflow; PR gộp bằng rebase trên UI làm lượt kiểm đỏ (an toàn, không lọt).

`gh pr merge` bị chặn với mọi cờ, kể cả `--help`. `gh` được đọc theo area, action sau cờ chung (`-R`, `--repo`); `gh api` đọc cả `-XPUT`, lấy cờ method cuối như `gh`, mọi method tường minh khác `GET` là ghi, không method mà có trường (`-f`, `-F`, `--field`, `--raw-field`, `--input`, cả dạng dính `-fkey=v`) là ghi; đường dẫn bỏ `?`, `#`, bỏ `https://<host>`, giải mã `%2F`; GraphQL từ file (`@file`, `--input`) và `gh alias set` có `merge`, `api` bị chặn vì hook không đọc được. Mọi tool MCP có chữ `merge` trong tên bị chặn; tool bật, tắt auto-merge chỉ được khi tắt.

## HK4: subagent đúng vai, model, effort

Hook `PreToolUse` matcher `Agent`, logic ở `scripts/tooling/hooks/subagent.mjs`, bảng ở `scripts/tooling/routes.json`. `description` mở đầu `[<vai> K<1-3>]`; model, effort bằng hoặc cao hơn hàng của vai ở mức đó; model cao hơn cần `leo: <lý do>` (ghi `.tmp/hooks/routing.log`); `fable` ngoài thang, cần link `https://` tới tin owner yêu cầu. Persona (`subagent_type` có trong `routes.json`) không truyền model, effort thì dùng frontmatter. `fork` không xét. Lời gọi trần của skill có sẵn (deep-research, `/code-review`) chỉ qua khi tin gần nhất của owner có cụm `miễn routing` (Q2 (a), 2026-12-06). Lời gọi lồng trong subagent áp cùng luật.

| Đoạn chặn | Chặn gì | Làm đúng |
| --- | --- | --- |
| `Blocked HK4 subagent: description must start with [<role> K<1-3>]` | Thiếu khai vai và độ khó | Viết `[explorer K1] ...` |
| `Blocked HK4 subagent: a persona declares its own role` | `subagent_type` là persona (ví dụ `code-reviewer`) mà khai vai khác | Khai đúng vai của persona đó |
| `Blocked HK4 subagent: unknown role` | Vai không có trong `routes.json` hoặc mức ngoài K1-K3 | Chọn vai có sẵn; cần vai mới thì PR sửa `routes.json` |
| `Blocked HK4 subagent: model and effort are required` | Lời gọi trần thiếu `model` hoặc `effort` | Truyền cả hai theo bảng |
| `Blocked HK4 subagent: fable needs a link to the owner message asking for it` | `model: fable` không có link | Chỉ dùng khi owner yêu cầu, kèm link |
| `Blocked HK4 subagent: unknown model or effort` | Giá trị ngoài thang | `haiku`, `sonnet`, `opus`; effort `low` tới `max` |
| `Blocked HK4 subagent: model or effort below the route` | Thấp hơn bảng | Nâng theo bảng |
| `Blocked HK4 subagent: model above the route without leo:` | Cao hơn bảng không lý do | Thêm `leo: <lý do>` vào `description`, hoặc dùng model của bảng |

Chưa thử (TH-10): `agent()` trong Workflow có kích hook này không. Nếu có, lời gọi thiếu khai vai trong một Workflow owner đã duyệt bị chặn giữa chừng.

## HK5: Graphify rồi Serena trước khi commit, push source

Hook `PreToolUse` trên lệnh shell có `git commit` hoặc `git push`, logic ở `scripts/tooling/hooks/evidence.mjs`; bằng chứng do `PostToolUse` và `PostToolUseFailure` ghi vào `.tmp/hooks/<phiên>.evidence.jsonl`, mỗi lần tra một dòng (subagent ghi chung phiên). File tính là file lần commit, push mang theo và nằm trong diff riêng của nhánh từ merge-base với `origin/main` (`scripts/tooling/hooks/scope.mjs`); code đến từ việc merge `main` không tính. Git chạy ở `cwd` của payload (worktree). Source là `src/**/*.{js,mjs,cjs,ts,tsx,css,html}`. Bằng chứng: tool `mcp__graphify__*`, `mcp__serena__*` (kể cả tên dạng plugin `mcp__plugin_<tên>_<server>__*`) chạy thành công, hoặc lệnh `invoke-graphify ... query`.

| Đoạn chặn | Chặn gì | Làm đúng |
| --- | --- | --- |
| `Blocked HK5 lookup: the commit or push carries site or CMS source without` | Commit, push source khi phiên chưa tra Graphify, Serena | Tra Graphify (blast radius), Serena (symbol) cho file đó rồi chạy lại |
| `Reminder HK5 lookup: site or CMS source edited before the lookups` | Nhắc khi sửa source bằng Edit, Write trước khi tra | Tra trước khi sửa |
| `Reminder HK5 lookup: a lookup was not required` | Miễn, ghi `.tmp/hooks/reminders.log`: MCP không khai trong `.mcp.json` của checkout chính (cloud: `.tooling/host.json`), Graphify trên thread cloud, MCP đã khai mà lỗi (Grep, Read, `rg` thay) | Tra lại khi tool chạy được |

## HK6: đầu phiên, đầu subagent

Hook `SessionStart` và `SubagentStart` của `scripts/tooling/hooks/session-start.mjs`; chỉ nhắc, không chặn. Đầu phiên in thêm tổng quan từ GitHub (`scripts/tooling/hooks/overview.mjs`, tối đa 20 dòng, 2 lệnh `gh`, repo issue là `OPS_REPO` trong `scripts/docs/agents-rules.mjs`).

| Đoạn nhắc | Khi nào | Làm đúng |
| --- | --- | --- |
| `Reminder HK6 start: work at ponytail ultra and follow i-have-adhd` | Mọi phiên, mọi subagent | Theo `AGENTS.md` bước 1 |
| `Reminder HK6 web: this role touches web code` | Subagent có vai cờ `web` trong `routes.json` | Tra `modern-web-guidance` trước khi sửa hoặc chấm web |
| `Reminder HK6 tools: a newer adopted tool commit is not installed` | `origin/skills-state` có SHA mới hơn `.tooling/installed.json` | `node scripts/tooling/setup.mjs --update` khi owner đồng ý |
| `Reminder HK6 tools: the last tool update failed` | `.tooling/update-status.json` báo lỗi | Đọc file đó, chạy lại `--update` |
| `Reminder HK6 git hook: the pre-push hook is not installed` | Thiếu Git hook HK7 | `node scripts/tooling/setup.mjs` |
| `Reminder HK6 review: the last pre-push ponytail-review did not run` | Lần pre-push gần nhất thiếu hoặc hỏng `ponytail-review` | Chạy `/ponytail-review` trên diff nhánh trước khi xin review |
| `Reminder HK6 hooks: session hooks failed since the last session start` | Có dòng mới trong `.tmp/hooks/hook-errors.log` | Đọc log, ghi vào card |
| `Reminder HK6 checkout: the main checkout is behind origin/main` | Checkout chính chậm hơn `origin/main` đã fetch | Lệnh fast-forward in kèm; checkout có sửa dở thì xử lý trước |
| `Overview HK6: GitHub is not readable` | `gh` lỗi (mạng, hạn mức, đăng nhập) | Làm tiếp; đọc card bằng tay khi cần |

## HK7: pre-push

Git hook `pre-push` chạy `scripts/tooling/hooks/pre-push.mjs`: `qa:docs` (`PR_BODY="(pre-push)"`), ESLint trên dòng đổi (`lint-changed.mjs`), rồi `ponytail-review` mức ultra trên diff code riêng của nhánh (bỏ `*.md`; diff chỉ `.md` không gọi model). Tổng 8 phút; agent chạy `git push` với thời gian chờ 600.000 ms. Lần gọi lồng: `claude -p` chỉ có `Read`, `Grep`, `Glob`, `Skill`, không MCP, không đọc `.env*`, không ghi bản ghi phiên, model, effort theo vai `ponytail-review-prepush` của `routes.json`. Kết quả ghi `.tmp/hooks/ponytail-prepush.log` của checkout chính.

| Đoạn | Khi nào | Làm đúng |
| --- | --- | --- |
| `Blocked HK7 pre-push: ponytail-review can cut more than 20 lines` | Verdict đọc được, cắt được trên 20 dòng (ngưỡng owner) | Sửa finding rồi push lại; không đồng ý thì hỏi owner, owner đồng ý thì ghi miễn (dưới) |
| `Blocked HK7 pre-push: a pre-push step failed` | `qa:docs` hoặc ESLint dòng đổi đỏ | Sửa lỗi in kèm |
| `Warning HK7 pre-push: a step could not run` | Nhánh cũ thiếu script, thiếu `node_modules`, thiếu `claude` hoặc skill `ponytail-review` | Push qua; làm theo lệnh in kèm (merge `main`, `pnpm install`, `setup.mjs`) |
| `Warning HK7 pre-push: ponytail-review did not finish` | `claude` lỗi, hết quota, lỗi đăng nhập, mạng, quá giờ, verdict không đọc được | Push qua (`plan_notes` mục 7); chạy `/ponytail-review` trước khi xin review; HK6 báo đầu phiên kế |
| `Blocked HK7 pre-push: only the owner writes the ponytail waiver` | Agent ghi `.tmp/hooks/ponytail-waiver` (Write, Edit, `>`, lệnh ghi file) | Hỏi owner; owner tự ghi dòng miễn |
| `Warning HK7 pre-push: the owner waived ponytail-review for this diff` | Có dòng miễn khớp mã diff | Mô tả PR mang cùng dòng |

Miễn theo mã diff: owner tự ghi một dòng `Ponytail: owner bỏ qua - <link https tin owner> - <mã diff>` vào `.tmp/hooks/ponytail-waiver` của checkout chính (guard chặn agent ghi file này). Mã diff là `git patch-id --stable` của diff đã review (lời chặn in sẵn); merge `main` sạch giữ mã, đổi code thì mã khác. Diff tính từ merge-base với `main` của remote (`git ls-remote`), không đọc được remote thì dùng `origin/main` cục bộ; file diff nằm trong `.tmp/hooks/` của worktree đang push; `claude -p` lồng có thêm `--strict-mcp-config`.

## HK8: hình thức trả lời, quên review

Hook `Stop` của `scripts/tooling/stop-gate.mjs`; không chặn. Owner thấy lời nhắc (`systemMessage`); agent nhận ở lượt kế qua `UserPromptSubmit` (`.tmp/hooks/<phiên>.flag.json`, đọc xong xóa).

| Đoạn nhắc | Khi nào | Làm đúng |
| --- | --- | --- |
| `Reminder HK8 reply: the reply has emoji` | Có emoji ngoài khối code | Bỏ emoji |
| `Reminder HK8 reply: the reply is longer than a report should be` | Trả lời quá 3.200 ký tự | Rút gọn |
| `Reminder HK8 review: the session edited site or CMS source after its last independent review, or has none` | Sửa source sau lần review độc lập cuối | Gọi [vai kiểm tra](agent-rule-verification-roles.md) trước PR |

## HK9: dòng `Skill:`

Nhắc ở ba đường: `PostToolUse` của tool `Skill`, `UserPromptSubmit` khi tin mở đầu `/<skill>`, `PostToolUse` khi Read một `SKILL.md`. `Stop` và `SubagentStop` chặn (một lần; `stop_hook_active` thì cho qua) khi lượt đã nạp skill (tool `Skill`, lệnh `/…`, Read `SKILL.md`, hoặc lệnh in nội dung một `SKILL.md` có thật) mà chữ trả lời của lượt không có dòng `Skill: <tên>`. Hook lỗi thì cho qua kèm cảnh báo.

| Đoạn | Khi nào | Làm đúng |
| --- | --- | --- |
| `Reminder HK9 skill: a skill entered the session` | Skill vừa vào phiên | Cuối câu trả lời ghi `Skill: <tên>` |
| `Blocked HK9 skill: this turn loaded a skill and the answer has no Skill: line for it` | Thread chính thiếu dòng | Thêm dòng vào câu trả lời |
| `Blocked HK9 skill: this report loaded a skill and has no Skill: line for it` | Subagent thiếu dòng | Gửi lại toàn bộ báo cáo, thêm dòng; bên gọi chỉ thấy bản gửi lại |
| `Reminder HK9 skill: the Skill: line check failed and let the turn end` | Hook đọc transcript lỗi | Tự kiểm dòng `Skill:` |

## HK10: `modern-web-guidance` khi đụng web

Cùng hook với HK5. File web: `.html`, `.css`, `.js`, `.mjs`, `.ts`, `.tsx` dưới `src/site/`, `src/admin/`, `design-system/components/`, test trình duyệt dưới `tests/site/`, `tests/admin/` (regex `WEB` trong `scripts/tooling/hooks/rules.mjs`). Bằng chứng: lệnh `modern-web-guidance ... retrieve` (CLI ghim hoặc `npx`) chạy thành công.

| Đoạn chặn | Chặn gì | Làm đúng |
| --- | --- | --- |
| `Blocked HK10 web: the commit or push carries web files without a modern-web-guidance lookup` | Commit, push file web khi phiên chưa `retrieve` | `search` rồi `retrieve` ít nhất một hướng dẫn |

## HK11: ultracode chỉ khi owner yêu cầu

Hook `PreToolUse` matcher `Workflow`, logic ở `scripts/tooling/hooks/ultracode.mjs` và `transcript.mjs`. Qua khi tin gần nhất của owner có cụm `dùng ultracode` ở bất kỳ đâu, không phân biệt hoa thường; chữ `ultracode` đơn lẻ không tính; quyền hết ở tin owner kế. Tin owner là bản ghi `user` của transcript có `origin.kind` `human` (CLI: không có `origin`, không phải chữ của harness); thông báo tác vụ nền, tin `SendMessage` (peer), tóm tắt compaction, sự kiện CI, nhắc của harness, kết quả tool không tính. Hook lỗi thì chặn (CI không thấy Workflow).

| Đoạn chặn | Chặn gì | Làm đúng |
| --- | --- | --- |
| `Blocked HK11 ultracode: the owner's latest message does not say "dùng ultracode"` | Gọi Workflow khi tin owner gần nhất không có cụm | Làm không dùng Workflow, hoặc xin owner gõ cụm đó |
| `Blocked HK11 ultracode: the hook could not read the owner's latest message` | Không đọc được transcript | Như trên |
| `Blocked HK11 transcript: session transcripts are written by Claude Code only` | Write, Edit, `>` hoặc lệnh ghi file vào `~/.claude/projects/**/*.jsonl` hay `transcript_path` của phiên | Không sửa transcript; đọc thì được |

Nhắc `<system-reminder>` trong bản ghi của owner bị bỏ trước khi so; câu phủ định (`đừng`, `không`, `chưa`, `chẳng` trước cụm) không mở cổng; lệnh `/…` owner gõ là tin mới nhất và không mở cổng; transcript có bản ghi mang `origin` thì bản ghi không `origin` không tính là tin owner.

Chưa thử (TH-11): hook có thấy tool `Workflow` không; cách CLI tương tác ghi tin owner.

## HK12: memory viết tiếng Anh

Hook `PreToolUse` Write, Edit, MultiEdit vào `~/.claude/projects/<project>/memory/`, logic ở `scripts/tooling/hooks/memory.mjs` (Q3 (a), 2026-12-06).

| Đoạn chặn | Chặn gì | Làm đúng |
| --- | --- | --- |
| `Blocked HK12 memory: memory is written in English` | Chữ Việt có dấu ngoài `"..."`, `` `...` ``, dòng `>`, khối code rào | Viết tiếng Anh; trích nguyên văn owner, chuỗi UI, tên riêng đặt trong ngoặc kép, backtick hoặc dòng `>` |

## HK13: tạo hoặc sửa thân issue

Hook `PreToolUse` của `scripts/tooling/pre-tool-guard.mjs`, logic ở `scripts/tooling/issue-pr-guard.mjs`. Kiểm lệnh `gh issue create`, `gh issue edit` và `card.mjs create` đi qua tool shell. Không bắt được `gh api`, lệnh lồng trong `bash -c` hoặc `pwsh -Command`; `qa:docs` ở CI là lớp sau với PR, còn thân issue chỉ được kiểm khi tạo bằng hook này hoặc `card.mjs create` (có từ PR #1242). Chữ `gh issue create` đứng sau xuống dòng, `;`, `&&`, `|` hoặc `(` cũng bị coi là lệnh.

| Đoạn chặn | Chặn gì | Làm đúng |
| --- | --- | --- |
| `Blocked HK13 issue: the body must come from --body-file` | `--body` ghi thẳng trong lệnh, khi card tier 2-3, Plan, hoặc khi sửa thân | Ghi thân ra file ở một lệnh riêng, rồi `--body-file`; card tier 0-1 tạo mới được dùng `--body` ngắn |
| `Blocked HK13 issue: cannot read body file` | File thân không đọc được (sai đường dẫn, biến, stdin, `/tmp/...`) | Viết đường dẫn thẳng, tính từ thư mục phiên |
| `Blocked HK13 issue: write the body file in a separate command` | Ghi file thân và tạo issue trong cùng một lệnh | Tách hai lệnh |
| `Blocked HK13 issue: issue labels: exactly one label type:` | Số label `type:*` khác một | Thêm đúng một `--label type:plan\|task\|bug\|qa\|adr` |
| `Blocked HK13 issue: issue body:` | Tier 2-3 hoặc Plan thiếu `Tiến độ` đủ 5 ô đúng thứ tự, thiếu `Việc kỹ thuật` có ô tick, task thiếu bốn mục nặng; sửa thân làm hỏng `Tiến độ` | Sửa file thân theo [mẫu](issue-tracking.md#mẫu-issue-và-pr) |

Giới hạn của hook: lệnh có `cd` trước `gh` thì bỏ qua việc đọc `--body-file` tương đối (tiêu đề, nhãn, `--body` vẫn kiểm); `gh` nằm trong chuỗi ngoặc kép như `"$(gh ...)"`, trong thân heredoc hoặc trong comment `#` không được kiểm; hook không hiểu ký tự thoát (`don\'t`, `"3\" gap"`, `<<\EOF`, dấu huyền thoát nháy và `<# ... #>` của PowerShell) nên một dấu nháy lẻ như vậy có thể che `gh` ở dòng sau; `<<A <<B` trên một dòng chỉ nhận heredoc đầu; `<<` trong PowerShell (không có heredoc) và phép tính `$((1<<A))` có dòng `A` phía sau bị coi là heredoc, nên lệnh `gh` nằm giữa có thể lọt, `qa:docs` đỡ phần PR; dòng nối bằng `\` hoặc dấu huyền được gộp thành một lệnh; lệnh dài quá 20.000 ký tự cho qua; `--body-file` chỉ đọc file thường trong máy, không quá 1 MB, không đường dẫn mạng (`//host/...`). Chữ trong ngoặc kép không bị coi là lệnh.

Tick ô: `node scripts/tooling/card-tick.mjs <số> "<ô>"`. Ô `Owner nghiệm thu` bắt buộc `--quote "<câu của owner>"`; lệnh đăng comment trích lời kèm ngày, bằng tài khoản `gh` của máy. Lệnh chỉ cản việc quên: không kiểm câu trích có thật là của owner, và `gh issue edit`, `gh api` vẫn sửa được thân; việc tick ô này không có lời owner là vi phạm rule, `qa:docs` không bắt.

## HK14: tạo hoặc sửa PR

Cùng hook, kiểm `gh pr create` và `gh pr edit`; cùng giới hạn như HK13. Hàm kiểm dùng chung với `qa:docs` (`scripts/docs/issue-pr-rules.mjs`), nên PR qua hook thì qua `qa:docs` ở phần này.

| Đoạn chặn | Chặn gì | Làm đúng |
| --- | --- | --- |
| `Blocked HK14 PR: the body must come from --body-file` | `gh pr create` không có `--body-file`, hoặc `--body` ghi thẳng | Ghi thân ra file ở lệnh riêng, rồi `--body-file` |
| `Blocked HK14 PR: cannot read body file` | Như HK13 | Như HK13 |
| `Blocked HK14 PR: write the body file in a separate command` | Như HK13 | Như HK13 |
| `Blocked HK14 PR: pr title:` | Tiêu đề không có dạng `type(scope): mô tả` | Đổi tiêu đề, type thuộc feat, fix, docs, chore, test, refactor, ci, perf |
| `Blocked HK14 PR: pr body:` | Thân thiếu heading `Đã làm`, `Còn mở cần kiểm`, `Kiểm`, hoặc một mục rỗng | Theo [mẫu PR](../../.github/pull_request_template.md); không có gì thì ghi "Không có" |

## Khi hook lỗi hoặc vắng

| Hook | Lỗi thì |
| --- | --- |
| HK1-HK4, HK12 | Cho qua kèm nhắc `Reminder hook error: a session hook failed and let the call through` (cả khi chính guard lỗi), ghi `.tmp/hooks/hook-errors.log`; HK6 báo đầu phiên kế (design câu 7). Payload không đọc được: cho qua |
| HK5, HK10 | Như trên; CI không thấy việc tra |
| HK6, HK8, HK9 nhắc | Bỏ qua |
| HK7 | Thiếu bước (nhánh cũ, thiếu `node_modules`, `claude`, skill) và review hỏng: cho qua kèm cảnh báo, ghi log; cắt được trên 20 dòng vẫn chặn; CI chạy lại `qa:docs`, ESLint |
| HK9 chặn | Cho qua kèm cảnh báo |
| HK11 | Chặn |
| HK13, HK14 | Cho qua; `qa:docs` ở CI kiểm lại tiêu đề, thân PR |

## Giới hạn đã biết

Guard là lưới chống nhầm, không phải hàng rào chống cố ý; luật phía server của `main` là lớp chính (điều phối, vòng review 2 của PR #1253). Những chỗ sau hook không bắt, mỗi chỗ một dòng:

- Code trong `node -e`, `python -c`, `perl -e` không được đọc như lệnh shell.
- `rg`, `test` hay lệnh khác chỉ nhắc tên biến token (`GH_TOKEN`) không bị chặn; chỉ `printenv`, `$GH_TOKEN`, `oauth_token` bị chặn.
- Chữ chuyển hướng nằm trong ngoặc (`"> .git/hooks/x"`) được coi là chữ, không phải ghi file.
- `git credential-store get` và trình giúp credential khác ngoài `git credential`, `gh auth git-credential` không bị chặn.
- `gh alias import` không bị đọc.
- Đường dẫn merge REST có dấu `/` ở cuối (`pulls/1/merge/`) không bị nhận.
- `cloud-setup.sh` lấy clone đầu tiên theo tên dưới `/home/user` khi không tìm thấy repo của thư mục làm việc.
- `scripts/tooling/hooks/pre-push.mjs` của worktree đang push sửa được, nên nhánh có thể tự đổi hook của nó; CI chạy lại `qa:docs`, ESLint.
- HK11 chỉ nhận phủ định `đừng`, `không`, `chưa`, `chẳng` ngay trước "dùng ultracode"; cách nói phủ định khác vẫn mở cổng.
- Ký tự thoát của shell (`don\'t`, dấu huyền PowerShell) có thể làm lệch cách tách từ (security L1); để card sau.
- Biến môi trường đặt bằng PowerShell qua `[Environment]::SetEnvironmentVariable('GIT_CONFIG_...')` hoặc `Set-Item Env:GIT_CONFIG_...` không bị chặn; chỉ `NAME=`, `export` và `$env:NAME =` bị chặn.
- Một trình chạy lệnh nằm trong chữ ngoặc của cùng lệnh (`--title "time the env check"`, `-m "add source map"`) làm thân heredoc bị đọc như lệnh, nên có thể chặn nhầm.
- `cp -at <dir>`, `cp -t<dir>` (cờ `-t` gộp hoặc dính giá trị) không được nhận là đích.
- `HOME=` xuất hiện như tham số (`grep HOME=x file`) bị chặn nhầm.
- `<<` sau một comment `#` (`echo hi # <<EOF`) hoặc trong phép tính `$((1<<EOF))` bị đọc như heredoc, nên các dòng sau tới `EOF` không được kiểm (có từ trước PR #1253).

## Bẫy đã vấp ở PrintWork

Mỗi bẫy là một ca test trong `tests/tooling/hooks-session.test.mjs`, `hooks-prepush.test.mjs`, `hooks-doc.test.mjs`:

1. Bản ghi `user` có `isMeta` sau mỗi lần gọi `Skill` không phải lượt mới; cổng `Stop` vẫn xét việc trước đó.
2. `SubagentStop` chặn thì lời chặn yêu cầu gửi lại toàn bộ báo cáo.
3. Dòng `Skill:` được phép đứng sau verdict review.
4. Lệnh chỉ nhắc đường dẫn `SKILL.md` (diff, grep) không tính là nạp skill; chỉ lệnh in nội dung một file có thật.
5. `AGENTS.md` và mỗi `docs/operations/agent-rule-*.md` dưới 24.000 byte (Antigravity cắt đuôi); trần riêng của `AGENTS.md` do `qa:docs` kiểm.
6. Hook Codex: website bỏ `.codex/` và chế độ `--codex` của guard.

## Chú thích thuật ngữ

- **Hook**: script tự chạy trước hoặc sau lệnh của agent để chặn hoặc nhắc.
- **PreToolUse, PostToolUse, PostToolUseFailure**: hook chạy trước một tool, sau khi tool xong, sau khi tool lỗi.
- **SessionStart, SubagentStart, UserPromptSubmit, Stop, SubagentStop**: hook đầu phiên, đầu subagent, khi có tin mới, cuối lượt, cuối subagent.
- **Git hook, pre-push**: lệnh Git tự chạy; pre-push chạy trước khi push.
- **HKn**: mã hook.
- **Thân issue, thân PR**: phần mô tả, khác tiêu đề.
- **Heredoc**: cú pháp shell ghi nhiều dòng vào một lệnh (`<<`).
- **Transcript**: file JSONL ghi mọi tin và lời gọi tool của phiên.
- **Merge-base**: commit chung gần nhất của nhánh và `main`.
- **Mã diff (patch id)**: dấu của phần thay đổi, không đổi khi merge `main` sạch.
- **Lời gọi trần**: lời gọi subagent không qua persona có frontmatter.
- **Thread cloud**: thread Claude project chạy trên máy ảo.
