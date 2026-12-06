# Quy trình: tầng skill, cỡ việc, việc hiếm

Phân tầng, trần skill, cỡ việc (owner duyệt "đưa cả bốn" 2026-12-06) và các loại việc hiếm hoặc không ra PR. Loại việc thường ở [web](agent-rule-task-types-web.md), [code](agent-rule-task-types-code.md); ký hiệu GS, PW, DT, MWG, CF như hai file đó.

## Phân tầng

Khi mâu thuẫn: lệnh owner, rồi `AGENTS.md`, rồi tầng 2 tới 7.

| Tầng | Vai trò | Bộ làm chủ |
| --- | --- | --- |
| 1 | Trao đổi với owner | `i-have-adhd` |
| 2 | Thiết kế | EGM, agent-skills hỗ trợ |
| 3 | Quy trình thi công | agent-skills (caveman khi owner gọi) |
| 4 | Phong cách code | `ponytail` ultra |
| 5 | Chuyên môn theo tệp | impeccable, `modern-web-guidance`, cloudflare, SEO |
| 6 | Tra cứu | Graphify, Serena |
| 7 | Kiểm | persona agent-skills kèm `ponytail-review` |

## Trần skill

- Mỗi bước nạp tối đa 5 skill từ các bộ, không tính `i-have-adhd` và Graphify; `ponytail` và `modern-web-guidance` có tính. Skill bắt buộc giữ chỗ trước.
- Skill trùng việc thì chọn một. Review: `ponytail-review` cộng tối đa một skill review.

## Cỡ việc

Cỡ chọn quy trình; độ khó K1-K3 chọn model, effort ([routing](agent-rule-model-routing.md#subagent-theo-vai-và-độ-khó)). PR chạm web thêm persona theo vùng như [vai kiểm tra](agent-rule-verification-roles.md). EGM do owner gõ theo CTA, agent không tự chạy.

| Cỡ | Là gì | EGM | agent-skills | Persona |
| --- | --- | --- | --- | --- |
| S | [Sửa nhỏ chờ gom](#sửa-nhỏ-chờ-gom) | không; `egm-lite` một lần cho cả đợt | theo loại việc | `code-reviewer` |
| M | Không phải S, chưa tới việc lớn | không | `debugging-and-error-recovery` hoặc `code-simplification`, `test-driven-development` | `code-reviewer`, `test-engineer` |
| L | Việc lớn: vượt [ngưỡng task dài](agent-rule-plan-review.md#ngưỡng-task-dài), hoặc đổi schema, auth, cấu hình deploy, tính năng mới, revamp | `egm-brainstorm`, `egm-draft`, `egm-review`, `egm-resolve`; cuối `egm-drift-report` | `planning-and-task-breakdown`, `incremental-implementation`, `test-driven-development` | `code-reviewer`, `test-engineer` |
| Nhạy cảm | Auth, secret, migration, dữ liệu | như L | thêm `security-and-hardening`, `deprecation-and-migration` | thêm `security-auditor` |
| Phát hành | "ok phát hành" | `egm-drift-report` | `shipping-and-launch` | `code-reviewer`, `security-auditor`, `test-engineer` song song |

## Sửa nhỏ chờ gom

Hoàn tác dưới 5 phút, không đổi giao diện, hợp đồng; không đạt thì issue riêng. Sửa nhỏ ngoài phạm vi card đang làm ghi vào checklist card "Sửa nhỏ chờ gom" (finding của PR đang mở thì sửa trong PR đó). Từ 5 mục thì CTA nhắc owner mở đợt; mỗi đợt `egm-lite` một lần (owner gõ `checklist`, `goldfish`, `exec`, `review` theo CTA; checklist ở `.tmp/egm/<card đợt>/`), `exec` của owner là duyệt design, plan cho cả đợt; từng mục làm như loại việc tương ứng, đụng web vẫn bắt buộc MWG; phản biện diff là review của đợt. Lệnh trực tiếp của owner thì làm ngay, không `egm-lite`, vẫn một subagent review; PR ghi `Design: lệnh trực tiếp - <link tin owner> - <tóm tắt>`.

## Việc hiếm hoặc không ra PR

| Loại | Skill | Tool | Subagent | Cổng |
| --- | --- | --- | --- | --- |
| Hỏi đáp, điều tra | GS; `agent-skills:interview-me` khi câu hỏi mơ hồ; MWG khi hỏi cách làm web | GS, `gh` | Explorer | Không |
| Làm rõ ý tưởng | `agent-skills:idea-refine`, `agent-skills:interview-me`, `egm-brainstorm` | Không | Không | Owner chốt |
| Research tài liệu ngoài | `agent-skills:source-driven-development`; MWG khi về tính năng web | Web search, CF docs | Research web | Kèm nguồn |
| Phát hành site thật | `agent-skills:shipping-and-launch` | `gh workflow run`, PW | QA trình duyệt (tra MWG) | Owner nói "ok phát hành" |
| Hotfix, rollback | `agent-skills:debugging-and-error-recovery`, `agent-skills:shipping-and-launch` | `rollback.yml`, CF đọc | `agent-skills:code-reviewer` sau | Owner duyệt từng lệnh |
| Migration D1 | `agent-skills:deprecation-and-migration`, `cloudflare:wrangler`, `agent-skills:security-and-hardening` | CF đọc | `agent-skills:security-auditor` | Owner làm hoặc duyệt từng lệnh |
| Secret, DNS, domain, Access | `agent-skills:security-and-hardening`, `cloudflare:cloudflare-one` | CF đọc | Không giao | Owner làm |
| Nâng lớn kiến trúc (CMS sang React, ops#16) | Như revamp; MWG phần React | Như CMS | Bộ EGM | Ba cổng duyệt |
| Khôi phục dữ liệu CMS, sự cố | `agent-skills:debugging-and-error-recovery`, `agent-skills:shipping-and-launch` | CF đọc, `wrangler tail` | Không giao lệnh ghi | Owner duyệt từng lệnh |
| Audit | `ponytail-debt`, `ponytail-audit`, `egm-drift-report` (owner gõ) | GS | `agent-skills:accessibility-auditor`, `agent-skills:web-performance-auditor`, `seo-reviewer` khi có file web; `agent-skills:security-auditor` khi chạm CMS, workflow | Card "Nợ kỹ thuật" |
| Bản đồ code cho Goldfish | `egm-bootstrap <cây thư mục> target_filename: EGM.md` (owner gõ) đầu chặng 1 việc lớn; `EGM.md` không commit | Đọc file | `egm-bootstrap-orchestrator` khi quá 5 thư mục | Quá 15 thư mục thì skill hỏi owner |
| Điều phối, backlog, card | `agent-skills:planning-and-task-breakdown` | `gh` | Không | Không |

## Chú thích thuật ngữ

- **Tầng skill**: thứ tự ưu tiên giữa các bộ skill khi hướng dẫn mâu thuẫn.
- **Cỡ việc**: S, M, L, nhạy cảm, phát hành; chọn quy trình, không chọn model.
- **Goldfish**: reviewer ngữ cảnh mới của EGM.
- **Audit**: rà toàn vùng (nợ, bảo mật, tải), chỉ báo cáo, không sửa.
