# Loại việc web: skill, tool, subagent

Bảng loại việc chạm giao diện, media, chữ, hiệu năng, SEO (owner duyệt bảng skill routing 2026-12-06). Việc code khác ở [loại việc code](agent-rule-task-types-code.md); tầng, cỡ việc, việc hiếm ở [quy trình](agent-rule-task-types-process.md). Model, effort theo [routing](agent-rule-model-routing.md#subagent-theo-vai-và-độ-khó).

Ký hiệu: GS là Graphify rồi Serena; PW là Playwright; DT là MCP `chrome-devtools`; MWG là skill `modern-web-guidance`, chạy `search` rồi `retrieve` trước khi làm. MWG bắt buộc ở mọi việc đụng web (HTML, CSS, JS chạy trên trình duyệt, kể cả sửa nhỏ; review, QA, test giao diện), cho thread chính và subagent. Tên `bộ:tên` chỉ bộ chứa skill.

## UI, motion, hành vi site

- Skill: MWG, `agent-skills:frontend-ui-engineering`, `agent-skills:incremental-implementation`; `impeccable:audit`, `impeccable:polish` mặc định, `impeccable:critique` khi thêm màn mới; `impeccable:shape`, `impeccable:layout`, `impeccable:typeset`, `impeccable:animate`, `impeccable:adapt` chỉ khi mock được duyệt cần.
- Tool: GS, PW, DT, [Design System](../../design-system/README.md).
- Subagent: QA độc lập theo [tầng](agent-rule-verification-roles.md#tầng-rủi-ro-gọi-vai-nào); `impeccable:impeccable-motion-reviewer` khi đổi motion; `impeccable:impeccable-finish-reviewer` khi thêm màn mới; tất cả tra MWG.
- Trước khi trình: ảnh sáu bề rộng (thêm dọc, ngang khi ops#40 xong); link xem thử khi đã có; PR mang `hold` tới khi review tầng 3 đạt, owner xem trang kết quả; đổi title, meta, heading, route thì thêm `web-quality-skills:seo`.

## Ảnh, media, nội dung

- Skill: không skill lập trình; [rule media AI](agent-rule-ad-images.md); alt, tên file, image sitemap theo spec `media-seo`; MWG khi sửa HTML, markup ảnh (`picture`, `srcset`, `loading`).
- Tool: script variants, PW. Subagent: chấm ảnh theo gate. Trước khi trình: owner duyệt ảnh.

## Chữ, song ngữ

- Skill: `impeccable:clarify`; đổi title, meta, heading thì `web-quality-skills:seo`; MWG khi sửa HTML.
- Tool: `qa:content`. Subagent: không. Trước khi trình: dấu câu EN theo VI.

## Hiệu năng

- Skill: MWG, `agent-skills:performance-optimization`, `cloudflare:web-perf`, `impeccable:optimize`, `cloudflare:workers-profiling` cho Worker.
- Tool: DT, PW, máy A05s ca tệ nhất. Subagent: `agent-skills:web-performance-auditor` (tra MWG). Trước khi trình: số đo trước, sau.

## SEO cho người và AI agent

- Skill: MWG, `web-quality-skills:seo`; `marketingskills:schema` khi sửa JSON-LD; `marketingskills:ai-seo` khi mục tiêu là được AI trích dẫn; `agent-skills:source-driven-development`.
- Tool: `qa:content`, PW, DT. Subagent: `seo-reviewer`. Trước khi trình: spec `seo`, `media-seo`.

## Design System publish

- Skill: không; script. MWG khi đổi HTML, CSS, JS của component.
- Tool: build Design System `--check`. Subagent: không. Cổng: owner tự gõ `republish` ([AGENTS.md](../../AGENTS.md#ranh-giới)).

## Mockup, design thuần

- Skill: MWG khi mock bằng HTML, CSS; `impeccable:shape`, `impeccable:live` hoặc `impeccable:generate` khi owner muốn chọn biến thể.
- Tool: Design System, PW. Subagent: không. Cổng: agent chọn theo Design System; owner xem trang kết quả (owner 2026-12-07).

## Extension Chrome, user script

- Repo chưa có. Skill: `modern-web-guidance:chrome-extensions`, MWG. Tool: DT, PW.
- Là tính năng mới thì subagent và cổng như [tính năng mới](agent-rule-task-types-code.md#tính-năng-mới).

## Chú thích thuật ngữ

- **Loại việc**: nhóm task có cùng bộ skill, tool, cổng; mỗi loại một anchor để brief trỏ tới.
- **Cổng**: điều kiện phải đạt trước khi trình owner hoặc gộp.
- **QA độc lập**: subagent ngữ cảnh mới chạy các vai kiểm tra theo tầng.
- **Link xem thử**: bản chạy thử của PR, kèm SHA.
