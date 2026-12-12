# Rule của các hook

Repo chạy trên hai lớp: check tất định (CI, `qa:docs`) và vài hook bảo vệ dưới đây (owner 2026-12-10, #1365). Hook chỉ chặn việc gây hại khó đảo ngược: lộ secret, phá lịch sử Git, tự gộp PR, ultracode khi owner chưa yêu cầu; HK6, HK15 và HK16 chỉ báo hoặc thêm context, không chặn (HK4, HK5, HK8-HK10, HK12-HK14 đã bỏ, mã không dùng lại). Mỗi lời chặn hoặc nhắc có một dòng ở đây: đoạn đầu nguyên văn, chặn gì, làm thế nào cho đúng; lời chặn kết thúc bằng `docs/operations/hooks.md#HKn`. Thêm hoặc đổi hook thì sửa dòng ở đây trong cùng PR; `tests/tooling/hooks-doc.test.mjs` đỏ khi một đoạn đầu viết sẵn trong script hook không có dòng ở đây. Cách hook tách lệnh đọc trong script và test của nó.

## Nơi đăng ký

| Nơi | Hook | Đăng ký ở |
| --- | --- | --- |
| Claude Code trên PC, thread local | HK1-HK3, HK6, HK11, HK15, HK16 | `.claude/settings.json`: `PreToolUse` (`pre-tool-guard.mjs`), `SessionStart` (`hooks/session-start.mjs`, `hooks/ponytail-ultra.mjs`), `SubagentStart` (`hooks/ponytail-ultra.mjs`), `PostToolUse`, `UserPromptExpansion` và `MessageDisplay` (`hooks/skill-announce.mjs`) |
| Git trên PC | HK7 | `pre-push` trong thư mục hook chung của clone, do `node scripts/tooling/setup.mjs` cài (`hooks/install.mjs`); chạy `scripts/tooling/hooks/pre-push.mjs` của chính nhánh đang push; nhánh chưa có file thì in `pre-push: ... is not in this branch yet` và cho qua |
| Codex | HK16 | `.codex/hooks.json`: `SessionStart` (`hooks/ponytail-ultra.mjs`); chạy khi owner đã trust hook trong Codex |
| Antigravity | HK1-HK3, HK16 (rule) | `.agents/hooks.json`: `run_command`, `read_file`, `write_file`, `edit_file`, `call_mcp_tool`, `mcp_*`, `list_resources`, `read_resource`, `invoke_subagent`, `define_subagent`, `generate_image` |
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

Guard là lớp phụ; check secret của `qa:docs` mới là gate. Guard không bắt: chuyển hướng shell (`<.env`), glob (`.en?`), chuỗi ghép từ nháy, Grep trong thư mục khác có file bí mật không bị gitignore. Hook có 10 giây, quá giờ thì tool vẫn chạy. Antigravity: guard không khởi động được thì tool vẫn chạy; `call_mcp_tool`, `mcp_*`, `read_resource`, `generate_image` không đi qua guard (#1327).

## HK2: không phá lịch sử Git, không tắt Git hook

Cùng hook.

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
| `Blocked HK3 merge: only the owner changes the repository visibility` | `gh repo edit --visibility`, `gh api` ghi `repos/<o>/<r>` với trường `visibility=`, `private=` hoặc thân từ file | Owner đổi trên GitHub (#1351) |
| `Blocked HK3 merge: only Owner gate writes the owner-gate status` | `gh api` ghi `statuses/<sha>` với `context=owner-gate`, hoặc từ file (`--input`, `key=@file`) | Để `merge-gate` ghi |

Các luật trên là lớp chặn phía agent; `merge-gate` (chỉ nó merge) và lượt kiểm `main` của `Card sweep` là lớp phát hiện. `gh pr merge` bị chặn với mọi cờ, kể cả `--help`; mọi tool MCP có chữ `merge` trong tên bị chặn, tool bật, tắt auto-merge chỉ được khi tắt.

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

Hook `PreToolUse` matcher `Workflow` (`scripts/tooling/hooks/ultracode.mjs`). Qua khi tin gần nhất của owner có cụm `dùng ultracode` (không phân biệt hoa thường, không sau `đừng`, `không`, `chưa`, `chẳng`); quyền hết ở tin owner kế. Tin của harness, tác vụ nền, peer không tính. Hook lỗi thì chặn.

| Đoạn chặn | Chặn gì | Làm đúng |
| --- | --- | --- |
| `Blocked HK11 ultracode: the owner's latest message does not say "dùng ultracode"` | Gọi Workflow khi tin owner gần nhất không có cụm | Làm không dùng Workflow, hoặc xin owner gõ cụm đó |
| `Blocked HK11 ultracode: the hook could not read the owner's latest message` | Không đọc được transcript | Như trên |
| `Blocked HK11 transcript: session transcripts are written by Claude Code only` | Write, Edit, `>` hoặc lệnh ghi file vào `~/.claude/projects/**/*.jsonl` hay `transcript_path` của phiên | Không sửa transcript; đọc thì được |

## HK15: báo skill vừa nạp

Hook `PostToolUse` matcher `Skill|Agent|Task`, `UserPromptExpansion` và `MessageDisplay` của `scripts/tooling/hooks/skill-announce.mjs` (owner 2026-12-12). Không chặn; dòng báo hiện cho owner (`systemMessage` trong CLI, `MessageDisplay` dưới câu trả lời trong app desktop), model không nhận. Payload lạ hoặc lỗi thì không in gì; mỗi lần chạy ghi một dòng vào `.tmp/hooks/skill-announce.log`.

| Đoạn | Khi nào | Làm đúng |
| --- | --- | --- |
| `Skill vừa nạp:` | Phiên gọi tool `Skill` (thêm `(subagent <loại>)` khi gọi trong subagent); owner gõ `/skill` (`UserPromptExpansion`, `expansion_type` `slash_command`); subagent xong (`Agent`): skill nó gọi, đọc từ `<transcript>/subagents/agent-<id>.jsonl`, cộng skill nạp sẵn qua `skills:` trong frontmatter của `.claude/agents/*.md` hoặc `~/.claude/agents/*.md` | Không cần làm gì |

Giới hạn (2026-12-12): skill của subagent chạy nền chỉ hiện khi subagent xong; app desktop chạy hook của bản checkout chính, không của worktree; Antigravity chưa có hook báo skill, Codex tự báo.

## HK16: ponytail luôn ở ultra

Owner 2026-12-13: "trong project này luôn bật ponytail ultra". Hook `SessionStart` và `SubagentStart` của `scripts/tooling/hooks/ponytail-ultra.mjs` thêm vào context bộ rule ponytail mức `ultra` (lọc từ `SKILL.md` đã cài; test `tests/tooling/ponytail-ultra.test.mjs`); không chặn.

| Đoạn | Khi nào | Làm đúng |
| --- | --- | --- |
| `PONYTAIL MODE ACTIVE — level:` | Đầu phiên, sau `/clear`, sau compact, đầu mỗi subagent | Làm theo rule ponytail ultra |

Codex chạy cùng script qua `.codex/hooks.json` sau khi owner trust hook một lần trong Codex TUI; Antigravity dùng rule `.agents/rules/ponytail.md` do `setup.mjs` sinh.

## Khi hook lỗi hoặc vắng

| Hook | Lỗi thì |
| --- | --- |
| HK1-HK3 | Cho qua kèm nhắc `Reminder hook error: a session hook failed and let the call through`, ghi `.tmp/hooks/hook-errors.log`. Payload không đọc được: cho qua |
| HK6 | Bỏ qua |
| HK7 | Thiếu bước: cho qua kèm cảnh báo; CI chạy lại `qa:docs`, ESLint |
| HK11 | Chặn |
| HK15 | Không in gì, tool vẫn chạy |
| HK16 | Thiếu `SKILL.md`: đoạn dự phòng ultra; lỗi khác: không thêm context, phiên vẫn chạy |

## Giới hạn đã biết

Guard là lưới chống nhầm, không phải hàng rào chống cố ý. Hai chỗ đáng biết:

- Code trong `node -e`, `python -c`, `perl -e` không được đọc như lệnh shell.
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
