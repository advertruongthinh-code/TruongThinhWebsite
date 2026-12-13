<!-- Tiêu đề PR: type(scope): mô tả tiếng Anh. Ví dụ: feat(cms): add scheduled posting -->

Card: <link issue của việc này trong repo này; bắt buộc, qa-docs kiểm>
Spec: <spec đã cập nhật>, hoặc `Spec: không đổi - <lý do>` (chạy `pnpm qa:docs` trước khi push để biết spec nào bị đụng)
Suite: <id bộ test, cách nhau dấu phẩy>, hoặc `Suite: không - <lý do>` (chỉ khi PR sửa file `shared` của `tests/ci-suites.json`)
Design System: <README component đã cập nhật>, hoặc `Design System: không đổi - <lý do>` khi đổi file hoặc selector trong dòng `Nguồn:`

## Đã làm

<Văn xuôi ngắn, mỗi hành vi một dòng. Hành vi đổi: ghi trước và sau trong một câu.>

## Kiểm

<Lệnh và kết quả.>

<!--
Chú thích thuật ngữ
- Spec: file trong docs/designs/ sở hữu source bị đổi, theo docs/designs/shared/docs-system.md R4.
- qa-docs: lệnh `pnpm qa:docs`, kiểm dòng `Card:`, `Spec:`, `Suite:`, `Design System:` và các check bảo vệ.
-->
