# Skill, MCP và vận hành tool

Nguồn rule duy nhất về skill, MCP và cách vận hành tool. Cài đặt ở [TOOLING](TOOLING.md); command ở [scripts map](agent-rule-scripts.md); skill theo loại việc ở [web](agent-rule-task-types-web.md), [code](agent-rule-task-types-code.md), [quy trình](agent-rule-task-types-process.md).

## Skill lifecycle

Host agent là Claude Code (PC, thread Claude project) hoặc Antigravity; rule dưới áp dụng như nhau.

1. Bắt đầu mỗi task bằng `using-agent-skills`: định tuyến catalog skill, dùng mọi skill có trigger khớp, trong [trần 5 skill](agent-rule-task-types-process.md#trần-skill); không chạy skill không liên quan chỉ để đủ số lượng.
2. Mỗi lần dùng một skill (tự chọn, owner gọi `/`, hoặc nạp giữa task), ghi ra chat trước khi dùng: `Skill: <tên> - <lý do>`; subagent mở báo cáo bằng các dòng đó, thread chính chép lại cho owner. Mọi role đọc đủ `SKILL.md` và Reference Checklist skill yêu cầu; main kiểm claim này khi dùng worker, reviewer; không kiểm được thì fail closed, báo blocker.
3. Feature hoặc thay đổi đáng kể: `interview-me` → `idea-refine` khi ý tưởng còn mơ hồ → `constraint-driven-development` khi chưa có quality bar → thiết kế bằng `spec-driven-development`, hoặc EGM cho việc lớn ([Plan và review](agent-rule-plan-review.md#thiết-kế-bằng-egm)) → owner duyệt design → `planning-and-task-breakdown` → owner duyệt plan → execution. Không code trước hai human gate.
4. Sau plan đã duyệt, main đánh giá ambiguity, scope, risk, verifiability rồi tự làm hoặc giao worker, reviewer có ownership rõ. Model, effort theo [routing](agent-rule-model-routing.md#subagent-theo-vai-và-độ-khó); route thấp nhận brief cụ thể hơn. Worker packet trỏ spec và task đã duyệt, không rút gọn intent.
5. Definition of Done và Reference Checklist là acceptance gate.
6. Persona chỉ chạy dạng sibling review task do main điều phối; persona không gọi persona, trừ `egm-synthesizer`, `egm-bootstrap-orchestrator` (chạy đàn Goldfish, worker). Parallel review chỉ khi các góc kiểm độc lập và rủi ro đủ lớn; main hợp nhất kết quả.

## Tool

| Việc | Tool |
| --- | --- |
| Hình thức, số đo, motion, component | [Design System](../../design-system/README.md) trước Graphify |
| Kiến trúc, quan hệ, blast radius | Graphify trước |
| Declaration, reference, diagnostics | Serena; literal dùng `rg` |
| QA trình duyệt và evidence | Playwright, CDP script |
| Debug runtime trình duyệt | Chrome DevTools MCP, chỉ chạy không cửa sổ; không thay QA gate |
| UI Windows | Computer Use, theo [AGENTS.md](../../AGENTS.md#bắt-đầu) |

## Skill routing

- Skill, persona, lệnh: scope project, `setup.mjs` cài ([TOOLING](TOOLING.md#cài-đặt)), gắn cờ tắt tự gọi cho caveman. EGM tắt tự gọi: CTA ghi `/egm-…` cho owner gõ; hỏi từng câu kiểu `interview-me`; `egm-lite` một lần mỗi đợt sửa nhỏ gom. `EGM.md`, báo cáo EGM không commit.
- Đụng web (HTML, CSS, JS client, kể cả review, QA): `modern-web-guidance` (`search` rồi `retrieve`) trước khi làm; extension, user script: `chrome-extensions`.
- `/build auto` không thay hai human gate. Rule/context: `context-engineering`. Durable decision: `documentation-and-adrs`, ghi thành issue label `adr` trong repo ops. Xóa consumed document: `deprecation-and-migration` trước.

## Automation

- Không chạy lại hook, watcher, wrapper, launcher mechanics sau edit; không thêm/sửa lifecycle hook ngoài approved tooling repair.
- Thread cloud, lệnh đầu: `cat .env.canary` (guard phải chặn; không thì báo owner "guard cloud không chạy, chỉ còn CI"), `pnpm install --frozen-lockfile`, `setup.mjs --cloud` khi thiếu `.tooling/host.json`. GitHub chỉ qua `gh api` REST. Hook phiên, Git hook ở scope user do `cloud-setup.sh` cài.

## Ponytail

- Ultra luôn bật khi code. Persona review (tầng 7) chạy `ponytail-review`. Git hook pre-push (PC; cloud do setup script cài) chặn khi cắt được trên 20 dòng, thiếu hoặc hỏng thì cảnh báo; không pre-commit. Owner đồng ý bỏ qua một verdict: dòng `Ponytail: owner bỏ qua - <link> - <mã diff>` ([TOOLING](TOOLING.md#git-hook)). Không dùng `--no-verify`.
- Review xét bug, bảo mật, tải, test, độ phức tạp; không thay five-axis review.
- Shortcut có chủ đích ghi `shortcut: <giới hạn>, <khi nào quay lại>`; `qa:docs` chặn marker mới thiếu phần sau, cảnh báo PR chạm file có marker. Nợ ghi vào card "Nợ kỹ thuật", không tạo file ledger.
- Audit (`ponytail-audit`, `ponytail-debt` và vai audit theo [loại việc](agent-rule-task-types-process.md#việc-hiếm-hoặc-không-ra-pr)) mở khi marker tăng từ 3, đã gộp 150 PR code kể từ audit trước, hoặc owner gọi.

## Impeccable

- Sau UI change chạy `impeccable detect` một lần trên URL của `pnpm dev`. Exit 2 là có lỗi; exit 1 là không quét được, phải báo.
- `critique`, `audit` trước khi sửa giao diện có sẵn; `polish`, `harden` trước khi xong. Một khu vực mỗi lần.

## Graphify

- Truy vấn code, tài liệu, quan hệ, blast radius dùng Graphify trước; tìm literal hoặc đã biết file thì `rg`, đọc file.
- Bản scope project (`.mcp.json`, wrapper [scripts](agent-rule-scripts.md)) tự refresh AST, fail closed; xem [graphify](graphify.md). Connector Graphify chỉ khi không dùng được bản PC (thread cloud, bản project bị chặn, lỗi xác thực). Cấm Graphify Labs cloud.
- Exit 3 là tên mơ hồ: chọn tên cụ thể. Exit 4 là không có node: chuyển `rg`. Cạnh `INFERRED` phải kiểm lại.
- Watcher tự nạp lại graph khoảng 30 giây sau khi lưu; vừa sửa file thì query qua wrapper. Semantic index chỉ build khi owner yêu cầu.

## Serena

- Cấu hình `.serena/project.yml`; chỉ đọc, sửa file bằng Edit. Dùng sau Graphify: `get_symbols_overview`, `find_symbol` (`include_body`), `find_referencing_symbols`, `get_diagnostics_for_file`.
- Không `onboarding`, không ghi Serena memory. Số dòng tính từ 0. Serena lỗi: chuyển `rg`, ghi fallback trong handoff.

## Chrome DevTools

- Chỉ debug runtime, luôn `--headless`; ưu tiên `take_snapshot`, `take_screenshot` chỉ khi cần nhìn.

## Chú thích thuật ngữ

- **Sibling review task**: task review ngang hàng do main agent tạo và hợp nhất.
- **Human gate**: điểm dừng bắt buộc để owner duyệt artifact trước khi sang phase kế tiếp.
- **Host agent**: agent đang chạy task.
- **MCP**: protocol kết nối agent với tool/service.
- **Connector**: MCP gắn vào tài khoản claude.ai, dùng khi bản ở PC không dùng được.
- **Semantic index**: chỉ mục nội dung có ý nghĩa do Graphify trích xuất.
