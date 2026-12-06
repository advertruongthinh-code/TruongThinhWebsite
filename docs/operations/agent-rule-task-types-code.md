# Loại việc code: skill, tool, subagent

Bảng loại việc về code, tooling, CMS, phổ biến đến hiếm (owner duyệt bảng skill routing 2026-12-06). Ký hiệu GS, PW, DT, MWG như [loại việc web](agent-rule-task-types-web.md); CF là MCP và bộ skill `cloudflare`. Tầng, cỡ việc, việc hiếm ở [quy trình](agent-rule-task-types-process.md). Model, effort theo [routing](agent-rule-model-routing.md#subagent-theo-vai-và-độ-khó).

## Tooling, rule agent

- Skill: `agent-skills:context-engineering`, `built-in:update-config`, `agent-skills:constraint-driven-development`, `agent-skills:source-driven-development`.
- Tool: `gh`, tài liệu chính thức. Subagent: reviewer của `agent-skills:doubt-driven-development`. Trước khi trình: thử ca vi phạm và ca hợp lệ.

## Test, CI, flaky

- Skill: `agent-skills:debugging-and-error-recovery`, `agent-skills:test-driven-development`, `agent-skills:ci-cd-and-automation`; MWG khi test trình duyệt (`tests/site`, `tests/admin`).
- Tool: `gh run view --log-failed`, PW. Subagent: `agent-skills:test-engineer` (tra MWG khi test web). Trước khi trình: chạy lặp suite xanh.

## Docs, spec

- Skill: `agent-skills:documentation-and-adrs`; spec lớn thêm `egm-drift-report` (owner gõ theo CTA).
- Tool: GS, `gh`. Subagent: `egm-comprehension` cho spec mới. Trước khi trình: `qa:docs`.

## Sửa lỗi

- Skill: `agent-skills:debugging-and-error-recovery`, `agent-skills:test-driven-development`; MWG khi lỗi ở phía trình duyệt.
- Tool: GS tìm mọi caller, DT, PW. Subagent: `agent-skills:test-engineer` viết test tái hiện; `agent-skills:code-reviewer`; cả hai tra MWG khi lỗi web. Trước khi trình: test đỏ rồi xanh.

## CMS

`src/worker/`, `src/admin/`, `src/db/`; đọc spec `docs/specs/cms*.md`, tầng 3.

- Skill: `agent-skills:api-and-interface-design`, `agent-skills:security-and-hardening`, `cloudflare:workers-best-practices`, `cloudflare:wrangler`, `cloudflare:workers-development`, `cloudflare:cloudflare-one` khi đụng Access, `agent-skills:observability-and-instrumentation`; admin UI (`src/admin`) bắt buộc MWG, thêm `impeccable:harden`, `impeccable:clarify`, `impeccable:onboard`.
- Tool: CF MCP chỉ đọc, `qa:worker`, PW. Subagent: `agent-skills:security-auditor`, `agent-skills:test-engineer`, `agent-skills:code-reviewer`; tra MWG khi review, test admin UI.
- Trước khi gộp: review bảo mật đạt, link xem thử (chưa có thì giữ `hold`).

## Refactor, DRY

- Skill: `agent-skills:code-simplification`, `ponytail-audit` trên vùng đổi, `agent-skills:deprecation-and-migration` khi bỏ đường cũ; MWG khi đụng web.
- Tool: GS. Subagent: `agent-skills:code-reviewer`. Trước khi trình: test xanh trước và sau.

## Tính năng mới

- Skill: chặng 1 EGM (owner gõ theo CTA: `egm-bootstrap` trừ khi `EGM.md` còn mới, `egm-brainstorm`, `egm-draft`, `egm-review-loop`), `agent-skills:planning-and-task-breakdown`, rồi như [UI](agent-rule-task-types-web.md#ui-motion-hành-vi-site) hoặc [CMS](#cms); trang hoặc route mới thêm `web-quality-skills:seo`, `marketingskills:schema`.
- Tool: GS, PW, MWG. Subagent: bộ EGM; `agent-skills:code-reviewer`, `agent-skills:test-engineer`.
- Trước khi gộp: review EGM đạt, `egm-drift-report`; owner xem kết quả cuối (owner 2026-12-07).

## Nâng dependency

- Skill: `agent-skills:source-driven-development`; bản major thì như [tính năng mới](#tính-năng-mới); MWG khi gói chạy trên trình duyệt (Swiper, GSAP).
- Tool: `gh`, full suite. Subagent: `agent-skills:code-reviewer` cho bản major. Trước khi gộp: PR mang `hold` tới khi review tầng 3 đạt.

## Revamp

- Như [tính năng mới](#tính-năng-mới), thêm `impeccable:shape`, `impeccable:distill`, `impeccable:extract`, `agent-skills:deprecation-and-migration`; subagent thêm `egm-zoom-out`, `egm-inventive-catalyst`.
- Tool: PW so ảnh. Trước khi trình: mock được duyệt, xóa đường cũ.

## Revert

- Skill: `agent-skills:git-workflow-and-versioning`; MWG khi revert đụng web.
- Tool: `gh`. Subagent: `agent-skills:code-reviewer`. Trước khi trình: smoke test.

## Chú thích thuật ngữ

- **CTA**: dòng cuối câu trả lời ghi lệnh owner cần gõ.
- **EGM**: quy trình thiết kế Elephant-Goldfish; skill `egm-*` tắt tự gọi, owner gõ.
- **Smoke test**: chạy nhanh vài đường chính để biết bản chạy được.
- **Bản major**: phiên bản đổi số đầu, có thể phá tương thích.
