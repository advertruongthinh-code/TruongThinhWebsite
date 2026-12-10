# Spec, plan cho implementer và thread reviewer

Owner yêu cầu 2026-10-31. Lifecycle và human gate ở [Skill lifecycle](agent-rule-workflow-tools.md#skill-lifecycle); model, effort ở [Claude routing](agent-rule-model-routing.md#bảng-mặc-định).

## Thiết kế bằng EGM

Học theo PrintWork (owner 2026-11-21): việc lớn ([cỡ L](agent-rule-task-types-process.md#cỡ-việc): vượt [ngưỡng task dài](#ngưỡng-task-dài), đổi schema, auth, cấu hình deploy, tính năng mới, revamp) thiết kế bằng EGM theo mặc định (owner chọn trong đại tu ops#38, thay chỉ thị riêng từng việc của 2026-11-22), ba chặng. Skill EGM tắt tự gọi: gặp việc lớn, agent dừng trước code, CTA ghi lệnh `/egm-…` cho owner gõ.

1. Thiết kế: `/egm-bootstrap <cây thư mục> target_filename: EGM.md` (bỏ khi `EGM.md` mới hơn lần đổi code gần nhất), `/egm-brainstorm`, `/egm-draft`, `/egm-review-loop`. Nháp và report ghi vào `.tmp/egm/<slug>/` (dòng `EGM artifact directory: .tmp/egm/<slug>` trong prompt), không commit; gắn link vào card. Review EGM đạt thì agent tự chốt design (owner 2026-12-07), nội dung vào `docs/specs/`, PR ghi `Design: <link review hoặc card>` và `EGM: <link card Plan>` (`qa:docs` đòi khi vượt ngưỡng task dài).
2. Thi công, test, sửa lỗi: agent-skills tự gọi cùng `ponytail` ultra; lệnh trực tiếp của owner vào thẳng chặng này. `egm-lite` một lần mỗi đợt sửa nhỏ gom, không cho việc lẻ.
3. Nghiệm thu: five-axis review như mục dưới; việc lớn thì CTA ghi `/egm-drift-report docs/specs/`, lệch thì báo owner chọn sửa spec hay code.

Phỏng vấn (`egm-brainstorm`, `interview-me` hay câu hỏi thường): đáp án đoán sẵn chỉ nằm trong phạm vi câu owner đã nói; thêm thiết bị, trang hay tính năng owner chưa nhắc thì hỏi câu riêng, không kèm đáp án đoán (owner 2026-11-22).

Điểm nghẽn trong EGM (finding chặn, mâu thuẫn, thiếu dữ kiện; owner 2026-11-29): không tự chọn, không hỏi mở; đưa 2 tới 4 hướng có lợi, giá và một hướng đề xuất kèm lý do, hỏi owner như phỏng vấn ở trên.

Goldfish cần subagent ngữ cảnh mới: host không có thì dừng, không review trong cùng ngữ cảnh. PC đã cài `egm@egm` qua marketplace thì gỡ (`claude plugin uninstall egm@egm`); EGM cài ở scope project bằng `setup.mjs`.

## Spec và plan viết cho implementer yếu hơn

Thread implementer thường chạy model rẻ hơn với effort không cao (sonnet high, haiku xhigh), còn spec và plan do opus viết. Implementer không được phải tự ra quyết định thiết kế; mọi quyết định nằm sẵn trong spec, plan. Mỗi task trong plan ghi:

1. Mục tiêu một câu và requirement spec liên quan (link `R` số).
2. File và symbol cụ thể phải sửa (path đầy đủ, tên hàm, selector CSS), kèm hành vi hiện tại và hành vi muốn có.
3. Thứ tự bước; logic không hiển nhiên ghi pseudocode hoặc đoạn code mẫu, nêu lý do chọn cách đó.
4. Edge case và cách xử lý từng case (rỗng, lỗi tải, viewport phone 384px, VI/EN, reduced motion khi liên quan).
5. Ngoài phạm vi: file, hành vi không được đụng; file nóng phải giữ nguyên.
6. Kiểm: command chính xác (`pnpm qa:*`, test cụ thể) và kết quả mong đợi; acceptance criteria đo được, không viết "chạy đúng" hay "đẹp".
7. Bẫy đã biết: gotcha của module, PR hoặc issue cũ liên quan.

Implementer hỏi điều phối khi plan không trả lời được ([nguyên tắc](../../AGENTS.md#nguyên-tắc-làm-việc)); câu trả lời ghi lại vào plan (card) để thread sau không hỏi lại. Plan thiếu một trong bảy mục trên thì chưa đủ để giao implementer.

## Thread reviewer riêng cho task dài

### Ngưỡng task dài

Task là dài khi estimate trong plan, hoặc diff thực tế trước merge, khớp ít nhất một điều kiện:

| Điều kiện | Ngưỡng |
| --- | --- |
| `LOC` ([định nghĩa](issue-tracking.md#rule)) | từ 400 |
| File source/test bị sửa, thêm, xóa (trừ ảnh) | từ 8 |
| File nóng ([routing](agent-rule-model-routing.md#bảng-mặc-định)) | từ 2 |
| Vùng bị chạm: `src/site/`, CMS (`src/worker/`, `src/admin/`, `src/db/`, `src/cms/`), `scripts/` và `.github/workflows/`, `design-system/` (không tính file sinh từ site: `bundle.css`, `bundle.js`, `preview.html`; Markdown vẫn tính) | từ 2 vùng |

Lý do (suy luận): task từ `200 LOC` đã phải ghi estimate trên card; 400 là gấp đôi, cũng là mức một lần review còn đọc kỹ được. Task dưới ngưỡng giữ self-review five-axis, `ponytail-review` và gọi [vai kiểm tra](agent-rule-verification-roles.md#tầng-rủi-ro-gọi-vai-nào) theo tầng.

### Quy trình

1. Plan ghi trước task có dài không theo bảng trên. Diff vượt ngưỡng giữa chừng thì implementer báo điều phối ngay.
2. Implementer mở PR mang `hold` (máy gắn theo `OWNER_REVIEW`, hoặc tự gắn) để `Automerge` không gộp trước khi review xong; tự review và chạy `ponytail-review` như thường.
3. Điều phối mở thread reviewer (model, effort theo vai `code-reviewer` trong `scripts/tooling/routes.json`, độ khó theo [routing](agent-rule-model-routing.md#subagent-theo-vai-và-độ-khó); chạm CMS là K3), brief gồm link PR, spec, plan (card) và ngưỡng nào bị chạm. Reviewer không phải thread implementer.
4. Reviewer chỉ đọc, không push code. Đi đủ các bước:
   - `using-agent-skills` định tuyến, ghi dòng `Skill:` cho từng skill.
   - `code-review-and-quality` (five-axis) trên toàn diff, đọc cả code liên quan, không chỉ dòng đổi; `ponytail-review` target link PR.
   - Đối chiếu từng task trong plan và từng `R` trong spec: thiếu, sai, thừa phạm vi.
   - Persona và vai kiểm tra theo [tầng 3](agent-rule-verification-roles.md#tầng-rủi-ro-gọi-vai-nào), chạy dạng sibling review theo [Skill lifecycle](agent-rule-workflow-tools.md#skill-lifecycle) mục 6; reviewer hợp nhất kết quả.
   - Kiểm lại claim bằng tool (chạy test, Graphify blast radius); finding chưa tái hiện được ghi là nghi vấn.
5. Kết quả là review trên PR: mỗi finding có mức (chặn merge, nên sửa, nhỏ), `file:dòng`, nguyên nhân, cách sửa; cuối ghi kết luận đạt hoặc cần sửa.
6. Implementer sửa finding chặn merge và nên sửa, reviewer kiểm lại đúng các finding đó. Sau hai vòng vẫn còn finding chặn merge thì reviewer báo điều phối, không mở vòng ba.
7. Reviewer kết luận đạt thì PR ghi `Review: pass <SHA đã review> <link comment review>`; implementer chỉ gỡ `hold` tự gắn cho review. PR thuộc `OWNER_REVIEW`: agent gỡ `hold` khi review tầng 3 pass trên SHA đầu nhánh (owner 2026-12-07).

## Chú thích thuật ngữ

- **Implementer**: thread viết code theo plan đã duyệt.
- **Reviewer**: thread riêng chỉ review PR của implementer, không sửa code.
- **Persona**: agent review chuyên biệt của bộ agent-skills (code-reviewer, security-auditor, test-engineer, web-performance-auditor).
- **Finding**: một lỗi hoặc điểm cần sửa do review tìm ra.
- **File nóng**: file nhiều thread cùng sửa, dễ conflict.
- **Blast radius**: phạm vi code bị ảnh hưởng khi đổi một chỗ.
- **EGM**: Elephant-Goldfish Model, plugin thiết kế: Elephant giữ ngữ cảnh và viết nháp, Goldfish review với ngữ cảnh mới.
- **Wrap-up session**: phiên dọn cuối đợt khi mọi thread xong việc.
