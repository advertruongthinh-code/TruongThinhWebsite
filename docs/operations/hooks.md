# Rule của các hook

Repo chạy trên hai lớp: check tất định (CI, `qa:docs`) và vài hook bảo vệ dưới đây (owner 2026-12-10, ops#77). Hook chỉ chặn việc gây hại khó đảo ngược: lộ secret, phá lịch sử Git, tự gộp PR, ultracode khi owner chưa yêu cầu; HK6, HK15 và HK16 chỉ báo hoặc thêm context, không chặn (HK4, HK5, HK8-HK10, HK12-HK14 đã bỏ, mã không dùng lại). Rule về hình thức, quy trình không có hook; ngoại lệ HK17, HK18 (owner 2026-12-13) bắt Graphify, Serena chạy tất định. Mỗi lời chặn hoặc nhắc có một dòng ở đây: đoạn đầu nguyên văn, chặn gì, làm thế nào cho đúng; lời chặn kết thúc bằng `docs/operations/hooks.md#HKn`. Thêm hoặc đổi hook thì sửa dòng ở đây trong cùng PR (cả dòng `Nơi đăng ký`); câu chặn HK3 còn nhắc Automerge (đã tắt khi `CI_RUNNER` có giá trị), sửa cùng PR kế chạm `pre-tool-guard.mjs`; `tests/tooling/hooks-doc.test.mjs` đỏ khi một đoạn đầu viết sẵn trong script hook không có dòng ở đây.

## Nơi đăng ký

| Nơi | Hook | Đăng ký ở |
| --- | --- | --- |
| Claude Code trên PC, thread local | HK1-HK3, HK6, HK11, HK15-HK18 | `.claude/settings.json`: `PreToolUse` (`pre-tool-guard.mjs`, `hooks/graphify-guard.mjs`, `hooks/serena-remind.mjs`), `SessionStart` (`hooks/session-start.mjs`, `hooks/ponytail-ultra.mjs`; `compact`: `hooks/graphify-guard.mjs`), `SubagentStart` (`hooks/ponytail-ultra.mjs`), `PostToolUse` (`hooks/skill-announce.mjs`; `mcp__graphify__*`: `hooks/graphify-guard.mjs`), `UserPromptExpansion` và `MessageDisplay` (`hooks/skill-announce.mjs`), `SessionEnd` (`hooks/serena-remind.mjs`) |
| Git trên PC | HK7 | `pre-push` trong thư mục hook chung của clone, do `node scripts/tooling/setup.mjs` cài (`hooks/install.mjs`); chạy `scripts/tooling/hooks/pre-push.mjs` của chính nhánh đang push; nhánh chưa có file thì in `pre-push: ... is not in this branch yet` và cho qua |
| Codex | HK16 | `.codex/hooks.json`: `SessionStart` (`hooks/ponytail-ultra.mjs`); chạy khi owner đã trust hook trong Codex |
| Antigravity | HK1-HK3, HK16 (rule), HK17 | `.agents/hooks.json`: HK17 nhóm `truongthinh-graphify-guard` trên `read_file`; HK1-HK3 trên `run_command`, `read_file`, `write_file`, `edit_file`, `call_mcp_tool`, `mcp_*`, `list_resources`, `read_resource`, `invoke_subagent`, `define_subagent`, `generate_image` |
| Thread cloud | như PC, HK7 qua `core.hooksPath` | `scripts/tooling/cloud-setup.sh` ghi cùng bảng hook vào `~/.claude/settings.json` mức user và gỡ hook cũ của repo ở mọi event; clone thiếu script thì in `cloud-setup: scripts/tooling/<file> missing in this clone` và cho qua. Đổi bảng hook thì owner dán lại script vào environment |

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

Giới hạn biết trước, guard không bắt: chuyển hướng shell (`<.env`), glob (`.en?`, `.e*`), chuỗi ghép từ nháy (`'.e''nv'`), tên ngắn 8.3 viết thường không đuôi trong lệnh (`env~1`), Grep trong thư mục khác có file bí mật không bị gitignore. Guard là lớp phụ; check secret của `qa:docs` mới là gate. Hook có 10 giây; hook quá giờ thì tool vẫn chạy, nên lệnh dài bị chặn luôn. Antigravity chạy lệnh hook từ thư mục `.agents/` (lệnh `node ../scripts/...`); guard không khởi động được thì tool vẫn chạy; `call_mcp_tool`, `mcp_*`, `read_resource`, `generate_image` không đi qua guard (ops#39).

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
| `Blocked HK3 merge: only the owner and merge-gate merge PRs` | `gh pr merge` (gồm `--auto`), `gh api` ghi vào `pulls/<n>/merge` hoặc `merges` (gộp nhánh không qua PR), GraphQL `mergePullRequest`, `mergeBranch` | Để `merge-gate` gộp khi CI xanh và không có `hold`; `hold` chỉ khi owner yêu cầu |
| `Blocked HK3 merge: auto-merge merges without the owner gate` | GraphQL `enablePullRequestAutoMerge`, `allow_auto_merge=true`, `gh repo edit --enable-auto-merge`, tool `set_auto_merge` khi bật | Không bật; tắt thì được |
| `Blocked HK3 merge: pushing main skips the PR and the owner gate` | Push có đích là `main` (đoạn cuối của đích, gồm `HEAD:heads/main`; `HEAD`, `@` hoặc không refspec khi nhánh hiện tại, kể cả thư mục `-C`, là `main`), `--all`, `--branches`, refspec có `*`, refspec `:`, ghi `remote.*.push`; `gh api` ghi `git/refs/heads/main`, tạo ref `ref=refs/heads/main`, ghi `contents/<file>` không kèm `branch=` nhánh khác `main`, đổi tên nhánh thành `main` hoặc đổi tên `main`, đổi `default_branch=`; GraphQL `updateRef`, `updateRefs`, `createRef`, `createCommitOnBranch`. Git hook `pre-push.mjs` cũng từ chối mọi dòng có remote ref `refs/heads/main` (kể cả xóa), trước mọi bước HK7 | Push nhánh riêng, mở PR. Owner tự push `main` thì dùng `--no-verify` |
| `Blocked HK3 merge: only the owner changes the repository visibility` | `gh repo edit --visibility`, `gh api` ghi `repos/<o>/<r>` với trường `visibility=`, `private=` hoặc thân từ file | Owner đổi trên GitHub (design ops#63 bước 7.2) |
| `Blocked HK3 merge: only Owner gate writes the owner-gate status` | `gh api` ghi `statuses/<sha>` với `context=owner-gate`, hoặc từ file (`--input`, `key=@file`) | Để `merge-gate` ghi |

Repo private trên gói Free nên GitHub không có ruleset cho `main` (design ops#63, mục "Bảo vệ `main` khi không có ruleset"); các luật trên là lớp chặn phía agent, lượt kiểm `main` của `Card sweep` (issue-tracking rule 8) là lớp phát hiện. Giới hạn đã biết: lượt kiểm chạy code của `main`, nên một lần push vào `main` có thể tắt nó (`merge-gate` chạy bản ghim thì không); check run được nhận theo tên, không lọc theo workflow; PR gộp bằng rebase trên UI làm lượt kiểm đỏ (an toàn, không lọt).

`gh pr merge` bị chặn với mọi cờ, kể cả `--help`. `gh` được đọc theo area, action sau cờ chung (`-R`, `--repo`); `gh api` đọc cả `-XPUT`, lấy cờ method cuối như `gh`, mọi method tường minh khác `GET` là ghi, không method mà có trường (`-f`, `-F`, `--field`, `--raw-field`, `--input`, cả dạng dính `-fkey=v`) là ghi; đường dẫn bỏ `?`, `#`, bỏ `https://<host>`, giải mã `%2F`; GraphQL từ file (`@file`, `--input`) và `gh alias set` có `merge`, `api` bị chặn vì hook không đọc được. Mọi tool MCP có chữ `merge` trong tên bị chặn; tool bật, tắt auto-merge chỉ được khi tắt.

## HK6: tổng quan đầu phiên

Hook `SessionStart` của `scripts/tooling/hooks/session-start.mjs`; không chặn. In tổng quan từ GitHub (`scripts/tooling/hooks/overview.mjs`, tối đa 20 dòng, 2 lệnh `gh`, repo issue là `CARD_REPO` trong `scripts/docs/agents-rules.mjs`): card đang làm, card chờ owner, Plan đang chạy, PR mở có `hold` hoặc draft.

| Đoạn | Khi nào | Làm đúng |
| --- | --- | --- |
| `Overview HK6: GitHub is not readable` | `gh` lỗi (mạng, hạn mức, đăng nhập) | Làm tiếp; đọc card bằng tay khi cần |

## HK7: pre-push

Git hook `pre-push` chạy `scripts/tooling/hooks/pre-push.mjs`: `qa:docs` (`PR_BODY="(pre-push)"`), rồi ESLint trên dòng đổi (`lint-changed.mjs`). Tổng 8 phút; agent chạy `git push` với thời gian chờ 600.000 ms. CI chạy lại cả hai.

| Đoạn | Khi nào | Làm đúng |
| --- | --- | --- |
| `Blocked HK7 pre-push: a pre-push step failed` | `qa:docs` hoặc ESLint dòng đổi đỏ | Sửa lỗi in kèm |
| `Warning HK7 pre-push: a step could not run` | Nhánh cũ thiếu script, thiếu `node_modules` | Push qua; làm theo lệnh in kèm (merge `main`, `pnpm install`) |

## HK11: ultracode chỉ khi owner yêu cầu

Hook `PreToolUse` matcher `Workflow`, logic ở `scripts/tooling/hooks/ultracode.mjs`, đọc transcript bằng `transcript.mjs`. Qua khi tin gần nhất của owner có cụm `dùng ultracode` ở bất kỳ đâu, không phân biệt hoa thường; chữ `ultracode` đơn lẻ không tính; quyền hết ở tin owner kế. Tin owner là bản ghi `user` của transcript có `origin.kind` `human` (CLI: không có `origin`, không phải chữ của harness); thông báo tác vụ nền, tin `SendMessage` (peer), tóm tắt compaction, sự kiện CI, nhắc của harness, kết quả tool không tính. Hook lỗi thì chặn (CI không thấy Workflow).

| Đoạn chặn | Chặn gì | Làm đúng |
| --- | --- | --- |
| `Blocked HK11 ultracode: the owner's latest message does not say "dùng ultracode"` | Gọi Workflow khi tin owner gần nhất không có cụm | Làm không dùng Workflow, hoặc xin owner gõ cụm đó |
| `Blocked HK11 ultracode: the hook could not read the owner's latest message` | Không đọc được transcript | Như trên |
| `Blocked HK11 transcript: session transcripts are written by Claude Code only` | Write, Edit, `>` hoặc lệnh ghi file vào `~/.claude/projects/**/*.jsonl` hay `transcript_path` của phiên | Không sửa transcript; đọc thì được |

Nhắc `<system-reminder>` trong bản ghi của owner bị bỏ trước khi so; câu phủ định (`đừng`, `không`, `chưa`, `chẳng` trước cụm) không mở cổng; lệnh `/…` owner gõ là tin mới nhất và không mở cổng; transcript có bản ghi mang `origin` thì bản ghi không `origin` không tính là tin owner.

Chưa thử (TH-11): hook có thấy tool `Workflow` không; cách CLI tương tác ghi tin owner.

## HK15: báo skill vừa nạp

Hook `PostToolUse` matcher `Skill|Agent|Task`, `UserPromptExpansion` và `MessageDisplay` của `scripts/tooling/hooks/skill-announce.mjs` (owner 2026-12-12). Không chặn, không gọi mạng, chỉ dùng module có sẵn của Node; payload lạ hoặc lỗi thì không in gì. Dòng báo đi hai đường, model không nhận đường nào nên không phải tự viết dòng `Skill:`:

- `systemMessage`: CLI in trong terminal. App desktop không hiện (owner thử ở chế độ focus, 2026-12-13; transcript phiên đó có `hook_system_message` `Skill vừa nạp: ponytail-help`, nên hook đã chạy).
- `MessageDisplay`: dòng của prompt hiện tại được giữ ở `.tmp/hooks/skills-<session>.json` (một prompt mỗi phiên, prompt mới thì làm lại) và thêm dưới chữ của mỗi câu trả lời trong prompt đó qua `displayContent`. Chỉ đổi phần hiển thị: transcript và model giữ bản gốc. Mỗi câu trả lời nhận đủ mọi dòng của prompt, vì chế độ focus chỉ hiện câu cuối; ngoài focus, các dòng lặp lại dưới từng câu trả lời của prompt đó. Đã thử với Claude Code 2.1.345: luồng `stream-json` (đường app desktop đọc) và terminal đều có dòng cuối câu trả lời.

Mỗi lần chạy ghi một dòng vào `.tmp/hooks/skill-announce.log` (thời gian, phiên, event, đã in gì), để phân biệt hook không chạy với app không hiện.

| Đoạn | Khi nào | Làm đúng |
| --- | --- | --- |
| `Skill vừa nạp:` | Phiên gọi tool `Skill` (thêm `(subagent <loại>)` khi gọi trong subagent); owner gõ `/skill` (`UserPromptExpansion`, `expansion_type` `slash_command`); subagent xong (`Agent`): skill nó gọi, đọc từ `<transcript>/subagents/agent-<id>.jsonl`, cộng skill nạp sẵn qua `skills:` trong frontmatter của `.claude/agents/*.md` hoặc `~/.claude/agents/*.md` | Không cần làm gì |

Giới hạn đã thử (2026-12-12, Claude Code 2.1.345):

- Dòng báo của skill gọi trong subagent chỉ nằm trong transcript của subagent; phiên chính thấy skill đó khi subagent xong (dòng `Agent`). Subagent chạy nền: lúc `Agent` trả về, subagent chưa nạp gì, nên chỉ báo skill nạp sẵn. `SubagentStart` nhận `systemMessage` nhưng dòng cũng chỉ nằm trong transcript của subagent, nên không đăng ký.
- Agent của plugin nạp sẵn skill không được đọc; chỉ agent của project và của user.
- App desktop: phiên trong worktree nạp `.claude/` (skill, hook) của bản checkout chính `E:\TruongThinh-Website`, không phải của worktree (skill nạp từ `E:\TruongThinh-Website\.claude\skills`; hook mới chỉ có trong worktree không chạy). Hook chạy trong app khi bản checkout chính có commit thêm hook.
- Antigravity: theo tài liệu hook (đọc 2026-12-12), `PostToolUse` chỉ trả `{}`, `PreToolUse` với `allow` không có trường hiện cho người dùng, không có sự kiện hay tool riêng khi nạp skill (agent đọc `SKILL.md`); `injectSteps.errorMessage` của `PostInvocation` hiện cho người dùng nhưng đánh dấu lượt là lỗi. Nên chưa có hook báo skill cho Antigravity.
- Codex tự báo skill đã dùng, không cần hook.

## HK16: ponytail luôn ở ultra

Owner 2026-12-13: "trong project này luôn bật ponytail ultra". Hook `SessionStart` (matcher `startup|resume|clear|compact`) và `SubagentStart` của `scripts/tooling/hooks/ponytail-ultra.mjs` đưa vào context (`hookSpecificOutput.additionalContext`) bộ rule ponytail mở đầu bằng `PONYTAIL MODE ACTIVE — level: ultra`. Nội dung là `SKILL.md` của ponytail do `setup.mjs` cài (`.claude/skills/`, rồi `.agents/skills/`, rồi plugin cloud), bỏ frontmatter, chỉ giữ dòng bảng level và ví dụ của `ultra`, cách lọc như upstream (`filterSkillBodyForMode`). Không có tracker đổi mode. Không đọc được `SKILL.md` thì dùng đoạn dự phòng ngắn, vẫn `ultra`; lỗi khác thì không in gì; không chặn.

| Đoạn | Khi nào | Làm đúng |
| --- | --- | --- |
| `PONYTAIL MODE ACTIVE — level:` | Đầu phiên, sau `/clear`, sau compact, đầu mỗi subagent | Làm theo rule ponytail ultra |

- Codex: cùng script qua `.codex/hooks.json` (`SessionStart`). Codex chỉ chạy hook đã được trust: `codex exec` trong repo (đã trust project) bỏ qua hook mới, không báo (thử 2026-12-13). Owner trust hook một lần trong Codex TUI; đổi hook thì Codex hỏi lại. Không dùng `--dangerously-bypass-hook-trust`.
- Antigravity: không có hook thêm context đầu phiên, nên `setup.mjs` sinh rule luôn bật `.agents/rules/ponytail.md` từ cùng `SKILL.md`, cùng cách lọc; rule tính trọn byte vào ngân sách nạp sẵn 20k token.
- Upstream bật mode bằng hook của plugin; repo không chạy lifecycle hook upstream (TOOLING.md, mục "Không cài"), nên hook này là bản riêng của project.

## HK17: Graphify trước khi đọc hoặc tìm thô

Hook chính chủ của Graphify (`graphify hook-guard`, bản `graphify install --project --strict` ghi) ở chế độ strict, chạy qua `scripts/tooling/hooks/graphify-guard.mjs` và `graphify_hook.py` với bản `graphifyy` ghim (owner 2026-12-13). `PreToolUse` `Read|Glob|Bash|Grep`: mỗi phiên, lần `Read` đầu tiên một file graph có (code, Markdown) hoặc lần `Grep` đầu tiên trong project bị chặn một lần; các lần sau chỉ nhận vài dòng gợi ý. Không chặn khi graph cũ (`graphify-out/needs_update`), khi có query trong 30 phút qua (CLI, wrapper hoặc MCP `graphify`: hook `PostToolUse` ghi dấu query), với file graph không có (JSON, YAML, HTML) hay ngoài project; `Bash` và `Glob` chỉ gợi ý. `SessionStart` `compact`: trả lại lượt chặn và nhắc graph sau khi nén ngữ cảnh. Graph là của checkout đang làm; worktree chưa có graph riêng thì dùng graph của checkout chính và chỉ gợi ý, không chặn (MCP của phiên worktree phục vụ graph của worktree). Dấu query chung cho cả checkout trong 30 phút, nên khi nhiều phiên song song query thường xuyên thì strict hiếm khi chặn. Lượt chặn tính theo `session_id`, subagent dùng chung với phiên chính (upstream `_mark_session_denied`). Upstream thiếu `.mjs` trong danh sách file (Graphify-Labs/graphify#6034), `graphify_hook.py` thêm `.mjs`, `.mts`, `.cts`.

| Đoạn chặn | Chặn gì | Làm đúng |
| --- | --- | --- |
| `graphify strict mode:` | `Read` file graph có hoặc `Grep` đầu phiên khi chưa query graph | Query MCP `graphify` (`query_graph`, `get_node`, `shortest_path`; `ToolSearch` "graphify" nạp tool), rồi gọi lại; lời chặn ghi sẵn file nên query. Wrapper `invoke-graphify.ps1` cũng tính nhưng lỗi ở worktree mới (bước supplemental) |

Antigravity: `hook-guard gemini` trên `read_file` trả `allow` kèm một dòng nhắc graph; chưa thử Antigravity có đưa dòng đó cho model không. Codex: upstream chỉ có `hook-check` không làm gì, nên `.codex/hooks.json` không có HK17. Thread cloud: không cài Graphify nên hook không in gì.

## HK18: Serena khi tìm, đọc code liên tiếp

Hook chính chủ của Serena (`serena-hooks`, tài liệu "Optional Hooks" của oraios/serena), chạy qua `scripts/tooling/hooks/serena-remind.mjs` và `serena_hook.py` bằng lệnh `uvx` và môi trường của MCP `serena` trong `.mcp.json` (bộ đếm ở `.tooling/serena/`, không ở `~/.serena`). `PreToolUse` `Read|Grep|Bash|mcp__serena__*` (`remind`): 3 lần `Grep`, 3 lần đọc file code hoặc 4 lần xen kẽ liên tiếp mà không gọi tool symbol của Serena thì lần gọi đó bị chặn; gọi lại là qua, tối đa một lần chặn mỗi 2 phút, tool symbol của Serena đặt lại bộ đếm. `SessionEnd` (`cleanup`) xóa bộ đếm của phiên. Không dùng `activate` (bảo gọi `activate_project`, `--project-from-cwd` không có tool đó) và `auto-approve` (bỏ qua hỏi quyền của owner). `serena_hook.py` thêm `.mjs`, `.cjs`, `.mts`, `.cts` vào danh sách file code của Serena. `.serena/project.yml` bỏ language server `python`: nó cần `uv` trong PATH mà tiến trình MCP không có, và một server lỗi làm mọi tool symbol lỗi (44 trên 53 lần MCP Serena khởi động ngày 12-13/12 bị vậy).

| Đoạn chặn | Chặn gì | Làm đúng |
| --- | --- | --- |
| `Too many consecutive grep calls without using symbolic tools.` | `Grep` (hoặc `grep`, `rg` trong `Bash`) thứ 3 liên tiếp | Dùng `find_symbol`, `get_symbols_overview`, `find_referencing_symbols` của MCP `serena`; cần grep thì gọi lại |
| `Too many consecutive read calls of files without using symbolic tools.` | Lần đọc file code thứ 3 liên tiếp (`Read`, `cat`, `head` trong `Bash`) | Như trên |
| `Too many consecutive non-symbolic tool calls (mixed grep and read).` | Lần thứ 4 xen kẽ grep và đọc code | Như trên |

Antigravity: Serena không có hook cho Antigravity. Codex: `serena-hooks` có `--client=codex` nhưng chưa nối vào `.codex/hooks.json` (Codex chỉ chạy hook owner đã trust). Thread cloud: bảng hook có dòng HK18, chạy khi owner dán lại `cloud-setup.sh`.

## Khi hook lỗi hoặc vắng

| Hook | Lỗi thì |
| --- | --- |
| HK1-HK3 | Cho qua kèm nhắc `Reminder hook error: a session hook failed and let the call through`, ghi `.tmp/hooks/hook-errors.log`. Payload không đọc được: cho qua |
| HK6 | Bỏ qua |
| HK7 | Thiếu bước: cho qua kèm cảnh báo; CI chạy lại `qa:docs`, ESLint |
| HK11 | Chặn |
| HK15 | Không in gì, tool vẫn chạy |
| HK16 | Thiếu `SKILL.md`: đoạn dự phòng ultra; lỗi khác: không thêm context, phiên vẫn chạy |
| HK17, HK18 | Chưa cài, hết 8 giây hoặc lỗi: không in gì, tool vẫn chạy (Antigravity: `allow`) |

## Giới hạn đã biết

Guard là lưới chống nhầm, không phải hàng rào chống cố ý; lớp chính là `merge-gate` (chỉ nó merge; mỗi phút kiểm chuỗi cha của `main`), vì repo private trên Free không có ruleset. Những chỗ sau hook không bắt, mỗi chỗ một dòng:

- Code trong `node -e`, `python -c`, `perl -e` không được đọc như lệnh shell.
- `rg`, `test` hay lệnh khác chỉ nhắc tên biến token (`GH_TOKEN`) không bị chặn; chỉ `printenv`, `$GH_TOKEN`, `oauth_token` bị chặn.
- Chữ chuyển hướng nằm trong ngoặc (`"> .git/hooks/x"`) được coi là chữ, không phải ghi file.
- `git credential-store get` và trình giúp credential khác ngoài `git credential`, `gh auth git-credential` không bị chặn.
- `gh alias import` không bị đọc.
- Đường dẫn merge REST có dấu `/` ở cuối (`pulls/1/merge/`) không bị nhận.
- `cloud-setup.sh` lấy clone đầu tiên theo tên dưới `/home/user` khi không tìm thấy repo của thư mục làm việc.
- HK11 chỉ nhận phủ định `đừng`, `không`, `chưa`, `chẳng` ngay trước "dùng ultracode"; cách nói phủ định khác vẫn mở cổng.
- Ký tự thoát của shell (`don\'t`, dấu huyền PowerShell) có thể làm lệch cách tách từ (security L1); để card sau.
- Biến môi trường đặt bằng PowerShell qua `[Environment]::SetEnvironmentVariable('GIT_CONFIG_...')` hoặc `Set-Item Env:GIT_CONFIG_...` không bị chặn; chỉ `NAME=`, `export` và `$env:NAME =` bị chặn.
- Một trình chạy lệnh nằm trong chữ ngoặc của cùng lệnh (`--title "time the env check"`, `-m "add source map"`) làm thân heredoc bị đọc như lệnh, nên có thể chặn nhầm.
- `cp -at <dir>`, `cp -t<dir>` (cờ `-t` gộp hoặc dính giá trị) không được nhận là đích.
- `HOME=` xuất hiện như tham số (`grep HOME=x file`) bị chặn nhầm.
- `<<` sau một comment `#` (`echo hi # <<EOF`) hoặc trong phép tính `$((1<<EOF))` bị đọc như heredoc, nên các dòng sau tới `EOF` không được kiểm (có từ trước PR #1253).
- `scripts/tooling/hooks/pre-push.mjs` của worktree đang push sửa được, nên nhánh có thể tự đổi hook của nó; CI chạy lại `qa:docs`, ESLint.

## Chú thích thuật ngữ

- **Hook**: script tự chạy trước lệnh của agent hoặc đầu phiên để chặn hoặc báo.
- **PreToolUse, SessionStart**: hook chạy trước một tool, đầu phiên.
- **PostToolUse, UserPromptExpansion**: hook chạy sau một tool, khi lệnh `/...` owner gõ được mở thành prompt.
- **additionalContext**: trường JSON hook trả về, Claude Code và Codex thêm vào context của model.
- **systemMessage**: trường JSON hook trả về, Claude Code hiện cho người dùng, không gửi cho model.
- **Subagent**: agent con do phiên chính gọi qua tool `Agent`, có transcript riêng.
- **Git hook, pre-push**: lệnh Git tự chạy; pre-push chạy trước khi push.
- **HKn**: mã hook.
- **Heredoc**: cú pháp shell ghi nhiều dòng vào một lệnh (`<<`).
- **Transcript**: file JSONL ghi mọi tin và lời gọi tool của phiên.
- **Thread cloud**: thread Claude project chạy trên máy ảo.
