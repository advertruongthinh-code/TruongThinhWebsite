# Nhánh, PR, tài nguyên chung và SSoT

Dời từ `AGENTS.md` (plan T26, đại tu ops#38); rule mọi task đều cần vẫn ở [AGENTS.md](../../AGENTS.md). Đọc khi mở nhánh, PR, gộp, dùng tài nguyên chung.

## Branch, PR và merge

- Mỗi card một branch ngắn từ `main` và đúng một PR, không PR lẻ tẻ (`qa:docs` chặn PR mở thứ hai cùng card); `main` là nhánh dài hạn duy nhất,
  GitHub tự xóa branch sau merge.
- Trước khi push, đo hoặc dựa vào số liệu: fetch `main` và đọc lại trang Trạng thái.
- Thread tự review PR (five-axis), gọi [vai kiểm tra](agent-rule-verification-roles.md) theo tầng, sửa finding,
  resolve review thread. Agent không tự gộp. PR khớp `OWNER_REVIEW` (`scripts/docs/agents-rules.mjs`) được workflow `Owner gate`
  gắn `hold`; agent gỡ khi review tầng 3 độc lập pass trên SHA đầu nhánh (`Review: pass <SHA> <link>`), không chờ owner (owner 2026-12-07: owner chỉ duyệt sản phẩm cuối); PR khác `Automerge` gộp khi CI, Docs, Owner gate xanh, kể cả
  khi thread không còn chạy. Giữ PR chờ duyệt bằng `hold`, không bằng draft (job ảnh evidence bỏ qua PR draft).
- PR tạo dạng draft thì thread tự bỏ draft khi CI xanh và hết lý do giữ;
  không nhờ owner bấm "Ready for review".
- PR conflict với `main`: merge `main` vào branch (không rebase, không force-push),
  tự resolve, chạy lại quick check, push; gộp theo câu trên.
- Giữ đúng phạm vi thread; bug ngoài phạm vi báo điều phối, không tự sửa.
- Tự test, debug, QA bằng tool (Playwright, adb, CDP); không nhờ owner thao tác tay
  trên điện thoại. Chỉ hỏi việc tool không làm được (cắm thiết bị, credential).

## Tài nguyên chung

- Mỗi artifact dùng chung (trang duyệt, trang tổng hợp) có đúng một thread đăng; thread khác gửi file
  cho thread đó, không tự đăng.
- Codex và việc nặng trên PC (Chrome đo, fps; trừ ChatGPT web) chạy từng việc một; điều phối cấp lượt,
  thread xong báo trả lượt.
- Điều phối đối chiếu rule trước khi chuyển lời nhờ owner; lời nhờ trái rule thì sửa ở thread, không chuyển.
- Hai thread không sửa cùng file nóng cùng lúc; điều phối tạo card và ghi link trong brief, việc owner giao thẳng thì thread tự tạo card.

## SSoT và living docs

| Nơi | Vai trò | Chứa |
| --- | --- | --- |
| GitHub `main` | SSoT sản phẩm | Code, script build/verify, README cài và chạy, spec sống đã duyệt, `design-system/`, `.agents/hooks.json`, `AGENTS.md` |
| Issues repo ops (private) | SSoT vận hành | Backlog, ADR, nháp chưa duyệt, trạng thái, trao đổi với owner, nhật ký triển khai |
| Library, `.tmp/` | Nháp tạm | Nháp EGM, ghi chú; không commit |

- Không đưa backlog, ADR, nháp, nhật ký trò chuyện hay file trạng thái vào repo site. Issue repo ops trỏ link về commit, tag, spec; repo site chỉ giữ link card.
- Living-docs gate, secret, evidence: rule ở [AGENTS.md](../../AGENTS.md#ssot-và-living-docs). Thay command, tooling, decision ngoài spec
  thì sửa doc sở hữu qua [docs index](../index.md). Main kiểm docs impact của worker trước nghiệm thu.
- Design System: PR đổi `design-system/` thì sau khi merge, chính thread đó
  publish lại claude.ai, một lần mỗi đợt ([design-system R5](../specs/design-system.md#r5-publish-lên-claudeai)).
  Thiết kế đã duyệt chưa code ghi trong spec sở hữu, không ghi vào `design-system/`. CI không kiểm được việc publish.
  Dòng `Nguồn:` của README component: [R6](../specs/design-system.md#r6-dòng-nguồn-và-gate-component).
- Project memory (`MEMORY.md` của Claude project, ngoài Git) chỉ giữ thứ repo không chứa: preference và cách làm việc của owner, thread nào sở hữu việc gì, device/Remote Control, link ngoài. Fact về repo (phase, active work, blocker, demo, command) thuộc trang Trạng thái hoặc doc sở hữu; memory chỉ link tới, không copy.
- Sửa agent: rule máy kiểm được thì thêm check [R11](../specs/docs-system.md#r11-rule-agentsmd-máy-kiểm-được) hoặc hook, không chỉ thêm chữ.
- Owner đổi cách làm việc: ghi memory; nếu đổi rule repo (branch, tool, gate) thì cập nhật `AGENTS.md`/doc sở hữu trong PR. Memory lệch `main` về fact repo: sửa memory.

## Chú thích thuật ngữ

- **SSoT**: single source of truth, nguồn chuẩn duy nhất.
- **Living-docs gate**: check bắt sửa spec cùng PR khi đổi file spec đó sở hữu.
- **Project memory**: bộ nhớ chung của các Claude session trong Claude project, nằm ngoài Git.
- **Artifact dùng chung**: trang claude.ai nhiều thread cùng dùng (trang duyệt, trang tổng hợp).
