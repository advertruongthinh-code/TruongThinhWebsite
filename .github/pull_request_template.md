<!-- Tiêu đề PR: type(scope): mô tả tiếng Anh. type: feat fix docs chore test refactor ci perf. Ví dụ: feat(cms): add scheduled posting -->

Card: <link issue của việc này trong TruongThinhWebsite-ops; bắt buộc, qa-docs kiểm>
Design: <link https design đã qua review (EGM) hoặc card>, hoặc `Design: lệnh trực tiếp - <link https tin owner> - <tóm tắt>`
EGM: <link https card Plan; bắt buộc khi vượt ngưỡng task dài>
Spec: <spec đã cập nhật>, hoặc `Spec: không đổi - <lý do>` (chạy `pnpm qa:docs` trước khi push để biết spec nào bị đụng)
Design System: <README component đã cập nhật>, hoặc `Design System: không đổi - <lý do>` khi đổi file hoặc selector trong dòng `Nguồn:`
Review: pass <SHA reviewer đã xem> <link https comment review>; việc mức Vừa, Nặng (rule chữ, không check máy), code đổi sau SHA đó thì review lại
Skill: <skill agent-skills đã dùng, mỗi skill một dòng lý do>
Ảnh QA (UI): <ảnh đủ dải 384, 768, 1024, 1280, 1440, 1920, trước/sau; chuỗi route/mở lại đã test; không đổi UI thì ghi lý do; qa-docs kiểm khi đổi src/site>

## Đã làm

<Văn xuôi ngắn, mỗi hành vi một dòng, tối đa 10 dòng. Hành vi đổi: ghi trước và sau trong một câu.>

## Còn mở cần kiểm

<Việc chưa đo hoặc chưa làm được: ai kiểm, bằng cách nào. Không có thì ghi "Không có".>

## Kiểm

<Lệnh và kết quả; test đỏ ở commit test, xanh ở commit sửa.>

## Review độc lập

<Vai, tầng, link; số finding đã xử lý và số còn lại.>

## Phát hiện còn lại

<Phát hiện ngoài phạm vi PR, mỗi dòng một link card hoặc issue giữ nó; không có thì xóa mục này.>

<!--
Chú thích thuật ngữ
- Spec: file trong docs/specs/ sở hữu source bị đổi, theo docs/specs/docs-system.md R4.
- qa-docs: lệnh `pnpm qa:docs`, kiểm dòng đầu thân, ba mục `Đã làm`, `Còn mở cần kiểm`, `Kiểm` và tiêu đề PR.
-->
