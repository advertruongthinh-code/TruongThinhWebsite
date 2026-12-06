# Rule của các hook

Mỗi hook cưỡng chế một rule trong [AGENTS.md](../../AGENTS.md); mã `HKn` đứng ngay sau câu rule đó. Mỗi hook có một dòng ở đây: đoạn đầu nguyên văn của lời chặn, chặn gì, làm thế nào cho đúng. Thêm hoặc đổi hook thì sửa rule trong `AGENTS.md` và dòng ở đây trong cùng PR.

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

Lỗi đọc lệnh hoặc không nạp được `issue-pr-guard.mjs` (thread cloud chỉ có `pre-tool-guard.mjs` chép riêng): hook cho lệnh qua, không chặn. `qa:docs` ở CI kiểm lại tiêu đề và thân PR; thân issue chỉ kiểm khi tạo bằng hook hoặc `card.mjs`.

## Chú thích thuật ngữ

- **Hook**: script tự chạy trước hoặc sau lệnh của agent để chặn hoặc nhắc.
- **PreToolUse**: loại hook chạy trước khi agent dùng một tool.
- **HKn**: mã hook; ngay sau rule trong `AGENTS.md` là hook cưỡng chế rule đó.
- **Thân issue, thân PR**: phần mô tả, khác tiêu đề.
- **Heredoc**: cú pháp shell ghi nhiều dòng vào một lệnh (`<<`).
