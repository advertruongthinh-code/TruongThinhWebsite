# Bố cục thư mục local trên PC

Mọi thứ của project trên ổ E nằm trong `E:\TruongThinh-Website` (owner 2026-12-12). Thư mục này là clone Git chính;
những thứ không thuộc repo nằm trong `.local\`, Git và Graphify bỏ qua (`.gitignore`, `.graphifyignore`).

| Đường dẫn | Là gì |
| --- | --- |
| `E:\TruongThinh-Website` | Repo trên local: clone chính, nhánh `main`. Session, hook, Graphify dùng đường dẫn này. |
| `E:\TruongThinh-Website\.claude\worktrees\<tên>` | Worktree của từng session; `node scripts/tooling/worktree-clean.mjs` (HK19, chạy đầu phiên) gỡ worktree của PR đã gộp và xóa nhánh local đã vào `main`. |
| `E:\TruongThinh-Website\.local\backups` | Backup của `scripts/tooling/setup/backup.mjs` và backup tay. Tên thư mục giữ tiền tố `TruongThinh-Website-backup-` để hook guard chặn đọc. |
| `E:\TruongThinh-Website\.local\scratch` | Nháp, log thử nghiệm ngoài repo, giữ lại để tra. |
| `E:\TruongThinh-Website\.local\stale` | Bản copy cũ, worktree mồ côi, vỏ thư mục rỗng: chờ owner duyệt xóa. |
| `E:\tt-ci` | Ngoại lệ: runtime CI trên PC ([CI trên PC](pc-ci.md)). Task lịch ghim `E:\tt-ci\bin\<sha>`, mỗi `slot<n>\work` giữ một clone repo khoảng 1,5 GB (đặt trong cây repo thì Graphify, app, `git status` quét cả các clone đó), đường dẫn job đã sâu. Dời thì dừng task, đặt `TT_CI_DIR`, chạy lại `install-tasks.ps1` rồi mới move. |

## Quy tắc

- Không tạo thư mục mới ở gốc ổ E cho project: worktree vào `.claude\worktrees`, backup vào `.local\backups`, tài liệu nháp
  vào `.dev\docs\<chủ đề>\`, script nháp của agent vào scratchpad của session hoặc `.local\scratch`. `.tmp\` chỉ chứa
  output của script, hook, test.
- `backup.mjs verify` và `restore` tìm backup trong `.local\backups`, rồi đến thư mục cha của clone (chỗ backup cũ
  nằm trước 2026-12-12); bản copy được tìm theo đường dẫn nguồn, nên dời cả thư mục backup không làm hỏng backup.
- Xóa gì trong `.local\` cần owner duyệt.

## Chú thích thuật ngữ

- **Clone chính**: bản checkout Git đầu tiên của repo, các worktree dùng chung thư mục `.git` của nó.
- **Worktree**: thư mục checkout thêm của cùng repo, mỗi session một nhánh.
- **Worktree mồ côi**: thư mục còn file nhưng Git không còn ghi nhận là worktree.
- **Hook guard**: script `pre-tool-guard.mjs` chặn agent đọc file secret và thư mục backup.
