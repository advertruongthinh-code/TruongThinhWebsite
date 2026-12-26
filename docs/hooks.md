---
source:
  - .claude/settings.json
  - .codex/hooks.json
  - .agents/hooks.json
  - scripts/tooling/pre-tool-guard.mjs
  - scripts/tooling/hooks/**
  - scripts/tooling/cloud-setup.sh
  - scripts/tooling/handoff.mjs
---

# Rule của các hook

Repo chạy trên hai lớp: check tất định (CI, `qa:docs`) và vài hook bảo vệ dưới đây (owner 2026-12-10, #1365). Hook chỉ chặn việc gây hại khó đảo ngược hoặc tốn tiền: lộ secret, phá lịch sử Git, tự gộp PR, ultracode khi owner chưa yêu cầu, subagent chạy model đắt (HK21), gọi CLI agent khác khi owner chưa duyệt (HK22); HK16 chặn lần sửa code đầu tiên tới khi agent đọc skill ponytail; HK23 chặn lần sửa tệp tier heavy đầu tiên tới khi nhánh có ghi chú handoff; HK15, HK19 chỉ báo, không chặn (HK4-HK6, HK8-HK10, HK12-HK14 đã bỏ, mã không dùng lại; HK17, HK18 nhắc Graphify, Serena bỏ từ #1671 vì mỗi `Read`, `Grep`, `Bash` tốn thêm 1-3 tiến trình, nay chỉ là rule trong `AGENTS.md`). Mỗi mục `## HKn:` mở đầu bằng `Tầng:` (hook agent, pre-push, qa:docs-CI, merge workflow, nightly). Mỗi lời chặn hoặc nhắc có một dòng ở đây: đoạn đầu nguyên văn, chặn gì, làm thế nào cho đúng; lời chặn kết thúc bằng `docs/hooks.md#HKn`, trừ HK21 chỉ báo ba model bị chặn (owner 2026-12-20). Thêm hoặc đổi hook thì sửa dòng ở đây trong cùng PR; `tests/tooling/hooks-doc.test.mjs` đỏ khi một đoạn đầu viết sẵn trong script hook không có dòng ở đây. Cách hook tách lệnh đọc trong script và test của nó.

## Nơi đăng ký

| Nơi | Hook | Đăng ký ở |
| --- | --- | --- |
| Claude Code trên PC, thread local | HK1-HK3, HK11, HK15, HK16, HK19-HK23 | `.claude/settings.json`: `PreToolUse` (`pre-tool-guard.mjs`, gồm `Agent`, `Task`, `Workflow`, `start_session`, `set_session_model`), `SessionStart` (`worktree-clean.mjs`, `hooks/handoff.mjs`), `Stop`, `PreCompact`, `statusLine` (`hooks/handoff.mjs`), `PostToolUse`, `UserPromptExpansion` và `MessageDisplay` (`hooks/skill-announce.mjs`) |
| Git trên PC | HK7 | `pre-push` do `node scripts/tooling/setup.mjs` cài (`hooks/install.mjs`), chạy `scripts/tooling/hooks/pre-push.mjs` của nhánh đang push |
| Codex | HK1-HK3, HK16, HK20-HK23 | `.codex/hooks.json`: `SessionStart`, `Stop`, `PreCompact` (`hooks/handoff.mjs --provider codex`), `PreToolUse` (`pre-tool-guard.mjs --provider codex`: trả JSON `decision: block` như guard của PrintWork; đọc `cmd`, lệnh dạng mảng argv, file trong `apply_patch`, `spawn_agent`); chạy khi owner đã trust hook trong Codex |
| Antigravity | HK1-HK3, HK16 (rule), HK21 (`invoke_subagent`), HK22 | `.agents/hooks.json` |
| Thread cloud | như PC, HK7 qua `core.hooksPath` | `scripts/tooling/cloud-setup.sh` ghi bảng hook vào `~/.claude/settings.json` mức user; hook mức user bỏ qua khi `$CLAUDE_PROJECT_DIR/.claude/settings.json` đã gọi cùng script (thread có clone chạy cả hook project), trừ `pre-tool-guard.mjs` luôn chạy; ngoài clone (`/home/user`) hook handoff lấy clone chứa script; đổi bảng hook thì owner dán lại script vào environment |

## HK1: không đọc secret, không in token

Tầng: hook agent; qa:docs-CI là gate secret. Hook `PreToolUse` của `scripts/tooling/pre-tool-guard.mjs`. Đọc tên file trong lệnh và đường dẫn của tool đọc, sửa, tìm.

| Đoạn chặn | Chặn gì | Làm đúng |
| --- | --- | --- |
| `Blocked HK1 secret: the command names a secret file` | Lệnh nhắc `.env`, `.dev.vars`, keytab, khóa riêng, token bootstrap, file đăng nhập, thư mục sao lưu tool | Không đọc; cần giá trị thì hỏi owner |
| `Blocked HK1 secret: the command names a file by an 8.3 short name` | Tên ngắn 8.3 (`CREDEN~1.JSO`) che tên file bí mật | Dùng đường dẫn dài |
| `Blocked HK1 secret: secret files are never read by agents` | Tool đọc, sửa, tìm trỏ vào file bí mật | Không đọc |
| `Blocked HK1 secret: an NTFS stream or 8.3 short name can hide a secret file name` | Đường dẫn có stream NTFS hoặc tên ngắn | Dùng đường dẫn dài |
| `Blocked HK1 secret: a search over a home, credential or root folder can print secret files` | Grep, Glob ở thư mục home, thư mục đăng nhập, gốc ổ | Tìm trong thư mục project |
| `Blocked HK1 token: the command prints the GitHub token or a stored credential` | `gh auth token`, `gh auth git-credential`, `gh auth status` có `-t` (kể cả trong cụm cờ) hoặc `--show-token`, `git credential fill`/`get`, chữ `oauth_token`, `printenv GH_TOKEN`/`GITHUB_TOKEN`, `$GH_TOKEN` | `gh auth status` không cờ |
| `Blocked HK1 guard: the command or path is longer than the guard checks in time` | Lệnh và đường dẫn quá 65.536 ký tự | Ghi nội dung dài ra file, truyền đường dẫn |
| `Blocked HK1 guard: scripts/tooling/guard-config.json does not parse` | Mọi tool khi `guard-config.json` có mà không phải JSON object | Sửa file đó (được phép) |

Code guard dùng chung với PrintWork (#1691); repo khác chỉnh qua `scripts/tooling/guard-config.json`. Repo này không có file đó nên chạy mặc định; luật chỉ có ở PrintWork (`hold`, `hooks/pw-rules.mjs`) tắt. Guard là lớp phụ; check secret của `qa:docs` mới là gate. Guard không bắt: chuyển hướng shell (`<.env`), glob (`.en?`), chuỗi ghép từ nháy, Grep trong thư mục khác có file bí mật không bị gitignore. Hook có 30 giây, quá giờ thì tool vẫn chạy. Antigravity: guard không khởi động được thì tool vẫn chạy; guard bóc `call_mcp_tool` (`ServerName`, `ToolName`, `Arguments`) thành `mcp__<server>__<tool>` để luật MCP và đường dẫn áp như Claude Code, nhưng bản Antigravity thử ở #1327 chưa gọi hook cho `call_mcp_tool`, `mcp_*`, `read_resource`, `generate_image`. Codex: guard không khởi động được thì tool vẫn chạy; file trong `apply_patch` đọc cả header thụt lề, đường dẫn tương đối tính từ `cwd` hoặc `workdir`; lệnh trong `write_stdin` được đọc từng lượt, một lệnh cắt qua nhiều lượt thì lọt; HK3 đổi visibility không mở được qua Codex (chỉ đọc transcript Claude Code); chưa thử trong phiên Codex thật, định dạng trả lời đối chiếu với schema trong `codex.exe` 0.177.1.

## HK2: không phá lịch sử Git, không tắt Git hook

Tầng: hook agent. Cùng hook.

| Đoạn chặn | Chặn gì | Làm đúng |
| --- | --- | --- |
| `Blocked HK2 git: --no-verify skips the Git hooks` | `--no-verify` ở mọi lệnh | Sửa lỗi hook báo rồi chạy lại |
| `Blocked HK2 git: commit -n skips the Git hooks` | `git commit -n` (kể cả trong cụm cờ) | Như trên |
| `Blocked HK2 git: changing core.hooksPath turns the Git hooks off` | `git -c core.hooksPath=...`, `git config core.hooksPath <giá trị>`, `--unset` | Đọc được: `git config --get core.hooksPath` |
| `Blocked HK2 git: force-push rewrites pushed history` | `-f` (cả trong cụm như `-4f`), `--force`, `--force-with-lease`, refspec `+nhánh`; thấy cả sau `2>&1` và sau nháy escape kiểu bash, PowerShell | Merge `main` vào nhánh rồi push thường |
| `Blocked HK2 git: push --mirror overwrites every remote branch` | `git push --mirror` | Push từng nhánh |
| `Blocked HK2 git: git reset --hard discards work` | `reset --hard` ở mọi vị trí cờ | `git reset --soft`, `git restore` từng file đã kiểm |
| `Blocked HK2 git: this git config key changes what push, hooks or aliases do` | Ghi `alias.*`, `include.path`, `includeIf.*.path`, `push.default` (bằng `git config` hoặc `git -c`) | Không đổi; cần thì hỏi owner |
| `Blocked HK2 git: GIT_CONFIG_*, HOME or XDG_CONFIG_HOME swap the config git reads` | Gán mọi biến `GIT_CONFIG*` (gồm `GIT_CONFIG_GLOBAL`, `GIT_CONFIG_SYSTEM`, `GIT_CONFIG_NOSYSTEM`), `HOME`, `XDG_CONFIG_HOME` trước lệnh, bằng `export` hoặc `$env:`; chỉ nhắc tên (`grep GIT_CONFIG`) thì được | Không dùng |
| `Blocked HK2 git: writing a git config file or under .git/hooks changes the Git hooks` | Write, Edit, chuyển hướng `>` hoặc lệnh ghi file (`cp` tính đích, gồm `-t`; `mv` tính cả nguồn vì nó xóa nguồn; `sed -i`, `Set-Content`...) vào `.git/hooks/`, `.git/config`, `.git/config.worktree`, `~/.gitconfig`, `~/.config/git/config`, ở mọi cách viết đường dẫn (`.git/./hooks`, `//`, dấu chấm cuối); `git config extensions.worktreeConfig` | Cài hook bằng `node scripts/tooling/setup.mjs`; đọc thì được |
| `Blocked HK2 git: an apply_patch with no file header the guard can read may write the Git hooks` | `apply_patch` (Codex) mà guard không đọc được dòng `*** Add/Update/Delete File:` hay `*** Move to:` nào | Gửi patch đúng định dạng của Codex |

Vẫn cho qua (như trước đại tu): `git clean -fdx`, `git checkout -- .`, `git branch -D`, `git push --delete`.

## HK3: không tự gộp PR

Tầng: hook agent, pre-push (push `main`); merge workflow (`merge-gate`) phát hiện. Cùng hook; matcher có thêm `mcp__ccd_pr__set_auto_merge` và ba tool ghi file của GitHub MCP.

| Đoạn chặn | Chặn gì | Làm đúng |
| --- | --- | --- |
| `Blocked HK3 merge: only the owner and merge-gate merge PRs` | `gh pr merge` (gồm `--auto`), `gh api` ghi vào `pulls/<n>/merge` hoặc `merges` (gộp nhánh không qua PR), GraphQL `mergePullRequest`, `mergeBranch` | Để `merge-gate` gộp khi CI xanh và không có `hold`; `hold` chỉ khi owner yêu cầu |
| `Blocked HK3 merge: auto-merge merges without merge-gate` | GraphQL `enablePullRequestAutoMerge`, `allow_auto_merge=true`, `gh repo edit --enable-auto-merge`, tool `set_auto_merge` khi bật | Không bật; tắt thì được |
| `Blocked HK3 merge: pushing main skips the PR and merge-gate` | Push có đích là `main` (đoạn cuối của đích, gồm `HEAD:heads/main`; `HEAD`, `@` hoặc không refspec khi nhánh hiện tại, kể cả thư mục `-C`, là `main`), `--all`, `--branches`, refspec có `*`, refspec `:`, ghi `remote.*.push`; `gh api` ghi `git/refs/heads/main`, tạo ref `ref=refs/heads/main`, ghi `contents/<file>` không kèm `branch=` nhánh khác `main`, đổi tên nhánh thành `main` hoặc đổi tên `main`, đổi `default_branch=`; GraphQL `updateRef`, `updateRefs`, `createRef`, `createCommitOnBranch`. Git hook `pre-push.mjs` cũng từ chối mọi dòng có remote ref `refs/heads/main` (kể cả xóa), trước mọi bước HK7 | Push nhánh riêng, mở PR. Owner tự push `main` thì dùng `--no-verify` |
| `Blocked HK3 merge: GitHub file tools commit past the pre-push checks` | Tool MCP `create_or_update_file`, `push_files`, `delete_file` có `repo`, trên mọi nhánh. Không chặn `gh api` ghi `contents/<file>` kèm `branch=` nhánh khác `main`, dù cũng bỏ qua pre-push; CI vẫn kiểm PR | Commit trong clone rồi `git push` |
| `Blocked HK3 merge: only the owner changes the repository visibility` | `gh repo edit --visibility`, `gh api` ghi `repos/<o>/<r>` với trường `visibility=`, `private=` hoặc thân từ file | Owner đổi trên GitHub (#1351), hoặc owner gõ "đổi repo sang public" / "đổi repo sang private" trong chat thì lệnh qua tới tin owner kế tiếp (owner 2026-12-13, `hooks/visibility.mjs`) |
| `Blocked HK3 merge: only merge-gate and Owner gate write the owner-gate status` | `gh api` ghi `statuses/<sha>` với `context=owner-gate`, hoặc từ file (`--input`, `key=@file`) | Để `merge-gate` ghi |
| `Blocked HK3 hold: only the owner adds the hold label` | Gắn nhãn `hold`; chỉ bật ở PrintWork (`modules.hold` trong `guard-config.json`) | Dùng draft để chờ |

Các luật trên là lớp chặn phía agent; `merge-gate` (chỉ nó merge) và lượt kiểm `main` của `Card sweep` là lớp phát hiện. `gh pr merge` bị chặn với mọi cờ, kể cả `--help`; mọi tool MCP có chữ `merge` trong tên bị chặn, tool bật, tắt auto-merge chỉ được khi tắt.

## HK7: pre-push

Tầng: pre-push; qa:docs-CI chạy lại. Git hook `pre-push` chạy `scripts/tooling/hooks/pre-push.mjs`: `qa:docs` (`PR_BODY="(pre-push)"`), rồi ESLint trên dòng đổi (`lint-changed.mjs`). Không đòi test trình duyệt: chúng chạy trên CI ([bộ test CI R21](designs/shared/ci-test-suites.md#r21-test-trình-duyệt-chạy-trên-máy-github)). Tổng 8 phút; agent chạy `git push` với thời gian chờ 600.000 ms. CI chạy lại `qa:docs`, ESLint và test.

| Đoạn | Khi nào | Làm đúng |
| --- | --- | --- |
| `Blocked HK7 pre-push: a pre-push step failed` | `qa:docs` hoặc ESLint dòng đổi đỏ | Sửa lỗi in kèm |
| `Warning HK7 pre-push: a step could not run` | Nhánh cũ thiếu script, thiếu `node_modules` | Bước đó cho qua, bước khác vẫn có thể chặn; làm theo lệnh in kèm (merge `main`, `pnpm install`) |

## HK11: ultracode chỉ khi owner yêu cầu

Tầng: hook agent. Hook `PreToolUse` matcher `Workflow` (`scripts/tooling/hooks/ultracode.mjs`). Qua khi tin gần nhất của owner có cụm `dùng ultracode` (không phân biệt hoa thường, không sau `đừng`, `không`, `chưa`, `chẳng`); quyền hết ở tin owner kế. Tin của harness, tác vụ nền, peer không tính. Hook lỗi thì chặn.

| Đoạn chặn | Chặn gì | Làm đúng |
| --- | --- | --- |
| `Blocked HK11 ultracode: the owner's latest message does not say "dùng ultracode"` | Gọi Workflow khi tin owner gần nhất không có cụm | Làm không dùng Workflow, hoặc xin owner gõ cụm đó |
| `Blocked HK11 ultracode: the hook could not read the owner's latest message` | Không đọc được transcript | Như trên |
| `Blocked HK11 transcript: session transcripts are written by Claude Code only` | Write, Edit, `>` hoặc lệnh ghi file vào `~/.claude/projects/**/*.jsonl`, `~/.codex/sessions/`, `.system_generated/` của Antigravity hay `transcript_path` của phiên; lệnh vừa nhắc các thư mục đó (trừ `memory/`, `tool-results/`) vừa có dấu `>` hoặc chữ ghi file, kể cả Python, Node | Không sửa transcript; đọc bằng lệnh không có `>` (`2>/dev/null`, `2>$null`, `2>&1` thì được) |

## HK15: báo skill vừa nạp

Tầng: hook agent, chỉ báo. Hook `PostToolUse` matcher `Skill|Agent|Task`, `UserPromptExpansion` và `MessageDisplay` của `scripts/tooling/hooks/skill-announce.mjs` (owner 2026-12-12). Không chặn; dòng báo hiện cho owner (`systemMessage` trong CLI, `MessageDisplay` dưới câu trả lời trong app desktop), model không nhận. Payload lạ hoặc lỗi thì không in gì; mỗi lần chạy ghi một dòng vào `.tmp/hooks/skill-announce.log`.

| Đoạn | Khi nào | Làm đúng |
| --- | --- | --- |
| `Skill vừa nạp:` | Phiên gọi tool `Skill` (thêm `(subagent <loại>)` khi gọi trong subagent); owner gõ lệnh slash của một skill (`UserPromptExpansion`, `expansion_type` `slash_command`); subagent xong (`Agent`): skill nó gọi, đọc từ `<transcript>/subagents/agent-<id>.jsonl`, cộng skill nạp sẵn qua `skills:` trong frontmatter của `.claude/agents/*.md` hoặc `~/.claude/agents/*.md` | Không cần làm gì |

Giới hạn (2026-12-12): skill của subagent chạy nền chỉ hiện khi subagent xong; app desktop chạy hook của bản checkout chính, không của worktree; Antigravity chưa có hook báo skill, Codex tự báo.

## HK16: ponytail khi sửa code

Tầng: hook agent. Owner 2026-12-13: "trong project này luôn bật ponytail ultra"; từ #1666 (2026-12-20) chỉ nạp khi sửa code, không nạp sẵn đầu phiên. `pre-tool-guard.mjs` gọi `scripts/tooling/hooks/ponytail-ultra.mjs`: lần `Write`, `Edit`, `MultiEdit`, `NotebookEdit` (Codex: `Edit`, `Write`, `apply_patch`) đầu tiên lên file không phải `*.md` bị chặn tới khi transcript của chính agent (subagent: `<transcript>/subagents/agent-<id>.jsonl`), sau lần compact cuối, có `Read` file `ponytail/SKILL.md`, `Skill` `ponytail` hoặc owner gõ `/ponytail` (Codex: lệnh có đường dẫn đó). Owner gõ dòng `tắt ponytail` thì tắt, `bật ponytail` thì bật lại; dòng gần nhất thắng. Test `tests/tooling/ponytail-ultra.test.mjs`.

| Đoạn | Khi nào | Làm đúng |
| --- | --- | --- |
| `Blocked HK16 ponytail: read the ponytail skill before the first code edit` | Sửa file không phải `*.md` khi chưa đọc skill từ lần compact cuối | Đọc đúng file lời chặn ghi (skill chỉ owner gọi nên agent không gọi `Skill` `ponytail`), rồi sửa lại |
| `PONYTAIL MODE ACTIVE — level:` | Đầu rule `.agents/rules/ponytail.md` của Antigravity | Làm theo rule ponytail ultra |

Cho qua khi: chưa cài `SKILL.md`, không có transcript, transcript không ở dạng Claude Code hay Codex, subagent không tìm thấy file transcript riêng. Lệnh shell ghi file (`>`, `Set-Content`) không qua cổng này. Antigravity: cổng chạy khi payload có `transcriptPath`, và vẫn có rule `.agents/rules/ponytail.md` do `setup.mjs` sinh (luôn bật). Codex chưa thử trong phiên thật; `tắt ponytail` chỉ chắc đọc được từ transcript Claude Code. Guard tìm skill ở checkout chính, nên worktree chưa cài skill vẫn qua cổng được.

## HK19: dọn worktree, nhánh đã gộp

Tầng: hook agent (`SessionStart`), chỉ báo. Owner 2026-12-13: nhánh local đã gộp phải tự xóa. Hook `SessionStart` (`startup`) chạy `scripts/tooling/worktree-clean.mjs` (luật giữ, xóa ở đầu file; test `tests/tooling/worktree-clean.test.mjs`); không chặn. Tay: `pnpm worktree:clean --dry-run`. Thư mục sót trong `.claude/worktrees` không còn là worktree (`git worktree remove` để lại `node_modules`) bị xóa khi chỉ chứa file tái tạo được và không đổi trong 30 phút.

## HK20: worktree chỉ tạo bằng `pnpm worktree:new`

Tầng: hook agent. Owner 2026-12-13: mọi worktree agent tạo nằm trong `.claude/worktrees/` để HK19 dọn được. `pnpm worktree:new <nhánh> [--base <ref>] [--name <thư mục>]` (`scripts/tooling/worktree-new.mjs`) fetch, tạo nhánh mới từ `origin/main`, cài dependency, in đường dẫn ở dòng cuối. Tool `EnterWorktree` và worktree app tạo cho session không qua lệnh shell nên không bị chặn.

| Đoạn đầu | Chặn gì | Làm đúng |
| --- | --- | --- |
| `Blocked HK20 worktree: worktrees are made by pnpm worktree:new under .claude/worktrees` | `git worktree add`, `git worktree move` (gồm `git -C`) | `pnpm worktree:new <nhánh>`; `list`, `remove`, `prune` vẫn được |

## HK21: subagent không chạy Fable, Astra, Carbon

Tầng: hook agent. Owner 2026-12-20: subagent không được chạy với model có tên chứa `fable`, `astra`, `carbon` (không phân biệt hoa thường); agent owner tự mở thì được. Không có câu owner nào mở khóa. Model của một lần spawn: tham số `model`; không có thì `model:` trong frontmatter `.claude/agents/<loại>.md` (repo rồi `~/.claude/agents/`); rồi biến `CLAUDE_CODE_SUBAGENT_MODEL`; rồi model của agent cha (model của lượt assistant gần nhất trong transcript của agent gọi). `subagent_type: fork` và `model: inherit` luôn lấy model cha. Mọi dòng `model` của frontmatter được so nguyên văn (comment, nháy, khóa trong nháy không che được tên cấm). Loại subagent dựng sẵn không có file agent (như `Explore`) và agent của plugin (`plugin:tên`, không tra file) rơi về model cha: trong phiên Fable owner tự mở, lời gọi bị chặn trừ khi truyền `model`. Thứ tự giữa biến `CLAUDE_CODE_SUBAGENT_MODEL` và tham số `model` chưa kiểm được, nên biến đó mang model cấm thì mọi `Agent`, `Task` đều bị chặn.

| Đoạn chặn | Chặn gì | Làm đúng |
| --- | --- | --- |
| `Blocked HK21: Fable, Astra and Carbon are blocked for subagents` | `Agent`, `Task` (Claude Code), `spawn_agent` (Codex, trường `model`), `invoke_subagent`, `swarm` (Antigravity), mọi tool MCP có tham số `model` (gồm tác vụ hẹn giờ), `Skill` có model cấm trong tham số hay frontmatter, `start_session` và `set_session_model` của app desktop có model cấm; `start_session` dạng fork hoặc không có `model` khi agent gọi đang chạy model cấm; fork khi agent cha đang chạy model cấm; `Workflow` có chuỗi trong nháy trông như mã model (chỉ chữ, số, `.`, `-`, `_`; không phải tệp `.md`) mang tên cấm (`'claude-fable-5-2'`, `"fable"`); `claude -p`, `codex exec`, `gemini`, `agy` kèm `-m`/`--model` cấm | Lời chặn chỉ báo ba model bị chặn (owner 2026-12-20), không gợi ý model khác |

Transcript không đọc được thì cho qua. Codex, Antigravity không ghi model thì tính theo model phiên có trong payload. File agent tìm theo tên file `<loại>.md`, không theo `name:` trong frontmatter. Không bắt: `codex exec -c model=...`, model đặt trong file cấu hình của CLI.

## HK22: gọi CLI agent khác cần owner duyệt

Tầng: hook agent. Owner 2026-12-20. Lệnh shell khởi động agent khác ở vị trí lệnh (sau `timeout`, `env`, `bash -c`, `cmd /c`, `npx`, `npm exec`...): `codex exec` (cả `codex e`), `claude -p`/`--print` (cả cụm cờ như `-dp`), `gemini`, `agy`; chỉ xem thông tin (`agy models`, `gemini --version`, `--help`) thì được. Qua khi owner đã gõ một dòng đúng `duyệt gọi CLI` (không phân biệt hoa thường, dòng riêng, không nằm trong đoạn dán); có hiệu lực tới khi owner gõ dòng `dừng gọi CLI`, `tắt gọi CLI`, `hủy gọi CLI` hoặc `không duyệt gọi CLI`. Luật này chạy sau mọi luật khác của guard, nên lệnh đã duyệt vẫn bị HK1-HK3, HK21 chặn.

| Đoạn chặn | Chặn gì | Làm đúng |
| --- | --- | --- |
| `Blocked HK22 CLI: starting another agent CLI needs the owner line "duyệt gọi CLI"` | Gọi CLI agent khác khi chưa có dòng duyệt, hoặc dòng thu hồi mới hơn | Làm trong phiên hiện tại (subagent), hoặc xin owner gõ `duyệt gọi CLI` |

HK22 là gờ giảm tốc, không phải sandbox: lệnh qua biến (`$c exec`), `Start-Process`, `node cli.js` hay CLI agent khác không bị thấy. Giới hạn: chỉ chắc với transcript Claude Code; rollout Codex thật chưa thấy bản ghi mà guard đọc nên lệnh giữ chặn, Antigravity không mở được; dòng duyệt nằm ngoài 16 MB cuối transcript thì mất; gọi qua `pnpm dlx` hoặc script không bị thấy.

## HK23: ghi chú handoff trước khi sửa tệp heavy

Tầng: hook agent (cổng sửa tệp heavy); các hook handoff còn lại chỉ ghi hoặc báo. Card #1668 (học theo `handoff.ps1` của PrintWork): mỗi nhánh một ghi chú handoff (trí nhớ ngắn hạn) gắn với card (trí nhớ dài hạn). `node scripts/tooling/handoff.mjs save --done "<đã xong>" --next "<bước tiếp>" [--blocked "<vướng>"] [--card <số>]` ghi `.dev/handoff/<nhánh>.json` ở checkout chính (mọi worktree dùng chung) và sửa một comment có dấu `<!-- handoff:<nhánh> -->` trên card (không tạo comment mới mỗi lần); `overview` in card `status:in-progress` kèm `x/y`, worktree với nhánh, PR, card, và các ghi chú, xóa ghi chú có PR đã merge hoặc nhánh đã mất; `resume` in ghi chú của nhánh hiện tại, hoặc comment trên card khi máy khác (thread cloud, PC khác) ghi sau; `save` in lại nội dung của máy khác trước khi thay. Card lấy từ `--card`, ghi chú cũ, hoặc dòng `Card:` trong commit của nhánh. `pre-tool-guard.mjs` chặn lần sửa đầu tiên (`Write`, `Edit`, `MultiEdit`, `NotebookEdit`, `apply_patch`) lên tệp tier heavy (`isHeavyFile` trong `scripts/docs/agents-rules.mjs`: `scripts/ci/`, `scripts/docs/`, `tests/ci-suites.json`, workflow, hook, `pc-ci`, migration, `src/worker/auth.mjs`, cấu hình `wrangler`, deploy CMS) tới khi nhánh của worktree chứa tệp có ghi chú `save`. Hook `scripts/tooling/hooks/handoff.mjs`: `SessionStart` (`startup`, `resume`) đưa `overview` vào context; `PreCompact` ghi ghi chú tự động (không gọi mạng, không tính cho cổng); `Stop` báo cho owner (`systemMessage`, không giữ lượt dừng) khi worktree có tệp heavy chưa commit mới hơn ghi chú, mỗi phiên một lần và lặp lại tối đa 30 phút một lần (ghi ở `.dev/handoff/.stop-reminded.json`); `statusLine` hiện `#<card> x/y` của nhánh từ ghi chú. `statusLine` mức project thay `statusLine` mức user trong repo này. Test `tests/tooling/handoff.test.mjs`.

| Đoạn | Khi nào | Làm đúng |
| --- | --- | --- |
| `Blocked HK23 handoff: save a handoff note before the first edit of a heavy-tier file` | Sửa tệp heavy khi nhánh của worktree chưa có ghi chú `save` | Chạy `handoff.mjs save` trong worktree đó, rồi sửa lại |
| `Reminder HK23 handoff: uncommitted heavy-tier files are newer than the handoff note` | `Stop` khi worktree có tệp heavy chưa commit sửa sau lần `save` cuối (một lần mỗi phiên, sau đó tối đa 30 phút một lần) | Chạy `handoff.mjs save` với việc đã xong và bước tiếp |

Cho qua khi: tệp ngoài project (không có `scripts/tooling/handoff.mjs`), HEAD tách rời, git lỗi. Lệnh shell ghi file không qua cổng. `overview` cần `gh`; `gh` lỗi thì chỉ in ghi chú local. Chưa thử trong phiên thật: `statusLine`, `PreCompact`, các hook của Codex.

## Khi hook lỗi hoặc vắng

| Hook | Lỗi thì |
| --- | --- |
| HK1-HK3 | Cho qua kèm nhắc `Reminder hook error: a session hook failed and let the call through`, ghi `.tmp/hooks/hook-errors.log`. Payload không đọc được: cho qua |
| Guard quá hạn | Host cho lệnh chạy mà không kiểm; hạn 30 giây ở mọi host, vì 10 giây từng hết khi PC tải nặng (2026-12-26) |
| HK7 | Thiếu bước: cho qua kèm cảnh báo; CI chạy lại `qa:docs`, ESLint |
| HK11 | Chặn |
| HK15 | Không in gì, tool vẫn chạy |
| HK16 | Thiếu `SKILL.md`, transcript hoặc lỗi: cho qua |
| HK21, HK22 | Transcript không đọc được: HK21 cho qua, HK22 giữ chặn |
| HK23 | Lỗi: cổng cho qua, hook không in gì |
| HK19 | `gh`, mạng lỗi hoặc hết 17 giây: một dòng `worktree-clean:`, không xóa thêm, phiên vẫn chạy |

## Giới hạn đã biết

Guard là lưới chống nhầm, không phải hàng rào chống cố ý. Hai chỗ đáng biết:

- Code trong `node -e`, `python -c`, `perl -e` không được đọc như lệnh shell.
- `scripts/tooling/hooks/pre-push.mjs` của worktree đang push sửa được, nên nhánh có thể tự đổi hook của nó; CI chạy lại `qa:docs`, ESLint.
